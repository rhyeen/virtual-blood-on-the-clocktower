import { fireEvent, screen, within } from '@testing-library/react';
import { localGameKey } from '../utils/gameSave';

export function clickButton(name: string) {
  fireEvent.click(screen.getByRole('button', { name, exact: true }));
}

export function record(role: string) {
  const field = screen.getByRole('textbox', { name: label => label === `${role} player` || label === `${role} trait player` });
  return within(field.closest<HTMLElement>('.character-row, .trait-row')!);
}

export function assignPlayers(assignments: Record<string, string>) {
  Object.entries(assignments).forEach(([role, player]) => {
    fireEvent.change(record(role).getByRole('textbox'), { target: { value: player } });
  });
}

export function shareUnused(...roles: string[]) {
  roles.forEach(role => fireEvent.click(record(role).getByRole('checkbox', { name: 'Share Unused' })));
}

export function prompt(role: string) {
  return within(screen.getByText(role, { exact: true, selector: '.prompt-role' }).closest('article')!);
}

export function choose(select: HTMLElement, value: string) {
  fireEvent.change(select, { target: { value } });
}

export function chooseByLabel(select: HTMLElement, name: string) {
  choose(select, within(select).getByRole('option', { name, exact: true }).getAttribute('value')!);
}

export function openDay() {
  clickButton('Start');
  clickButton('Begin opening');
  clickButton('Finish opening');
}

export function chooseFor(role: string, player: string, choiceIndex = 0) {
  choose(prompt(role).getAllByRole('combobox')[choiceIndex], player);
}

export function results() {
  return within(screen.getByRole('region', { name: 'Night outcomes' }));
}

export function savedGame() {
  return localStorage.getItem(localGameKey)!;
}
