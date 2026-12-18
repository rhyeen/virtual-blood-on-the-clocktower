import { FormEvent, useState } from 'react';
import { Credentials, GmRoom, phaseTitle, Phase, Publication, roomPath, roomRequest, Seat, storyteller, tokenKey } from './api';
import { PlayerDialog } from './PlayerDialog';

export function CreateRoom({ snapshot, roster, delivery, close }: Pick<Publication, 'snapshot' | 'roster' | 'delivery'> & { close: () => void }) {
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await roomRequest<Credentials>('', undefined, { password, gameMasterName: name.trim(), snapshot, roster, delivery });
      localStorage.setItem(tokenKey(result.id, true), result.token);
      window.location.assign(`${roomPath(result.id)}?gm=1`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to create the game room.');
      setBusy(false);
    }
  };
  return <section className="panel create-room" aria-labelledby="create-room-title">
    <div className="panel-heading"><div><h2 id="create-room-title">Create a shared game</h2><p>Choose the name players will see in Town and a password for the GM console.</p></div>
      <button type="button" className="button" onClick={close}>Close</button>
    </div>
    <form onSubmit={create} className="session-controls">
      <label>Game Master name <input required maxLength={60} autoComplete="nickname" value={name} onChange={event => setName(event.target.value)} /></label>
      <label>GM password <input type="password" autoComplete="new-password" minLength={4} maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} /></label>
      <button className="button button-accent" disabled={busy || !name.trim()}>Create game</button>
      {error && <p className="room-error" role="alert">{error}</p>}
    </form>
  </section>;
}

export function GmRoomPanel({ auth, room, phase, error, connected, removing, onRemove, onMessage }: {
  auth: Credentials; room: GmRoom; phase: Phase; error?: string; connected: boolean; removing?: Seat; onRemove: (seat: Seat) => void;
  onMessage: (seat: Seat) => void;
}) {
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Seat>();
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const lanAddress = loopback ? room.networkAddresses?.[0] : undefined;
  const origin = lanAddress ? `${window.location.protocol}//${lanAddress}${window.location.port ? `:${window.location.port}` : ''}` : window.location.origin;
  const link = `${origin}${roomPath(auth.id)}`;
  const gmName = room.gameMaster?.name ?? storyteller.name;
  const run = async (action: 'profile' | 'seat', body: unknown, success: string) => {
    setBusy(true);
    setStatus(undefined);
    try {
      await roomRequest(`/${auth.id}/${action}`, auth.token, body);
      setStatus({ text: success });
    } catch (failure) {
      setStatus({ text: failure instanceof Error ? failure.message : 'Unable to update the game room.', error: true });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setStatus({ text: 'Player link copied.' });
    } catch {
      setStatus({ text: 'Select the player link to copy it.' });
    }
  };
  return <section className="panel room-manager" aria-labelledby="room-manager-title">
    <div className="panel-heading"><div><h2 id="room-manager-title">Game room</h2><p>{phaseTitle(phase)} · {connected ? 'Synced' : 'Connecting'}</p></div></div>
    <div className="session-controls">
      {error && <p className="room-error" role="alert">{error}</p>}
      <form className="gm-name-form" key={gmName} onSubmit={event => {
        event.preventDefault();
        const name = new FormData(event.currentTarget).get('name')?.toString().trim();
        if (name !== gmName) void run('profile', { name }, 'Game Master name saved.');
      }}>
        <label>Game Master name<input name="name" autoComplete="nickname" defaultValue={gmName} maxLength={60} required /></label>
        <button className="button" disabled={busy}>Save name</button>
      </form>
      <label>Player invite link<input aria-label="Player invite link" value={link} readOnly onFocus={event => event.target.select()} /></label>
      <div className="session-buttons"><button type="button" className="button" onClick={copy}>Copy link</button><a className="button" href={link} target="_blank" rel="noreferrer">Player view</a></div>
      {loopback && <p className="room-hint">Phones on the same Wi-Fi can use your computer’s network address. Remote players need a hosted game URL.</p>}
      <h3>Phone connections</h3>
      {!room.seats.length && <p className="room-hint">Players appear in the roster dropdowns under the real names they enter. Approve each phone before sharing private roles.</p>}
      {!!room.seats.length && <ul className="seat-list">{room.seats.map(seat => <li key={seat.id}>
        <span><button className="player-name-button" type="button" onClick={() => onMessage(seat)}>{seat.name}</button>
          <small>{seat.approved ? 'Approved' : 'Waiting for approval'}</small></span>
        <div className="seat-actions">
          {!seat.approved && <button type="button" className="button" aria-label={`Approve ${seat.name}`} disabled={busy} onClick={() => void run('seat', { id: seat.id, mode: 'approve' }, 'Phone approved.')}>Approve</button>}
          <button type="button" className="button" aria-label={`Remove ${seat.name}`} disabled={busy || !!removing}
            onClick={() => setConfirmation(seat)}>Remove</button>
        </div>
      </li>)}</ul>}
      {status && <p className="save-feedback" role={status.error ? 'alert' : 'status'}>{status.text}</p>}
      {removing && !error && <p className="save-feedback" role="status">Removing {removing.name}…</p>}
    </div>
    {confirmation && <PlayerDialog title={`Remove ${confirmation.name}?`} close={() => setConfirmation(undefined)} closeLabel="Cancel">
      <p>Are you sure you want to remove this person? They will be permanently removed from the game.</p>
      <div className="dialog-actions"><button type="button" className="button button-danger" onClick={() => {
        onRemove(confirmation);
        setConfirmation(undefined);
      }}>Remove player</button></div>
    </PlayerDialog>}
  </section>;
}
