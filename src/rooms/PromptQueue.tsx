import { FormEvent, useEffect, useState } from 'react';
import { Action, ChoiceReply, Credentials, PromptReceipt, roomRequest } from './api';
import { playerLabel, playerNameKey } from '../components/PlayerAssignment';
import { StorytellerChoice, StorytellerChoiceProps } from '../components/StorytellerChoice';
import { bedmakerResultText, matchesPromptActions, PromptAttempt, PromptDetails, PromptProgress, PromptStep, ResultDraft } from './delivery';

export type ResultTarget = ChoiceReply & { manualTargets?: string[]; waitingForPhone?: boolean };
export type QueueResult = { reply: ResultTarget; draft?: ResultDraft };

interface Props {
  steps: PromptStep[];
  progress: PromptProgress;
  settled: boolean;
  night: boolean;
  details: Map<string, PromptDetails>;
  auth: Credentials;
  results: QueueResult[];
  receipts: PromptReceipt[];
  connectedNames: string[];
  playerRoles: ReadonlyMap<string, string>;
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
  const suggested = (bedmaker ? draft?.count?.toString() : draft?.text) ?? '';
  const value = edit ?? suggested;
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
      <div className="queue-actions">
        {revising && <button type="button" className="button button-quiet" onClick={() => { setRevising(false); setEdit(undefined); setError(''); }}>Cancel revision</button>}
        {edit !== undefined && edit !== suggested && <button type="button" className="button button-quiet" disabled={sending}
          onClick={() => setEdit(undefined)}>Reset result</button>}
        <button className="button button-accent" disabled={!value.trim() || sending || !settled || reply.waitingForPhone}>
          {sending ? 'Sending…' : revising ? 'Send revised result' : 'Send result'}
        </button>
      </div>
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

function QueueCard({ step, queue, open, onToggle, pending, result, details }: {
  step: PromptStep; queue: Props; open: boolean; onToggle: (open: boolean, done?: boolean) => void; pending: PromptStep[];
  result?: QueueResult; details?: PromptDetails;
}) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [initialSetup, setInitialSetup] = useState<Record<string, StorytellerChoiceProps>>({});
  const [initialSelections, setInitialSelections] = useState<Record<string, string>>();
  const [initialBluffs, setInitialBluffs] = useState<string[]>();
  const recordedAttempt = queue.progress.attempts?.[step.id];
  const attempt = recordedAttempt?.reset ? undefined : recordedAttempt;
  const resetVersion = recordedAttempt?.reset ? recordedAttempt.version : undefined;
  useEffect(() => {
    if (resetVersion === undefined) return;
    setEdits({});
    setInitialSetup({});
    setInitialSelections(undefined);
    setInitialBluffs(undefined);
  }, [resetVersion]);
  const done = queue.complete(step);
  const title = `${step.player} · ${step.role}`;
  const actions = step.entries.find(entry => entry.name === step.player)?.actions ?? [];
  const setup = details?.setup ?? [];
  const bluffs = details?.bluffs;
  const recipients = Array.from(new Set([step.player, ...Object.keys(step.drafts)]));
  const messages = recipients.map(name => ({ name, text: edits[name] ?? step.drafts[name] ?? '' }));
  const sameName = (a: string, b: string) => playerNameKey(a) === playerNameKey(b);
  const connected = (name: string) => queue.connectedNames.some(entry => sameName(entry, name));
  const receipts = queue.receipts.filter(entry => entry.promptKey === step.id && entry.promptVersion === attempt?.version);
  const received = receipts.filter(entry => sameName(entry.name, step.player)).pop();
  const answered = received?.status === 'answered' || (!recordedAttempt && queue.receipts.some(receipt =>
    !receipt.promptKey && receipt.role === step.role && sameName(receipt.name, step.player) && receipt.status === 'answered'));
  const optionLabel = ({ label, value }: Action['options'][number]) => label === value ? playerLabel(value, queue.playerRoles) : label;
  const replies = actions.map(action => {
    const option = action.options.find(option => option.value === step.selections[action.id]);
    return { action, label: option && optionLabel(option) };
  });
  const readyMessages = messages.filter(message => connected(message.name) && message.text.trim());
  const canSend = queue.settled && !step.beforeSend &&
    (step.canSendChoice ? connected(step.player) && !!messages[0].text.trim() : readyMessages.length > 0);
  const awaitingAcknowledgment = (result?.reply.result && !result.reply.acknowledged) ||
    (!attempt?.choice && receipts.some(receipt => !receipt.status));
  const status = done ? (open && awaitingAcknowledgment ? 'Done · awaiting acknowledgment' : 'Done') : step.beforeSend ? 'Needs setup'
    : attempt && !matchesPromptActions(attempt, step) ? 'Action changed'
    : result?.reply.result ? 'Result sent'
    : result && !step.needsReply ? 'Result to send'
    : step.gmWait ? 'GM decision needed'
    : attempt?.manual ? (step.needsReply ? 'Record player choice' : 'Choice recorded')
    : attempt && !receipts.length ? 'Sending…'
    : answered ? 'Reply received'
    : received?.status === 'acknowledged' ? 'Acknowledged'
    : receipts.length ? (attempt?.choice ? 'Waiting for player' : 'Sent to phone')
    : queue.progress.sent.includes(step.id) ? 'Previously sent' : 'Ready to review';
  const reset = () => {
    setEdits({});
    Object.values(initialSetup).forEach(choice => choice.onSelect(choice.value));
    if (initialSelections) Object.entries(initialSelections).forEach(([action, value]) => queue.onSelect(action, value || undefined));
    if (initialBluffs) bluffs?.restore(initialBluffs);
    setInitialSetup({});
    setInitialSelections(undefined);
    setInitialBluffs(undefined);
  };
  const resetAvailable = messages.some(({ name, text }) => text !== (step.drafts[name] ?? '')) ||
    !!initialSelections || !!initialBluffs || Object.keys(initialSetup).length > 0;
  const sentDifferentText = !attempt?.manual && attempt?.messages.some(message =>
    messages.find(draft => draft.name === message.name)?.text.trim() !== message.text);
  const replyRecorded = !!actions.length && (attempt?.manual || answered || !step.needsReply);
  const replySummary = !open && done && queue.progress.done?.[step.id] === undefined && !queue.progress.skipped.includes(step.id) &&
    !step.needsReply && (answered || attempt?.manual) ? replies.map(reply => reply.label).join(', ') : '';
  const setupControls = setup.length > 0 && <div className="queue-setup">
    <h3>GM choices</h3>
    <div className="queue-selections">{setup.map(choice => <StorytellerChoice key={choice.label} {...choice}
      onSelect={value => {
        setInitialSetup(current => choice.label in current ? current : { ...current, [choice.label]: choice });
        choice.onSelect(value);
      }} />)}</div>
  </div>;
  return <article className="queue-card" data-open={open} data-done={done} aria-label={title}>
    <div className="queue-card-heading">
      <button type="button" className="queue-card-title" aria-expanded={open} onClick={() => onToggle(!open)}>
        <span className="queue-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
        <strong>{title}</strong>
        <small>{status}{replySummary && <span className="queue-reply-summary"> · {replySummary}</span>}</small>
      </button>
      {details?.impairment && <span className="impairment">{details.impairment}</span>}
      <label className="record-check"><input type="checkbox" checked={done} aria-label={`Done for ${title}`}
        onChange={event => { queue.onDone(step, event.target.checked); onToggle(!event.target.checked, event.target.checked); }} />Done</label>
    </div>
    {open && <div className="queue-card-body">
      {bluffs?.render((index, checked) => {
        setInitialBluffs(current => current ?? bluffs.selected);
        bluffs.onChange(index, checked);
      })}
      {!actions.length && setupControls}
      {(step.beforeSend || step.blocked) && <p className="queue-hint">{step.beforeSend || step.blocked}
        {step.role === 'Ravenkeeper' && step.beforeSend && <> <a href="#night-outcomes">Review night outcomes</a></>}
      </p>}
      <div className="queue-message">
        {messages.map(({ name, text }) => <label key={name}>{recipients.length === 1 ? 'Prompt to send' : `Prompt for ${name}`}
          <textarea rows={text.length > 300 ? 6 : 3} maxLength={3000} value={text}
            onChange={event => setEdits(current => ({ ...current, [name]: event.target.value }))} />
          {!connected(name) && <span className="queue-hint">Approve {name}’s phone to send this prompt.</span>}
        </label>)}
        {!!actions.length && <p className="queue-hint">The phone prompt includes {actions.length === 1 ? 'one selection' : `${actions.length} selections`}.</p>}
        {sentDifferentText && <details className="queue-sent"><summary>Last sent message</summary>
          {attempt?.messages.filter(message => message.text).map(message => <p key={message.name}>
            {attempt.messages.length > 1 && <strong>{message.name} · </strong>}{message.text}
          </p>)}
        </details>}
        <div className="queue-actions">
          <button type="button" className="button button-quiet" disabled={!resetAvailable} onClick={reset}>Reset edits</button>
          <button type="button" className={result || replyRecorded ? 'button' : 'button button-accent'} disabled={!canSend}
            onClick={() => {
              queue.onSend(step, readyMessages);
              setInitialSetup({});
              setInitialSelections(undefined);
              setInitialBluffs(undefined);
            }}>
            {pending.length ? (attempt && !attempt.manual ? 'Resend anyway' : 'Send anyway') : attempt && !attempt.manual ? 'Resend to phone' : 'Send to phone'}
          </button>
        </div>
      </div>
      {!!actions.length && <div className="queue-reply">
        <div className="queue-reply-heading">
          <h3>Player reply</h3>
          {!attempt?.manual && <button type="button" className="button button-quiet" disabled={!queue.settled || !step.canSendChoice || !!step.beforeSend}
            onClick={() => queue.onManual(step)}>{step.needsReply ? 'Record reply here' : 'Edit reply'}</button>}
        </div>
        {attempt?.manual ? <div className="queue-selections">{actions.map(action => <label key={action.id}>{action.label}
          <select value={step.selections[action.id] || ''}
            onChange={event => {
              setInitialSelections(initial => initial ?? step.selections);
              queue.onSelect(action.id, event.target.value || undefined);
            }}>
            <option value="">Select a player</option>
            {action.options.map(option => <option key={option.value} value={option.value}
              disabled={actions.some(other => other.id !== action.id && step.selections[other.id] === option.value)}>{optionLabel(option)}</option>)}
          </select>
        </label>)}</div> : replyRecorded ? <dl className="queue-selections recorded-reply">
          {replies.map(({ action, label }) => <div key={action.id}>
            <dt>{action.label}</dt>
            <dd>{label ?? 'Waiting for reply'}</dd>
          </div>)}
        </dl> : <p className="queue-hint">{attempt?.choice ? 'Waiting for the player to reply.' : 'Replies appear here after you send the prompt.'}</p>}
      </div>}
      {!!actions.length && setupControls}
      {step.gmWait && <p className="queue-hint">{step.gmWait}</p>}
      {result && <ResultEditor key={JSON.stringify([result.reply.id, result.reply.turn, result.reply.manualTargets])}
        auth={queue.auth} reply={result.reply} draft={result.draft} settled={queue.settled} />}
    </div>}
  </article>;
}

export function PromptQueue(props: Props) {
  const { steps, results, complete, night } = props;
  const [disclosure, setDisclosure] = useState<{ id: string; done: boolean; open: boolean }>();
  const doneCount = steps.filter(complete).length;
  const next = steps.find(step => !complete(step));
  const expanded = steps.find(step => step.id === disclosure?.id && complete(step) === disclosure?.done);
  return <section className="panel prompt-queue" aria-labelledby="phase-actions-title">
    <div className="panel-heading">
      <div><h2 id="phase-actions-title">{night ? 'Night actions' : 'Opening actions'}</h2>
        <p>{next ? `Next up · ${next.player} · ${next.role}` : steps.length ? 'All actions complete' : 'No actions for this phase'}</p></div>
      <span className="panel-count">{doneCount} / {steps.length} done</span>
    </div>
    <div className="queue-list">
      {steps.map(step => {
        const done = complete(step);
        const pending = night && !done ? steps.filter(other => dependencies(step).includes(other.role) && !complete(other)) : [];
        const result = results.find(({ reply }) => reply.role === step.role && reply.name.trim().toLowerCase() === step.player.trim().toLowerCase());
        return <div key={step.id}>
          {!!pending.length && <p className="queue-stop" role="note"><strong>STOP!</strong> Finish {pending.map(item => item.role).join(', ')} before {step.role}.</p>}
          <QueueCard key={Object.keys(step.selections).length ? 'choice' : 'info'} step={step} queue={props} open={expanded ? expanded === step && !!disclosure?.open : next === step}
            onToggle={(open, checked) => setDisclosure(checked ? undefined : { id: step.id, done: checked ?? done, open })} pending={pending} result={result} details={props.details.get(step.id)} />
        </div>;
      })}
    </div>
  </section>;
}
