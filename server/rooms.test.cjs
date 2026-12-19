const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { createGameServer } = require('./index.cjs');

async function start(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'clocktower-test-'));
  const testDatabaseUrl = process.env.CLOCKTOWER_TEST_DATABASE_URL;
  let databaseUrl = null;
  let admin;
  let schema;
  if (testDatabaseUrl) {
    const { Pool } = require('pg');
    admin = new Pool({ connectionString: testDatabaseUrl });
    schema = `clocktower_test_${randomBytes(8).toString('hex')}`;
    const url = new URL(testDatabaseUrl);
    url.searchParams.set('options', `-c search_path=${schema}`);
    databaseUrl = url.toString();
  }
  const servers = [];
  t.after(async () => {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
    try {
      if (admin) await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await admin?.end();
      await rm(dataDir, { recursive: true, force: true });
    }
  });
  if (admin) await admin.query(`CREATE SCHEMA ${schema}`);
  return async () => {
    const server = createGameServer({ dataDir, databaseUrl });
    servers.push(server);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/rooms`;
    const api = async (path, { token, body } = {}) => {
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
        body: JSON.stringify(body),
      });
      return { status: response.status, data: await response.json() };
    };
    api.close = () => new Promise(resolve => server.close(resolve));
    return api;
  };
}

const roster = [
  { name: 'Ada', killed: true, finalVoteUsed: true },
  { name: 'Evan', killed: false, finalVoteUsed: false },
  { name: 'Morrow', killed: false, finalVoteUsed: false },
];
const option = value => ({ value, label: value });
const defaultGameMaster = { id: 'storyteller', name: 'Storyteller' };
const publication = {
  revision: 0, phase: 'night', turn: 1, snapshot: '{"gmOnly":"hidden role assignment"}', roster,
  delivery: [
    { name: 'Ada', role: 'Fortune Teller', messages: ['Choose two players.'], actions: [
      { id: 'fortune-0', label: 'First player', group: 'fortune', options: [option('Evan'), option('Morrow')] },
      { id: 'fortune-1', label: 'Second player', group: 'fortune', options: [option('Evan'), option('Morrow')] },
    ] },
    { name: 'Morrow', role: 'Mad Magician', messages: ['Only Morrow can see this.'], actions: [] },
  ],
};

async function create(api, gameMasterName) {
  const { status, data } = await api('', { body: { password: 'test night', gameMasterName } });
  assert.equal(status, 201);
  return { room: `/${data.id}`, gm: data.token };
}

async function joinPhone(api, room, gm, name) {
  const { status, data } = await api(`${room}/join`, { body: { name } });
  assert.equal(status, 201);
  const { data: view } = await api(`${room}/gm`, { token: gm });
  return { token: data.token, seat: view.seats.find(seat => seat.name === name).id };
}

test('password sign-in grants GM access without publishing the private snapshot', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  assert.equal((await api(`${room}/signin`, { body: { password: 'incorrect' } })).status, 401);
  const login = await api(`${room}/signin`, { body: { password: 'test night' } });
  assert.equal(login.status, 200);
  assert.notEqual(login.data.token, gm);
  assert.equal((await api(`${room}/publish`, { body: publication })).status, 401);
  assert.equal((await api(`${room}/publish`, { token: gm, body: publication })).status, 200);
  assert.equal((await api(`${room}/gm`)).status, 401);
  const publicView = await api(`${room}/town`);
  assert.deepEqual(publicView.data, { phase: 'night', turn: 1, players: roster, gameMaster: defaultGameMaster });
  const { data: gmView } = await api(`${room}/gm`, { token: login.data.token });
  assert.equal(gmView.snapshot, publication.snapshot);
});

test('keeps preassigned roles private when the GM approves a phone in the lobby', async t => {
  const api = await (await start(t))();
  const { status, data } = await api('', { body: { ...publication, password: 'test night' } });
  assert.equal(status, 201);
  const room = `/${data.id}`;
  const ada = await joinPhone(api, room, data.token, 'Ada');
  await api(`${room}/seat`, { token: data.token, body: { id: ada.seat, mode: 'approve' } });
  const { data: player } = await api(`${room}/player`, ada);
  assert.equal(player.phase, 'lobby');
  assert.equal(player.role, null);
  assert.deepEqual(player.inbox, []);
});

test('commits concurrent changes and restores them after restarting the API', async t => {
  const startServer = await start(t);
  const first = await startServer();
  const second = await startServer();
  const { room, gm } = await create(first);
  const joined = await Promise.all([
    first(`${room}/join`, { body: { name: 'Ada' } }),
    second(`${room}/join`, { body: { name: 'Evan' } }),
  ]);
  assert.deepEqual(joined.map(result => result.status), [201, 201]);
  const publications = await Promise.all([
    first(`${room}/publish`, { token: gm, body: publication }),
    second(`${room}/publish`, { token: gm, body: publication }),
  ]);
  assert.deepEqual(publications.map(result => result.status).sort(), [200, 409]);
  await Promise.all([first.close(), second.close()]);
  const restarted = await startServer();
  const { data: view } = await restarted(`${room}/gm`, { token: gm });
  assert.deepEqual(view.seats.map(seat => seat.name).sort(), ['Ada', 'Evan']);
  assert.equal(view.revision, 1);
  assert.deepEqual(view.players, roster);
});

test('the Game Master’s chosen name is public and only the GM can change it', async t => {
  const restart = await start(t);
  const api = await restart();
  const { room, gm } = await create(api, '  Morgan  ');
  const ada = await joinPhone(api, room, gm, 'Ada');
  const first = { id: 'storyteller', name: 'Morgan' };
  assert.deepEqual((await api(`${room}/town`)).data, { phase: 'lobby', turn: 0, players: [], gameMaster: first });
  assert.deepEqual((await api(`${room}/player`, ada)).data.gameMaster, first);
  assert.equal((await api(`${room}/profile`, { token: ada.token, body: { name: 'Someone else' } })).status, 401);
  assert.equal((await api(`${room}/profile`, { token: gm, body: { name: '   ' } })).status, 400);
  assert.equal((await api(`${room}/profile`, { token: gm, body: { name: 'Mo' } })).status, 200);
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  assert.equal((await api(`${room}/message`, { token: gm, body: { to: ada.seat, body: 'Welcome' } })).status, 200);
  const reopened = await restart();
  const next = { id: 'storyteller', name: 'Mo' };
  const { data } = await reopened(`${room}/player`, ada);
  assert.deepEqual(data.gameMaster, next);
  assert.deepEqual(data.contacts[0], next);
  assert.deepEqual(data.directMessages[0].from, next);
});

test('approval grants one seat’s private inbox and choice submission without a role leak', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  assert.equal((await api(`${room}/join`, { body: { name: '  aDa  ' } })).status, 409);
  assert.equal((await api(`${room}/publish`, { token: gm, body: publication })).status, 200);
  const pending = await api(`${room}/player`, ada);
  assert.equal(pending.data.role, null);
  assert.deepEqual(pending.data.inbox, []);
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { turn: 1, values: { 'fortune-0': 'Morrow' } } })).status, 403);
  assert.equal((await api(`${room}/seat`, { token: ada.token, body: { id: ada.seat, mode: 'approve' } })).status, 401);
  for (const phone of [ada, morrow]) assert.equal((await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } })).status, 200);
  const view = await api(`${room}/player`, ada);
  assert.equal(view.data.role, 'Fortune Teller');
  const choice = view.data.inbox.find(message => message.kind === 'choice');
  assert.deepEqual(choice.messages, ['Choose two players.']);
  assert.equal(view.data.snapshot, undefined);
  assert.equal((await api(`${room}/gm`, ada)).status, 401);
  assert.equal((await api(`${room}/choices`, { token: morrow.token, body: { turn: 1, values: { 'fortune-0': 'Morrow' } } })).status, 400);
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { turn: 1, values: { 'fortune-0': 'Morrow', 'fortune-1': 'Morrow' } } })).status, 400);
  const values = { 'fortune-0': 'Morrow', 'fortune-1': 'Evan' };
  assert.equal((await api(`${room}/acknowledge`, { token: ada.token, body: { id: choice.id } })).status, 404);
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { id: choice.id, turn: 1, values } })).status, 200);
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { turn: 1, values } })).status, 409);
  const { data: game } = await api(`${room}/gm`, { token: gm });
  assert.equal(game.answers.length, 2);
  assert.equal(game.answers[0].name, 'Ada');
  assert.equal((await api(`${room}/player`, morrow)).data.inbox.some(message => message.kind === 'choice'), false);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...publication, revision: 1, phase: 'day', turn: 2, delivery: [] } })).status, 200);
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { turn: 1, values } })).status, 409);
  const history = (await api(`${room}/player`, ada)).data.inbox.find(message => message.id === choice.id);
  assert.deepEqual(history.messages, ['Choose two players.']);
  assert.equal(history.response.kind, 'answered');
  assert.deepEqual(history.response.values.map(reply => reply.value), ['Morrow', 'Evan']);
});

test('room data survives a server restart and rejects stale GM updates', async t => {
  const restart = await start(t);
  const api = await restart();
  const { room, gm } = await create(api);
  assert.equal((await api(`${room}/publish`, { token: gm, body: publication })).status, 200);
  const newServer = await restart();
  const { data } = await newServer(`${room}/gm`, { token: gm });
  assert.deepEqual(data.players, roster);
  assert.equal(data.snapshot, publication.snapshot);
  assert.equal((await newServer(`${room}/publish`, { token: gm, body: publication })).status, 409);
});

test('a GM can send an edited, private result linked to an answered choice exactly once', async t => {
  const restart = await start(t);
  const api = await restart();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  for (const phone of [ada, morrow]) await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } });
  const delivery = publication.delivery.map(entry => ({
    ...entry, actions: entry.actions.map(action => ({ ...action, group: entry.role, expectsResult: true })),
  }));
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...publication, delivery } })).status, 200);
  const choice = (await api(`${room}/player`, ada)).data.inbox.find(message => message.kind === 'choice');
  assert.equal(choice.actions[0].expectsResult, true);
  assert.deepEqual(choice.messages, ['Choose two players.']);
  assert.deepEqual((await api(`${room}/player`, ada)).data.pendingResultChoices, []);
  const reply = { id: choice.id, turn: 1, message: 'Neither player registers as the Villain.' };
  assert.equal((await api(`${room}/result`, { token: gm, body: reply })).status, 404);
  const values = { 'fortune-0': 'Morrow', 'fortune-1': 'Evan' };
  assert.equal((await api(`${room}/choices`, { token: ada.token, body: { id: choice.id, turn: 1, values } })).status, 200);
  assert.deepEqual((await api(`${room}/player`, ada)).data.pendingResultChoices, [choice.id]);
  assert.deepEqual((await api(`${room}/player`, morrow)).data.pendingResultChoices, []);
  assert.deepEqual((await api(`${room}/gm`, { token: gm })).data.choiceReplies, [{
    id: choice.id, name: 'Ada', role: 'Fortune Teller', turn: 1, expectsResult: true,
  }]);
  assert.equal((await api(`${room}/result`, { token: ada.token, body: reply })).status, 401);
  assert.equal((await api(`${room}/result`, { token: gm, body: { ...reply, turn: 0 } })).status, 409);
  assert.equal((await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'replace' } })).status, 200);
  assert.equal((await api(`${room}/gm`, { token: gm })).data.choiceReplies[0].id, choice.id);
  assert.equal((await api(`${room}/result`, { token: gm, body: reply })).status, 200);
  assert.equal((await api(`${room}/result`, { token: gm, body: reply })).status, 200);
  assert.equal((await api(`${room}/result`, { token: gm, body: { ...reply, message: 'Changed after sending.' } })).status, 409);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...publication, revision: 1, delivery: [] } })).status, 200);
  const reopened = await restart();
  const replacement = await joinPhone(reopened, room, gm, 'Ada');
  await reopened(`${room}/seat`, { token: gm, body: { id: replacement.seat, mode: 'approve' } });
  const phone = (await reopened(`${room}/player`, replacement)).data;
  assert.deepEqual(phone.pendingResultChoices, []);
  const results = phone.inbox.filter(message => message.kind === 'result');
  assert.equal(results.length, 1);
  assert.equal(results[0].replyTo, choice.id);
  assert.deepEqual(results[0].messages, [reply.message]);
  assert.equal((await reopened(`${room}/gm`, { token: gm })).data.choiceReplies[0].result, reply.message);
  assert.equal((await reopened(`${room}/player`, morrow)).data.inbox.some(message => message.kind === 'result'), false);
  const correction = { ...reply, message: 'One player registers as the Villain.', replace: true };
  assert.equal((await reopened(`${room}/result`, { token: gm, body: correction })).status, 200);
  const revised = (await reopened(`${room}/player`, replacement)).data.inbox.filter(message => message.kind === 'result');
  assert.equal(revised[0].response.kind, 'closed');
  assert.equal(revised[1].replyTo, choice.id);
  assert.deepEqual(revised[1].messages, [correction.message]);
  assert.equal(revised[1].response, undefined);
});

test('resending an edited action invalidates its previous answer and lets the player choose again', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  await api(`${room}/seat`, { token: gm, body: { id: morrow.seat, mode: 'approve' } });
  const publish = (revision, version, text) => api(`${room}/publish`, { token: gm, body: { ...publication, revision, delivery: [
    { name: 'Morrow', role: 'Mad Magician', messages: [], actions: [{ id: 'magician', group: 'Mad Magician', label: 'Target',
      options: [option('Morrow'), option('Evan')] }], runs: [{ key: 'magician-step', version, role: 'Mad Magician', mode: 'choice', text }] },
  ] } });
  const read = async () => (await api(`${room}/player`, morrow)).data.inbox;
  const answer = (message, value) => api(`${room}/choices`, { token: morrow.token,
    body: { id: message.id, turn: 1, values: { magician: value } } });
  assert.equal((await publish(0, 1, 'Choose your first target.')).status, 200);
  const initial = (await read()).find(message => message.kind === 'choice');
  assert.equal((await answer(initial, 'Morrow')).status, 200);
  assert.equal((await publish(1, 2, 'Choose again using this prompt.')).status, 200);
  const inbox = await read();
  assert.equal(inbox.find(message => message.id === initial.id).response.values[0].value, 'Morrow');
  const replacement = inbox.find(message => message.kind === 'choice' && !message.response);
  assert.notEqual(replacement.id, initial.id);
  assert.deepEqual(replacement.messages, ['Choose again using this prompt.']);
  assert.deepEqual((await api(`${room}/gm`, { token: gm })).data.answers, []);
  assert.equal((await answer(initial, 'Morrow')).status, 409);
  assert.equal((await answer(replacement, 'Evan')).status, 200);
  await publish(2, 2, 'Choose again using this prompt.');
  assert.equal((await read()).filter(message => message.kind === 'choice').length, 2);
  const [answerRecord] = (await api(`${room}/gm`, { token: gm })).data.answers;
  assert.equal(answerRecord.value, 'Evan');
  assert.equal(answerRecord.promptVersion, 2);
});

test('resending the same informational text creates a new private prompt and keeps the first in history', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  const publish = (revision, version) => api(`${room}/publish`, { token: gm, body: { ...publication, revision, delivery: [
    { name: 'Ada', role: 'Gravekeeper', messages: [], actions: [], runs: [
      { key: 'gravekeeper-step', version, role: 'Gravekeeper', mode: 'info', text: 'No one was executed today.' },
    ] },
  ] } });
  assert.equal((await publish(0, 1)).status, 200);
  assert.equal((await publish(1, 2)).status, 200);
  assert.equal((await publish(2, 2)).status, 200);
  const info = (await api(`${room}/player`, ada)).data.inbox.filter(message => message.kind === 'info');
  assert.equal(info.length, 2);
  assert.equal(info[0].response.kind, 'closed');
  assert.equal(info[1].response, undefined);
  assert.deepEqual(info[1].messages, info[0].messages);
});

test('a manually recorded result is private, idempotent and acknowledged without a phone choice', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const other = await joinPhone(api, room, gm, 'Morrow');
  for (const seat of [ada, other]) await api(`${room}/seat`, { token: gm, body: { id: seat.seat, mode: 'approve' } });
  const delivery = publication.delivery.map(entry => ({ ...entry, actions: [] }));
  await api(`${room}/publish`, { token: gm, body: { ...publication, delivery } });
  const result = { id: ada.seat, turn: 1, manual: true, role: 'Fortune Teller', targets: ['Evan', 'Morrow'], message: 'Neither registers as the Villain.' };
  assert.equal((await api(`${room}/result`, { token: ada.token, body: result })).status, 401);
  assert.equal((await api(`${room}/result`, { token: gm, body: { ...result, role: 'Bedmaker' } })).status, 404);
  assert.equal((await api(`${room}/result`, { token: gm, body: result })).status, 200);
  assert.equal((await api(`${room}/result`, { token: gm, body: result })).status, 200);
  const inbox = (await api(`${room}/player`, ada)).data.inbox;
  const messages = inbox.filter(message => message.kind === 'result');
  assert.equal(messages.length, 1);
  const [message] = messages;
  assert.equal(message.replyTo, undefined);
  assert.deepEqual(message.messages, [result.message]);
  assert.equal((await api(`${room}/player`, other)).data.inbox.some(message => message.kind === 'result'), false);
  for (const pending of inbox.filter(message => message.kind === 'info' || message.kind === 'result')) {
    await api(`${room}/acknowledge`, { token: ada.token, body: { id: pending.id } });
  }
  const state = (await api(`${room}/gm`, { token: gm })).data;
  assert.deepEqual(state.manualResults, [{ seatId: ada.seat, role: result.role, targets: result.targets, result: result.message, acknowledged: true }]);
  const action = state.actionRecords.find(record => record.source === 'manual');
  assert.equal(action.status, 'acknowledged');
  assert.equal(action.result.messageId, message.id);
  assert.ok(state.promptReceipts.some(receipt => receipt.name === 'Ada' && receipt.status === 'acknowledged'));
});

test('action instances follow an assignment version and an unassigned seat retains public player state', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  const rows = roster.map((player, index) => ({ ...player, id: `person-${index}`, assignmentVersion: 1 }));
  const publish = (revision, version, delivery = publication.delivery) => api(`${room}/publish`, { token: gm,
    body: { ...publication, revision, roster: rows.map((player, index) => index ? player : { ...player, assignmentVersion: version }), delivery } });
  const read = async () => (await api(`${room}/player`, ada)).data;
  const pending = async () => (await read()).inbox.find(message => message.kind === 'choice' && !message.response);
  assert.equal((await publish(0, 1)).status, 200);
  const first = await pending();
  assert.equal((await publish(1, 2)).status, 200);
  const second = await pending();
  assert.notEqual(second.id, first.id);
  const answers = { 'fortune-0': 'Evan', 'fortune-1': 'Morrow' };
  const submit = id => api(`${room}/choices`, { token: ada.token, body: { id, turn: 1, values: answers } });
  assert.equal((await submit(first.id)).status, 409);
  assert.equal((await submit(second.id)).status, 200);
  assert.equal((await publish(2, 3, publication.delivery.filter(entry => entry.name !== 'Ada'))).status, 200);
  const view = await read();
  assert.equal(view.role, null);
  assert.deepEqual(view.players.find(player => player.name === 'Ada'), { id: 'person-0', name: 'Ada', killed: true, finalVoteUsed: true });
  const state = (await api(`${room}/gm`, { token: gm })).data;
  assert.deepEqual(state.answers, []);
  assert.ok(state.actionRecords.every(record => record.status === 'invalidated'));
});

test('a committed publication can be replayed after a lost response and server restart', async t => {
  const startApi = await start(t);
  const api = await startApi();
  const { room, gm } = await create(api);
  const secondGm = (await api(`${room}/signin`, { body: { password: 'test night' } })).data.token;
  const body = { ...publication, publicationId: 'commit-once' };
  assert.deepEqual((await api(`${room}/publish`, { token: gm, body })).data, { revision: 1 });
  await api.close();
  const restarted = await startApi();
  assert.deepEqual(await restarted(`${room}/publish`, { token: gm, body }), { status: 200, data: { revision: 1 } });
  assert.equal((await restarted(`${room}/publish`, { token: gm, body: { ...body, snapshot: '{"changed":true}' } })).status, 409);
  assert.equal((await restarted(`${room}/publish`, { token: secondGm, body })).status, 409);
  assert.deepEqual((await restarted(`${room}/publish`, { token: gm, body: { ...publication, revision: 1 } })).data, { revision: 2 });
});

test('completed opening cannot be replayed and active opening keeps its turn', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const publish = (phase, turn, revision) => api(`${room}/publish`, { token: gm, body: { ...publication, phase, turn, revision } });
  assert.equal((await publish('opening', 1, 0)).status, 200);
  assert.equal((await publish('opening', 2, 1)).status, 409);
  assert.equal((await publish('day', 2, 1)).status, 200);
  assert.equal((await api(`${room}/gm`, { token: gm })).data.openingCompleted, true);
  assert.equal((await publish('opening', 3, 2)).status, 409);
  assert.equal((await publish('night', 3, 2)).status, 200);
});

test('an active daytime vote exposes the accused and syncs spent final votes until night', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  const rows = roster.map(player => ({ ...player, id: player.name.toLowerCase() }));
  const day = { accusations: [{ accuserId: 'morrow', accuser: 'Morrow', accusedId: 'evan', accused: 'Evan', voted: true }], activeVote: 'morrow' };
  const update = { ...publication, phase: 'day', roster: rows, snapshot: JSON.stringify({ day }) };
  assert.equal((await api(`${room}/publish`, { token: gm, body: update })).status, 200);
  const phone = async () => (await api(`${room}/player`, ada)).data;
  const during = await phone();
  assert.deepEqual(during.dayVote, { player: 'Evan' });
  assert.equal(during.day, undefined);
  assert.equal(during.players.find(player => player.name === 'Ada').finalVoteUsed, true);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...update, phase: 'night', turn: 2, revision: 1 } })).status, 200);
  assert.equal((await phone()).dayVote, undefined);
  assert.equal((await phone()).players.find(player => player.name === 'Ada').finalVoteUsed, true);
});

test('actual alignment is private to the assigned player and updates when the GM changes stance', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  for (const phone of [ada, evan]) await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } });
  const publish = (revision, stance) => api(`${room}/publish`, { token: gm, body: { ...publication, revision,
    snapshot: JSON.stringify({ characters: [{ role: 'Fortune Teller', type: 'townsfolk', player: 'Ada', stance }] }) } });
  assert.equal((await publish(0)).status, 200);
  assert.equal((await api(`${room}/player`, ada)).data.alignment, 'good');
  assert.equal((await publish(1, 'evil')).status, 200);
  assert.equal((await api(`${room}/player`, ada)).data.alignment, 'evil');
  assert.equal((await api(`${room}/player`, evan)).data.alignment, undefined);
  assert.ok((await api(`${room}/town`)).data.players.every(player => player.alignment === undefined));
});

test('reissuing a phone choice keeps its instructions and tracks the newest submission after a removal', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  for (const phone of [ada, evan]) await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } });
  const delivery = publication.delivery.map(entry => ({ ...entry, actions: entry.actions.map(action => ({
    ...action, group: entry.role, expectsResult: true, options: [...action.options, option('Ada')],
  })) }));
  const phoneView = async () => (await api(`${room}/player`, ada)).data;
  const publish = (revision, body) => api(`${room}/publish`, { token: gm, body: { ...publication, revision, delivery, ...body } });
  assert.equal((await publish(0)).status, 200);
  const initial = (await phoneView()).inbox.find(message => message.kind === 'choice');
  const answer = (id, first, second) => api(`${room}/choices`, { token: ada.token,
    body: { id, turn: 1, values: { 'fortune-0': first, 'fortune-1': second } } });
  assert.equal((await answer(initial.id, 'Evan', 'Morrow')).status, 200);
  assert.deepEqual((await phoneView()).pendingResultChoices, [initial.id]);
  assert.equal((await api(`${room}/result`, { token: gm, body: { id: initial.id, turn: 1, message: 'Neither registers as the Villain.' } })).status, 200);
  assert.equal((await publish(1, { removeSeat: evan.seat, roster: roster.filter(player => player.name !== 'Evan') })).status, 200);
  const afterRemoval = await phoneView();
  const superseded = afterRemoval.inbox.find(message => message.kind === 'result' && message.replyTo === initial.id);
  assert.equal(superseded.response.kind, 'closed');
  assert.deepEqual(superseded.messages, ['Neither registers as the Villain.']);
  assert.deepEqual(afterRemoval.pendingResultChoices, []);
  const followUp = afterRemoval.inbox.find(message => message.kind === 'choice' && !message.response);
  assert.deepEqual(followUp.messages, initial.messages);
  assert.equal((await answer(followUp.id, 'Ada', 'Morrow')).status, 200);
  assert.deepEqual((await phoneView()).pendingResultChoices, [followUp.id]);
  assert.equal((await api(`${room}/result`, { token: gm, body: { id: initial.id, turn: 1, message: 'Stale.' } })).status, 404);
});

test('ending a game revokes its GM sessions and pauses play until its password is used again', async t => {
  const api = await (await start(t))();
  const previous = await create(api, 'Morgan');
  const ada = await joinPhone(api, previous.room, previous.gm, 'Ada');
  await api(`${previous.room}/seat`, { token: previous.gm, body: { id: ada.seat, mode: 'approve' } });
  await api(`${previous.room}/publish`, { token: previous.gm, body: publication });
  const next = await create(api, 'Morgan');
  assert.notEqual(next.room, previous.room);
  assert.equal((await api(`${previous.room}/end`, { token: ada.token, body: {} })).status, 401);
  assert.equal((await api(`${previous.room}/end`, { token: previous.gm, body: {} })).status, 200);
  assert.equal((await api(`${previous.room}/end`, { token: previous.gm, body: {} })).status, 200);
  assert.equal((await api(`${previous.room}/gm`, { token: previous.gm })).status, 401);
  const phone = (await api(`${previous.room}/player`, ada)).data;
  assert.equal(phone.ended, true);
  assert.equal((await api(`${previous.room}/choices`, { token: ada.token, body: {} })).status, 409);
  const fresh = (await api(`${next.room}/gm`, { token: next.gm })).data;
  assert.equal(fresh.phase, 'lobby');
  assert.deepEqual(fresh.players, []);
  assert.equal((await api(`${previous.room}/signin`, { body: { password: 'wrong password' } })).status, 401);
  const resumed = (await api(`${previous.room}/signin`, { body: { password: 'test night' } })).data;
  const reopened = (await api(`${previous.room}/gm`, { token: resumed.token })).data;
  assert.equal(reopened.phase, 'night');
  assert.deepEqual(reopened.players, roster);
  assert.equal(reopened.snapshot, publication.snapshot);
  assert.equal((await api(`${previous.room}/player`, ada)).data.ended, undefined);
});

test('lobby edits stay private, Opening reveals one player with their prompt, and Day reveals skipped assignments', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  const snapshot = JSON.stringify({ traits: [
    { role: 'Saint', player: ' ada ' }, { role: 'Lucky', player: 'Ada' }, { role: 'Drunk', player: 'Ada' },
    { role: 'Recluse', player: 'Morrow' },
  ] });
  assert.equal((await api(`${room}/publish`, { token: gm, body: {
    ...publication, snapshot, phase: 'lobby', turn: 0, delivery: publication.delivery.map(entry => ({ ...entry, messages: [], actions: [] })),
  } })).status, 200);
  const pending = (await api(`${room}/player`, ada)).data;
  assert.equal(pending.role, null);
  assert.deepEqual(pending.knownTraits, []);
  assert.equal((await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } })).status, 200);
  assert.equal((await api(`${room}/seat`, { token: gm, body: { id: morrow.seat, mode: 'approve' } })).status, 200);
  const hidden = async phone => {
    const { data } = await api(`${room}/player`, phone);
    assert.equal(data.role, null);
    assert.deepEqual(data.knownTraits, []);
    assert.deepEqual(data.inbox, []);
  };
  await hidden(ada);
  await hidden(morrow);
  const assigned = publication.delivery.map(entry => ({ ...entry, messages: [], actions: [] }));
  assigned[0].role = 'Gossipmonger';
  const publish = async (revision, phase, turn, delivery) => assert.equal((await api(`${room}/publish`, { token: gm,
    body: { ...publication, snapshot, phase, turn, revision, delivery } })).status, 200);
  await publish(1, 'lobby', 0, assigned);
  await hidden(ada);
  await publish(2, 'opening', 1, assigned);
  await hidden(ada);
  await hidden(morrow);
  const action = { id: 'gossipmonger-0', label: 'Choose a player', group: 'Gossipmonger', options: [option('Morrow')] };
  const opening = [{ ...assigned[0], actions: [action], runs: [{ key: 'gossipmonger', version: 1, role: 'Gossipmonger',
    mode: 'choice', text: 'Choose someone to investigate.' }] }, assigned[1]];
  await publish(3, 'opening', 1, opening);
  const { data: revealed } = await api(`${room}/player`, ada);
  assert.equal(revealed.role, 'Gossipmonger');
  assert.deepEqual(revealed.knownTraits, ['Saint', 'Lucky']);
  assert.deepEqual(revealed.inbox.map(message => message.kind), ['choice']);
  assert.deepEqual(revealed.inbox[0].assignment, { role: 'Gossipmonger', traits: ['Saint', 'Lucky'] });
  await hidden(morrow);

  await publish(4, 'day', 2, assigned);
  await publish(5, 'day', 2, assigned);
  const { data: skipped } = await api(`${room}/player`, morrow);
  assert.equal(skipped.role, 'Mad Magician');
  assert.deepEqual(skipped.knownTraits, ['Recluse']);
  assert.deepEqual(skipped.inbox.map(message => message.kind), ['role', 'trait']);
  assert.equal((await api(`${room}/player`, ada)).data.inbox.length, 1);
  assert.deepEqual((await api(`${room}/town`)).data, { phase: 'day', turn: 2, players: roster, gameMaster: defaultGameMaster });
});

test('assigning Saint after approval delivers it privately and never delivers Drunk', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  for (const player of [ada, evan]) await api(`${room}/seat`, { token: gm, body: { id: player.seat, mode: 'approve' } });
  const snapshot = JSON.stringify({ traits: [{ role: 'Saint', player: 'Ada' }, { role: 'Drunk', player: 'Ada' }] });
  const update = { ...publication, snapshot };
  assert.equal((await api(`${room}/publish`, { token: gm, body: update })).status, 200);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...update, revision: 1 } })).status, 200);
  const { data } = await api(`${room}/player`, ada);
  assert.deepEqual(data.knownTraits, ['Saint']);
  assert.deepEqual(data.inbox.filter(item => item.kind === 'trait').map(item => item.traits), [['Saint']]);
  assert.deepEqual((await api(`${room}/player`, evan)).data.inbox, []);
});

test('bundles a newly revealed trait into opening information when it is already included there', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  const opening = {
    ...publication, phase: 'opening',
    snapshot: JSON.stringify({ traits: [{ role: 'Saint', player: 'Ada' }] }),
    delivery: [{ name: 'Ada', role: 'Fortune Teller', messages: ['You have the Saint trait.'], actions: [] }],
  };
  assert.equal((await api(`${room}/publish`, { token: gm, body: opening })).status, 200);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...opening, revision: 1 } })).status, 200);
  const { data } = await api(`${room}/player`, ada);
  assert.deepEqual(data.knownTraits, ['Saint']);
  assert.deepEqual(data.inbox.map(message => message.kind), ['info']);
  assert.deepEqual(data.inbox[0].assignment, { role: 'Fortune Teller', traits: ['Saint'] });
});

test('publishing a confirmed removal atomically clears the player’s seat and roster entry', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  assert.equal((await api(`${room}/publish`, { token: gm, body: publication })).status, 200);
  const removal = { ...publication, revision: 1, removeSeat: ada.seat,
    roster: roster.filter(player => player.name !== 'Ada'), delivery: publication.delivery.filter(player => player.name !== 'Ada') };
  assert.equal((await api(`${room}/publish`, { token: gm, body: removal })).status, 200);
  const { data } = await api(`${room}/gm`, { token: gm });
  assert.equal(data.seats.some(seat => seat.name === 'Ada'), false);
  assert.equal(data.players.some(player => player.name === 'Ada'), false);
  assert.equal((await api(`${room}/player`, ada)).status, 401);
  assert.equal((await api(`${room}/join`, { body: { name: 'Ada' } })).status, 201);
});

test('a GM can send a phase message privately to an approved phone', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  const message = { id: ada.seat, message: 'Choose two players.' };
  assert.equal((await api(`${room}/note`, { token: gm, body: message })).status, 403);
  for (const phone of [ada, morrow]) assert.equal((await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } })).status, 200);
  assert.equal((await api(`${room}/publish`, { token: gm, body: publication })).status, 200);
  assert.equal((await api(`${room}/note`, { token: morrow.token, body: message })).status, 401);
  assert.equal((await api(`${room}/note`, { token: gm, body: message })).status, 200);
  const notes = (await api(`${room}/player`, ada)).data.inbox.filter(item => item.kind === 'note');
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0].messages, [message.message]);
  assert.equal((await api(`${room}/player`, morrow)).data.inbox.some(item => item.kind === 'note'), false);
  assert.deepEqual((await api(`${room}/town`)).data, { phase: 'night', turn: 1, players: roster, gameMaster: defaultGameMaster });
});

test('delivered information and acknowledgments survive republishes, phase changes and restarts', async t => {
  const restart = await start(t);
  const api = await restart();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  for (const player of [ada, evan]) await api(`${room}/seat`, { token: gm, body: { id: player.seat, mode: 'approve' } });
  const opening = { ...publication, phase: 'opening', delivery: [{ name: 'Ada', role: 'Oracle', messages: ['An opening clue'], actions: [] }] };
  assert.equal((await api(`${room}/publish`, { token: gm, body: opening })).status, 200);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...opening, revision: 1 } })).status, 200);
  const before = (await api(`${room}/player`, ada)).data.inbox;
  assert.deepEqual(before.map(item => item.kind), ['info']);
  const { id } = before[0];
  assert.equal((await api(`${room}/acknowledge`, { token: evan.token, body: { id } })).status, 404);
  assert.equal((await api(`${room}/acknowledge`, { token: ada.token, body: { id } })).status, 200);
  const first = (await api(`${room}/player`, ada)).data.inbox[0];
  const day = { ...opening, phase: 'day', turn: 2, revision: 2, delivery: [{ ...opening.delivery[0], messages: [] }] };
  assert.equal((await api(`${room}/publish`, { token: gm, body: day })).status, 200);
  const reopened = await restart();
  assert.equal((await reopened(`${room}/acknowledge`, { token: ada.token, body: { id } })).status, 200);
  const messages = (await reopened(`${room}/player`, ada)).data.inbox;
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0], first);
  assert.equal(first.phase, 'opening');
  assert.equal(first.response.kind, 'acknowledged');
  assert(Date.parse(first.sentAt) <= Date.parse(first.response.at));
});

test('the GM can resend current bluffs to a late Villain and keep their history when replacing a phone', async t => {
  const api = await (await start(t))();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  await api(`${room}/seat`, { token: gm, body: { id: ada.seat, mode: 'approve' } });
  const characters = selected => [
    { role: 'Fortune Teller', type: 'townsfolk', player: 'Ada' },
    { role: 'Mad Magician', type: 'villain', player: 'Morrow' },
    { role: 'Oracle', type: 'townsfolk', sharedWithVillainIfUnused: selected === 'Oracle' },
    { role: 'Bedmaker', type: 'townsfolk', sharedWithVillainIfUnused: selected === 'Bedmaker' },
    { role: 'Spy', type: 'minion', sharedWithVillainIfUnused: true },
  ];
  const publish = (revision, selected) => api(`${room}/publish`, { token: gm, body: { ...publication, phase: 'day', turn: 2, revision,
    snapshot: JSON.stringify({ characters: characters(selected), traits: [] }),
    delivery: publication.delivery.map(entry => ({ ...entry, messages: [], actions: [] })),
  } });
  assert.equal((await publish(0, 'Oracle')).status, 200);
  const villain = await joinPhone(api, room, gm, 'Morrow');
  const send = (id, token = gm) => api(`${room}/bluffs`, { token, body: { id } });
  assert.equal((await send(villain.seat)).status, 403);
  assert.equal((await send(ada.seat)).status, 409);
  await api(`${room}/seat`, { token: gm, body: { id: villain.seat, mode: 'approve' } });
  assert.equal((await send(villain.seat, villain.token)).status, 401);
  assert.equal((await send(villain.seat)).status, 200);
  assert.deepEqual((await api(`${room}/player`, villain)).data.inbox.find(message => message.kind === 'bluffs').roles, ['Oracle']);
  assert.equal((await api(`${room}/player`, ada)).data.inbox.some(message => message.kind === 'bluffs'), false);

  assert.equal((await api(`${room}/seat`, { token: gm, body: { id: villain.seat, mode: 'replace' } })).status, 200);
  assert.equal((await api(`${room}/player`, villain)).status, 401);
  assert.equal((await api(`${room}/seat`, { token: gm, body: { id: villain.seat, mode: 'approve' } })).status, 409);
  const replacement = await joinPhone(api, room, gm, 'Morrow');
  assert.equal(replacement.seat, villain.seat);
  assert.deepEqual((await api(`${room}/player`, replacement)).data.inbox, []);
  await api(`${room}/seat`, { token: gm, body: { id: replacement.seat, mode: 'approve' } });
  assert.equal((await publish(1, 'Bedmaker')).status, 200);
  assert.equal((await send(replacement.seat)).status, 200);
  const phone = (await api(`${room}/player`, replacement)).data;
  assert.equal(phone.role, 'Mad Magician');
  assert.deepEqual(phone.inbox.filter(message => message.kind === 'bluffs').map(message => message.roles), [['Oracle'], ['Bedmaker']]);
  assert.equal(phone.inbox.filter(message => message.kind === 'role').length, 1);
  assert.equal((await api(`${room}/player`, villain)).status, 401);
});

test('private conversations are scoped to participants and the storyteller, with persistent reply requirements', async t => {
  const restart = await start(t);
  const api = await restart();
  const { room, gm } = await create(api);
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  const morrow = await joinPhone(api, room, gm, 'Morrow');
  assert.equal((await api(`${room}/message`, { token: ada.token, body: { to: evan.seat, body: 'Secret' } })).status, 403);
  for (const player of [ada, evan, morrow]) await api(`${room}/seat`, { token: gm, body: { id: player.seat, mode: 'approve' } });
  const send = (token, to, body, mode) => api(`${room}/message`, { token, body: { to, body, mode } });
  assert.equal((await send(ada.token, evan.seat, 'Secret', 'reply')).status, 400);
  assert.equal((await send(ada.token, evan.seat, 'Secret', 'optional')).status, 200);
  assert.equal((await send(gm, evan.seat, 'Read only', 'optional')).status, 200);
  assert.equal((await send(gm, evan.seat, 'Confirm this', 'acknowledge')).status, 200);
  assert.equal((await send(gm, evan.seat, 'Tell me more', 'reply')).status, 200);
  const playerLog = async (request, player) => (await request(`${room}/player`, player)).data.directMessages;
  assert.deepEqual(await playerLog(api, morrow), []);
  assert.deepEqual((await playerLog(api, ada)).map(message => message.body), ['Secret']);
  const [secret, optional, acknowledgment, reply] = await playerLog(api, evan);
  assert.equal((await api(`${room}/message-read`, { token: morrow.token, body: { id: secret.id } })).status, 404);
  assert.equal((await api(`${room}/message-read`, { token: evan.token, body: { id: reply.id } })).status, 200);
  const respond = (token, id, body) => api(`${room}/message-respond`, { token, body: { id, body } });
  assert.equal((await respond(ada.token, acknowledgment.id)).status, 404);
  assert.equal((await respond(evan.token, optional.id)).status, 400);
  assert.equal((await respond(evan.token, reply.id, '   ')).status, 400);
  assert.equal((await respond(evan.token, acknowledgment.id)).status, 200);
  assert.equal((await respond(evan.token, reply.id, 'My required reply')).status, 200);
  assert.equal((await respond(evan.token, reply.id, 'Duplicate')).status, 200);
  const reopened = await restart();
  const { data: gmView } = await reopened(`${room}/gm`, { token: gm });
  assert.deepEqual(gmView.directMessages.map(message => message.body), ['Secret', 'Read only', 'Confirm this', 'Tell me more', 'My required reply']);
  assert.equal(gmView.directMessages[0].seenAt, undefined);
  assert(gmView.directMessages[1].seenAt);
  assert(gmView.directMessages[2].response.at);
  assert(gmView.directMessages[3].response.at);
  assert.equal(gmView.directMessages[4].replyTo, reply.id);
  assert.equal(gmView.directMessages[4].to.id, 'storyteller');
  assert.equal((await reopened(`${room}/town`)).data.directMessages, undefined);
});

test('only the GM can lock and reveal the synced final roster, and reset clears play without disconnecting phones', async t => {
  const listen = await start(t);
  let api = await listen();
  const { room, gm } = await create(api, 'Morgan');
  const ada = await joinPhone(api, room, gm, 'Ada');
  const evan = await joinPhone(api, room, gm, 'Evan');
  const guest = await joinPhone(api, room, gm, 'Guest');
  for (const phone of [ada, evan]) {
    assert.equal((await api(`${room}/seat`, { token: gm, body: { id: phone.seat, mode: 'approve' } })).status, 200);
  }
  const update = {
    revision: 0, phase: 'night', turn: 1,
    roster: [
      { id: ada.seat, name: 'Ada', killed: true, finalVoteUsed: true },
      { id: evan.seat, name: 'Evan', killed: false, finalVoteUsed: false },
      { id: 'roster-only', name: 'Off Phone', killed: false, finalVoteUsed: false },
    ],
    delivery: [
      { name: 'Ada', role: 'Oracle', messages: ['A secret clue.'], actions: [] },
      { name: 'Evan', role: 'Mastermind', messages: [], actions: [] },
    ],
    snapshot: JSON.stringify({
      characters: [
        { role: 'Oracle', type: 'townsfolk', player: 'Ada' },
        { role: 'Mastermind', type: 'outsiderEvil', stance: 'good', player: 'Evan' },
      ],
      traits: [{ role: 'Drunk', player: 'Evan' }, { role: 'Saint', player: 'Ada' }],
      playerStates: [{ name: 'Ada', dead: false }, { name: 'Evan', dead: false }],
    }),
  };
  assert.equal((await api(`${room}/publish`, { token: gm, body: update })).status, 200);
  assert.equal((await api(`${room}/message`, { token: ada.token, body: { to: 'storyteller', body: 'Private conversation' } })).status, 200);
  const finish = { outcome: 'mastermind-evil', gameNumber: 0, revision: 1 };
  assert.equal((await api(`${room}/finish`, { token: ada.token, body: finish })).status, 401);
  assert.equal((await api(`${room}/finish`, { token: gm, body: { ...finish, outcome: ['evil'] } })).status, 400);
  assert.equal((await api(`${room}/finish`, { token: gm, body: { ...finish, revision: 0 } })).status, 409);
  const prior = (await api(`${room}/player`, { token: ada.token })).data;
  assert.equal(prior.finalResults, undefined);
  assert.doesNotMatch(JSON.stringify(prior), /Mastermind|Drunk/);

  const final = await api(`${room}/finish`, { token: gm, body: finish });
  assert.equal(final.status, 200);
  assert.equal(final.data.outcome, 'mastermind-evil');
  assert.deepEqual(final.data.players.find(player => player.name === 'Evan'), {
    id: evan.seat, name: 'Evan', killed: false, finalVoteUsed: false, role: 'Mastermind', type: 'outsiderEvil', alignment: 'good', traits: ['Drunk'],
  });
  assert.equal(final.data.players.find(player => player.name === 'Ada').killed, false);
  assert.doesNotMatch(JSON.stringify(final.data), /A secret clue|Private conversation/);
  assert.deepEqual((await api(`${room}/finish`, { token: gm, body: finish })).data, final.data);
  assert.equal((await api(`${room}/finish`, { token: gm, body: { ...finish, outcome: 'good' } })).status, 409);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...update, revision: 2 } })).status, 409);
  assert.equal((await api(`${room}/message`, { token: ada.token, body: { to: 'storyteller', body: 'After the game' } })).status, 409);
  await api.close();
  api = await listen();
  for (const phone of [ada, evan]) {
    const player = (await api(`${room}/player`, { token: phone.token })).data;
    assert.equal(player.ended, true);
    assert.deepEqual(player.finalResults, final.data);
  }
  assert.equal((await api(`${room}/town`)).data.finalResults, undefined);
  assert.equal((await api(`${room}/player`, { token: guest.token })).data.finalResults, undefined);

  assert.equal((await api(`${room}/reset`, { token: ada.token, body: { gameNumber: 0 } })).status, 401);
  assert.equal((await api(`${room}/reset`, { token: gm, body: { gameNumber: 0 } })).status, 200);
  const reset = (await api(`${room}/gm`, { token: gm })).data;
  assert.equal(reset.phase, 'lobby');
  assert.equal(reset.gameNumber, 1);
  assert.equal(reset.turn, 2);
  assert.equal(reset.revision, 3);
  assert.equal(reset.snapshot, null);
  assert.equal(reset.ended, undefined);
  assert.equal(reset.finalResults, undefined);
  assert.equal(reset.openingCompleted, false);
  assert.deepEqual(reset.answers, []);
  assert.deepEqual(reset.directMessages, []);
  assert.deepEqual(reset.actionRecords, []);
  assert.equal(reset.players.length, 3);
  assert.ok(reset.players.every(player => !player.killed && !player.finalVoteUsed));
  assert.deepEqual(reset.seats.map(seat => seat.approved), [true, true, false]);
  const player = (await api(`${room}/player`, { token: ada.token })).data;
  assert.equal(player.approved, true);
  assert.equal(player.role, null);
  assert.deepEqual(player.inbox, []);
  assert.deepEqual(player.knownTraits, []);
  assert.deepEqual(player.directMessages, []);
  assert.equal((await api(`${room}/reset`, { token: gm, body: { gameNumber: 0 } })).status, 409);
  assert.equal((await api(`${room}/end`, { token: gm, body: {} })).status, 409);
  assert.equal((await api(`${room}/message`, { token: ada.token, body: { to: 'storyteller', body: 'Old draft' } })).status, 409);
  assert.equal((await api(`${room}/message`, { token: ada.token, body: { to: 'storyteller', body: 'New game', gameNumber: 1 } })).status, 200);
  assert.equal((await api(`${room}/publish`, { token: gm, body: { ...update, revision: 3, phase: 'opening', turn: 3 } })).status, 200);
  assert.equal((await api(`${room}/finish`, { token: gm, body: { outcome: 'good', gameNumber: 1, revision: 4 } })).status, 200);
  assert.equal((await api(`${room}/end`, { token: gm, body: { gameNumber: 1 } })).status, 200);
  assert.equal((await api(`${room}/player`, { token: ada.token })).data.finalResults.outcome, 'good');
});
