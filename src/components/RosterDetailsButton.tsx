import { ReactNode, useState } from 'react';
import { PlayerDialog } from '../rooms/PlayerDialog';
import { RoleDetails, roleName } from '../rooms/RoleReference';
import { roleDescription } from '../rooms/reference';

export function RosterDetailsButton({ role, player, traits = [], className, id, renderActions }: {
  role: string; player?: string; traits?: string[]; className?: string; id?: string; renderActions?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" id={id} className={className ? `roster-details-link ${className}` : 'roster-details-link'}
      aria-label={player ? `View ${player}’s role and traits` : undefined}
      aria-haspopup="dialog" title={roleDescription(role)} onClick={() => setOpen(true)}>
      {player || role}
    </button>
    {open && <PlayerDialog title={player || roleName(role)} close={close}>
      {role ? <div className="roster-role-details">
        {player && <h3>{roleName(role)}</h3>}
        <RoleDetails role={role} />
      </div> : <p>No role assigned.</p>}
      {!!traits.length && <section className="roster-trait-details" aria-label="Assigned traits">
        {traits.map(trait => <div key={trait}>
          <h3>{trait}</h3>
          <RoleDetails role={trait} />
        </div>)}
      </section>}
      {renderActions?.(close)}
    </PlayerDialog>}
  </>;
}
