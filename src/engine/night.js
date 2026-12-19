/**
 * @typedef {{ id: string, name: string, role?: string, type?: string, good: boolean, dead: boolean }} NightPlayer
 * @typedef {{ playerId: string, role: string }} NightTrait
 * @typedef {{ executed?: string, grandchild?: string, townguard?: string[], poisoner?: string, bard?: string[], bardDrunk?: string,
 * spy?: string, fortuneTeller?: string[], hero?: string, cleric?: string, villain?: string, spawn?: string, assassin?: string,
 * ravenkeeper?: string, bedmaker?: string[] }} NightChoices
 * @typedef {{ players: NightPlayer[], traits: NightTrait[], choices: NightChoices, deadAtStart?: string[], skipped?: string[],
 * assassinUsed?: boolean, luckyUsedBy?: string[], grimSurvivedBy?: string[], mastermindDay?: boolean, dayDeath?: boolean, executionResolved?: boolean,
 * ignoreHeroAbility?: boolean, allowReaperAfterDayDeath?: boolean }} NightInput
 * @typedef {{ playerId: string, causes: string[], dead: boolean, publicDead: boolean }} Outcome
 */

/** @param {boolean} died @param {boolean} isSaint @param {boolean} isVillain @param {boolean} mastermindActive @param {boolean} finalDay
 * @returns {{ verdict?: 'good' | 'evil' | 'last-day', reason?: 'mastermind' | 'saint' | 'villain' }} */
function executionVerdict(died, isSaint, isVillain, mastermindActive, finalDay) {
  if (finalDay) return { verdict: died ? 'evil' : 'good', reason: 'mastermind' };
  if (died && isSaint) return { verdict: 'evil', reason: 'saint' };
  if (died && isVillain) return { verdict: mastermindActive ? 'last-day' : 'good', reason: 'villain' };
  return {};
}

/** @param {{ players: NightPlayer[], traits: NightTrait[], executed?: string, poisoned?: string, grimSurvivedBy: string[], mastermindDay: boolean }} input */
export function resolveDayExecution({ players, traits, executed, poisoned, grimSurvivedBy, mastermindDay }) {
  const target = players.find(player => player.id === executed && !player.dead);
  /** @param {string} id @param {string} role */
  const has = (id, role) => traits.some(trait => trait.playerId === id && trait.role === role);
  /** @param {NightPlayer} player */
  const impaired = player => player.id === poisoned || has(player.id, 'Drunk');
  const secretlySurvives = !!target && target.role === 'Grim Reaper' && !impaired(target) && !grimSurvivedBy.includes(target.id);
  const mastermind = players.some(player => player.role === 'Mastermind' && player.id !== executed && !player.dead && !impaired(player));
  const died = !!target && !secretlySurvives;
  return { target, died, secretlySurvives,
    ...executionVerdict(died, !!target && has(target.id, 'Saint'), target?.type === 'villain', mastermind, mastermindDay) };
}

/** @param {NightPlayer[]} players @param {string | undefined} vampireId @param {Set<string>} deaths */
export function vampireTargets(players, vampireId, deaths) {
  const kill = players.filter(player => player.role && player.id !== vampireId && !deaths.has(player.id));
  return { kill: kill.map(player => player.id), spawn: kill.filter(player => player.type !== 'minion' && player.type !== 'villain').map(player => player.id) };
}

/** @param {NightInput} input */
export function resolveNight(input) {
  const { players, traits, choices } = input;
  const byId = new Map(players.map(player => [player.id, player]));
  const deadAtStart = new Set(input.deadAtStart ?? players.filter(player => player.dead).map(player => player.id));
  const skipped = new Set(input.skipped);
  const byRole = new Map(players.flatMap(player => player.role ? [[player.role, player]] : []));
  /** @param {string | undefined} id @param {string} trait */
  const has = (id, trait) => !!id && traits.some(entry => entry.playerId === id && entry.role === trait);
  /** @param {NightPlayer | undefined} player */
  const eligible = player => !!player && !deadAtStart.has(player.id) &&
    (input.executionResolved ? !input.mastermindDay : choices.executed !== player.id);
  /** @param {NightPlayer | undefined} player */
  const canAct = player => !!player && eligible(player) && !skipped.has(player.id);
  /** @param {string[] | undefined} pair */
  const validPair = pair => !!pair && pair.length === 2 && pair[0] !== pair[1] && pair.every(id => byId.has(id));
  /** @param {string[] | undefined} pair */
  const goodPair = pair => validPair(pair) && pair?.every(id => byId.get(id)?.good);

  const poisoner = byRole.get('Poisoner');
  const poisoned = canAct(poisoner) && !has(poisoner?.id, 'Drunk') ? choices.poisoner : undefined;
  const bard = byRole.get('Bard');
  const bardTargets = validPair(choices.bard) && !choices.bard?.includes(bard?.id ?? '');
  const bardDrunkOptions = bardTargets && goodPair(choices.bard)
    ? (choices.bard ?? []).filter(id => byId.get(id)?.type === 'townsfolk') : [];
  const bardActive = canAct(bard) && poisoned !== bard?.id && !has(bard?.id, 'Drunk');
  const bardRuled = !bardDrunkOptions.length || choices.bardDrunk === bard?.id || bardDrunkOptions.includes(choices.bardDrunk ?? '');
  /** @param {string | undefined} id */
  const temporary = id => !!id && (id === poisoned || (bardActive && id === choices.bardDrunk && bardDrunkOptions.includes(id)));
  /** @param {NightPlayer | undefined} player */
  const effective = player => canAct(player) && !temporary(player?.id) && !has(player?.id, 'Drunk');

  const villain = players.find(player => player.type === 'villain');
  const hero = byRole.get('Hero');
  const cleric = byRole.get('Cleric');
  const assassin = byRole.get('Assassin');
  const townguard = byRole.get('Townguard');
  const ravenkeeper = byRole.get('Ravenkeeper');
  const heroTargetsVillain = !!villain && eligible(villain) && canAct(hero) && choices.hero === villain.id;
  const heroStopped = heroTargetsVillain && effective(hero) && !input.ignoreHeroAbility;
  const reaperDayDeath = !!(input.dayDeath || (!input.executionResolved && choices.executed));
  const reaperBlockedByDayDeath = reaperDayDeath && !input.allowReaperAfterDayDeath;
  const villainCanAct = canAct(villain) && !heroStopped && !input.mastermindDay && !(villain?.role === 'Grim Reaper' && reaperBlockedByDayDeath);
  const isVampire = villain?.role === 'Vampire';
  const targets = vampireTargets(players, villain?.id, deadAtStart);
  const vampireCanKill = isVampire && eligible(villain) && !heroStopped && targets.kill.length > 0;
  // When there is only one possible target, a Vampire who can kill has no separate mark to choose.
  const vampireCanMark = isVampire && eligible(villain) && targets.spawn.length > 0 && (!vampireCanKill || targets.kill.length > 1);
  const validVampireKill = vampireCanKill && targets.kill.includes(choices.villain ?? '') &&
    (!vampireCanMark || choices.villain !== choices.spawn);
  const validVampireMark = vampireCanMark && targets.spawn.includes(choices.spawn ?? '') &&
    (!vampireCanKill || choices.spawn !== choices.villain);
  const vampireMark = villain && choices.spawn && validVampireMark && effective(villain) ? { vampireId: villain.id, targetId: choices.spawn } : undefined;
  const villainAbilityUsed = isVampire ? validVampireKill || validVampireMark
    : villainCanAct && choices.villain && !(villain?.role === 'Grim Reaper' && villain.id === choices.villain);
  const assassinCanAct = canAct(assassin) && !input.assassinUsed;
  const waiting = {
    poisoner: canAct(poisoner) && !choices.poisoner,
    bard: canAct(bard) && (!bardTargets || !bardRuled),
    hero: canAct(hero) && !choices.hero,
    cleric: canAct(cleric) && !choices.cleric,
    villain: isVampire ? canAct(villain) && ((vampireCanKill && !validVampireKill) || (vampireCanMark && !validVampireMark))
      : villainCanAct && !choices.villain,
    assassin: assassinCanAct && !choices.assassin,
  };

  /** @type {Map<string, Outcome>} */
  const outcomes = new Map();
  const luckyUsed = new Set(input.luckyUsedBy);
  const grimSurvived = new Set(input.grimSurvivedBy);
  /** @param {string} id @param {string} cause @param {boolean} dead @param {boolean} publicDead */
  const add = (id, cause, dead, publicDead = dead) => {
    const previous = outcomes.get(id);
    outcomes.set(id, { playerId: id, causes: [...(previous?.causes ?? []), cause],
      dead: dead || !!previous?.dead, publicDead: publicDead || !!previous?.publicDead });
  };
  /** @param {string} id @param {string} cause @param {'execution' | 'villain' | 'grandparent' | 'assassin'} source */
  const kill = (id, cause, source) => {
    if (!byId.has(id) || (source !== 'execution' && deadAtStart.has(id))) return false;
    if (outcomes.get(id)?.dead) {
      if (choices.executed === id) return false;
      add(id, cause, true);
      return source === 'villain';
    }
    if (source === 'villain' && effective(cleric) && choices.cleric !== cleric?.id && choices.cleric === id) {
      add(id, 'NO KILL!  Villain stopped by Cleric', false);
      return false;
    }
    if (source === 'villain' || source === 'grandparent') {
      if (bardActive && goodPair(choices.bard) && choices.bard?.includes(id)) {
        add(id, 'NO KILL!  ' + (source === 'villain' ? 'Villain stopped by Bard' : 'Saved by Bard'), false);
        return false;
      }
      if (effective(townguard) && goodPair(choices.townguard) && choices.townguard?.includes(id)) {
        add(id, 'NO KILL!  ' + (source === 'villain' ? 'Villain stopped by Townguard' : 'Saved by Townguard'), false);
        return false;
      }
      if (has(id, 'Lucky') && !luckyUsed.has(id)) {
        luckyUsed.add(id);
        add(id, 'NO KILL! Saved by Lucky', false);
        return false;
      }
    }
    const target = byId.get(id);
    if (target?.role === 'Grim Reaper' && !grimSurvived.has(id) && !temporary(id) && !has(id, 'Drunk') && source !== 'assassin') {
      grimSurvived.add(id);
      add(id, `${cause} · Grim Reaper secretly survives`, false, true);
      return false;
    }
    add(id, cause, true);
    return true;
  };
  const spentAssassin = assassinCanAct && !!choices.assassin && choices.assassin !== assassin?.id;
  const spentAssassinTarget = spentAssassin && effective(assassin) ? choices.assassin : undefined;
  if (choices.executed && !input.executionResolved) kill(choices.executed, 'Executed Today', 'execution');
  let magicianSuccession;
  if (villainCanAct && effective(villain) && choices.villain &&
    (!isVampire || validVampireKill) &&
    !(villain?.role === 'Grim Reaper' && choices.villain === villain.id)) {
    if (kill(choices.villain, 'Killed by Villain', 'villain')) {
      const grandparent = byRole.get('Grandparent');
      if (grandparent && choices.villain === choices.grandchild && effective(grandparent)) {
        kill(grandparent.id, 'Villain killed grandchild', 'grandparent');
      }
      if (villain?.role === 'Mad Magician' && choices.villain === villain.id) {
        const successor = players.find(player => player.id !== villain.id && player.type === 'minion' && canAct(player) &&
          !(spentAssassinTarget === player.id));
        if (successor) magicianSuccession = { from: villain.id, to: successor.id };
      }
    }
  }
  if (spentAssassinTarget) kill(spentAssassinTarget, 'Assassinated', 'assassin');

  const ravenDeath = ravenkeeper && choices.executed !== ravenkeeper.id && outcomes.get(ravenkeeper.id)?.dead;
  // Spawns begin as dead Minions. Their earlier execution did not kill them as Minions.
  const minion = players.find(player => player.type === 'minion' && player.role !== 'Vampire Spawn');
  const twin = byRole.get('Evil Twin');
  const twinSuccession = minion && twin && deadAtStart.has(minion.id) && effective(twin) ? { from: minion.id, to: twin.id } : undefined;
  const abilityUsed = new Set();
  for (const player of players) {
    const assess = {
      Poisoner: choices.poisoner, Bard: bardTargets && bardRuled, Spy: choices.spy,
      Gravekeeper: choices.executed, 'Fortune Teller': validPair(choices.fortuneTeller), Hero: choices.hero,
      Cleric: choices.cleric && choices.cleric !== player.id, Dreamer: true, Bedmaker: validPair(choices.bedmaker), Assassin: spentAssassin,
    };
    if (effective(player) && (player.type === 'villain' ? villainAbilityUsed : assess[/** @type {keyof typeof assess} */ (player.role)])) abilityUsed.add(player.id);
  }
  if (ravenDeath && ravenkeeper && choices.ravenkeeper && !temporary(ravenkeeper.id) && !has(ravenkeeper.id, 'Drunk')) abilityUsed.add(ravenkeeper.id);
  if (twinSuccession) abilityUsed.add(twinSuccession.to);
  const mastermind = byRole.get('Mastermind');
  const executionDied = !!(choices.executed && outcomes.get(choices.executed)?.dead);
  const legacyVerdict = input.executionResolved ? {} : executionVerdict(executionDied, has(choices.executed, 'Saint'),
    villain?.id === choices.executed, effective(mastermind), !!input.mastermindDay);
  return { outcomes: [...outcomes.values()], waiting, heroTargetsVillain, heroStopped, villainCanAct: !!villainCanAct, reaperDayDeath, reaperBlockedByDayDeath,
    vampireMark, vampireChoices: { kill: vampireCanKill ? targets.kill : [], spawn: vampireCanMark ? targets.spawn : [] },
    eligiblePlayers: players.filter(eligible).map(player => player.id),
    poisoned, bardHasTargets: !!bardTargets, bardDrunkOptions, bardRuled, impaired: players.filter(p => temporary(p.id) || has(p.id, 'Drunk')).map(p => p.id),
    assassinUsed: !!input.assassinUsed || spentAssassin, luckyUsedBy: [...luckyUsed], grimSurvivedBy: [...grimSurvived],
    ravenkeeper: ravenDeath ? ravenkeeper?.id : undefined, magicianSuccession, twinSuccession, verdict: legacyVerdict.verdict,
    verdictReason: legacyVerdict.reason,
    bedmakerCount: validPair(choices.bedmaker) ? choices.bedmaker?.filter(id => abilityUsed.has(id)).length : undefined };
}
