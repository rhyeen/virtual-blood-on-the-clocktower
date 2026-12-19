import { FormEvent, useEffect, useState } from 'react';
import { Contact, Credentials, DirectMessage, GmRoom, MessageMode, PlayerRoom, roomRequest, Seat } from './api';
import { PlayerEntries, playerKey, SavedEntry } from './deductions';
import { PlayerDialog } from './PlayerDialog';
import { MessageTime } from './PlayerMessages';

export const needsAttention = (message: DirectMessage, self: string) =>
  message.to.id === self && (!message.seenAt || (message.mode !== 'optional' && !message.response));

const otherContact = (message: DirectMessage, self: string) => message.from.id === self ? message.to : message.from;

export function savedDirectMessage(message: DirectMessage): SavedEntry {
  return { id: `direct:${message.id}`, title: `Message to ${message.to.name}`, text: message.body, at: message.sentAt };
}

function deliveryStatus(message: DirectMessage) {
  if (message.mode === 'acknowledge') return message.response ? 'Acknowledged' : 'Acknowledgment required';
  if (message.mode === 'reply') return message.response ? 'Reply received' : 'Reply required';
  if (message.replyTo) return 'Required reply';
  return message.seenAt ? 'Read' : 'Sent';
}

function useMessageRequest(auth: Credentials) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (path: string, body: unknown) => {
    if (busy) return undefined;
    setBusy(true);
    setError('');
    try {
      return await roomRequest<{ message?: DirectMessage }>(`/${auth.id}/${path}`, auth.token, body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to send your message. Try again.');
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function DirectRecord({ message, title, children }: { message: DirectMessage; title: string; children?: React.ReactNode }) {
  return <li className="direct-record">
    <div className="direct-record-header"><strong>{title}</strong><MessageTime date={message.sentAt} /></div>
    <p>{message.body}</p>
    <div className="direct-status" data-pending={message.mode !== 'optional' && !message.response}>
      {deliveryStatus(message)}{message.response && <> · <MessageTime date={message.response.at} /></>}
    </div>
    {children}
  </li>;
}

function RequiredResponse({ auth, message, entries }: { auth: Credentials; message: DirectMessage; entries: PlayerEntries }) {
  const { busy, error, run } = useMessageRequest(auth);
  const draftId = `reply:${message.id}`;
  const body = entries.draftFor(draftId);
  const [saved, setSaved] = useState(false);
  const reply = message.mode === 'reply';
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (reply && !body.trim()) return;
    const result = await run('message-respond', { id: message.id, body });
    if (result) {
      if (reply) entries.remember(result.message ? [savedDirectMessage(result.message)] : [], [draftId]);
      setSaved(true);
    }
  };
  return saved ? <p role="status">{reply ? 'Reply sent.' : 'Acknowledged.'}</p> : <form className="direct-response" onSubmit={submit}>
    {reply && <label>Required reply<textarea rows={2} value={body} disabled={busy}
      onChange={event => entries.saveDraft(draftId, `Reply to ${message.from.name}`, event.target.value)} maxLength={3000} required /></label>}
    {error && <p className="room-error" role="alert">{error}</p>}
    <button className="button button-accent" disabled={busy || (reply && !body.trim())}>{reply ? 'Send reply' : 'Acknowledge'}</button>
  </form>;
}

export function Conversation({ room, auth, contact, close, snooze, showing, entries }: {
  room: PlayerRoom; auth: Credentials; contact: Contact; close: () => void;
  snooze?: () => void; showing: boolean; entries: PlayerEntries;
}) {
  const draftId = contact.id === room.gameMaster?.id ? 'chat:gm' : `chat:player:${playerKey(contact.name)}`;
  const body = entries.draftFor(draftId);
  const { busy, error, run } = useMessageRequest(auth);
  const messages = room.directMessages.filter(message => otherContact(message, room.selfId).id === contact.id);
  const unread = [...messages].reverse().find(message => message.to.id === room.selfId && !message.seenAt)?.id;
  const reachable = !room.ended && room.contacts.some(person => person.id === contact.id);
  const { id, token } = auth;
  useEffect(() => {
    if (showing && unread && !room.ended) void roomRequest(`/${id}/message-read`, token, { id: unread }).catch(() => {});
  }, [id, token, unread, showing, room.ended]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!body.trim()) return;
    const result = await run('message', { to: contact.id, body, ...(room.gameNumber && { gameNumber: room.gameNumber }) });
    if (result) entries.remember(result.message ? [savedDirectMessage(result.message)] : [], [draftId]);
  };
  return <PlayerDialog title={`Messages with ${contact.name}`} close={close} snooze={snooze} showing={showing}>
    <p className="message-visibility">{room.ended ? 'This game has ended. You can still read the conversation.' : 'The storyteller can read these messages.'}</p>
    {messages.length ? <ol className="direct-thread" aria-label="Conversation messages">{[...messages].reverse().map(message =>
      <DirectRecord key={message.id} message={message} title={message.from.id === room.selfId ? 'You' : message.from.name}>
        {!room.ended && message.to.id === room.selfId && message.mode !== 'optional' && !message.response && <RequiredResponse auth={auth} message={message} entries={entries} />}
      </DirectRecord>)}</ol> : <p className="message-visibility">No messages yet.</p>}
    {reachable && <form className="direct-compose" onSubmit={submit}>
      <label>Private message<textarea rows={3} value={body} disabled={busy}
        onChange={event => entries.saveDraft(draftId, `Message to ${contact.name}`, event.target.value)} maxLength={3000} required /></label>
      {error && <p className="room-error" role="alert">{error}</p>}
      <button className="button button-accent" disabled={busy || !body.trim()}>Send message</button>
    </form>}
  </PlayerDialog>;
}

export function ConversationList({ room, open }: { room: PlayerRoom; open: (contact: Contact) => void }) {
  const conversations = new Map<string, { contact: Contact; attention: number }>();
  for (const message of [...room.directMessages].reverse()) {
    const recorded = otherContact(message, room.selfId);
    const contact = room.contacts.find(person => person.id === recorded.id) ?? recorded;
    const item = conversations.get(contact.id) ?? { contact, attention: 0 };
    if (!room.ended && needsAttention(message, room.selfId)) item.attention += 1;
    conversations.set(contact.id, item);
  }
  return <section className="panel conversation-list" aria-labelledby="conversations-title">
    <div className="panel-heading"><h2 id="conversations-title">Private conversations</h2></div>
    {conversations.size ? <ul>{Array.from(conversations.values()).map(({ contact, attention }) => <li key={contact.id}>
      <button type="button" onClick={() => open(contact)}>{contact.name}{attention > 0 && <span className="message-count" aria-label={`${attention} messages need attention`}>{attention}</span>}</button>
    </li>)}</ul> : <p className="empty-state">{room.ended ? 'There are no private conversations in this game.' : 'Choose a name in Town to send a message.'}</p>}
  </section>;
}

export function StorytellerMessageAlert({ auth, room, paused, reply }: {
  auth: Credentials; room: GmRoom; paused: boolean; reply: (recipient: string) => void;
}) {
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const message = room.directMessages?.find(item => item.to.id === room.gameMaster.id && !item.seenAt && !dismissed.has(item.id));
  if (paused || !message) return null;
  const canReply = room.seats.some(seat => seat.id === message.from.id && seat.approved);
  const close = () => {
    setDismissed(current => new Set(current).add(message.id));
    void roomRequest(`/${auth.id}/message-read`, auth.token, { id: message.id }).catch(() => {});
  };
  return <PlayerDialog key={message.id} title={`Message from ${message.from.name}`} close={close} alert>
    <p className="private-message">{message.body}</p>
    {canReply && <div className="dialog-actions">
      <button type="button" className="button button-accent" onClick={() => {
        close();
        reply(message.from.id);
      }}>Reply</button>
    </div>}
  </PlayerDialog>;
}

export function StorytellerMessages({ auth, gameMaster, seats, messages, gameNumber, initialRecipient = '', close }: {
  auth: Credentials; gameMaster: Contact; seats: Seat[]; messages: DirectMessage[]; gameNumber?: number; initialRecipient?: string; close: () => void;
}) {
  const { busy, error, run } = useMessageRequest(auth);
  const [recipient, setRecipient] = useState(initialRecipient);
  const [filter, setFilter] = useState(initialRecipient);
  const [mode, setMode] = useState<MessageMode>('optional');
  const [body, setBody] = useState('');
  const approved = seats.filter(seat => seat.approved);
  const pendingRecipient = seats.find(seat => seat.id === recipient && !seat.approved);
  const contacts = new Map([gameMaster, ...seats].map(contact => [contact.id, contact]));
  for (const message of messages) {
    if (!contacts.has(message.from.id)) contacts.set(message.from.id, message.from);
    if (!contacts.has(message.to.id)) contacts.set(message.to.id, message.to);
  }
  const visible = messages.filter(message => !filter || message.from.id === filter || message.to.id === filter);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (recipient && body.trim() && await run('message', { to: recipient, body, mode, ...(gameNumber && { gameNumber }) })) setBody('');
  };
  return <PlayerDialog title="Private messages" close={close}>
    {(!!approved.length || pendingRecipient) && <form className="direct-compose" onSubmit={submit}>
      <div className="message-form-row">
        <label>Recipient<select value={recipient} onChange={event => setRecipient(event.target.value)} required>
          <option value="">Choose a player</option>
          {pendingRecipient && <option value={pendingRecipient.id} disabled>{pendingRecipient.name}</option>}
          {approved.map(seat => <option value={seat.id} key={seat.id}>{seat.name}</option>)}
        </select></label>
        <label>Response needed<select value={mode} onChange={event => setMode(event.target.value as MessageMode)}>
          <option value="optional">No response required</option><option value="acknowledge">Require acknowledgment</option><option value="reply">Require a reply</option>
        </select></label>
      </div>
      {pendingRecipient && <p className="message-visibility">Approve {pendingRecipient.name}’s phone before sending a message.</p>}
      <label>Private message<textarea rows={3} value={body} onChange={event => setBody(event.target.value)} maxLength={3000} required /></label>
      {error && <p className="room-error" role="alert">{error}</p>}
      <button className="button button-accent" disabled={busy || !approved.some(seat => seat.id === recipient) || !body.trim()}>Send message</button>
    </form>}
    <section className="message-monitor" aria-label="Room message log">
      <label>Filter messages<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">Everyone</option>{Array.from(contacts.values()).map(contact => <option value={contact.id} key={contact.id}>{contact.name}</option>)}
      </select></label>
      {visible.length ? <ol className="direct-thread" aria-label="Live room messages">{[...visible].reverse().map(message =>
        <DirectRecord key={message.id} message={message} title={`${message.from.name} → ${message.to.name}`} />)}</ol> :
        <p className="message-visibility">No private messages to show.</p>}
    </section>
  </PlayerDialog>;
}
