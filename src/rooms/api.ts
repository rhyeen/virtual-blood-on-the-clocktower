export type Phase = 'lobby' | 'opening' | 'night' | 'day';
export type PublicPlayer = { name: string; killed: boolean; finalVoteUsed: boolean };
export type GamePhase = { phase: Phase; turn: number };
export type Town = GamePhase & { players: PublicPlayer[]; gameMaster: Contact; ended?: boolean };
export type Seat = { id: string; name: string; approved: boolean };
export type Contact = { id: string; name: string };
export const storyteller: Contact = { id: 'storyteller', name: 'Storyteller' };
export type MessageMode = 'optional' | 'acknowledge' | 'reply';
export type DirectMessage = {
  id: string; from: Contact; to: Contact; body: string; sentAt: string; mode: MessageMode;
  seenAt?: string; response?: { at: string }; replyTo?: string;
};
export type Action = { id: string; label: string; group: string; options: { value: string; label: string }[]; expectsResult?: boolean };
export type ChoiceReply = { id: string; name: string; role: string; turn: number; expectsResult: boolean; result?: string };
export type Answer = { turn: number; name: string; action: string; value: string };
export type PrivateDelivery = { name: string; role: string; messages: string[]; actions: Action[] };
export type Publication = GamePhase & { snapshot: string; roster: PublicPlayer[]; delivery: PrivateDelivery[]; removeSeat?: string };
export type GmRoom = Town & { revision: number; snapshot: string | null; seats: Seat[]; answers: Answer[]; choiceReplies?: ChoiceReply[]; networkAddresses: string[]; directMessages: DirectMessage[] };
export type MessageResponse = {
  kind: 'acknowledged' | 'closed' | 'archived'; at: string | null;
} | { kind: 'answered'; at: string | null; values: { label: string; value: string }[] };
export type PlayerMessage = {
  id: string; phase: Phase | null; turn: number; sentAt: string | null; messages: string[]; response?: MessageResponse;
} & ({ kind: 'info' | 'note' } | { kind: 'role'; role: string } | { kind: 'trait'; traits: string[] } |
  { kind: 'choice'; actions: Action[] } | { kind: 'result'; role: string; replyTo: string });
export type PlayerRoom = Town & {
  name: string; approved: boolean; role: string | null; inbox: PlayerMessage[];
  pendingResultChoices?: string[];
  knownTraits: string[];
  selfId: string; contacts: Contact[]; directMessages: DirectMessage[];
};
export type Credentials = { id: string; token: string };

export class RoomError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function roomRequest<T>(path: string, token?: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/rooms${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new RoomError(response.status, result?.error || 'The game server is unavailable.');
  return result;
}

export const phaseTitle = (phase: string) => ({ lobby: 'Waiting to start', opening: 'Opening', night: 'Night', day: 'Day' }[phase] || phase);
export const roomPath = (id: string) => `/game/${id}`;
export const tokenKey = (id: string, gm: boolean) => `clocktower:${id}:${gm ? 'gm' : 'player'}`;
