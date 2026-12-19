import { FormEvent, useState } from 'react';
import { ChoiceReply, Credentials, PromptReceipt, roomRequest } from './api';
import { bedmakerResultText, promptAnchor, PromptProgress, PromptStep, ResultDraft } from './delivery';

export type ResultTarget = ChoiceReply & { manualTargets?: string[]; waitingForPhone?: boolean };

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
  results: { reply: ResultTarget; draft?: ResultDraft }[];
  receipts: PromptReceipt[];
}

function ResultEditor({ auth, reply, draft, settled }: { auth: Credentials; reply: ResultTarget; draft?: ResultDraft; settled: boolean }) {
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
    if (!value.trim() || sending || delivered || !settled || reply.waitingForPhone) return;
    const message = bedmaker ? bedmakerResultText(Number(value)) : value.trim();
    setSending(true);
    setError('');
    try {
      await roomRequest(`/${auth.id}/result`, auth.token, { id: reply.id, turn: reply.turn, message,
        ...(reply.manualTargets && { manual: true, role: reply.role, targets: reply.manualTargets }) });
      setSent(message);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send the result.');
    } finally {
      setSending(false);
    }
  };
  return <form className="prompt-result" aria-label={label} onSubmit={send}>
    <div><h3>{label}</h3><p>{reply.role}</p></div>
    {delivered ? <p role="status">{reply.acknowledged ? `Acknowledged by ${reply.name}.` : `Sent to ${reply.name}.`} {delivered}</p> : <>
      {bedmaker ? <label>Number of players who used their ability<select value={value} onChange={event => setEdit(event.target.value)} disabled={sending}>
        <option value="">Choose a number</option><option value="0">0</option><option value="1">1</option><option value="2">2</option>
      </select></label> : <label>Result to send<textarea value={value} onChange={event => setEdit(event.target.value)} rows={2} maxLength={3000} disabled={sending} /></label>}
      {error && <p className="room-error" role="alert">{error}</p>}
      {reply.waitingForPhone && <p role="status">Approve {reply.name}’s phone to send this result.</p>}
      <button className="button button-accent" disabled={!value.trim() || sending || !settled || reply.waitingForPhone}>{sending ? 'Sending…' : 'Send result'}</button>
    </>}
  </form>;
}

export function PromptQueue({ steps, progress, current, next, waitingFor, settled, manualReply, onToggleReply, onSend, onSkip, auth, results, receipts }: Props) {
  const blocked = current?.needsReply && current.blocked ? current : !waitingFor && next?.blocked ? next : undefined;
  const pendingResult = results.find(({ reply }) => !reply.result);
  const action = waitingFor ? current : next ?? current;
  const status = progress.legacy ? 'This phase was already sent. The next phase will use the prompt order.'
    : waitingFor || (blocked ? blocked.blocked : next ? next.beforeSend || `Next: ${next.player} · ${next.role}`
      : pendingResult ? `Send the result to ${pendingResult.reply.name}.` : 'All available prompts are complete. Review any pending rulings before finishing the phase.');
  return <section className="panel prompt-queue" id="prompt-queue" aria-labelledby="prompt-queue-title">
    <div className="panel-heading">
      <div><h2 id="prompt-queue-title">Prompt order</h2><p role="status">{status}</p></div>
      {!progress.legacy && <div className="queue-actions">
        {action && <a className="button" href={`#${encodeURIComponent(promptAnchor(action.id))}`}>View action card</a>}
        {current?.needsReply && !blocked && <button type="button" className="button" onClick={onToggleReply}>{manualReply ? 'Use phone reply' : 'Record reply here'}</button>}
        {blocked && <button type="button" className="button" disabled={!settled} onClick={() => onSkip(blocked)}>Skip blocked prompt</button>}
        {next && <button type="button" className="button button-accent" disabled={!!waitingFor || !!blocked || !!next.beforeSend || !settled} onClick={onSend}>Send next prompt</button>}
      </div>}
    </div>
    {!!results.length && <div className="prompt-results">
      {results.map(({ reply, draft }) => <ResultEditor key={JSON.stringify([reply.id, reply.turn, reply.manualTargets])}
        auth={auth} reply={reply} draft={draft} settled={settled} />)}
    </div>}
    {!progress.legacy && !!steps.length && <details className="queue-order">
      <summary>View prompt order</summary>
      <ol>{steps.map(step => <li key={step.id}>
        <a href={`#${encodeURIComponent(promptAnchor(step.id))}`}>{step.player} · {step.role}</a>
        <span>{promptStatus(step, progress, receipts)}</span>
      </li>)}</ol>
    </details>}
  </section>;
}

function promptStatus(step: PromptStep, progress: PromptProgress, receipts: PromptReceipt[]) {
  if (progress.skipped.includes(step.id)) return 'Skipped';
  if (!progress.sent.includes(step.id)) return 'Queued';
  const choices = receipts.filter(receipt => receipt.role === step.role && receipt.name === step.player);
  if (!step.needsReply && choices.at(-1)?.status === 'answered') return 'Choice received';
  if (!step.needsReply && step.entries.some(entry => entry.actions.length)) return 'Recorded by GM';
  const messages = step.entries.flatMap(entry => entry.messages.map(text => ({ name: entry.name, text })));
  if (messages.length && messages.every(({ name, text }) => receipts.some(receipt => receipt.name === name &&
    receipt.status === 'acknowledged' && receipt.messages.includes(text)))) return 'Acknowledged';
  if (step.needsReply && step.id !== progress.current) return 'Paused';
  return 'Sent';
}
