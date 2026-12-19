const { randomUUID } = require('node:crypto');

const key = name => name.trim().toLowerCase();
const playerByName = (room, name) => room.roster.find(player => key(player.name) === key(name));
const assignment = (room, seat) => room.delivery.find(entry => key(entry.name) === key(seat.name));
const actionRun = (entry, group) => entry?.runs?.find(run => run.role === group && run.mode !== 'info');

function selectionsFor(room, selections) {
  return selections.map(({ action, value }) => ({ action, value, targetId: playerByName(room, value)?.id }));
}

function createAction(room, seat, role, group, source, messageId) {
  const player = playerByName(room, seat.name);
  return { id: messageId ?? randomUUID(), seatId: seat.id, playerId: player?.id ?? seat.id, assignmentVersion: player?.assignmentVersion,
    role, group, source, turn: room.turn, phase: room.phase, messageId, status: 'open' };
}

function actionRecords(room) {
  if (room.actionRecords) return room.actionRecords;
  return room.seats.flatMap(seat => seat.inbox.flatMap(message => {
    if (message.kind !== 'choice' || message.turn !== room.turn || message.response?.kind === 'closed') return [];
    const group = message.actions[0].group;
    const record = createAction(room, seat, assignment(room, seat)?.role ?? group, group, 'phone', message.id);
    record.actionIds = message.actions.map(action => action.id);
    const answers = (room.answers || []).filter(answer => answer.seatId === seat.id && answer.turn === room.turn && record.actionIds.includes(answer.action));
    if (message.response?.kind === 'answered' && answers.length === record.actionIds.length) {
      record.status = 'answered';
      record.selections = selectionsFor(room, answers);
    }
    return [record];
  }));
}

const active = (room, record) => record.turn === room.turn && record.status !== 'invalidated' && record.status !== 'closed';

function roomAnswers(room) {
  if (!room.actionRecords) return room.answers || [];
  return room.actionRecords.flatMap(record => {
    if (!active(room, record) || record.source !== 'phone' || !record.selections) return [];
    const seat = room.seats.find(seat => seat.id === record.seatId);
    if (!seat) return [];
    return record.selections.map(({ action, value, targetId }) => ({
      seatId: seat.id, name: seat.name, action, value: room.roster.find(player => targetId && player.id === targetId)?.name ?? value,
      turn: record.turn, instanceId: record.id, playerId: record.playerId, role: record.role, assignmentVersion: record.assignmentVersion,
      promptVersion: record.promptVersion,
    }));
  });
}

function updateActionRecords(previous, next) {
  return actionRecords(previous).map(record => {
    if (!active(next, record)) return record;
    const seat = next.seats.find(seat => seat.id === record.seatId);
    const owner = seat && playerByName(next, seat.name);
    const nextEntry = seat && assignment(next, seat);
    const role = nextEntry?.role;
    const beforeRun = seat && actionRun(assignment(previous, seat), record.group);
    const afterRun = actionRun(nextEntry, record.group);
    const replaced = beforeRun?.version !== afterRun?.version || beforeRun?.key !== afterRun?.key || beforeRun?.mode !== afterRun?.mode;
    const missingTarget = record.selections?.some(target => target.targetId
      ? !next.roster.some(player => player.id === target.targetId) : !playerByName(next, target.value));
    if (!seat || !owner || (owner.id && owner.id !== record.playerId && record.playerId !== seat.id) ||
      (record.assignmentVersion !== undefined && owner.assignmentVersion !== record.assignmentVersion) ||
      (role ? role !== record.role : !!owner.id) || missingTarget || replaced) return { ...record, status: 'invalidated' };
    return owner.id && (record.playerId !== owner.id || record.assignmentVersion === undefined)
      ? { ...record, playerId: owner.id, assignmentVersion: owner.assignmentVersion } : record;
  });
}

function syncOpenActions(room) {
  const records = [...actionRecords(room)];
  for (const seat of room.seats) {
    for (const message of seat.inbox) {
      if (message.kind !== 'choice' || message.turn !== room.turn) continue;
      const index = records.findIndex(record => record.messageId === message.id);
      if (index === -1 && !message.response) {
        const group = message.actions[0].group;
        records.push({ ...createAction(room, seat, assignment(room, seat)?.role ?? group, group, 'phone', message.id),
          actionIds: message.actions.map(action => action.id), promptVersion: message.promptVersion });
      } else if (index !== -1 && records[index].status === 'open' && message.response?.kind === 'closed') {
        records[index] = { ...records[index], status: 'closed' };
      }
    }
  }
  return records;
}

function recordAction(room, seat, { source, role, group, selections, messageId, result }) {
  const records = [...actionRecords(room)];
  const values = selectionsFor(room, selections);
  const index = records.findIndex(record => active(room, record) && record.seatId === seat.id && record.role === role && record.group === group &&
    (source === 'phone' ? (messageId ? record.messageId === messageId : record.status === 'open') : record.source === 'manual'));
  const previous = index === -1 ? undefined : records[index];
  const changed = previous && JSON.stringify(previous.selections) !== JSON.stringify(values);
  const record = { ...((previous && !changed) || previous?.status === 'open' ? previous : createAction(room, seat, role, group, source, messageId)),
    actionIds: selections.map(entry => entry.action), selections: values, status: result ? 'result-sent' : !changed && previous?.result ? previous.status : 'answered',
    ...(result && { result }) };
  if (index === -1) records.push(record);
  else if (previous.selections && changed) {
    records[index] = { ...previous, status: 'invalidated' };
    records.push(record);
  } else records[index] = record;
  return records;
}

function acknowledgeAction(room, messageId, time) {
  return actionRecords(room).map(record => active(room, record) && record.result?.messageId === messageId
    ? { ...record, status: 'acknowledged', result: { ...record.result, acknowledgedAt: time } } : record);
}

module.exports = { actionRecords, roomAnswers, updateActionRecords, syncOpenActions, recordAction, acknowledgeAction };
