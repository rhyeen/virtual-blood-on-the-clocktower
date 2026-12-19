import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import { localGameKey } from './utils/gameSave';
import { Character } from './entities/characters';
import {
  assignPlayers, chooseByLabel, chooseFor, clickButton, openDay, prompt, record, results, savedGame, shareUnused,
} from './testUtils/game';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => localStorage.removeItem(localGameKey));

describe('gameplay and save regressions', () => {
  test.each([
    ['blank', ''],
    ['malformed', '{'],
    ['missing required fields', '{"characters":[]}'],
  ])('recovers from %s local game data and continues autosaving edits', (_label, data) => {
    localStorage.setItem(localGameKey, data);
    render(<App />);
    expect(screen.getByRole('alert')).toBeVisible();
    assignPlayers({ Oracle: 'Ollie' });
    expect(record('Oracle').getByRole('textbox')).toHaveValue('Ollie');
    expect(JSON.parse(savedGame()).characters.find(({ role }: Character) => role === 'Oracle').player).toBe('Ollie');
  });

  test('keeps traits and target selections with a standalone player after renaming', () => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    assignPlayers({ Lucky: 'Ollie' });
    clickButton('Night');
    chooseFor('Mad Magician', 'Ollie');
    expect(results().getByText(/Saved by Lucky/)).toBeVisible();
    clickButton('Players');
    assignPlayers({ Oracle: 'Alex' });
    clickButton('Night');

    expect(results().getByText('Alex')).toBeVisible();
    expect(results().getByText(/Saved by Lucky/)).toBeVisible();
  });

  test('commits an execution victory when the storyteller finishes the day', () => {
    render(<App />);
    assignPlayers({ 'Mad Magician': 'Morgan', Spy: 'Sam' });
    openDay();
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Morgan');
    expect(JSON.parse(savedGame()).winner).toBeUndefined();
    clickButton('Night');
    expect(screen.getByText('Live phase · Day')).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Player to execute' })).not.toBeInTheDocument();

    clickButton('Day');
    clickButton('Finish day');
    expect(JSON.parse(savedGame()).winner).toBe('good');
    expect(screen.getByText('Morgan was executed.')).toBeVisible();
  });

  test('shows why the Saint execution ended the game in the Execution panel, even after reload', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Oracle: 'Ollie', Saint: 'Ollie', 'Mad Magician': 'Morgan' });
    openDay();
    const panel = () => within(screen.getByRole('region', { name: 'Execution' }));
    const dayControls = within(screen.getByRole('region', { name: 'Day controls' }));
    expect(dayControls.getByText('No execution selected.')).toBeVisible();
    chooseByLabel(panel().getByRole('combobox', { name: 'Player to execute' }), 'Ollie');
    expect(dayControls.getByText('Execution · Ollie')).toBeVisible();
    expect(panel().queryByRole('alert')).not.toBeInTheDocument();
    clickButton('Finish day');
    const alert = panel().getByRole('alert');
    expect(alert).toHaveClass('execution-game-over');
    expect(within(alert).getByRole('heading', { name: 'Game over' })).toBeVisible();
    expect(alert).toHaveTextContent('Ollie, the Saint, was executed. The evil team wins.');
    expect(screen.queryByRole('region', { name: 'Day controls' })).not.toBeInTheDocument();

    unmount();
    render(<App />);
    clickButton('Day');
    expect(panel().getByRole('alert')).toHaveTextContent('Ollie, the Saint, was executed. The evil team wins.');
  });

  test('keeps one accusation per living player for the day and preserves final votes across the night', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Oracle: 'Ollie', Dreamer: 'Dana', Ravenkeeper: 'Rae' });
    fireEvent.click(record('Ravenkeeper').getByRole('checkbox', { name: 'Killed' }));
    openDay();
    const accuser = screen.getByRole('combobox', { name: 'Accuser', exact: true });
    expect(within(accuser).queryByRole('option', { name: 'Rae' })).not.toBeInTheDocument();
    chooseByLabel(accuser, 'Ollie');
    chooseByLabel(screen.getByRole('combobox', { name: 'Accused', exact: true }), 'Dana');
    clickButton('Record accusation');
    expect(within(accuser).queryByRole('option', { name: 'Ollie' })).not.toBeInTheDocument();
    clickButton('Start vote on Dana from Ollie’s accusation');
    expect(screen.getByText('Voting on')).toBeVisible();
    clickButton('Use final vote for Rae');
    clickButton('Start');
    expect(screen.getByText('Live phase · Day')).toBeVisible();

    unmount();
    render(<App />);
    clickButton('Day');
    expect(screen.getByText('Voting on')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo final vote for Rae' })).toBeEnabled();
    clickButton('Finish day');
    expect(screen.getByText('Live phase · Night')).toBeVisible();
    clickButton('Day');
    expect(screen.getByText('Vote closed')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Record accusation' })).not.toBeInTheDocument();
    clickButton('Night');
    clickButton('Finish night');
    expect(screen.getByRole('heading', { name: 'Day proceedings' })).toBeVisible();
    expect(screen.getByText('No accusations recorded.')).toBeVisible();
    expect(within(screen.getByRole('combobox', { name: 'Accuser', exact: true })).getByRole('option', { name: 'Ollie' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Undo final vote for Rae' })).toBeEnabled();
  });

  test.each([
    ['Record deaths and continue', true],
    ['Leave alive and continue', false],
  ])('asks about unchecked night deaths before the GM chooses to %s', (action, recordDeaths) => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', Grandparent: 'Gina', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    clickButton('Start');
    chooseFor('Grandparent', 'Ollie');
    openDay();
    clickButton('Finish day');
    chooseFor('Mad Magician', 'Ollie');
    const grandparent = within(results().getByText('Gina').closest('.outcome-row')!);
    if (!recordDeaths) fireEvent.click(grandparent.getByRole('checkbox', { name: 'Killed' }));

    clickButton('Finish night');
    const review = within(screen.getByRole('dialog', { name: 'Confirm night deaths?' }));
    expect(review.getByText('Ollie', { exact: true })).toBeVisible();
    if (recordDeaths) expect(review.getByText('Gina', { exact: true })).toBeVisible();
    else expect(review.queryByText('Gina', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText('Live phase · Night')).toBeVisible();
    fireEvent.click(review.getByRole('button', { name: 'Review outcomes' }));
    expect(results().getByText('Ollie')).toBeVisible();
    expect(screen.getByText('Live phase · Night')).toBeVisible();

    clickButton('Finish night');
    clickButton(action);
    expect(screen.getByRole('heading', { name: 'Day proceedings' })).toBeVisible();
    const save = JSON.parse(savedGame());
    expect(save.playerStates.find((player: { name: string }) => player.name === 'Ollie')).toMatchObject({
      dead: recordDeaths, publicDead: recordDeaths,
    });
    const gina = save.playerStates.find((player: { name: string }) => player.name === 'Gina');
    expect(gina).toMatchObject({ dead: true, publicDead: true });
    expect(save.dayStartedWithDeaths).toContain(gina.id);
    expect(within(screen.getByRole('combobox', { name: 'Accuser' })).queryByRole('option', { name: 'Gina' })).not.toBeInTheDocument();
  });

  test('recording a missed Mad Magician self-kill also applies the role handoff before Day', () => {
    render(<App />);
    assignPlayers({ 'Mad Magician': 'Morgan', Spy: 'Sam', Oracle: 'Ollie' });
    openDay();
    clickButton('Finish day');
    chooseFor('Mad Magician', 'Morgan');
    clickButton('Finish night');
    clickButton('Record deaths and continue');
    expect(screen.getByRole('heading', { name: 'Day proceedings' })).toBeVisible();
    const save = JSON.parse(savedGame());
    expect(save.characters.find(({ role }: Character) => role === 'Mad Magician')).toMatchObject({ player: 'Sam' });
    expect(save.playerStates.find((player: { name: string }) => player.name === 'Morgan')).toMatchObject({
      dead: true, publicDead: true,
    });
  });

  test('players protected from death do not trigger the finish-night confirmation', () => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', Lucky: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    openDay();
    clickButton('Finish day');
    chooseFor('Mad Magician', 'Ollie');
    expect(results().getByText(/Saved by Lucky/)).toBeVisible();
    clickButton('Finish night');
    expect(screen.queryByRole('dialog', { name: 'Confirm night deaths?' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Day proceedings' })).toBeVisible();
  });

  test('does not wake a Ravenkeeper whose kill was blocked', () => {
    render(<App />);
    assignPlayers({ Ravenkeeper: 'Rae', Cleric: 'Cleo', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    clickButton('Night');
    chooseFor('Cleric', 'Rae');
    chooseFor('Mad Magician', 'Rae');

    expect(results().getByText(/Villain stopped by Cleric/)).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Ravenkeeper died!' })).not.toBeInTheDocument();
  });

  test('restores older rooms with Lucky and spends the protection on the first eligible night death', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Ravenkeeper: 'Rae', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    const save = JSON.parse(savedGame());
    save.traits = save.traits.filter(({ role }: { role: string }) => role !== 'Lucky');
    delete save.luckyUsedBy;
    const usedDrawNumbers = [...save.characters, ...save.traits].map(({ randomNumber }) => randomNumber);
    unmount();
    localStorage.setItem(localGameKey, JSON.stringify(save));

    const { unmount: closeReopenedGame } = render(<App />);
    assignPlayers({ Lucky: 'Rae' });
    const lucky = JSON.parse(savedGame()).traits.find(({ role }: { role: string }) => role === 'Lucky');
    expect(usedDrawNumbers).not.toContain(lucky.randomNumber);
    clickButton('Night');
    chooseFor('Mad Magician', 'Rae');
    expect(results().getByText(/Saved by Lucky/)).toBeVisible();
    expect(results().getByRole('checkbox', { name: 'Killed' })).toBeDisabled();
    expect(screen.queryByRole('heading', { name: 'Ravenkeeper died!' })).not.toBeInTheDocument();
    clickButton('Reset Night Phase');
    closeReopenedGame();

    render(<App />);
    clickButton('Night');
    chooseFor('Mad Magician', 'Rae');
    expect(results().getByText('Killed by Villain')).toBeVisible();
    expect(results().getByRole('checkbox', { name: 'Killed' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Ravenkeeper died!' })).toBeVisible();
  });

  test('Lucky leaves executions and unblockable Assassin kills unprotected', () => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', Lucky: 'Ollie', Assassin: 'Ash' });
    clickButton('Night');
    chooseFor('Assassin', 'Ollie');
    expect(results().getByText('Assassinated')).toBeVisible();
    expect(results().queryByText(/Saved by Lucky/)).not.toBeInTheDocument();
    expect(results().getByRole('checkbox', { name: 'Killed' })).toBeEnabled();
    openDay();
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Ollie');
    clickButton('Finish day');
    clickButton('Players');
    expect(record('Oracle').getByRole('checkbox', { name: 'Killed' })).toBeChecked();
  });

  test('does not wake a Ravenkeeper executed during the day', () => {
    render(<App />);
    assignPlayers({ Ravenkeeper: 'Rae' });
    openDay();
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Rae');
    clickButton('Finish day');
    expect(screen.getByRole('heading', { name: 'Night phase' })).toBeVisible();
    expect(results().getByText('No deaths to record.')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Ravenkeeper died!' })).not.toBeInTheDocument();
  });

  test('enforces the Grim Reaper’s kill restriction after a daytime execution', () => {
    render(<App />);
    assignPlayers({ 'Grim Reaper': 'Gray', Spy: 'Sam', Oracle: 'Ollie', Hero: 'Hale' });
    openDay();
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Ollie');
    clickButton('Finish day');
    chooseFor('Hero', 'Sam');

    expect(prompt('Grim Reaper').getByText(/you cannot kill tonight/)).toBeVisible();
    expect(prompt('Grim Reaper').queryByRole('combobox')).not.toBeInTheDocument();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
    expect(results().getByText('No deaths to record.')).toBeVisible();
  });

  test('ends Townguard protection when the Townguard dies', () => {
    render(<App />);
    assignPlayers({ Townguard: 'Tess', Oracle: 'Ollie', Gravekeeper: 'Gina', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    shareUnused('Bedmaker', 'Hero', 'Grandparent');
    clickButton('Start');
    chooseFor('Townguard', 'Ollie');
    chooseFor('Townguard', 'Gina', 1);
    clickButton('Players');
    fireEvent.click(record('Townguard').getByRole('checkbox', { name: 'Killed' }));
    clickButton('Night');
    chooseFor('Mad Magician', 'Ollie');

    expect(results().queryByText(/Villain stopped by Townguard/)).not.toBeInTheDocument();
    expect(results().getByText('Killed by Villain')).toBeVisible();
  });

  test('does not offer the Assassin a second kill after resetting the night', () => {
    render(<App />);
    assignPlayers({ Assassin: 'Ash', Oracle: 'Ollie' });
    clickButton('Night');
    chooseFor('Assassin', 'Ollie');
    expect(results().getByText('Assassinated')).toBeVisible();
    fireEvent.click(results().getByRole('checkbox', { name: 'Killed' }));
    clickButton('Reset Night Phase');

    expect(screen.queryByText(/If you wish to use your one-time ability/)).not.toBeInTheDocument();
  });

  test('lets the Hero stop the Villain again on the next night', () => {
    render(<App />);
    assignPlayers({ Hero: 'Hale', Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    clickButton('Night');
    chooseFor('Mad Magician', 'Ollie');
    chooseFor('Hero', 'Morgan');
    expect(prompt('Mad Magician').getByText(/The Hero stopped you/)).toBeVisible();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
    clickButton('Reset Night Phase');
    chooseFor('Mad Magician', 'Ollie');
    chooseFor('Hero', 'Morgan');

    expect(results().queryByText('Must wait for hero')).not.toBeInTheDocument();
    expect(prompt('Mad Magician').getByText(/The Hero stopped you/)).toBeVisible();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
  });

  test('restores the spent Assassin while keeping Hero available after loading a save', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Assassin: 'Ash', Hero: 'Hale', Oracle: 'Ollie', 'Mad Magician': 'Morgan' });
    clickButton('Night');
    chooseFor('Assassin', 'Ollie');
    chooseFor('Hero', 'Morgan');
    expect(results().getByText('Assassinated')).toBeVisible();
    clickButton('Reset Night Phase');
    unmount();

    render(<App />);
    clickButton('Night');
    expect(screen.getByText(/Used abilities.*Assassin/)).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Assassin target or skip' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Hero target' })).toBeEnabled();
  });

  test('excludes the Spy from their own target options as the prompt requires', () => {
    render(<App />);
    assignPlayers({ Spy: 'Sam', Oracle: 'Ollie' });
    clickButton('Night');

    expect(prompt('Spy').getByText(/other than yourself/)).toBeVisible();
    expect(prompt('Spy').queryByRole('option', { name: 'Sam' })).not.toBeInTheDocument();
  });

  test('adds both Vampire roles to an older saved game', () => {
    const { unmount } = render(<App />);
    const saved = JSON.parse(savedGame());
    saved.characters = saved.characters.filter(({ role }: Character) => !role.startsWith('Vampire'));
    unmount();
    localStorage.setItem(localGameKey, JSON.stringify(saved));
    render(<App />);
    expect(record('Vampire').getByRole('textbox')).toBeVisible();
    expect(record('Vampire Spawn').getByRole('textbox')).toBeVisible();
  });

  test('turns marked executions into dead evil Spawn and preserves earlier Spawn', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Vampire: 'Val', Oracle: 'Ollie', Investigator: 'Ivy', Gravekeeper: 'Gina', 'Evil Twin': 'Tina' });
    shareUnused('Bedmaker', 'Hero', 'Grandparent');
    clickButton('Start');
    clickButton('Begin opening');
    expect(prompt('Investigator').getByText(/There is no Minion in play/)).toBeVisible();
    chooseFor('Vampire', 'Ollie');
    clickButton('Finish opening');
    const execute = (name: string) => chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), name);
    execute('Ollie');
    expect(screen.getByText(/turn them into a Vampire Spawn as Night begins/)).toBeVisible();
    const original = JSON.parse(savedGame()).playerStates.find(({ name }: { name: string }) => name === 'Ollie');
    clickButton('Finish day');
    expect(screen.getByRole('region', { name: 'Vampire Spawn conversion' })).toHaveTextContent('Ollie changed from Oracle to Vampire Spawn');
    expect(prompt('Gravekeeper').getByText(/Ollie.+was the Oracle/)).toBeVisible();
    const snapshot = JSON.parse(savedGame());
    expect(snapshot.playerStates.find(({ id }: { id: string }) => id === original.id)).toMatchObject({
      dead: true, publicDead: true, finalVoteUsed: false, assignmentVersion: original.assignmentVersion + 1,
    });
    expect(snapshot.characters.find(({ player }: Character) => player === 'Ollie')).toMatchObject({ role: 'Vampire Spawn', type: 'minion' });
    unmount();
    render(<App />);
    clickButton('Night');
    expect(screen.getByRole('region', { name: 'Vampire Spawn conversion' })).toHaveTextContent('Ollie changed from Oracle to Vampire Spawn');
    expect(prompt('Vampire').queryByRole('option', { name: 'Ollie' })).not.toBeInTheDocument();
    chooseFor('Vampire', 'Ivy');
    chooseFor('Vampire', 'Gina', 1);
    clickButton('Finish night');
    clickButton('Leave alive and continue');
    fireEvent.click(screen.getByRole('button', { name: 'Use final vote for Ollie' }));
    execute('Ivy');
    clickButton('Finish day');
    const next = JSON.parse(savedGame());
    expect(next.characters.filter(({ role, player }: Character) => role === 'Vampire Spawn' && player).map(({ player }: Character) => player))
      .toEqual(['Ollie', 'Ivy']);
    expect(next.characters.find(({ player }: Character) => player === 'Tina').role).toBe('Evil Twin');
    expect(next.playerStates.find(({ id }: { id: string }) => id === original.id).finalVoteUsed).toBe(true);
  });

  test('expires the Vampire’s mark when Day ends without an execution', () => {
    render(<App />);
    assignPlayers({ Vampire: 'Val', Oracle: 'Ollie', Investigator: 'Ivy' });
    shareUnused('Bedmaker', 'Hero', 'Grandparent');
    clickButton('Start');
    clickButton('Begin opening');
    chooseFor('Vampire', 'Ollie');
    clickButton('Finish opening');
    clickButton('Finish day');
    chooseFor('Vampire', 'Ivy');
    chooseFor('Vampire', 'Ollie', 1);
    clickButton('Finish night');
    clickButton('Leave alive and continue');
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Ollie');
    clickButton('Finish day');
    expect(screen.queryByRole('region', { name: 'Vampire Spawn conversion' })).not.toBeInTheDocument();
    expect(JSON.parse(savedGame()).characters.find(({ player }: Character) => player === 'Ollie').role).toBe('Oracle');
  });

  test('gives the villain a fresh attack when the storyteller ignores a successful Hero block for one night', () => {
    render(<App />);
    assignPlayers({ Hero: 'Harriet', 'Mad Magician': 'Morgan', Spy: 'Sam', Oracle: 'Ollie' });
    clickButton('Night');
    clickButton('Begin night');
    chooseFor('Mad Magician', 'Morgan');
    chooseFor('Hero', 'Morgan');
    expect(prompt('Mad Magician').getByText(/stopped you from attacking tonight/)).toBeVisible();
    expect(prompt('Mad Magician').queryByRole('combobox')).not.toBeInTheDocument();
    clickButton('Ignore Hero Ability');
    expect(prompt('Hero').getByRole('combobox')).toHaveValue('Morgan');
    expect(prompt('Mad Magician').getByRole('combobox')).toHaveValue('_NULL');
    chooseFor('Mad Magician', 'Ollie');
    expect(results().getByText(/Killed by Villain/)).toBeVisible();
    clickButton('Restore Hero Ability');
    expect(results().queryByText(/Killed by Villain/)).not.toBeInTheDocument();
    clickButton('Ignore Hero Ability');
    chooseFor('Mad Magician', 'Ollie');
    clickButton('Finish night');
    clickButton('Leave alive and continue');
    clickButton('Finish day');
    chooseFor('Hero', 'Morgan');
    expect(prompt('Mad Magician').getByText(/stopped you from attacking tonight/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ignore Hero Ability' })).toBeVisible();
  });

  test('lets the Grim Reaper attack after an execution without reversing the execution', () => {
    const { unmount } = render(<App />);
    assignPlayers({ 'Grim Reaper': 'Grim', Spy: 'Sam', Oracle: 'Ollie', Dreamer: 'Drew' });
    openDay();
    chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Drew');
    clickButton('Finish day');
    expect(prompt('Grim Reaper').getByText(/Someone died today, so you cannot kill tonight/)).toBeVisible();
    clickButton('Allow Grim Reaper Attack');
    expect(prompt('Grim Reaper').getByRole('combobox')).toHaveValue('_NULL');
    chooseFor('Grim Reaper', 'Ollie');
    expect(results().getByText(/Killed by Villain/)).toBeVisible();
    unmount();
    render(<App />);
    clickButton('Night');
    expect(prompt('Grim Reaper').getByRole('combobox')).toHaveValue('Ollie');
    clickButton('Restore Day Death Restriction');
    expect(results().queryByText(/Killed by Villain/)).not.toBeInTheDocument();
    clickButton('Day');
    expect(screen.getByText('Drew was executed.')).toBeVisible();
    expect(JSON.parse(savedGame()).playerStates.find(({ name }: { name: string }) => name === 'Drew').dead).toBe(true);
  });
});
