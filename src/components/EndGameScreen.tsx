import { FormEvent, ReactNode, useState } from 'react';
import { Character, Trait } from '../entities/characters';
import { Credentials, FinalResults, Outcome, roomRequest } from '../rooms/api';
import { FinalReveal } from '../rooms/FinalResults';
import { NewGameDialog } from '../rooms/GmControls';
import outcomes from '../rooms/outcomes.json';
import { PlayerDialog } from '../rooms/PlayerDialog';

type Props = {
  review: ReactNode;
  characters: Character[];
  traits: Trait[];
  auth?: Credentials;
  gameNumber: number;
  gameMasterName?: string;
  revision?: number;
  settled: boolean;
  suggestedWinner?: 'good' | 'evil';
  results?: FinalResults;
  publish: (results: FinalResults) => void;
  startHandoff?: (id: string) => void;
};

export function EndGameScreen({ review, characters, traits, auth, gameNumber, gameMasterName, revision, settled,
  suggestedWinner, results, publish, startHandoff }: Props) {
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [pending, setPending] = useState<'confirm' | 'reset' | 'new'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const available = (Object.keys(outcomes) as Outcome[]).filter(key => {
    const item = outcomes[key];
    return (!('role' in item) || characters.some(character => character.role === item.role && character.player)) &&
      (!('trait' in item) || traits.some(trait => trait.role === item.trait && trait.player));
  });
  const ready = !!(auth && settled && revision !== undefined && outcome && available.includes(outcome));
  const close = () => { setPending(undefined); setError(''); };
  const send = async () => {
    if (!ready || !auth || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await roomRequest<FinalResults>(`/${auth.id}/finish`, auth.token, { outcome, revision, gameNumber });
      close();
      publish(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to send the final results.');
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    if (!auth || busy) return;
    setBusy(true);
    setError('');
    try {
      await roomRequest(`/${auth.id}/reset`, auth.token, { gameNumber });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to reset this game.');
      setBusy(false);
    }
  };
  const confirm = (event: FormEvent) => {
    event.preventDefault();
    if (ready) setPending('confirm');
  };

  return <div className="end-game-layout">
    {results ? <>
      <FinalReveal results={results} />
      <section className="panel" aria-labelledby="next-game-title">
        <div className="panel-heading"><div><h2 id="next-game-title">Start another game</h2><p>Keep this room or invite players to a new one.</p></div></div>
        <div className="end-game-buttons">
          <button className="button" type="button" onClick={() => setPending('reset')}>Reset this game</button>
          {startHandoff && <button className="button button-accent" type="button" onClick={() => setPending('new')}>Start a new game with a new link</button>}
        </div>
      </section>
    </> : <>
      <div className="workspace-grid end-game-review">{review}</div>
      <section className="panel" aria-labelledby="send-results-title">
        <div className="panel-heading"><div><h2 id="send-results-title">Final outcome</h2><p>Sending results ends play and reveals all roles and traits to approved players.</p></div></div>
        <form className="day-form" onSubmit={confirm}>
          <label>Game outcome<select value={outcome && available.includes(outcome) ? outcome : ''} onChange={event => setOutcome(event.target.value as Outcome | '')} required>
            <option value="">Choose an outcome</option>
            {available.map(key => <option key={key} value={key}>{outcomes[key].label}</option>)}
          </select></label>
          <button className="button button-accent" disabled={!ready}>Send results to all players</button>
        </form>
        {suggestedWinner && <p className="end-game-hint">Recorded ruling · {outcomes[suggestedWinner].label}</p>}
        {!auth && <p className="end-game-hint">Create an online game to send the results to players’ phones.</p>}
      </section>
    </>}
    {!results && pending === 'confirm' && <PlayerDialog title="Send final results?" close={busy ? undefined : close} closeLabel="Cancel">
      <p>All approved players will see the outcome and the full character reveal.</p>
      {error && <p className="room-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="button button-accent" type="button" disabled={!ready || busy}
        onClick={() => void send()}>{busy ? 'Sending…' : 'Send final results'}</button></div>
    </PlayerDialog>}
    {results && pending === 'reset' && <PlayerDialog title="Reset this game?" close={busy ? undefined : close} closeLabel="Cancel">
      <p>Keep this link, the player list, and phone approvals. Roles, traits, results, votes, messages, and player notes and guesses will be cleared for the new game.</p>
      {error && <p className="room-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="button button-danger" type="button" disabled={busy}
        onClick={() => void reset()}>{busy ? 'Resetting…' : 'Reset game'}</button></div>
    </PlayerDialog>}
    {results && pending === 'new' && startHandoff && <NewGameDialog gameMasterName={gameMasterName ?? 'Storyteller'}
      close={close} settled startHandoff={startHandoff} />}
  </div>;
}
