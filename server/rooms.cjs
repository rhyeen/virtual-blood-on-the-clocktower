const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { promisify } = require('node:util');
const { addMessage, answeredChoices, answerLabels, importInbox, syncInbox } = require('./inbox.cjs');
const { contact, gameMaster, privateMessages } = require('./messages.cjs');
const { resolveNight } = require('../src/engine/night');
const outcomes = require('../src/rooms/outcomes.json');
const { actionRecords, roomAnswers, updateActionRecords, syncOpenActions, recordAction, acknowledgeAction } = require('./actionRecords.cjs');

const deriveKey = promisify(scrypt);
const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const nameKey = value => value.trim().toLowerCase();
const roomId = /^[\w-]{16}$/;
const phases = new Set(['lobby', 'opening', 'night', 'day']);
const revealedTraits = new Set(['Saint', 'Recluse', 'Lucky']);
const openingCompleted = room => room.openingCompleted ?? (room.phase !== 'lobby' && room.phase !== 'opening');

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
}

async function readBody(req) {
  requireValue(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Send JSON for this action.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    requireValue(bytes <= 256_000, 413, 'This game update is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // Respond with the same error for invalid JSON and unsupported body shapes.
  }
  throw new RequestError(400, 'Invalid game update.');
}

function cleanName(input, label = 'player') {
  requireValue(typeof input === 'string' && input.trim().length > 0 && input.trim().length <= 60 && !/\p{Cc}/u.test(input), 400, `Enter a ${label} name between 1 and 60 characters.`);
  return input.trim();
}

function cleanPublication(body) {
  requireValue(phases.has(body.phase) && Number.isSafeInteger(body.turn) && body.turn >= 0 && typeof body.snapshot === 'string', 400, 'Invalid game phase or snapshot.');
  requireValue(Array.isArray(body.roster) && body.roster.length <= 100 && Array.isArray(body.delivery) && body.delivery.length <= 100, 400, 'Invalid game roster.');
  const roster = body.roster.map(row => {
    requireValue(row && typeof row.killed === 'boolean' && typeof row.finalVoteUsed === 'boolean', 400, 'Invalid player status.');
    requireValue(row.id === undefined || (typeof row.id === 'string' && row.id.length > 0 && row.id.length <= 100), 400, 'Invalid player ID.');
    requireValue(row.assignmentVersion === undefined || (Number.isSafeInteger(row.assignmentVersion) && row.assignmentVersion >= 0), 400, 'Invalid role assignment version.');
    return { name: cleanName(row.name), killed: row.killed, finalVoteUsed: row.finalVoteUsed, ...(row.id && { id: row.id }),
      ...(row.assignmentVersion !== undefined && { assignmentVersion: row.assignmentVersion }) };
  });
  const ids = roster.flatMap(player => player.id ?? []);
  requireValue(new Set(ids).size === ids.length, 400, 'Player IDs must be unique in this game.');
  const names = new Set(roster.map(row => nameKey(row.name)));
  requireValue(names.size === roster.length, 400, 'Give each character a unique player name before syncing the room.');
  const delivery = body.delivery.map(entry => {
    requireValue(entry && names.has(nameKey(cleanName(entry.name))) && typeof entry.role === 'string' && entry.role.length <= 80, 400, 'Invalid private role.');
    requireValue(Array.isArray(entry.messages) && entry.messages.length <= 40 && entry.messages.every(message => typeof message === 'string' && message.length <= 3000), 400, 'Invalid private messages.');
    requireValue(Array.isArray(entry.actions) && entry.actions.length <= 20, 400, 'Invalid player actions.');
    const actions = entry.actions.map(action => {
      requireValue(action && typeof action.id === 'string' && /^[\w-]{1,80}$/.test(action.id) && typeof action.label === 'string' && action.label.length <= 120 && typeof action.group === 'string', 400, 'Invalid player action.');
      requireValue(Array.isArray(action.options) && action.options.length <= 100, 400, 'Invalid action options.');
      requireValue(action.expectsResult === undefined || typeof action.expectsResult === 'boolean', 400, 'Invalid action result requirement.');
      const options = action.options.map(option => ({ value: cleanName(option?.value), label: cleanName(option?.label) }));
      return { id: action.id, label: action.label, group: action.group, options, ...(action.expectsResult && { expectsResult: true }) };
    });
    const runs = entry.runs ?? [];
    requireValue(Array.isArray(runs) && runs.length <= 30 && runs.every(run => run && typeof run.key === 'string' && run.key.length <= 180 &&
      Number.isSafeInteger(run.version) && run.version > 0 && typeof run.role === 'string' && run.role.length <= 80 &&
      ['choice', 'info', 'manual'].includes(run.mode) && (run.text === undefined || (typeof run.text === 'string' && run.text.length <= 3000))),
      400, 'Invalid prompt delivery.');
    return { name: entry.name.trim(), role: entry.role, messages: entry.messages, actions, ...(runs.length && { runs }) };
  });
  const manualActions = body.manualActions ?? [];
  requireValue(Array.isArray(manualActions) && manualActions.length <= 100, 400, 'Invalid recorded actions.');
  const recorded = manualActions.map(entry => {
    requireValue(entry && names.has(nameKey(cleanName(entry.name))) && typeof entry.role === 'string' && entry.role.length <= 80 &&
      Array.isArray(entry.selections) && entry.selections.length > 0 && entry.selections.length <= 2, 400, 'Invalid recorded action.');
    const selections = entry.selections.map(choice => {
      requireValue(choice && typeof choice.action === 'string' && /^[\w-]{1,80}$/.test(choice.action) && names.has(nameKey(cleanName(choice.value))),
        400, 'Invalid recorded target.');
      return { action: choice.action, value: choice.value.trim() };
    });
    requireValue(new Set(selections.map(choice => choice.action)).size === selections.length &&
      new Set(selections.map(choice => nameKey(choice.value))).size === selections.length, 400, 'Choose distinct targets for the recorded action.');
    return { name: entry.name.trim(), role: entry.role, selections };
  });
  return { phase: body.phase, turn: body.turn, snapshot: body.snapshot, roster, delivery, manualActions: recorded };
}

function town(room) {
  const rows = new Map(room.roster.map(({ assignmentVersion, ...row }) => [nameKey(row.name), row]));
  for (const seat of room.seats) {
    if (seat.approved && !rows.has(nameKey(seat.name))) rows.set(nameKey(seat.name), { name: seat.name, killed: false, finalVoteUsed: false });
  }
  const ended = !!(room.finalResults || room.endedBy);
  const day = room.phase === 'day' && !ended ? readSnapshot(room)?.day : undefined;
  const vote = !day?.closed && typeof day?.activeVote === 'string' && Array.isArray(day.accusations)
    ? day.accusations.find(entry => entry?.accuserId === day.activeVote && entry.voted === true) : undefined;
  const target = typeof vote?.accusedId === 'string' && room.roster.find(player => player.id === vote.accusedId);
  return { phase: room.phase, turn: room.turn, gameMaster: gameMaster(room), players: [...rows.values()],
    ...(target && { dayVote: { player: target.name } }), ...(ended && { ended: true }),
    ...(room.gameNumber && { gameNumber: room.gameNumber }) };
}

function privateEntry(room, seat) {
  return seat.approved ? room.delivery.find(entry => nameKey(entry.name) === nameKey(seat.name)) : undefined;
}

const receivedRole = seat => seat.inbox.map(message => message.assignment?.role ??
  (message.kind === 'role' ? message.role : undefined)).findLast(Boolean);

function openingRoleRun(entry, run) {
  return run.role === entry?.role && (run.mode === 'info' ? !!run.text
    : run.mode === 'choice' && entry.actions.some(action => action.group === entry.role));
}

function identityIsVisible(room, seat, entry) {
  if (!seat.approved || room.phase === 'lobby') return false;
  if (room.phase !== 'opening') return true;
  return !!entry?.role && (entry.role === receivedRole(seat) ||
    (entry.runs?.length ? entry.runs.some(run => openingRoleRun(entry, run)) : !!(entry.messages.length || entry.actions.length)));
}

function readSnapshot(room) {
  try {
    return JSON.parse(room.snapshot);
  } catch {
    return null;
  }
}

function finalRoster(room) {
  const snapshot = readSnapshot(room);
  const assigned = rows => (Array.isArray(rows) ? rows : []).filter(row => row && typeof row.player === 'string' && typeof row.role === 'string');
  const characters = assigned(snapshot?.characters);
  const traits = assigned(snapshot?.traits);
  const states = Array.isArray(snapshot?.playerStates) ? snapshot.playerStates : [];
  return town(room).players.map(player => {
    const key = nameKey(player.name);
    const character = characters.find(row => nameKey(row.player) === key);
    const role = character?.role ?? room.delivery.find(row => nameKey(row.name) === key)?.role;
    const state = states.find(row => typeof row?.name === 'string' && nameKey(row.name) === key);
    return { ...player, ...(role && { role }), ...(character && { type: character.type, alignment: alignmentOf(character) }),
      killed: typeof state?.dead === 'boolean' ? state.dead : player.killed,
      traits: [...new Set(traits.filter(row => nameKey(row.player) === key).map(row => row.role))] };
  });
}

function alignmentOf(character) {
  return ['good', 'evil'].includes(character.stance) ? character.stance
    : ['townsfolk', 'outsiderGood'].includes(character.type) ? 'good'
    : ['minion', 'villain', 'outsiderEvil'].includes(character.type) ? 'evil' : undefined;
}

function knownTraits(room, seat, identityVisible) {
  if (!identityVisible) return [];
  const snapshot = readSnapshot(room);
  if (!Array.isArray(snapshot?.traits)) return [];
  const name = nameKey(seat.name);
  return [...new Set(snapshot.traits.filter(trait => revealedTraits.has(trait?.role) &&
    typeof trait.player === 'string' && nameKey(trait.player) === name).map(trait => trait.role))];
}

function syncPlayerInbox(room, seat, time) {
  const entry = privateEntry(room, seat);
  const player = syncInbox(room, seat, entry, time);
  if (!player.approved || !identityIsVisible(room, seat, entry)) return player;
  const role = entry?.role !== receivedRole(seat) ? entry?.role : undefined;
  const visible = knownTraits(room, player, true);
  const added = visible.filter(trait => !player.notifiedTraits?.includes(trait));
  const newMessages = player.inbox.slice(seat.inbox.length);
  const prompt = room.phase === 'opening' && newMessages.find(message => (message.kind === 'choice' || message.kind === 'info') &&
    (!entry?.runs?.length || entry.runs.some(run => run.key === message.promptKey && run.version === message.promptVersion && openingRoleRun(entry, run))));
  if (prompt && (role || added.length)) {
    prompt.assignment = { ...(role && { role }), ...(added.length && { traits: added }) };
  } else {
    const notices = [];
    if (role) addMessage(room, notices, { kind: 'role', role, messages: [] }, time);
    const traits = added.filter(trait => !newMessages.some(message => message.messages.some(text => text.includes(`You have the ${trait} trait.`))));
    if (traits.length) addMessage(room, notices, { kind: 'trait', traits, messages: [] }, time);
    player.inbox.splice(seat.inbox.length, 0, ...notices);
  }
  return { ...player, notifiedTraits: visible };
}

function playerView(room, seat) {
  const entry = privateEntry(room, seat);
  const identityVisible = identityIsVisible(room, seat, entry);
  const role = identityVisible ? entry?.role : undefined;
  const characters = role && readSnapshot(room)?.characters;
  const assigned = Array.isArray(characters) && characters.find(character => character?.role === role &&
    typeof character.player === 'string' && nameKey(character.player) === nameKey(seat.name));
  const alignment = assigned && alignmentOf(assigned);
  const results = new Set(seat.inbox.filter(message => message.kind === 'result').map(message => message.replyTo));
  return {
    ...town(room), name: seat.name, approved: seat.approved, role: role || null,
    ...(alignment && { alignment }),
    knownTraits: knownTraits(room, seat, identityVisible),
    ...(seat.approved && room.finalResults && { finalResults: room.finalResults }),
    inbox: seat.approved ? seat.inbox : [],
    pendingResultChoices: seat.approved && !room.endedBy && !room.finalResults ? answeredChoices(room, seat).filter(message =>
      message.actions.some(action => action.expectsResult) && !results.has(message.id)).map(message => message.id) : [],
    selfId: seat.id,
    contacts: seat.approved ? [gameMaster(room), ...room.seats.filter(other => other.approved && other.id !== seat.id).map(contact)] : [],
    directMessages: seat.approved ? (room.directMessages || []).filter(message => message.from.id === seat.id || message.to.id === seat.id) : [],
  };
}

function gmView(room) {
  const interfaces = networkInterfaces();
  const networkAddresses = Object.entries(interfaces).sort(([a], [b]) => Number(b === 'en0') - Number(a === 'en0'))
    .flatMap(([, entries]) => entries || []).filter(address => address.family === 'IPv4' && !address.internal).map(address => address.address);
  return {
    ...town(room), revision: room.revision, snapshot: room.snapshot, networkAddresses, openingCompleted: openingCompleted(room),
    ...(room.finalResults && { finalResults: room.finalResults }),
    seats: room.seats.map(({ id, name, approved, awaitingPhone }) => ({ id, name, approved, awaitingPhone })),
    answers: roomAnswers(room).map(({ seatId, playerId, instanceId, role, assignmentVersion, promptVersion, ...answer }) => ({ ...answer,
      ...(promptVersion && { promptVersion }),
      ...(room.roster.some(player => player.id === playerId && playerId !== undefined) && { playerId, instanceId, role, assignmentVersion }) })),
    actionRecords: actionRecords(room).filter(record => record.turn === room.turn),
    nightResolution: room.nightResolution,
    choiceReplies: room.seats.flatMap(seat => {
      const results = new Map(seat.inbox.filter(message => message.kind === 'result' && message.response?.kind !== 'closed').map(message => [message.replyTo, message]));
      return answeredChoices(room, seat).map(message => ({
        id: message.id, name: seat.name, role: message.actions[0].group, turn: message.turn,
        ...(message.promptVersion && { promptVersion: message.promptVersion }),
        expectsResult: message.actions.some(action => action.expectsResult), result: results.get(message.id)?.messages[0],
        ...(results.get(message.id)?.response?.kind === 'acknowledged' && { acknowledged: true }),
      }));
    }),
    manualResults: room.seats.flatMap(seat => seat.inbox.flatMap(message => message.kind === 'result' && !message.replyTo && message.turn === room.turn && message.response?.kind !== 'closed'
      ? [{ seatId: seat.id, role: message.role, targets: message.targets, result: message.messages[0],
        ...(message.response?.kind === 'acknowledged' && { acknowledged: true }) }] : [])),
    promptReceipts: room.seats.flatMap(seat => seat.inbox.flatMap(message => message.turn === room.turn &&
      (message.kind === 'info' || message.kind === 'choice') ? [{ name: seat.name, messages: message.messages,
        ...(message.promptKey && { promptKey: message.promptKey, promptVersion: message.promptVersion }),
        role: message.actions?.[0]?.group, status: message.response?.kind }] : [])),
    directMessages: room.directMessages || [],
  };
}

function existingRoom(room) {
  requireValue(room, 404, 'Game room not found.');
  return room;
}

function upgradeInbox(room, save) {
  if (room.seats.every(seat => seat.inbox)) return room;
  const upgraded = { ...room, seats: room.seats.map(seat => seat.inbox ? seat : syncPlayerInbox(room, importInbox(room, seat), null)) };
  save(upgraded);
  return upgraded;
}

function createRooms(store) {
  const attempts = new Map();
  const limitAttempts = (key, maximum) => {
    const now = Date.now();
    for (const [existing, value] of attempts) if (value.expires < now) attempts.delete(existing);
    const count = attempts.get(key) || { n: 0, expires: now + 60_000 };
    requireValue(count.n < maximum, 429, 'Too many attempts. Try again in a minute.');
    attempts.set(key, { ...count, n: count.n + 1 });
  };

  return async (req, res, pathname) => {
    try {
      const [, , , id, action, extra] = pathname.split('/');
      if (!id && req.method === 'POST') {
        limitAttempts(`create:${req.socket.remoteAddress}`, 10);
        const body = await readBody(req);
        const { password } = body;
        const gameMasterName = body.gameMasterName === undefined ? undefined : cleanName(body.gameMasterName, 'Game Master');
        const initial = body.snapshot === undefined ? { snapshot: null, roster: [], delivery: [], phase: 'lobby', turn: 0 }
          : cleanPublication({ ...body, delivery: body.delivery ?? [], phase: 'lobby', turn: 0 });
        initial.delivery = initial.delivery.map(({ name, role }) => ({ name, role, messages: [], actions: [] }));
        requireValue(typeof password === 'string' && password.trim().length >= 4 && password.length <= 128, 400, 'Use a GM password between 4 and 128 characters.');
        const salt = token(16);
        const hash = (await deriveKey(password, salt, 32)).toString('hex');
        const gmToken = token();
        const room = { id: token(12), salt, hash, gmTokens: [digest(gmToken)], seats: [], actionRecords: [], revision: 0,
          openingCompleted: false, gameMasterName, ...initial };
        await store.create(room);
        return json(res, 201, { id: room.id, token: gmToken });
      }
      requireValue(roomId.test(id || '') && action && !extra, 404, 'Game room not found.');
      const authorized = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
      const identity = authorized ? digest(authorized) : '';
      if (req.method === 'GET') {
        const stored = existingRoom(await store.read(id));
        const room = stored.seats.some(seat => !seat.inbox)
          ? await store.update(id, (current, save) => upgradeInbox(existingRoom(current), save)) : stored;
        if (action === 'town') return json(res, 200, town(room));
        if (action === 'gm') {
          requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
          return json(res, 200, gmView(room));
        }
        if (action === 'player') {
          const seat = room.seats.find(entry => entry.token === identity);
          requireValue(seat, 401, 'Join the game to open your inbox.');
          return json(res, 200, playerView(room, seat));
        }
      }
      requireValue(req.method === 'POST', 405, 'Unsupported room action.');
      const body = await readBody(req);
      if (action === 'signin') {
        limitAttempts(`signin:${id}:${req.socket.remoteAddress}`, 8);
        const room = existingRoom(await store.read(id));
        requireValue(typeof body.password === 'string' && body.password.length <= 128, 401, 'Incorrect GM password.');
        const key = await deriveKey(body.password, room.salt, 32);
        requireValue(timingSafeEqual(key, Buffer.from(room.hash, 'hex')), 401, 'Incorrect GM password.');
      }
      const [status, response] = await store.update(id, (stored, save) =>
        updateRoom(upgradeInbox(existingRoom(stored), save), save, action, identity, body));
      return json(res, status, response);
    } catch (error) {
      if (!error.status) console.error(error);
      if (!res.headersSent && !res.destroyed) json(res, error.status || 500, { error: error.status ? error.message : 'Unable to save this game update.' });
    }
  };
}

function updateRoom(room, save, action, identity, body) {
  if (action === 'signin') {
    const gmToken = token();
    save({ ...room, endedBy: undefined, gmTokens: [...room.gmTokens.slice(-7), digest(gmToken)] });
    return [200, { id: room.id, token: gmToken }];
  }
  if (action === 'end') {
    requireValue((body.gameNumber ?? 0) === (room.gameNumber ?? 0), 409, 'This room has already started another game.');
    if (identity && room.endedBy === identity) return [200, { recorded: true }];
    requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
    save({ ...room, endedBy: identity, gmTokens: [] });
    return [200, { recorded: true }];
  }
  requireValue(!room.endedBy, 409, 'This game has ended.');
  if (action === 'finish' || action === 'reset') {
    requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
    requireValue(body.gameNumber === (room.gameNumber ?? 0), 409, 'This room has already started another game.');
    if (action === 'finish') {
      if (room.finalResults) {
        requireValue(room.finalResults.outcome === body.outcome, 409, 'The final results have already been sent.');
        return [200, room.finalResults];
      }
      requireValue(body.revision === room.revision, 409, 'The roster changed before the results were sent. Reload to review the latest roster.');
      const outcome = typeof body.outcome === 'string' && Object.hasOwn(outcomes, body.outcome) && outcomes[body.outcome];
      const players = finalRoster(room);
      requireValue(outcome && (!outcome.trait || players.some(player => player.traits.includes(outcome.trait))) &&
        (!outcome.role || players.some(player => player.role === outcome.role)), 400, 'Choose an available game outcome.');
      const finalResults = { outcome: body.outcome, players };
      save({ ...room, finalResults, revision: room.revision + 1 });
      return [200, finalResults];
    }
    requireValue(room.finalResults, 409, 'Send the final results before resetting this game.');
    const { id, salt, hash, gmTokens, gameMasterName } = room;
    const seats = room.seats.map(({ id, name, token, approved, awaitingPhone }) => ({ id, name, token, approved, awaitingPhone, inbox: [] }));
    const roster = room.roster.map(({ id, name }) => ({ id, name, killed: false, finalVoteUsed: false }));
    save({ id, salt, hash, gmTokens, gameMasterName, seats, roster, snapshot: null, delivery: [], actionRecords: [],
      phase: 'lobby', turn: room.turn + 1, gameNumber: body.gameNumber + 1, revision: room.revision + 1, openingCompleted: false });
    return [200, { reset: true }];
  }
  requireValue(!room.finalResults || action === 'profile', 409, 'The final results have been sent.');
  if (['message', 'seat', 'note', 'bluffs'].includes(action)) {
    requireValue((body.gameNumber ?? 0) === (room.gameNumber ?? 0), 409, 'This room has already started another game.');
  }
  if (action === 'join') {
    const name = cleanName(body.name);
    const existing = room.seats.find(entry => nameKey(entry.name) === nameKey(name));
    requireValue(!existing || existing.awaitingPhone, 409, 'That name has already joined. Ask the GM to select Replace phone if you switched phones.');
    requireValue(existing || room.seats.length < 100, 409, 'This game room is full.');
    const playerToken = token();
    const player = existing ? { ...existing, token: digest(playerToken), awaitingPhone: undefined }
      : { id: token(9), name, token: digest(playerToken), approved: false, inbox: [] };
    save({ ...room, seats: existing ? room.seats.map(seat => seat === existing ? player : seat) : [...room.seats, player] });
    return [201, { token: playerToken }];
  }
  if (action === 'message' || action === 'message-read' || action === 'message-respond') {
    const player = room.seats.find(entry => entry.token === identity && entry.approved);
    const actor = room.gmTokens.includes(identity) ? gameMaster(room) : player && contact(player);
    requireValue(actor, 403, 'Join with an approved phone to use private messages.');
    const directMessages = privateMessages(room, actor, action, body, requireValue);
    const sent = directMessages.length > (room.directMessages?.length || 0) ? directMessages.at(-1) : undefined;
    save({ ...room, directMessages });
    return [200, { recorded: true, message: sent }];
  }
  if (action === 'acknowledge' || action === 'choices') {
    const player = room.seats.find(entry => entry.token === identity && entry.approved);
    requireValue(player, 403, 'The GM needs to approve your phone first.');
    const time = new Date().toISOString();
    const updateInbox = inbox => room.seats.map(seat => seat.id === player.id ? { ...seat, inbox } : seat);
    if (action === 'acknowledge') {
      const message = player.inbox.find(item => item.id === body.id && item.kind !== 'choice');
      requireValue(message, 404, 'This message is unavailable.');
      if (!message.response) {
        const inbox = player.inbox.map(item => item === message ? { ...item, response: { kind: 'acknowledged', at: time } } : item);
        save({ ...room, seats: updateInbox(inbox), actionRecords: acknowledgeAction(room, message.id, time) });
      }
      return [200, { recorded: true }];
    }
    requireValue(body.turn === room.turn && (room.phase === 'opening' || room.phase === 'night'), 409, 'This action is no longer open.');
    const entry = privateEntry(room, player);
    const selected = body.values && typeof body.values === 'object' && Object.entries(body.values);
    requireValue(entry && selected && selected.length > 0 && selected.length <= 20, 400, 'Select an available action.');
    const actions = selected.map(([actionId, value]) => {
      const definition = entry.actions.find(item => item.id === actionId);
      requireValue(definition?.options.some(option => option.value === value), 400, 'One of these choices is unavailable.');
      requireValue(!roomAnswers(room).some(answer => answer.seatId === player.id && answer.action === actionId), 409, 'You already submitted this choice.');
      return { definition, value };
    });
    for (const { definition, value } of actions) {
      const siblings = entry.actions.filter(item => item.group === definition.group && item.id !== definition.id);
      requireValue(siblings.every(item => actions.some(action => action.definition.id === item.id && action.value !== value)), 400, 'Select different players for all choices in this action.');
    }
    const choices = new Map(actions.map(({ definition, value }) => [definition.id, value]));
    const replies = player.inbox.filter(message => message.kind === 'choice' && !message.response && message.turn === room.turn &&
      message.actions.every(item => choices.has(item.id)));
    if (body.id !== undefined) {
      requireValue(replies.length === 1 && replies[0].id === body.id && replies[0].actions.length === choices.size, 409, 'This action is no longer open.');
    }
    const inbox = player.inbox.map(message => replies.includes(message) ?
      { ...message, response: { kind: 'answered', at: time, values: answerLabels(message.actions, choices) } } : message);
    let next = { ...room, seats: updateInbox(inbox), answers: undefined, actionRecords: actionRecords(room) };
    for (const group of new Set(actions.map(({ definition }) => definition.group))) {
      const selections = actions.filter(({ definition }) => definition.group === group).map(({ definition, value }) => ({ action: definition.id, value }));
      next = { ...next, actionRecords: recordAction(next, player, { source: 'phone', role: entry.role, group, selections,
        messageId: replies.find(message => message.actions[0].group === group)?.id }) };
    }
    save(next);
    return [200, { recorded: true }];
  }
  requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
  if (action === 'bluffs') {
    requireValue(room.phase !== 'lobby', 409, 'Begin Opening before sending bluff roles.');
    const seat = room.seats.find(entry => entry.id === body.id && entry.approved);
    requireValue(seat, 403, 'Approve the Villain’s phone before sending bluffs.');
    const characters = readSnapshot(room)?.characters;
    requireValue(Array.isArray(characters), 409, 'Sync the character roster before sending bluffs.');
    const role = privateEntry(room, seat)?.role;
    requireValue(characters.some(character => character?.type === 'villain' && character.role === role &&
      typeof character.player === 'string' && nameKey(character.player) === nameKey(seat.name)), 409, 'Assign the Villain role to this phone before sending bluffs.');
    const roles = [...new Set(characters.filter(character => character?.sharedWithVillainIfUnused && !character.player &&
      (character.stance ? character.stance === 'good' : ['townsfolk', 'outsiderGood'].includes(character.type)))
      .map(character => character.role).filter(role => typeof role === 'string' && role.trim()))];
    requireValue(roles.length > 0 && roles.length <= 3, 409, 'Select one to three unused good roles to send as bluffs.');
    const inbox = [...seat.inbox];
    addMessage(room, inbox, { kind: 'bluffs', roles, messages: [] }, new Date().toISOString());
    save({ ...room, seats: room.seats.map(entry => entry === seat ? { ...seat, inbox } : entry) });
    return [200, { recorded: true }];
  }
  if (action === 'result') {
    requireValue(body.turn === room.turn && (room.phase === 'opening' || room.phase === 'night'), 409, 'This choice is from a phase that has ended.');
    const text = typeof body.message === 'string' && body.message.trim();
    requireValue(text && text.length <= 3000, 400, 'Enter a result up to 3000 characters.');
    const manual = body.manual === true;
    const targets = manual && body.targets;
    requireValue(!manual || (Array.isArray(targets) && targets.length > 0 && targets.length <= 2 && new Set(targets).size === targets.length &&
      targets.every(name => typeof name === 'string' && room.roster.some(player => nameKey(player.name) === nameKey(name)))), 400, 'Enter the current targets before sending a result.');
    const seat = room.seats.find(entry => manual ? entry.id === body.id && entry.approved : entry.inbox.some(message => message.id === body.id));
    requireValue(seat, 404, 'This player connection is no longer available.');
    const choice = manual ? undefined : answeredChoices(room, seat).find(message => message.id === body.id);
    const role = manual ? privateEntry(room, seat)?.role : choice?.actions[0].group;
    requireValue(role && (!manual || role === body.role), 404, 'This submitted choice or role is no longer available.');
    requireValue(!manual || !answeredChoices(room, seat).some(message => message.actions[0].group === role), 409,
      'The player submitted a phone reply. Send the result from their reply.');
    const delivered = seat.inbox.findLast(message => message.kind === 'result' && message.response?.kind !== 'closed' && (manual
      ? !message.replyTo && message.role === role && message.turn === room.turn && JSON.stringify(message.targets) === JSON.stringify(targets)
      : message.replyTo === choice.id));
    if (delivered) {
      if (delivered.messages[0] === text) return [200, { recorded: true }];
      requireValue(body.replace === true, 409, 'A result was already sent for this choice.');
    }
    const time = new Date().toISOString();
    const inbox = seat.inbox.map(message => message.id === delivered?.id && !message.response
      ? { ...message, response: { kind: 'closed', at: time } } : message);
    addMessage(room, inbox, { kind: 'result', role, ...(choice ? { replyTo: choice.id } : { targets }), messages: [text] }, time);
    const previous = actionRecords(room).find(record => record.turn === room.turn && record.seatId === seat.id &&
      ['answered', 'result-sent', 'acknowledged'].includes(record.status) &&
      (choice ? record.messageId === choice.id : record.source === 'manual' && record.role === role));
    const selections = previous?.selections?.map(({ action, value }) => ({ action, value })) ?? (manual
      ? targets.map((value, index) => ({ action: `manual-${index}`, value }))
      : roomAnswers(room).filter(answer => answer.seatId === seat.id && choice.actions.some(action => action.id === answer.action)));
    requireValue(!manual || JSON.stringify(selections.map(selection => selection.value)) === JSON.stringify(targets), 409,
      'The recorded targets changed. Review the selection before sending its result.');
    const group = choice?.actions[0].group ?? role;
    const ownerRole = previous?.role ?? privateEntry(room, seat)?.role ?? role;
    const records = recordAction(room, seat, { source: manual ? 'manual' : 'phone', role: ownerRole, group, selections,
      messageId: choice?.id, result: { messageId: inbox.at(-1).id, text, at: time } });
    save({ ...room, actionRecords: records, answers: undefined, seats: room.seats.map(entry => entry === seat ? { ...seat, inbox } : entry) });
    return [200, { recorded: true }];
  }
  if (action === 'profile') {
    const gameMasterName = cleanName(body.name, 'Game Master');
    save({ ...room, gameMasterName });
    return [200, { gameMaster: gameMaster({ gameMasterName }) }];
  }
  if (action === 'publish') {
    const publicationId = body.publicationId;
    requireValue(publicationId === undefined || (typeof publicationId === 'string' && /^[\w-]{1,100}$/.test(publicationId)), 400, 'Invalid publication ID.');
    const signature = publicationId && digest(JSON.stringify(body));
    if (publicationId && room.lastPublication?.id === publicationId && room.lastPublication.actor === identity) {
      requireValue(room.lastPublication.signature === signature, 409, 'This save ID was already used for a different update. Reload to resume.');
      return [200, { revision: room.revision }];
    }
    requireValue(body.revision === room.revision, 409, 'Another GM tab updated this game. Reload to resume from its latest state.');
    const publication = cleanPublication(body);
    requireValue(publication.turn >= room.turn && (publication.turn !== room.turn || publication.phase === room.phase), 409, 'This game phase has already changed.');
    if (publication.phase === 'opening') {
      requireValue(!openingCompleted(room), 409, 'Opening is already complete. Send any late information from the player’s row.');
      requireValue(room.phase !== 'opening' || publication.turn === room.turn, 409, 'Opening is already in progress. Finish the current opening phase.');
    }
    requireValue(body.removeSeat === undefined || typeof body.removeSeat === 'string', 400, 'Invalid player removal.');
    const removed = room.seats.find(seat => seat.id === body.removeSeat);
    const { manualActions, ...published } = publication;
    const next = { ...room, ...published, revision: room.revision + 1, answers: undefined,
      lastPublication: publicationId ? { id: publicationId, actor: identity, signature } : undefined,
      openingCompleted: openingCompleted(room) || (room.phase === 'opening' && publication.phase !== 'opening') };
    const night = readSnapshot(next)?.night;
    if (next.phase === 'night' && night) {
      requireValue(Array.isArray(night.players) && night.players.length <= 100 && night.players.every(player => player &&
        typeof player.id === 'string' && typeof player.name === 'string' && typeof player.dead === 'boolean' && typeof player.good === 'boolean') &&
        [night.ignoreHeroAbility, night.allowReaperAfterDayDeath].every(value => value === undefined || typeof value === 'boolean') &&
        Array.isArray(night.traits) && night.traits.every(trait => trait && typeof trait.role === 'string' && typeof trait.playerId === 'string') &&
        night.choices && typeof night.choices === 'object' && !Array.isArray(night.choices) && Object.values(night.choices).every(value =>
          typeof value === 'string' || (Array.isArray(value) && value.length <= 2 && value.every(id => typeof id === 'string'))) &&
        [night.deadAtStart, night.skipped, night.luckyUsedBy, night.grimSurvivedBy].every(value => value === undefined ||
          (Array.isArray(value) && value.length <= 100 && value.every(id => typeof id === 'string'))), 400, 'Invalid night state.');
      next.nightResolution = resolveNight(night);
    }
    if (removed) {
      const otherPlayer = name => nameKey(name) !== nameKey(removed.name);
      requireValue(publication.roster.every(player => otherPlayer(player.name)), 400, 'Unassign this player before removing them.');
      next.seats = room.seats.filter(seat => seat.id !== removed.id);
      for (const entry of next.delivery) {
        for (const action of entry.actions) action.options = action.options.filter(option => otherPlayer(option.value));
      }
    }
    next.actionRecords = updateActionRecords(room, next);
    if (next.phase === 'opening' || next.phase === 'night') for (const entry of manualActions) {
      const seat = next.seats.find(seat => nameKey(seat.name) === nameKey(entry.name));
      if (!seat || !next.delivery.some(row => nameKey(row.name) === nameKey(entry.name) && row.role === entry.role) ||
        roomAnswers(next).some(answer => answer.seatId === seat.id && entry.selections.some(choice => choice.action === answer.action))) continue;
      next.actionRecords = recordAction(next, seat, { source: 'manual', role: entry.role, group: entry.role, selections: entry.selections });
    }
    const time = new Date().toISOString();
    next.seats = next.seats.map(seat => syncPlayerInbox(next, seat, time));
    next.actionRecords = syncOpenActions(next);
    save(next);
    return [200, { revision: next.revision }];
  }
  if (action === 'seat' || action === 'note') {
    const target = room.seats.find(entry => entry.id === body.id);
    requireValue(target, 404, 'Player connection not found.');
    if (action === 'seat') {
      requireValue(['approve', 'remove', 'replace'].includes(body.mode), 400, 'Invalid player connection update.');
      if (body.mode === 'replace') {
        const seats = room.seats.map(seat => seat === target ? { ...seat, token: undefined, approved: false, awaitingPhone: true } : seat);
        save({ ...room, seats });
        return [200, { updated: true }];
      }
      requireValue(body.mode !== 'approve' || !target.awaitingPhone, 409, 'Wait for the player to join from their new phone.');
      const approve = seat => {
        if (seat.id !== body.id || seat.approved) return seat;
        return syncPlayerInbox(room, { ...seat, approved: true }, new Date().toISOString());
      };
      const seats = body.mode === 'remove' ? room.seats.filter(entry => entry.id !== body.id)
        : room.seats.map(approve);
      const next = { ...room, seats };
      next.actionRecords = body.mode === 'remove' ? updateActionRecords(room, next) : syncOpenActions(next);
      next.answers = undefined;
      save(next);
    } else {
      requireValue(typeof body.message === 'string' && body.message.trim().length > 0 && body.message.length <= 3000, 400, 'Enter a private message up to 3000 characters.');
      requireValue(room.seats.some(entry => entry.id === body.id && entry.approved), 403, 'Approve this phone before sending a message.');
      const seats = room.seats.map(seat => {
        if (seat.id !== body.id) return seat;
        const inbox = [...seat.inbox];
        addMessage(room, inbox, { kind: 'note', messages: [body.message.trim()] }, new Date().toISOString());
        return { ...seat, inbox };
      });
      save({ ...room, seats });
    }
    return [200, { updated: true }];
  }
  throw new RequestError(404, 'Game action not found.');
}

module.exports = { createRooms };
