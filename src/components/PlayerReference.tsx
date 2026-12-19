import { useId, useState } from 'react';
import { Character, characterGroups, Trait } from '../entities/characters';
import type { PlayerState } from '../engine/players';
import { Seat } from '../rooms/api';
import { PlayerDialog } from '../rooms/PlayerDialog';
import { SendBluffsButton } from './BluffRoles';
import { CharacterStance, CharacterStatus } from './CharacterRecord';
import { playerNameKey } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

export type RosterPlayer = { name: string; seat?: Seat; character?: Character; state?: PlayerState };

export type RosterManagement = {
  changeRole: (name: string, index?: number) => void;
  remove: (player: RosterPlayer) => void;
  approve?: (seat: Seat) => Promise<void>;
  replacePhone?: (seat: Seat) => Promise<void>;
  message?: (seat: Seat) => void;
  bluffs?: { disabled: boolean; send: (seat: Seat) => Promise<void> };
  removingId?: string;
  playerStates?: PlayerState[];
  updateStatus?: (id: string, killed: boolean, finalVoteUsed: boolean) => void;
};

function ReferenceRow({ player, characters, traits, management, updateCharacter, confirmRemove, confirmReplace }: {
  player: RosterPlayer; characters: Character[]; traits: string[]; management?: RosterManagement;
  updateCharacter: (index: number, character: Character) => void; confirmRemove: () => void; confirmReplace: () => void;
}) {
  const { name, seat, character, state } = player;
  const referenceId = useId();
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const assignedIndex = character ? characters.indexOf(character) : -1;
  const removing = !!seat && management?.removingId === seat.id;
  const bluffs = character?.type === 'villain' && management?.bluffs;
  const approve = async () => {
    if (!seat || !management?.approve || approving) return;
    setApproving(true);
    setError('');
    try { await management.approve(seat); } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to approve this phone.');
    } finally {
      setApproving(false);
    }
  };
  const update = (next: Character) => updateCharacter(assignedIndex, next);
  const status = character ?? (state && new Character('', true, 'townsfolk'));
  if (status && state && !character) {
    status.killed = state.dead;
    status.finalVoteUsed = state.finalVoteUsed;
  }

  return <li aria-label={name} data-alignment={character?.type} data-killed={status?.killed}>
    <div className="reference-player">
      <RosterDetailsButton id={referenceId} role={character?.role ?? ''} player={name} traits={traits} className="character-name"
        renderActions={management && (close => <div className="dialog-actions roster-dialog-actions">
          {seat?.approved && management.message && <button type="button" className="button" aria-label={`Message ${name}`} disabled={removing}
            onClick={() => { close(); management.message?.(seat); }}>Message</button>}
          {seat && !seat.awaitingPhone && management.replacePhone && <button type="button" className="button" aria-label={`Replace phone for ${name}`}
            disabled={approving || removing} onClick={confirmReplace}>Replace phone</button>}
          <button type="button" className="button button-danger" aria-label={`Remove ${name}`} disabled={approving || !!management.removingId}
            onClick={confirmRemove}>{removing ? 'Removing…' : 'Remove'}</button>
        </div>)} />
      {management?.approve && <span className="reference-phone">{seat ? seat.approved ? 'Phone approved'
        : seat.awaitingPhone ? 'Waiting for new phone' : 'Waiting for approval' : 'No phone connected'}</span>}
      {!!traits.length && <span className="row-traits">Traits · {traits.join(', ')}</span>}
      {state?.publicDead && !state.dead && <span className="reference-phone">Publicly dead · Secretly alive</span>}
    </div>
    <div className="reference-fields">
      {management ? <label>Role<select aria-label={`${name} role`} value={assignedIndex === -1 ? '' : assignedIndex} disabled={removing} onChange={event =>
        management.changeRole(name, event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="" disabled={!seat && !state && !!character}>Unassigned</option>
        {characterGroups.map(({ type, label }) => <optgroup key={type} label={label}>
          {characters.map((entry, index) => entry.type === type && <option key={index} value={index} disabled={!!entry.player && index !== assignedIndex}>
            {entry.role}{entry.player && index !== assignedIndex ? ` · ${entry.player}` : ''}
          </option>)}
        </optgroup>)}
      </select></label> : <span className="reference-role">{character?.role ?? 'Unassigned'}</span>}
      {character && <CharacterStance character={character} label={`${name} stance`} update={update} />}
    </div>
    <div className="reference-actions">
      {status && <div className="reference-status-fields"><CharacterStatus character={status} voteEligible={state?.publicDead} update={next => {
        if (state && management?.updateStatus) management.updateStatus(state.id, next.killed, next.finalVoteUsed);
        else if (character) update(next);
      }} describedBy={referenceId} /></div>}
      {seat && !seat.approved && !seat.awaitingPhone && management?.approve &&
        <button type="button" className="button button-accent reference-approve" aria-label={`Approve ${name}`} disabled={approving || removing}
          onClick={() => void approve()}>{approving ? 'Approving…' : 'Approve'}</button>}
      {seat?.approved && bluffs && <SendBluffsButton recipient={name} disabled={removing || bluffs.disabled} send={() => bluffs.send(seat)} />}
      {error && <p className="room-error" role="alert">{error}</p>}
    </div>
  </li>;
}

export function PlayerReference({ characters, traits, seats, search, updateCharacter, management }: {
  characters: Character[]; traits: Trait[]; seats?: Seat[]; search: string;
  updateCharacter: (index: number, character: Character) => void; management?: RosterManagement;
}) {
  const [confirmation, setConfirmation] = useState<RosterPlayer>();
  const [replacement, setReplacement] = useState<Seat>();
  const [replacing, setReplacing] = useState(false);
  const [replaceError, setReplaceError] = useState('');
  const replace = async () => {
    if (!replacement || !management?.replacePhone || replacing) return;
    setReplacing(true);
    setReplaceError('');
    try {
      await management.replacePhone(replacement);
      setReplacement(undefined);
    } catch (failure) {
      setReplaceError(failure instanceof Error ? failure.message : 'Unable to replace the phone.');
    } finally {
      setReplacing(false);
    }
  };
  const roster = new Map<string, RosterPlayer>();
  for (const state of management?.playerStates ?? []) roster.set(playerNameKey(state.name), { name: state.name, state });
  for (const character of characters) {
    const name = character.player?.trim();
    if (name) roster.set(playerNameKey(name), { ...roster.get(playerNameKey(name)), name, character });
  }
  for (const seat of seats ?? []) {
    const key = playerNameKey(seat.name);
    roster.set(key, { ...roster.get(key), name: seat.name, seat });
  }
  const visible = Array.from(roster.entries()).filter(([, player]) =>
    `${player.name} ${player.character?.role ?? ''}`.toLocaleLowerCase().includes(search));

  return <>
    {visible.length ? <ul className="reference-list" aria-label="Player Reference">
      {visible.map(([key, player]) => <ReferenceRow key={player.state?.id ?? key} player={player} characters={characters}
        traits={traits.filter(trait => trait.player && playerNameKey(trait.player) === key).map(trait => trait.role)}
        updateCharacter={updateCharacter} management={management} confirmRemove={() => setConfirmation(player)} confirmReplace={() => {
          setReplaceError('');
          setReplacement(player.seat);
        }} />)}
    </ul> : <p className="empty-state">{search ? 'No players match this search.' : 'Players appear here when they join or are assigned a role.'}</p>}
    {confirmation && <PlayerDialog title={`Remove ${confirmation.name}?`} close={() => setConfirmation(undefined)} closeLabel="Cancel">
      <p>Are you sure you want to remove this person? They will be permanently removed from the game.</p>
      <div className="dialog-actions"><button type="button" className="button button-danger" onClick={() => {
        management?.remove(confirmation);
        setConfirmation(undefined);
      }}>Remove player</button></div>
    </PlayerDialog>}
    {replacement && <PlayerDialog title={`Replace phone for ${replacement.name}?`} close={replacing ? undefined : () => setReplacement(undefined)} closeLabel="Cancel">
      <p>The old phone will disconnect. Ask {replacement.name} to rejoin with the same name, then approve their new phone.</p>
      {replaceError && <p className="room-error" role="alert">{replaceError}</p>}
      <div className="dialog-actions"><button type="button" className="button button-accent" disabled={replacing}
        onClick={() => void replace()}>{replacing ? 'Disconnecting…' : 'Replace phone'}</button></div>
    </PlayerDialog>}
  </>;
}
