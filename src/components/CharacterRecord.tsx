import { FunctionComponent, ReactElement, useId } from 'react';
import { Character } from '../entities/characters';

interface Props {
  character: Character;
  update: (character: Character) => void;
  traits?: string[];
  onPlayerFocusChange?: (focused: boolean) => void;
  killOnly?: boolean;
  killDisabled?: boolean;
  note?: string;
}

export const CharacterRecord: FunctionComponent<Props> = ({ character, update, traits, onPlayerFocusChange, killOnly, killDisabled, note }): ReactElement => {
  const roleId = useId();
  return (
    <div className={killOnly ? 'outcome-row' : 'character-row'} data-alignment={character.type} data-killed={character.killed}>
      {!killOnly && <span className="draw-number">{character.randomNumber}</span>}
      <div id={roleId} className="character-name">{character.role}</div>
      {killOnly ? <div className="outcome-player">{character.player}</div> : (
        <div className="character-player">
          <input aria-label={`${character.role} player`} placeholder="Unassigned" value={character.player ?? ''}
            onFocus={() => onPlayerFocusChange?.(true)} onBlur={() => onPlayerFocusChange?.(false)} onChange={(e) => {
            const updated = character.copy();
            updated.player = e.target.value;
            updated.sharedWithVillainIfUnused = false;
            update(updated);
          }} />
          {!!traits?.length && <span className="row-traits">Traits · {traits.join(', ')}</span>}
        </div>
      )}
      <label className="record-check">
        <input type="checkbox" checked={character.killed} disabled={killDisabled} aria-describedby={roleId} onChange={() => {
          const updated = character.copy();
          updated.killed = !updated.killed;
          update(updated);
        }} />
        <span>Killed</span>
      </label>
      {!killOnly && <label className="record-check">
        <input type="checkbox" checked={character.finalVoteUsed} disabled={!character.killed} aria-describedby={roleId} onChange={() => {
          const updated = character.copy();
          updated.finalVoteUsed = !updated.finalVoteUsed;
          update(updated);
        }} />
        <span>Final Vote</span>
      </label>}
      {!killOnly && <label className="record-check">
        <input type="checkbox" checked={character.sharedWithVillainIfUnused} disabled={!!(character.player || character.isEvil)} aria-describedby={roleId} onChange={() => {
          const updated = character.copy();
          updated.sharedWithVillainIfUnused = !updated.sharedWithVillainIfUnused;
          update(updated);
        }} />
        <span>Share Unused</span>
      </label>}
      {note && <div className={`outcome-note${killDisabled ? ' is-protected' : ''}`}>{note}</div>}
    </div>
  );
};
