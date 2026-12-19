import { FormEvent, useState } from 'react';
import { ChoiceReply, Credentials, roomRequest } from './api';
import { bedmakerResultText, PromptProgress, PromptStep, ResultDraft } from './delivery';

interface Props {
  steps: PromptStep[];
  progress: PromptProgress;
  current?: PromptStep;
  next?: PromptStep;
  waitingFor?: string;
  settled: boolean;
  manualReply: boolean;
  onToggleReply: () => void;
  onSend: () => void;
  onSkip: (step: PromptStep) => void;
  auth: Credentials;
  results: { reply: ChoiceReply; draft?: ResultDraft }[];
}

function ResultEditor({ auth, reply, draft }: { auth: Credentials; reply: ChoiceReply; draft?: ResultDraft }) {
  const [edit, setEdit] = useState<string>();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string>();
  const [error, setError] = useState('');
  const bedmaker = reply.role === 'Bedmaker';
  const value = edit ?? (bedmaker ? draft?.count?.toString() : draft?.text) ?? '';
  const delivered = reply.result ?? sent;
  const label = `Result for ${reply.name}`;
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim() || sending || delivered) return;
    const message = bedmaker ? bedmakerResultText(Number(value)) : value.trim();
    setSending(true);
    setError('');
    try {
      await roomRequest(`/${auth.id}/result`, auth.token, { id: reply.id, turn: reply.turn, message });
      setSent(message);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send the result.');
    } finally {
      setSending(false);
    }
  };
  return <form className="prompt-result" aria-label={label} onSubmit={send}>
    <div><h3>{label}</h3><p>{reply.role}</p></div>
    {delivered ? <p role="status">Sent to {reply.name}. {delivered}</p> : <>
      {bedmaker ? <label>Number of players who used their ability<select value={value} onChange={event => setEdit(event.target.value)} disabled={sending}>
        <option value="">Choose a number</option><option value="0">0</option><option value="1">1</option><option value="2">2</option>
      </select></label> : <label>Result to send<textarea value={value} onChange={event => setEdit(event.target.value)} rows={2} maxLength={3000} disabled={sending} /></label>}
      {error && <p className="room-error" role="alert">{error}</p>}
      <button className="button button-accent" disabled={!value.trim() || sending}>{sending ? 'Sending…' : 'Send result'}</button>
    </>}
  </form>;
}

export function PromptQueue({ steps, progress, current, next, waitingFor, settled, manualReply, onToggleReply, onSend, onSkip, auth, results }: Props) {
  const blocked = current?.needsReply && current.blocked ? current : !waitingFor && next?.blocked ? next : undefined;
  const pendingResult = results.find(({ reply }) => !reply.result);
  const status = progress.legacy ? 'This phase was already sent. The next phase will use the prompt order.'
    : waitingFor || (blocked ? blocked.blocked : next ? `Next: ${next.player} · ${next.role}`
      : pendingResult ? `Send the result to ${pendingResult.reply.name}.` : 'All available prompts are complete. Review any pending rulings before finishing the phase.');
  return <section className="panel prompt-queue" aria-labelledby="prompt-queue-title">
    <div className="panel-heading">
      <div><h2 id="prompt-queue-title">Prompt order</h2><p role="status">{status}</p></div>
      {!progress.legacy && <div className="queue-actions">
        {current?.needsReply && !blocked && <button type="button" className="button" onClick={onToggleReply}>{manualReply ? 'Use phone reply' : 'Record reply here'}</button>}
        {blocked && <button type="button" className="button" disabled={!settled} onClick={() => onSkip(blocked)}>Skip blocked prompt</button>}
        {next && <button type="button" className="button button-accent" disabled={!!waitingFor || !!blocked || !settled} onClick={onSend}>Send next prompt</button>}
      </div>}
    </div>
    {!!results.length && <div className="prompt-results">
      {results.map(({ reply, draft }) => <ResultEditor key={reply.id} auth={auth} reply={reply} draft={draft} />)}
    </div>}
    {!progress.legacy && !!steps.length && <details className="queue-order">
      <summary>View prompt order</summary>
      <ol>{steps.map(step => <li key={step.id}>
        <span>{step.player} · {step.role}</span>
        <span>{progress.skipped.includes(step.id) ? 'Skipped' : progress.current === step.id && waitingFor ? 'Waiting'
          : progress.sent.includes(step.id) ? 'Sent' : 'Queued'}</span>
      </li>)}</ol>
    </details>}
  </section>;
}
