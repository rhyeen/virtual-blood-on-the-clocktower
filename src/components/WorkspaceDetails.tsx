import { Character, characterGroups, Trait } from '../entities/characters';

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

export function PlayerReference({ players, traits }: { players: Character[]; traits: Trait[] }) {
  return (
    <section className="panel reference-panel" aria-labelledby="reference-title">
      <div className="panel-heading"><div><h2 id="reference-title">Player reference</h2><p>Roles, traits, and life status at a glance.</p></div></div>
      {players.length ? <ul className="reference-list">
        {players.map((character, index) => {
          const assignedTraits = traits.filter(trait => trait.player === character.player);
          return (
            <li key={index} data-alignment={character.type}>
              <div>
                <strong>{character.player}</strong>
                <span className="reference-role"><span className="alignment-dot" aria-hidden="true" />{character.role}</span>
                {!!assignedTraits.length && <span className="row-traits">Traits · {assignedTraits.map(trait => trait.role).join(', ')}</span>}
              </div>
              <div className="reference-status">
                <span className="life-state" data-dead={character.killed}>{character.killed ? 'Dead' : 'Alive'}</span>
                {character.killed && <span>{character.finalVoteUsed ? 'Final vote used' : 'Final vote available'}</span>}
              </div>
            </li>
          );
        })}
      </ul> : <p className="empty-state">Assign characters on Players to see the reference here.</p>}
    </section>
  );
}
