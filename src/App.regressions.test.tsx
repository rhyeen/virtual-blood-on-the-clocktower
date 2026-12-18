import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { Character } from './entities/characters';
import {
  assignPlayers, choose, chooseFor, clickButton, loadGame, prompt, record, results, saveGame, shareUnused,
} from './testUtils/game';

describe('gameplay and save regressions', () => {
  test.each([
    ['blank', ''],
    ['malformed', '{'],
    ['missing required fields', '{"characters":[]}'],
  ])('rejects %s save data without a runtime error or loss of the current game', (_label, data) => {
    render(<App />);
    assignPlayers({ Oracle: 'Ollie' });
    const errors: unknown[] = [];
    const capture = (event: ErrorEvent) => {
      errors.push(event.error);
      event.preventDefault();
    };
    window.addEventListener('error', capture);
    try {
      loadGame(data);
    } finally {
      window.removeEventListener('error', capture);
    }
    expect(record('Oracle').getByRole('textbox')).toHaveValue('Ollie');
    expect(errors.map(String)).toEqual([]);
    expect(screen.getByRole('alert')).toBeVisible();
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
    const saved = saveGame();
    unmount();

    render(<App />);
    loadGame(saved);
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
    render(<App />);
    assignPlayers({ Oracle: 'Ollie', Gravekeeper: 'Gina' });
    shareUnused('Bedmaker', 'Hero', 'Grandparent');
    const saved = JSON.parse(saveGame());
    const vampire = new Character('Vampire', true, 'villain');
    vampire.player = 'Val';
    vampire.randomNumber = saved.characters.length + saved.traits.length + 1;
    saved.characters.push(vampire.json());
    loadGame(JSON.stringify(saved));
    clickButton('Start');
    expect(screen.getByText(/You are the Vampire. You do not start with any Minions/)).toBeVisible();

    clickButton('Night');
    expect(screen.queryByText('Vampire requires a minion.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Resulting Deaths' })).toBeVisible();
  });
});
