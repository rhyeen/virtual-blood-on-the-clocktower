import { Seat } from '../rooms/api';

interface Props {
  label: string;
  name?: string;
  seats?: Seat[];
  assignedNames?: ReadonlySet<string>;
  playerRoles?: ReadonlyMap<string, string>;
  onChange: (name: string) => void;
  onFocusChange?: (focused: boolean) => void;
}

export const playerNameKey = (name: string) => name.trim().toLowerCase();

export function PlayerAssignment({ label, name, seats, assignedNames, playerRoles, onChange, onFocusChange }: Props) {
  const field = {
    'aria-label': label,
    onFocus: () => onFocusChange?.(true),
    onBlur: () => onFocusChange?.(false),
  };
  if (!seats) {
    return <input {...field} placeholder="Unassigned" value={name ?? ''} onChange={event => onChange(event.target.value)} />;
  }

  const current = playerNameKey(name ?? '');
  const joinedSeat = seats.find(seat => playerNameKey(seat.name) === current);
  const playerLabel = (player: string) => {
    const role = playerRoles?.get(playerNameKey(player));
    return role ? `${player} (${role})` : player;
  };
  return (
    <select {...field} value={joinedSeat?.name ?? name ?? ''} disabled={!seats.length && !name}
      onChange={event => onChange(event.target.value)}>
      <option value="">{seats.length || name ? 'Unassigned' : 'Waiting for players'}</option>
      {name && !joinedSeat && <option value={name}>{playerLabel(name)} · awaiting phone</option>}
      {seats.map(seat => {
        const key = playerNameKey(seat.name);
        const taken = key !== current && assignedNames?.has(key);
        const status = taken ? ' · already assigned' : seat.approved ? '' : ' · approval pending';
        return <option key={seat.id} value={seat.name} disabled={taken}>{playerLabel(seat.name)}{status}</option>;
      })}
    </select>
  );
}
