import { useId, useState } from 'react';
import { Character, characterGroups, Trait } from '../entities/characters';
import { Seat } from '../rooms/api';
import { PlayerDialog } from '../rooms/PlayerDialog';
import { CharacterStance, CharacterStatus } from './CharacterRecord';
import { playerNameKey } from './PlayerAssignment';
import { RosterDetailsButton } from './RosterDetailsButton';

export type RosterPlayer = { name: string; seat?: Seat; character?: Character };

export type RosterManagement = {
  changeRole: (name: string, index?: number) => void;
  remove: (player: RosterPlayer) => void;
  approve?: (seat: Seat) => Promise<void>;
  message?: (seat: Seat) => void;
  removingId?: string;
};

function ReferenceRow({ player, characters, traits, management, updateCharacter, confirmRemove }: {
  player: RosterPlayer; characters: Character[]; traits: string[]; management?: RosterManagement;
  updateCharacter: (index: number, character: Character) => void; confirmRemove: () => void;
}) {
  const { name, seat, character } = player;
  const referenceId = useId();
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState('');
  const assignedIndex = character ? characters.indexOf(character) : -1;
  const removing = !!seat && management?.removingId === seat.id;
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

  return <li data-alignment={character?.type} data-killed={character?.killed}>
    <div className="reference-player">
      <RosterDetailsButton id={referenceId} role={character?.role ?? ''} player={name} traits={traits} className="character-name" />
      {management?.approve && <span className="reference-phone">{seat ? seat.approved ? 'Phone approved' : 'Waiting for approval' : 'No phone connected'}</span>}
      {!!traits.length && <span className="row-traits">Traits · {traits.join(', ')}</span>}
    </div>
    <div className="reference-fields">
      {management ? <label>Role<select aria-label={`${name} role`} value={assignedIndex === -1 ? '' : assignedIndex} disabled={removing} onChange={event =>
        management.changeRole(name, event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="" disabled={!seat && !!character}>Unassigned</option>
        {characterGroups.map(({ type, label }) => <optgroup key={type} label={label}>
          {characters.map((entry, index) => entry.type === type && <option key={index} value={index} disabled={!!entry.player && index !== assignedIndex}>
            {entry.role}{entry.player && index !== assignedIndex ? ` · ${entry.player}` : ''}
          </option>)}
        </optgroup>)}
      </select></label> : <span className="reference-role">{character?.role ?? 'Unassigned'}</span>}
      {character && <CharacterStance character={character} label={`${name} stance`} update={update} />}
    </div>
    <div className="reference-actions">
      {character && <div className="reference-status-fields"><CharacterStatus character={character} update={update} describedBy={referenceId} /></div>}
      {management && <div className="reference-buttons">
        {seat && !seat.approved && <button type="button" className="button button-accent" aria-label={`Approve ${name}`} disabled={approving || removing}
          onClick={() => void approve()}>{approving ? 'Approving…' : 'Approve'}</button>}
        {seat?.approved && <button type="button" className="button" aria-label={`Message ${name}`} disabled={removing} onClick={() => management.message?.(seat)}>Message</button>}
        <button type="button" className="button" aria-label={`Remove ${name}`} disabled={approving || !!management.removingId}
          onClick={confirmRemove}>{removing ? 'Removing…' : 'Remove'}</button>
      </div>}
      {error && <p className="room-error" role="alert">{error}</p>}
    </div>
  </li>;
}

export function PlayerReference({ characters, traits, seats, search, updateCharacter, management }: {
  characters: Character[]; traits: Trait[]; seats?: Seat[]; search: string;
  updateCharacter: (index: number, character: Character) => void; management?: RosterManagement;
}) {
  const [confirmation, setConfirmation] = useState<RosterPlayer>();
  const roster = new Map<string, RosterPlayer>();
  for (const character of characters) {
    const name = character.player?.trim();
    if (name) roster.set(playerNameKey(name), { name, character });
  }
  for (const seat of seats ?? []) {
    const key = playerNameKey(seat.name);
    roster.set(key, { ...roster.get(key), name: seat.name, seat });
  }
  const visible = Array.from(roster.entries()).filter(([, player]) =>
    `${player.name} ${player.character?.role ?? ''}`.toLocaleLowerCase().includes(search));

  return <>
    {visible.length ? <ul className="reference-list" aria-label="Player Reference">
      {visible.map(([key, player]) => <ReferenceRow key={key} player={player} characters={characters}
        traits={traits.filter(trait => trait.player && playerNameKey(trait.player) === key).map(trait => trait.role)}
        updateCharacter={updateCharacter} management={management} confirmRemove={() => setConfirmation(player)} />)}
    </ul> : <p className="empty-state">{search ? 'No players match this search.' : 'Players appear here when they join or are assigned a role.'}</p>}
    {confirmation && <PlayerDialog title={`Remove ${confirmation.name}?`} close={() => setConfirmation(undefined)} closeLabel="Cancel">
      <p>Are you sure you want to remove this person? They will be permanently removed from the game.</p>
      <div className="dialog-actions"><button type="button" className="button button-danger" onClick={() => {
        management?.remove(confirmation);
        setConfirmation(undefined);
      }}>Remove player</button></div>
    </PlayerDialog>}
  </>;
}
