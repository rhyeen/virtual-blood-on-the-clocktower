import { Character } from '../entities/characters';

export const MAX_BLUFF_ROLES = 3;

interface Props {
  choices: { character: Character; index: number }[];
  selectedCount: number;
  villain?: string;
  sharedRoom: boolean;
  openingLive: boolean;
  onChange: (index: number, checked: boolean) => void;
}

export function BluffRoles({ choices, selectedCount, villain, sharedRoom, openingLive, onChange }: Props) {
  return (
    <section className="panel bluff-panel" aria-labelledby="bluffs-title">
      <div className="panel-heading">
        <div>
          <h2 id="bluffs-title">Villain bluffs</h2>
          <p>{sharedRoom ? 'Choose up to three unused good roles.' : 'Choose three unused good roles.'} {villain
            ? sharedRoom
              ? openingLive ? `${villain} receives the current list in their private inbox.` : `${villain} will receive the list privately when opening begins.`
              : `The list appears in ${villain}’s opening message.`
            : 'Assign a Villain on Players to give these roles a recipient.'}</p>
        </div>
        <span className="panel-count" aria-label={`${selectedCount} of ${MAX_BLUFF_ROLES} bluff roles selected`}>{selectedCount}/{MAX_BLUFF_ROLES}</span>
      </div>
      {choices.length ? <div className="bluff-choices" role="group" aria-label="Unused good roles">
        {choices.map(({ character, index }) => <label className="bluff-choice" key={index}>
          <input type="checkbox" checked={character.sharedWithVillainIfUnused}
            disabled={!character.sharedWithVillainIfUnused && selectedCount >= MAX_BLUFF_ROLES}
            onChange={event => onChange(index, event.target.checked)} />
          <span>{character.role}</span>
        </label>)}
      </div> : <p className="empty-state">No unused good roles are available.</p>}
    </section>
  );
}
