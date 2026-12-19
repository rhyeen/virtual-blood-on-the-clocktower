const { createHash, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { promisify } = require('node:util');
const { addMessage, answeredChoices, answerLabels, importInbox, syncInbox } = require('./inbox.cjs');
const { contact, gameMaster, privateMessages } = require('./messages.cjs');

const deriveKey = promisify(scrypt);
const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const nameKey = value => value.trim().toLowerCase();
const roomId = /^[\w-]{16}$/;
const phases = new Set(['lobby', 'opening', 'night', 'day']);
const revealedTraits = new Set(['Saint', 'Recluse', 'Lucky']);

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
    return { name: cleanName(row.name), killed: row.killed, finalVoteUsed: row.finalVoteUsed };
  });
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
    return { name: entry.name.trim(), role: entry.role, messages: entry.messages, actions };
  });
  return { phase: body.phase, turn: body.turn, snapshot: body.snapshot, roster, delivery };
}

function town(room) {
  const rows = new Map(room.roster.map(row => [nameKey(row.name), row]));
  for (const seat of room.seats) {
    if (seat.approved && !rows.has(nameKey(seat.name))) rows.set(nameKey(seat.name), { name: seat.name, killed: false, finalVoteUsed: false });
  }
  return { phase: room.phase, turn: room.turn, gameMaster: gameMaster(room), players: [...rows.values()], ...(room.endedBy && { ended: true }) };
}

function privateEntry(room, seat) {
  return seat.approved ? room.delivery.find(entry => nameKey(entry.name) === nameKey(seat.name)) : undefined;
}

function knownTraits(room, seat) {
  if (!seat.approved || !room.snapshot) return [];
  let snapshot;
  try {
    snapshot = JSON.parse(room.snapshot);
  } catch {
    return [];
  }
  if (!Array.isArray(snapshot?.traits)) return [];
  const name = nameKey(seat.name);
  return [...new Set(snapshot.traits.filter(trait => revealedTraits.has(trait?.role) &&
    typeof trait.player === 'string' && nameKey(trait.player) === name).map(trait => trait.role))];
}

function syncPlayerInbox(room, seat, previousRole, time) {
  const player = syncInbox(room, seat, privateEntry(room, seat), previousRole, time);
  if (!player.approved) return player;
  const visible = knownTraits(room, player);
  const delivered = player.inbox.slice(seat.inbox.length).flatMap(message => message.messages);
  const added = visible.filter(trait => !player.notifiedTraits?.includes(trait) &&
    !delivered.some(message => message.includes(`You have the ${trait} trait.`)));
  if (added.length) addMessage(room, player.inbox, { kind: 'trait', traits: added, messages: [] }, time);
  return { ...player, notifiedTraits: visible };
}

function playerView(room, seat) {
  const entry = privateEntry(room, seat);
  const results = new Set(seat.inbox.filter(message => message.kind === 'result').map(message => message.replyTo));
  return {
    ...town(room), name: seat.name, approved: seat.approved, role: entry?.role || null,
    knownTraits: knownTraits(room, seat),
    inbox: seat.approved ? seat.inbox : [],
    pendingResultChoices: seat.approved && !room.endedBy ? answeredChoices(room, seat).filter(message =>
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
    ...town(room), revision: room.revision, snapshot: room.snapshot, networkAddresses,
    seats: room.seats.map(({ id, name, approved }) => ({ id, name, approved })),
    answers: room.answers.map(({ seatId, ...answer }) => answer),
    choiceReplies: room.seats.filter(seat => seat.approved).flatMap(seat => {
      const results = new Map(seat.inbox.filter(message => message.kind === 'result').map(message => [message.replyTo, message.messages[0]]));
      return answeredChoices(room, seat).map(message => ({
        id: message.id, name: seat.name, role: message.actions[0].group, turn: message.turn,
        expectsResult: message.actions.some(action => action.expectsResult), result: results.get(message.id),
      }));
    }),
    directMessages: room.directMessages || [],
  };
}

function existingRoom(room) {
  requireValue(room, 404, 'Game room not found.');
  return room;
}

function upgradeInbox(room, save) {
  if (room.seats.every(seat => seat.inbox)) return room;
  const upgraded = { ...room, seats: room.seats.map(seat => seat.inbox ? seat : importInbox(room, seat, privateEntry(room, seat))) };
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
        const room = { id: token(12), salt, hash, gmTokens: [digest(gmToken)], seats: [], answers: [], revision: 0, gameMasterName, ...initial };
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
    if (identity && room.endedBy === identity) return [200, { recorded: true }];
    requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
    save({ ...room, endedBy: identity, gmTokens: [] });
    return [200, { recorded: true }];
  }
  requireValue(!room.endedBy, 409, 'This game has ended.');
  if (action === 'join') {
    const name = cleanName(body.name);
    requireValue(room.seats.length < 100, 409, 'This game room is full.');
    requireValue(!room.seats.some(entry => nameKey(entry.name) === nameKey(name)), 409, 'That name has already joined. Ask the GM to remove the old connection if you switched phones.');
    const playerToken = token();
    const player = { id: token(9), name, token: digest(playerToken), approved: false, inbox: [] };
    save({ ...room, seats: [...room.seats, player] });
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
        save({ ...room, seats: updateInbox(inbox) });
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
      requireValue(!room.answers.some(answer => answer.seatId === player.id && answer.action === actionId), 409, 'You already submitted this choice.');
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
    const answers = actions.map(({ definition, value }) => ({ seatId: player.id, name: player.name, action: definition.id, value, turn: room.turn }));
    save({ ...room, seats: updateInbox(inbox), answers: [...room.answers, ...answers] });
    return [200, { recorded: true }];
  }
  requireValue(room.gmTokens.includes(identity), 401, 'Sign in as GM to continue.');
  if (action === 'result') {
    requireValue(body.turn === room.turn && (room.phase === 'opening' || room.phase === 'night'), 409, 'This choice is from a phase that has ended.');
    const text = typeof body.message === 'string' && body.message.trim();
    requireValue(text && text.length <= 3000, 400, 'Enter a result up to 3000 characters.');
    const seat = room.seats.find(entry => entry.approved && entry.inbox.some(message => message.id === body.id));
    const choice = seat && answeredChoices(room, seat).find(message => message.id === body.id);
    requireValue(choice, 404, 'This submitted choice is no longer available.');
    const delivered = seat.inbox.find(message => message.kind === 'result' && message.replyTo === choice.id);
    if (delivered) {
      requireValue(delivered.messages[0] === text, 409, 'A result was already sent for this choice.');
      return [200, { recorded: true }];
    }
    const inbox = [...seat.inbox];
    addMessage(room, inbox, { kind: 'result', role: choice.actions[0].group, replyTo: choice.id, messages: [text] }, new Date().toISOString());
    save({ ...room, seats: room.seats.map(entry => entry === seat ? { ...seat, inbox } : entry) });
    return [200, { recorded: true }];
  }
  if (action === 'profile') {
    const gameMasterName = cleanName(body.name, 'Game Master');
    save({ ...room, gameMasterName });
    return [200, { gameMaster: gameMaster({ gameMasterName }) }];
  }
  if (action === 'publish') {
    requireValue(body.revision === room.revision, 409, 'Another GM tab updated this game. Reload to resume from its latest state.');
    const publication = cleanPublication(body);
    requireValue(publication.turn >= room.turn && (publication.turn !== room.turn || publication.phase === room.phase), 409, 'This game phase has already changed.');
    requireValue(body.removeSeat === undefined || typeof body.removeSeat === 'string', 400, 'Invalid player removal.');
    const removed = room.seats.find(seat => seat.id === body.removeSeat);
    const next = { ...room, ...publication, revision: room.revision + 1, answers: publication.turn === room.turn ? room.answers : [] };
    if (removed) {
      const otherPlayer = name => nameKey(name) !== nameKey(removed.name);
      requireValue(publication.roster.every(player => otherPlayer(player.name)), 400, 'Unassign this player before removing them.');
      next.seats = room.seats.filter(seat => seat.id !== removed.id);
      const answerKey = (seatId, action) => `${seatId}:${action}`;
      const invalid = new Set(next.answers.filter(answer => !otherPlayer(answer.value)).map(answer => answerKey(answer.seatId, answer.action)));
      for (const seat of next.seats) {
        for (const message of seat.inbox) {
          if (message.kind === 'choice' && message.turn === next.turn && message.actions.some(action => invalid.has(answerKey(seat.id, action.id)))) {
            for (const action of message.actions) invalid.add(answerKey(seat.id, action.id));
          }
        }
      }
      next.answers = next.answers.filter(answer => answer.seatId !== removed.id && !invalid.has(answerKey(answer.seatId, answer.action)));
      for (const entry of next.delivery) {
        for (const action of entry.actions) action.options = action.options.filter(option => otherPlayer(option.value));
      }
    }
    const time = new Date().toISOString();
    next.seats = next.seats.map(seat => syncPlayerInbox(next, seat, privateEntry(room, seat)?.role, time));
    save(next);
    return [200, { revision: next.revision }];
  }
  if (action === 'seat' || action === 'note') {
    requireValue(room.seats.some(entry => entry.id === body.id), 404, 'Player connection not found.');
    if (action === 'seat') {
      requireValue(body.mode === 'approve' || body.mode === 'remove', 400, 'Invalid player connection update.');
      const approve = seat => {
        if (seat.id !== body.id || seat.approved) return seat;
        const approved = { ...seat, approved: true };
        return syncPlayerInbox(room, approved, null, new Date().toISOString());
      };
      const seats = body.mode === 'remove' ? room.seats.filter(entry => entry.id !== body.id)
        : room.seats.map(approve);
      const answers = body.mode === 'remove' ? room.answers.filter(answer => answer.seatId !== body.id) : room.answers;
      save({ ...room, seats, answers });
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
