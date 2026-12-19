import type { Character } from '../entities/characters';

export type PlayerState = { id: string; name: string; dead: boolean; publicDead: boolean; finalVoteUsed: boolean; assignmentVersion: number };

export const nameKey = (name: string) => name.trim().toLowerCase();

export function newPlayer(name: string, id = `player-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`): PlayerState {
  return { id, name: name.trim(), dead: false, publicDead: false, finalVoteUsed: false, assignmentVersion: 0 };
}

export function legacyPlayers(characters: Character[]): PlayerState[] {
  return characters.flatMap(character => {
    const name = character.player?.trim();
    return name ? [{ ...newPlayer(name, `legacy:${nameKey(name)}`), dead: character.killed, publicDead: character.killed,
      finalVoteUsed: character.finalVoteUsed }] : [];
  });
}
