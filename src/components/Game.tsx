import { FunctionComponent, ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { Character, Trait } from '../entities/characters';
import { resolveDayExecution, resolveNight, vampireTargets } from '../engine/night';
import { DayState, emptyDay } from '../engine/day';
import { newPlayer, PlayerState } from '../engine/players';
import { Credentials, FinalResults, GamePhase, GmRoom, Phase, phaseTitle, RecordedAction, roomPath, roomRequest, Seat } from '../rooms/api';
import { expectsChoiceResult, matchesPromptActions, PromptAttempt, PromptDetails, PromptProgress, PromptStep, promptKey, releasedDelivery } from '../rooms/delivery';
import { StorytellerMessageAlert, StorytellerMessages } from '../rooms/DirectMessages';
import { CreateRoom, GmRoomSettings } from '../rooms/GmControls';
import { PhaseIndicator } from '../rooms/PhaseIndicator';
import { PlayerDialog } from '../rooms/PlayerDialog';
import { PromptQueue, ResultTarget } from '../rooms/PromptQueue';
import { useRoomPublisher } from '../rooms/useRoom';
import { localGameKey, NightConfirmation, parseGameSave, RoleHandoff } from '../utils/gameSave';
import { shuffleNumberRange } from '../utils/shuffle';
import { AtNightScreen } from './AtNightScreen';
import { MAX_BLUFF_ROLES } from './BluffRoles';
import { DayScreen } from './DayScreen';
import { EndGameScreen } from './EndGameScreen';
import { PhaseFinishBar } from './PhaseFinishBar';
import { PlayerScreen, TraitPanel } from './PlayerScreen';
import { playerNameKey } from './PlayerAssignment';
import { RosterPlayer } from './PlayerReference';
import { StartGameScreen } from './StartGameScreen';
import { RoleBalance } from './WorkspaceDetails';

export const allCharacters: Character[] = [
  new Character('Gravekeeper', true, 'townsfolk'),
  new Character('Gossipmonger', true, 'townsfolk'),
  new Character('Ravenkeeper', true, 'townsfolk'),
  new Character('Investigator', true, 'townsfolk'),
  new Character('Bedmaker', true, 'townsfolk'),
  new Character('Medicine Doctor', true, 'townsfolk'),
  new Character('Hero', true, 'townsfolk'),
  new Character('Grandparent', true, 'townsfolk'),
  new Character('Oracle', true, 'townsfolk'),
  new Character('Townguard', true, 'townsfolk'),
  new Character('Dreamer', true, 'townsfolk'),
  new Character('Fortune Teller', true, 'townsfolk'),
  new Character('Poisoner', true, 'minion'),
  new Character('Spy', true, 'minion'),
  new Character('Assassin', true, 'minion'),
  new Character('Vampire Spawn', true, 'minion'),
  new Character('Mad Magician', true, 'villain'),
  new Character('Grim Reaper', true, 'villain'),
  new Character('Vampire', true, 'villain'),
  new Character('Cleric', true, 'outsiderGood'),
  new Character('Bard', true, 'outsiderGood'),
  new Character('Slayer', true, 'outsiderGood'),
  new Character('Mastermind', true, 'outsiderEvil'),
  new Character('Evil Twin', true, 'outsiderEvil'),
];

export const allTraits: Trait[] = [
  new Trait('Saint', true),
  new Trait('Recluse', true),
  new Trait('Drunk', true),
  new Trait('Lucky', true),
];

type Screen = 'players' | 'startGame' | 'day' | 'atNight' | 'endGame';
const phaseScreen = { lobby: 'players', opening: 'startGame', day: 'day', night: 'atNight' } as const;

const phases = {
  players: { label: 'Players', icon: '♙', title: 'Player roster', description: 'Deal the roles, track your players, and keep the town in order.' },
  startGame: { label: 'Start', icon: '⚐', title: 'Opening prompts', description: 'Prepare opening clues and send private role messages.' },
  day: { label: 'Day', icon: '☀', title: 'Day proceedings', description: 'Record accusations, run votes, and choose the day’s execution.' },
  atNight: { label: 'Night', icon: '☾', title: 'Night phase', description: 'Resolve player actions in order and record what happens before dawn.' },
  endGame: { label: 'End Game', icon: '⚑', title: 'End Game', description: 'Review the final roster and reveal the outcome when you’re ready.' },
};

type PlayerUndef = string | undefined;

type OnlineGame = { credentials: Credentials; initial: GmRoom; room: GmRoom; connectionError?: string; startHandoff?: (nextId: string) => void };

export const Game: FunctionComponent<{ online?: OnlineGame }> = ({ online }): ReactElement => {
  const [ characterSlots, setCharacters ] = useState([] as Character[]);
  const [playerStates, setPlayerStates] = useState<PlayerState[]>([]);
  const [ traits, setTraits ] = useState([] as Trait[]);
  const [ screen, setScreen ] = useState('players' as Screen);
  const [ gossipmongerChoices, setGossipmongerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ investigatorChoice, setInvestigatorChoice ] = useState<PlayerUndef>(undefined);
  const [ medicineDoctorChoices, setMedicineDoctorChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ grandParentChoice, setGrandParentChoice ] = useState<PlayerUndef>(undefined);
  const [ townguardChoices, setTownguardChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ fortuneTellerRegisterChoice, setFortuneTellerRegisterChoice ] = useState<PlayerUndef>(undefined);
  const [ executedToday, setExecutedToday ] = useState<PlayerUndef>(undefined);
  const [day, setDay] = useState<DayState>(emptyDay);
  const [ bardChoices, setBardChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ drunkFromBardChoice, setDrunkFromBardChoice ] = useState<PlayerUndef>(undefined);
  const [ fortuneTellerChoices, setFortuneTellerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ poisonerChoice, setPoisonerChoice ] = useState<PlayerUndef>(undefined);
  const [ spyChoice, setSpyChoice ] = useState<PlayerUndef>(undefined);
  const [ heroChoice, setHeroChoice ] = useState<PlayerUndef>(undefined);
  const [ignoreHeroAbility, setIgnoreHeroAbility] = useState(false);
  const [allowReaperAfterDayDeath, setAllowReaperAfterDayDeath] = useState(false);
  const [ clericChoice, setClericChoice ] = useState<PlayerUndef>(undefined);
  const [ madMagicianChoice, setMadMagicianChoice ] = useState<PlayerUndef>(undefined);
  const [ grimReaperChoice, setGrimReaperChoice ] = useState<PlayerUndef>(undefined);
  const [ vampireSpawnChoice, setVampireSpawnChoice ] = useState<PlayerUndef>(undefined);
  const [ vampireChoice, setVampireChoice ] = useState<PlayerUndef>(undefined);
  const [ assassinChoice, setAssassinChoice ] = useState<PlayerUndef>(undefined);
  const [ ravenkeeperChoice, setRavenkeeperChoice ] = useState<PlayerUndef>();
  const [ bedmakerChoices, setBedmakerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ assassinUsed, setAssassinUsed ] = useState(false);
  const [luckyUsedBy, setLuckyUsedBy] = useState<string[]>([]);
  const [grimSurvivedBy, setGrimSurvivedBy] = useState<string[]>([]);
  const [mastermindDay, setMastermindDay] = useState(false);
  const [winner, setWinner] = useState<'good' | 'evil'>();
  const [publishedResults, setPublishedResults] = useState<FinalResults>();
  const finalResults = online?.room.finalResults ?? publishedResults;
  const [offlineDeadAtStart, setOfflineDeadAtStart] = useState<string[]>();
  const [nightConfirmations, setNightConfirmations] = useState<NightConfirmation[]>([]);
  const [reviewNightDeaths, setReviewNightDeaths] = useState(false);
  const [dayStartedWithDeaths, setDayStartedWithDeaths] = useState<string[]>();
  const [roleHandoff, setRoleHandoff] = useState<RoleHandoff>();
  const [restoreError, setRestoreError] = useState('');
  const [localSaveError, setLocalSaveError] = useState('');
  const [localSnapshot] = useState(() => {
    if (online) return null;
    try { return localStorage.getItem(localGameKey); } catch { return null; }
  });

  const [createRoom, setCreateRoom] = useState(false);
  const [roomSettings, setRoomSettings] = useState(false);
  const [messagePanel, setMessagePanel] = useState<{ recipient?: string }>();
  const [removingPlayer, setRemovingPlayer] = useState<Seat>();
  const [wideRoster, setWideRoster] = useState(false);
  const [ready, setReady] = useState(false);
  const [live, setLive] = useState<GamePhase>(() => ({ phase: online?.initial.phase ?? 'lobby', turn: online?.initial.turn ?? 0 }));
  const [finishedOpening, setFinishedOpening] = useState(false);
  const [promptProgress, setPromptProgress] = useState<PromptProgress>(() => ({
    turn: online?.initial.turn ?? 0, sent: [], skipped: [],
    legacy: online?.initial.phase === 'opening' || online?.initial.phase === 'night',
  }));
  const [liveDelivery, setLiveDelivery] = useState<{ turn: number; steps: PromptStep[] }>({ turn: -1, steps: [] });
  const seenAnswers = useRef(new Set<string>());
  const receiveDelivery = useCallback((turn: number, steps: PromptStep[]) => setLiveDelivery({ turn, steps }), []);
  const seats = online?.room.seats;
  const byName = new Map(playerStates.map(player => [playerNameKey(player.name), player]));
  const stateFor = (name?: string) => name ? byName.get(playerNameKey(name)) : undefined;
  const characters = characterSlots.map(character => {
    const player = stateFor(character.player);
    if (!player || (player.dead === character.killed && player.finalVoteUsed === character.finalVoteUsed)) return character;
    const view = character.copy();
    view.killed = player.dead;
    view.finalVoteUsed = player.finalVoteUsed;
    return view;
  });

  const clearRoleChoice = (role?: string) => {
    const clear: Record<string, () => void> = {
      Poisoner: () => setPoisonerChoice(undefined), Spy: () => setSpyChoice(undefined), Assassin: () => setAssassinChoice(undefined),
      Hero: () => setHeroChoice(undefined), Cleric: () => setClericChoice(undefined), 'Mad Magician': () => setMadMagicianChoice(undefined),
      'Grim Reaper': () => setGrimReaperChoice(undefined), Vampire: () => { setVampireChoice(undefined); setVampireSpawnChoice(undefined); },
      Ravenkeeper: () => setRavenkeeperChoice(undefined), Bedmaker: () => setBedmakerChoices([undefined, undefined]),
      Bard: () => { setBardChoices([undefined, undefined]); setDrunkFromBardChoice(undefined); },
      'Fortune Teller': () => { setFortuneTellerChoices([undefined, undefined]); setFortuneTellerRegisterChoice(undefined); },
      Gossipmonger: () => setGossipmongerChoices([undefined, undefined]), Townguard: () => setTownguardChoices([undefined, undefined]),
      Grandparent: () => setGrandParentChoice(undefined), Investigator: () => setInvestigatorChoice(undefined),
      'Medicine Doctor': () => setMedicineDoctorChoices([undefined, undefined]),
    };
    if (role) clear[role]?.();
  };
  const advanceAssignment = (...names: (string | undefined)[]) => {
    const keys = names.flatMap(name => name ? [playerNameKey(name)] : []);
    setPlayerStates(current => current.map(player => keys.includes(playerNameKey(player.name))
      ? { ...player, assignmentVersion: player.assignmentVersion + 1 } : player));
  };

  useEffect(() => {
    const media = window.matchMedia?.('(min-width: 1320px)');
    if (!media) return;
    const update = () => setWideRoster(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const updateCharacter = (index: number, character: Character) => {
    const previous = characters[index];
    const previousName = previous?.player;
    const nextName = character.player?.trim();
    const renamed = !online && !!previousName && !!nextName && previousName !== nextName &&
      (!stateFor(nextName) || playerNameKey(previousName) === playerNameKey(nextName));
    if (nextName) {
      setPlayerStates(current => {
        const nextKey = playerNameKey(nextName);
        const samePlayer = !!previousName && playerNameKey(previousName) === nextKey;
        const existing = current.find(player => playerNameKey(player.name) === nextKey);
        if (existing) {
          if (!samePlayer) return current;
          const deadChanged = character.killed !== previous.killed;
          return current.map(player => player.id === existing.id ? { ...player, name: renamed ? nextName : player.name,
            dead: deadChanged ? character.killed : player.dead, publicDead: deadChanged ? character.killed : player.publicDead,
            finalVoteUsed: character.finalVoteUsed } : player);
        }
        const previousPlayer = renamed && current.find(player => playerNameKey(player.name) === playerNameKey(previousName));
        if (previousPlayer) return current.map(player => player.id === previousPlayer.id ? { ...player, name: nextName } : player);
        const seat = seats?.find(player => playerNameKey(player.name) === nextKey);
        return [...current, { ...newPlayer(nextName, seat?.id), dead: samePlayer && character.killed,
          publicDead: samePlayer && character.killed, finalVoteUsed: samePlayer && character.finalVoteUsed }];
      });
    }
    setCharacters(current => current.map((entry, i) => i === index ? character : entry));
    if (previousName !== character.player && !renamed) {
      clearRoleChoice(previous?.role);
      advanceAssignment(previousName, character.player);
    }
    if (!previousName || previousName === character.player || characters.some((entry, i) => i !== index && entry.player === previousName)) return;
    const updatePlayerName = (name: PlayerUndef) => name === previousName ? (renamed ? nextName : undefined) : name;
    if (renamed) setTraits(current => current.map(trait => {
      if (!trait.player || playerNameKey(trait.player) !== playerNameKey(previousName)) return trait;
      const updated = trait.copy();
      updated.player = nextName;
      return updated;
    }));
    [setInvestigatorChoice, setGrandParentChoice, setFortuneTellerRegisterChoice, setExecutedToday,
      setDrunkFromBardChoice, setPoisonerChoice, setSpyChoice, setHeroChoice, setClericChoice, setMadMagicianChoice,
      setGrimReaperChoice, setVampireSpawnChoice, setVampireChoice, setAssassinChoice, setRavenkeeperChoice,
    ].forEach(setChoice => setChoice(updatePlayerName));
    [setGossipmongerChoices, setMedicineDoctorChoices, setTownguardChoices, setBardChoices,
      setFortuneTellerChoices, setBedmakerChoices,
    ].forEach(setChoice => setChoice(([first, second]) => !renamed && (first === previousName || second === previousName)
      ? [undefined, undefined] : [updatePlayerName(first), updatePlayerName(second)]));
  };

  const updateBluff = (index: number, selected: boolean) => {
    setCharacters(current => {
      const character = current[index];
      if (!character?.unused || !character.isGood || character.sharedWithVillainIfUnused === selected) return current;
      if (selected && current.filter(entry => entry.unused && entry.isGood && entry.sharedWithVillainIfUnused).length >= MAX_BLUFF_ROLES) return current;
      const updated = character.copy();
      updated.sharedWithVillainIfUnused = selected;
      return current.map((entry, i) => i === index ? updated : entry);
    });
  };

  const updateTrait = (index: number, trait: Trait) => {
    setTraits(current => current.map((entry, i) => i === index ? trait : entry));
  };

  const changeRole = (name: string, index?: number) => {
    const previousIndex = characters.findIndex(character => playerNameKey(character.player ?? '') === playerNameKey(name));
    if (previousIndex === index) return;
    const previous = characters[previousIndex];
    if (index === undefined) {
      if (previous) updateCharacter(previousIndex, previous.withAssignment());
    } else {
      const destination = characters[index];
      if (!destination || (previous && destination.player)) return;
      if (previous) {
        clearRoleChoice(previous.role);
        clearRoleChoice(destination.role);
        advanceAssignment(name);
        setCharacters(current => current.map((entry, entryIndex) => entryIndex === index ? entry.withAssignment(name, previous)
          : entryIndex === previousIndex ? entry.withAssignment() : entry));
      } else {
        updateCharacter(index, destination.withAssignment(name));
      }
    }
  };

  const removePlayer = ({ name, seat }: RosterPlayer) => {
    const matches = (candidate?: string) => !!candidate && playerNameKey(candidate) === playerNameKey(name);
    const id = stateFor(name)?.id;
    const index = characters.findIndex(character => matches(character.player));
    if (index !== -1) {
      updateCharacter(index, characters[index].withAssignment());
    }
    setTraits(current => current.map(trait => {
      if (!matches(trait.player)) return trait;
      const unassigned = trait.copy();
      unassigned.player = undefined;
      return unassigned;
    }));
    setLuckyUsedBy(current => current.filter(name => name !== id && !matches(name)));
    setGrimSurvivedBy(current => current.filter(entry => entry !== id));
    setPlayerStates(current => current.filter(player => !matches(player.name)));
    setDay(current => ({ ...current, execution: current.execution === id ? undefined : current.execution,
      activeVote: current.accusations.some(entry => entry.accuserId === current.activeVote && entry.accusedId === id) ? undefined : current.activeVote }));
    setPromptProgress(current => current.deadAtStart ? { ...current, deadAtStart: current.deadAtStart.filter(name => name !== id && !matches(name)) } : current);
    setRemovingPlayer(seat);
  };

  useEffect(() => {
    if (removingPlayer && seats && !seats.some(seat => seat.id === removingPlayer.id)) setRemovingPlayer(undefined);
  }, [removingPlayer, seats]);

  useEffect(() => {
    if (!ready || !seats?.length) return;
    setPlayerStates(current => {
      const known = new Set(current.map(player => playerNameKey(player.name)));
      const joined = seats.filter(seat => seat.approved && seat.id !== removingPlayer?.id && !known.has(playerNameKey(seat.name)));
      return joined.length ? [...current, ...joined.map(seat => newPlayer(seat.name, seat.id))] : current;
    });
  }, [ready, seats, removingPlayer]);

  const idFor = (name?: string) => stateFor(name)?.id;
  const idsFor = (names: (string | undefined)[]) => names.flatMap(name => idFor(name) ?? []);
  const enginePlayers = playerStates.map(player => {
    const character = characters.find(character => player.id === idFor(character.player));
    return { id: player.id, name: player.name, dead: player.dead, role: character?.role, type: character?.type, good: character?.isGood ?? false };
  });
  const actualDeaths = playerStates.filter(player => player.dead).map(player => player.id);
  const vampire = enginePlayers.find(player => player.role === 'Vampire');
  const openingSpawnTargets = vampire ? vampireTargets(enginePlayers, vampire.id, new Set(actualDeaths)).spawn : [];
  const startDeaths = promptProgress.deadAtStart?.map(key => idFor(key) ?? key);
  const nightInput = {
    players: enginePlayers, traits: traits.flatMap(trait => {
      const playerId = idFor(trait.player);
      return playerId ? [{ role: trait.role, playerId }] : [];
    }),
    deadAtStart: (online ? startDeaths : offlineDeadAtStart) ?? actualDeaths,
    skipped: characters.flatMap(character => {
      const key = JSON.stringify([character.role, character.player]);
      const step = liveDelivery.turn === live.turn ? liveDelivery.steps.find(entry => entry.id === key) : undefined;
      const closedWithoutReply = promptProgress.done?.[key] && (!step || step.needsReply || step.gmWait);
      return promptProgress.skipped.includes(key) || closedWithoutReply ? idFor(character.player) ?? [] : [];
    }),
    choices: { executed: day.closed ? day.executed?.id : idFor(executedToday), grandchild: idFor(grandParentChoice), townguard: idsFor(townguardChoices),
      poisoner: idFor(poisonerChoice), bard: idsFor(bardChoices), bardDrunk: idFor(drunkFromBardChoice), spy: idFor(spyChoice),
      fortuneTeller: idsFor(fortuneTellerChoices), hero: idFor(heroChoice), cleric: idFor(clericChoice), spawn: idFor(vampireSpawnChoice),
      villain: idFor(madMagicianChoice ?? grimReaperChoice ?? vampireChoice), assassin: idFor(assassinChoice),
      ravenkeeper: idFor(ravenkeeperChoice), bedmaker: idsFor(bedmakerChoices) },
    assassinUsed, ignoreHeroAbility, allowReaperAfterDayDeath, luckyUsedBy: luckyUsedBy.map(key => idFor(key) ?? key), grimSurvivedBy,
    mastermindDay, executionResolved: day.closed,
    dayDeath: !!dayStartedWithDeaths && ((online ? startDeaths : offlineDeadAtStart) ?? actualDeaths)
      .some(id => !dayStartedWithDeaths.includes(id)),
  };
  const night = resolveNight(nightInput);
  const unconfirmedNightDeaths = live.phase === 'night' && !Object.values(night.waiting).some(Boolean)
    ? night.outcomes.flatMap(outcome => {
      const player = playerStates.find(entry => entry.id === outcome.playerId);
      return player && outcome.publicDead && !player.publicDead ? [{ player, outcome }] : [];
    }) : [];
  useEffect(() => {
    if (live.phase !== 'night' || !nightConfirmations.length) return;
    const invalidated = nightConfirmations.filter(mark => !night.outcomes.some(outcome => outcome.playerId === mark.id &&
      outcome.dead === mark.dead && outcome.publicDead === mark.publicDead));
    if (!invalidated.length) return;
    setPlayerStates(current => current.map(player => {
      const mark = invalidated.find(entry => entry.id === player.id && entry.dead === player.dead && entry.publicDead === player.publicDead);
      return mark ? { ...player, dead: mark.previousDead, publicDead: mark.previousPublicDead } : player;
    }));
    setNightConfirmations(current => current.filter(mark => !invalidated.includes(mark)));
  }, [live.phase, night.outcomes, nightConfirmations]);
  const handoffRole = (from: string, to: string) => {
    const inherited = characters.find(character => idFor(character.player) === from);
    const replaced = characters.find(character => idFor(character.player) === to);
    if (!inherited || !replaced) return;
    if (online && inherited.player && replaced.player) setRoleHandoff({ turn: live.turn + 1, player: replaced.player, role: inherited.role,
      previousPlayer: inherited.player, villain: inherited.type === 'minion' ? characters.find(character => character.type === 'villain')?.player : undefined });
    clearRoleChoice(inherited.role);
    clearRoleChoice(replaced.role);
    advanceAssignment(inherited.player, replaced.player);
    setCharacters(current => current.map(character => {
      if (character.role === inherited.role && character.player === inherited.player) return character.withAssignment(replaced.player, replaced);
      if (character.role === replaced.role && character.player === replaced.player) return character.withAssignment();
      return character;
    }));
  };
  const convertVampireSpawn = (playerId: string) => {
    const replaced = characters.find(character => idFor(character.player) === playerId);
    if (!replaced?.player) return;
    clearRoleChoice(replaced.role);
    advanceAssignment(replaced.player);
    setCharacters(current => {
      const vacant = current.findIndex(character => character.role === 'Vampire Spawn' && character.unused);
      const slot = current[vacant] ?? new Character('Vampire Spawn', true, 'minion');
      const spawn = slot.withAssignment(replaced.player);
      const updated = current.map((character, index) => index === vacant ? spawn
        : character.role === replaced.role && character.player === replaced.player ? character.withAssignment() : character);
      if (vacant < 0) {
        spawn.randomNumber = 1 + Math.max(0, ...[...current, ...traits].map(entry => entry.randomNumber));
        updated.push(spawn);
      }
      return updated;
    });
  };
  const commitNight = (playersAtEnd = playerStates) => {
    if (online && live.phase !== 'night') return;
    setAssassinUsed(night.assassinUsed);
    setLuckyUsedBy(night.luckyUsedBy);
    setGrimSurvivedBy(current => Array.from(new Set([...current, ...night.grimSurvivedBy.filter(id =>
      playersAtEnd.some(player => player.id === id && player.publicDead && !player.dead))])));
    if (night.magicianSuccession && playersAtEnd.some(player => player.id === night.magicianSuccession?.from && player.dead)) {
      handoffRole(night.magicianSuccession.from, night.magicianSuccession.to);
    }
    const executed = playersAtEnd.find(player => player.id === idFor(executedToday));
    const confirmedExecution = executed?.dead && night.outcomes.some(outcome => outcome.playerId === executed.id &&
      outcome.dead && outcome.causes.includes('Executed Today'));
    const verdict = day.closed ? undefined : mastermindDay ? (confirmedExecution ? 'evil' : 'good') : confirmedExecution ? night.verdict : undefined;
    if (verdict === 'last-day') setMastermindDay(true);
    else if (verdict === 'good' || verdict === 'evil') { setWinner(verdict); setMastermindDay(false); }
    setExecutedToday(undefined);
    if (!online && live.phase !== 'night') {
      setOfflineDeadAtStart(actualDeaths);
      const succession = resolveNight({ ...nightInput, choices: {}, deadAtStart: actualDeaths, skipped: [] }).twinSuccession;
      if (succession) handoffRole(succession.from, succession.to);
    }
  };

  const snapshot = JSON.stringify({
      characters: characters.map(c => c.json()),
      playerStates,
      traits: traits.map(t => t.json()),
      gossipmongerChoices,
      investigatorChoice,
      medicineDoctorChoices,
      grandParentChoice,
      townguardChoices,
      fortuneTellerRegisterChoice,
      executedToday,
      day, localPhase: online ? undefined : live,
      bardChoices,
      drunkFromBardChoice,
      fortuneTellerChoices,
      poisonerChoice,
      spyChoice,
      heroChoice,
      ignoreHeroAbility,
      allowReaperAfterDayDeath,
      clericChoice,
      madMagicianChoice,
      grimReaperChoice,
      vampireSpawnChoice,
      vampireChoice,
      assassinChoice,
      bedmakerChoices,
      assassinUsed,
      luckyUsedBy,
      grimSurvivedBy, mastermindDay, winner,
      offlineDeadAtStart, dayStartedWithDeaths, roleHandoff, nightConfirmations,
      night: live.phase === 'night' ? nightInput : undefined,
      ravenkeeperChoice,
      promptProgress: online ? promptProgress : undefined,
  });

  const offline = !online;
  const restore = useCallback((json: ReturnType<typeof parseGameSave>) => {
    setCharacters(json.characters);
    setPlayerStates(json.playerStates);
    setTraits(json.traits);
    setGossipmongerChoices(json.gossipmongerChoices);
    setInvestigatorChoice(json.investigatorChoice);
    setMedicineDoctorChoices(json.medicineDoctorChoices);
    setGrandParentChoice(json.grandParentChoice);
    setTownguardChoices(json.townguardChoices);
    setFortuneTellerRegisterChoice(json.fortuneTellerRegisterChoice);
    setExecutedToday(json.executedToday);
    setDay(json.day);
    if (offline && json.localPhase) setLive(json.localPhase);
    setBardChoices(json.bardChoices);
    setDrunkFromBardChoice(json.drunkFromBardChoice);
    setFortuneTellerChoices(json.fortuneTellerChoices);
    setPoisonerChoice(json.poisonerChoice);
    setSpyChoice(json.spyChoice);
    setHeroChoice(json.heroChoice);
    setIgnoreHeroAbility(json.ignoreHeroAbility);
    setAllowReaperAfterDayDeath(json.allowReaperAfterDayDeath);
    setClericChoice(json.clericChoice);
    setMadMagicianChoice(json.madMagicianChoice);
    setGrimReaperChoice(json.grimReaperChoice);
    setVampireSpawnChoice(json.vampireSpawnChoice);
    setVampireChoice(json.vampireChoice);
    setAssassinChoice(json.assassinChoice);
    setBedmakerChoices(json.bedmakerChoices);
    setAssassinUsed(json.assassinUsed);
    setLuckyUsedBy(json.luckyUsedBy.map(key => json.playerStates.find(player => playerNameKey(player.name) === playerNameKey(key))?.id ?? key));
    setGrimSurvivedBy(json.grimSurvivedBy);
    setMastermindDay(json.mastermindDay);
    setWinner(json.winner);
    setOfflineDeadAtStart(json.offlineDeadAtStart);
    setNightConfirmations(json.nightConfirmations);
    setDayStartedWithDeaths(json.dayStartedWithDeaths);
    setRoleHandoff(json.roleHandoff);
    setRavenkeeperChoice(json.ravenkeeperChoice);
    if (json.promptProgress) setPromptProgress(json.promptProgress);
  }, [offline]);

  const initialSnapshot = offline ? localSnapshot : online.initial.snapshot;
  const initialPlayers = online?.initial.players;
  useEffect(() => {
    if (initialSnapshot !== null) {
      try {
        restore(parseGameSave(initialSnapshot));
        setReady(true);
        return;
      } catch (error) {
        setRestoreError(error instanceof Error ? error.message : 'Unable to restore the game.');
        if (!offline) return;
      }
    }
    const includedCharacters = allCharacters.filter(character => character.includeInGame).map(character => character.copy());
    const includedTraits = allTraits.filter(trait => trait.includeInGame).map(trait => trait.copy());
    const randomRange = shuffleNumberRange(1, includedCharacters.length + includedTraits.length);
    includedCharacters.forEach((character, index) => character.randomNumber = randomRange[index]);
    includedTraits.forEach((trait, index) => trait.randomNumber = randomRange[index + includedCharacters.length]);
    setCharacters(includedCharacters);
    if (initialPlayers?.length) setPlayerStates(initialPlayers.map(player => newPlayer(player.name, player.id)));
    setTraits(includedTraits);
    setReady(true);
  }, [initialPlayers, initialSnapshot, offline, restore]);

  useEffect(() => {
    if (!offline || !ready) return;
    try {
      localStorage.setItem(localGameKey, snapshot);
      setLocalSaveError('');
    } catch {
      setLocalSaveError('This browser could not save the local game.');
    }
  }, [offline, ready, snapshot]);

  const remoteAnswers = online?.room.answers;
  const selectAction = useCallback((action: string, value?: string) => {
    const single = {
      poisoner: setPoisonerChoice, spy: setSpyChoice, assassin: setAssassinChoice, hero: setHeroChoice,
      cleric: setClericChoice, magician: setMadMagicianChoice, reaper: setGrimReaperChoice,
      vampire: setVampireChoice, spawn: setVampireSpawnChoice, ravenkeeper: setRavenkeeperChoice,
    };
    const pairs = {
      gossipmonger: setGossipmongerChoices, townguard: setTownguardChoices, bard: setBardChoices,
      fortune: setFortuneTellerChoices, bedmaker: setBedmakerChoices,
    };
    const setter = single[action as keyof typeof single];
    if (setter) setter(value);
    else {
      const [group, index] = action.split('-');
      const setPair = pairs[group as keyof typeof pairs];
      if (setPair && (index === '0' || index === '1')) setPair(([first, second]) => index === '0' ? [value, second] : [first, value]);
    }
  }, []);
  useEffect(() => {
    if (!ready || !remoteAnswers || removingPlayer) return;
    const answerKey = (answer: (typeof remoteAnswers)[number]) => JSON.stringify([answer.instanceId, answer.turn, answer.name, answer.action, answer.value]);
    const currentKeys = new Set(remoteAnswers.map(answerKey));
    seenAnswers.current.forEach(key => { if (!currentKeys.has(key)) seenAnswers.current.delete(key); });
    for (const answer of remoteAnswers) {
      const key = answerKey(answer);
      if (answer.turn !== live.turn || seenAnswers.current.has(key)) continue;
      if (answer.role && !characters.some(character => character.role === answer.role && character.player &&
        playerNameKey(character.player) === playerNameKey(answer.name))) continue;
      const owner = playerStates.find(player => player.id === answer.playerId || playerNameKey(player.name) === playerNameKey(answer.name));
      if (answer.assignmentVersion !== undefined && owner?.assignmentVersion !== answer.assignmentVersion) continue;
      const attempt = promptProgress.attempts?.[JSON.stringify([answer.role, owner?.name ?? answer.name])];
      if (attempt && (attempt.manual || attempt.reset || attempt.version !== answer.promptVersion)) continue;
      const target = characters.find(character => character.player?.trim().toLowerCase() === answer.value.toLowerCase());
      if (!target?.player) continue;
      selectAction(answer.action, target.player);
      seenAnswers.current.add(key);
    }
  }, [characters, live.turn, playerStates, promptProgress.attempts, ready, remoteAnswers, removingPlayer, selectAction]);

  const players = characters.filter(character => character.player?.trim());
  const roster = playerStates.map(player => ({ id: player.id, name: player.name, killed: player.publicDead,
    finalVoteUsed: player.finalVoteUsed, assignmentVersion: player.assignmentVersion }));
  const publishingPhase = live.phase === 'opening' || live.phase === 'night';
  const queueReady = liveDelivery.turn === live.turn;
  const steps = publishingPhase && queueReady ? liveDelivery.steps : [];
  const progress: PromptProgress = promptProgress.turn === live.turn ? promptProgress : { turn: live.turn, sent: [], skipped: [] };
  const entries = releasedDelivery(steps, progress);
  const conversion = live.phase === 'night' ? day.vampireConversion : undefined;
  const convertedPlayer = playerStates.find(player => player.id === conversion?.targetId);
  const convertingVampire = playerStates.find(player => player.id === conversion?.vampireId);
  const delivery = players.map(character => {
    const entry = entries.find(item => item.name === character.player);
    const messages = [...(entry?.messages ?? [])];
    if (roleHandoff?.turn === live.turn) {
      if (character.player === roleHandoff.player && character.role === roleHandoff.role) {
        messages.unshift(`You are now the ${roleHandoff.role}, taking over from ${roleHandoff.previousPlayer}.`);
      }
      if (roleHandoff.villain && character.player === roleHandoff.villain && character.type === 'villain') {
        messages.unshift(`${roleHandoff.player} is now your ${roleHandoff.role} Minion.`);
      }
    }
    if (convertedPlayer && convertingVampire) {
      if (character.role === 'Vampire Spawn' && idFor(character.player) === convertedPlayer.id) {
        messages.unshift(`You are now a Vampire Spawn because the town executed you after the Vampire marked you. ${convertingVampire.name} is your Vampire. You are on the evil team, remain dead, and keep your current final vote status.`);
      }
      if (character.role === 'Vampire' && idFor(character.player) === convertingVampire.id) {
        messages.unshift(`${convertedPlayer.name} was executed after you marked them. They are now your Vampire Spawn and know you are the Vampire. They remain dead and are on your team.`);
      }
    }
    return { name: character.player!, role: character.role, messages, actions: entry?.actions ?? [], ...(entry?.runs && { runs: entry.runs }) };
  });
  const manualActions: RecordedAction[] = steps.flatMap(step => {
    const attempt = progress.attempts?.[step.id];
    if (attempt && !attempt.manual) return [];
    if (step.blocked || step.needsReply || !step.selectedTargets.length || progress.skipped.includes(step.id) ||
      (!progress.legacy && !progress.sent.includes(step.id))) return [];
    const actions = step.entries.find(entry => entry.name === step.player)?.actions ?? [];
    if (actions.length !== step.selectedTargets.length) return [];
    return [{ name: step.player, role: step.role, selections: actions.map((action, index) => ({ action: action.id, value: step.selectedTargets[index] })) }];
  });
  const revision = online?.initial.revision ?? 0;
  const synced = useRoomPublisher(online?.credentials, revision, online && ready && !finalResults && (!publishingPhase || queueReady)
    ? { ...live, snapshot, roster, delivery, manualActions, removeSeat: removingPlayer?.id } : undefined, !!initialSnapshot);
  const gameNumber = online?.room.gameNumber;
  const connectedNames = seats?.filter(seat => seat.approved).map(seat => seat.name) ?? [];
  const playerRoles = new Map(players.map(({ player, role }) => [playerNameKey(player!), role]));
  const receipts = online?.room.turn === live.turn ? online.room.promptReceipts ?? [] : [];
  const stepMatches = (step: PromptStep, name: string, role: string) => step.role === role && playerNameKey(step.player) === playerNameKey(name);
  const choiceReplies = online?.room.choiceReplies?.filter(reply => {
    const step = steps.find(entry => stepMatches(entry, reply.name, reply.role));
    const attempt = step && progress.attempts?.[step.id];
    return reply.turn === live.turn && expectsChoiceResult(reply.role) && (!attempt || (!attempt.manual && attempt.version === reply.promptVersion));
  }) ?? [];
  const results: { reply: ResultTarget; draft?: PromptStep['result'] }[] = choiceReplies.map(reply => ({
    reply, draft: steps.find(step => step.role === reply.role && playerNameKey(step.player) === playerNameKey(reply.name))?.result,
  }));
  for (const step of steps) {
    const attempt = progress.attempts?.[step.id];
    if (attempt && !attempt.manual) continue;
    if (step.needsReply || step.blocked || progress.skipped.includes(step.id) || (!progress.legacy && !progress.sent.includes(step.id)) ||
      !step.entries.some(entry => entry.actions.some(action => action.expectsResult)) ||
      results.some(({ reply }) => reply.role === step.role && playerNameKey(reply.name) === playerNameKey(step.player))) continue;
    const seat = seats?.find(seat => playerNameKey(seat.name) === playerNameKey(step.player));
    if (!seat) continue;
    const result = online?.room.turn === live.turn ? [...online.room.manualResults ?? []].reverse().find(entry => entry.seatId === seat.id && entry.role === step.role &&
      JSON.stringify(entry.targets) === JSON.stringify(step.selectedTargets)) : undefined;
    results.push({ reply: { id: seat.id, name: seat.name, role: step.role, turn: live.turn, expectsResult: true, manualTargets: step.selectedTargets,
      waitingForPhone: !seat.approved,
      result: result?.result, acknowledged: result?.acknowledged }, draft: step.result });
  }
  const promptComplete = (step: PromptStep) => {
    const manual = progress.done?.[step.id];
    if (manual !== undefined) return manual;
    if (progress.skipped.includes(step.id)) return true;
    const attempt = progress.attempts?.[step.id];
    if (step.needsReply || step.gmWait) return false;
    const result = results.find(({ reply }) => stepMatches(step, reply.name, reply.role));
    if (result?.reply.expectsResult && !result.reply.result) return false;
    if (!attempt) return !!progress.legacy || progress.sent.includes(step.id);
    if (attempt.reset || !matchesPromptActions(attempt, step)) return false;
    if (attempt.manual) return true;
    if (attempt.choice) return receipts.some(receipt => receipt.promptKey === step.id && receipt.promptVersion === attempt.version && receipt.status === 'answered');
    return attempt.messages.filter(message => message.text.trim()).every(message => receipts.some(receipt =>
      receipt.promptKey === step.id && receipt.promptVersion === attempt.version && playerNameKey(receipt.name) === playerNameKey(message.name)));
  };
  const transitionReady = ready && (!online || synced.settled);
  const canFinish = transitionReady && (!online || (queueReady && !removingPlayer && steps.every(promptComplete)));
  const canOverrideNight = transitionReady && (!online || (live.phase === 'night' && queueReady));
  const toggleVillainRuling = (toggle: React.Dispatch<React.SetStateAction<boolean>>) => {
    const villain = characters.find(character => character.type === 'villain' && character.player);
    if (!villain || !canOverrideNight) return;
    toggle(current => !current);
    clearRoleChoice(villain.role);
    if (!online) return;
    const id = promptKey(villain);
    setPromptProgress(current => {
      const done = { ...current.done };
      delete done[id];
      return { ...current, done, sent: current.sent.filter(key => key !== id), skipped: current.skipped.filter(key => key !== id),
        attempts: { ...current.attempts, [id]: { version: (current.attempts?.[id]?.version ?? 0) + 1, messages: [], reset: true } } };
    });
  };
  const changePhase = (phase: Phase, deaths = actualDeaths, skipNight = false) => {
    const turn = live.turn + 1;
    if (live.phase === 'opening' && phase !== 'opening') setFinishedOpening(true);
    if (phase === 'day') {
      const openingTargetId = idFor(vampireSpawnChoice);
      const openingMark = live.phase === 'opening' && vampire && openingTargetId && openingSpawnTargets.includes(openingTargetId) &&
        !characters.some(character => character.type === 'minion' && character.player) &&
        !nightInput.skipped.includes(vampire.id) && !nightInput.traits.some(trait => trait.playerId === vampire.id && trait.role === 'Drunk')
        ? { vampireId: vampire.id, targetId: openingTargetId } : undefined;
      const mark = live.phase === 'night' ? night.vampireMark : openingMark;
      const owner = playerStates.find(player => player.id === mark?.vampireId);
      setDayStartedWithDeaths(deaths);
      setDay({ ...emptyDay, poisoned: live.phase === 'night' ? night.poisoned : undefined,
        vampireMark: mark && owner && !deaths.includes(owner.id) && !deaths.includes(mark.targetId)
          ? { ...mark, assignmentVersion: owner.assignmentVersion } : undefined });
      setExecutedToday(undefined);
      setVampireSpawnChoice(undefined);
    }
    const deadAtStart = phase === 'night' ? deaths : undefined;
    if (deadAtStart) {
      if (!online) setOfflineDeadAtStart(deadAtStart);
      const succession = !skipNight && resolveNight({ ...nightInput, choices: {}, deadAtStart, skipped: [] }).twinSuccession;
      if (succession) handoffRole(succession.from, succession.to);
    }
    setLive({ phase, turn });
    setNightConfirmations([]);
    setScreen(phaseScreen[phase]);
    setPromptProgress({ turn, sent: [], skipped: [], deadAtStart });
    seenAnswers.current.clear();
  };
  const resolveNightAndClearChoices = (playersAtEnd = playerStates) => {
    commitNight(playersAtEnd);
    setIgnoreHeroAbility(false);
    setAllowReaperAfterDayDeath(false);
    [setDrunkFromBardChoice, setPoisonerChoice, setSpyChoice, setHeroChoice, setClericChoice, setMadMagicianChoice,
      setGrimReaperChoice, setVampireSpawnChoice, setVampireChoice, setAssassinChoice, setRavenkeeperChoice]
      .forEach(setChoice => setChoice(undefined));
    [setBardChoices, setFortuneTellerChoices, setBedmakerChoices].forEach(setChoice => setChoice([undefined, undefined]));
  };
  const finishNight = (recordDeaths: boolean) => {
    if (!canFinish || live.phase !== 'night') return;
    const deaths = new Map(recordDeaths ? unconfirmedNightDeaths.map(({ outcome }) => [outcome.playerId, outcome]) : []);
    const playersAtEnd = deaths.size ? playerStates.map(player => {
      const outcome = deaths.get(player.id);
      return outcome ? { ...player, dead: outcome.dead, publicDead: outcome.publicDead } : player;
    }) : playerStates;
    if (deaths.size) setPlayerStates(playersAtEnd);
    resolveNightAndClearChoices(playersAtEnd);
    changePhase('day', playersAtEnd.filter(player => player.dead).map(player => player.id));
    setReviewNightDeaths(false);
  };
  const dayPlayers = playerStates;
  const execution = dayPlayers.find(player => player.id === day.execution && !player.publicDead);
  const dayActive = live.phase === 'day' && !day.closed && !winner;
  const vampireMark = day.vampireMark;
  const markingVampire = dayPlayers.find(player => player.id === vampireMark?.vampireId && player.id === vampire?.id &&
    !player.dead && player.assignmentVersion === vampireMark?.assignmentVersion);
  const livingSpawnTargets = markingVampire ? vampireTargets(enginePlayers, markingVampire.id, new Set(actualDeaths)).spawn : [];
  const markedPlayer = markingVampire && dayPlayers.find(player => player.id === vampireMark?.targetId &&
    !player.publicDead && livingSpawnTargets.includes(player.id));
  const dayExecution = resolveDayExecution({ ...nightInput, executed: execution?.id, poisoned: day.poisoned });
  const markedExecution = !!markedPlayer && dayExecution.target?.id === markedPlayer.id;
  const createsSpawn = markedExecution && dayExecution.died && !dayExecution.verdict && !!dayExecution.target?.role;
  const recordAccusation = (accuserId: string, accusedId: string) => {
    const accuser = dayPlayers.find(player => player.id === accuserId && !player.publicDead);
    const accused = dayPlayers.find(player => player.id === accusedId);
    if (!dayActive || !accuser || !accused) return;
    setDay(current => current.accusations.some(entry => entry.accuserId === accuserId) ? current : { ...current,
      accusations: [...current.accusations, { accuserId, accuser: accuser.name, accusedId, accused: accused.name }] });
  };
  const changeDayVote = (accuserId?: string) => {
    if (!dayActive) return;
    setDay(current => {
      if (!accuserId) return { ...current, activeVote: undefined };
      const entry = current.accusations.find(row => row.accuserId === accuserId && !row.voted);
      if (current.activeVote || !entry || !dayPlayers.some(player => player.id === entry.accusedId)) return current;
      return { ...current, activeVote: accuserId, accusations: current.accusations.map(row => row === entry ? { ...row, voted: true } : row) };
    });
  };
  const finishDay = () => {
    if (!dayActive || !transitionReady) return;
    const result = dayExecution;
    const target = result.target;
    const gameOverReason = result.verdict === 'good' || result.verdict === 'evil' ? result.reason : undefined;
    const vampireConversion = createsSpawn && markingVampire && target?.role
      ? { vampireId: markingVampire.id, targetId: target.id, previousRole: target.role } : undefined;
    setDay(current => ({ ...current, activeVote: undefined, closed: true, vampireConversion,
      executed: target ? { id: target.id, name: target.name, role: target.role, gameOverReason } : undefined }));
    setExecutedToday(undefined);
    if (target) {
      setPlayerStates(current => current.map(player => player.id === target.id ? { ...player, dead: result.died, publicDead: true } : player));
      if (result.secretlySurvives) setGrimSurvivedBy(current => [...current, target.id]);
    }
    if (result.verdict === 'evil' || result.verdict === 'good') {
      setWinner(result.verdict);
      setMastermindDay(false);
      return;
    }
    if (result.verdict === 'last-day') setMastermindDay(true);
    if (vampireConversion) convertVampireSpawn(vampireConversion.targetId);
    changePhase('night', result.died && target ? [...actualDeaths, target.id] : actualDeaths, result.verdict === 'last-day');
  };
  const sendStep = (step: PromptStep, messages: PromptAttempt['messages'], manual = false) => {
    if (!online || !synced.settled || step.beforeSend) return;
    const choice = !!step.canSendChoice;
    if (!manual && choice) {
      Object.keys(step.selections).forEach(action => selectAction(action));
      if (step.role === 'Bard') setDrunkFromBardChoice(undefined);
    }
    setPromptProgress(current => {
      const previous = current.attempts?.[step.id];
      const next: PromptAttempt = { version: (previous?.version ?? 0) + 1, manual, choice, actions: choice ? Object.keys(step.selections) : undefined,
        messages: messages.map(message => ({ ...message, text: message.text.trim() })) };
      const done = { ...current.done };
      delete done[step.id];
      return { ...current, done, skipped: current.skipped.filter(id => id !== step.id), sent: Array.from(new Set([...current.sent, step.id])),
        attempts: { ...current.attempts, [step.id]: next },
        ...(!manual && step.bluffRoles && { sentBluffs: { stepId: step.id, roles: step.bluffRoles } }) };
    });
  };
  const deliveryProps = online && {
    turn: live.turn, onDelivery: receiveDelivery, progress,
    renderActions: (actions: PromptStep[], details: Map<string, PromptDetails>) =>
      <PromptQueue key={live.turn} steps={actions} details={details} progress={progress} settled={queueReady && synced.settled} night={live.phase === 'night'}
        auth={online.credentials} results={results} receipts={receipts} connectedNames={connectedNames} playerRoles={playerRoles} complete={promptComplete}
        onDone={(step, done) => setPromptProgress(current => ({ ...current, done: { ...current.done, [step.id]: done } }))}
        onSend={sendStep} onManual={step => sendStep(step, progress.attempts?.[step.id]?.messages ?? [], true)} onSelect={selectAction} />,
  };
  const targetPhase = screen === 'startGame' ? 'opening' : screen === 'atNight' ? 'night' : screen === 'day' ? 'day' : undefined;
  const openingComplete = finishedOpening || (online?.room.openingCompleted ?? (live.phase === 'day' || live.phase === 'night'));
  const showQueue = !!online && publishingPhase && live.phase === targetPhase;
  const split = wideRoster && screen !== 'players' && screen !== 'endGame' && !showQueue;
  const dead = players.filter(character => character.killed).length;
  const bluffChoices = characters.map((character, index) => ({ character, index })).filter(({ character }) => character.unused && character.isGood);
  const bluffRoles = bluffChoices.filter(({ character }) => character.sharedWithVillainIfUnused).map(({ character }) => character);
  const villainPlayer = players.find(character => character.type === 'villain')?.player;
  const villainPhone = villainPlayer && seats?.find(seat => seat.approved && playerNameKey(seat.name) === playerNameKey(villainPlayer));
  const sendBluffs = online && (async (seat: Seat) => {
    await roomRequest(`/${online.credentials.id}/bluffs`, online.credentials.token, { id: seat.id, gameNumber });
  });
  const bluffsReady = synced.settled && bluffRoles.length > 0;
  const phaseHint = live.phase === targetPhase
    ? targetPhase === 'day' ? 'Record the town’s decisions, then finish the day.'
      : targetPhase === 'night' && day.closed && mastermindDay ? 'The Mastermind’s final day is next.'
      : online ? 'Work through the actions in order and review replies as they arrive.'
        : 'Work through the prompts and record the results before finishing the phase.'
    : targetPhase === 'opening' && openingComplete
      ? online ? 'Opening is complete. You can still send bluffs and private messages to individual players.'
        : 'Opening is complete. The prompts are available for reference.'
      : targetPhase === 'day' ? 'The Day panel becomes active when opening or night finishes.'
      : targetPhase === 'night' && live.phase === 'day' ? 'Use Finish day in the Day panel to start night.'
      : publishingPhase
      ? 'Finish the current phase before beginning the next one.'
      : !players.length
        ? 'Assign a role to at least one player in the roster.'
        : targetPhase === 'opening'
          ? 'Begin opening to prepare clues, role messages, and bluffs for delivery.'
          : 'Begin night to prepare the ordered actions for delivery.';
  const rosterPanel = <PlayerScreen characters={characters} traits={traits} seats={seats} updateCharacter={updateCharacter}
    initialView={screen === 'players' ? 'characters' : 'reference'}
    management={{
      changeRole,
      playerStates,
      updateStatus: (id, dead, finalVoteUsed) => setPlayerStates(current => current.map(player => player.id === id
        ? { ...player, dead, publicDead: player.dead === dead ? player.publicDead : dead, finalVoteUsed } : player)),
      remove: removePlayer,
      removingId: removingPlayer?.id,
      approve: online && (async seat => {
        await roomRequest(`/${online.credentials.id}/seat`, online.credentials.token, { id: seat.id, mode: 'approve', ...(gameNumber && { gameNumber }) });
      }),
      replacePhone: online && (async seat => {
        await roomRequest(`/${online.credentials.id}/seat`, online.credentials.token, { id: seat.id, mode: 'replace', ...(gameNumber && { gameNumber }) });
      }),
      message: online && (seat => setMessagePanel({ recipient: seat.id })),
      bluffs: sendBluffs && bluffRoles.length > 0 ? { disabled: !bluffsReady, send: sendBluffs } : undefined,
    }} />;
  const sidebar = (
    <>
      {screen === 'players' ? <>
        <TraitPanel traits={traits} players={players} seats={seats} updateTrait={updateTrait} />
        <RoleBalance players={players} />
      </> : !split && rosterPanel}
    </>
  );

  return (
    <div className="game-shell" data-theme={live.phase === 'day' ? 'day' : undefined}>
      <aside className="navigation">
        <div className="wordmark"><span className="clock-mark" aria-hidden="true" /><div><strong>Clocktower</strong><span>Storyteller console</span></div></div>
        <nav className="phase-nav" aria-label="Game menu">
          {(Object.keys(phases) as Screen[]).map(phase => (
            <button key={phase} type="button" aria-current={phase === screen ? 'page' : undefined} onClick={() => setScreen(phase)}>
              <span aria-hidden="true">{phases[phase].icon}</span>{phases[phase].label}
            </button>
          ))}
          {online && <button className="room-nav-link" type="button" aria-haspopup="dialog" onClick={() => setRoomSettings(true)}>
            <span aria-hidden="true">⚙</span>Game room
          </button>}
        </nav>
        <div className="navigation-note"><span aria-hidden="true" /> <div><strong>Storyteller view</strong><p>Contains hidden roles</p></div></div>
      </aside>
      <main className="workspace">
        <div className="workspace-bar">
          <div className="breadcrumb"><span>Game</span><span aria-hidden="true">/</span><strong>{phases[screen].label}</strong></div>
          <div className="workspace-actions">
            {finalResults ? <span className="phase-indicator">Game complete</span> : <PhaseIndicator phase={live.phase} />}
            {online && !finalResults && <button className="button" type="button" onClick={() => setMessagePanel({})}>Private messages</button>}
            {online ? <a className="button" href={roomPath(online.credentials.id)} target="_blank" rel="noreferrer">Player view</a>
              : <button type="button" className="button" onClick={() => setCreateRoom(current => !current)}>Create online game</button>}
          </div>
        </div>
        <header className="workspace-hero">
          <div><h1>{phases[screen].title}</h1><p>{phases[screen].description}</p></div>
        </header>
        {winner && !finalResults && !(screen === 'day' && day.executed?.gameOverReason === 'saint') && <p className="night-alert" role="status">Game over! The {winner} team wins.</p>}
        {(restoreError || localSaveError) && <p className="gm-sync-status room-error" role="alert">{restoreError || localSaveError}</p>}
        {online && !restoreError && !finalResults && (synced.error || online.connectionError ? <p className="gm-sync-status room-error" role="alert">{synced.error || online.connectionError}</p> :
          <p className="gm-sync-status" role="status">{synced.settled ? 'Game room is up to date' : 'Syncing to the game room…'}</p>)}
        {!finalResults && <dl className="game-stats" aria-label="Game status">
          <div><dt>Assigned players</dt><dd>{players.length}</dd></div>
          <div><dt>Alive</dt><dd className="stat-alive">{players.length - dead}</dd></div>
          <div><dt>Dead</dt><dd className="stat-dead">{dead}</dd></div>
          <div><dt>Bluffs selected</dt><dd className="stat-bluffs">{bluffRoles.length}<span> / {MAX_BLUFF_ROLES}</span></dd></div>
        </dl>}
        {createRoom && <CreateRoom snapshot={snapshot} roster={roster} delivery={delivery} close={() => setCreateRoom(false)} />}
        {targetPhase && !finalResults && <section className="panel phase-broadcast" aria-label="Live game phase">
          <div><strong>Live phase · {phaseTitle(live.phase)}</strong><p>{phaseHint}</p></div>
          {live.phase === 'lobby' && (targetPhase === 'night' || (targetPhase === 'opening' && !openingComplete)) &&
            <button type="button" className="button button-accent" onClick={() => changePhase(targetPhase)}
              disabled={!transitionReady || !players.length || !!winner}>{targetPhase === 'opening' ? 'Begin opening' : 'Begin night'}</button>}
        </section>}
        {screen === 'endGame' && <EndGameScreen review={<>{rosterPanel}
          <TraitPanel traits={traits} players={players} seats={seats} updateTrait={updateTrait} /></>}
          auth={online?.credentials} gameNumber={online?.room.gameNumber ?? 0} gameMasterName={online?.room.gameMaster.name}
          revision={synced.revision ?? online?.room.revision} settled={transitionReady && !removingPlayer && (!publishingPhase || queueReady)}
          characters={characters} traits={traits} suggestedWinner={winner} results={finalResults} publish={setPublishedResults}
          startHandoff={online?.startHandoff} />}
        {finalResults && screen !== 'endGame' &&
          <p className="panel end-game-status" role="status">The game has ended. Open End Game to review the results or start another game.</p>}
        {!finalResults && <>
        <div hidden={screen === 'endGame'} className={split ? 'phase-split' : screen === 'startGame' && showQueue ? 'workspace-grid live-opening-grid'
          : screen === 'atNight' ? 'workspace-night' : 'workspace-grid'}>
          {split && <div className="split-roster">{rosterPanel}</div>}
          {screen === 'players' && rosterPanel}
          {screen === 'day' && <DayScreen key={live.turn} day={day} players={dayPlayers} active={dayActive}
            vampireInPlay={!!vampire} markedPlayer={markedPlayer?.name} markedExecution={markedExecution} createsSpawn={createsSpawn}
            finalDay={mastermindDay && dayActive} onAccuse={recordAccusation} onVote={changeDayVote}
            onRemoveAccusation={id => setDay(current => ({ ...current, accusations: current.accusations.filter(entry => entry.accuserId !== id || entry.voted) }))}
            onExecution={id => setDay(current => ({ ...current, execution: id }))}
            onFinalVote={(id, finalVoteUsed) => setPlayerStates(current => current.map(player => player.id === id && player.publicDead
              ? { ...player, finalVoteUsed } : player))} />}
          {(screen === 'startGame' || live.phase === 'opening') &&
            <div hidden={screen !== 'startGame'} className="phase-view">
            <StartGameScreen
              characters={characters}
              bluffChoices={bluffChoices}
              updateBluff={updateBluff}
              resendBluffs={(live.phase === 'day' || live.phase === 'night') && sendBluffs && villainPhone ? { key: JSON.stringify([villainPhone.id, bluffRoles.map(character => character.role)]),
                disabled: !bluffsReady, toPhone: () => sendBluffs(villainPhone) } : undefined}
              sharedRoom={!!online}
              delivery={live.phase === 'opening' ? deliveryProps : undefined}
              traits={traits}
              gossipmongerChoices={gossipmongerChoices}
              setGossipmongerChoices={setGossipmongerChoices}
              investigatorChoice={investigatorChoice}
              setInvestigatorChoice={setInvestigatorChoice}
              medicineDoctorChoices={medicineDoctorChoices}
              setMedicineDoctorChoices={setMedicineDoctorChoices}
              grandParentChoice={grandParentChoice}
              setGrandParentChoice={setGrandParentChoice}
              townguardChoices={townguardChoices}
              setTownguardChoices={setTownguardChoices}
              fortuneTellerChoice={fortuneTellerRegisterChoice}
              setFortuneTellerChoice={setFortuneTellerRegisterChoice}
              vampireSpawnChoice={vampireSpawnChoice}
              setVampireSpawnChoice={setVampireSpawnChoice}
              vampireTargets={enginePlayers.filter(player => openingSpawnTargets.includes(player.id)).map(player => player.name)}
              openingComplete={openingComplete}
            /></div>
          }
          {(screen === 'atNight' || live.phase === 'night') &&
            <div hidden={screen !== 'atNight'} className="phase-view">
            {conversion && convertedPlayer && convertingVampire && <section className="panel vampire-note" aria-label="Vampire Spawn conversion">
              <h2>Vampire Spawn conversion</h2>
              <p><strong>{convertedPlayer.name}</strong> changed from {conversion.previousRole} to Vampire Spawn after the execution. They remain dead and are now on the evil team.</p>
              <p>{online ? `Private notices go to ${convertedPlayer.name} and ${convertingVampire.name} when their phones are approved.`
                : `Privately tell ${convertedPlayer.name} they are a Vampire Spawn and that ${convertingVampire.name} is their Vampire. Tell ${convertingVampire.name} who joined them.`}</p>
            </section>}
            <AtNightScreen
              characters={characters}
              traits={traits}
              sidebar={screen === 'atNight' ? sidebar : <></>}
              sharedRoom={!!online}
              delivery={live.phase === 'night' ? deliveryProps : undefined}
              onResetNight={!online && live.phase === 'lobby' ? () => resolveNightAndClearChoices() : undefined}
              night={night} playerId={idFor} isPublicDead={name => !!stateFor(name)?.publicDead}
              ignoreHeroAbility={ignoreHeroAbility}
              toggleHeroAbility={canOverrideNight ? () => toggleVillainRuling(setIgnoreHeroAbility) : undefined}
              allowReaperAfterDayDeath={allowReaperAfterDayDeath}
              toggleReaperDayDeath={canOverrideNight ? () => toggleVillainRuling(setAllowReaperAfterDayDeath) : undefined}
              confirmOutcome={(id, dead, publicDead) => {
                if (!online && live.phase === 'lobby' && !offlineDeadAtStart) setOfflineDeadAtStart(actualDeaths);
                const player = playerStates.find(entry => entry.id === id);
                const mark = nightConfirmations.find(entry => entry.id === id);
                if (live.phase === 'night' && player) {
                  if (publicDead && !mark) setNightConfirmations(current => [...current, { id, dead, publicDead,
                    previousDead: player.dead, previousPublicDead: player.publicDead }]);
                  if (!publicDead && mark) {
                    setNightConfirmations(current => current.filter(entry => entry !== mark));
                    dead = mark.previousDead;
                    publicDead = mark.previousPublicDead;
                  }
                }
                setPlayerStates(current => current.map(player => player.id === id
                  ? { ...player, dead, publicDead: publicDead || grimSurvivedBy.includes(id) } : player));
              }}
              ravenkeeperChoice={ravenkeeperChoice}
              setRavenkeeperChoice={setRavenkeeperChoice}
              fortuneTellerRegisterChoice={fortuneTellerRegisterChoice}
              townguardChoices={townguardChoices}
              grandParentChoice={grandParentChoice}
              execution={day.closed ? day.executed : executedToday ? { name: executedToday,
                role: characters.find(character => character.player === executedToday)?.role } : undefined}
              bardChoices={bardChoices}
              setBardChoices={setBardChoices}
              drunkFromBardChoice={drunkFromBardChoice}
              setDrunkFromBardChoice={setDrunkFromBardChoice}
              fortuneTellerChoices={fortuneTellerChoices}
              setFortuneTellerChoices={setFortuneTellerChoices}
              poisonerChoice={poisonerChoice}
              setPoisonerChoice={setPoisonerChoice}
              spyChoice={spyChoice}
              setSpyChoice={setSpyChoice}
              heroChoice={heroChoice}
              setHeroChoice={setHeroChoice}
              clericChoice={clericChoice}
              setClericChoice={setClericChoice}
              madMagicianChoice={madMagicianChoice}
              setMadMagicianChoice={setMadMagicianChoice}
              grimReaperChoice={grimReaperChoice}
              setGrimReaperChoice={setGrimReaperChoice}
              vampireSpawnChoice={vampireSpawnChoice}
              setVampireSpawnChoice={setVampireSpawnChoice}
              vampireChoice={vampireChoice}
              setVampireChoice={setVampireChoice}
              assassinChoice={assassinChoice}
              setAssassinChoice={setAssassinChoice}
              assassinUsed={assassinUsed}
              bedmakerChoices={bedmakerChoices}
              setBedmakerChoices={setBedmakerChoices}
            /></div>
          }
          {screen !== 'atNight' && screen !== 'endGame' && !split && <aside className="workspace-side" aria-label="Game details">{sidebar}</aside>}
        </div>
        {targetPhase === live.phase && <>
          {live.phase === 'opening' && <PhaseFinishBar phase="opening" disabled={!canFinish}
            hint={canFinish ? 'Continue to Day when the opening is ready.' : 'Complete the opening actions to continue.'}
            onFinish={() => changePhase('day')} />}
          {dayActive && <PhaseFinishBar phase="day" disabled={!transitionReady}
            hint={execution ? `Execution · ${execution.name}` : 'No execution selected.'} onFinish={finishDay} />}
          {live.phase === 'night' && <PhaseFinishBar phase="night" disabled={!canFinish}
            hint={canFinish ? 'Review the night outcomes before continuing to Day.' : 'Complete the night actions to continue.'}
            onFinish={() => {
              if (unconfirmedNightDeaths.length) setReviewNightDeaths(true);
              else finishNight(false);
            }} />}
        </>}
        </>}
      </main>
      {reviewNightDeaths && live.phase === 'night' && !finalResults && <PlayerDialog title="Confirm night deaths?"
        close={() => setReviewNightDeaths(false)} closeLabel="Review outcomes">
        {unconfirmedNightDeaths.length ? <>
          <p>These players were flagged for death. Do you want to record their deaths before starting Day?</p>
          <ul className="night-death-list">
            {unconfirmedNightDeaths.map(({ player, outcome }) => <li key={player.id}>
              <strong>{player.name}</strong>
              <small>{outcome.causes.join(' · ')}</small>
            </li>)}
          </ul>
          <div className="dialog-actions night-death-actions">
            <button type="button" className="button" disabled={!canFinish} onClick={() => finishNight(false)}>Leave alive and continue</button>
            <button type="button" className="button button-accent" disabled={!canFinish} onClick={() => finishNight(true)}>Record deaths and continue</button>
          </div>
        </> : <>
          <p>All flagged deaths have been reviewed.</p>
          <div className="dialog-actions">
            <button type="button" className="button button-accent" disabled={!canFinish} onClick={() => finishNight(false)}>Finish night</button>
          </div>
        </>}
      </PlayerDialog>}
      {online && roomSettings && <GmRoomSettings auth={online.credentials} room={online.room} phase={live.phase} startHandoff={online.startHandoff}
        error={synced.error || online.connectionError} connected={synced.connected} settled={!!finalResults || synced.settled} close={() => setRoomSettings(false)} />}
      {online && !finalResults && messagePanel && <StorytellerMessages auth={online.credentials} gameMaster={online.room.gameMaster} seats={online.room.seats}
        messages={online.room.directMessages || []} gameNumber={gameNumber} initialRecipient={messagePanel.recipient} close={() => setMessagePanel(undefined)} />}
      {online && !finalResults && <StorytellerMessageAlert auth={online.credentials} room={online.room} paused={!!messagePanel || roomSettings || reviewNightDeaths}
        reply={recipient => setMessagePanel({ recipient })} />}
    </div>
  );
}
