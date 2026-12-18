import { FunctionComponent } from 'react';
import { Trait } from '../entities/characters';

interface Props {
  trait: Trait;
  update: (trait: Trait) => void;
}

export const TraitRecord: FunctionComponent<Props> = ({ trait, update }) => (
  <div className="trait-row">
    <span className="draw-number">{trait.randomNumber}</span>
    <div className="character-name">{trait.role}</div>
    <input aria-label={`${trait.role} trait player`} placeholder="Unassigned" value={trait.player ?? ''} onChange={(e) => {
      const updated = trait.copy();
      updated.player = e.target.value;
      update(updated);
    }} />
  </div>
);
