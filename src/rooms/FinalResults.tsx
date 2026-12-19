import { useState } from 'react';
import { FinalResults } from './api';
import outcomes from './outcomes.json';
import { playerKey } from './deductions';
import { PlayerDialog } from './PlayerDialog';
import { RoleDetails, roleName } from './RoleReference';

export function FinalReveal({ results, self }: { results: FinalResults; self?: string }) {
  const outcome = outcomes[results.outcome];
  return <section className="panel final-reveal" aria-labelledby="final-reveal-heading">
    <div className="panel-heading"><div>
      <h2 id="final-reveal-heading">{outcome.announcement}</h2>
      {'reason' in outcome && <p>{outcome.reason}</p>}
    </div></div>
    <ul className="final-roster" aria-label="Revealed players">
      {results.players.map(player => <li key={player.id ?? player.name} data-alignment={player.type}>
        <h3>{player.name}{self && playerKey(player.name) === playerKey(self) ? ' (You)' : ''}</h3>
        <p className="final-role">{player.role ? roleName(player.role) : 'Unassigned'}
          {player.alignment && <span> · {player.alignment === 'good' ? 'Good' : 'Evil'}</span>}
        </p>
        {!!player.traits.length && <p className="final-traits">Traits · {player.traits.join(', ')}</p>}
        <p className="final-player-status">{player.killed ? 'Killed' : 'Alive'}{player.finalVoteUsed ? ' · Final vote used' : ''}</p>
        {(player.role || player.traits.length > 0) && <details>
          <summary>Character details</summary>
          {player.role && <RoleDetails role={player.role} alignment={player.alignment} />}
          {player.traits.map(trait => <div key={trait}><h4>{trait}</h4><RoleDetails role={trait} /></div>)}
        </details>}
      </li>)}
    </ul>
    {!results.players.length && <p className="empty-state">There were no players in this game.</p>}
  </section>;
}

export function PlayerFinalResults({ results, name }: { results: FinalResults; name: string }) {
  const [showResults, setShowResults] = useState(false);
  const outcome = outcomes[results.outcome];
  return showResults ? <FinalReveal results={results} self={name} /> : <PlayerDialog title={outcome.announcement}>
    {'reason' in outcome && <p>{outcome.reason}</p>}
    <div className="dialog-actions"><button className="button button-accent" type="button" onClick={() => setShowResults(true)}>View results</button></div>
  </PlayerDialog>;
}
