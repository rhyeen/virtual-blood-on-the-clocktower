import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { localGameKey } from './utils/gameSave';
import { Character } from './entities/characters';
import {
  assignPlayers, choose, chooseFor, clickButton, prompt, record, results, savedGame, shareUnused,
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

  test('keeps Night usable after a selected kill target is renamed on Players', () => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    clickButton('Night');
    chooseFor('Mad Magician', 'Ollie');
    expect(results().getByText('Killed by Villain')).toBeVisible();
    clickButton('Players');
    assignPlayers({ Oracle: 'Alex' });
    clickButton('Night');

    expect(results().getByText('Must wait for mad magician')).toBeVisible();
    chooseFor('Mad Magician', 'Alex');
    expect(results().getByText('Killed by Villain')).toBeVisible();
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

  test('does not wake a Ravenkeeper executed during the day', () => {
    render(<App />);
    assignPlayers({ Ravenkeeper: 'Rae' });
    clickButton('Night');
    choose(screen.getByRole('combobox'), 'Rae');

    expect(results().getByText('Executed Today')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Ravenkeeper died!' })).not.toBeInTheDocument();
  });

  test('enforces the Grim Reaper’s kill restriction after a daytime execution', () => {
    render(<App />);
    assignPlayers({ 'Grim Reaper': 'Gray', Spy: 'Sam', Oracle: 'Ollie', Hero: 'Hale' });
    clickButton('Night');
    chooseFor('Hero', 'Sam');
    chooseFor('Grim Reaper', 'Hale');
    expect(results().getByText('Killed by Villain')).toBeVisible();
    choose(screen.getByRole('combobox', { name: 'Daytime execution' }), 'Ollie');

    expect(prompt('Grim Reaper').getByText(/you cannot kill tonight/)).toBeVisible();
    expect(prompt('Grim Reaper').queryByRole('combobox')).not.toBeInTheDocument();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
    expect(results().getByText('Executed Today')).toBeVisible();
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

  test('does not let the Hero stop a second villain kill after resetting the night', () => {
    render(<App />);
    assignPlayers({ Hero: 'Hale', Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
    clickButton('Night');
    chooseFor('Hero', 'Morgan');
    chooseFor('Mad Magician', 'Ollie');
    expect(prompt('Mad Magician').getByText(/The Hero stopped you/)).toBeVisible();
    expect(results().queryByText('Killed by Villain')).not.toBeInTheDocument();
    clickButton('Reset Night Phase');
    if (screen.queryByText('Hero:', { exact: true })) {
      const heroChoice = prompt('Hero').queryByRole('combobox') as HTMLSelectElement | null;
      if (heroChoice && !heroChoice.disabled) choose(heroChoice, 'Morgan');
    }
    chooseFor('Mad Magician', 'Ollie');

    expect(results().queryByText('Must wait for hero')).not.toBeInTheDocument();
    expect(prompt('Mad Magician').queryByText(/The Hero stopped you/)).not.toBeInTheDocument();
    expect(results().getByText('Killed by Villain')).toBeVisible();
  });

  test('restores both spent abilities when a saved game is loaded into a fresh session', () => {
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
    expect(screen.getByText(/Used abilities.*Assassin, Hero/)).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Assassin target or skip' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Hero target' })).not.toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'Resulting Deaths' })).toBeVisible();
  });
});
