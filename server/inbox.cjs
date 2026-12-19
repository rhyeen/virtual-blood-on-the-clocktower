const { randomUUID } = require('node:crypto');
const { actionRecords, roomAnswers } = require('./actionRecords.cjs');

function addMessage(room, inbox, details, time) {
  inbox.push({ id: randomUUID(), phase: room.phase, turn: room.turn, sentAt: time, ...details });
}

function messageGroups(actions) {
  const groups = new Map();
  for (const action of actions) {
    if (!groups.has(action.group)) groups.set(action.group, []);
    groups.get(action.group).push(action);
  }
  return groups;
}

function sameActions(first, second) {
  return first.length === second.length && first.every(action => second.some(other => other.id === action.id));
}

function syncInbox(room, seat, entry, previousRole, time) {
  if (!seat.approved) return seat;
  const inbox = [...seat.inbox];
  const role = entry?.role || null;
  if (role && role !== previousRole) addMessage(room, inbox, { kind: 'role', role, messages: [] }, time);

  const groups = messageGroups(entry?.actions || []);
  const runs = entry?.runs ?? [];
  const choiceRuns = new Map(runs.filter(run => run.mode === 'choice').map(run => [run.role, run]));
  const matchesRun = (message, run) => message.promptKey === run?.key && message.promptVersion === run?.version;
  const delivered = new Set(inbox.filter(message => message.turn === room.turn && message.kind !== 'note').flatMap(message => message.messages));
  const messages = [...new Set(entry?.messages)].filter(message => !delivered.has(message));
  const answers = new Map(roomAnswers(room).filter(answer => answer.seatId === seat.id && answer.turn === room.turn)
    .map(answer => [answer.action, answer.value]));
  const invalidated = new Set(actionRecords(room).filter(record => record.seatId === seat.id &&
    record.status === 'invalidated').flatMap(record => [record.messageId, record.result?.messageId]));
  for (const [index, message] of inbox.entries()) {
    if (message.response) continue;
    if (message.kind === 'result' && invalidated.has(message.id)) {
      inbox[index] = { ...message, response: { kind: 'closed', at: time } };
    }
    if (message.kind === 'info' && message.promptKey && message.turn === room.turn &&
      !runs.some(run => matchesRun(message, run))) inbox[index] = { ...message, response: { kind: 'closed', at: time } };
    if (message.kind !== 'choice') continue;
    const group = message.actions[0].group;
    const current = message.turn === room.turn && groups.get(group);
    if (current && !invalidated.has(message.id) && matchesRun(message, choiceRuns.get(group)) && sameActions(current, message.actions)) {
      inbox[index] = { ...message, actions: current };
      groups.delete(group);
    } else {
      inbox[index] = { ...message, response: { kind: 'closed', at: time } };
    }
  }
  for (const actions of groups.values()) {
    const run = choiceRuns.get(actions[0].group);
    const answered = actions.every(action => answers.has(action.id));
    if (answered && inbox.some(message => message.kind === 'choice' && message.turn === room.turn &&
      message.response?.kind === 'answered' && matchesRun(message, run) && sameActions(message.actions, actions))) continue;
    const response = answered ? { response: { kind: 'answered', at: null, values: answerLabels(actions, answers) } } : {};
    const previous = inbox.findLast(message => message.kind === 'choice' && message.turn === room.turn &&
      message.actions[0].group === actions[0].group);
    const instructions = previous ? entry.messages.filter(text => previous.messages.includes(text)) : [];
    const contents = run ? (run.text ? [run.text] : []) : [...new Set([...instructions, ...messages.splice(0)])];
    addMessage(room, inbox, { kind: 'choice', messages: contents, actions, ...response,
      ...(run && { promptKey: run.key, promptVersion: run.version }) }, time);
  }
  for (const run of runs) {
    if (run.mode !== 'info' || !run.text || inbox.some(message => message.kind === 'info' && message.turn === room.turn && matchesRun(message, run))) continue;
    addMessage(room, inbox, { kind: 'info', messages: [run.text], promptKey: run.key, promptVersion: run.version }, time);
  }
  if (messages.length) addMessage(room, inbox, { kind: 'info', messages }, time);
  return { ...seat, inbox };
}

function answerLabels(actions, answers) {
  return actions.map(action => ({ label: action.label, value: action.options.find(option => option.value === answers.get(action.id))?.label || answers.get(action.id) }));
}

function answeredChoices(room, seat) {
  const actions = new Set(roomAnswers(room).filter(answer => answer.seatId === seat.id && answer.turn === room.turn).map(answer => answer.action));
  const latest = new Map();
  for (const message of seat.inbox) {
    if (message.kind === 'choice' && message.turn === room.turn) latest.set(message.actions[0].group, message);
  }
  return [...latest.values()].filter(message => message.response?.kind === 'answered' &&
    message.actions.every(action => actions.has(action.id)));
}

function importInbox(room, seat, entry) {
  const { history = [], ...player } = seat;
  const inbox = [];
  for (const record of history) {
    const note = record.phase === 'GM note';
    const phase = history.find(item => item.turn === record.turn && item.phase !== 'GM note')?.phase;
    addMessage(record, inbox, {
      phase: note ? (record.turn === room.turn ? room.phase : phase ?? null) : record.phase,
      kind: note ? 'note' : 'info', messages: record.messages, response: { kind: 'archived', at: null },
    }, null);
  }
  return syncInbox(room, { ...player, inbox }, entry, null, null);
}

module.exports = { addMessage, answeredChoices, answerLabels, importInbox, syncInbox };
