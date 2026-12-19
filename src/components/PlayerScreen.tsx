import { FunctionComponent, useState } from 'react';
import { Character, characterGroups, Trait } from '../entities/characters';
import { Seat } from '../rooms/api';
import { CharacterRecord } from './CharacterRecord';
import { playerNameKey } from './PlayerAssignment';
import { PlayerReference, RosterManagement } from './PlayerReference';
import { TraitRecord } from './TraitRecord';

interface Props {
  characters: Character[];
  traits: Trait[];
  seats?: Seat[];
  updateCharacter: (index: number, character: Character) => void;
  management?: RosterManagement;
  initialView?: 'characters' | 'reference';
}

export const PlayerScreen: FunctionComponent<Props> = ({ characters, traits, updateCharacter, seats, management, initialView = 'characters' }) => {
  const [view, setView] = useState(initialView);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'assigned' | 'unused'>('all');
  const [editingIndex, setEditingIndex] = useState<number>();
  const showShareUnused = !seats;
  const pending = seats?.filter(seat => !seat.approved).length ?? 0;
  const assignedNames = seats ? new Set(characters.flatMap(character => character.player ? [playerNameKey(character.player)] : [])) : undefined;
  const search = query.trim().toLocaleLowerCase();
  const visible = characters.map((character, index) => ({ character, index })).filter(({ character, index }) => {
    if (index === editingIndex) return true;
    if (filter === 'assigned' && character.unused) return false;
    if (filter === 'unused' && !character.unused) return false;
    return !search || `${character.role} ${character.player ?? ''}`.toLocaleLowerCase().includes(search);
  });

  return (
    <section className="panel roster" aria-labelledby="roster-title" data-share-unused={showShareUnused}>
      <div className="panel-heading roster-heading">
        <div>
          <h2 id="roster-title">Characters</h2>
          <p>{view === 'reference' ? 'Manage players, roles, and phone access.' :
            seats ? 'Assign roles using the names players entered when they joined.' : 'Assign players, mark deaths, and choose three unused bluff roles.'}</p>
        </div>
        <input className="search-input" aria-label="Find a role or player" type="search" placeholder="Find a role or player" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <div className="roster-tools roster-view-tools">
        <div className="segmented" role="group" aria-label="Roster view">
          <button type="button" aria-pressed={view === 'reference'} onClick={() => setView('reference')}>Player Reference
            {pending > 0 && <span className="message-count" aria-label={`${pending} awaiting approval`}>{pending}</span>}
          </button>
          <button type="button" aria-pressed={view === 'characters'} onClick={() => setView('characters')}>Characters</button>
        </div>
      </div>
      {view === 'reference' ? <PlayerReference characters={characters} traits={traits} seats={seats} search={search}
        updateCharacter={updateCharacter} management={management} /> : <>
      <div className="roster-tools">
        <div className="segmented" role="group" aria-label="Filter characters">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</button>
          <button type="button" aria-pressed={filter === 'assigned'} onClick={() => setFilter('assigned')}>Assigned</button>
          <button type="button" aria-pressed={filter === 'unused'} onClick={() => setFilter('unused')}>Unused</button>
        </div>
        <span>{visible.length} of {characters.length} roles</span>
      </div>
      <div className="roster-columns" aria-hidden="true">
        <span>Draw</span><span>Character</span><span>Player</span><span>Killed</span><span>Final vote</span>{showShareUnused && <span>Share unused</span>}
      </div>
      {characterGroups.map(({ type, label }) => {
        const rows = visible.filter(({ character }) => character.type === type);
        if (!rows.length) return null;
        return (
          <section key={type} className="character-group" data-alignment={type} aria-label={label}>
            <h3><span className="alignment-dot" aria-hidden="true" />{label}<span className="group-count">{rows.length}</span></h3>
            {rows.map(({ character, index }) => (
              <CharacterRecord key={index} character={character} update={updated => updateCharacter(index, updated)}
                seats={seats}
                assignedNames={management && !character.player ? undefined : assignedNames}
                assignPlayer={seats && management ? name => management.changeRole(name, index) : undefined}
                showShareUnused={showShareUnused}
                voteEligible={management?.playerStates?.find(player => character.player && playerNameKey(player.name) === playerNameKey(character.player))?.publicDead}
                onPlayerFocusChange={focused => setEditingIndex(current => focused ? index : current === index ? undefined : current)}
                traits={character.player ? traits.filter(trait => trait.player && playerNameKey(trait.player) === playerNameKey(character.player!)).map(trait => trait.role) : []} />
            ))}
          </section>
        );
      })}
      {!visible.length && <p className="empty-state">No characters match these filters.</p>}
      </>}
    </section>
  );
};

export const TraitPanel: FunctionComponent<{
  traits: Trait[]; players: Character[]; seats?: Seat[]; updateTrait: (index: number, trait: Trait) => void;
}> = ({ traits, players, seats, updateTrait }) => {
  const playerRoles = new Map<string, string>();
  for (const { player, role } of players) {
    if (player) playerRoles.set(playerNameKey(player), role);
  }
  return <section className="panel traits" aria-labelledby="traits-title">
    <div className="panel-heading">
      <div><h2 id="traits-title">Traits</h2><p>Assign traits to players by name.</p></div>
      <span className="panel-count" aria-label={`${traits.filter(trait => trait.player).length} assigned traits`}>{traits.filter(trait => trait.player).length}/{traits.length}</span>
    </div>
    {traits.map((trait, index) => <TraitRecord key={index} trait={trait} seats={seats} playerRoles={playerRoles} update={updated => updateTrait(index, updated)} />)}
  </section>;
};
