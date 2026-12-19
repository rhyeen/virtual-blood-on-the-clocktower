import { Fragment, FunctionComponent, ReactElement, useId } from 'react';
import { Character } from '../entities/characters';
import { Seat } from '../rooms/api';
import { roleDescription } from '../rooms/reference';
import { PlayerAssignment } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

interface Props {
  character: Character;
  update: (character: Character) => void;
  traits?: string[];
  seats?: Seat[];
  assignedNames?: ReadonlySet<string>;
  onPlayerFocusChange?: (focused: boolean) => void;
  showShareUnused?: boolean;
  killOnly?: boolean;
  killDisabled?: boolean;
  note?: string;
}

export const CharacterRecord: FunctionComponent<Props> = ({ character, update, traits, seats, assignedNames, onPlayerFocusChange, showShareUnused = true, killOnly, killDisabled, note }): ReactElement => {
  const roleId = useId();
  return (
    <div className={killOnly ? 'outcome-row' : 'character-row'} data-alignment={character.type} data-killed={character.killed}>
      {!killOnly && <span className="draw-number">{character.randomNumber}</span>}
      {killOnly ? <div id={roleId} className="character-name" title={roleDescription(character.role)}>{character.role}</div>
        : <RosterDetailsButton id={roleId} role={character.role} className="character-name" />}
      {killOnly ? <div className="outcome-player">{character.player}</div> : (
        <div className="character-player">
          <PlayerAssignment label={`${character.role} player`} name={character.player} seats={seats} assignedNames={assignedNames}
            onFocusChange={onPlayerFocusChange} onChange={name => {
            const updated = character.copy();
            updated.player = name;
            updated.sharedWithVillainIfUnused = false;
            update(updated);
          }} />
          {!!traits?.length && <div className="row-traits">Traits · {traits.map((trait, index) => <Fragment key={trait}>
            {index > 0 && ', '}<RosterDetailsButton role={trait} />
          </Fragment>)}</div>}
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
      {!killOnly && showShareUnused && <label className="record-check">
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
