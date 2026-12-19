import { FormEvent, useState } from 'react';
import { Credentials, GmRoom, phaseTitle, Phase, Publication, roomPath, roomRequest, storyteller, tokenKey } from './api';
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

export function GmRoomSettings({ auth, room, phase, error, connected, settled, close, startHandoff }: {
  auth: Credentials; room: GmRoom; phase: Phase; error?: string; connected: boolean; settled: boolean; close: () => void;
  startHandoff?: (nextId: string) => void;
}) {
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [startingNew, setStartingNew] = useState(false);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const lanAddress = loopback ? room.networkAddresses?.[0] : undefined;
  const origin = lanAddress ? `${window.location.protocol}//${lanAddress}${window.location.port ? `:${window.location.port}` : ''}` : window.location.origin;
  const link = `${origin}${roomPath(auth.id)}`;
  const gmName = room.gameMaster?.name ?? storyteller.name;
  const saveName = async (name: string | undefined) => {
    setBusy(true);
    setStatus(undefined);
    try {
      await roomRequest(`/${auth.id}/profile`, auth.token, { name });
      setStatus({ text: 'Game Master name saved.' });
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
  if (startingNew && startHandoff) return <NewGameDialog gameMasterName={gmName} settled={settled}
    close={() => setStartingNew(false)} startHandoff={startHandoff} />;
  return <PlayerDialog key="settings" title="Game room" close={close}>
    <div className="room-manager room-settings">
      <p className="room-hint">{phaseTitle(phase)} · {connected ? 'Synced' : 'Connecting'}</p>
      {error && <p className="room-error" role="alert">{error}</p>}
      <form className="gm-name-form" key={gmName} onSubmit={event => {
        event.preventDefault();
        const name = new FormData(event.currentTarget).get('name')?.toString().trim();
        if (name !== gmName) void saveName(name);
      }}>
        <label>Game Master name<input name="name" autoComplete="nickname" defaultValue={gmName} maxLength={60} required /></label>
        <button className="button" disabled={busy}>Save name</button>
      </form>
      <label>Player invite link<input aria-label="Player invite link" value={link} readOnly onFocus={event => event.target.select()} /></label>
      <div className="session-buttons"><button type="button" className="button" onClick={copy}>Copy link</button><a className="button" href={link} target="_blank" rel="noreferrer">Player view</a></div>
      {loopback && <p className="room-hint">Phones on the same Wi-Fi can use your computer’s network address. Remote players need a hosted game URL.</p>}
      {status && <p className="save-feedback" role={status.error ? 'alert' : 'status'}>{status.text}</p>}
      <div className="room-settings-new-game"><button type="button" className="button button-danger" disabled={!startHandoff || !settled || busy || !!error}
        onClick={() => setStartingNew(true)}>Start a new game</button></div>
    </div>
  </PlayerDialog>;
}

export function NewGameDialog({ gameMasterName, startHandoff, settled, close }: {
  gameMasterName: string; startHandoff: (nextId: string) => void; settled: boolean; close: () => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [newGameError, setNewGameError] = useState('');
  const [creatingGame, setCreatingGame] = useState(false);
  const startNewGame = async (event: FormEvent) => {
    event.preventDefault();
    if (creatingGame || !settled || newPassword.trim().length < 4) return;
    setCreatingGame(true);
    setNewGameError('');
    try {
      const next = await roomRequest<Credentials>('', undefined, { password: newPassword, gameMasterName });
      localStorage.setItem(tokenKey(next.id, true), next.token);
      startHandoff(next.id);
    } catch (failure) {
      setNewGameError(failure instanceof Error ? failure.message : 'Unable to start a new game. Try again.');
      setCreatingGame(false);
    }
  };
  return <PlayerDialog key="new-game" title="Start a new game" close={creatingGame ? undefined : close} closeLabel="Cancel">
    <form className="room-manager room-settings" onSubmit={startNewGame}>
      <p>Are you sure you want to start a new game? You won’t be able to return to this game unless you use its direct link and enter the password.</p>
      <label>New game password<input type="password" autoComplete="new-password" minLength={4} maxLength={128} required
        value={newPassword} onChange={event => setNewPassword(event.target.value)} disabled={creatingGame} /></label>
      {newGameError && <p className="room-error" role="alert">{newGameError}</p>}
      <div className="dialog-actions"><button className="button button-danger" disabled={creatingGame || !settled || newPassword.trim().length < 4}>
        {creatingGame ? 'Starting…' : 'Start new game'}
      </button></div>
    </form>
  </PlayerDialog>;
}
