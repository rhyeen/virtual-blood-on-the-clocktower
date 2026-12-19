import { Character, CharacterType, Trait } from '../entities/characters';
import type { PromptAttempt, PromptProgress } from '../rooms/delivery';
import { legacyPlayers, nameKey, PlayerState } from '../engine/players';
import { DayState, emptyDay } from '../engine/day';
import type { GamePhase } from '../rooms/api';

export const localGameKey = 'clocktower:offline-game';

const characterTypes: readonly CharacterType[] = ['townsfolk', 'minion', 'villain', 'outsiderGood', 'outsiderEvil'];
const singleChoices = [
  'investigatorChoice', 'grandParentChoice', 'fortuneTellerRegisterChoice', 'executedToday',
  'drunkFromBardChoice', 'poisonerChoice', 'spyChoice', 'heroChoice', 'clericChoice',
  'madMagicianChoice', 'grimReaperChoice', 'vampireSpawnChoice', 'vampireChoice', 'assassinChoice', 'ravenkeeperChoice',
] as const;
const pairedChoices = [
  'gossipmongerChoices', 'medicineDoctorChoices', 'townguardChoices', 'bardChoices',
  'fortuneTellerChoices', 'bedmakerChoices',
] as const;

type Player = string | undefined;
export type RoleHandoff = { turn: number; player: string; role: string; previousPlayer: string; villain?: string };
export type NightConfirmation = { id: string; previousDead: boolean; previousPublicDead: boolean; dead: boolean; publicDead: boolean };
type GameSave = Record<typeof singleChoices[number], Player> &
  Record<typeof pairedChoices[number], [Player, Player]> & {
    characters: Character[];
    traits: Trait[];
    playerStates: PlayerState[];
    assassinUsed: boolean;
    ignoreHeroAbility: boolean;
    allowReaperAfterDayDeath: boolean;
    luckyUsedBy: string[];
    grimSurvivedBy: string[];
    mastermindDay: boolean;
    winner?: 'good' | 'evil';
    offlineDeadAtStart?: string[];
    dayStartedWithDeaths?: string[];
    roleHandoff?: RoleHandoff;
    promptProgress?: PromptProgress;
    nightConfirmations: NightConfirmation[];
    day: DayState;
    localPhase?: GamePhase;
  };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPlayer(value: unknown): Player {
  if (value == null) return undefined;
  if (typeof value !== 'string') throw new Error('A player name in this save is invalid.');
  return value;
}

function readFlag(value: unknown, fallback = false): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error('A game status in this save is invalid.');
  return value;
}

const stringList = (list: unknown): list is string[] => Array.isArray(list) && list.every(item => typeof item === 'string');

function readDay(value: unknown): DayState {
  if (!isRecord(value) || !Array.isArray(value.accusations)) return emptyDay;
  const accusations: DayState['accusations'] = [];
  for (const entry of value.accusations) {
    if (isRecord(entry) && typeof entry.accuserId === 'string' && typeof entry.accusedId === 'string' &&
      typeof entry.accuser === 'string' && typeof entry.accused === 'string' && !accusations.some(row => row.accuserId === entry.accuserId)) {
      accusations.push({ accuserId: entry.accuserId, accuser: entry.accuser, accusedId: entry.accusedId, accused: entry.accused, voted: entry.voted === true || undefined });
    }
  }
  const execution = value.executed;
  const reason = isRecord(execution) ? execution.gameOverReason : undefined;
  const gameOverReason = reason === 'saint' || reason === 'villain' || reason === 'mastermind' ? reason : undefined;
  const executed: DayState['executed'] = isRecord(execution) && typeof execution.id === 'string' && typeof execution.name === 'string'
    ? { id: execution.id, name: execution.name, role: typeof execution.role === 'string' ? execution.role : undefined, gameOverReason } : undefined;
  const mark = value.vampireMark;
  const vampireMark = isRecord(mark) && typeof mark.vampireId === 'string' && typeof mark.targetId === 'string' &&
    typeof mark.assignmentVersion === 'number' && Number.isSafeInteger(mark.assignmentVersion) && mark.assignmentVersion >= 0
    ? { vampireId: mark.vampireId, targetId: mark.targetId, assignmentVersion: mark.assignmentVersion } : undefined;
  const conversion = value.vampireConversion;
  const vampireConversion = isRecord(conversion) && typeof conversion.vampireId === 'string' && typeof conversion.targetId === 'string' &&
    typeof conversion.previousRole === 'string'
    ? { vampireId: conversion.vampireId, targetId: conversion.targetId, previousRole: conversion.previousRole } : undefined;
  return { accusations, executed, execution: typeof value.execution === 'string' ? value.execution : undefined,
    poisoned: typeof value.poisoned === 'string' ? value.poisoned : undefined, vampireMark, vampireConversion, closed: value.closed === true || undefined,
    activeVote: !value.closed ? accusations.find(entry => entry.voted && entry.accuserId === value.activeVote)?.accuserId : undefined };
}

function readLocalPhase(value: unknown): GamePhase | undefined {
  if (!isRecord(value) || typeof value.turn !== 'number' || !Number.isSafeInteger(value.turn) || value.turn < 0) return undefined;
  const { phase, turn } = value;
  if (phase === 'lobby' || phase === 'opening' || phase === 'day' || phase === 'night') return { phase, turn };
}

function readPromptProgress(value: unknown): PromptProgress | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || typeof value.turn !== 'number' || !Number.isSafeInteger(value.turn) || value.turn < 0 ||
    !stringList(value.sent) || !stringList(value.skipped) ||
    (value.current !== undefined && typeof value.current !== 'string') ||
    (value.deadAtStart !== undefined && !stringList(value.deadAtStart))) {
    throw new Error('The prompt queue in this save is invalid.');
  }
  const bluffs = value.sentBluffs;
  const sentBluffs = isRecord(bluffs) && typeof bluffs.stepId === 'string' && stringList(bluffs.roles)
    ? { stepId: bluffs.stepId, roles: bluffs.roles } : undefined;
  const attempts: Record<string, PromptAttempt> = {};
  if (isRecord(value.attempts)) for (const [id, attempt] of Object.entries(value.attempts)) {
    if (!isRecord(attempt) || typeof attempt.version !== 'number' || !Number.isSafeInteger(attempt.version) || attempt.version < 1 || !Array.isArray(attempt.messages)) continue;
    const messages = attempt.messages.flatMap(message => isRecord(message) && typeof message.name === 'string' && typeof message.text === 'string'
      ? [{ name: message.name, text: message.text }] : []);
    attempts[id] = { version: attempt.version, messages, manual: attempt.manual === true, choice: attempt.choice === true,
      actions: stringList(attempt.actions) ? attempt.actions : undefined, reset: attempt.reset === true };
  }
  const done = isRecord(value.done) ? Object.fromEntries(Object.entries(value.done).flatMap(([id, flag]) => typeof flag === 'boolean' ? [[id, flag]] : [])) : undefined;
  return { turn: value.turn, sent: value.sent, skipped: value.skipped, current: value.current,
    deadAtStart: value.deadAtStart, legacy: readFlag(value.legacy), sentBluffs, attempts, done };
}

function readRow(value: unknown) {
  if (!isRecord(value) || typeof value.role !== 'string' || !value.role.trim()) {
    throw new Error('A character or trait in this save is invalid.');
  }
  if (value.randomNumber !== undefined && !Number.isInteger(value.randomNumber)) {
    throw new Error('A draw number in this save is invalid.');
  }
  return {
    role: value.role,
    includeInGame: readFlag(value.includeInGame, true),
    randomNumber: value.randomNumber ?? -1,
    player: readPlayer(value.player),
  };
}

export function parseGameSave(text: string): GameSave {
  if (!text.trim()) throw new Error('Paste a saved game before loading.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This text is incomplete or invalid JSON.');
  }
  if (!isRecord(data) || !Array.isArray(data.characters) || !Array.isArray(data.traits)) {
    throw new Error('This save needs both a character list and a trait list.');
  }

  const characters = data.characters.map((value: unknown) => {
    if (!isRecord(value) || !characterTypes.includes(value.type as CharacterType)) {
      throw new Error('A character in this save has an invalid alignment.');
    }
    if (value.stance !== undefined && value.stance !== 'good' && value.stance !== 'evil') {
      throw new Error('A character in this save has an invalid stance.');
    }
    return Character.build({
      ...readRow(value), type: value.type, stance: value.stance,
      killed: readFlag(value.killed), finalVoteUsed: readFlag(value.finalVoteUsed),
      sharedWithVillainIfUnused: readFlag(value.sharedWithVillainIfUnused),
    });
  });
  const traits = data.traits.map((value: unknown) => Trait.build(readRow(value)));
  const updatedRoles = [new Character('Vampire', true, 'villain'), new Character('Vampire Spawn', true, 'minion')];
  for (const role of updatedRoles) {
    const existing = characters.filter(character => character.role === role.role);
    if (existing.length) existing.forEach(character => { character.includeInGame = true; });
    else {
      role.randomNumber = 1 + Math.max(0, ...[...characters, ...traits].map(entry => entry.randomNumber));
      characters.push(role);
    }
  }
  const playerStates: PlayerState[] = data.playerStates === undefined ? legacyPlayers(characters) : [];
  if (data.playerStates !== undefined) {
    if (!Array.isArray(data.playerStates)) throw new Error('The player records in this save are invalid.');
    for (const player of data.playerStates) {
      if (!isRecord(player) || typeof player.id !== 'string' || !player.id || typeof player.name !== 'string' || !player.name.trim()) {
        throw new Error('A player record in this save is invalid.');
      }
      const name = player.name.trim();
      if (playerStates.some(entry => entry.id === player.id || nameKey(entry.name) === nameKey(name))) {
        throw new Error('A player record in this save is duplicated.');
      }
      const dead = readFlag(player.dead);
      const version = player.assignmentVersion ?? 0;
      if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) throw new Error('A role assignment version is invalid.');
      playerStates.push({ id: player.id, name, dead, publicDead: readFlag(player.publicDead, dead), finalVoteUsed: readFlag(player.finalVoteUsed), assignmentVersion: version });
    }
  }
  const lucky = traits.find(trait => trait.role === 'Lucky');
  if (lucky) lucky.includeInGame = true;
  else {
    const enabled = new Trait('Lucky', true);
    enabled.randomNumber = 1 + Math.max(0, ...[...characters, ...traits].map(entry => entry.randomNumber));
    traits.push(enabled);
  }
  const luckyUsedBy = data.luckyUsedBy ?? [];
  const grimSurvivedBy = data.grimSurvivedBy ?? [];
  if (!stringList(luckyUsedBy) || !stringList(grimSurvivedBy)) throw new Error('The night history in this save is invalid.');
  const offlineDeadAtStart = data.offlineDeadAtStart;
  if (offlineDeadAtStart !== undefined && !stringList(offlineDeadAtStart)) throw new Error('The start of the night in this save is invalid.');
  const dayStartedWithDeaths = data.dayStartedWithDeaths;
  if (dayStartedWithDeaths !== undefined && !stringList(dayStartedWithDeaths)) throw new Error('The start of the day in this save is invalid.');
  let roleHandoff: RoleHandoff | undefined;
  const transfer = data.roleHandoff;
  if (isRecord(transfer) && typeof transfer.turn === 'number' && Number.isSafeInteger(transfer.turn) && transfer.turn >= 0 &&
    typeof transfer.player === 'string' && typeof transfer.role === 'string' && typeof transfer.previousPlayer === 'string') {
    roleHandoff = { turn: transfer.turn, player: transfer.player, role: transfer.role,
      previousPlayer: transfer.previousPlayer, villain: readPlayer(transfer.villain) };
  }
  const choices = {} as Pick<GameSave, typeof singleChoices[number] | typeof pairedChoices[number]>;
  for (const key of singleChoices) choices[key] = readPlayer(data[key]);
  for (const key of pairedChoices) {
    const pair = data[key];
    if (pair !== undefined && (!Array.isArray(pair) || pair.length !== 2)) {
      throw new Error('A paired player choice in this save is invalid.');
    }
    choices[key] = [readPlayer(pair?.[0]), readPlayer(pair?.[1])];
  }
  const nightConfirmations: NightConfirmation[] = Array.isArray(data.nightConfirmations) ? data.nightConfirmations.flatMap(row =>
    isRecord(row) && typeof row.id === 'string' && typeof row.previousDead === 'boolean' && typeof row.previousPublicDead === 'boolean' &&
    typeof row.dead === 'boolean' && typeof row.publicDead === 'boolean' ? [{ id: row.id,
      previousDead: row.previousDead, previousPublicDead: row.previousPublicDead, dead: row.dead, publicDead: row.publicDead }] : []) : [];
  return {
    ...choices, characters, traits, playerStates,
    assassinUsed: readFlag(data.assassinUsed),
    ignoreHeroAbility: readFlag(data.ignoreHeroAbility),
    allowReaperAfterDayDeath: readFlag(data.allowReaperAfterDayDeath),
    luckyUsedBy, grimSurvivedBy, mastermindDay: readFlag(data.mastermindDay), offlineDeadAtStart, dayStartedWithDeaths, roleHandoff,
    winner: data.winner === 'good' || data.winner === 'evil' ? data.winner : undefined,
    promptProgress: readPromptProgress(data.promptProgress), nightConfirmations,
    day: readDay(data.day), localPhase: readLocalPhase(data.localPhase),
  };
}
