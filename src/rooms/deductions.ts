import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { roleDescription, roleReference } from './reference';

export const confidenceLevels = [
  { value: '???', label: 'Very unsure' }, { value: '??', label: 'Unsure' },
  { value: '?', label: 'Fairly sure' }, { value: '!', label: 'Certain' },
] as const;

export type Confidence = typeof confidenceLevels[number]['value'];
export const presenceLabels = { in: 'In Game', out: 'Out of Game' } as const;
export type Presence = { status: keyof typeof presenceLabels; confidence: Confidence };
type Assignment = { player: string; confidence: Confidence };
export type RoleGuess = Presence | { status: 'assigned'; players: Assignment[] };
export type Guesses = Partial<Record<string, RoleGuess>>;
export type SavedEntry = { id: string; title: string; text: string; at?: string };
export type PlayerEntries = {
  draftFor: (id: string) => string;
  saveDraft: (id: string, title: string, text: string) => void;
  remember: (entries: SavedEntry[], discardDrafts?: string[]) => void;
};
type Deductions = { guesses: Guesses; hideExcluded: boolean; notes: Partial<Record<string, string>>; drafts: SavedEntry[]; sent: SavedEntry[] };
export type ChangePresence = (role: string, next?: Presence) => void;
export type ChangeAssignment = (role: string, player: string, change: { confidence?: Confidence } | null) => void;

const initial: Deductions = { guesses: {}, hideExcluded: false, notes: {}, drafts: [], sent: [] };
const defaultConfidence = confidenceLevels[0].value;
export const playerKey = (name: string) => name.trim().toLowerCase();
const noteKey = (name: string) => `player:${playerKey(name)}`;
export const traitNames = Object.keys(roleReference.find(group => group.title === 'Traits')!.roles);
export const hiddenTraits = ['Drunk'];

export function playerAssignments(guesses: Guesses, player: string) {
  const name = playerKey(player);
  return Object.entries(guesses).flatMap(([role, guess]) => {
    const assignment = guess?.status === 'assigned' && guess.players.find(entry => playerKey(entry.player) === name);
    return assignment ? [{ role, guess: assignment }] : [];
  });
}

export function canAssignTo(role: string, player: string, ownName?: string) {
  return !ownName || playerKey(player) !== playerKey(ownName) || hiddenTraits.includes(role);
}

function readConfidence(value: unknown) {
  return confidenceLevels.find(level => level.value === value)?.value ?? defaultConfidence;
}

function readGuess(value: unknown): RoleGuess | undefined {
  if (!value || typeof value !== 'object' || !('status' in value)) return;
  if (value.status === 'in' || value.status === 'out') {
    return { status: value.status, confidence: readConfidence('confidence' in value && value.confidence) };
  }
  if (value.status !== 'assigned') return;
  // Older saves stored a single player on the role record.
  const entries: unknown[] = 'players' in value && Array.isArray(value.players) ? value.players : [value];
  const players = new Map<string, Assignment>();
  for (const entry of entries) {
    if (entry && typeof entry === 'object' && 'player' in entry && typeof entry.player === 'string' && playerKey(entry.player)) {
      players.set(playerKey(entry.player), { player: entry.player, confidence: readConfidence('confidence' in entry && entry.confidence) });
    }
  }
  if (players.size) return { status: 'assigned', players: Array.from(players.values()) };
}

function readEntries(value: unknown): SavedEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.text === 'string');
}

function read(key?: string): Deductions | undefined {
  if (!key) return undefined;
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null');
    if (!stored) return undefined;
    const guesses: Guesses = {};
    for (const [role, value] of Object.entries(stored.guesses ?? {})) {
      const guess = readGuess(value);
      if (roleDescription(role) && guess) guesses[role] = guess;
    }
    const notes = Object.fromEntries(Object.entries(stored.notes ?? {}).filter((entry): entry is [string, string] =>
      entry[0].startsWith('player:') && typeof entry[1] === 'string'));
    return { guesses, hideExcluded: stored.hideExcluded === true, notes, drafts: readEntries(stored.drafts), sent: readEntries(stored.sent) };
  } catch {
    return undefined;
  }
}

export function guessPresence(status: Presence['status']): Presence {
  return { status, confidence: defaultConfidence };
}

export function useDeductions(room: string, player?: string, name?: string, gameNumber = 0) {
  const roomKey = `clocktower:${room}:`;
  const gameKey = gameNumber ? `${roomKey}round:${gameNumber}:` : roomKey;
  const legacyKey = player && !gameNumber ? `${roomKey}${player}:deductions` : undefined;
  // The name stays the same when a phone reconnects as a new seat.
  const key = player && name ? `${gameKey}player:${playerKey(name)}:deductions` : legacyKey;
  const persisted = useMemo(() => read(key) ?? read(legacyKey) ?? initial, [key, legacyKey]);
  const [current, setCurrent] = useState<{ key: string; data: Deductions }>();
  const unavailable = useRef<string>();
  const data = current && current.key === key ? current.data : persisted;

  useEffect(() => {
    if (!gameNumber || !player) return;
    try {
      const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
      for (const stored of keys) {
        if (stored?.startsWith(roomKey) && (stored.endsWith(':deductions') || stored.endsWith(':zoom-night'))) {
          const round = Number(stored.slice(roomKey.length).match(/^round:(\d+):/)?.[1] ?? 0);
          if (round < gameNumber) localStorage.removeItem(stored);
        }
      }
    } catch {
      // The new game still uses a separate key when browser storage is unavailable.
    }
  }, [gameNumber, player, roomKey]);

  useEffect(() => {
    if (!key) return;
    if (legacyKey !== key && !read(key)) {
      const legacy = read(legacyKey);
      if (legacy) {
        try {
          localStorage.setItem(key, JSON.stringify(legacy));
        } catch {
          unavailable.current = key;
        }
      }
    }
    const refresh = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setCurrent({ key, data: read(key) ?? initial });
    };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [key, legacyKey]);

  const update = useCallback((change: (previous: Deductions) => Deductions) => {
    if (!key) return;
    const previous = (unavailable.current === key ? undefined : read(key)) ?? data;
    const next = change(previous);
    if (next === previous) return;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      unavailable.current = undefined;
    } catch {
      // Keep the edits in memory when browser storage is unavailable.
      unavailable.current = key;
    }
    setCurrent({ key, data: next });
  }, [data, key]);

  const changePresence: ChangePresence = (role, next) => update(previous => {
    const guesses = { ...previous.guesses };
    if (next) guesses[role] = next;
    else delete guesses[role];
    return { ...previous, guesses };
  });

  const changeAssignment: ChangeAssignment = (role, player, change) => update(previous => {
    const guesses = { ...previous.guesses };
    const name = playerKey(player);
    const remove = (guess: Extract<RoleGuess, { status: 'assigned' }>): RoleGuess => {
      const players = guess.players.filter(entry => playerKey(entry.player) !== name);
      return players.length ? { status: 'assigned', players } : guessPresence('in');
    };
    const guess = guesses[role];
    const current = guess?.status === 'assigned' ? guess.players : [];
    const existing = current.find(entry => playerKey(entry.player) === name);
    if (change === null) {
      if (!existing || guess?.status !== 'assigned') return previous;
      guesses[role] = remove(guess);
    } else {
      if (change.confidence !== undefined && !existing) return previous;
      const trait = traitNames.includes(role);
      if (!trait) {
        for (const [other, assigned] of Object.entries(guesses)) {
          if (other !== role && !traitNames.includes(other) && assigned?.status === 'assigned' &&
            assigned.players.some(entry => playerKey(entry.player) === name)) guesses[other] = remove(assigned);
        }
      }
      const assignment = { player, confidence: change.confidence ?? existing?.confidence ?? defaultConfidence };
      const players = trait ? [assignment] : existing
        ? current.map(entry => entry === existing ? assignment : entry)
        : [...current, assignment];
      guesses[role] = { status: 'assigned', players };
    }
    return { ...previous, guesses };
  });

  const setNote = (name: string, text: string) => update(previous => {
    const entry = noteKey(name);
    const notes = { ...previous.notes };
    if (text) notes[entry] = text;
    else delete notes[entry];
    return { ...previous, notes };
  });

  const saveDraft: PlayerEntries['saveDraft'] = (id, title, text) => update(previous => {
    const rest = previous.drafts.filter(entry => entry.id !== id);
    return { ...previous, drafts: text ? [...rest, { id, title, text }] : rest };
  });
  const remember: PlayerEntries['remember'] = useCallback((entries, discardDrafts = []) => update(previous => {
    const seen = new Set(previous.sent.map(entry => entry.id));
    const newEntries = entries.filter(entry => !seen.has(entry.id));
    if (!newEntries.length && !discardDrafts.length) return previous;
    return { ...previous, sent: [...previous.sent, ...newEntries],
      drafts: previous.drafts.filter(entry => !discardDrafts.includes(entry.id)) };
  }), [update]);

  return { ...data, ready: !!key, changePresence, changeAssignment, setHideExcluded: (hideExcluded: boolean) => update(previous => ({ ...previous, hideExcluded })),
    noteFor: (name: string) => data.notes[noteKey(name)] ?? '', setNote, savedOnDevice: unavailable.current !== key,
    draftFor: (id: string) => data.drafts.find(entry => entry.id === id)?.text ?? '', saveDraft, remember };
}
