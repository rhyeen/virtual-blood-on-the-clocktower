import { FunctionComponent } from 'react';
import { Trait } from '../entities/characters';
import { Seat } from '../rooms/api';
import { roleDescription } from '../rooms/reference';
import { PlayerAssignment } from './PlayerAssignment';

interface Props {
  trait: Trait;
  seats?: Seat[];
  update: (trait: Trait) => void;
}

export const TraitRecord: FunctionComponent<Props> = ({ trait, seats, update }) => (
  <div className="trait-row">
    <span className="draw-number">{trait.randomNumber}</span>
    <div className="character-name" title={roleDescription(trait.role)}>{trait.role}</div>
    <PlayerAssignment label={`${trait.role} trait player`} name={trait.player} seats={seats} onChange={name => {
      const updated = trait.copy();
      updated.player = name;
      update(updated);
    }} />
  </div>
);
