import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Game } from '../components/Game';
import * as api from './api';
import { DirectMessage, GmRoom, storyteller } from './api';
import * as roomSync from './useRoom';

const credentials = { id: 'storyteller-test', token: 'gm-token' };
const jordan = { id: 'jordan-seat', name: 'Jordan Reyes', approved: true };
const casey = { id: 'casey-seat', name: 'Casey Ly', approved: true };
const initial: GmRoom = {
  phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [],
  players: [], gameMaster: storyteller, seats: [jordan, casey], directMessages: [],
};

beforeEach(() => {
  jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => jest.restoreAllMocks());

const consoleWith = (directMessages: DirectMessage[] = [], data: Partial<GmRoom> = {}) =>
  <Game online={{ credentials, initial, room: { ...initial, directMessages, ...data } }} />;

test('Player Reference opens the player’s role and all assigned traits, including hidden ones', () => {
  render(consoleWith());
  fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Saint trait player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Drunk trait player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Lucky trait player' }), { target: { value: casey.name } });

  const openPlayer = () => fireEvent.click(within(screen.getByRole('list', { name: 'Player Reference' }))
    .getByRole('button', { name: 'View Jordan Reyes’s role and traits' }));
  fireEvent.click(screen.getByRole('button', { name: 'Player Reference', exact: true }));
  openPlayer();
  const details = within(screen.getByRole('dialog', { name: jordan.name }));
  expect(details.getByText(/privately ask the Storyteller/)).toBeVisible();
  expect(details.getByText('If you are executed, the good team loses.')).toBeVisible();
  expect(details.getByText(/Your ability malfunctions/)).toBeVisible();
  fireEvent.click(details.getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: 'View Casey Ly’s role and traits' }));
  const unassigned = within(screen.getByRole('dialog', { name: casey.name }));
  expect(unassigned.getByText('No role assigned.')).toBeVisible();
  expect(unassigned.getByText('You survive the first time you would die at night.')).toBeVisible();
  fireEvent.click(unassigned.getByRole('button', { name: 'Close' }));

  fireEvent.click(screen.getByRole('button', { name: 'Characters', exact: true }));
  const characters = within(screen.getByRole('region', { name: 'Characters' }));
  fireEvent.click(characters.getByRole('button', { name: 'Saint', exact: true }));
  const trait = within(screen.getByRole('dialog', { name: 'Saint' }));
  expect(trait.getByText('If you are executed, the good team loses.')).toBeVisible();
  fireEvent.click(trait.getByRole('button', { name: 'Close' }));

  fireEvent.click(characters.getByRole('button', { name: 'Dreamer', exact: true }));
  const role = within(screen.getByRole('dialog', { name: 'Dreamer' }));
  expect(role.getByText('Each night, you learn how many dead players are evil.')).toBeVisible();
  fireEvent.click(role.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
  openPlayer();
  expect(screen.getByRole('dialog', { name: jordan.name })).toBeVisible();
});

test('the roster views share edits and the Game room menu holds only room settings', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ updated: true });
  const { rerender } = render(consoleWith([], { seats: [jordan, { ...casey, approved: false }] }));
  const menu = within(screen.getByRole('navigation', { name: 'Game menu' }));
  fireEvent.click(menu.getByRole('button', { name: 'Game room' }));
  const room = within(screen.getByRole('dialog', { name: 'Game room' }));
  expect(room.getByRole('textbox', { name: 'Player invite link' })).toBeVisible();
  expect(room.queryByRole('button', { name: 'Approve Casey Ly' })).not.toBeInTheDocument();
  fireEvent.click(room.getByRole('button', { name: 'Close' }));

  const roster = within(screen.getByRole('region', { name: 'Characters' }));
  fireEvent.click(roster.getByRole('button', { name: /^Player Reference/ }));
  fireEvent.click(roster.getByRole('button', { name: 'Approve Casey Ly' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith(`/${credentials.id}/seat`, credentials.token, { id: casey.id, mode: 'approve' }));
  rerender(consoleWith());
  expect(roster.getByRole('button', { name: 'Message Casey Ly' })).toBeVisible();
  const role = roster.getByRole('combobox', { name: 'Jordan Reyes role' });
  fireEvent.change(role, { target: { value: (within(role).getByRole('option', { name: 'Oracle' }) as HTMLOptionElement).value } });
  fireEvent.change(roster.getByRole('combobox', { name: 'Jordan Reyes stance' }), { target: { value: 'evil' } });
  const player = within(roster.getByRole('listitem', { name: 'Jordan Reyes' }));
  fireEvent.click(player.getByRole('checkbox', { name: 'Killed' }));
  fireEvent.click(player.getByRole('checkbox', { name: 'Final Vote' }));

  fireEvent.click(roster.getByRole('button', { name: 'Characters', exact: true }));
  expect(roster.getByRole('combobox', { name: 'Oracle stance' })).toHaveValue('evil');
  fireEvent.change(roster.getByRole('combobox', { name: 'Spy player' }), { target: { value: jordan.name } });
  expect(roster.getByRole('combobox', { name: 'Oracle player' })).toHaveValue('');
  expect(roster.getByRole('combobox', { name: 'Spy stance' })).toHaveValue('evil');
  fireEvent.click(roster.getByRole('button', { name: 'Player Reference', exact: true }));
  expect(roster.getByRole('combobox', { name: 'Jordan Reyes role' })).toHaveDisplayValue('Spy');
  const restored = within(roster.getByRole('listitem', { name: 'Jordan Reyes' }));
  expect(restored.getByRole('checkbox', { name: 'Killed' })).toBeChecked();
  expect(restored.getByRole('checkbox', { name: 'Final Vote' })).toBeChecked();
  fireEvent.change(restored.getByRole('combobox', { name: 'Jordan Reyes role' }), { target: { value: '' } });
  expect(restored.getByRole('checkbox', { name: 'Killed' })).toBeChecked();
  expect(restored.getByRole('checkbox', { name: 'Final Vote' })).toBeChecked();
});

test('the GM can replace the computed Bedmaker number and send it as the choice result', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const taylor = { id: 'taylor-seat', name: 'Taylor Chen', approved: true };
  const seats = [jordan, casey, taylor];
  const { rerender } = render(consoleWith([], { seats }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Bedmaker player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: casey.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Gravekeeper player' }), { target: { value: taylor.name } });
  fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
  fireEvent.click(within(screen.getByRole('article', { name: 'Jordan Reyes · Bedmaker', exact: true })).getByRole('button', { name: 'Send to phone' }));
  const reply = { id: 'bedmaker-choice', name: jordan.name, role: 'Bedmaker', turn: 1, expectsResult: true, promptVersion: 1 };
  const promptReceipts = [{ promptKey: JSON.stringify(['Bedmaker', jordan.name]), promptVersion: 1, name: jordan.name, messages: [], status: 'answered' as const }];
  const answers = [casey, taylor].map((player, index) => ({ action: `bedmaker-${index}`, name: jordan.name, role: 'Bedmaker', turn: 1, value: player.name, promptVersion: 1 }));
  rerender(consoleWith([], { seats, turn: 1, phase: 'night', answers, promptReceipts, choiceReplies: [reply] }));
  const result = within(screen.getByRole('form', { name: 'Result for Jordan Reyes' }));
  const count = result.getByRole('combobox', { name: 'Number of players who used their ability' });
  expect(count).toHaveValue('0');
  expect(screen.getByRole('button', { name: 'Finish night' })).toBeDisabled();
  fireEvent.change(count, { target: { value: '2' } });
  fireEvent.click(result.getByRole('button', { name: 'Send result' }));
  const output = '2 players used their ability tonight.';
  await waitFor(() => expect(result.getByRole('status')).toHaveTextContent(output));
  expect(request).toHaveBeenCalledWith(`/${credentials.id}/result`, credentials.token, {
    id: reply.id, turn: 1, message: output,
  });
  rerender(consoleWith([], { seats, turn: 1, phase: 'night', answers, promptReceipts, choiceReplies: [{ ...reply, result: output }] }));
  expect(screen.getByRole('button', { name: 'Finish night' })).toBeEnabled();
});

test('only unread messages addressed to the GM pop up, and Reply preselects the sender', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const sentAt = '2026-12-18T22:30:00.000Z';
  const message = (id: string, from: api.Contact, to: api.Contact, body: string): DirectMessage =>
    ({ id, from, to, body, mode: 'optional', sentAt });
  const audit = message('audit', jordan, casey, 'A player conversation.');
  const own = message('outgoing', storyteller, jordan, 'A GM message.');
  const read = { ...message('read', casey, storyteller, 'Already read.'), seenAt: sentAt };
  const { rerender } = render(consoleWith([audit, own, read]));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  const first = message('first', jordan, storyteller, 'Can I ask a question?');
  const second = message('second', casey, storyteller, 'Can we pause for a minute?');
  rerender(consoleWith([audit, own, read, first, second]));
  const alert = within(screen.getByRole('dialog', { name: 'Message from Jordan Reyes' }));
  expect(alert.getByText(first.body)).toBeVisible();
  fireEvent.click(alert.getByRole('button', { name: 'Close' }));
  expect(request).toHaveBeenCalledWith(`/${credentials.id}/message-read`, credentials.token, { id: first.id });

  const next = within(screen.getByRole('dialog', { name: 'Message from Casey Ly' }));
  fireEvent.click(next.getByRole('button', { name: 'Reply' }));
  expect(request).toHaveBeenCalledWith(`/${credentials.id}/message-read`, credentials.token, { id: second.id });
  const composer = within(screen.getByRole('dialog', { name: 'Private messages' }));
  expect(composer.getByLabelText('Recipient')).toHaveValue(casey.id);
  expect(composer.getByText(second.body)).toBeVisible();
  fireEvent.change(composer.getByRole('textbox', { name: 'Private message' }), { target: { value: 'Of course.' } });
  fireEvent.click(composer.getByRole('button', { name: 'Send message' }));
  await waitFor(() => expect(composer.getByRole('textbox', { name: 'Private message' })).toHaveValue(''));
  expect(request).toHaveBeenCalledWith(`/${credentials.id}/message`, credentials.token, { to: casey.id, body: 'Of course.', mode: 'optional' });
  fireEvent.click(composer.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
