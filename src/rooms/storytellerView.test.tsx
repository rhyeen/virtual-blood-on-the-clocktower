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

const consoleWith = (directMessages: DirectMessage[] = []) =>
  <Game online={{ credentials, initial, room: { ...initial, directMessages } }} />;

test('GM Town roster opens the player’s role and all assigned traits, including hidden ones', () => {
  render(consoleWith());
  fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Saint trait player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Drunk trait player' }), { target: { value: jordan.name } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Lucky trait player' }), { target: { value: casey.name } });

  const openPlayer = () => fireEvent.click(within(screen.getByRole('region', { name: 'Town roster' }))
    .getByRole('button', { name: 'View Jordan Reyes’s role and traits' }));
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
