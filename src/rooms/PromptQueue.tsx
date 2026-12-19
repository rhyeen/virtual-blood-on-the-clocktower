import { FormEvent, useState } from 'react';
import { ChoiceReply, Credentials, PromptReceipt, roomRequest } from './api';
import { bedmakerResultText, promptAnchor, PromptAttempt, PromptProgress, PromptStep, ResultDraft } from './delivery';

export type ResultTarget = ChoiceReply & { manualTargets?: string[]; waitingForPhone?: boolean };
export type QueueResult = { reply: ResultTarget; draft?: ResultDraft };

interface Props {
  steps: PromptStep[];
  progress: PromptProgress;
  settled: boolean;
  night: boolean;
  auth: Credentials;
  results: QueueResult[];
  receipts: PromptReceipt[];
  connectedNames: string[];
  complete: (step: PromptStep) => boolean;
  onDone: (step: PromptStep, done: boolean) => void;
  onSend: (step: PromptStep, messages: PromptAttempt['messages']) => void;
  onManual: (step: PromptStep) => void;
  onSelect: (action: string, value?: string) => void;
}

function ResultEditor({ auth, reply, draft, settled }: { auth: Credentials; reply: ResultTarget; draft?: ResultDraft; settled: boolean }) {
  const [edit, setEdit] = useState<string>();
  const [revising, setRevising] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ message: string; previous?: string }>();
  const [error, setError] = useState('');
  const bedmaker = reply.role === 'Bedmaker';
  const value = edit ?? (bedmaker ? draft?.count?.toString() : draft?.text) ?? '';
  const delivered = sent && sent.previous === reply.result ? sent.message : reply.result;
  const label = `Result for ${reply.name}`;
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim() || sending || (delivered && !revising) || !settled || reply.waitingForPhone) return;
    const message = bedmaker ? bedmakerResultText(Number(value)) : value.trim();
    setSending(true);
    setError('');
    try {
      await roomRequest(`/${auth.id}/result`, auth.token, { id: reply.id, turn: reply.turn, message,
        ...(revising && { replace: true }),
        ...(reply.manualTargets && { manual: true, role: reply.role, targets: reply.manualTargets }) });
      setSent({ message, previous: reply.result });
      setRevising(false);
      setEdit(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to send the result.');
    } finally {
      setSending(false);
    }
  };
  return <form className="prompt-result" aria-label={label} onSubmit={send}>
    <h3>{label}</h3>
    {delivered && !revising ? <>
      <p role="status">{reply.acknowledged && reply.result === delivered ? `Acknowledged by ${reply.name}.` : `Sent to ${reply.name}.`} {delivered}</p>
      <button type="button" className="button" onClick={() => { setRevising(true); setEdit(bedmaker ? delivered.match(/^[012]/)?.[0] : delivered); }}>Revise result</button>
    </> : <>
      {bedmaker ? <label>Number of players who used their ability<select value={value} onChange={event => setEdit(event.target.value)} disabled={sending}>
        <option value="">Choose a number</option><option value="0">0</option><option value="1">1</option><option value="2">2</option>
      </select></label> : <label>Result to send<textarea value={value} onChange={event => setEdit(event.target.value)} rows={2} maxLength={3000} disabled={sending} /></label>}
      {error && <p className="room-error" role="alert">{error}</p>}
      {reply.waitingForPhone && <p role="status">Approve {reply.name}’s phone to send this result.</p>}
      <button className="button button-accent" disabled={!value.trim() || sending || !settled || reply.waitingForPhone}>
        {sending ? 'Sending…' : revising ? 'Send revised result' : 'Send result'}
      </button>
    </>}
  </form>;
}

function dependencies(step: PromptStep) {
  const impairedBy = ['Poisoner', 'Bard'];
  const killers = ['Mad Magician', 'Grim Reaper', 'Vampire', 'Assassin'];
  const information = ['Spy', 'Gravekeeper', 'Fortune Teller', 'Dreamer'];
  if (step.role === 'Bard') return ['Poisoner'];
  if (['Mad Magician', 'Grim Reaper', 'Vampire'].includes(step.role)) return [...impairedBy, 'Hero'];
  if (step.role === 'Ravenkeeper') return [...impairedBy, ...killers, 'Hero', 'Cleric'];
  if (step.role === 'Bedmaker') return [...impairedBy, ...killers, ...information, 'Hero', 'Cleric', 'Ravenkeeper'];
  return information.includes(step.role) ? impairedBy : [];
}

function QueueCard({ step, queue, focused, pending, result }: {
  step: PromptStep; queue: Props; focused: boolean; pending: PromptStep[]; result?: QueueResult;
}) {
  const [expanded, setExpanded] = useState<boolean>();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const attempt = queue.progress.attempts?.[step.id];
  const done = queue.complete(step);
  const open = expanded ?? focused;
  const title = `${step.player} · ${step.role}`;
  const actions = step.entries.find(entry => entry.name === step.player)?.actions ?? [];
  const recipients = new Set([step.player, ...step.entries.map(entry => entry.name), ...attempt?.messages.map(message => message.name) ?? []]);
  const messages = Array.from(recipients, name => ({ name, text: edits[name] ?? attempt?.messages.find(entry => entry.name === name)?.text ??
    step.entries.find(entry => entry.name === name)?.messages.join('\n\n') ?? '' }));
  const connected = (name: string) => queue.connectedNames.some(entry => entry.trim().toLowerCase() === name.trim().toLowerCase());
  const received = queue.receipts.filter(entry => entry.promptKey === step.id && entry.promptVersion === attempt?.version && entry.name === step.player).pop();
  const canSend = queue.settled && !step.beforeSend && ((step.canSendChoice && connected(step.player)) ||
    (!step.canSendChoice && messages.some(message => connected(message.name) && message.text.trim())));
  const status = done ? 'Done' : attempt?.manual ? (step.needsReply ? 'Recording a reply' : 'Reply recorded')
    : attempt ? (received?.status === 'answered' ? 'Reply received' : received?.status === 'acknowledged' ? 'Acknowledged'
      : received ? (actions.length ? 'Waiting for reply' : 'Sent') : 'Sending…')
    : queue.progress.sent.includes(step.id) ? 'Previously sent' : 'Ready to review';
  return <article className="queue-card" aria-label={title}>
    <div className="queue-card-heading">
      <button type="button" className="queue-card-title" aria-expanded={open} onClick={() => setExpanded(!open)}>
        <strong>{title}</strong><small>{status}</small>
      </button>
      <label className="record-check"><input type="checkbox" checked={done} aria-label={`Done for ${title}`}
        onChange={event => { queue.onDone(step, event.target.checked); if (!event.target.checked) setExpanded(true); }} />Done</label>
    </div>
    {open && <div className="queue-card-body">
      <a className="prompt-back" href={`#${encodeURIComponent(promptAnchor(step.id))}`}>View action card</a>
      {(step.beforeSend || step.blocked || step.gmWait) && <p className="queue-hint">{step.beforeSend || step.blocked || step.gmWait}</p>}
      {messages.map(({ name, text }) => <label key={name}>{recipients.size === 1 ? 'Prompt to send' : `Prompt for ${name}`}
        <textarea rows={3} maxLength={3000} value={text} onChange={event => setEdits({ ...edits, [name]: event.target.value })} />
      </label>)}
      <div className="queue-actions">
        <button type="button" className="button button-accent" disabled={!canSend}
          onClick={() => { queue.onSend(step, messages.filter(message => connected(message.name))); setExpanded(true); }}>
          {pending.length ? (attempt && !attempt.manual ? 'Resend anyway' : 'Send anyway') : attempt && !attempt.manual ? 'Resend to phone' : 'Send to phone'}
        </button>
        {!!actions.length && !attempt?.manual && <button type="button" className="button" disabled={!queue.settled || !step.canSendChoice}
          onClick={() => { queue.onManual(step); setExpanded(true); }}>{step.needsReply ? 'Record reply here' : 'Edit reply'}</button>}
      </div>
      {!!actions.length && <div className="queue-selections">{actions.map(action => <label key={action.id}>{action.label}
        <select value={step.selections[action.id] || ''} disabled={!attempt?.manual}
          onChange={event => queue.onSelect(action.id, event.target.value || undefined)}>
          <option value="">Select a player</option>
          {action.options.map(option => <option key={option.value} value={option.value}
            disabled={actions.some(other => other.id !== action.id && step.selections[other.id] === option.value)}>{option.label}</option>)}
        </select>
      </label>)}</div>}
      {result && <ResultEditor key={JSON.stringify([result.reply.id, result.reply.turn, result.reply.manualTargets])}
        auth={queue.auth} reply={result.reply} draft={result.draft} settled={queue.settled} />}
    </div>}
  </article>;
}

export function PromptQueue(props: Props) {
  const { steps, results, complete, night } = props;
  const first = steps.find(step => !complete(step));
  return <section className="panel prompt-queue" id="prompt-queue" aria-labelledby="prompt-queue-title">
    <div className="panel-heading">
      <div><h2 id="prompt-queue-title">Player prompts</h2><p>{steps.filter(complete).length} of {steps.length} done</p></div>
    </div>
    <div className="queue-list">
      {steps.map(step => {
        const pending = night && !complete(step) ? steps.filter(other => dependencies(step).includes(other.role) && !complete(other)) : [];
        const result = results.find(({ reply }) => reply.role === step.role && reply.name.trim().toLowerCase() === step.player.trim().toLowerCase());
        return <div key={step.id}>
          {!!pending.length && <p className="queue-stop" role="note"><strong>STOP!</strong> Finish {pending.map(item => item.role).join(', ')} before {step.role}. The GM can send anyway.</p>}
          <QueueCard step={step} queue={props} focused={step === first} pending={pending} result={result} />
        </div>;
      })}
      {!steps.length && <p className="empty-state">No player prompts for this phase.</p>}
    </div>
  </section>;
}
