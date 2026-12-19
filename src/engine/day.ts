export type Accusation = {
  accuserId: string;
  accuser: string;
  accusedId: string;
  accused: string;
  voted?: boolean;
};

export type DayState = {
  accusations: Accusation[];
  activeVote?: string;
  execution?: string;
  executed?: { id: string; name: string; role?: string; gameOverReason?: 'saint' | 'villain' | 'mastermind' };
  poisoned?: string;
  closed?: boolean;
};

export const emptyDay: DayState = { accusations: [] };
