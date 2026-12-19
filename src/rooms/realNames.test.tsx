import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { Game } from '../components/Game';
import { PlayerScreen, TraitPanel } from '../components/PlayerScreen';
import { Character, Trait } from '../entities/characters';
import { Answer, GmRoom, Seat, storyteller } from './api';
import * as api from './api';
import { RoomApp } from './RoomApp';
import * as roomSync from './useRoom';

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
    expect(screen.getByRole('button', { name: 'Send next prompt' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Skip blocked prompt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send next prompt' }));
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ phase: 'opening', delivery: [
      { name: 'Jordan Reyes', role: 'Investigator', messages: [] },
      { name: 'Casey Ly', role: 'Oracle', messages: [expect.stringContaining('You are the Oracle')] },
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
    const next = screen.getByRole('button', { name: 'Send next prompt' });
    fireEvent.click(next);
    const firstDelivery = sync.mock.calls.at(-1)?.[2]?.delivery ?? [];
    expect(firstDelivery.find(entry => entry.name === 'Casey Ly')?.messages).toEqual(expect.arrayContaining([expect.stringContaining('You are a Minion')]));
    expect(firstDelivery.find(entry => entry.name === 'Jordan Reyes')?.messages).toEqual([]);
    expect(next).toBeDisabled();
    expect(screen.getByText('Choose three bluff roles for Jordan Reyes in the Villain’s action card.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Skip blocked prompt' })).not.toBeInTheDocument();
    const openingPicker = within(screen.getByRole('region', { name: 'Villain bluffs' }));
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Gravekeeper' }));
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Oracle' }));
    expect(next).toBeDisabled();
    fireEvent.click(openingPicker.getByRole('checkbox', { name: 'Bedmaker' }));
    expect(openingPicker.getByRole('checkbox', { name: 'Grandparent' })).toBeDisabled();
    expect(next).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Send to phone for Jordan Reyes' }));
    const delivery = sync.mock.calls.at(-1)?.[2]?.delivery ?? [];
    expect(delivery.find(entry => entry.name === 'Jordan Reyes')?.messages).toEqual(expect.arrayContaining([
      expect.stringContaining('Gravekeeper, Bedmaker, Oracle'),
    ]));
    expect(sync.mock.calls.at(-1)?.[2]?.snapshot).toContain('"roles":["Gravekeeper","Bedmaker","Oracle"]');
    expect(delivery.find(entry => entry.name === 'Casey Ly')?.messages.join(' ')).not.toMatch(/bluffs|Gravekeeper|Bedmaker|Oracle/);
  } finally {
    sync.mockRestore();
  }
});

test('Player Reference preselects a private message recipient and removal requires confirmation', () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Message Jordan Reyes', exact: true }));
    const messages = within(screen.getByRole('dialog', { name: 'Private messages' }));
    expect(messages.getByLabelText('Recipient')).toHaveValue('player-seat');
    fireEvent.click(messages.getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove Jordan Reyes' }));
    const confirmation = within(screen.getByRole('dialog', { name: 'Remove Jordan Reyes?' }));
    expect(confirmation.getByText('Are you sure you want to remove this person? They will be permanently removed from the game.')).toBeVisible();
    fireEvent.click(confirmation.getByRole('button', { name: 'Cancel' }));
    expect(sync.mock.calls.at(-1)?.[2]?.removeSeat).toBeUndefined();
    expect(screen.getByRole('combobox', { name: 'Jordan Reyes role' })).toHaveDisplayValue('Oracle');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Jordan Reyes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove player' }));
    expect(sync.mock.calls.at(-1)?.[2]).toMatchObject({ removeSeat: 'player-seat', roster: [], delivery: [] });
  } finally {
    HTMLDialogElement.prototype.showModal = previousShow;
    HTMLDialogElement.prototype.close = previousClose;
    sync.mockRestore();
  }
});

test('Night holds later prompts until the current phone reply and GM choice are both recorded', () => {
  const sync = jest.spyOn(roomSync, 'useRoomPublisher').mockReturnValue({ error: '', connected: true, settled: true });
  const initial: GmRoom = {
    phase: 'lobby', turn: 0, revision: 0, snapshot: null, answers: [], networkAddresses: [], directMessages: [], players: [], gameMaster: storyteller,
    seats: ['Pat Kim', 'Avery Lee', 'Jordan Reyes', 'Casey Ly'].map((name, index) => ({ id: String(index), name, approved: true })),
  };
  const credentials = { id: 'night-queue-test', token: 'gm' };
  const gameWith = (answers: Answer[] = []) => <Game online={{ credentials, initial, room: { ...initial, answers } }} />;
  try {
    const { rerender } = render(gameWith());
    for (const [role, player] of [['Poisoner', 'Pat Kim'], ['Bard', 'Avery Lee'], ['Fortune Teller', 'Jordan Reyes'], ['Oracle', 'Casey Ly']]) {
      fireEvent.change(screen.getByRole('combobox', { name: `${role} player` }), { target: { value: player } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Night', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
    const next = screen.getByRole('button', { name: 'Send next prompt' });
    expect(screen.getByText('Next: Pat Kim · Poisoner')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Send to phone for Avery Lee' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send to phone for Pat Kim' }));
    const actionIds = () => sync.mock.calls.at(-1)?.[2]?.delivery.flatMap(entry => entry.actions.map(action => action.id));
    expect(actionIds()).toEqual(['poisoner']);
    expect(next).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Send to phone for Avery Lee' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeDisabled();

    const poisonerReply = { turn: 1, name: 'Pat Kim', action: 'poisoner', value: 'Casey Ly' };
    rerender(gameWith([poisonerReply]));
    expect(screen.getByText('Next: Avery Lee · Bard')).toBeVisible();
    fireEvent.click(next);
    expect(actionIds()).toEqual(['bard-0', 'bard-1']);
    const bardReplies = [
      { turn: 1, name: 'Avery Lee', action: 'bard-0', value: 'Jordan Reyes' },
      { turn: 1, name: 'Avery Lee', action: 'bard-1', value: 'Casey Ly' },
    ];
    rerender(gameWith([poisonerReply, ...bardReplies]));
    expect(screen.getByText(/Choose who is drunk from the Bard/)).toBeVisible();
    expect(next).toBeDisabled();

    fireEvent.change(screen.getByRole('combobox', { name: 'Bard drunk player' }), { target: { value: 'Avery Lee' } });
    expect(screen.getByText('Next: Jordan Reyes · Fortune Teller')).toBeVisible();
    fireEvent.click(next);
    expect(actionIds()).toEqual(['fortune-0', 'fortune-1']);
    expect(JSON.parse(sync.mock.calls.at(-1)?.[2]?.snapshot ?? '{}').promptProgress).toMatchObject({
      turn: 1, current: JSON.stringify(['Fortune Teller', 'Jordan Reyes']), sent: [
        JSON.stringify(['Poisoner', 'Pat Kim']), JSON.stringify(['Bard', 'Avery Lee']), JSON.stringify(['Fortune Teller', 'Jordan Reyes']),
      ],
    });
  } finally {
    sync.mockRestore();
  }
});

test.each([
  ['Start', 'Begin opening', 'opening', 'Gossipmonger', 'gossipmonger', '2 players'],
  ['Night', 'Begin night', 'night', 'Bedmaker', 'bedmaker', '2 players'],
] as const)('%s sends instructions and choices together from the %s action', (screenName, begin, phase, role, action, instruction) => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Send to phone for Jordan Reyes' }));
    const delivery = published()?.delivery.find(entry => entry.name === 'Jordan Reyes');
    expect(published()?.phase).toBe(phase);
    expect(delivery?.messages).toEqual([expect.stringContaining(instruction)]);
    expect(delivery?.actions.map(item => item.id)).toEqual([`${action}-0`, `${action}-1`]);
    expect(delivery?.actions.every(item => item.expectsResult)).toBe(true);
    expect(screen.getByRole('button', { name: 'Sent to phone for Jordan Reyes' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Record reply here' }));
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')?.actions).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Send to phone for Jordan Reyes' }));
    expect(published()?.delivery.find(entry => entry.name === 'Jordan Reyes')?.actions).toEqual(delivery?.actions);
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
    sync.mockRestore();
  }
});

test('removing a past target reopens the earlier action, then the next action and its manual result', async () => {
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
    const send = (player: string) => fireEvent.click(screen.getByRole('button', { name: `Send to phone for ${player}` }));
    const actions = () => sync.mock.calls.at(-1)?.[2]?.delivery.flatMap(entry => entry.actions.map(action => action.id));
    night();
    fireEvent.click(screen.getByRole('button', { name: 'Begin night' }));
    send('Pat Kim');
    const poisoner = { turn: 1, name: 'Pat Kim', action: 'poisoner', value: 'Casey Ly' };
    rerender(gameWith({ ...initial, answers: [poisoner] }));
    send('Avery Lee');
    expect(actions()).toEqual(['bedmaker-0', 'bedmaker-1']);
    fireEvent.click(screen.getByRole('button', { name: 'Players', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Player Reference', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Casey Ly', exact: true }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Remove Casey Ly?' })).getByRole('button', { name: 'Remove player' }));
    const remaining = { ...initial, seats: initial.seats.filter(seat => seat.name !== 'Casey Ly') };
    rerender(gameWith(remaining));
    night();
    expect(actions()).toEqual(['poisoner']);
    expect(screen.getByText('Waiting for Pat Kim to reply on their phone.')).toBeVisible();
    rerender(gameWith({ ...remaining, answers: [{ ...poisoner, value: 'Jordan Reyes' }] }));
    expect(actions()).toEqual(['bedmaker-0', 'bedmaker-1']);
    fireEvent.click(screen.getByRole('button', { name: 'Record reply here' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Bedmaker first player' }), { target: { value: 'Jordan Reyes' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Bedmaker second player' }), { target: { value: 'Pat Kim' } });
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeDisabled();
    const result = within(screen.getByRole('form', { name: 'Result for Avery Lee' }));
    fireEvent.change(result.getByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(result.getByRole('button', { name: 'Send result' }));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/rewind-prompts00/result', 'gm', {
      id: '1', turn: 1, role: 'Bedmaker', manual: true, targets: ['Jordan Reyes', 'Pat Kim'], message: '2 players used their ability tonight.',
    }));
    expect(await result.findByText(/Sent to Avery Lee/)).toBeVisible();
    rerender(gameWith({ ...remaining, turn: 1, answers: [{ ...poisoner, value: 'Jordan Reyes' }],
      manualResults: [{ seatId: '1', role: 'Bedmaker', targets: ['Jordan Reyes', 'Pat Kim'], result: '2 players used their ability tonight.', acknowledged: true }] }));
    expect(result.getByText(/Acknowledged by Avery Lee/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Finish night' })).toBeEnabled();
  } finally {
    HTMLDialogElement.prototype.showModal = originalShow;
    HTMLDialogElement.prototype.close = originalClose;
    request.mockRestore();
    sync.mockRestore();
  }
});
