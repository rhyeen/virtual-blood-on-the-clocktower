import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import { localGameKey } from './utils/gameSave';
import { Character } from './entities/characters';
import {
  assignPlayers, chooseByLabel, chooseFor, clickButton, openDay, prompt, record, results, savedGame, shareUnused,
} from './testUtils/game';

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
    chooseFor('Hero', 'Morgan');
    chooseFor('Mad Magician', 'Ollie');
    expect(prompt('Mad Magician').getByText(/The Hero stopped you/)).toBeVisible();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
    clickButton('Reset Night Phase');
    chooseFor('Hero', 'Morgan');
    chooseFor('Mad Magician', 'Ollie');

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
    chooseFor('Mad Magician', 'Hale');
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

  test('lets a minionless Vampire proceed from setup into the night', () => {
    const { unmount } = render(<App />);
    assignPlayers({ Oracle: 'Ollie', Gravekeeper: 'Gina' });
    shareUnused('Bedmaker', 'Hero', 'Grandparent');
    const saved = JSON.parse(savedGame());
    const vampire = new Character('Vampire', true, 'villain');
    vampire.player = 'Val';
    vampire.randomNumber = saved.characters.length + saved.traits.length + 1;
    saved.characters.push(vampire.json());
    unmount();
    localStorage.setItem(localGameKey, JSON.stringify(saved));
    render(<App />);
    clickButton('Start');
    expect(screen.getByText(/You are the Vampire. You do not start with any Minions/)).toBeVisible();

    clickButton('Night');
    expect(screen.queryByText('Vampire requires a minion.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Night outcomes' })).toBeVisible();
  });
});
