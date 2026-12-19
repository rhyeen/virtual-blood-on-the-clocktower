import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as api from './api';
import { PlayerRoom, storyteller } from './api';
import { RoomApp } from './RoomApp';
import * as roomSync from './useRoom';

const id = 'player-view-test';
const contact = { id: 'another-phone', name: 'Avery Lee' };
const date = '2026-12-18T22:30:00.000Z';
const room: PlayerRoom = {
  name: 'Jordan Reyes', approved: true, selfId: 'test-phone', role: 'Oracle', phase: 'day', turn: 2,
  gameMaster: storyteller,
  knownTraits: [],
  players: [{ name: 'Jordan Reyes', killed: false, finalVoteUsed: false }, { name: contact.name, killed: true, finalVoteUsed: true }],
  contacts: [storyteller, contact], directMessages: [], inbox: [
    { id: 'opening', kind: 'info', phase: 'opening', turn: 1, sentAt: date, messages: ['Your private opening instruction.'],
      response: { kind: 'acknowledged', at: date } },
  ],
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => localStorage.setItem(api.tokenKey(id, false), 'phone-token'));
afterEach(() => {
  jest.restoreAllMocks();
  localStorage.removeItem(api.tokenKey(id, false));
  localStorage.removeItem(`clocktower:${id}:${room.selfId}:deductions`);
  localStorage.removeItem(`clocktower:${id}:${room.selfId}:zoom-night`);
  localStorage.removeItem(`clocktower:${id}:player:jordan reyes:deductions`);
  jest.useRealTimers();
});

function view(data: PlayerRoom) {
  const listener = jest.spyOn(roomSync, 'useRoom').mockReturnValue({ data, error: undefined });
  const { rerender, unmount } = render(<RoomApp id={id} gm={false} />);
  return { unmount, update: (next: PlayerRoom) => {
    listener.mockReturnValue({ data: next, error: undefined });
    rerender(<RoomApp id={id} gm={false} />);
  } };
}

test('reveals the role name and icon in the same modal as the opening instruction', async () => {
  jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const message: api.PlayerMessage = {
    id: 'first-opening', kind: 'info', phase: 'opening', turn: 1, sentAt: date, messages: ['Your private opening instruction.'],
    assignment: { role: 'Oracle', traits: ['Lucky'] },
  };
  view({ ...room, phase: 'opening', turn: 1, knownTraits: ['Lucky'], inbox: [message] });
  const opening = within(screen.getByRole('dialog', { name: 'Opening information' }));
  expect(opening.getByText('Oracle').closest('.assigned-identity')?.querySelector('svg')).toBeVisible();
  expect(opening.getByText('Lucky')).toBeVisible();
  expect(opening.getByText('Your private opening instruction.')).toBeVisible();
  expect(opening.queryByText(/privately ask the Storyteller/)).not.toBeInTheDocument();
  fireEvent.click(opening.getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Oracle', exact: true }));
  const role = within(screen.getByRole('dialog', { name: 'Oracle' }));
  expect(role.getByText(/privately ask the Storyteller/)).toBeVisible();
  expect(role.getByText('Your private opening instruction.')).toBeVisible();
});

test('the town shows your role, and the catalog opens public details for other roles', () => {
  const { update } = view(room);
  const town = within(screen.getByRole('region', { name: 'Town roster' }));
  expect(town.getByText('(You)')).toBeVisible();
  expect(town.getByRole('button', { name: 'Storyteller' })).toBeEnabled();
  expect(town.getByRole('button', { name: contact.name })).toBeEnabled();
  expect(town.getByText('Final vote used')).toBeVisible();
  expect(screen.getByText('Day')).toBeVisible();
  fireEvent.click(town.getByRole('button', { name: 'Unknown' }));
  const unknown = within(screen.getByRole('dialog', { name: 'Unknown' }));
  expect(unknown.getByText('Click on the player’s name to assign a possible role.')).toBeVisible();
  fireEvent.click(unknown.getByRole('button', { name: 'Close' }));
  expect(town.getByRole('button', { name: 'Oracle' })).toHaveAttribute('data-role-category', 'Townsfolk');
  fireEvent.click(town.getByRole('button', { name: 'Oracle' }));
  const own = within(screen.getByRole('dialog', { name: 'Oracle' }));
  expect(own.getByText('Your private opening instruction.')).toBeVisible();
  fireEvent.click(own.getByRole('button', { name: 'Close' }));
  const tabs = within(screen.getByRole('navigation', { name: 'Player screens' }));
  expect(tabs.getAllByRole('button').map(button => button.textContent)).toEqual(['Town', 'Roles', 'Message History']);
  fireEvent.click(tabs.getByRole('button', { name: 'Roles' }));
  expect(screen.queryByText(/privately ask the Storyteller/)).not.toBeInTheDocument();
  const grandparent = within(screen.getByRole('region', { name: 'Townsfolk' })).getByRole('button', { name: 'Grandparent' });
  fireEvent.click(grandparent);
  expect(screen.getByText(/You start knowing a good player’s role/)).toBeVisible();
  expect(screen.queryByText('Your private opening instruction.')).not.toBeInTheDocument();
  update({ ...room, phase: 'night', turn: 3 });
  expect(screen.getByText('Night')).toBeVisible();
});

test('the current role displays the assigned alignment and only its own opening information', () => {
  const oracle: api.PlayerMessage = { kind: 'role', role: 'Oracle', id: 'old-role', phase: 'lobby', turn: 0, sentAt: date,
    messages: [], response: { kind: 'acknowledged', at: date } };
  const spy: api.PlayerMessage = { ...oracle, role: 'Spy', id: 'new-role', phase: 'opening', turn: 1 };
  const clue: api.PlayerMessage = { ...room.inbox[0], id: 'new-clue', messages: ['Your new private instruction.'] };
  const changed: PlayerRoom = { ...room, role: 'Spy', alignment: 'good', inbox: [oracle, ...room.inbox, spy, clue] };
  const { update } = view(changed);
  fireEvent.click(screen.getByRole('button', { name: 'Spy' }));
  const sheet = within(screen.getByRole('dialog', { name: 'Spy' }));
  expect(sheet.getByText('Minions · Good')).toBeVisible();
  expect(sheet.getByText('Your new private instruction.')).toBeVisible();
  expect(sheet.queryByText('Your private opening instruction.')).not.toBeInTheDocument();
  update({ ...changed, alignment: 'evil' });
  expect(sheet.getByText('Minions · Evil')).toBeVisible();
  fireEvent.click(sheet.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Message History' }));
  expect(screen.getByText('Your private opening instruction.')).toBeInTheDocument();
});

test('game messages require an acknowledgment or valid choice and can be reviewed in the same modal', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const info: api.PlayerMessage = { id: 'info', kind: 'info', phase: 'night', turn: 3, sentAt: date, messages: ['The storyteller sent information.'] };
  const choice: api.PlayerMessage = { id: 'choice', kind: 'choice', phase: 'night', turn: 3, sentAt: date,
    messages: ['Choose another player.'], actions: [{ id: 'spy', label: 'Spy target', group: 'Spy', options: [{ value: contact.name, label: contact.name }] }] };
  const { update } = view({ ...room, phase: 'night', turn: 3, inbox: [...room.inbox, info, choice] });
  const reminder = within(screen.getByRole('dialog', { name: 'Night has begun' }));
  expect(screen.queryByRole('dialog', { name: 'Night information' })).not.toBeInTheDocument();
  fireEvent.click(reminder.getByRole('button', { name: 'Got it' }));
  expect(request).not.toHaveBeenCalled();
  const prompt = screen.getByRole('dialog', { name: 'Night information' });
  expect(fireEvent(prompt, new Event('cancel', { cancelable: true }))).toBe(false);
  expect(within(prompt).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  fireEvent.click(within(prompt).getByRole('button', { name: 'Acknowledge' }));
  const action = within(await screen.findByRole('dialog', { name: 'Your choice is needed' }));
  expect(request).toHaveBeenCalledWith(`/${id}/acknowledge`, 'phone-token', { id: info.id });
  expect(action.getByRole('button', { name: 'Send choice' })).toBeDisabled();
  expect(action.getByRole('option', { name: `${contact.name} · Killed` })).toBeEnabled();
  fireEvent.click(action.getByText('Spy ability'));
  expect(action.getByText(/You learn their role and traits/)).toBeVisible();
  fireEvent.change(action.getByRole('combobox', { name: 'Spy target' }), { target: { value: contact.name } });
  fireEvent.click(action.getByRole('button', { name: 'Send choice' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(request).toHaveBeenCalledWith(`/${id}/choices`, 'phone-token', { id: choice.id, turn: 3, values: { spy: contact.name } });
  update({ ...room, inbox: [...room.inbox, { ...info, response: { kind: 'acknowledged', at: date } }] });
  fireEvent.click(screen.getByRole('button', { name: 'Message History' }));
  const history = within(screen.getByRole('region', { name: 'Message History' }));
  expect(history.getByText('Night information')).toBeVisible();
  expect(history.getAllByText('Acknowledged')).toHaveLength(2);
});

test('the Zoom reminder is dismissible and returns once per night for approved players', () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const opening = { ...room, phase: 'opening' as const, turn: 1 };
  const night = { ...room, phase: 'night' as const, turn: 3 };
  const { update, unmount } = view(opening);
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
  update({ ...night, approved: false });
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();

  update(night);
  const reminder = within(screen.getByRole('dialog', { name: 'Night has begun' }));
  expect(reminder.getByText('Mute your microphone and turn off your camera in Zoom.')).toBeVisible();
  fireEvent.click(reminder.getByRole('button', { name: 'Got it' }));
  expect(request).not.toHaveBeenCalled();
  unmount();

  const reopened = view(night);
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
  reopened.update({ ...room, turn: 4 });
  reopened.update({ ...night, turn: 5 });
  const nextNight = screen.getByRole('dialog', { name: 'Night has begun' });
  fireEvent(nextNight, new Event('cancel', { cancelable: true }));
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

test('the Zoom reminder closes after ten seconds and lets a queued night prompt open', () => {
  jest.useFakeTimers();
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const night: PlayerRoom = { ...room, phase: 'night', turn: 3 };
  const { update, unmount } = view(night);
  expect(screen.getByRole('dialog', { name: 'Night has begun' })).toBeVisible();

  act(() => jest.advanceTimersByTime(5000));
  const info: api.PlayerMessage = {
    id: 'queued', kind: 'info', phase: 'night', turn: 3, sentAt: date, messages: ['Your night clue.'],
  };
  const withPrompt = { ...night, inbox: [...night.inbox, info] };
  update(withPrompt);
  act(() => jest.advanceTimersByTime(4999));
  expect(screen.getByRole('dialog', { name: 'Night has begun' })).toBeVisible();
  expect(screen.queryByRole('dialog', { name: 'Night information' })).not.toBeInTheDocument();

  act(() => jest.advanceTimersByTime(1));
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
  const prompt = within(screen.getByRole('dialog', { name: 'Night information' }));
  expect(prompt.getByText('Your night clue.')).toBeVisible();
  expect(prompt.getByRole('button', { name: 'Acknowledge' })).toBeEnabled();
  expect(request).not.toHaveBeenCalled();

  unmount();
  view(withPrompt);
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
});

test.each([
  ['opening', 'Gossipmonger', 'Both players are good.'],
  ['night', 'Bedmaker', '1 player used their ability tonight.'],
] as const)('%s keeps a %s choice and its result in the same locked dialog', async (phase, role, resultText) => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const choice: api.PlayerMessage = {
    id: 'choice', kind: 'choice', phase, turn: 3, sentAt: date, messages: ['Choose a player.'],
    actions: [{ id: 'target', group: role, label: 'First player', expectsResult: true, options: [{ label: contact.name, value: 'target-id' }] }],
  };
  const live: PlayerRoom = { ...room, phase, turn: 3, role, inbox: [...room.inbox, choice], pendingResultChoices: [] };
  const waiting = 'Waiting for the GM’s response';
  const { update } = view(live);
  if (phase === 'night') fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  const dialog = screen.getByRole('dialog', { name: 'Your choice is needed' });
  const prompt = within(dialog);
  const selection = prompt.getByRole('combobox', { name: 'First player' });
  expect(screen.queryByText(waiting)).not.toBeInTheDocument();
  fireEvent.change(selection, { target: { value: 'target-id' } });
  fireEvent.click(prompt.getByRole('button', { name: 'Send choice' }));
  expect(await prompt.findByText(waiting)).toBeVisible();
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(selection).toBeDisabled();
  expect(selection).toHaveDisplayValue(contact.name);
  expect(prompt.queryByRole('button')).not.toBeInTheDocument();
  expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false);
  expect(dialog).toHaveAttribute('open');
  const submitted: api.PlayerMessage = { ...choice, response: { kind: 'answered', at: date, values: [{ label: 'First player', value: contact.name }] } };
  update({ ...live, pendingResultChoices: [choice.id], inbox: [...room.inbox, submitted] });
  expect(prompt.getByText(waiting)).toBeVisible();
  update({ ...live, inbox: [...room.inbox, submitted, {
    id: 'result', kind: 'result', role, replyTo: choice.id, phase, turn: 3, sentAt: date, messages: [resultText],
  }] });
  expect(screen.queryByText(waiting)).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(prompt.getByRole('heading', { name: `${role} result` })).toBeVisible();
  expect(prompt.getByText(resultText)).toBeVisible();
  expect(selection).toBeDisabled();
  fireEvent.click(prompt.getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(request).toHaveBeenCalledWith(`/${id}/choices`, 'phone-token', { id: choice.id, turn: 3, values: { target: 'target-id' } });
  expect(request).toHaveBeenCalledWith(`/${id}/acknowledge`, 'phone-token', { id: 'result' });
});

test('rejoining keeps the pending choice locked until the answer is invalidated or the game ends', () => {
  const choice: api.PlayerMessage = {
    id: 'choice', kind: 'choice', phase: 'opening', turn: 3, sentAt: date, messages: [],
    actions: [{ id: 'target', group: 'Gossipmonger', label: 'First player', expectsResult: true, options: [{ label: contact.name, value: contact.name }] }],
    response: { kind: 'answered', at: date, values: [{ label: 'First player', value: contact.name }] },
  };
  const live: PlayerRoom = { ...room, phase: 'opening', turn: 3, inbox: [choice], pendingResultChoices: [choice.id] };
  const { update } = view(live);
  expect(screen.getByRole('combobox', { name: 'First player' })).toHaveDisplayValue(contact.name);
  update({ ...live, pendingResultChoices: [] });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  update(live);
  expect(screen.getByRole('dialog')).toBeVisible();
  update({ ...live, ended: true });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('This game has ended.')).toBeVisible();
});

test('a replaced choice excludes its obsolete result from the active role reference', () => {
  const obsolete: api.PlayerMessage = { id: 'old-result', kind: 'result', role: 'Gossipmonger', replyTo: 'old-choice',
    phase: 'opening', turn: 1, sentAt: date, messages: ['Obsolete ruling.'], response: { kind: 'closed', at: date } };
  const fresh: api.PlayerMessage = { id: 'new-choice', kind: 'choice', phase: 'opening', turn: 1, sentAt: date, messages: [],
    actions: [{ id: 'target', group: 'Gossipmonger', label: 'First player', expectsResult: true, options: [{ label: contact.name, value: contact.name }] }] };
  view({ ...room, role: 'Gossipmonger', phase: 'opening', turn: 1, inbox: [...room.inbox, obsolete, fresh] });
  const dialog = within(screen.getByRole('dialog', { name: 'Your choice is needed' }));
  expect(dialog.getByRole('button', { name: 'Send choice' })).toBeVisible();
  expect(dialog.queryByText('Obsolete ruling.')).not.toBeInTheDocument();
  expect(dialog.getByText('Your private opening instruction.')).toBeInTheDocument();
});

test('the named Game Master and you come first, and delivered Villain bluffs remain readable in Town', async () => {
  localStorage.setItem(`clocktower:${id}:${room.selfId}:deductions`, JSON.stringify({ guesses: {
    Cleric: { status: 'assigned', player: contact.name, confidence: '?' },
  } }));
  jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const gameMaster = { ...storyteller, name: 'Morgan' };
  const bluff: api.PlayerMessage = { id: 'opening-bluffs', kind: 'info', phase: 'opening', turn: 1, sentAt: date, messages: [
    'You are the Villain.\n\nHere are some unused roles you can use as bluffs: Oracle, Bedmaker, Gravekeeper. Choose a role to blend in with. You will not be given that role’s abilities.',
  ] };
  const villainRoom: PlayerRoom = { ...room, gameMaster, contacts: [gameMaster, contact], role: 'Mad Magician', phase: 'opening',
    turn: 1, inbox: [bluff], players: [...room.players].reverse() };
  const { update } = view(villainRoom);
  const prompt = within(screen.getByRole('dialog', { name: 'Opening information' }));
  fireEvent.click(prompt.getByRole('button', { name: 'View Your Bluff Roles' }));
  const openingBluffs = within(screen.getByRole('dialog', { name: 'Your Bluff Roles' }));
  expect(openingBluffs.getByText(/privately ask the Storyteller/)).toBeVisible();
  expect(openingBluffs.getByText(/how many used their abilities/)).toBeVisible();
  expect(openingBluffs.getByText(/player executed that day/)).toBeVisible();
  fireEvent.click(openingBluffs.getByRole('button', { name: 'Close' }));
  fireEvent.click(prompt.getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const delivered: api.PlayerMessage = { ...bluff, response: { kind: 'acknowledged', at: date } };
  update({ ...villainRoom, phase: 'day', turn: 2, inbox: [delivered] });
  const town = within(screen.getByRole('region', { name: 'Town roster' }));
  const [gm, self, other] = town.getAllByRole('listitem');
  expect(within(gm).getByRole('button', { name: 'Morgan' })).toBeVisible();
  fireEvent.click(within(gm).getByRole('button', { name: 'Game Master' }));
  const gmDetails = within(screen.getByRole('dialog', { name: 'Game Master' }));
  expect(gmDetails.getByText(/They assign roles, guide each phase/)).toBeVisible();
  fireEvent.click(gmDetails.getByRole('button', { name: 'Close' }));
  expect(within(self).getByRole('button', { name: 'Jordan Reyes (You)' })).toBeVisible();
  expect(within(self).getByRole('button', { name: 'Mad Magician' })).toHaveAttribute('data-role-category', 'Villains');
  expect(within(other).getByRole('button', { name: contact.name })).toBeVisible();
  expect(within(other).getByRole('button', { name: /Cleric/ })).toHaveAttribute('data-role-category', 'Outsiders');
  expect(within(other).queryByRole('button', { name: 'View Your Bluff Roles' })).not.toBeInTheDocument();
  fireEvent.click(within(self).getByRole('button', { name: 'View Your Bluff Roles' }));
  const role = within(screen.getByRole('dialog', { name: 'Your Bluff Roles' }));
  expect(role.getByText(/privately ask the Storyteller/)).toBeVisible();
  fireEvent.click(role.getByRole('button', { name: 'Close' }));
  const updatedBluffs: api.PlayerMessage = { id: 'night-bluffs', kind: 'bluffs', phase: 'night', turn: 3,
    sentAt: date, roles: ['Grandparent', 'Gossipmonger'], messages: [] };
  update({ ...villainRoom, phase: 'night', turn: 3, inbox: [delivered, updatedBluffs] });
  fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  const resend = within(screen.getByRole('dialog', { name: 'Villain bluffs' }));
  fireEvent.click(resend.getByRole('button', { name: 'View Your Bluff Roles' }));
  const updatedRoleList = within(screen.getByRole('dialog', { name: 'Your Bluff Roles' }));
  expect(updatedRoleList.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual(['Grandparent', 'Gossipmonger']);
  fireEvent.click(updatedRoleList.getByRole('button', { name: 'Close' }));
  fireEvent.click(resend.getByRole('button', { name: 'Acknowledge' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(within(self).getByRole('button', { name: 'View Your Bluff Roles' }));
  const latestRoles = within(screen.getByRole('dialog', { name: 'Your Bluff Roles' }));
  expect(latestRoles.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual(['Grandparent', 'Gossipmonger']);
  fireEvent.click(latestRoles.getByRole('button', { name: 'Close' }));
  update({ ...villainRoom, phase: 'day', turn: 2, role: 'Spy', inbox: [delivered] });
  expect(town.queryByRole('button', { name: 'View Your Bluff Roles' })).not.toBeInTheDocument();
});

test('private notes, guesses, and unsent entries follow the same player to a new seat', () => {
  const { unmount } = view(room);
  fireEvent.click(screen.getByRole('button', { name: contact.name }));
  const first = within(screen.getByRole('dialog', { name: contact.name }));
  fireEvent.change(first.getByRole('combobox', { name: 'Role guess' }), { target: { value: 'Grandparent' } });
  fireEvent.change(first.getByRole('textbox', { name: 'Private notes' }), { target: { value: 'Claimed a good role on day one.' } });
  expect(first.getByText('Saved on this device.')).toBeVisible();
  fireEvent.click(first.getByRole('button', { name: 'Message Avery Lee' }));
  const chat = within(screen.getByRole('dialog', { name: 'Messages with Avery Lee' }));
  fireEvent.change(chat.getByRole('textbox', { name: 'Private message' }), { target: { value: 'What did you learn?' } });
  unmount();

  view({ ...room, name: 'JORDAN REYES', selfId: 'replacement-phone', role: null, inbox: [],
    contacts: [storyteller, { ...contact, id: 'new-contact-phone' }] });
  fireEvent.click(screen.getByRole('button', { name: contact.name }));
  const reopened = within(screen.getByRole('dialog', { name: contact.name }));
  expect(reopened.getByRole('combobox', { name: 'Role guess' })).toHaveValue('Grandparent');
  expect(reopened.getByRole('textbox', { name: 'Private notes' })).toHaveValue('Claimed a good role on day one.');
  fireEvent.change(reopened.getByRole('textbox', { name: 'Private notes' }), { target: { value: 'Updated after rejoining.' } });
  fireEvent.click(reopened.getByRole('button', { name: 'Message Avery Lee' }));
  const restored = within(screen.getByRole('dialog', { name: 'Messages with Avery Lee' }));
  expect(restored.getByRole('textbox', { name: 'Private message' })).toHaveValue('What did you learn?');
  fireEvent.click(restored.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: contact.name }));
  expect(screen.getByRole('textbox', { name: 'Private notes' })).toHaveValue('Updated after rejoining.');
});

test('private messages open on demand and preserve required replies', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const direct: api.DirectMessage = { id: 'direct', from: storyteller, to: { id: room.selfId, name: room.name },
    sentAt: date, body: 'Tell me your preference.', mode: 'reply' };
  view({ ...room, directMessages: [direct] });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Storyteller' }));
  const conversation = within(screen.getByRole('dialog', { name: 'Messages with Storyteller' }));
  expect(conversation.getByText('Tell me your preference.')).toBeVisible();
  expect(conversation.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  expect(conversation.queryByText('Review roles')).not.toBeInTheDocument();
  fireEvent.click(conversation.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Roles' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Storyteller' }));
  const reopened = within(screen.getByRole('dialog', { name: 'Messages with Storyteller' }));
  fireEvent.change(reopened.getByRole('textbox', { name: 'Required reply' }), { target: { value: 'My preference.' } });
  fireEvent.click(reopened.getByRole('button', { name: 'Send reply' }));
  expect(await reopened.findByText('Reply sent.')).toBeVisible();
  expect(request).toHaveBeenCalledWith(`/${id}/message-respond`, 'phone-token', { id: direct.id, body: 'My preference.' });
});

test('ended rooms keep private conversations readable without response or sending controls', () => {
  const request = jest.spyOn(api, 'roomRequest');
  view({ ...room, ended: true, directMessages: [{ id: 'archived', from: storyteller, to: { id: room.selfId, name: room.name },
    sentAt: date, body: 'A saved message from the GM.', mode: 'reply' }] });
  fireEvent.click(screen.getByRole('button', { name: 'Message History' }));
  const archive = within(screen.getByRole('region', { name: 'Private conversations' }));
  fireEvent.click(archive.getByRole('button', { name: 'Storyteller' }));
  const thread = within(screen.getByRole('dialog', { name: 'Messages with Storyteller' }));
  expect(thread.getByText('A saved message from the GM.')).toBeVisible();
  expect(thread.queryByRole('textbox')).not.toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

test('role guesses, filtering, and confidence stay in sync with Town and survive a refresh', () => {
  localStorage.setItem(`clocktower:${id}:${room.selfId}:deductions`, JSON.stringify({ guesses: { Ravenkeeper: { status: 'in' } } }));
  const { unmount } = view(room);
  fireEvent.click(screen.getByRole('button', { name: 'Roles' }));
  expect(screen.getAllByRole('region').map(section => section.getAttribute('aria-label'))).toEqual(['Traits', 'Townsfolk', 'Villains', 'Minions', 'Outsiders']);
  fireEvent.click(screen.getByRole('button', { name: 'Villains' }));
  const category = within(screen.getByRole('dialog', { name: 'Villains' }));
  expect(category.getByText(/The Villain leads the evil team/)).toBeVisible();
  fireEvent.click(category.getByRole('button', { name: 'Close' }));

  expect(screen.getByRole('button', { name: 'Ravenkeeper' })).toHaveAccessibleDescription('In Game · ???');
  fireEvent.click(screen.getByRole('button', { name: 'Ravenkeeper' }));
  const ravenkeeper = within(screen.getByRole('dialog', { name: 'Ravenkeeper' }));
  fireEvent.click(ravenkeeper.getByRole('button', { name: 'Certain (!)' }));
  fireEvent.click(ravenkeeper.getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: 'Gossipmonger' }));
  const gossip = within(screen.getByRole('dialog', { name: 'Gossipmonger' }));
  const options = gossip.getAllByRole('option').slice(0, 2).map(option => option.textContent);
  expect(options).toEqual(['Out of Game', 'In Game']);
  fireEvent.change(gossip.getByLabelText('Your guess'), { target: { value: 'out' } });
  fireEvent.click(gossip.getByRole('button', { name: 'Unsure (??)', exact: true }));
  fireEvent.click(gossip.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Gossipmonger' })).toHaveAttribute('data-guess', 'out');
  expect(screen.getByRole('button', { name: 'Gossipmonger' })).toHaveAccessibleDescription('Out of Game · ??');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Hide Out of Game' }));
  expect(screen.queryByRole('button', { name: 'Gossipmonger' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Hide Out of Game' }));

  fireEvent.click(screen.getByRole('button', { name: 'Gossipmonger' }));
  const reopened = within(screen.getByRole('dialog', { name: 'Gossipmonger' }));
  fireEvent.change(reopened.getByLabelText('Your guess'), { target: { value: `player:${contact.name}` } });
  fireEvent.click(reopened.getByRole('button', { name: 'Fairly sure (?)' }));
  fireEvent.click(reopened.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Gossipmonger' })).toHaveAccessibleDescription('Avery Lee · ?');

  fireEvent.click(screen.getByRole('button', { name: 'Town' }));
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Gossipmonger/ }));
  const details = within(screen.getByRole('dialog', { name: 'Gossipmonger' }));
  expect(details.getByText(/you learn how many are evil/i)).toBeVisible();
  expect(details.queryByRole('combobox')).not.toBeInTheDocument();
  fireEvent.click(details.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: contact.name }));
  const player = within(screen.getByRole('dialog', { name: contact.name }));
  const assignment = player.getByRole('combobox', { name: 'Role guess' });
  const confidence = within(player.getByRole('group', { name: 'Confidence for Avery Lee’s role' }));
  expect(player.getByRole('button', { name: 'Message Avery Lee' })).toBeVisible();
  expect(player.getByText('Confidence', { exact: true })).toBeVisible();
  expect(assignment).toHaveValue('Gossipmonger');
  expect(confidence.getByRole('button', { name: 'Fairly sure (?)' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(assignment, { target: { value: 'Grandparent' } });
  fireEvent.click(confidence.getByRole('button', { name: 'Certain (!)' }));
  fireEvent.click(player.getByRole('button', { name: 'Add trait' }));
  const traitMenu = within(player.getByRole('group', { name: 'Available traits' }));
  expect(traitMenu.getAllByRole('button')).toHaveLength(4);
  fireEvent.click(traitMenu.getByRole('button', { name: 'Recluse' }));
  expect(player.queryByRole('group', { name: 'Available traits' })).not.toBeInTheDocument();
  const traitConfidence = within(player.getByRole('group', { name: 'Confidence for Avery Lee’s Recluse trait' }));
  expect(traitConfidence.getByRole('button', { name: 'Very unsure (???)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(traitConfidence.getByRole('button', { name: 'Fairly sure (?)' }));
  fireEvent.click(player.getByRole('button', { name: 'Add trait' }));
  expect(within(player.getByRole('group', { name: 'Available traits' })).getByRole('button', { name: 'Recluse' })).toBeDisabled();
  fireEvent.keyDown(player.getByRole('button', { name: 'Add trait' }), { key: 'Escape' });
  expect(player.queryByRole('group', { name: 'Available traits' })).not.toBeInTheDocument();
  fireEvent.click(player.getByRole('button', { name: 'Recluse', exact: true }));
  const traitDetails = within(screen.getByRole('dialog', { name: 'Recluse' }));
  expect(traitDetails.getByText(/You may register as evil/)).toBeVisible();
  fireEvent.click(traitDetails.getByRole('button', { name: 'Close' }));
  fireEvent.click(within(screen.getByRole('dialog', { name: contact.name })).getByRole('button', { name: 'Close' }));
  const averyRow = screen.getAllByRole('listitem').find(row => within(row).queryByRole('button', { name: 'Avery Lee' }));
  expect(averyRow).toHaveTextContent('Grandparent');
  expect(within(averyRow!).queryByText('·', { exact: true })).not.toBeInTheDocument();
  fireEvent.click(within(averyRow!).getByRole('button', { name: /Recluse.*Confidence/ }));
  const rosterTrait = within(screen.getByRole('dialog', { name: 'Recluse' }));
  expect(rosterTrait.getByText(/You may register as evil/)).toBeVisible();
  fireEvent.click(rosterTrait.getByRole('button', { name: 'Close' }));
  expect(within(averyRow!).getByLabelText('Confidence ?')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Roles' }));
  expect(screen.getByRole('button', { name: 'Gossipmonger' })).toHaveAccessibleDescription('In Game · ???');
  expect(screen.getByRole('button', { name: 'Grandparent' })).toHaveAccessibleDescription('Avery Lee · !');

  unmount();
  view(room);
  expect(screen.getByRole('button', { name: /Grandparent.*Confidence/ })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Roles' }));
  expect(screen.getByRole('button', { name: 'Ravenkeeper' })).toHaveAccessibleDescription('In Game · !');
});

test('a role can be guessed for several players from Town and Roles with separate confidence', () => {
  const another = { name: 'Casey Lin', killed: false, finalVoteUsed: false };
  const third = { name: 'Sam Rivera', killed: false, finalVoteUsed: false };
  const withPlayers = { ...room, players: [...room.players, another, third] };
  localStorage.setItem(`clocktower:${id}:${room.selfId}:deductions`, JSON.stringify({
    guesses: { Spy: { status: 'assigned', player: contact.name, confidence: '?' } },
  }));
  const show = (name: string) => fireEvent.click(screen.getByRole('button', { name, exact: true }));
  const openPlayer = (name: string) => {
    show(name);
    return within(screen.getByRole('dialog', { name }));
  };
  const checkSpy = (player: string, confidence: string) => {
    const row = screen.getByRole('button', { name: player, exact: true }).closest('li')!;
    const spy = within(row).getByRole('button', { name: /Spy.*Confidence/ });
    expect(within(spy).getByLabelText(`Confidence ${confidence}`, { exact: true })).toBeVisible();
    expect(spy.querySelector('svg')).toBeInTheDocument();
  };
  const first = view(withPlayers);
  const casey = openPlayer(another.name);
  fireEvent.change(casey.getByRole('combobox', { name: 'Role guess' }), { target: { value: 'Spy' } });
  fireEvent.click(casey.getByRole('button', { name: 'Certain (!)' }));
  show('Close');
  checkSpy(contact.name, '?');
  checkSpy(another.name, '!');

  show('Roles');
  expect(screen.getByRole('button', { name: 'Spy' })).toHaveAccessibleDescription('2 players');
  show('Spy');
  const spy = within(screen.getByRole('dialog', { name: 'Spy' }));
  fireEvent.change(spy.getByRole('combobox', { name: 'Your guess' }), { target: { value: `player:${third.name}` } });
  const samConfidence = within(spy.getByRole('group', { name: `Confidence for ${third.name} as Spy` }));
  fireEvent.click(samConfidence.getByRole('button', { name: 'Unsure (??)', exact: true }));
  fireEvent.click(spy.getByRole('button', { name: `Remove ${another.name}` }));
  show('Close');
  show('Town');
  checkSpy(contact.name, '?');
  checkSpy(third.name, '??');
  expect(within(screen.getByRole('button', { name: another.name, exact: true }).closest('li')!).getByRole('button', { name: 'Unknown' })).toBeVisible();

  first.unmount();
  view(withPlayers);
  checkSpy(contact.name, '?');
  checkSpy(third.name, '??');
  const sam = openPlayer(third.name);
  fireEvent.change(sam.getByRole('combobox', { name: 'Role guess' }), { target: { value: 'Bedmaker' } });
  show('Close');
  checkSpy(contact.name, '?');
  expect(within(screen.getByRole('button', { name: third.name, exact: true }).closest('li')!).getByRole('button', { name: /Bedmaker/ })).toBeVisible();
});

test('the player’s role and known traits are fixed and only hidden traits can be guessed for yourself', () => {
  localStorage.setItem(`clocktower:${id}:${room.selfId}:deductions`, JSON.stringify({ guesses: {
    Saint: { status: 'out' }, Gossipmonger: { status: 'assigned', player: room.name, confidence: '!' },
  } }));
  view({ ...room, knownTraits: ['Saint'] });
  fireEvent.click(screen.getByRole('button', { name: 'Jordan Reyes (You)' }));
  const own = within(screen.getByRole('dialog', { name: 'Jordan Reyes (You)' }));
  expect(own.getByText('Saint')).toBeVisible();
  expect(own.queryByRole('combobox', { name: 'Role guess' })).not.toBeInTheDocument();
  fireEvent.click(own.getByRole('button', { name: 'Add trait' }));
  const traits = within(own.getByRole('group', { name: 'Available traits' }));
  expect(traits.getAllByRole('button')).toHaveLength(4);
  for (const name of ['Saint', 'Recluse', 'Lucky']) expect(traits.getByRole('button', { name, exact: true })).toBeDisabled();
  expect(traits.getByRole('button', { name: 'Drunk' })).toBeEnabled();
  fireEvent.click(traits.getByRole('button', { name: 'Drunk' }));
  expect(own.getByRole('group', { name: 'Confidence for Jordan Reyes’s Drunk trait' })).toBeVisible();
  fireEvent.click(own.getByRole('button', { name: 'Close' }));
  const selfRow = screen.getAllByRole('listitem').find(row => within(row).queryByRole('button', { name: 'Jordan Reyes (You)' }));
  expect(selfRow).toHaveTextContent('Oracle');
  const selfRole = within(selfRow!).getByRole('button', { name: 'Oracle' });
  const knownTrait = within(selfRow!).getByRole('button', { name: 'Saint' });
  expect(knownTrait.parentElement).toBe(selfRole.parentElement);
  expect(within(selfRow!).getByText('Drunk').parentElement).toBe(selfRole.parentElement);
  expect(within(selfRow!).queryByText('·', { exact: true })).not.toBeInTheDocument();
  fireEvent.click(knownTrait);
  const saint = within(screen.getByRole('dialog', { name: 'Saint' }));
  expect(saint.getByText('If you are executed, the good team loses.')).toBeVisible();
  fireEvent.click(saint.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Roles' }));

  for (const name of ['Oracle', 'Saint']) {
    const tile = screen.getByRole('button', { name });
    expect(tile).toHaveAccessibleDescription('You');
    fireEvent.click(tile);
    const known = within(screen.getByRole('dialog', { name }));
    expect(known.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(known.getByRole('button', { name: 'Close' }));
  }
  for (const name of ['Gossipmonger', 'Recluse']) {
    fireEvent.click(screen.getByRole('button', { name }));
    const role = within(screen.getByRole('dialog', { name }));
    expect(role.queryByRole('option', { name: room.name })).not.toBeInTheDocument();
    expect(role.getByRole('option', { name: contact.name })).toBeEnabled();
    fireEvent.click(role.getByRole('button', { name: 'Close' }));
  }
  expect(screen.getByRole('button', { name: 'Drunk' })).toHaveAccessibleDescription('Jordan Reyes · ???');
  fireEvent.click(screen.getByRole('button', { name: 'Town' }));
  fireEvent.click(screen.getByRole('button', { name: 'Jordan Reyes (You)' }));
  const ownAgain = within(screen.getByRole('dialog', { name: 'Jordan Reyes (You)' }));
  fireEvent.click(ownAgain.getByRole('button', { name: 'Remove Drunk guess' }));
  expect(ownAgain.queryByRole('group', { name: 'Confidence for Jordan Reyes’s Drunk trait' })).not.toBeInTheDocument();
  expect(ownAgain.getByRole('button', { name: 'Add trait' })).toBeVisible();
});

test('a snoozed game prompt returns after 15 seconds without acknowledgment', () => {
  jest.useFakeTimers();
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const info: api.PlayerMessage = { id: 'snooze-info', kind: 'info', phase: 'day', turn: 2, sentAt: date, messages: ['Remember this.'] };
  view({ ...room, inbox: [...room.inbox, info] });
  const prompt = within(screen.getByRole('dialog', { name: 'Day information' }));
  fireEvent.click(prompt.getByRole('button', { name: 'Hide 15s' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('progressbar', { name: 'Time until the message reopens' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Roles' }));
  const tiles = within(screen.getByRole('region', { name: 'Townsfolk' }));
  expect(tiles.getByRole('button', { name: 'Oracle' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /more seconds/i })).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(14_999));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  act(() => jest.advanceTimersByTime(1));
  const reopened = within(screen.getByRole('dialog', { name: 'Day information' }));
  expect(reopened.getByRole('button', { name: 'Hide 15s' })).toBeEnabled();
  expect(request).not.toHaveBeenCalled();
});

test('a snoozed required conversation keeps its reply draft', () => {
  jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const direct: api.DirectMessage = { id: 'reminder', from: storyteller, to: { id: room.selfId, name: room.name },
    sentAt: date, body: 'Tell me what you think.', mode: 'reply', seenAt: date };
  view({ ...room, directMessages: [direct] });
  fireEvent.click(screen.getByRole('button', { name: 'Storyteller' }));
  const chat = within(screen.getByRole('dialog', { name: 'Messages with Storyteller' }));
  expect(chat.queryByText('Review roles')).not.toBeInTheDocument();
  fireEvent.change(chat.getByRole('textbox', { name: 'Required reply' }), { target: { value: 'Draft in progress.' } });
  fireEvent.click(chat.getByRole('button', { name: 'Hide 15s' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open now' }));
  expect(chat.getByRole('textbox', { name: 'Required reply' })).toHaveValue('Draft in progress.');
});

test('final results interrupt the night prompt, then a same-link reset clears notes and keeps the phone approved', () => {
  const oldNotes = `clocktower:${id}:player:jordan reyes:deductions`;
  localStorage.setItem(oldNotes, JSON.stringify({ notes: { 'player:avery lee': 'Old game note' } }));
  const { update } = view({ ...room, phase: 'night', turn: 3, inbox: [
    { id: 'night-choice', kind: 'choice', phase: 'night', turn: 3, sentAt: date, messages: ['Choose.'],
      actions: [{ id: 'choice', group: 'Oracle', label: 'Target', options: [{ label: contact.name, value: contact.name }] }] },
  ] });
  expect(screen.getByRole('dialog', { name: 'Night has begun' })).toBeVisible();
  update({ ...room, ended: true, finalResults: { outcome: 'saint', players: [
    { name: 'Jordan Reyes', role: 'Oracle', killed: false, finalVoteUsed: false, traits: ['Saint'] },
    { name: contact.name, role: 'Mad Magician', alignment: 'evil', killed: true, finalVoteUsed: true, traits: ['Drunk'] },
  ] } });
  const announcement = within(screen.getByRole('dialog', { name: 'The evil team wins!' }));
  expect(announcement.getByText('The Saint was executed.')).toBeVisible();
  expect(screen.queryByText('Traits · Drunk')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Night has begun' })).not.toBeInTheDocument();
  fireEvent.click(announcement.getByRole('button', { name: 'View results' }));
  const reveal = within(screen.getByRole('list', { name: 'Revealed players' }));
  expect(reveal.getByText('Jordan Reyes (You)')).toBeVisible();
  expect(reveal.getByText('Mad Magician', { exact: true })).toBeVisible();
  expect(reveal.getByText('Traits · Drunk')).toBeVisible();
  expect(reveal.getByText('Killed · Final vote used')).toBeVisible();

  update({ ...room, phase: 'lobby', turn: 4, role: null, inbox: [], gameNumber: 1,
    players: room.players.map(player => ({ ...player, killed: false, finalVoteUsed: false })) });
  expect(screen.queryByRole('list', { name: 'Revealed players' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Storyteller' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: contact.name, exact: true }));
  expect(screen.getByRole('textbox', { name: 'Private notes' })).toHaveValue('');
  expect(localStorage.getItem(oldNotes)).toBeNull();
  expect(localStorage.getItem(api.tokenKey(id, false))).toBe('phone-token');
});
