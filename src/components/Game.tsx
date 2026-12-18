import { FunctionComponent, ReactElement, useEffect, useState } from 'react';
import { Character, Trait } from '../entities/characters';
import { parseGameSave } from '../utils/gameSave';
import { shuffleNumberRange } from '../utils/shuffle';
import { AtNightScreen } from './AtNightScreen';
import { PlayerScreen, TraitPanel } from './PlayerScreen';
import { StartGameScreen } from './StartGameScreen';
import { PlayerReference, RoleBalance } from './WorkspaceDetails';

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
  new Trait('Lucky', false),
];

type Screen = 'players' | 'startGame' | 'atNight';

const phases = {
  players: { label: 'Players', icon: '♙', title: 'Player roster', description: 'Deal the roles, track your players, and keep the town in order.' },
  startGame: { label: 'Start', icon: '☀', title: 'Opening prompts', description: 'Prepare opening clues and copy private role messages for each player.' },
  atNight: { label: 'Night', icon: '☾', title: 'Night phase', description: 'Resolve player actions in order and record what happens before dawn.' },
};

type PlayerUndef = string | undefined;

export const Game: FunctionComponent = (): ReactElement => {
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
  const [ bedmakerChoices, setBedmakerChoices ] = useState<[PlayerUndef, PlayerUndef]>([undefined, undefined]);
  const [ assassinUsed, setAssassinUsed ] = useState(false);
  const [ heroUsed, setHeroUsed ] = useState(false);
  const [ jsonGameState, setJsonGameState ] = useState('');
  const [ saveStatus, setSaveStatus ] = useState<{ text: string; error?: boolean; nearSaveButton?: boolean }>();

  useEffect(() => {
    const includedCharacters = allCharacters.filter(character => character.includeInGame).map(character => character.copy());
    const includedTraits = allTraits.filter(trait => trait.includeInGame).map(trait => trait.copy());
    const randomRange = shuffleNumberRange(1, includedCharacters.length + includedTraits.length);
    includedCharacters.forEach((character, index) => character.randomNumber = randomRange[index]);
    includedTraits.forEach((trait, index) => trait.randomNumber = randomRange[index + includedCharacters.length]);
    setCharacters(includedCharacters);
    setTraits(includedTraits);
  }, []);

  const updateCharacter = (index: number, character: Character) => {
    setCharacters(current => current.map((entry, i) => i === index ? character : entry));

    const previousName = characters[index]?.player;
    if (!previousName || previousName === character.player || characters.some((entry, i) => i !== index && entry.player === previousName)) return;
    const clearPlayer = (name: PlayerUndef) => name === previousName ? undefined : name;
    [setInvestigatorChoice, setGrandParentChoice, setFortuneTellerRegisterChoice, setExecutedToday,
      setDrunkFromBardChoice, setPoisonerChoice, setSpyChoice, setHeroChoice, setClericChoice, setMadMagicianChoice,
      setGrimReaperChoice, setVampireSpawnChoice, setVampireChoice, setAssassinChoice,
    ].forEach(setChoice => setChoice(clearPlayer));
    [setGossipmongerChoices, setMedicineDoctorChoices, setTownguardChoices, setBardChoices,
      setFortuneTellerChoices, setBedmakerChoices,
    ].forEach(setChoice => setChoice(([first, second]) => [clearPlayer(first), clearPlayer(second)]));
  };

  const updateCharacterWithoutIndex = (character: Character) => {
    const index = characters.findIndex(c => c.player === character.player);
    if (index !== -1) updateCharacter(index, character);
  };

  const updateTrait = (index: number, trait: Trait) => {
    setTraits(current => current.map((entry, i) => i === index ? trait : entry));
  };

  const saveGame = () => {
    setJsonGameState(JSON.stringify({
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
    }));
    setSaveStatus({ text: 'Snapshot ready in Game snapshot.', nearSaveButton: true });
  };

  const loadGame = () => {
    let json;
    try {
      json = parseGameSave(jsonGameState);
    } catch (error) {
      setSaveStatus({ text: error instanceof Error ? error.message : 'Unable to load this save.', error: true });
      return;
    }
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
    setSaveStatus({ text: 'Game loaded.' });
  };

  const copySave = async () => {
    try {
      await navigator.clipboard.writeText(jsonGameState);
      setSaveStatus({ text: 'Snapshot copied.' });
    } catch {
      setSaveStatus({ text: 'Select the snapshot text to copy it manually.', error: true });
    }
  };

  const players = characters.filter(character => character.player);
  const dead = players.filter(character => character.killed).length;
  const bluffs = characters.filter(character => character.unused && character.sharedWithVillainIfUnused).length;
  const sidebar = (
    <>
      {screen === 'players'
        ? <><TraitPanel traits={traits} updateTrait={updateTrait} /><RoleBalance players={players} /></>
        : <PlayerReference players={players} traits={traits} />}
      <section className="panel session-panel" aria-labelledby="session-title">
        <div className="panel-heading"><div><h2 id="session-title">Game snapshot</h2><p>Save a copy or paste JSON to resume a game.</p></div></div>
        <div className="session-controls">
          <textarea aria-label="Game snapshot JSON" placeholder="Paste a saved game here" rows={3} spellCheck={false} value={jsonGameState} onChange={(e) => {
            setJsonGameState(e.target.value);
            setSaveStatus(undefined);
          }} />
          <div className="session-buttons">
            <button type="button" className="button" onClick={loadGame}>Load Game</button>
            <button type="button" className="button" onClick={copySave} disabled={!jsonGameState.trim()}>Copy JSON</button>
          </div>
          {saveStatus && !saveStatus.nearSaveButton && <p className="save-feedback" role={saveStatus.error ? 'alert' : 'status'}>{saveStatus.text}</p>}
        </div>
      </section>
    </>
  );

  return (
    <div className="game-shell">
      <aside className="navigation">
        <div className="wordmark"><span className="clock-mark" aria-hidden="true" /><div><strong>Clocktower</strong><span>Storyteller console</span></div></div>
        <nav className="phase-nav" aria-label="Game phases">
          {(Object.keys(phases) as Screen[]).map(phase => (
            <button key={phase} type="button" aria-current={phase === screen ? 'page' : undefined} onClick={() => setScreen(phase)}>
              <span aria-hidden="true">{phases[phase].icon}</span>{phases[phase].label}
            </button>
          ))}
        </nav>
        <div className="navigation-note"><span aria-hidden="true" /> <div><strong>Storyteller view</strong><p>Contains hidden roles</p></div></div>
      </aside>
      <main className="workspace">
        <div className="workspace-bar">
          <div className="breadcrumb"><span>Game</span><span aria-hidden="true">/</span><strong>{phases[screen].label}</strong></div>
          <div className="workspace-actions">
            {saveStatus?.nearSaveButton && <p className="save-feedback" role="status">{saveStatus.text}</p>}
            <button type="button" className="button button-accent" onClick={saveGame}>Save Game</button>
          </div>
        </div>
        <header className="workspace-hero">
          <div><h1>{phases[screen].title}</h1><p>{phases[screen].description}</p></div>
        </header>
        <dl className="game-stats" aria-label="Game status">
          <div><dt>Assigned players</dt><dd>{players.length}</dd></div>
          <div><dt>Alive</dt><dd className="stat-alive">{players.length - dead}</dd></div>
          <div><dt>Dead</dt><dd className="stat-dead">{dead}</dd></div>
          <div><dt>Bluffs shared</dt><dd className="stat-bluffs">{bluffs}<span> / 3</span></dd></div>
        </dl>
        <div className={screen === 'atNight' ? 'workspace-night' : 'workspace-grid'}>
          {screen === 'players' &&
            <PlayerScreen
              characters={characters}
              traits={traits}
              updateCharacter={updateCharacter}
            />
          }
          {screen === 'startGame' &&
            <StartGameScreen
              characters={characters.map(c => c.copy())}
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
            />
          }
          {screen === 'atNight' &&
            <AtNightScreen
              characters={characters}
              traits={traits}
              sidebar={sidebar}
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
              bedmakerChoices={bedmakerChoices}
              setBedmakerChoices={setBedmakerChoices}
              updateCharacter={updateCharacterWithoutIndex}
            />
          }
          {screen !== 'atNight' && <aside className="workspace-side" aria-label="Game details">{sidebar}</aside>}
        </div>
      </main>
    </div>
  );
}
