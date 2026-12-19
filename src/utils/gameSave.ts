import { Character, CharacterType, Trait } from '../entities/characters';
import type { PromptProgress } from '../rooms/delivery';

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
type GameSave = Record<typeof singleChoices[number], Player> &
  Record<typeof pairedChoices[number], [Player, Player]> & {
    characters: Character[];
    traits: Trait[];
    assassinUsed: boolean;
    heroUsed: boolean;
    luckyUsedBy: string[];
    promptProgress?: PromptProgress;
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

function readPromptProgress(value: unknown): PromptProgress | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || typeof value.turn !== 'number' || !Number.isSafeInteger(value.turn) || value.turn < 0 ||
    !stringList(value.sent) || !stringList(value.skipped) ||
    (value.current !== undefined && typeof value.current !== 'string') ||
    (value.deadAtStart !== undefined && !stringList(value.deadAtStart))) {
    throw new Error('The prompt queue in this save is invalid.');
  }
  return { turn: value.turn, sent: value.sent, skipped: value.skipped, current: value.current,
    deadAtStart: value.deadAtStart, legacy: readFlag(value.legacy) };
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
  const lucky = traits.find(trait => trait.role === 'Lucky');
  if (lucky) lucky.includeInGame = true;
  else {
    const enabled = new Trait('Lucky', true);
    enabled.randomNumber = 1 + Math.max(0, ...[...characters, ...traits].map(entry => entry.randomNumber));
    traits.push(enabled);
  }
  const luckyUsedBy = data.luckyUsedBy ?? [];
  if (!stringList(luckyUsedBy)) throw new Error('The Lucky trait history in this save is invalid.');
  const choices = {} as Pick<GameSave, typeof singleChoices[number] | typeof pairedChoices[number]>;
  for (const key of singleChoices) choices[key] = readPlayer(data[key]);
  for (const key of pairedChoices) {
    const pair = data[key];
    if (pair !== undefined && (!Array.isArray(pair) || pair.length !== 2)) {
      throw new Error('A paired player choice in this save is invalid.');
    }
    choices[key] = [readPlayer(pair?.[0]), readPlayer(pair?.[1])];
  }
  return {
    ...choices, characters, traits,
    assassinUsed: readFlag(data.assassinUsed), heroUsed: readFlag(data.heroUsed),
    luckyUsedBy,
    promptProgress: readPromptProgress(data.promptProgress),
  };
}
