import { Character, characterGroups } from '../entities/characters';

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
