import { fireEvent, screen, within } from '@testing-library/react';

export function clickButton(name: string) {
  fireEvent.click(screen.getByRole('button', { name, exact: true }));
}

export function record(role: string) {
  return within(screen.getByText(role, { exact: true }).parentElement!);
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
  return within(screen.getByText(`${role}:`, { exact: true }).parentElement!.parentElement!);
}

export function choose(select: HTMLElement, value: string) {
  fireEvent.change(select, { target: { value } });
}

export function chooseFor(role: string, player: string, choiceIndex = 0) {
  choose(prompt(role).getAllByRole('combobox')[choiceIndex], player);
}

export function results() {
  return within(screen.getByRole('region', { name: 'Resulting Deaths' }));
}

export function saveField() {
  return screen.getByRole('textbox', { name: 'Game snapshot JSON' }) as HTMLTextAreaElement;
}

export function saveGame() {
  clickButton('Save Game');
  return saveField().value;
}

export function loadGame(json: string) {
  fireEvent.change(saveField(), { target: { value: json } });
  clickButton('Load Game');
}
