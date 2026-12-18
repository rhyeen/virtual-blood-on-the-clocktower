import { PromptProgress, PromptStep } from './delivery';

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
}

export function PromptQueue({ steps, progress, current, next, waitingFor, settled, manualReply, onToggleReply, onSend, onSkip }: Props) {
  const blocked = current?.needsReply && current.blocked ? current : !waitingFor && next?.blocked ? next : undefined;
  const status = progress.legacy ? 'This phase was already sent. The next phase will use the prompt order.'
    : waitingFor || (blocked ? blocked.blocked : next ? `Next: ${next.player} · ${next.role}`
      : 'All available prompts are complete. Review any pending rulings before finishing the phase.');
  return <section className="panel prompt-queue" aria-labelledby="prompt-queue-title">
    <div className="panel-heading">
      <div><h2 id="prompt-queue-title">Prompt order</h2><p role="status">{status}</p></div>
      {!progress.legacy && <div className="queue-actions">
        {current?.needsReply && !blocked && <button type="button" className="button" onClick={onToggleReply}>{manualReply ? 'Use phone reply' : 'Record reply here'}</button>}
        {blocked && <button type="button" className="button" disabled={!settled} onClick={() => onSkip(blocked)}>Skip blocked prompt</button>}
        {next && <button type="button" className="button button-accent" disabled={!!waitingFor || !!blocked || !settled} onClick={onSend}>Send next prompt</button>}
      </div>}
    </div>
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
