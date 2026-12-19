import { useEffect, useId, useRef, useState } from 'react';
import { ChangeAssignment, ChangePresence, Confidence, confidenceLevels, Guesses, guessPresence, hiddenTraits, playerAssignments,
  playerKey, presenceLabels, RoleGuess, traitNames } from './deductions';
import { roleName } from './RoleReference';
import { roleReference } from './reference';

function ConfidenceButtons({ label, current, change }: { label: string; current: Confidence; change: (confidence: Confidence) => void }) {
  return <div className="confidence-control">
    <span>Confidence</span>
    <div className="confidence-buttons" role="group" aria-label={label}>
      {confidenceLevels.map(({ value, label: meaning }) => <button key={value} type="button" title={meaning}
        aria-label={`${meaning} (${value})`} aria-pressed={current === value} onClick={() => change(value)}>{value}</button>)}
    </div>
  </div>;
}

export function RoleGuessEditor({ role, guess, players, changePresence, changeAssignment }: {
  role: string; guess?: RoleGuess; players: string[]; changePresence: ChangePresence; changeAssignment: ChangeAssignment;
}) {
  const assignments = guess?.status === 'assigned' ? guess.players : [];
  const available = players.filter(player => !assignments.some(entry => playerKey(entry.player) === playerKey(player)));
  const trait = traitNames.includes(role);
  return <div className="role-guess-editor">
    <label>Your guess<select value={guess?.status ?? 'undecided'} onChange={event => {
      const value = event.target.value;
      if (value.startsWith('player:')) changeAssignment(role, value.slice('player:'.length), {});
      else changePresence(role, value === 'in' || value === 'out' ? guessPresence(value) : undefined);
    }}>
      <option value="out">{presenceLabels.out}</option>
      <option value="in">{presenceLabels.in}</option>
      {!!assignments.length && <option value="assigned" disabled>{assignments.length === 1 ? '1 player assigned' : `${assignments.length} players assigned`}</option>}
      {!!available.length && <optgroup label={assignments.length && !trait ? 'Add another player' : 'Assign to a player'}>
        {available.map(player => <option value={`player:${player}`} key={player}>{player}</option>)}
      </optgroup>}
      <option value="undecided">Undecided</option>
    </select></label>
    {guess && guess.status !== 'assigned' && <ConfidenceButtons label={`Confidence for ${roleName(role)}`} current={guess.confidence}
      change={confidence => changePresence(role, { ...guess, confidence })} />}
    {!!assignments.length && <ul className="role-assignment-list" aria-label="Assigned players">
      {assignments.map(({ player, confidence }) => {
        const current = players.find(name => playerKey(name) === playerKey(player));
        return <li className="guess-section" key={playerKey(player)}>
          <div className="trait-guess-heading">
            <strong>{current ?? `${player} (off roster)`}</strong>
            <button className="button trait-remove" type="button" aria-label={`Remove ${current ?? player}`}
              onClick={() => changeAssignment(role, player, null)}>×</button>
          </div>
          <ConfidenceButtons label={`Confidence for ${current ?? player} as ${roleName(role)}`} current={confidence}
            change={next => changeAssignment(role, player, { confidence: next })} />
        </li>;
      })}
    </ul>}
  </div>;
}

const characterGroups = roleReference.filter(group => group.title !== 'Traits');

export function PlayerGuessControls({ player, own, knownTraits, confirmed, guesses, changeAssignment, openTrait }: {
  player: string; own: boolean; knownTraits: string[]; confirmed: string[]; guesses: Guesses; changeAssignment: ChangeAssignment;
  openTrait: (trait: string) => void;
}) {
  const [addingTrait, setAddingTrait] = useState(false);
  const addTrait = useRef<HTMLButtonElement>(null);
  const traitPicker = useRef<HTMLDivElement>(null);
  const traitsId = useId();
  const assignments = playerAssignments(guesses, player);
  const character = assignments.find(({ role }) => !traitNames.includes(role));
  const traits = assignments.filter(({ role }) => traitNames.includes(role));
  const traitOptions = traitNames.map(name => ({
    name,
    unavailable: traits.some(({ role }) => role === name) ? 'Already added' :
      confirmed.includes(name) ? 'Confirmed for you' :
        own && !hiddenTraits.includes(name) ? 'Revealed to its owner' : undefined,
  }));
  useEffect(() => {
    if (!addingTrait) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !traitPicker.current?.contains(event.target)) setAddingTrait(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [addingTrait]);
  return <div className="player-guess-controls">
    {!own && <div className="guess-section role-guess-field">
      <label>Role guess<select value={character?.role || ''} onChange={event => {
        const next = event.target.value;
        if (next) changeAssignment(next, player, {});
        else if (character) changeAssignment(character.role, player, null);
      }}>
        <option value="">Guess a role</option>
        {characterGroups.map(group => <optgroup label={group.title} key={group.title}>
          {Object.keys(group.roles).filter(role => !confirmed.includes(role)).map(role => <option key={role} value={role}>{roleName(role)}</option>)}
        </optgroup>)}
      </select></label>
      {character && <ConfidenceButtons label={`Confidence for ${player}’s role`} current={character.guess.confidence}
        change={confidence => changeAssignment(character.role, player, { confidence })} />}
    </div>}
    {!!knownTraits.length && <div className="guess-section known-traits"><h3>Known traits</h3>
      <div className="town-role-line">{knownTraits.map(trait => <button className="town-trait-guess" key={trait} type="button" onClick={() => openTrait(trait)}>{trait}</button>)}</div>
    </div>}
    <section className="guess-section trait-guesses" aria-label="Trait guesses">
      <div className="trait-picker" ref={traitPicker} onKeyDown={event => {
        if (event.key === 'Escape' && addingTrait) {
          event.preventDefault();
          setAddingTrait(false);
          addTrait.current?.focus();
        }
      }}>
        <div className="trait-guess-heading">
          <h3>Trait guesses</h3>
          <button ref={addTrait} className="button" type="button" aria-expanded={addingTrait}
            aria-controls={addingTrait ? traitsId : undefined} onClick={() => setAddingTrait(current => !current)}>
            <span aria-hidden="true">+</span> Add trait
          </button>
        </div>
        {addingTrait && <div className="trait-options" id={traitsId} role="group" aria-label="Available traits">
          {traitOptions.map(({ name, unavailable }) => <button key={name} type="button" className="button" aria-label={name}
            disabled={!!unavailable} aria-describedby={unavailable ? `${traitsId}-${name}` : undefined} onClick={() => {
              changeAssignment(name, player, {});
              setAddingTrait(false);
              addTrait.current?.focus();
            }}>
            {name}{unavailable && <small id={`${traitsId}-${name}`}>{unavailable}</small>}
          </button>)}
        </div>}
      </div>
      {!!traits.length && <ul className="trait-guess-list">{traits.map(({ role, guess }) => <li className="trait-guess-row" key={role}>
        <div className="trait-guess-heading">
          <button className="trait-name-link" type="button" onClick={() => openTrait(role)}>{role}</button>
          <button className="button trait-remove" type="button" aria-label={`Remove ${role} guess`} onClick={() => changeAssignment(role, player, null)}>×</button>
        </div>
        <ConfidenceButtons label={`Confidence for ${player}’s ${role} trait`} current={guess.confidence} change={confidence => changeAssignment(role, player, { confidence })} />
      </li>)}</ul>}
    </section>
  </div>;
}
