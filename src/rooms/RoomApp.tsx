import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Game } from '../components/Game';
import { Contact, GmRoom, Phase, PlayerRoom, PublicPlayer, RoomError, roomPath, roomRequest, storyteller, tokenKey } from './api';
import { deliveredBluffRoles } from './bluffRoles';
import { canAssignTo, ChangeAssignment, ChangePresence, Guesses, playerAssignments, playerKey, traitNames, useDeductions } from './deductions';
import { Conversation, ConversationList, needsAttention, savedDirectMessage } from './DirectMessages';
import { PlayerGuessControls, RoleGuessEditor } from './GuessControls';
import { MessageReminder, useMessageReminder } from './MessageReminder';
import { isNightPhase, PhaseIndicator } from './PhaseIndicator';
import { PlayerFinalResults } from './FinalResults';
import { PlayerDialog } from './PlayerDialog';
import { MessageHistory, MessagePrompt, openingInstructions, SavedPlayerEntries, savedResponse } from './PlayerMessages';
import { BluffRolesLink, RoleDetails, RoleIcon, roleName, RoleReference } from './RoleReference';
import { isVillainRole, roleGroup } from './reference';
import { useRoom } from './useRoom';

function RoomFrame({ children, phase }: { children: React.ReactNode; phase?: Phase }) {
  return <div className="room-surface" data-theme={phase === 'day' ? 'day' : undefined} data-night={phase && isNightPhase(phase)}>
    <main className="room-frame">
      <header className="room-brand">
        <span className="clock-mark" aria-hidden="true" /><span>Clocktower</span>
        {phase && <PhaseIndicator phase={phase} />}
      </header>
      {children}
    </main>
  </div>;
}

function TownRoster({ room, players, guesses, bluffs, openPlayer, openRole, openStoryteller, openGameMaster }: {
  room?: PlayerRoom; players: PublicPlayer[]; guesses: Guesses; bluffs: string[];
  openPlayer: (name: string) => void; openRole: (role: string | null | undefined, own: boolean) => void; openStoryteller: () => void;
  openGameMaster: () => void;
}) {
  const contacts = room?.contacts || [];
  const gameMaster = room?.gameMaster ?? storyteller;
  return <section className="panel player-town" aria-labelledby="town-title">
    <div className="panel-heading"><h2 id="town-title">Town roster</h2></div>
    {players.length ? <ul className="public-players">
      <li className="storyteller-row"><div className="town-role-line">
        <button className="player-name-button" type="button" disabled={!room?.approved || room.ended} onClick={openStoryteller}>{gameMaster.name}</button>
        <button className="town-role-link" type="button" onClick={openGameMaster}>Game Master</button>
      </div><ContactBadge room={room} contact={gameMaster} /></li>
      {players.map(player => {
        const own = !!room && playerKey(player.name) === playerKey(room.name);
        const contact = contacts.find(person => person.id !== storyteller.id && playerKey(person.name) === playerKey(player.name));
        const assignments = playerAssignments(guesses, player.name);
        const guess = own ? undefined : assignments.find(({ role }) => !traitNames.includes(role));
        const traits = assignments.filter(({ role }) => traitNames.includes(role));
        const role = own ? room?.role : guess?.role;
        return <li key={player.id ?? player.name} data-self={own}>
          <div className="public-name">
            <div className="town-role-line">
              <span className="contact-name">
                <button className="player-name-button" type="button" onClick={() => openPlayer(player.name)}>{player.name}{own && <span className="you-label"> (You)</span>}</button>
                {contact && <ContactBadge room={room} contact={contact} />}
              </span>
              <div className="town-badges">
                <button className="town-role-link" type="button" data-role-category={roleGroup(role)?.title} onClick={() => openRole(role, own)}>
                  {role ? <><RoleIcon role={role} />{roleName(role)}</> : 'Unknown'}
                  {guess && <span className="town-confidence" aria-label={`Confidence ${guess.guess.confidence}`}>{guess.guess.confidence}</span>}
                </button>
                {own && room?.knownTraits?.map(trait => <button key={trait} className="town-trait-guess" type="button"
                  onClick={() => openRole(trait, true)}>{trait}</button>)}
                {traits.map(({ role: trait, guess }) => <button key={trait} className="town-trait-guess" type="button" onClick={() => openRole(trait, own)}>
                  {trait}<span className="town-confidence" aria-label={`Confidence ${guess.confidence}`}>{guess.confidence}</span>
                </button>)}
              </div>
            </div>
            {own && !!bluffs.length && <BluffRolesLink roles={bluffs} />}
          </div>
          <div className="public-status">
            <span className="life-state" data-dead={player.killed}>{player.killed ? 'Killed' : 'Alive'}</span>
            {player.killed && <span className="public-vote">{player.finalVoteUsed ? 'Final vote used' : 'Final vote available'}</span>}
          </div>
        </li>;
      })}</ul> : <p className="empty-state">{room ? 'Players appear here as the storyteller adds them.' : 'Connecting to the game…'}</p>}
  </section>;
}

function ContactBadge({ room, contact }: { room?: PlayerRoom; contact: Contact }) {
  const count = room?.directMessages?.filter(message => message.from.id === contact.id && needsAttention(message, room.selfId)).length || 0;
  return count > 0 ? <span className="message-count" aria-label={`${count} messages need attention`}>{count}</span> : null;
}

type SheetDialog = { kind: 'role'; name: string; edit: boolean; returnToPlayer?: string } | { kind: 'info'; name: string; summary: string } |
  { kind: 'player'; name: string } | { kind: 'unknown-role'; own: boolean };

function PlayerView({ id, token }: { id: string; token: string }) {
  const { data: room, error } = useRoom<PlayerRoom>(`/${id}/player`, token);
  const data = error instanceof RoomError && error.status === 401 ? undefined : room;
  return <PlayerRound key={data?.gameNumber ?? 0} id={id} token={token} data={data} error={error} />;
}

function PlayerRound({ id, token, data, error }: { id: string; token: string; data?: PlayerRoom; error?: Error }) {
  const gameNumber = data?.gameNumber ?? 0;
  const [tab, setTab] = useState<'town' | 'history' | 'roles'>('town');
  const [sheet, setSheet] = useState<SheetDialog>();
  const [contact, setContact] = useState<Contact>();
  const [responded, setResponded] = useState<string[]>([]);
  const [dismissedNight, setDismissedNight] = useState<number>();
  const deductions = useDeductions(id, data?.selfId, data?.name, gameNumber);
  const { remember } = deductions;
  const liveEntries = useMemo(() => data?.approved ? [
    ...data.inbox.flatMap(message => savedResponse(message) ?? []),
    ...data.directMessages.filter(message => message.from.id === data.selfId).map(savedDirectMessage),
  ] : [], [data]);
  useEffect(() => {
    if (liveEntries.length) remember(liveEntries);
  }, [liveEntries, remember]);
  const gameReminder = useMessageReminder<string>();
  const chatReminder = useMessageReminder<Contact>(setContact);
  const town = data?.players || [];
  const ownRow = data && town.find(player => playerKey(player.name) === playerKey(data.name));
  const players = data ? [ownRow ?? { name: data.name, killed: false, finalVoteUsed: false }, ...town.filter(player => player !== ownRow)] : town;
  const playerNames = players.map(player => player.name);
  const knownTraits = data?.knownTraits ?? [];
  const known = data?.role ? [data.role, ...knownTraits] : knownTraits;
  const guesses: Guesses = {};
  for (const [role, guess] of Object.entries(deductions.guesses)) {
    if (!guess || known.includes(role)) continue;
    if (guess.status !== 'assigned') {
      guesses[role] = guess;
    } else {
      const players = guess.players.filter(({ player }) => canAssignTo(role, player, data?.name));
      if (players.length) guesses[role] = { status: 'assigned', players };
    }
  }
  const changePresence: ChangePresence = (role, next) => {
    if (!known.includes(role)) deductions.changePresence(role, next);
  };
  const changeAssignment: ChangeAssignment = (role, player, change) => {
    if (!known.includes(role) && canAssignTo(role, player, data?.name)) {
      deductions.changeAssignment(role, player, change);
    }
  };
  const ownSheet = !!(data && sheet?.kind === 'player' && playerKey(sheet.name) === playerKey(data.name));
  const sheetContact = sheet?.kind === 'player' && data?.contacts.find(person => person.id !== storyteller.id &&
    playerKey(person.name) === playerKey(sheet.name));
  const inbox = data?.inbox || [];
  const bluffs = isVillainRole(data?.role) ? deliveredBluffRoles(inbox) : [];
  const unread = (message: PlayerRoom['inbox'][number]) => !message.response && !responded.includes(message.id);
  const pending = data?.ended ? [] : inbox.filter(unread);
  const results = new Map(inbox.flatMap(message => message.kind === 'result' && message.replyTo ? [[message.replyTo, message] as const] : []));
  const continuedChoice = inbox.find(message => {
    if (data?.ended || message.kind !== 'choice') return false;
    const result = results.get(message.id);
    if (result) return unread(result);
    if (message.turn !== data?.turn || !message.actions.some(action => action.expectsResult)) return false;
    return message.response?.kind === 'answered' ? data.pendingResultChoices?.includes(message.id) ?? true
      : !message.response && responded.includes(message.id);
  });
  const active = continuedChoice ?? pending[0];
  const gameSnoozed = !continuedChoice && gameReminder.reminder && gameReminder.reminder.item === active?.id;
  const nightTurn = data?.approved && !data.ended && data.phase === 'night' ? data.turn : undefined;
  const reminderKey = `clocktower:${id}${gameNumber ? `:round:${gameNumber}` : ''}:${data?.selfId}:zoom-night`;
  let nightReminderShowing = !continuedChoice && nightTurn !== undefined && dismissedNight !== nightTurn;
  if (nightReminderShowing) {
    try { nightReminderShowing = localStorage.getItem(reminderKey) !== String(nightTurn); } catch { /* Keep the in-memory reminder. */ }
  }
  const dismissNightReminder = useCallback(() => {
    if (nightTurn === undefined) return;
    setDismissedNight(nightTurn);
    try { localStorage.setItem(reminderKey, String(nightTurn)); } catch { /* Dismissed for this visit. */ }
  }, [nightTurn, reminderKey]);
  useEffect(() => {
    if (!nightReminderShowing) return;
    const timer = setTimeout(dismissNightReminder, 10_000);
    return () => clearTimeout(timer);
  }, [dismissNightReminder, nightReminderShowing]);
  const gameShowing = !!active && !gameSnoozed && !nightReminderShowing;
  const opening = openingInstructions(inbox);
  const chatAttention = data && !data.ended ? data.directMessages.filter(message => needsAttention(message, data.selfId)).length : 0;
  const attentionCount = pending.length + chatAttention;
  const needsReply = (sender?: string) => !data?.ended && data?.directMessages?.some(message => message.from.id === sender && message.to.id === data.selfId &&
    message.mode !== 'optional' && !message.response);
  const chatSnoozed = chatReminder.reminder && needsReply(chatReminder.reminder.item.id);
  const chatShowing = !!(data?.approved && contact && !nightReminderShowing && !gameShowing && !(chatSnoozed && chatReminder.reminder?.item.id === contact.id));
  const openContact = (player: Contact) => {
    if (chatReminder.reminder?.item.id === player.id) chatReminder.restore();
    else setContact(player);
  };

  if (data?.finalResults) return <RoomFrame><PlayerFinalResults results={data.finalResults} name={data.name} /></RoomFrame>;

  return <RoomFrame phase={data?.ended ? undefined : data?.phase}>
    <nav className="room-tabs" aria-label="Player screens">
      <button type="button" aria-pressed={tab === 'town'} onClick={() => setTab('town')}>Town</button>
      <button type="button" aria-pressed={tab === 'roles'} onClick={() => setTab('roles')}>Roles</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Message History
        {attentionCount > 0 && <span className="message-count" aria-label={`${attentionCount} messages need attention`}>{attentionCount}</span>}
      </button>
    </nav>
    {data?.ended && <p className="room-hint" role="status">This game has ended.</p>}
    {data?.approved && !data.ended && data.phase === 'day' && data.dayVote &&
      <p className="panel town-vote" role="status">Voting on <strong>{data.dayVote.player}</strong></p>}
    {error && <p className="room-error" role="alert">{error.message}</p>}
    {error instanceof RoomError && error.status === 401 && <button type="button" className="button" onClick={() => {
      localStorage.removeItem(tokenKey(id, false));
      window.location.reload();
    }}>Join again</button>}
    {tab === 'town' && <TownRoster room={data} players={players} guesses={guesses} bluffs={bluffs}
      openPlayer={name => setSheet({ kind: 'player', name })} openRole={(name, own) => setSheet(name ? { kind: 'role', name, edit: false } : { kind: 'unknown-role', own })}
      openGameMaster={() => setSheet({ kind: 'info', name: 'Game Master',
        summary: 'The Game Master, also called the Storyteller, runs the game. They assign roles, guide each phase, send private information, and resolve what happens. Tap their name in Town to send them a private message.' })}
      openStoryteller={() => openContact(data?.gameMaster ?? storyteller)} />}
    {tab === 'roles' && <RoleReference openRole={name => setSheet({ kind: 'role', name, edit: true })}
      openCategory={(name, summary) => setSheet({ kind: 'info', name, summary })}
      guesses={guesses} known={known} players={playerNames} hideExcluded={deductions.hideExcluded} setHideExcluded={deductions.setHideExcluded} />}
    {tab === 'history' && <div className="player-history">
      {data?.approved && <ConversationList room={data} open={openContact} />}
      <MessageHistory room={data} />
      <SavedPlayerEntries drafts={deductions.drafts} sent={deductions.sent.filter(entry => !liveEntries.some(live => live.id === entry.id))} />
    </div>}
    {data && active && <MessagePrompt key={active.id} message={active} room={data} auth={{ id, token }} opening={opening} showing={gameShowing} entries={deductions}
      continuing={!!continuedChoice} result={results.get(active.id)} snooze={() => gameReminder.snooze(active.id)}
      onResponse={messageId => setResponded(current => [...current, messageId])} />}
    {data?.approved && contact && <Conversation key={contact.id} room={data} auth={{ id, token }} contact={contact} showing={chatShowing} entries={deductions}
      close={() => setContact(undefined)} snooze={needsReply(contact.id) ? () => chatReminder.snooze(contact) : undefined} />}
    {sheet && <PlayerDialog key={sheet.kind} title={sheet.kind === 'unknown-role' ? 'Unknown' : sheet.kind === 'role' ? roleName(sheet.name) : ownSheet ? `${sheet.name} (You)` : sheet.name}
      close={() => setSheet(sheet.kind === 'role' && sheet.returnToPlayer ? { kind: 'player', name: sheet.returnToPlayer } : undefined)}
      showing={!nightReminderShowing && !gameShowing && !chatShowing}>
      {sheet.kind === 'info' && <p>{sheet.summary}</p>}
      {sheet.kind === 'unknown-role' && <p>{sheet.own
        ? data?.approved ? 'Waiting for the storyteller to assign your role.' : 'Waiting for storyteller approval.'
        : 'Click on the player’s name to assign a possible role.'}</p>}
      {sheet.kind === 'role' && <>
        <RoleDetails role={sheet.name} opening={sheet.name === data?.role ? opening : undefined}
          alignment={sheet.name === data?.role ? data.alignment : undefined} />
        {sheet.edit && deductions.ready && !known.includes(sheet.name) && <RoleGuessEditor role={sheet.name} guess={guesses[sheet.name]}
          players={playerNames.filter(name => canAssignTo(sheet.name, name, data?.name))} changePresence={changePresence} changeAssignment={changeAssignment} />}
      </>}
      {sheet.kind === 'player' && <>
        {deductions.ready && <PlayerGuessControls player={sheet.name} own={ownSheet} knownTraits={ownSheet ? knownTraits : []} confirmed={known}
          guesses={guesses} changeAssignment={changeAssignment} openTrait={name => setSheet({ kind: 'role', name, edit: false, returnToPlayer: sheet.name })} />}
        {sheetContact && !data?.ended && <div className="dialog-actions"><button className="button" type="button" onClick={() => {
          setSheet(undefined);
          openContact(sheetContact);
        }}>Message {sheetContact.name}</button></div>}
        {deductions.ready && <div className="player-notes">
          <label>Private notes
            <textarea rows={3} placeholder="Add a note…" value={deductions.noteFor(sheet.name)}
              onChange={event => deductions.setNote(sheet.name, event.target.value)} />
          </label>
          <small>{deductions.savedOnDevice ? 'Saved on this device.' : 'Kept until you reload this page.'}</small>
        </div>}
      </>}
    </PlayerDialog>}
    {nightReminderShowing && <PlayerDialog title="Night has begun" close={dismissNightReminder} closeLabel="Got it">
      <p>Mute your microphone and turn off your camera in Zoom.</p>
    </PlayerDialog>}
    {(gameSnoozed || chatSnoozed) && <div className="message-reminders">
      {gameSnoozed && gameReminder.reminder && <MessageReminder title="Game message pending" timer={gameReminder.reminder}
        restore={gameReminder.restore} />}
      {chatSnoozed && chatReminder.reminder && <MessageReminder title="Storyteller message pending" timer={chatReminder.reminder}
        restore={chatReminder.restore} />}
    </div>}
  </RoomFrame>;
}

function GmView({ id, token }: { id: string; token: string }) {
  const { data, error } = useRoom<GmRoom>(`/${id}/gm`, token);
  const [initial, setInitial] = useState<GmRoom>();
  const handoffKey = `clocktower:${id}:new-game`;
  const [handoff, setHandoff] = useState<{ nextId: string; gameNumber: number }>(() => {
    try {
      const stored = sessionStorage.getItem(handoffKey);
      return stored ? /^[\w-]{16}$/.test(stored) ? { nextId: stored, gameNumber: 0 } : JSON.parse(stored) : undefined;
    } catch { return undefined; }
  });
  const [handoffError, setHandoffError] = useState('');
  useEffect(() => {
    if (!handoff) return;
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    const endOldGame = async () => {
      try {
        await roomRequest(`/${id}/end`, token, { gameNumber: handoff.gameNumber });
        if (!active) return;
        try { sessionStorage.removeItem(handoffKey); } catch { /* The transition can finish without session storage. */ }
        localStorage.removeItem(tokenKey(id, true));
        window.location.replace(`${roomPath(handoff.nextId)}?gm=1`);
      } catch (failure) {
        if (!active) return;
        if (failure instanceof RoomError && failure.status >= 400 && failure.status < 500) {
          setHandoffError('The new room is ready, but the old room could not be ended.');
        } else {
          setHandoffError('Reconnecting to finish the move to the new game…');
          retry = setTimeout(endOldGame, 1500);
        }
      }
    };
    void endOldGame();
    return () => { active = false; clearTimeout(retry); };
  }, [handoff, handoffKey, id, token]);
  if (handoff) return <RoomFrame><section className="panel room-entry">
    <h1>Starting a new game</h1>
    <p role="status">{handoffError || 'Ending the old game and opening the new room…'}</p>
    {handoffError === 'The new room is ready, but the old room could not be ended.' &&
      <a href={`${roomPath(handoff.nextId)}?gm=1`}>Open the new game</a>}
  </section></RoomFrame>;
  if (data && (!initial || (initial.gameNumber ?? 0) !== (data.gameNumber ?? 0))) setInitial(data);
  if (data && initial && !(error instanceof RoomError && error.status === 401)) return <Game key={data.gameNumber ?? 0} online={{ credentials: { id, token }, initial, room: data,
    connectionError: error?.message, startHandoff: next => {
      const move = { nextId: next, gameNumber: data.gameNumber ?? 0 };
      try { sessionStorage.setItem(handoffKey, JSON.stringify(move)); } catch { /* Retries can continue for this visit. */ }
      setHandoff(move);
    } }} />;
  return <RoomFrame><p className="empty-state">{error?.message || 'Loading the storyteller console…'}</p>
    {error && <button className="button" type="button" onClick={() => { localStorage.removeItem(tokenKey(id, true)); window.location.reload(); }}>Sign in again</button>}
  </RoomFrame>;
}

export function RoomApp({ id, gm }: { id: string; gm: boolean }) {
  const lastNameKey = `clocktower:${id}:last-player-name`;
  const [token, setToken] = useState(() => localStorage.getItem(tokenKey(id, gm)) || '');
  const [entry, setEntry] = useState(() => gm ? '' : localStorage.getItem(lastNameKey) || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await roomRequest<{ token: string }>(`/${id}/${gm ? 'signin' : 'join'}`, undefined, gm ? { password: entry } : { name: entry.trim() });
      localStorage.setItem(tokenKey(id, gm), result.token);
      if (!gm) localStorage.setItem(lastNameKey, entry.trim());
      setToken(result.token);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to join this room.');
    } finally {
      setBusy(false);
    }
  };
  if (token) return gm ? <GmView id={id} token={token} /> : <PlayerView id={id} token={token} />;
  return <RoomFrame>
    <section className="panel room-entry">
      <h1>{gm ? 'Storyteller sign-in' : 'Join the town'}</h1>
      <p>{gm ? 'Enter the password created for this game.' : 'Enter your real name so the GM can recognize you and assign your role.'}</p>
      <form onSubmit={submit}>
        <label>{gm ? 'GM password' : 'Your real name'}
          <input required type={gm ? 'password' : 'text'} autoComplete={gm ? 'current-password' : 'name'}
            autoCapitalize={gm ? 'none' : 'words'} spellCheck={false}
            maxLength={gm ? 128 : 60} value={entry} onChange={event => setEntry(event.target.value)} />
        </label>
        <button className="button button-accent" disabled={busy}>{gm ? 'Sign in' : 'Join game'}</button>
        {error && <p className="room-error" role="alert">{error}</p>}
      </form>
      <a href={`${roomPath(id)}${gm ? '' : '?gm=1'}`}>{gm ? 'Join as a player' : 'Storyteller sign-in'}</a>
    </section>
  </RoomFrame>;
}
