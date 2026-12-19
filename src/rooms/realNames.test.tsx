import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { Game } from '../components/Game';
import { PlayerScreen, TraitPanel } from '../components/PlayerScreen';
import { Character, Trait } from '../entities/characters';
import { GmRoom, Seat, storyteller } from './api';
import * as api from './api';
import { RoomApp } from './RoomApp';
import * as roomSync from './useRoom';

function openPrompt(title: string) {
  const card = within(screen.getByRole('article', { name: title, exact: true }));
  const header = card.getByRole('button', { name: new RegExp(`^${title}`) });
  if (header.getAttribute('aria-expanded') === 'false') fireEvent.click(header);
  return card;
}

function Roster({ seats }: { seats: Seat[] }) {
  const [characters, setCharacters] = useState(() => [new Character('Oracle', true, 'townsfolk'), new Character('Spy', true, 'minion')]);
  const trait = new Trait('Saint', true);
  return <>
    <PlayerScreen characters={characters} traits={[trait]} seats={seats}
      updateCharacter={(index, updated) => setCharacters(current => current.map((character, i) => i === index ? updated : character))} />
    <TraitPanel traits={[trait]} players={characters} seats={seats} updateTrait={() => {}} />
  </>;
}

test('the phone join form asks for the player’s real name', () => {
  render(<RoomApp id="real-name-room00" gm={false} />);
  expect(screen.getByRole('textbox', { name: 'Your real name' })).toHaveAttribute('autocomplete', 'name');
});

test('joined real names populate the GM’s role and trait selectors without duplicate role assignments', () => {
  const { rerender } = render(<Roster seats={[]} />);
  const oracle = screen.getByRole('combobox', { name: 'Oracle player' });
  expect(oracle).toBeDisabled();
  expect(within(oracle).getByRole('option', { name: 'Waiting for players' })).toBeVisible();

  const player = { id: 'phone-1', name: 'Jordan Reyes', approved: false };
  rerender(<Roster seats={[player]} />);
  expect(oracle).toBeEnabled();
  expect(within(oracle).getByRole('option', { name: 'Jordan Reyes · approval pending' })).toBeEnabled();
  fireEvent.change(oracle, { target: { value: 'Jordan Reyes' } });
  expect(oracle).toHaveValue('Jordan Reyes');
  const spy = screen.getByRole('combobox', { name: 'Spy player' });
  expect(within(spy).getByRole('option', { name: 'Jordan Reyes · already assigned' })).toBeDisabled();
  const saint = within(screen.getByRole('combobox', { name: 'Saint trait player' }));
  expect(saint.getByRole('option', { name: 'Jordan Reyes (Oracle) · approval pending', exact: true })).toBeEnabled();

  rerender(<Roster seats={[{ ...player, approved: true }]} />);
  expect(within(oracle).getByRole('option', { name: 'Jordan Reyes', exact: true })).toBeEnabled();
  expect(saint.getByRole('option', { name: 'Jordan Reyes (Oracle)', exact: true })).toBeEnabled();
  expect(oracle).toHaveValue('Jordan Reyes');
  fireEvent.change(oracle, { target: { value: '' } });
  expect(within(spy).getByRole('option', { name: 'Jordan Reyes', exact: true })).toBeEnabled();
  expect(saint.getByRole('option', { name: 'Jordan Reyes', exact: true })).toBeEnabled();
});

test('an imported assignment stays editable while its player has yet to join from a phone', () => {
  const character = new Character('Oracle', true, 'townsfolk');
  character.player = 'Jordan Reyes';
  const updateCharacter = jest.fn();
  render(<PlayerScreen characters={[character]} traits={[]} seats={[]} updateCharacter={updateCharacter} />);
  const oracle = screen.getByRole('combobox', { name: 'Oracle player' });
  expect(oracle).toHaveValue('Jordan Reyes');
  expect(within(oracle).getByRole('option', { name: 'Jordan Reyes · awaiting phone' })).toBeVisible();
  fireEvent.change(oracle, { target: { value: '' } });
  expect(updateCharacter).toHaveBeenCalledWith(0, expect.objectContaining({ player: '' }));
});

test('two players receive their assigned roles in the lobby and can open without bluff roles', () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const room: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: [{ id: 'first', name: 'Jordan Reyes', approved: true }, { id: 'second', name: 'Casey Ly', approved: true }],
  };
  try {
    render(<Game online={{ credentials: { id: 'role-test-room00', token: 'gm' }, initial: room, room }} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Investigator player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: 'Casey Ly' } });
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ phase: 'lobby', delivery: [
      { name: 'Jordan Reyes', role: 'Investigator', messages: [], actions: [] },
      { name: 'Casey Ly', role: 'Oracle', messages: [], actions: [] },
    ] });

    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));
    const begin = screen.getByRole('button', { name: 'Begin opening' });
    expect(begin).toBeEnabled();
    fireEvent.click(begin);
    expect(screen.getByText('Live phase · Opening')).toBeVisible();
    expect(openPrompt('Jordan Reyes · Investigator').getByRole('button', { name: 'Send to phone' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Done for Jordan Reyes · Investigator' }));
    fireEvent.click(openPrompt('Casey Ly · Oracle').getByRole('button', { name: 'Send to phone' }));
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ phase: 'opening', delivery: [
      { name: 'Jordan Reyes', role: 'Investigator', messages: [] },
      { name: 'Casey Ly', role: 'Oracle', runs: [expect.objectContaining({ text: expect.stringContaining('You are the Oracle') })] },
    ] });
  } finally {
    sync.mockRestore();
  }
});

test('Start sends the selected unused roles privately at the Villain’s opening step', () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const room: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: [{ id: 'villain', name: 'Jordan Reyes', approved: true }, { id: 'minion', name: 'Casey Ly', approved: true }],
  };
  try {
    render(<Game online={{ credentials: { id: 'bluff-test-room0', token: 'gm' }, initial: room, room }} />);
    expect(screen.queryByRole('checkbox', { name: 'Share Unused' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Mad Magician player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Spy player' }), { target: { value: 'Casey Ly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start', exact: true }));

    const picker = within(screen.getByRole('region', { name: 'Villain bluffs' }));
    expect(picker.queryByRole('checkbox', { name: 'Spy' })).not.toBeInTheDocument();
    expect(picker.queryByRole('checkbox', { name: 'Mad Magician' })).not.toBeInTheDocument();
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ phase: 'lobby', delivery: [
      { name: 'Casey Ly', messages: [] }, { name: 'Jordan Reyes', messages: [] },
    ] });

    fireEvent.click(screen.getByRole('button', { name: 'Begin opening' }));
    fireEvent.click(openPrompt('Casey Ly · Spy').getByRole('button', { name: 'Send to phone' }));
    const firstDelivery = sync.mock.calls.at(-1)?.[2]?.delivery ?? [];
    expect(firstDelivery.find(entry => entry.name === 'Casey Ly')?.runs).toEqual([expect.objectContaining({ text: expect.stringContaining('You are a Minion') })]);
    expect(firstDelivery.find(entry => entry.name === 'Jordan Reyes')?.messages).toEqual([]);
    openPrompt('Jordan Reyes · Mad Magician');
    const villain = within(screen.getByRole('article', { name: 'Jordan Reyes · Mad Magician' }));
    expect(villain.getByRole('button', { name: 'Send to phone' })).toBeDisabled();
    expect(screen.getByText('Choose three bluff roles before sending.')).toBeVisible();
    const openingPicker = within(screen.getByRole('region', { name: 'Villain bluffs' }));
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Gravekeeper' }));
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Oracle' }));
    expect(villain.getByRole('button', { name: 'Send to phone' })).toBeDisabled();
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Bedmaker' }));
    expect(openingPicker.getByRole('checkbox', { name: 'Grandparent' })).toBeDisabled();
    fireEvent.click(villain.getByRole('button', { name: 'Send to phone' }));
    const delivery = sync.mock.calls.at(-1)?.[2]?.delivery ?? [];
    expect(delivery.find(entry => entry.name === 'Jordan Reyes')?.runs).toEqual([expect.objectContaining({ text: expect.stringContaining('Gravekeeper, Bedmaker, Oracle') })]);
    expect(sync.mock.calls.at(-1)?.[2]?.snapshot).toContain('"roles":["Gravekeeper","Bedmaker","Oracle"]');
    expect(delivery.find(entry => entry.name === 'Casey Ly')?.runs?.[0].text).not.toMatch(/bluffs|Gravekeeper|Bedmaker|Oracle/);
  } finally {
    sync.mockRestore();
  }
});

test('the player details modal manages messaging, phone replacement, and removal', async () => {
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ updated: true });
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const room: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [],
    players: [], gameMaster: storyteller, seats: [{ id: 'player-seat', name: 'Jordan Reyes', approved: true }],
  };
  const previousShow = HTMLDialogElement.prototype.showModal;
  const previousClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  try {
    render(<Game online={{ credentials: { id: 'room-controls-00', token: 'gm' }, initial: room, room }} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Player Reference', exact: true }));
    expect(screen.queryByRole('button', { name: /^(Message Jordan Reyes|Replace phone for Jordan Reyes|Remove Jordan Reyes)$/ })).not.toBeInTheDocument();
    const openPlayer = () => {
      fireEvent.click(screen.getByRole('button', { name: 'View Jordan Reyes’s role and traits' }));
      return within(screen.getByRole('dialog', { name: 'Jordan Reyes' }));
    };
    fireEvent.click(openPlayer().getByRole('button', { name: 'Message Jordan Reyes' }));
    expect(screen.queryByRole('dialog', { name: 'Jordan Reyes' })).not.toBeInTheDocument();
    const messages = within(screen.getByRole('dialog', { name: 'Private messages' }));
    expect(messages.getByLabelText('Recipient')).toHaveValue('player-seat');
    fireEvent.click(messages.getByRole('button', { name: 'Close' }));

    const player = openPlayer();
    fireEvent.click(player.getByRole('button', { name: 'Replace phone for Jordan Reyes' }));
    const replace = within(screen.getByRole('dialog', { name: 'Replace phone for Jordan Reyes?' }));
    expect(replace.getByText(/old phone will disconnect/)).toBeVisible();
    fireEvent.click(replace.getByRole('button', { name: 'Replace phone' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Replace phone for Jordan Reyes?' })).not.toBeInTheDocument());
    expect(request).toHaveBeenCalledWith('/room-controls-00/seat', 'gm', { id: 'player-seat', mode: 'replace' });

    fireEvent.click(player.getByRole('button', { name: 'Remove Jordan Reyes' }));
    const confirmation = within(screen.getByRole('dialog', { name: 'Remove Jordan Reyes?' }));
    expect(confirmation.getByText('Are you sure you want to remove this person? They will be permanently removed from the game.')).toBeVisible();
    fireEvent.click(confirmation.getByRole('button', { name: 'Cancel' }));
    expect(sync.mock.calls.at(-1)?.[2]?.removeSeat).toBeUndefined();
    expect(screen.getByRole('combobox', { name: 'Jordan Reyes role' })).toHaveDisplayValue('Oracle');
    fireEvent.click(player.getByRole('button', { name: 'Remove Jordan Reyes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove player' }));
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ removeSeat: 'player-seat', roster: [], delivery: [] });
  } finally {
    cleanup();
    HTMLDialogElement.prototype.showModal = previousShow;
    HTMLDialogElement.prototype.close = previousClose;
    sync.mockRestore();
    request.mockRestore();
  }
});

test('shows an overridable STOP while a preceding action is incomplete', () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const room: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: ['Pat Kim', 'Avery Lee', 'Jordan Reyes', 'Casey Ly'].map((name, index) => ({ id: String(index), name, approved: true })),
  };
  try {
    render(<Game online={{ credentials: { id: 'night-queue-test', token: 'gm' }, initial: room, room }} />);
    for (const [role, player] of [['Poisoner', 'Pat Kim'], ['Bard', 'Avery Lee'], ['Fortune Teller', 'Jordan Reyes'], ['Oracle', 'Casey Ly']]) {
      fireEvent.change(screen.getByRole('combobox', { name: `${role} player` }), { target: { value: player } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
    fireEvent.click(openPrompt('Pat Kim · Poisoner').getByRole('button', { name: 'Send to phone' }));
    expect(screen.getByText(/Finish Poisoner before Bard/)).toBeVisible();

    const poisonerDone = screen.getByRole('checkbox', { name: 'Done for Pat Kim · Poisoner' });
    fireEvent.click(poisonerDone);
    expect(screen.queryByText(/Finish Poisoner before Bard/)).not.toBeInTheDocument();
    fireEvent.click(poisonerDone);
    expect(screen.getByText(/Finish Poisoner before Bard/)).toBeVisible();
    fireEvent.click(openPrompt('Avery Lee · Bard').getByRole('button', { name: 'Send anyway' }));
    expect(sync.mock.calls.at(-1)?.[2]?.delivery.flatMap(entry => entry.actions.map(action => action.id))).toEqual(['poisoner', 'bard-0', 'bard-1']);
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeDisabled();
  } finally {
    sync.mockRestore();
  }
});

test.each([
  ['Start', 'Begin opening', 'opening', 'Gossipmonger', 'gossipmonger', '2 players'],
  ['Night', 'Begin night', 'night', 'Bedmaker', 'bedmaker', '2 players'],
] as const)('%s sends editable instructions and choices together from the %s action', (screenName, begin, phase, role, action, instruction) => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const request = jest.spyOn(api, 'roomRequest');
  const room: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: ['Jordan Reyes', 'Avery Lee', 'Casey Ly'].map((name, index) => ({ id: String(index), name, approved: true })),
  };
  try {
    render(<Game online={{ credentials: { id: 'action-send-room', token: 'gm' }, initial: room, room }} />);
    for (const [assignedRole, player] of [[role, 'Jordan Reyes'], ['Oracle', 'Avery Lee'], ['Townguard', 'Casey Ly']]) {
      fireEvent.change(screen.getByRole('combobox', { name: `${assignedRole} player` }), { target: { value: player } });
    }
    fireEvent.click(screen.getByRole('button', { name: screenName, exact: true }));
    fireEvent.click(screen.getByRole('button', { name: begin }));
    const published = () => sync.mock.calls.at(-1)?.[2];
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')).toMatchObject({ messages: [], actions: [] });
    const card = openPrompt(`Jordan Reyes · ${role}`);
    expect(card.getByRole('textbox', { name: 'Prompt to send' })).toHaveDisplayValue(new RegExp(instruction));
    fireEvent.change(card.getByRole('textbox', { name: 'Prompt to send' }), { target: { value: 'Choose two players privately.' } });
    fireEvent.click(card.getByRole('button', { name: 'Send to phone' }));
    const delivery = published()?.delivery.find(entry => entry.name === 'Jordan Reyes');
    expect(published()?.phase).toBe(phase);
    expect(delivery?.runs).toEqual([expect.objectContaining({ version: 1, text: 'Choose two players privately.' })]);
    expect(delivery?.actions.map(item => item.id)).toEqual([`${action}-0`, `${action}-1`]);
    expect(delivery?.actions.every(item => item.expectsResult)).toBe(true);
    fireEvent.click(card.getByRole('button', { name: 'Record reply here' }));
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')?.actions).toEqual([]);
    fireEvent.click(card.getByRole('button', { name: 'Send to phone' }));
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')?.runs).toEqual([expect.objectContaining({ version: 3 })]);
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')?.actions).toEqual(delivery?.actions);
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
    sync.mockRestore();
  }
});

test('removing a past target reopens that action while a later prompt remains editable', async () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const request = jest.spyOn(api, 'roomRequest').mockResolvedValue({ recorded: true });
  const originalShow = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  const initial: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: ['Pat Kim', 'Avery Lee', 'Jordan Reyes', 'Casey Ly'].map((name, index) => ({ id: String(index), name, approved: true })),
  };
  const gameWith = (room: GmRoom) => <Game online={{ credentials: { id: 'rewind-prompts00', token: 'gm' }, initial, room }} />;
  try {
    const { rerender } = render(gameWith(initial));
    for (const [role, player] of [['Poisoner', 'Pat Kim'], ['Bedmaker', 'Avery Lee'], ['Gossipmonger', 'Jordan Reyes'], ['Oracle', 'Casey Ly']]) {
      fireEvent.change(screen.getByRole('combobox', { name: `${role} player` }), { target: { value: player } });
    }
    const night = () => fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
    const actions = () => sync.mock.calls.at(-1)?.[2]?.delivery.flatMap(entry => entry.actions.map(action => action.id)).sort();
    night();
    fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
    fireEvent.click(openPrompt('Pat Kim · Poisoner').getByRole('button', { name: 'Send to phone' }));
    const poisoner = { turn: 1, name: 'Pat Kim', role: 'Poisoner', action: 'poisoner', value: 'Casey Ly', promptVersion: 1 };
    const receipt = { promptKey: JSON.stringify(['Poisoner', 'Pat Kim']), promptVersion: 1, name: 'Pat Kim', messages: [], status: 'answered' as const };
    rerender(gameWith({ ...initial, turn: 1, answers: [poisoner], promptReceipts: [receipt] }));
    fireEvent.click(openPrompt('Avery Lee · Bedmaker').getByRole('button', { name: 'Send to phone' }));
    expect(actions()).toEqual(['bedmaker-0', 'bedmaker-1', 'poisoner']);
    fireEvent.click(screen.getByRole('button', { name: 'Players', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Player Reference', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'View Casey Ly’s role and traits' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Casey Ly' })).getByRole('button', { name: 'Remove Casey Ly', exact: true }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove Casey Ly?' })).getByRole('button', { name: 'Remove player' }));
    const remaining = { ...initial, seats: initial.seats.filter(seat => seat.name !== 'Casey Ly') };
    rerender(gameWith(remaining));
    night();
    expect(actions()).toEqual(['bedmaker-0', 'bedmaker-1', 'poisoner']);
    expect(screen.getByRole('checkbox', { name: 'Done for Pat Kim · Poisoner' })).not.toBeChecked();
    rerender(gameWith({ ...remaining, turn: 1, answers: [{ ...poisoner, value: 'Jordan Reyes' }], promptReceipts: [receipt] }));
    openPrompt('Avery Lee · Bedmaker');
    const bedmaker = within(screen.getByRole('article', { name: 'Avery Lee · Bedmaker' }));
    fireEvent.click(bedmaker.getByRole('button', { name: 'Record reply here' }));
    fireEvent.change(bedmaker.getByRole('combobox', { name: 'Bedmaker first player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.change(bedmaker.getByRole('combobox', { name: 'Bedmaker second player' }), { target: { value: 'Pat Kim' } });
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeDisabled();
    const result = within(screen.getByRole('form', { name: 'Result for Avery Lee' }));
    fireEvent.change(result.getByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(result.getByRole('button', { name: 'Send result' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/rewind-prompts00/result', 'gm', {
      id: '1', turn: 1, role: 'Bedmaker', manual: true, targets: ['Jordan Reyes', 'Pat Kim'], message: '2 players used their ability tonight.',
    }));
    expect(await result.findByText(/Sent to Avery Lee/)).toBeVisible();
    rerender(gameWith({ ...remaining, turn: 1, answers: [{ ...poisoner, value: 'Jordan Reyes' }], promptReceipts: [receipt],
      manualResults: [{ seatId: '1', role: 'Bedmaker', targets: ['Jordan Reyes', 'Pat Kim'], result: '2 players used their ability tonight.', acknowledged: true }] }));
    const reviewed = openPrompt('Avery Lee · Bedmaker');
    expect(reviewed.getByText(/Acknowledged by Avery Lee/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeEnabled();
  } finally {
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    request.mockRestore();
    sync.mockRestore();
  }
});

test('resending a mistaken Villain choice undoes the confirmed death and accepts the new reply', () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const initial: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: ['Jordan Reyes', 'Casey Ly'].map((name, index) => ({ id: String(index), name, approved: true })),
  };
  const key = JSON.stringify(['Mad Magician', 'Jordan Reyes']);
  const answer = (version: number, value: string) => ({ ...initial, turn: 1, answers: [
    { turn: 1, name: 'Jordan Reyes', action: 'magician', role: 'Mad Magician', promptVersion: version, value },
  ], promptReceipts: [{ name: 'Jordan Reyes', promptKey: key, promptVersion: version, messages: [], status: 'answered' as const }] });
  const gameWith = (room: GmRoom) => <Game online={{ credentials: { id: 'undo-villain-test', token: 'gm' }, initial, room }} />;
  try {
    const { rerender } = render(gameWith(initial));
    fireEvent.change(screen.getByRole('combobox', { name: 'Mad Magician player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Oracle player' }), { target: { value: 'Casey Ly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
    const card = openPrompt('Jordan Reyes · Mad Magician');
    fireEvent.click(card.getByRole('button', { name: 'Send to phone' }));
    expect(sync.mock.calls.at(-1)?.[2]?.delivery.find(entry => entry.name === 'Jordan Reyes')?.actions[0].options)
      .toContainEqual({ value: 'Casey Ly', label: 'Casey Ly' });
    rerender(gameWith(answer(1, 'Jordan Reyes')));
    expect(card.getByRole('checkbox')).toBeChecked();
    fireEvent.click(within(screen.getByRole('region', { name: 'Night outcomes' })).getByRole('checkbox', { name: 'Killed' }));
    const roster = () => sync.mock.calls.at(-1)?.[2]?.roster;
    expect(roster()?.find(player => player.name === 'Jordan Reyes')?.killed).toBe(true);
    fireEvent.click(card.getByRole('checkbox'));
    expect(card.getByRole('checkbox')).not.toBeChecked();
    fireEvent.click(card.getByRole('button', { name: 'Resend to phone' }));
    expect(roster()?.find(player => player.name === 'Jordan Reyes')?.killed).toBe(false);
    expect(card.queryByRole('combobox', { name: 'Mad Magician target' })).not.toBeInTheDocument();
    expect(card.getByText('Waiting for the player to reply.')).toBeVisible();
    rerender(gameWith(answer(2, 'Casey Ly')));
    expect(card.getByRole('checkbox')).toBeChecked();
    expect(card.getByRole('button', { name: /Done · Casey Ly \(Oracle\)/ })).toHaveAttribute('aria-expanded', 'false');
    const result = within(screen.getByRole('region', { name: 'Night outcomes' }));
    expect(result.getByText('Casey Ly')).toBeVisible();
    const correction = openPrompt('Jordan Reyes · Mad Magician');
    fireEvent.click(correction.getByRole('button', { name: 'Edit reply' }));
    const target = correction.getByRole('combobox', { name: 'Mad Magician target' });
    expect(target).toHaveDisplayValue('Casey Ly (Oracle)');
    fireEvent.change(target, { target: { value: 'Jordan Reyes' } });
    expect(target).toHaveDisplayValue('Jordan Reyes (Mad Magician)');
    expect(result.getByText('Jordan Reyes')).toBeVisible();
    fireEvent.click(correction.getByRole('button', { name: 'Reset edits' }));
    expect(result.getByText('Casey Ly')).toBeVisible();
  } finally {
    sync.mockRestore();
  }
});
