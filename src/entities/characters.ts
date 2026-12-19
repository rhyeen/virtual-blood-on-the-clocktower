export class Trait {
  role: string;
  includeInGame: boolean;
  randomNumber: number;
  player?: string;

  constructor(role: string, includeInGame: boolean) {
    this.role = role;
    this.includeInGame = includeInGame;
    this.randomNumber = -1;
  }

  json(): any {
    return {
      role: this.role,
      includeInGame: this.includeInGame,
      randomNumber: this.randomNumber,
      player: this.player,
    };
  }

  static build(json: any): Trait {
    const t = new Trait(json.role, json.includeInGame);
    t.role = json.role;
    t.includeInGame = json.includeInGame;
    t.randomNumber = json.randomNumber;
    t.player = json.player;
    return t;
  }

  copy(): Trait {
    const tr = new Trait(this.role, this.includeInGame);
    tr.randomNumber = this.randomNumber;
    tr.player = this.player;
    return tr;
  }

  isDrunk(traits: Trait[]): boolean {
    return !!traits.find(trait => trait.role === 'Drunk' && this.player === trait.player);
  }
}

export type CharacterType = 'townsfolk' | 'minion' | 'villain' | 'outsiderGood' | 'outsiderEvil';
export type Stance = 'good' | 'evil';

export const characterGroups: ReadonlyArray<{ type: CharacterType; label: string }> = [
  { type: 'townsfolk', label: 'Townsfolk' },
  { type: 'minion', label: 'Minions' },
  { type: 'villain', label: 'Villains' },
  { type: 'outsiderGood', label: 'Good outsiders' },
  { type: 'outsiderEvil', label: 'Evil outsiders' },
];

export class Character {
  includeInGame: boolean;
  randomNumber: number;
  killed: boolean;
  finalVoteUsed: boolean;
  role: string;
  player?: string;
  stance?: Stance;
  type: CharacterType;
  sharedWithVillainIfUnused: boolean;

  constructor(role: string, includeInGame: boolean, type: CharacterType) {
    this.includeInGame = includeInGame;
    this.randomNumber = -1;
    this.killed = false;
    this.finalVoteUsed = false;
    this.role = role;
    this.type = type;
    this.sharedWithVillainIfUnused = false;
  }

  json(): any {
    return {
      includeInGame: this.includeInGame,
      randomNumber: this.randomNumber,
      killed: this.killed,
      finalVoteUsed: this.finalVoteUsed,
      role: this.role,
      player: this.player,
      stance: this.stance,
      type: this.type,
      sharedWithVillainIfUnused: this.sharedWithVillainIfUnused,
    };
  }

  static build(json: any): Character {
    const c = new Character(json.role, json.includeInGame, json.type);
    c.includeInGame = json.includeInGame;
    c.randomNumber = json.randomNumber;
    c.killed = json.killed;
    c.finalVoteUsed = json.finalVoteUsed;
    c.role = json.role;
    c.player = json.player;
    c.stance = json.stance;
    c.type = json.type;
    c.sharedWithVillainIfUnused = json.sharedWithVillainIfUnused;
    return c;
  }

  get unused(): boolean {
    return !this.player;
  }

  isDrunk(traits: Trait[]): boolean {
    return !!traits.find(trait => trait.role === 'Drunk' && this.player === trait.player);
  }

  get defaultGood(): boolean {
    return this.type === 'townsfolk' || this.type === 'outsiderGood';
  }

  get isGood(): boolean {
    return this.stance ? this.stance === 'good' : this.defaultGood;
  }

  get isEvil(): boolean {
    return !this.isGood;
  }

  registersAsEvil(traits: Trait[]): boolean {
    return this.isEvil || !!traits.find(trait => trait.role === 'Recluse' && this.player === trait.player);
  }

  copy(): Character {
    const ch = new Character(this.role, this.includeInGame, this.type);
    ch.randomNumber = this.randomNumber;
    ch.killed = this.killed;
    ch.finalVoteUsed = this.finalVoteUsed;
    ch.sharedWithVillainIfUnused = this.sharedWithVillainIfUnused;
    ch.player = this.player;
    ch.stance = this.stance;
    return ch;
  }

  withAssignment(player?: string, previous?: Character): Character {
    const updated = this.copy();
    updated.player = player;
    updated.stance = previous?.stance;
    updated.killed = previous?.killed ?? false;
    updated.finalVoteUsed = previous?.finalVoteUsed ?? false;
    updated.sharedWithVillainIfUnused = false;
    return updated;
  }
}
