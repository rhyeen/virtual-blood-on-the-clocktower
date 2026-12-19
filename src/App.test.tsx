import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import { localGameKey } from './utils/gameSave';
import { allCharacters, allTraits } from './components/Game';
import {
  assignPlayers, choose, chooseByLabel, chooseFor, clickButton, openDay, prompt, record, results, savedGame, shareUnused,
} from './testUtils/game';

beforeEach(() => localStorage.removeItem(localGameKey));

test('deals every enabled character and trait its own number from one contiguous range', () => {
  render(<App />);
  const { characters, traits } = JSON.parse(savedGame());
  expect(characters.map(({ role }: { role: string }) => role))
    .toEqual(allCharacters.filter(character => character.includeInGame).map(character => character.role));
  expect(traits.map(({ role }: { role: string }) => role))
    .toEqual(allTraits.filter(trait => trait.includeInGame).map(trait => trait.role));
  const numbers = [...characters, ...traits].map(({ randomNumber }) => randomNumber);
  expect(numbers.sort((a, b) => a - b)).toEqual(Array.from({ length: numbers.length }, (_, i) => i + 1));
  expect(screen.queryByText('Vampire', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Lucky trait player' })).toBeVisible();
});

test('allows final votes for dead players and clears unused-role sharing when a role is assigned', () => {
  render(<App />);
  const finalVote = record('Gravekeeper').getByRole('checkbox', { name: 'Final Vote' });
  const share = record('Gravekeeper').getByRole('checkbox', { name: 'Share Unused' });
  expect(finalVote).toBeDisabled();
  expect(record('Poisoner').getByRole('checkbox', { name: 'Share Unused' })).toBeDisabled();
  fireEvent.click(share);
  expect(share).toBeChecked();
  assignPlayers({ Gravekeeper: 'Alice' });
  expect(share).toBeDisabled();
  expect(share).not.toBeChecked();
  fireEvent.click(record('Gravekeeper').getByRole('checkbox', { name: 'Killed' }));
  expect(finalVote).toBeEnabled();
  fireEvent.click(finalVote);
  expect(finalVote).toBeChecked();
});

test('keeps a roster row editable while its assignment changes the active filter', () => {
  render(<App />);
  clickButton('Unused');
  const field = screen.getByRole('textbox', { name: 'Oracle player' });
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: 'V' } });
  expect(field).toBeVisible();
  fireEvent.change(field, { target: { value: 'Vera' } });
  fireEvent.blur(field);
  expect(field).not.toBeInTheDocument();

  clickButton('Assigned');
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a role or player' }), { target: { value: 'vera' } });
  expect(screen.getByRole('textbox', { name: 'Oracle player' })).toHaveValue('Vera');
  expect(screen.queryByRole('textbox', { name: 'Gravekeeper player' })).not.toBeInTheDocument();
});

test('requires three unused roles in the Villain card before generating their message', () => {
  render(<App />);
  assignPlayers({ Gravekeeper: 'Alice', 'Mad Magician': 'Morgan', Spy: 'Sam' });
  shareUnused('Oracle', 'Bedmaker');
  clickButton('Start');
  expect(prompt('Gravekeeper').getByText(/You are the Gravekeeper/)).toBeVisible();
  expect(screen.queryByText(/Sam is your Minion/)).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('region', { name: 'Villain bluffs' })).getByRole('checkbox', { name: 'Hero' }));
  expect(screen.getByText(/Morgan is your Villain/)).toBeVisible();
  expect(screen.getByText(/Sam is your Minion.*Bedmaker, Hero, Oracle/)).toBeVisible();
});

test('counts the Recluse as evil in the Gossipmonger opening clue', () => {
  render(<App />);
  assignPlayers({ Gossipmonger: 'Gus', Oracle: 'Ollie', Gravekeeper: 'Alice', Spy: 'Sam', Recluse: 'Ollie' });
  shareUnused('Bedmaker', 'Hero', 'Grandparent');
  clickButton('Start');
  chooseFor('Gossipmonger', 'Alice');
  chooseFor('Gossipmonger', 'Ollie', 1);
  expect(prompt('Gossipmonger').getByText(/One is evil/)).toBeVisible();
  chooseFor('Gossipmonger', 'Sam');
  expect(prompt('Gossipmonger').getByText(/Both are evil/)).toBeVisible();
});

test('copies a player’s opening role and revealed traits together', async () => {
  render(<App />);
  assignPlayers({ 'Fortune Teller': 'Frank', Oracle: 'Ollie', Saint: 'Frank', Recluse: 'Frank', Drunk: 'Frank' });
  shareUnused('Bedmaker', 'Hero', 'Grandparent');
  clickButton('Start');
  expect(prompt('Fortune Teller').getByText(/You have the Saint trait.*You have the Recluse trait/)).toBeVisible();
  chooseFor('Fortune Teller', 'Ollie');

  const message = prompt('Fortune Teller').getByText(/You are the Fortune Teller.*You have the Saint trait.*You have the Recluse trait/);
  expect(message).toBeVisible();
  expect(prompt('Oracle').queryByText(/You have the .* trait/)).not.toBeInTheDocument();
  expect(screen.queryByText(/You have the Drunk trait|^(Saint|Recluse):$/)).not.toBeInTheDocument();

  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    fireEvent.click(message);
    await waitFor(() => expect(screen.getByText(/Copied to clipboard:/)).toBeVisible());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(
      /^You are the Fortune Teller\.[\s\S]*\n\nYou have the Saint trait\.[\s\S]*\n\nYou have the Recluse trait\./,
    ));
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard');
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  }
});

test.each([
  ['Gossipmonger', 'Start'],
  ['Medicine Doctor', 'Start'],
  ['Townguard', 'Start'],
  ['Bard', 'Night'],
  ['Fortune Teller', 'Night'],
  ['Bedmaker', 'Night'],
])('%s blocks the sibling dropdown selection in both directions', (role, phase) => {
  render(<App />);
  assignPlayers({ [role]: 'Lead', Oracle: 'Ollie', Gravekeeper: 'Gina' });
  shareUnused('Hero', 'Dreamer', 'Grandparent');
  clickButton(phase);
  const [first, second] = prompt(role).getAllByRole('combobox');
  const options = prompt(role).getAllByRole('option', { name: /^Ollie(?: \(Oracle\))?$/ });

  choose(first, 'Ollie');
  expect(options[0]).toBeEnabled();
  expect(options[1]).toBeDisabled();
  choose(first, 'Gina');
  expect(options[1]).toBeEnabled();
  choose(second, 'Ollie');
  expect(options[0]).toBeDisabled();
  expect(first).toHaveValue('Gina');
  expect(second).toHaveValue('Ollie');
});

test('lets the storyteller correct a duplicate Bard selection loaded from an older save', () => {
  const { unmount } = render(<App />);
  assignPlayers({ Bard: 'Bea', Oracle: 'Ollie', Gravekeeper: 'Gina', 'Mad Magician': 'Morgan', Spy: 'Sam' });
  const saved = JSON.parse(savedGame());
  saved.bardChoices = ['Ollie', 'Ollie'];
  saved.drunkFromBardChoice = 'Ollie';
  unmount();
  localStorage.setItem(localGameKey, JSON.stringify(saved));
  render(<App />);
  clickButton('Night');
  expect(prompt('Bard').getAllByRole('combobox')).toHaveLength(2);
  expect(results().getByText('Must wait for bard')).toBeVisible();

  chooseFor('Bard', 'Gina', 1);
  const [, , drunkChoice] = prompt('Bard').getAllByRole('combobox');
  expect(prompt('Bard').getAllByRole('option', { name: 'Ollie (Oracle)' })).toHaveLength(1);
  expect(prompt('Bard').getAllByRole('option', { name: 'No drunk' })).toHaveLength(1);
  choose(drunkChoice, 'Bea');
  chooseFor('Mad Magician', 'Ollie');
  expect(results().getByText(/Villain stopped by Bard/)).toBeVisible();
});

test.each(['Assassin', 'Grim Reaper'])('%s can skip without an ambiguous self-target option', (role) => {
  render(<App />);
  assignPlayers({ [role]: 'Lead', Oracle: 'Ollie', Spy: 'Sam' });
  clickButton('Night');
  expect(prompt(role).queryByRole('option', { name: 'Lead' })).not.toBeInTheDocument();
  expect(prompt(role).getByRole('option', { name: '~~~Skip~~~' })).toHaveValue('Lead');
  chooseFor(role, 'Lead');
  expect(results().queryByText(/Must wait for|Killed by Villain|Assassinated/)).not.toBeInTheDocument();
});

test('automatically restores opening choices and night state when the app reopens', () => {
  const { unmount } = render(<App />);
  assignPlayers({ Gravekeeper: 'Alice', 'Fortune Teller': 'Frank', Oracle: 'Ollie', Saint: 'Alice' });
  shareUnused('Bedmaker', 'Hero', 'Grandparent');
  fireEvent.click(record('Gravekeeper').getByRole('checkbox', { name: 'Killed' }));
  fireEvent.click(record('Gravekeeper').getByRole('checkbox', { name: 'Final Vote' }));
  clickButton('Start');
  chooseFor('Fortune Teller', 'Ollie');
  clickButton('Night');
  chooseFor('Fortune Teller', 'Ollie');
  chooseFor('Fortune Teller', 'Alice', 1);
  const saved = JSON.stringify({ ...JSON.parse(savedGame()), executedToday: 'Alice' });
  unmount();
  localStorage.setItem(localGameKey, saved);

  render(<App />);
  expect(record('Gravekeeper').getByRole('textbox')).toHaveValue('Alice');
  expect(record('Gravekeeper').getByRole('checkbox', { name: 'Killed' })).toBeChecked();
  expect(record('Gravekeeper').getByRole('checkbox', { name: 'Final Vote' })).toBeChecked();
  expect(record('Saint').getByRole('textbox')).toHaveValue('Alice');
  expect(screen.queryByRole('button', { name: 'Save Game' })).not.toBeInTheDocument();
  expect(JSON.parse(savedGame())).toEqual(JSON.parse(saved));
  clickButton('Night');
  expect(screen.getByRole('heading', { name: /The Saint was executed/ })).toBeVisible();
  expect(prompt('Fortune Teller').getByText(/At least one .* register as a Villain/)).toBeVisible();

  clickButton('Reset Night Phase');
  expect(screen.queryByRole('heading', { name: /The Saint was executed/ })).not.toBeInTheDocument();
  expect(prompt('Fortune Teller').queryByText(/register as a Villain/)).not.toBeInTheDocument();
  clickButton('Start');
  expect(prompt('Fortune Teller').getByRole('combobox')).toHaveValue('Ollie');
});

test('waits for the Poisoner before reporting the executed role to the Gravekeeper', () => {
  render(<App />);
  assignPlayers({ Gravekeeper: 'Gina', Oracle: 'Ollie', Poisoner: 'Pat' });
  openDay();
  chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Ollie');
  clickButton('Finish day');
  expect(prompt('Gravekeeper').getByText('Must wait for poisoner')).toBeVisible();
  expect(results().getByText('Must wait for poisoner')).toBeVisible();
  chooseFor('Poisoner', 'Pat');
  expect(prompt('Gravekeeper').getByText(/Ollie, who was executed today, was the Oracle/)).toBeVisible();
  expect(results().getByText('No deaths to record.')).toBeVisible();
});

test('lists a villain victim, adds their Grandparent, and lets the storyteller record the deaths', () => {
  render(<App />);
  assignPlayers({ Grandparent: 'Grace', Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
  shareUnused('Bedmaker', 'Hero', 'Gravekeeper');
  clickButton('Start');
  chooseFor('Grandparent', 'Ollie');
  clickButton('Night');
  expect(results().getByText('Must wait for mad magician')).toBeVisible();
  chooseFor('Mad Magician', 'Ollie');
  expect(results().getByText('Killed by Villain')).toBeVisible();
  expect(results().getByText('Villain killed grandchild')).toBeVisible();
  results().getAllByRole('checkbox', { name: 'Killed' }).forEach(checkbox => fireEvent.click(checkbox));
  clickButton('Reset Night Phase');
  clickButton('Players');
  expect(record('Oracle').getByRole('checkbox', { name: 'Killed' })).toBeChecked();
  expect(record('Grandparent').getByRole('checkbox', { name: 'Killed' })).toBeChecked();
});

test('lets a sober Cleric stop a villain kill', () => {
  render(<App />);
  assignPlayers({ Cleric: 'Cleo', Oracle: 'Ollie', 'Mad Magician': 'Morgan', Spy: 'Sam' });
  clickButton('Night');
  chooseFor('Cleric', 'Ollie');
  chooseFor('Mad Magician', 'Ollie');
  expect(results().getByText(/Villain stopped by Cleric/)).toBeVisible();
  expect(results().getByRole('checkbox', { name: 'Killed' })).not.toBeChecked();
});

test('reports the Spy target’s role and all assigned traits', () => {
  render(<App />);
  assignPlayers({ Spy: 'Sam', Oracle: 'Ollie', Saint: 'Ollie', Recluse: 'Ollie' });
  clickButton('Night');
  chooseFor('Spy', 'Ollie');
  expect(prompt('Spy').getByText(/Ollie is the Oracle and has the trait\(s\): Saint, Recluse/)).toBeVisible();
});

test('counts the dead Recluse and dead minion for the Dreamer, and excludes living evil players', () => {
  render(<App />);
  assignPlayers({ Dreamer: 'Drew', Oracle: 'Ollie', Spy: 'Sam', 'Evil Twin': 'Eve', Recluse: 'Ollie' });
  fireEvent.click(record('Oracle').getByRole('checkbox', { name: 'Killed' }));
  fireEvent.click(record('Spy').getByRole('checkbox', { name: 'Killed' }));
  clickButton('Night');
  expect(prompt('Dreamer').getByText(/You know 2 dead player\(s\) are evil/)).toBeVisible();
  expect(screen.queryByText('Spy:', { exact: true })).not.toBeInTheDocument();
});

test('opens the final day after executing the Villain with a living Mastermind', () => {
  render(<App />);
  assignPlayers({ 'Mad Magician': 'Morgan', Mastermind: 'Max', Spy: 'Sam' });
  openDay();
  chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Morgan');
  clickButton('Finish day');
  expect(screen.getByText('The Mastermind’s final day is next.')).toBeVisible();
  clickButton('Finish night');
  expect(screen.getByText(/The Mastermind has one final day/)).toBeVisible();
});

test('ends the game after executing the Villain with a dead Mastermind', () => {
  render(<App />);
  assignPlayers({ 'Mad Magician': 'Morgan', Mastermind: 'Max', Spy: 'Sam' });
  fireEvent.click(record('Mastermind').getByRole('checkbox', { name: 'Killed' }));
  openDay();
  chooseByLabel(screen.getByRole('combobox', { name: 'Player to execute' }), 'Morgan');
  clickButton('Finish day');
  expect(screen.getByText('Game over! The good team wins.')).toBeVisible();
});
