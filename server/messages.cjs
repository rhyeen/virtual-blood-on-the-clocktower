const { randomUUID } = require('node:crypto');

const storyteller = { id: 'storyteller', name: 'Storyteller' };
const gameMaster = room => room.gameMasterName ? { id: storyteller.id, name: room.gameMasterName } : storyteller;
const modes = new Set(['optional', 'acknowledge', 'reply']);
const contact = ({ id, name }) => ({ id, name });

function privateMessages(room, actor, action, body, requireValue) {
  const messages = room.directMessages || [];
  const time = new Date().toISOString();
  if (action === 'message') {
    const player = room.seats.find(seat => seat.approved && seat.id === body.to);
    const recipient = body.to === storyteller.id ? gameMaster(room) : player && contact(player);
    requireValue(recipient && recipient.id !== actor.id, 404, 'This player is unavailable.');
    const mode = body.mode ?? 'optional';
    requireValue(modes.has(mode) && (actor.id === storyteller.id || mode === 'optional'), 400, 'Only the storyteller can require a response.');
    const message = { id: randomUUID(), from: actor, to: recipient, body: messageText(body.body, requireValue), mode, sentAt: time };
    return [...messages, message];
  }
  const index = messages.findIndex(message => message.id === body.id && message.to.id === actor.id);
  requireValue(index >= 0, 404, 'This private message is unavailable.');
  const original = messages[index];
  if (action === 'message-read') {
    return messages.map((message, position) => position <= index && message.to.id === actor.id && message.from.id === original.from.id && !message.seenAt ?
      { ...message, seenAt: time } : message);
  }
  requireValue(original.mode !== 'optional', 400, 'This message does not require a response.');
  if (original.response) return messages;
  const result = [...messages];
  result[index] = { ...original, seenAt: original.seenAt || time, response: { at: time } };
  if (original.mode === 'reply') {
    const reply = { id: randomUUID(), from: actor, to: gameMaster(room), body: messageText(body.body, requireValue), mode: 'optional', sentAt: time, replyTo: original.id };
    result.push(reply);
  }
  return result;
}

function messageText(value, requireValue) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= 3000, 400, 'Enter a message up to 3000 characters.');
  return value.trim();
}

module.exports = { contact, gameMaster, privateMessages };
