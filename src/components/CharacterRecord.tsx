import { Fragment, FunctionComponent, ReactElement, useId } from 'react';
import { Character, Stance } from '../entities/characters';
import { Seat } from '../rooms/api';
import { roleDescription } from '../rooms/reference';
import { PlayerAssignment, playerNameKey } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

interface Props {
  character: Character;
  update: (character: Character) => void;
  traits?: string[];
  seats?: Seat[];
  assignedNames?: ReadonlySet<string>;
  onPlayerFocusChange?: (focused: boolean) => void;
  assignPlayer?: (name: string) => void;
  showShareUnused?: boolean;
  killOnly?: boolean;
  killDisabled?: boolean;
  voteEligible?: boolean;
  note?: string;
}

export function CharacterStance({ character, label, update }: { character: Character; label: string; update: (next: Character) => void }) {
  return <label className="character-stance"><span>Stance</span><select aria-label={label} value={character.stance ?? ''} onChange={event => {
    const updated = character.copy();
    updated.stance = event.target.value as Stance || undefined;
    update(updated);
  }}>
    <option value="">Role default ({character.defaultGood ? 'Good' : 'Evil'})</option>
    <option value="good">Good</option><option value="evil">Evil</option>
  </select></label>;
}

export function CharacterStatus({ character, update, describedBy, killOnly, killDisabled, voteEligible = character.killed }: {
  character: Character; update: (next: Character) => void; describedBy?: string; killOnly?: boolean; killDisabled?: boolean; voteEligible?: boolean;
}) {
  return <>
    <label className="record-check">
      <input type="checkbox" checked={character.killed} disabled={killDisabled} aria-describedby={describedBy} onChange={() => {
        const updated = character.copy();
        updated.killed = !updated.killed;
        update(updated);
      }} />
      <span>Killed</span>
    </label>
    {!killOnly && <label className="record-check">
      <input type="checkbox" checked={character.finalVoteUsed} disabled={!voteEligible} aria-describedby={describedBy} onChange={() => {
        const updated = character.copy();
        updated.finalVoteUsed = !updated.finalVoteUsed;
        update(updated);
      }} />
      <span>Final Vote</span>
    </label>}
  </>;
}

export const CharacterRecord: FunctionComponent<Props> = ({ character, update, traits, seats, assignedNames, onPlayerFocusChange, assignPlayer, showShareUnused = true, killOnly, killDisabled, voteEligible, note }): ReactElement => {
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
            if (name && assignPlayer) {
              assignPlayer(name);
              return;
            }
            const samePlayer = !seats || playerNameKey(name) === playerNameKey(character.player ?? '');
            update(character.withAssignment(name, name && samePlayer ? character : undefined));
          }} />
          {character.player?.trim() && <CharacterStance character={character} label={`${character.role} stance`} update={update} />}
          {!!traits?.length && <div className="row-traits">Traits · {traits.map((trait, index) => <Fragment key={trait}>
            {index > 0 && ', '}<RosterDetailsButton role={trait} />
          </Fragment>)}</div>}
        </div>
      )}
      <CharacterStatus character={character} update={update} describedBy={roleId} killOnly={killOnly} killDisabled={killDisabled} voteEligible={voteEligible} />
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
