import { FunctionComponent } from 'react';
import { Trait } from '../entities/characters';
import { Seat } from '../rooms/api';
import { PlayerAssignment } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

interface Props {
  trait: Trait;
  seats?: Seat[];
  playerRoles: ReadonlyMap<string, string>;
  update: (trait: Trait) => void;
}

export const TraitRecord: FunctionComponent<Props> = ({ trait, seats, playerRoles, update }) => (
  <div className="trait-row">
    <span className="draw-number">{trait.randomNumber}</span>
    <RosterDetailsButton role={trait.role} className="character-name" />
    <PlayerAssignment label={`${trait.role} trait player`} name={trait.player} seats={seats} playerRoles={playerRoles} onChange={name => {
      const updated = trait.copy();
      updated.player = name;
      update(updated);
    }} />
  </div>
);
