import { resolveDayExecution, resolveNight } from './night';

const person = (id: string, role: string, type = 'townsfolk', dead = false) => ({
  id, name: id, role, type, dead, good: type === 'townsfolk' || type === 'outsiderGood',
});

test('combines repeated attacks into one death and records the Ravenkeeper action', () => {
  const players = [person('mage', 'Mad Magician', 'villain'), person('assassin', 'Assassin', 'minion'),
    person('raven', 'Ravenkeeper'), person('oracle', 'Oracle'), person('bedmaker', 'Bedmaker')];
  const choices = { villain: 'raven', assassin: 'raven', ravenkeeper: 'oracle', bedmaker: ['raven', 'oracle'] };
  const outcome = resolveNight({ players, traits: [], choices });
  expect(outcome.outcomes).toEqual([{ playerId: 'raven', causes: ['Killed by Villain', 'Assassinated'], dead: true, publicDead: true }]);
  expect(outcome.bedmakerCount).toBe(1);
  expect(resolveNight({ players, traits: [], choices, deadAtStart: ['raven'] }).ravenkeeper).toBeUndefined();
});

test('applies Townsfolk protections and poison to collateral deaths', () => {
  const players = [person('mage', 'Mad Magician', 'villain'), person('poisoner', 'Poisoner', 'minion'), person('guard', 'Townguard'),
    person('grandparent', 'Grandparent'), person('child', 'Oracle'), person('other', 'Dreamer')];
  const choices = { villain: 'child', grandchild: 'child', townguard: ['grandparent', 'other'], poisoner: 'other' };
  const saved = resolveNight({ players, traits: [], choices });
  expect(saved.outcomes).toContainEqual({ playerId: 'grandparent', causes: ['NO KILL!  Saved by Townguard'], dead: false, publicDead: false });
  expect(resolveNight({ players, traits: [], choices: { ...choices, poisoner: 'mage' } }).outcomes).toEqual([]);
  expect(resolveNight({ players, traits: [], choices: { ...choices, poisoner: 'grandparent' } }).outcomes.map(row => row.playerId)).toEqual(['child']);
});

test('resolves a Hero block without a villain choice and rejects a Cleric self-target', () => {
  const players = [person('mage', 'Mad Magician', 'villain'), person('hero', 'Hero'), person('cleric', 'Cleric', 'outsiderGood')];
  const blocked = resolveNight({ players, traits: [], choices: { hero: 'mage', cleric: 'hero' } });
  expect(blocked.waiting.villain).toBe(false);
  expect(blocked.outcomes).toEqual([]);
  const override = { players, traits: [], ignoreHeroAbility: true, choices: { hero: 'mage', cleric: 'hero' } };
  expect(resolveNight(override)).toMatchObject({ heroTargetsVillain: true, heroStopped: false, waiting: { villain: true } });
  expect(resolveNight({ ...override, choices: { ...override.choices, villain: 'cleric' } }).outcomes)
    .toMatchObject([{ playerId: 'cleric', dead: true }]);
  expect(resolveNight({ ...override, ignoreHeroAbility: false, traits: [{ role: 'Drunk', playerId: 'hero' }] }))
    .toMatchObject({ heroTargetsVillain: true, heroStopped: false, waiting: { villain: true } });
  const failed = resolveNight({ players, traits: [], choices: { hero: 'clinician', villain: 'cleric', cleric: 'cleric' } });
  expect(failed.outcomes[0]).toMatchObject({ playerId: 'cleric', dead: true });
});

test('records a secret first death, then resolves the Mastermind extension after a real execution', () => {
  const players = [person('grim', 'Grim Reaper', 'villain'), person('mastermind', 'Mastermind', 'outsiderEvil'), person('oracle', 'Oracle')];
  const first = resolveNight({ players, traits: [], choices: { executed: 'grim' } });
  expect(first.outcomes[0]).toMatchObject({ playerId: 'grim', publicDead: true, dead: false });
  expect(first.verdict).toBeUndefined();
  const second = resolveNight({ players, traits: [], choices: { executed: 'grim' }, grimSurvivedBy: first.grimSurvivedBy });
  expect(second.verdict).toBe('last-day');
  expect(resolveNight({ players, traits: [], choices: { executed: 'oracle' }, mastermindDay: true }).verdict).toBe('evil');
  expect(resolveNight({ players, traits: [], choices: {}, mastermindDay: true }).verdict).toBe('good');
});

test('identifies successors only when the required death happens', () => {
  const players = [person('mage', 'Mad Magician', 'villain'), person('spy', 'Spy', 'minion'),
    person('twin', 'Evil Twin', 'outsiderEvil'), person('cleric', 'Cleric', 'outsiderGood')];
  expect(resolveNight({ players, traits: [], choices: { villain: 'mage', cleric: 'mage' } }).magicianSuccession).toBeUndefined();
  expect(resolveNight({ players, traits: [], choices: { villain: 'mage', cleric: 'twin' } }).magicianSuccession).toEqual({ from: 'mage', to: 'spy' });
  expect(resolveNight({ players, traits: [], choices: {}, deadAtStart: ['spy'] }).twinSuccession).toEqual({ from: 'spy', to: 'twin' });
});

test('shares prompt eligibility for executed players and nights with a daytime death', () => {
  const players = [person('grim', 'Grim Reaper', 'villain'), person('poisoner', 'Poisoner', 'minion'), person('oracle', 'Oracle')];
  const executed = resolveNight({ players, traits: [], choices: { executed: 'poisoner' } });
  expect(executed.eligiblePlayers).not.toContain('poisoner');
  expect(executed.waiting.poisoner).toBe(false);
  const death = resolveNight({ players, traits: [], choices: { villain: 'oracle' }, dayDeath: true });
  expect(death.waiting.villain).toBe(false);
  expect(death.outcomes).toEqual([]);
  const exception = { players, traits: [], choices: { villain: 'oracle' }, dayDeath: true, allowReaperAfterDayDeath: true };
  expect(resolveNight(exception)).toMatchObject({ reaperDayDeath: true, reaperBlockedByDayDeath: false,
    outcomes: [{ playerId: 'oracle', dead: true }] });
  expect(resolveNight({ ...exception, players: [...players, person('hero', 'Hero')], choices: { ...exception.choices, hero: 'grim' } }))
    .toMatchObject({ heroStopped: true, outcomes: [] });
});

test('adjudicates a Day execution once and carries the Mastermind extension into the following day', () => {
  const players = [person('grim', 'Grim Reaper', 'villain'), person('mastermind', 'Mastermind', 'outsiderEvil'), person('oracle', 'Oracle')];
  const day = { players, traits: [], executed: 'grim', grimSurvivedBy: [], mastermindDay: false };
  expect(resolveDayExecution(day)).toMatchObject({ died: false, secretlySurvives: true });
  expect(resolveDayExecution({ ...day, grimSurvivedBy: ['grim'] })).toMatchObject({ died: true, verdict: 'last-day' });
  expect(resolveDayExecution({ ...day, poisoned: 'grim' })).toMatchObject({ died: true, verdict: 'last-day' });
  const night = resolveNight({ ...day, choices: { executed: 'grim' }, executionResolved: true, mastermindDay: true });
  expect(night.outcomes).toEqual([]);
  expect(night.verdict).toBeUndefined();
  expect(resolveDayExecution({ ...day, executed: undefined, mastermindDay: true }).verdict).toBe('good');
  expect(resolveDayExecution({ ...day, executed: 'oracle', mastermindDay: true }).verdict).toBe('evil');
});

test('resolves the Vampire’s mark independently from a kill and rejects dead, duplicate and impaired selections', () => {
  const players = [person('vampire', 'Vampire', 'villain'), person('hero', 'Hero'), person('oracle', 'Oracle'),
    person('spawn', 'Vampire Spawn', 'minion', true), person('twin', 'Evil Twin', 'outsiderEvil')];
  const choices = { spawn: 'oracle', villain: 'hero', hero: 'oracle' };
  const night = { players, choices, traits: [] };
  const resolved = resolveNight(night);
  expect(resolved.vampireMark).toEqual({ vampireId: 'vampire', targetId: 'oracle' });
  expect(resolved.outcomes).toMatchObject([{ playerId: 'hero', dead: true }]);
  expect(resolved.twinSuccession).toBeUndefined();
  expect(resolveNight({ ...night, choices: { ...choices, hero: 'vampire' } })).toMatchObject({
    heroStopped: true, vampireMark: resolved.vampireMark, outcomes: [], waiting: { villain: false },
  });
  expect(resolveNight({ ...night, choices: { ...choices, spawn: 'hero' } })).toMatchObject({ outcomes: [], waiting: { villain: true } });
  expect(resolveNight({ ...night, choices: { ...choices, spawn: 'spawn' } }).vampireMark).toBeUndefined();
  expect(resolveNight({ ...night, traits: [{ role: 'Drunk', playerId: 'vampire' }] })).toMatchObject({ vampireMark: undefined, outcomes: [] });
  expect(resolveNight({ ...night, skipped: ['vampire'] }).vampireMark).toBeUndefined();
  expect(resolveNight({ ...night, deadAtStart: ['hero', 'spawn', 'twin'], choices: { villain: 'oracle' } })).toMatchObject({
    vampireChoices: { kill: ['oracle'], spawn: [] }, waiting: { villain: false },
    outcomes: [{ playerId: 'oracle', dead: true }],
  });
});
