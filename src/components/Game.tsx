import { FunctionComponent, ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { Character, Trait } from '../entities/characters';
import { Credentials, GamePhase, GmRoom, Phase, phaseTitle, roomPath, roomRequest, Seat } from '../rooms/api';
import { expectsChoiceResult, PromptProgress, PromptStep, releasedDelivery } from '../rooms/delivery';
import { StorytellerMessageAlert, StorytellerMessages } from '../rooms/DirectMessages';
import { CreateRoom, GmRoomSettings } from '../rooms/GmControls';
import { PhaseIndicator } from '../rooms/PhaseIndicator';
import { PromptQueue } from '../rooms/PromptQueue';
import { useRoomPublisher } from '../rooms/useRoom';
import { localGameKey, parseGameSave } from '../utils/gameSave';
import { shuffleNumberRange } from '../utils/shuffle';
import { AtNightScreen } from './AtNightScreen';
import { BluffRoles, MAX_BLUFF_ROLES } from './BluffRoles';
import { ChoicePhoneDelivery } from './CopyText';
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
  new Character('Vampire Spawn', false, 'minion'),
  new Character('Mad Magician', true, 'villain'),
  new Character('Grim Reaper', true, 'villain'),
  new Character('Vampire', false, 'villain'),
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

type Screen = 'players' | 'startGame' | 'atNight';

const phases = {
  players: { label: 'Players', icon: '♙', title: 'Player roster', description: 'Deal the roles, track your players, and keep the town in order.' },
  startGame: { label: 'Start', icon: '☀', title: 'Opening prompts', description: 'Prepare opening clues and copy private role messages for each player.' },
  atNight: { label: 'Night', icon: '☾', title: 'Night phase', description: 'Resolve player actions in order and record what happens before dawn.' },
};

type PlayerUndef = string | undefined;

type OnlineGame = { credentials: Credentials; initial: GmRoom; room: GmRoom; connectionError?: string };

export const Game: FunctionComponent<{ online?: OnlineGame }> = ({ online }): ReactElement => {
  const [ characters, setCharacters ] = useState([] as Character[]);
  const [ traits, setTraits ] = useState([] as Trait[]);
  const [ screen, setScreen ] = useState('players' as Screen);
  const [ gossipmongerChoices, setGossipmongerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ investigatorChoice, setInvestigatorChoice ] = useState<PlayerUndef>(undefined);
  const [ medicineDoctorChoices, setMedicineDoctorChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ grandParentChoice, setGrandParentChoice ] = useState<PlayerUndef>(undefined);
  const [ townguardChoices, setTownguardChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ fortuneTellerRegisterChoice, setFortuneTellerRegisterChoice ] = useState<PlayerUndef>(undefined);
  const [ executedToday, setExecutedToday ] = useState<PlayerUndef>(undefined);
  const [ bardChoices, setBardChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ drunkFromBardChoice, setDrunkFromBardChoice ] = useState<PlayerUndef>(undefined);
  const [ fortuneTellerChoices, setFortuneTellerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ poisonerChoice, setPoisonerChoice ] = useState<PlayerUndef>(undefined);
  const [ spyChoice, setSpyChoice ] = useState<PlayerUndef>(undefined);
  const [ heroChoice, setHeroChoice ] = useState<PlayerUndef>(undefined);
  const [ clericChoice, setClericChoice ] = useState<PlayerUndef>(undefined);
  const [ madMagicianChoice, setMadMagicianChoice ] = useState<PlayerUndef>(undefined);
  const [ grimReaperChoice, setGrimReaperChoice ] = useState<PlayerUndef>(undefined);
  const [ vampireSpawnChoice, setVampireSpawnChoice ] = useState<PlayerUndef>(undefined);
  const [ vampireChoice, setVampireChoice ] = useState<PlayerUndef>(undefined);
  const [ assassinChoice, setAssassinChoice ] = useState<PlayerUndef>(undefined);
  const [ ravenkeeperChoice, setRavenkeeperChoice ] = useState<PlayerUndef>();
  const [ bedmakerChoices, setBedmakerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ assassinUsed, setAssassinUsed ] = useState(false);
  const [ heroUsed, setHeroUsed ] = useState(false);
  const [luckyUsedBy, setLuckyUsedBy] = useState<string[]>([]);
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
  const [promptProgress, setPromptProgress] = useState<PromptProgress>(() => ({
    turn: online?.initial.turn ?? 0, sent: [], skipped: [],
    legacy: online?.initial.phase === 'opening' || online?.initial.phase === 'night',
  }));
  const [manualReply, setManualReply] = useState<string>();
  const [liveDelivery, setLiveDelivery] = useState<{ turn: number; steps: PromptStep[] }>({ turn: -1, steps: [] });
  const seenAnswers = useRef(new Set<string>());
  const receiveDelivery = useCallback((turn: number, steps: PromptStep[]) => setLiveDelivery({ turn, steps }), []);

  useEffect(() => {
    const media = window.matchMedia?.('(min-width: 1320px)');
    if (!media) return;
    const update = () => setWideRoster(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const updateCharacter = (index: number, character: Character) => {
    setCharacters(current => current.map((entry, i) => i === index ? character : entry));

    const previousName = characters[index]?.player;
    if (!previousName || previousName === character.player || characters.some((entry, i) => i !== index && entry.player === previousName)) return;
    const clearPlayer = (name: PlayerUndef) => name === previousName ? undefined : name;
    [setInvestigatorChoice, setGrandParentChoice, setFortuneTellerRegisterChoice, setExecutedToday,
      setDrunkFromBardChoice, setPoisonerChoice, setSpyChoice, setHeroChoice, setClericChoice, setMadMagicianChoice,
      setGrimReaperChoice, setVampireSpawnChoice, setVampireChoice, setAssassinChoice, setRavenkeeperChoice,
    ].forEach(setChoice => setChoice(clearPlayer));
    [setGossipmongerChoices, setMedicineDoctorChoices, setTownguardChoices, setBardChoices,
      setFortuneTellerChoices, setBedmakerChoices,
    ].forEach(setChoice => setChoice(([first, second]) => [clearPlayer(first), clearPlayer(second)]));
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

  const updateCharacterWithoutIndex = (character: Character) => {
    const index = characters.findIndex(c => c.player === character.player);
    if (index !== -1) updateCharacter(index, character);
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
        setCharacters(current => current.map((entry, entryIndex) => entryIndex === index ? entry.withAssignment(name, previous)
          : entryIndex === previousIndex ? entry.withAssignment() : entry));
      } else {
        updateCharacter(index, destination.withAssignment(name));
      }
    }
    if (previous && manualReply === JSON.stringify([previous.role, previous.player])) setManualReply(undefined);
  };

  const removePlayer = ({ name, seat }: RosterPlayer) => {
    const matches = (candidate?: string) => !!candidate && playerNameKey(candidate) === playerNameKey(name);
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
    setLuckyUsedBy(current => current.filter(name => !matches(name)));
    setPromptProgress(current => current.deadAtStart ? { ...current, deadAtStart: current.deadAtStart.filter(name => !matches(name)) } : current);
    if (index !== -1 && manualReply === JSON.stringify([characters[index].role, characters[index].player])) setManualReply(undefined);
    setRemovingPlayer(seat);
  };

  const seats = online?.room.seats;
  useEffect(() => {
    if (removingPlayer && seats && !seats.some(seat => seat.id === removingPlayer.id)) setRemovingPlayer(undefined);
  }, [removingPlayer, seats]);

  const snapshot = JSON.stringify({
      characters: characters.map(c => c.json()),
      traits: traits.map(t => t.json()),
      gossipmongerChoices,
      investigatorChoice,
      medicineDoctorChoices,
      grandParentChoice,
      townguardChoices,
      fortuneTellerRegisterChoice,
      executedToday,
      bardChoices,
      drunkFromBardChoice,
      fortuneTellerChoices,
      poisonerChoice,
      spyChoice,
      heroChoice,
      clericChoice,
      madMagicianChoice,
      grimReaperChoice,
      vampireSpawnChoice,
      vampireChoice,
      assassinChoice,
      bedmakerChoices,
      assassinUsed,
      heroUsed,
      luckyUsedBy,
      ravenkeeperChoice,
      promptProgress: online ? promptProgress : undefined,
  });

  const restore = useCallback((json: ReturnType<typeof parseGameSave>) => {
    setCharacters(json.characters);
    setTraits(json.traits);
    setGossipmongerChoices(json.gossipmongerChoices);
    setInvestigatorChoice(json.investigatorChoice);
    setMedicineDoctorChoices(json.medicineDoctorChoices);
    setGrandParentChoice(json.grandParentChoice);
    setTownguardChoices(json.townguardChoices);
    setFortuneTellerRegisterChoice(json.fortuneTellerRegisterChoice);
    setExecutedToday(json.executedToday);
    setBardChoices(json.bardChoices);
    setDrunkFromBardChoice(json.drunkFromBardChoice);
    setFortuneTellerChoices(json.fortuneTellerChoices);
    setPoisonerChoice(json.poisonerChoice);
    setSpyChoice(json.spyChoice);
    setHeroChoice(json.heroChoice);
    setClericChoice(json.clericChoice);
    setMadMagicianChoice(json.madMagicianChoice);
    setGrimReaperChoice(json.grimReaperChoice);
    setVampireSpawnChoice(json.vampireSpawnChoice);
    setVampireChoice(json.vampireChoice);
    setAssassinChoice(json.assassinChoice);
    setBedmakerChoices(json.bedmakerChoices);
    setAssassinUsed(json.assassinUsed);
    setHeroUsed(json.heroUsed);
    setLuckyUsedBy(json.luckyUsedBy);
    setRavenkeeperChoice(json.ravenkeeperChoice);
    if (json.promptProgress) setPromptProgress(json.promptProgress);
  }, []);

  const offline = !online;
  const initialSnapshot = offline ? localSnapshot : online.initial.snapshot;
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
    setTraits(includedTraits);
    setReady(true);
  }, [initialSnapshot, offline, restore]);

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
  useEffect(() => {
    if (!ready || !remoteAnswers?.length) return;
    const single = {
      poisoner: setPoisonerChoice, spy: setSpyChoice, assassin: setAssassinChoice, hero: setHeroChoice,
      cleric: setClericChoice, magician: setMadMagicianChoice, reaper: setGrimReaperChoice,
      vampire: setVampireChoice, spawn: setVampireSpawnChoice, ravenkeeper: setRavenkeeperChoice,
    };
    const pairs = {
      gossipmonger: setGossipmongerChoices, townguard: setTownguardChoices, bard: setBardChoices,
      fortune: setFortuneTellerChoices, bedmaker: setBedmakerChoices,
    };
    for (const answer of remoteAnswers) {
      const key = JSON.stringify([answer.turn, answer.name, answer.action, answer.value]);
      if (answer.turn !== live.turn || seenAnswers.current.has(key)) continue;
      const target = characters.find(character => character.player?.trim().toLowerCase() === answer.value.toLowerCase());
      if (!target?.player) continue;
      const value = target.player;
      const setter = single[answer.action as keyof typeof single];
      if (setter) setter(value);
      else {
        const [group, index] = answer.action.split('-');
        const setPair = pairs[group as keyof typeof pairs];
        if (setPair && (index === '0' || index === '1')) setPair(([first, second]) => index === '0' ? [value, second] : [first, value]);
      }
      seenAnswers.current.add(key);
    }
  }, [characters, live.turn, ready, remoteAnswers]);

  const players = characters.filter(character => character.player?.trim());
  const roster = players.map(character => ({ name: character.player!.trim(), killed: character.killed, finalVoteUsed: character.finalVoteUsed }));
  const publishingPhase = live.phase === 'opening' || live.phase === 'night';
  const queueReady = liveDelivery.turn === live.turn;
  const steps = publishingPhase && queueReady ? liveDelivery.steps : [];
  const progress: PromptProgress = promptProgress.turn === live.turn ? promptProgress : { turn: live.turn, sent: [], skipped: [] };
  const entries = releasedDelivery(steps, progress);
  const delivery = players.map(character => {
    const entry = entries.find(item => item.name === character.player);
    return { name: character.player!, role: character.role, messages: entry?.messages ?? [], actions: manualReply ? [] : entry?.actions ?? [] };
  });
  const revision = online?.initial.revision ?? 0;
  const synced = useRoomPublisher(online?.credentials, revision, online && ready && (!publishingPhase || queueReady)
    ? { ...live, snapshot, roster, delivery, removeSeat: removingPlayer?.id } : undefined, !!initialSnapshot);
  const connectedNames = seats?.filter(seat => seat.approved).map(seat => seat.name);
  const sendPrompt = online ? async (name: string, message: string) => {
    const seat = seats?.find(player => player.approved && playerNameKey(player.name) === playerNameKey(name));
    if (!seat) throw new Error('Approve this phone in Game room before sending.');
    await roomRequest(`/${online.credentials.id}/note`, online.credentials.token, { id: seat.id, message });
  } : undefined;
  const choiceReplies = online?.room.choiceReplies?.filter(reply => reply.turn === live.turn && expectsChoiceResult(reply.role)) ?? [];
  const results = choiceReplies.map(reply => ({
    reply, draft: steps.find(step => step.role === reply.role && playerNameKey(step.player) === playerNameKey(reply.name))?.result,
  }));
  const currentStep = steps.find(step => step.id === progress.current && !progress.skipped.includes(step.id));
  const nextStep = progress.legacy ? undefined : steps.find(step => !progress.sent.includes(step.id) && !progress.skipped.includes(step.id));
  const phoneConnected = currentStep && connectedNames?.some(name => playerNameKey(name) === playerNameKey(currentStep.player));
  const waitingFor = currentStep?.needsReply
    ? currentStep.blocked || (phoneConnected && manualReply !== currentStep.id ? `Waiting for ${currentStep.player} to reply on their phone.` : `Record ${currentStep.player}’s reply in the action panel.`)
    : currentStep?.gmWait;
  const canFinish = synced.settled && queueReady && !waitingFor && !nextStep &&
    !results.some(({ reply }) => reply.expectsResult && !reply.result && reply.name !== removingPlayer?.name);
  const changePhase = (phase: Phase) => {
    const turn = live.turn + 1;
    const deadAtStart = phase === 'night' ? roster.filter(player => player.killed).map(player => player.name) : undefined;
    setLive({ phase, turn });
    setPromptProgress({ turn, sent: [], skipped: [], deadAtStart });
    setManualReply(undefined);
    seenAnswers.current.clear();
  };
  const sendNext = () => {
    if (!nextStep || nextStep.blocked || waitingFor || !synced.settled) return;
    setPromptProgress({ ...progress, current: nextStep.id, sent: [...progress.sent, nextStep.id] });
    setManualReply(undefined);
  };
  const choicePhones = new Map<string, ChoicePhoneDelivery>();
  for (const step of steps) {
    if (!step.entries.some(entry => entry.actions.length) || progress.skipped.includes(step.id)) continue;
    const released = progress.legacy || progress.sent.includes(step.id);
    const isNext = step === nextStep && !waitingFor;
    if (!released && !isNext) continue;
    const manual = step === currentStep && manualReply === step.id;
    const status = step.blocked || synced.error ? 'unavailable'
      : isNext || manual ? synced.settled && step.needsReply ? 'ready' : 'unavailable'
      : synced.settled || (!progress.legacy && step !== currentStep) ? 'sent' : 'syncing';
    choicePhones.set(step.id, { status, sendChoice: () => {
      if (status !== 'ready') return;
      if (isNext) sendNext();
      else setManualReply(undefined);
    } });
  }
  const deliveryProps = { turn: live.turn, onDelivery: receiveDelivery, connectedNames, sendToPhone: sendPrompt, progress, manualReply, choiceReplies, choicePhones };
  const skipStep = (step: PromptStep) => {
    if (!step.blocked || !synced.settled) return;
    setPromptProgress({ ...progress, current: progress.current === step.id ? undefined : progress.current, skipped: [...progress.skipped, step.id] });
    setManualReply(undefined);
  };
  const targetPhase = screen === 'startGame' ? 'opening' : 'night';
  const split = wideRoster && screen !== 'players';
  const dead = players.filter(character => character.killed).length;
  const bluffChoices = characters.map((character, index) => ({ character, index })).filter(({ character }) => character.unused && character.isGood);
  const bluffRoles = bluffChoices.filter(({ character }) => character.sharedWithVillainIfUnused).map(({ character }) => character);
  const villainPlayer = players.find(character => character.type === 'villain')?.player;
  const phaseHint = live.phase === targetPhase
    ? 'Send each prompt in order. Replies and results sync while you work through the phase.'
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
      remove: removePlayer,
      removingId: removingPlayer?.id,
      approve: online && (async seat => {
        await roomRequest(`/${online.credentials.id}/seat`, online.credentials.token, { id: seat.id, mode: 'approve' });
      }),
      message: online && (seat => setMessagePanel({ recipient: seat.id })),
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
    <div className="game-shell" data-theme={online && live.phase === 'day' ? 'day' : undefined}>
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
            {online && <PhaseIndicator phase={live.phase} />}
            {online && <button className="button" type="button" onClick={() => setMessagePanel({})}>Private messages</button>}
            {online ? <a className="button" href={roomPath(online.credentials.id)} target="_blank" rel="noreferrer">Player view</a>
              : <button type="button" className="button" onClick={() => setCreateRoom(current => !current)}>Create online game</button>}
          </div>
        </div>
        <header className="workspace-hero">
          <div><h1>{phases[screen].title}</h1><p>{phases[screen].description}</p></div>
        </header>
        {(restoreError || localSaveError) && <p className="gm-sync-status room-error" role="alert">{restoreError || localSaveError}</p>}
        {online && !restoreError && (synced.error || online.connectionError ? <p className="gm-sync-status room-error" role="alert">{synced.error || online.connectionError}</p> :
          <p className="gm-sync-status" role="status">{synced.settled ? 'Game room is up to date' : 'Syncing to the game room…'}</p>)}
        <dl className="game-stats" aria-label="Game status">
          <div><dt>Assigned players</dt><dd>{players.length}</dd></div>
          <div><dt>Alive</dt><dd className="stat-alive">{players.length - dead}</dd></div>
          <div><dt>Dead</dt><dd className="stat-dead">{dead}</dd></div>
          <div><dt>Bluffs selected</dt><dd className="stat-bluffs">{bluffRoles.length}<span> / {MAX_BLUFF_ROLES}</span></dd></div>
        </dl>
        {createRoom && <CreateRoom snapshot={snapshot} roster={roster} delivery={delivery} close={() => setCreateRoom(false)} />}
        {online && screen !== 'players' && <section className="panel phase-broadcast" aria-label="Live game phase">
          <div><strong>Live phase · {phaseTitle(live.phase)}</strong><p>{phaseHint}</p></div>
          {live.phase !== targetPhase && <button type="button" className="button button-accent" onClick={() => changePhase(targetPhase)}
            disabled={!synced.settled || !players.length || publishingPhase}>{targetPhase === 'opening' ? 'Begin opening' : 'Begin night'}</button>}
          {live.phase === 'opening' && targetPhase === 'opening' && <button type="button" className="button" disabled={!canFinish} onClick={() => changePhase('day')}>Finish opening</button>}
        </section>}
        {online && screen !== 'players' && live.phase === targetPhase && queueReady && <PromptQueue
          steps={steps} progress={progress} current={currentStep} next={nextStep} waitingFor={waitingFor} settled={synced.settled}
          auth={online.credentials} results={results}
          manualReply={!!currentStep && manualReply === currentStep.id}
          onToggleReply={() => setManualReply(value => value === currentStep?.id ? undefined : currentStep?.id)}
          onSend={sendNext} onSkip={skipStep} />}
        <div className={split ? 'phase-split' : screen === 'atNight' ? 'workspace-night' : 'workspace-grid'}>
          {split && <div className="split-roster">{rosterPanel}</div>}
          {screen === 'players' && rosterPanel}
          {(screen === 'startGame' || live.phase === 'opening') &&
            <div hidden={screen !== 'startGame'} className="phase-view">
            {screen === 'startGame' && <BluffRoles choices={bluffChoices} selectedCount={bluffRoles.length} villain={villainPlayer}
              sharedRoom={!!online} openingLive={live.phase === 'opening'} onChange={updateBluff} />}
            <StartGameScreen
              characters={characters}
              bluffRoles={bluffRoles}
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
            /></div>
          }
          {(screen === 'atNight' || live.phase === 'night') &&
            <div hidden={screen !== 'atNight'} className="phase-view"><AtNightScreen
              characters={characters}
              traits={traits}
              sidebar={screen === 'atNight' ? sidebar : <></>}
              sharedRoom={!!online}
              delivery={live.phase === 'night' ? deliveryProps : undefined}
              onFinishNight={live.phase === 'night' ? () => changePhase('day') : undefined}
              finishDisabled={live.phase === 'night' && !canFinish}
              ravenkeeperChoice={ravenkeeperChoice}
              setRavenkeeperChoice={setRavenkeeperChoice}
              fortuneTellerRegisterChoice={fortuneTellerRegisterChoice}
              townguardChoices={townguardChoices}
              grandParentChoice={grandParentChoice}
              executedToday={executedToday}
              setExecutedToday={setExecutedToday}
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
              markAssassinUsed={() => setAssassinUsed(true)}
              heroUsed={heroUsed}
              markHeroUsed={() => setHeroUsed(true)}
              luckyUsedBy={luckyUsedBy}
              markLuckyUsed={name => setLuckyUsedBy(current => [...current, playerNameKey(name)])}
              bedmakerChoices={bedmakerChoices}
              setBedmakerChoices={setBedmakerChoices}
              updateCharacter={updateCharacterWithoutIndex}
            /></div>
          }
          {screen !== 'atNight' && !split && <aside className="workspace-side" aria-label="Game details">{sidebar}</aside>}
        </div>
      </main>
      {online && roomSettings && <GmRoomSettings auth={online.credentials} room={online.room} phase={live.phase}
        error={synced.error || online.connectionError} connected={synced.connected} settled={synced.settled} close={() => setRoomSettings(false)} />}
      {online && messagePanel && <StorytellerMessages auth={online.credentials} gameMaster={online.room.gameMaster} seats={online.room.seats}
        messages={online.room.directMessages || []} initialRecipient={messagePanel.recipient} close={() => setMessagePanel(undefined)} />}
      {online && <StorytellerMessageAlert auth={online.credentials} room={online.room} paused={!!messagePanel || roomSettings}
        reply={recipient => setMessagePanel({ recipient })} />}
    </div>
  );
}
