import { FormEvent, useState } from 'react';
import { Credentials, phaseTitle, PlayerMessage, PlayerRoom, roomRequest } from './api';
import { PlayerEntries, SavedEntry } from './deductions';
import { PlayerDialog } from './PlayerDialog';
import { OpeningInstruction, RoleDetails, roleName } from './RoleReference';
import { roleDescription } from './reference';

function messageTitle(message: PlayerMessage) {
  switch (message.kind) {
    case 'role': return 'Your role';
    case 'trait': return 'Your traits';
    case 'result': return `${roleName(message.role)} result`;
    case 'note': return 'From your storyteller';
    case 'choice': return 'Your choice is needed';
    default: return message.phase ? `${phaseTitle(message.phase)} information` : 'Game information';
  }
}

function messagePhase(message: PlayerMessage) {
  return message.phase && phaseTitle(message.phase);
}

function MessageText({ message }: { message: PlayerMessage }) {
  return <>{message.kind === 'role' && <div className="assigned-role-message"><strong>{roleName(message.role)}</strong><RoleDetails role={message.role} /></div>}
    {message.kind === 'trait' && message.traits.map(trait => <div className="assigned-role-message" key={trait}><strong>{trait}</strong><RoleDetails role={trait} /></div>)}
    {message.messages.map((text, index) => message.phase === 'opening' ? <OpeningInstruction text={text} key={index} /> :
      <p className="private-message" key={index}>{text}</p>)}
  </>;
}

export function openingInstructions(inbox: PlayerMessage[]) {
  return Array.from(new Set(inbox.filter(message => message.phase === 'opening' && message.kind !== 'role').flatMap(message => message.messages)));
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

export function MessagePrompt({ message, room, auth, opening, onResponse, snooze, showing, entries }: {
  message: PlayerMessage; room: PlayerRoom; auth: Credentials; opening: string[]; onResponse: (id: string) => void;
  snooze: () => void; showing: boolean; entries: PlayerEntries;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const choice = message.kind === 'choice';
  const actions = choice ? message.actions : [];
  const draftKey = (action: string) => `choice:${message.turn}:${action}`;
  const values = Object.fromEntries(actions.map(action => [action.id, entries.draftFor(draftKey(action.id))]));
  const complete = actions.every(action => action.options.some(option => option.value === values[action.id])) &&
    new Set(actions.map(action => values[action.id])).size === actions.length;
  const groupRole = actions[0]?.group;
  const referenceRole = groupRole && roleDescription(groupRole) ? groupRole : room.role;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!complete || sending) return;
    setSending(true);
    setError('');
    try {
      const path = choice ? 'choices' : 'acknowledge';
      const selected = Object.fromEntries(actions.map(action => [action.id, values[action.id]]));
      await roomRequest(`/${auth.id}/${path}`, auth.token, choice ? { id: message.id, turn: message.turn, values: selected } : { id: message.id });
      const at = new Date().toISOString();
      const entry = savedResponse({ ...message, response: choice ? { kind: 'answered', at, values: actions.map(action => ({
        label: action.label, value: action.options.find(option => option.value === values[action.id])?.label ?? values[action.id],
      })) } : { kind: 'acknowledged', at } });
      if (entry) entries.remember([entry], actions.map(action => draftKey(action.id)));
      onResponse(message.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to send your response. Try again.');
    } finally {
      setSending(false);
    }
  };
  return <PlayerDialog title={messageTitle(message)} alert snooze={snooze} showing={showing}>
    <form className="message-prompt" onSubmit={submit}>
      <MessageText message={message} />
      {choice && referenceRole && <details className="choice-reference">
        <summary>{roleName(referenceRole)} ability</summary>
        <RoleDetails role={referenceRole} opening={referenceRole === room.role ? opening : undefined} />
      </details>}
      {choice && <>
        <div className="player-choices">{actions.map(action => <label key={action.id}>{action.label}
          <select value={values[action.id] || ''} disabled={sending}
            onChange={event => entries.saveDraft(draftKey(action.id), action.label, event.target.value)}>
            <option value="">Select an option</option>
            {action.options.map(option => <option key={option.value} value={option.value}
              disabled={actions.some(other => other.id !== action.id && values[other.id] === option.value)}>{option.label}</option>)}
          </select>
        </label>)}</div>
      </>}
      {error && <p className="room-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="button button-accent" disabled={!complete || sending}>
        {sending ? 'Sending…' : choice ? 'Send choice' : 'Acknowledge'}
      </button></div>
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
          const title = message.kind === 'choice' ? message.actions[0].group : message.kind === 'role' ? roleName(message.role) : messageTitle(message);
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
