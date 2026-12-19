import { useState } from 'react';
import { readBluffParagraph } from './bluffRoles';
import { Guesses, playerKey, presenceLabels } from './deductions';
import { PlayerDialog } from './PlayerDialog';
import { roleDescription, roleGroup, roleReference } from './reference';

const icons: Record<string, string> = {
  Investigator: 'M10 4a6 6 0 1 0 0 12 6 6 0 1 0 0-12Zm4.5 10.5L21 21',
  'Medicine Doctor': 'M8 6V4h8v2M4 7h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm8 3v6m-3-3h6',
  Grandparent: 'M7 21V9a3 3 0 0 1 6 0v1m4-7 1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3Z',
  Gossipmonger: 'M3 4h14v10H8l-5 4V4Zm5 5h.1m4 0h.1m7-1h2v11l-4-3h-4',
  Townguard: 'M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6l-8-3Zm0 5v7m-3-3h6',
  'Fortune Teller': 'M12 3a7 7 0 0 0-4 13v2h8v-2a7 7 0 0 0-4-13ZM6 21h12M9 10l2 2 4-4',
  Bedmaker: 'M3 19V8m0 6h18v5m-18-2h18m-16-3v-3h5v3m2 0v-3h6a3 3 0 0 1 3 3',
  Hero: 'm12 3 2.6 5.5 6 .8-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.8L12 3Z',
  Gravekeeper: 'M4 21h16M7 21V8a5 5 0 0 1 10 0v13m-5-15v8m-3-5h6',
  Dreamer: 'M20 14a8.5 8.5 0 0 1-10-10 8.5 8.5 0 1 0 10 10ZM17 3v6m-3-3h6',
  Ravenkeeper: 'M3 14c4 0 7-2 9-7 1-3 4-4 6-2l3 3-4 1c0 6-4 9-9 9H4l3-4m9-7h.1',
  Oracle: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm10-3a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z',
  Poisoner: 'M9 3h6m-5 0v6l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 14h8m-4 3h.1',
  Spy: 'M4 12h16m-13 0 2-6h6l2 6m-12 2 2 4h4l1-2 1 2h4l2-4M4 12l-1 2m17-2 1 2',
  Assassin: 'm5 19 3-3m1-4 4 4m-2-2 8-8 2-3-4 1-8 8m-2 8-2-2',
  'Vampire Spawn': 'M4 8c4 1 5-2 8-2s4 3 8 2c-2 6-5 9-8 9s-6-3-8-9Zm4 2 2 4 1-4m2 0 1 4 2-4',
  'Mad Magician': 'M5 19 18 6m-4 4 3 3M7 3v6M4 6h6m10 8v6m-3-3h6',
  'Grim Reaper': 'M5 21 15 3m-2 4c3-4 6-4 9-1-4 0-5 5-10 5',
  Vampire: 'M2 7c4 2 6 2 8 0l2 3 2-3c2 2 4 2 8 0l-3 9-4-2-3 4-3-4-4 2-3-9Z',
  Cleric: 'M12 3v18m-3-1h6M12 3a5 5 0 0 1 5 5v1a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5Zm-2 5h4m-2-2v4',
  Bard: 'M9 18V5l11-2v13M9 18a3 2 0 1 0-6 0 3 2 0 1 0 6 0Zm11-2a3 2 0 1 0-6 0 3 2 0 1 0 6 0ZM9 9l11-2',
  Slayer: 'm4 20 15-15M7 5c7 0 12 5 12 12M7 5l-3 6 9 9 6-3M15 5h4v4',
  Mastermind: 'M7 19h10m-11 2h12M8 19c0-3-1-4-3-5l5-5-2-2 1-3 3 2c4 1 6 5 5 13m-5-9h.1',
  'Evil Twin': 'M3 4h8v12l-4 4-4-4V4Zm10 0h8v12l-4 4-4-4V4ZM6 9h.1m2 0h.1m8 0h.1m2 0h.1',
  Saint: 'M12 3c4 0 7 1 7 3s-3 3-7 3-7-1-7-3 3-3 7-3Zm0 9v9m-4-5h8',
  Recluse: 'M12 3c4 0 8 4 8 9v7H4v-7c0-5 4-9 8-9Zm0 5c2 2 4 4 4 7l-4 2-4-2c0-3 2-5 4-7Z',
  Drunk: 'M5 4h14l-2 8a5 5 0 0 1-10 0L5 4Zm7 12v5m-4 0h8M6 8h12',
  Lucky: 'M12 12C5 11 6 4 9 4c2 0 3 2 3 4 0-2 1-4 3-4 4 0 4 7-3 8Zm0 0c-6-2-9 1-7 4 1 2 5 1 7-4Zm0 0c6-2 9 1 7 4-1 2-5 1-7-4Zm0 0c1 4 0 7-2 9',
};

const evilOutsiders = new Set(['Mastermind', 'Evil Twin']);
const groupTone: Record<string, { tone: string; label: string }> = {
  Townsfolk: { tone: 'good', label: 'Good' },
  Minions: { tone: 'evil', label: 'Evil' },
  Villains: { tone: 'evil', label: 'Evil' },
  Outsiders: { tone: 'mixed', label: 'Good or evil' },
  Traits: { tone: 'mixed', label: 'Modifiers' },
};

export const roleName = (role: string) => role === 'Hero' ? 'The Hero' : role;

export function RoleIcon({ role }: { role: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[role] || 'm12 3 9 9-9 9-9-9 9-9Z'} />
  </svg>;
}

export function BluffRolesLink({ roles }: { roles: string[] }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="bluff-roles-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>View Your Bluff Roles</button>
    {open && <PlayerDialog title="Your Bluff Roles" close={() => setOpen(false)}>
      <ul className="bluff-role-list">{roles.map(role => <li key={role}>
        <RoleDetails role={role} showName />
      </li>)}</ul>
    </PlayerDialog>}
  </>;
}

function OpeningBluffs({ roles, instructions }: { roles: string[]; instructions: string }) {
  return <div className="opening-bluff-options">
    <p>{instructions}</p>
    <BluffRolesLink roles={roles} />
  </div>;
}

export function OpeningInstruction({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).map(paragraph => ({ paragraph, bluffs: readBluffParagraph(paragraph) }));
  if (paragraphs.every(({ bluffs }) => !bluffs)) return <p className="private-message">{text}</p>;
  return <div className="private-message opening-instruction">{paragraphs.map(({ paragraph, bluffs }, index) =>
    bluffs ? <OpeningBluffs key={index} {...bluffs} /> : <p key={index}>{paragraph}</p>)}</div>;
}

export function RoleDetails({ role, opening = [], showName = false, alignment }: {
  role: string; opening?: string[]; showName?: boolean; alignment?: 'good' | 'evil';
}) {
  const group = roleGroup(role);
  const affiliation = alignment === 'evil' ? 'Evil' : alignment === 'good' ? 'Good'
    : group?.title === 'Outsiders' ? (evilOutsiders.has(role) ? 'Evil' : 'Good') : group && groupTone[group.title].label;
  const tone = affiliation === 'Evil' ? 'evil' : affiliation === 'Good' ? 'good' : 'mixed';
  return <div className="role-details">
    <div className="role-detail-lead" data-tone={tone}>
      <span className="role-icon"><RoleIcon role={role} /></span>
      <div>
        {showName && <h3>{roleName(role)}</h3>}
        {group && <span>{group.title} · {affiliation}</span>}
      </div>
    </div>
    <p>{roleDescription(role) || 'Ask your storyteller about this role.'}</p>
    {!!opening.length && <div className="opening-details">
      <h3>Your opening instructions</h3>
      {opening.map(text => <OpeningInstruction text={text} key={text} />)}
    </div>}
  </div>;
}

export function RoleReference({ openRole, openCategory, guesses, players, known, hideExcluded, setHideExcluded }: {
  openRole: (role: string) => void; openCategory: (title: string, summary: string) => void;
  guesses: Guesses; players: string[]; known: string[]; hideExcluded: boolean; setHideExcluded: (hide: boolean) => void;
}) {
  return <>
    <div className="panel deduction-toolbar">
      <div><h2>Role guesses</h2><p>Only you can see your guesses.</p></div>
      <label><input type="checkbox" checked={hideExcluded} onChange={event => setHideExcluded(event.target.checked)} /> Hide Out of Game</label>
    </div>
    <div className="role-reference" aria-label="Role reference">{roleReference.map(({ title, summary, roles }) => {
      const { tone, label } = groupTone[title];
      const visible = Object.keys(roles).filter(role => !hideExcluded || guesses[role]?.status !== 'out');
      return <section className="panel reference-group" key={title} data-tone={tone} data-wide={title !== 'Minions' && title !== 'Outsiders'} aria-label={title}>
        <header><h2><button type="button" className="category-title" onClick={() => openCategory(title, summary)}>{title}</button></h2>
          <span className="alignment-label">{label}</span></header>
        {visible.length ? <div className="role-cluster">{visible.map(role => {
          const guess = guesses[role];
          const confirmed = known.includes(role);
          const single = guess?.status === 'assigned' && guess.players.length === 1 ? guess.players[0] : undefined;
          const status = confirmed ? 'You' : guess?.status === 'assigned'
            ? single ? players.find(name => playerKey(name) === playerKey(single.player)) ?? single.player : `${guess.players.length} players`
            : guess && presenceLabels[guess.status];
          const confidence = single?.confidence ?? (guess?.status !== 'assigned' ? guess?.confidence : undefined);
          const statusId = `role-guess-${encodeURIComponent(role)}`;
          return <button type="button" className="role-tile" key={role} onClick={() => openRole(role)} data-guess={confirmed ? 'assigned' : guess?.status}
            aria-label={roleName(role)} aria-describedby={status ? statusId : undefined}>
            <span className="role-icon"><RoleIcon role={role} /></span><span className="role-tile-name">{roleName(role)}</span>
            {status && <small id={statusId}>{status}{!confirmed && confidence && <> · {confidence}</>}</small>}
          </button>;
        })}</div> : <p className="reference-empty">All entries in this section are hidden.</p>}
      </section>;
    })}</div>
  </>;
}
