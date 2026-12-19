import { FormEvent, useState } from 'react';
import type { DayState } from '../engine/day';
import type { PlayerState } from '../engine/players';

interface Props {
  day: DayState;
  players: PlayerState[];
  active: boolean;
  finalDay: boolean;
  vampireInPlay: boolean;
  markedPlayer?: string;
  markedExecution: boolean;
  createsSpawn: boolean;
  onAccuse: (accuser: string, accused: string) => void;
  onRemoveAccusation: (accuser: string) => void;
  onVote: (accuser?: string) => void;
  onFinalVote: (id: string, used: boolean) => void;
  onExecution: (id?: string) => void;
}

export function DayScreen({ day, players, active, finalDay, vampireInPlay, markedPlayer, markedExecution, createsSpawn,
  onAccuse, onRemoveAccusation, onVote, onFinalVote, onExecution }: Props) {
  const [accuser, setAccuser] = useState('');
  const [accused, setAccused] = useState('');
  const living = players.filter(player => !player.publicDead);
  const eligible = living.filter(player => !day.accusations.some(entry => entry.accuserId === player.id));
  const eligibleAccuser = eligible.some(player => player.id === accuser) ? accuser : '';
  const eligibleAccused = players.some(player => player.id === accused) ? accused : '';
  const execution = living.find(player => player.id === day.execution);
  const vote = day.accusations.find(entry => entry.accuserId === day.activeVote);
  const finalVoters = players.filter(player => player.publicDead);
  const playerName = (id: string, recorded: string) => players.find(player => player.id === id)?.name ?? recorded;

  const recordAccusation = (event: FormEvent) => {
    event.preventDefault();
    if (!active || !eligibleAccuser || !eligibleAccused) return;
    onAccuse(eligibleAccuser, eligibleAccused);
    setAccuser('');
    setAccused('');
  };

  return <div className="day-layout">
    {finalDay && <p className="night-alert">The Mastermind has one final day. An execution gives Evil the win.</p>}
    <section className="panel" aria-labelledby="day-accusations">
      <div className="panel-heading"><div><h2 id="day-accusations">Accusations</h2><p>Each living player can accuse once per day.</p></div></div>
      {active && <form className="day-form" onSubmit={recordAccusation}>
        <label>Accuser<select value={eligibleAccuser} onChange={event => setAccuser(event.target.value)} required>
          <option value="">{eligible.length ? 'Choose a player' : 'No eligible accusers'}</option>
          {eligible.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select></label>
        <label>Accused<select value={eligibleAccused} onChange={event => setAccused(event.target.value)} required>
          <option value="">Choose a player</option>
          {players.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select></label>
        <button className="button button-accent" disabled={!eligibleAccuser || !eligibleAccused}>Record accusation</button>
      </form>}
      {day.accusations.length ? <ul className="day-list" aria-label="Recorded accusations">
        {day.accusations.map(entry => {
          const target = playerName(entry.accusedId, entry.accused);
          const author = playerName(entry.accuserId, entry.accuser);
          const voting = vote?.accuserId === entry.accuserId;
          return <li key={entry.accuserId}>
            <span><strong>{author}</strong> accused <strong>{target}</strong>{entry.voted && <small>{voting ? 'Vote underway' : 'Vote closed'}</small>}</span>
            {active && <div className="day-row-actions">
              {!entry.voted && <button type="button" className="button" aria-label={`Start vote on ${target} from ${author}’s accusation`}
                disabled={!!vote || !players.some(player => player.id === entry.accusedId)} onClick={() => onVote(entry.accuserId)}>Start vote</button>}
              {!entry.voted && <button type="button" className="button" aria-label={`Remove accusation by ${author}`}
                onClick={() => onRemoveAccusation(entry.accuserId)}>Remove</button>}
            </div>}
          </li>;
        })}
      </ul> : <p className="empty-state">No accusations recorded.</p>}
    </section>
    <section className="panel" aria-labelledby="day-votes">
      <div className="panel-heading"><div><h2 id="day-votes">Final votes</h2><p>Mark a dead player’s final vote when they use it.</p></div></div>
      {vote && <div className="day-vote-status">
        <p role="status">Voting on <strong>{playerName(vote.accusedId, vote.accused)}</strong></p>
        {active && <button type="button" className="button" onClick={() => onVote()}>Close vote</button>}
      </div>}
      {finalVoters.length ? <ul className="day-list" aria-label="Final vote status">
        {finalVoters.map(player => <li key={player.id}>
          <span><strong>{player.name}</strong><small>{player.finalVoteUsed ? 'Final vote used' : 'Final vote available'}</small></span>
          {active && <button type="button" className="button" aria-label={`${player.finalVoteUsed ? 'Undo final vote' : 'Use final vote'} for ${player.name}`}
            onClick={() => onFinalVote(player.id, !player.finalVoteUsed)}>{player.finalVoteUsed ? 'Undo' : 'Use final vote'}</button>}
        </li>)}
      </ul> : <p className="empty-state">No dead players have a final vote.</p>}
    </section>
    <section className="panel" aria-labelledby="day-execution">
      <div className="panel-heading"><div><h2 id="day-execution">Execution</h2>
        {active && <p>Finish the day to apply the execution.</p>}
      </div></div>
      {active ? <div className="day-form">
        <label>Player to execute<select value={execution?.id ?? ''} onChange={event => onExecution(event.target.value || undefined)}>
          <option value="">No execution</option>
          {living.map(player => <option key={player.id} value={player.id}>{player.name}</option>)}
        </select></label>
      </div> : day.executed?.gameOverReason === 'saint' ? <div className="execution-game-over" role="alert">
        <h3>Game over</h3>
        <p>{day.executed.name}, the Saint, was executed. The evil team wins.</p>
      </div> : <p className="empty-state">{day.executed ? `${day.executed.name} was executed.` : day.closed ? 'No execution.' : 'Execution is recorded during Day.'}</p>}
      {active && vampireInPlay && <div className="vampire-note" role="status">
        <strong>Vampire’s mark · Storyteller only</strong>
        <p>{markedPlayer ? markedExecution
          ? createsSpawn ? `Finishing Day will execute ${markedPlayer} and turn them into a Vampire Spawn as Night begins. They will remain dead.`
            : `This execution will not turn ${markedPlayer} into a Vampire Spawn.`
          : `The Vampire marked ${markedPlayer}. The mark expires when Day ends unless the town executes them.`
          : 'There is no active mark for this day.'}</p>
      </div>}
    </section>
  </div>;
}
