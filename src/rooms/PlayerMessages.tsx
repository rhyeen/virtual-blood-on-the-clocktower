import { FormEvent, useEffect, useRef, useState } from 'react';
import { Credentials, MessageResponse, phaseTitle, PlayerMessage, PlayerRoom, roomRequest } from './api';
import { playerKey, PlayerEntries, SavedEntry } from './deductions';
import { PlayerDialog } from './PlayerDialog';
import { BluffRolesLink, OpeningInstruction, RoleDetails, RoleIcon, roleName } from './RoleReference';
import { roleDescription } from './reference';

function messageTitle(message: PlayerMessage) {
  switch (message.kind) {
    case 'role': return 'Your role';
    case 'trait': return 'Your traits';
    case 'bluffs': return 'Villain bluffs';
    case 'result': return `${roleName(message.role)} result`;
    case 'note': return 'From your storyteller';
    case 'choice': return 'Your choice is needed';
    default: return message.phase ? `${phaseTitle(message.phase)} information` : 'Game information';
  }
}

function messagePhase(message: PlayerMessage) {
  return message.phase && phaseTitle(message.phase);
}

function assignedRole(message: PlayerMessage) {
  return message.assignment?.role ?? (message.kind === 'role' ? message.role : undefined);
}

function MessageText({ message, interactive = true }: { message: PlayerMessage; interactive?: boolean }) {
  const role = assignedRole(message);
  const traits = message.assignment?.traits ?? (message.kind === 'trait' ? message.traits : []);
  return <>{(role || traits.length > 0) && <div className="assigned-role-message">
    {[...(role ? [role] : []), ...traits].map(name => <div className="assigned-identity" key={name}>
      <span className="role-icon"><RoleIcon role={name} /></span><strong>{roleName(name)}</strong>
    </div>)}
  </div>}
    {message.kind === 'bluffs' && <div className="opening-bluff-options">
      <p>These are the roles you can pretend to be. You won’t gain their abilities.</p>
      <BluffRolesLink roles={message.roles} />
    </div>}
    {message.messages.map((text, index) => message.phase === 'opening' && interactive ? <OpeningInstruction text={text} key={index} /> :
      <p className="private-message" key={index}>{text}</p>)}
  </>;
}

export function openingInstructions(inbox: PlayerMessage[]) {
  // A role notification starts a new assignment. Earlier instructions stay in Message History.
  const assignmentStart = inbox.reduce((index, message, current) => assignedRole(message) ? current : index, 0);
  const opening = inbox.slice(assignmentStart).filter(message => message.phase === 'opening');
  const latest = new Map(opening.flatMap(message => message.promptKey ? [[message.promptKey, message.id] as const] : []));
  return Array.from(new Set(opening.filter(message => message.response?.kind !== 'closed' &&
    (!message.promptKey || latest.get(message.promptKey) === message.id)).flatMap(message => message.messages)));
}

export function savedResponse(message: PlayerMessage): SavedEntry | undefined {
  if (message.response?.kind === 'answered') return {
    id: `response:${message.id}`, title: message.kind === 'choice' ? `${message.actions[0].group} choice` : 'Game choice',
    text: message.response.values.map(({ label, value }) => `${label} — ${value}`).join('\n'),
    at: message.response.at ?? undefined,
  };
  if (message.response?.kind === 'acknowledged') return {
    id: `response:${message.id}`, title: messageTitle(message), text: 'Acknowledged.', at: message.response.at ?? undefined,
  };
}

export function MessagePrompt({ message, room, auth, opening, onResponse, snooze, showing, entries, continuing, result }: {
  message: PlayerMessage; room: PlayerRoom; auth: Credentials; opening: string[]; onResponse: (id: string) => void;
  snooze: () => void; showing: boolean; entries: PlayerEntries; continuing: boolean; result?: PlayerMessage;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState<Extract<MessageResponse, { kind: 'answered' }>>();
  const followUp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (continuing && showing) followUp.current?.focus();
  }, [continuing, result, showing]);
  const choice = message.kind === 'choice';
  const actions = choice ? message.actions : [];
  const lockedValues = message.response?.kind === 'answered' ? message.response.values : submitted?.values;
  const draftKey = (action: string) => `choice:${message.promptKey ? message.id : message.turn}:${action}`;
  const values = Object.fromEntries(actions.map(action => [action.id, entries.draftFor(draftKey(action.id))]));
  const complete = actions.every(action => action.options.some(option => option.value === values[action.id])) &&
    new Set(actions.map(action => values[action.id])).size === actions.length;
  const groupRole = actions[0]?.group;
  const referenceRole = groupRole && roleDescription(groupRole) ? groupRole : room.role;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const answering = choice && !continuing;
    const target = continuing ? result : message;
    if (!target || (answering && !complete) || sending) return;
    setSending(true);
    setError('');
    try {
      const path = answering ? 'choices' : 'acknowledge';
      const selected = Object.fromEntries(actions.map(action => [action.id, values[action.id]]));
      await roomRequest(`/${auth.id}/${path}`, auth.token, answering ? { id: target.id, turn: target.turn, values: selected } : { id: target.id });
      const at = new Date().toISOString();
      const response: MessageResponse = answering ? { kind: 'answered', at, values: actions.map(action => ({
        label: action.label, value: action.options.find(option => option.value === selected[action.id])?.label ?? selected[action.id],
      })) } : { kind: 'acknowledged', at };
      if (response.kind === 'answered') setSubmitted(response);
      const entry = savedResponse({ ...target, response });
      if (entry) entries.remember([entry], answering ? actions.map(action => draftKey(action.id)) : []);
      onResponse(target.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to send your response. Try again.');
    } finally {
      setSending(false);
    }
  };
  return <PlayerDialog title={messageTitle(message)} alert={!continuing || !!result} snooze={continuing || sending ? undefined : snooze} showing={showing}>
    <form className="message-prompt" onSubmit={submit}>
      <MessageText message={message} interactive={!continuing} />
      {choice && !continuing && referenceRole && <details className="choice-reference">
        <summary>{roleName(referenceRole)} ability</summary>
        <RoleDetails role={referenceRole} alignment={referenceRole === room.role ? room.alignment : undefined}
          opening={referenceRole === room.role ? opening.filter(text => !message.messages.includes(text)) : undefined} />
      </details>}
      {choice && <div className="player-choices">{actions.map((action, index) => {
        const value = continuing ? lockedValues?.[index]?.value ?? '' : values[action.id] || '';
        return <label key={action.id}>{action.label}
          <select value={value} disabled={sending || continuing}
            onChange={event => entries.saveDraft(draftKey(action.id), action.label, event.target.value)}>
            {continuing ? <option value={value}>{value}</option> : <>
              <option value="">Select an option</option>
              {action.options.map(option => {
                const player = room.players.find(player => playerKey(player.name) === playerKey(option.value) && playerKey(player.name) === playerKey(option.label));
                return <option key={option.value} value={option.value} disabled={actions.some(other => other.id !== action.id && values[other.id] === option.value)}>
                  {player ? `${option.label} · ${player.killed ? 'Killed' : 'Alive'}` : option.label}
                </option>;
              })}
            </>}
          </select>
        </label>;
      })}</div>}
      {continuing && <div className="choice-follow-up" ref={followUp} tabIndex={-1} aria-live="polite">
        {result ? <><h3>{messageTitle(result)}</h3><MessageText message={result} interactive={false} /></> :
          <p className="waiting-for-result"><span aria-hidden="true" />Waiting for the GM’s response</p>}
      </div>}
      {error && <p className="room-error" role="alert">{error}</p>}
      {(!continuing || result) && <div className="dialog-actions"><button className="button button-accent" disabled={(!continuing && choice && !complete) || sending}>
        {sending ? 'Sending…' : choice && !continuing ? 'Send choice' : 'Acknowledge'}
      </button></div>}
    </form>
  </PlayerDialog>;
}

const responseLabel = {
  acknowledged: 'Acknowledged', answered: 'Choice sent', closed: 'Action closed by storyteller', archived: 'Archived',
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function MessageTime({ date }: { date: string }) {
  return <time dateTime={date}>{dateFormat.format(new Date(date))}</time>;
}

export function SavedPlayerEntries({ sent, drafts }: { sent: SavedEntry[]; drafts: SavedEntry[] }) {
  const entries = [...drafts.map(entry => ({ ...entry, draft: true })), ...[...sent].reverse()];
  if (!entries.length) return null;
  return <section className="panel message-history" aria-label="Saved on this device">
    <div className="panel-heading"><h2>Saved on this device</h2></div>
    <div className="history-entries">{entries.map(entry => <details key={entry.id} className="history-entry">
      <summary><span><strong>{entry.title}</strong>{entry.at && <small><MessageTime date={entry.at} /></small>}</span>
        <span className="history-status">{'draft' in entry ? 'Unsent draft' : 'Saved response'}</span></summary>
      <p className="private-message">{entry.text}</p>
    </details>)}</div>
  </section>;
}

export function MessageHistory({ room }: { room?: PlayerRoom }) {
  return <section className="panel message-history" aria-labelledby="message-history-title">
    <div className="panel-heading"><h2 id="message-history-title">Message History</h2></div>
    {!room?.approved ? <p className="empty-state">{room ? 'Your messages will appear here after the storyteller approves your phone.' : 'Connecting to your private messages…'}</p> :
      !room.inbox.length ? <p className="empty-state">You haven’t received any private messages yet.</p> :
        <div className="history-entries">{[...room.inbox].reverse().map(message => {
          const role = assignedRole(message);
          const title = role ? roleName(role) : message.kind === 'choice' ? roleName(message.actions[0].group) : messageTitle(message);
          const status = message.response ? responseLabel[message.response.kind] : message.kind === 'choice' ? 'Awaiting choice' : 'Awaiting acknowledgment';
          return <details className="history-entry" key={message.id}>
            <summary><span><strong>{title}</strong><small>{messagePhase(message)}{message.sentAt && <> · <MessageTime date={message.sentAt} /></>}</small></span>
              <span className="history-status" data-pending={!message.response}>{status}</span></summary>
            <MessageText message={message} />
            {!!message.response?.at && <p className="history-date">{status} · <MessageTime date={message.response.at} /></p>}
            {message.response?.kind === 'answered' && <dl className="history-choices">{message.response.values.map(({ label, value }, index) =>
              <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          </details>;
        })}</div>}
  </section>;
}
