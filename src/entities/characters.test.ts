import { Character, CharacterType, Trait } from './characters';

test.each<[CharacterType, boolean]>([
  ['townsfolk', true],
  ['outsiderGood', true],
  ['outsiderEvil', false],
  ['minion', false],
  ['villain', false],
])('classifies %s alignment', (type, good) => {
  const character = new Character('Example', true, type);
  expect(character.isGood).toBe(good);
  expect(character.isEvil).toBe(!good);
  expect(character.registersAsEvil([])).toBe(!good);
});

test('matches assigned Drunk and Recluse traits by player name', () => {
  const alice = new Character('Oracle', true, 'townsfolk');
  alice.player = 'Alice';
  const bob = new Character('Bedmaker', true, 'townsfolk');
  bob.player = 'Bob';
  const recluse = new Trait('Recluse', true);
  recluse.player = 'Alice';
  const drunk = new Trait('Drunk', true);
  drunk.player = 'Alice';
  const traits = [recluse, drunk];

  expect(alice.isGood).toBe(true);
  expect(alice.registersAsEvil(traits)).toBe(true);
  expect(alice.isDrunk(traits)).toBe(true);
  expect(recluse.isDrunk(traits)).toBe(true);
  expect(bob.registersAsEvil(traits)).toBe(false);
  expect(bob.isDrunk(traits)).toBe(false);
});

test('copies and restores character state without sharing the original instance', () => {
  const original = new Character('Spy', false, 'minion');
  original.randomNumber = 7;
  original.player = 'Sam';
  original.killed = true;
  original.finalVoteUsed = true;
  const copy = original.copy();
  const restored = Character.build(JSON.parse(JSON.stringify(original.json())));

  expect(restored).toBeInstanceOf(Character);
  expect(restored).toEqual(original);
  expect(copy).toEqual(original);
  expect(copy).not.toBe(original);
  copy.player = undefined;
  expect(copy.unused).toBe(true);
  expect(original.unused).toBe(false);
});

test('copies and restores trait assignments independently', () => {
  const original = new Trait('Saint', true);
  original.player = 'Alice';
  original.randomNumber = 11;
  const copy = original.copy();
  const restored = Trait.build(JSON.parse(JSON.stringify(original.json())));

  expect(restored).toBeInstanceOf(Trait);
  expect(restored).toEqual(original);
  expect(copy).toEqual(original);
  copy.player = 'Bob';
  expect(original.player).toBe('Alice');
});
