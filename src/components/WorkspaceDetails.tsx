import { Character, characterGroups, Trait } from '../entities/characters';
import { Seat } from '../rooms/api';
import { playerNameKey } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

export function RoleBalance({ players }: { players: Character[] }) {
  return (
    <section className="panel reference-panel" aria-labelledby="balance-title">
      <div className="panel-heading"><div><h2 id="balance-title">Role balance</h2><p>Assigned characters by type.</p></div></div>
      <dl className="balance-list">
        {characterGroups.map(({ type, label }) => (
          <div key={type} data-alignment={type}>
            <dt><span className="alignment-dot" aria-hidden="true" />{label}</dt>
            <dd>{players.filter(player => player.type === type).length}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function PlayerReference({ players, traits, seats }: { players: Character[]; traits: Trait[]; seats?: Seat[] }) {
  const roster = new Map<string, { name: string; character?: Character }>();
  for (const character of players) {
    if (character.player) roster.set(playerNameKey(character.player), { name: character.player.trim(), character });
  }
  for (const seat of seats ?? []) {
    const key = playerNameKey(seat.name);
    if (seat.approved && !roster.has(key)) roster.set(key, { name: seat.name });
  }
  return (
    <section className="panel reference-panel" aria-labelledby="reference-title">
      <div className="panel-heading"><div><h2 id="reference-title">Town roster</h2><p>Select a player to read their role and traits.</p></div></div>
      {roster.size ? <ul className="reference-list">
        {Array.from(roster, ([key, { name, character }]) => {
          const assignedTraits = traits.filter(trait => trait.player && playerNameKey(trait.player) === key).map(trait => trait.role);
          return (
            <li key={key} data-alignment={character?.type}>
              <div>
                <RosterDetailsButton role={character?.role ?? ''} player={name} traits={assignedTraits} className="character-name" />
                <span className="reference-role"><span className="alignment-dot" aria-hidden="true" />{character?.role ?? 'Unassigned'}</span>
                {!!assignedTraits.length && <span className="row-traits">Traits · {assignedTraits.join(', ')}</span>}
              </div>
              <div className="reference-status">
                <span className="life-state" data-dead={character?.killed}>{character?.killed ? 'Dead' : 'Alive'}</span>
                {character?.killed && <span>{character.finalVoteUsed ? 'Final vote used' : 'Final vote available'}</span>}
              </div>
            </li>
          );
        })}
      </ul> : <p className="empty-state">Assign characters on Players to see the reference here.</p>}
    </section>
  );
}
