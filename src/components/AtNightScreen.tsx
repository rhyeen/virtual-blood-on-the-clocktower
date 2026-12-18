import React, { ChangeEvent, FunctionComponent, ReactElement, useState } from 'react';
import { Character, Trait } from '../entities/characters';
import { hasDistinctPlayers } from '../utils/playerChoices';
import { CharacterRecord } from './CharacterRecord';
import { CopyFeedback, PromptCard } from './PromptCard';
import { CopyText } from './CopyText';
import { StorytellerText } from './StorytellerText';

type PlayerUndef = string | undefined;
type CharUndef = Character | undefined;

const NULL = '_NULL';
const SKIP = '~~~Skip~~~';

interface Props {
  characters: Character[];
  traits: Trait[];
  sidebar: ReactElement;
  grandParentChoice: PlayerUndef;
  fortuneTellerRegisterChoice: PlayerUndef;
  townguardChoices: [PlayerUndef, PlayerUndef];
  executedToday: PlayerUndef;
  setExecutedToday: (player: PlayerUndef) => void;
  bardChoices: [PlayerUndef, PlayerUndef];
  setBardChoices: (players: [PlayerUndef, PlayerUndef]) => void;
  drunkFromBardChoice: PlayerUndef;
  setDrunkFromBardChoice: (player: PlayerUndef) => void;
  fortuneTellerChoices: [PlayerUndef, PlayerUndef];
  setFortuneTellerChoices: (players: [PlayerUndef, PlayerUndef]) => void;
  poisonerChoice: PlayerUndef;
  setPoisonerChoice: (player: PlayerUndef) => void;
  spyChoice: PlayerUndef;
  setSpyChoice: (player: PlayerUndef) => void;
  heroChoice: PlayerUndef;
  setHeroChoice: (player: PlayerUndef) => void;
  clericChoice: PlayerUndef;
  setClericChoice: (player: PlayerUndef) => void;
  madMagicianChoice: PlayerUndef;
  setMadMagicianChoice: (player: PlayerUndef) => void;
  grimReaperChoice: PlayerUndef;
  setGrimReaperChoice: (player: PlayerUndef) => void;
  vampireSpawnChoice: PlayerUndef;
  setVampireSpawnChoice: (player: PlayerUndef) => void;
  vampireChoice: PlayerUndef;
  setVampireChoice: (player: PlayerUndef) => void;
  assassinChoice: PlayerUndef;
  setAssassinChoice: (player: PlayerUndef) => void;
  assassinUsed: boolean;
  markAssassinUsed: () => void;
  heroUsed: boolean;
  markHeroUsed: () => void;
  bedmakerChoices: [PlayerUndef, PlayerUndef];
  setBedmakerChoices: (players: [PlayerUndef, PlayerUndef]) => void;
  updateCharacter: (character: Character) => void;
}

export const AtNightScreen: FunctionComponent<Props> = (props): ReactElement => {
  const prompts: [Character | Trait, string | ReactElement, ReactElement | undefined][] = [];
  const chs = props.characters;
  const trs = props.traits;
  const [ copyTextMessage, setCopyTextMessage ] = useState<string>('');

  const copyText = (copySuccessMessage: string) => {
    setCopyTextMessage(copySuccessMessage);
  };

  const charUndef = (player: PlayerUndef): CharUndef => {
    return player ? chs.find(c => c.player === player) : undefined;
  };

  const selectPlayer = (e: ChangeEvent<HTMLSelectElement | HTMLTextAreaElement>): PlayerUndef => {
    const val = e.target.value;
    if (val === NULL) {
      return undefined;
    }
    return val;
  };

  const playerCharacters = chs.filter(c => c.player);
  const players = playerCharacters.map(c => c.player || '');
  const minion = chs.find(c => c.type === 'minion' && c.player);
  const assassinSkipped = charUndef(props.assassinChoice)?.role === 'Assassin';
  const grimReaperSkipped = charUndef(props.grimReaperChoice)?.role === 'Grim Reaper';
  const villain = chs.find(c => c.type === 'villain' && c.player);
  const hero = chs.find(c => c.role === 'Hero' && c.player);
  const heroCanAct = !!hero && !hero.killed && !props.heroUsed;
  const bard = chs.find(c => c.role === 'Bard' && c.player);
  const bardHasTargets = !!bard?.player && hasDistinctPlayers(props.bardChoices) && !props.bardChoices.includes(bard.player);
  const bardDrunkOptions = bardHasTargets ? props.bardChoices.filter(p => charUndef(p)?.isGood) : [];
  const bardDrunkChoice = props.drunkFromBardChoice;
  const bardHasDrunkChoice = !!bardDrunkChoice && (bardDrunkChoice === bard?.player || bardDrunkOptions.includes(bardDrunkChoice));

  const isTempDrunk = (pl: PlayerUndef): boolean => {
    if (!pl) {
      return false;
    }
    return pl === props.poisonerChoice || (!bard?.killed && pl === bardDrunkChoice && bardDrunkOptions.includes(pl));
  };

  const heroStoppedVillain = (player: PlayerUndef) => !!player && player === props.heroChoice &&
    !!hero && !props.heroUsed && !hero.isDrunk(trs) && !isTempDrunk(hero.player);
  const heroResult = (player: PlayerUndef) => heroStoppedVillain(player)
    ? <CopyText onCopy={copyText} text={`The Hero stopped you from murder tonight, but revealed themselves to be ${hero?.player}.`} />
    : undefined;

  const evilTwin = chs.find(c => c.role === 'Evil Twin' && c.player);
  if (evilTwin && !evilTwin.killed && minion?.killed) {
    prompts.push([evilTwin, (
      <span>
        <StorytellerText sendTo="Villain" text={`
        ${evilTwin.player} is the Evil Twin and 
        is taking on the role of your ${minion.role} Minion since they are dead.
        `} />
        <br /><br />
        <StorytellerText sendTo="Evil Twin" text={`
        The Minion is dead!  The Villain, ${villain?.player}, 
        now knows that you are the Evil Twin
        and you will now have the same powers as the ${minion.role} Minion.
        `} />
      </span>
    ), undefined]);
  }

  const poisoner = chs.find(c => c.role === 'Poisoner' && c.player);
  if (poisoner && !poisoner.killed) {
    prompts.push([poisoner, <CopyText onCopy={copyText} text={`
      Respond with the name of a player.
      Their ability malfunctions until the start of the next night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Poisoner target"
          value={props.poisonerChoice ?? NULL}
          onChange={(e) => props.setPoisonerChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.map(p => <option value={p} key={p}>{p}</option>)}
        </select>
      </div>
    )]);
  }

  const waitForPoisoner = poisoner && !poisoner.killed && !props.poisonerChoice ? <StorytellerText text="Must wait for poisoner" /> : undefined;

  const spy = chs.find(c => c.role === 'Spy' && c.player);
  if (spy && !spy.killed) {
    const spyTarget = charUndef(props.spyChoice === spy.player ? undefined : props.spyChoice);
    const getTraitsText = () => {
      const traits = trs.filter(t => t.player === props.spyChoice);
      if (!traits.length) {
        return '';
      }
      return ' and has the trait(s): ' + traits.map(t => t.role).join(', ');
    };
    prompts.push([spy, <CopyText onCopy={copyText} text={`
      Respond with the name of a player (other than yourself).
      You will learn their role.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Spy target"
          value={spyTarget?.player ?? NULL}
          onChange={(e) => props.setSpyChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.filter(p => p !== spy.player).map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        {spyTarget &&
          <div><CopyText onCopy={copyText} text={`${spyTarget.player} is the ${spyTarget.role}${getTraitsText()}`} /></div>
        }
      </div>
    )]);
  }

  const assassin = chs.find(c => c.role === 'Assassin' && c.player);
  const assassinCanAct = !!assassin && !assassin.killed && !props.assassinUsed;
  const assassinTarget = charUndef(props.assassinChoice);
  const assassination = assassin && !props.assassinUsed && !assassinSkipped ? assassinTarget?.player : undefined;
  if (assassin && assassinCanAct) {
    prompts.push([assassin, <CopyText onCopy={copyText} text={`
      If you wish to use your one-time ability, respond with the name of the 
      player you wish to kill (other than yourself).
      Otherwise, respond with "skip".
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Assassin target or skip"
          value={props.assassinChoice ?? NULL}
          onChange={(e) => props.setAssassinChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.filter(p => p !== assassin.player).map(p => <option value={p} key={p}>{p}</option>)}
          {/* Saves represent a skip with the Assassin's own name. */}
          <option value={assassin.player} key={assassin.player}>{SKIP}</option>
        </select>
      </div>
    )]);
  }

  const waitForAssassin = assassinCanAct && !assassinTarget ? <StorytellerText text="Must wait for assassin" /> : undefined;

  if (bard && !bard.killed) {
    prompts.push([bard, <CopyText onCopy={copyText} text={`
      Respond with the name of 2 players (other than yourself).
      Only if both of them are good, they cannot die at night until you do.
      One of them is going to be Drunk tonight.
      You do not know if they are good or evil.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Bard first player"
          value={props.bardChoices[0] ?? NULL}
          onChange={(e) => props.setBardChoices([
            selectPlayer(e),
            props.bardChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === bard.player || p === props.bardChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Bard second player"
          value={props.bardChoices[1] ?? NULL}
          onChange={(e) => props.setBardChoices([
            props.bardChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === bard.player || p === props.bardChoices[0]}>{p}</option>)}
        </select>
        {!bardHasTargets ?
          <div><StorytellerText text="Wait for bard to choose" /></div>
        :
          <div>
            <StorytellerText text="" />
            <select
              className="storyTellerChoice"
              aria-label="Bard drunk player"
              value={bardHasDrunkChoice ? bardDrunkChoice : NULL}
              onChange={(e) => props.setDrunkFromBardChoice(selectPlayer(e))}
            >
              <option value={NULL} key={NULL}>Drunk Player</option>
              {bardDrunkOptions.map(p => <option value={p} key={p}>{`${p} (${charUndef(p)?.role})`}</option>)}
              {/* Saves represent no drunk with the Bard's own name. */}
              <option value={bard.player} key={bard.player}>No drunk</option>
            </select>
          </div>
        }
      </div>
    )]);
  }

  const waitForBard = (
    bard && 
    !bard.killed &&
    (!bardHasTargets || !bardHasDrunkChoice) ?
    <StorytellerText text="Must wait for bard" /> : undefined
  );

  const waitForDrunks = waitForBard || waitForPoisoner;

  const gravekeeper = chs.find(c => c.role === 'Gravekeeper' && c.player);
  if (gravekeeper && props.executedToday && !gravekeeper.killed) {
    prompts.push([gravekeeper, waitForDrunks ? waitForDrunks : <CopyText onCopy={copyText} text={`
      ${props.executedToday}, who was executed today, was the ${charUndef(props.executedToday)?.role}.
    `} />, undefined]);
  }

  const fortuneTeller = chs.find(c => c.role === 'Fortune Teller' && c.player);
  if (fortuneTeller && !fortuneTeller.killed) {
    const registersAsVillain = (player: string): boolean => {
      return player === villain?.player || player === props.fortuneTellerRegisterChoice;
    };
    prompts.push([fortuneTeller, <CopyText onCopy={copyText} text={`
      Respond with the name of 2 players (other than yourself) that you want to 
      see if they register as the Villain or not.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Fortune Teller first player"
          value={props.fortuneTellerChoices[0] ?? NULL}
          onChange={(e) => props.setFortuneTellerChoices([
            selectPlayer(e),
            props.fortuneTellerChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.fortuneTellerChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Fortune Teller second player"
          value={props.fortuneTellerChoices[1] ?? NULL}
          onChange={(e) => props.setFortuneTellerChoices([
            props.fortuneTellerChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.fortuneTellerChoices[0]}>{p}</option>)}
        </select>
        <div>{ 
          waitForDrunks ? waitForDrunks :
          !hasDistinctPlayers(props.fortuneTellerChoices) ? undefined :
          registersAsVillain(props.fortuneTellerChoices[0]) || registersAsVillain(props.fortuneTellerChoices[1]) ? 
          <CopyText onCopy={copyText} text="At least one of these players register as a Villain" /> : 
          <CopyText onCopy={copyText} text="Neither of these players register as a Villain" />
        }</div>
      </div>
    )]);
  }

  if (hero && heroCanAct) {
    prompts.push([hero, <CopyText onCopy={copyText} text={`
      Respond with the name of a player.
      If that player is the Villain, they will know who you are and will not be 
      able to kill anyone tonight.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Hero target"
          value={props.heroChoice ?? NULL}
          onChange={(e) => props.setHeroChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        <div>{ waitForDrunks ? waitForDrunks : '' }</div>
      </div>
    )]);
  }

  const waitForHero = heroCanAct && !charUndef(props.heroChoice) ? <StorytellerText text="Must wait for hero" /> : undefined;

  const cleric = chs.find(c => c.role === 'Cleric' && c.player);
  if (cleric && !cleric.killed) {
    prompts.push([cleric, <CopyText onCopy={copyText} text={`
      Respond with the name of a player (other than yourself) 
      to protect from the Villain tonight.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Cleric target"
          value={props.clericChoice ?? NULL}
          onChange={(e) => props.setClericChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        <div>{ waitForDrunks ? waitForDrunks : '' }</div>
      </div>
    )]);
  }

  const waitForCleric = cleric && !cleric.killed && !props.clericChoice ? <StorytellerText text="Must wait for cleric" /> : undefined;
  const waitForSavedFromDeath = waitForCleric || waitForHero;

  const madMagician = chs.find(c => c.role === 'Mad Magician' && c.player);
  if (madMagician) {
    if (!minion) {
      return <div className="panel empty-state"><StorytellerText text="Mad Magician requires a minion." /></div>;
    }
    prompts.push([madMagician, minion.killed ? <CopyText onCopy={copyText} text="Respond with the name of a player to kill" /> : 
    <CopyText onCopy={copyText} text={`
      Respond with the name of a player to kill,
      which can be yourself if you wish ${minion.player} to become the Mad Magician.
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Mad Magician target"
          value={props.madMagicianChoice ?? NULL}
          onChange={(e) => props.setMadMagicianChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        <div>{ waitForHero || heroResult(madMagician.player) }</div>
      </div>
    )]);
  }

  const waitForMadMagician = madMagician && !charUndef(props.madMagicianChoice) ? <StorytellerText text="Must wait for mad magician" /> : undefined;

  const grimReaper = chs.find(c => c.role === 'Grim Reaper' && c.player);
  if (grimReaper) {
    if (!minion?.player) {
      return <div className="panel empty-state"><StorytellerText text="Grim Reaper requires a minion." /></div>;
    }
    prompts.push([grimReaper, props.executedToday ? <CopyText onCopy={copyText} text="Someone was executed today, so you cannot kill tonight." /> : 
    <CopyText onCopy={copyText} text={`
      Respond with the name of a player to kill (other than yourself).
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        {!props.executedToday && <select
          className="playerChoice"
          aria-label="Grim Reaper target or skip"
          value={props.grimReaperChoice ?? NULL}
          onChange={(e) => props.setGrimReaperChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.filter(p => p !== grimReaper.player).map(p => <option value={p} key={p}>{p}</option>)}
          {/* Saves represent a skip with the Grim Reaper's own name. */}
          <option value={grimReaper.player} key={grimReaper.player}>{SKIP}</option>
        </select>}
        <div>{ waitForHero || heroResult(grimReaper.player) }</div>
      </div>
    )]);
  }

  const waitForGrimReaper = grimReaper && !props.executedToday && !charUndef(props.grimReaperChoice)
    ? <StorytellerText text="Must wait for grim reaper" /> : undefined;

  const vampire = chs.find(c => c.role === 'Vampire' && c.player);
  if (vampire) {
    prompts.push([vampire, <CopyText onCopy={copyText} text={`
      Respond with two names: 
      The first name is the player that if they are executed the next day, 
      they become a Vampire Spawn at the start of the next night.
      The second name is the player that you kill tonight.
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Vampire spawn target"
          value={props.vampireSpawnChoice ?? NULL}
          onChange={(e) => props.setVampireSpawnChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player to spawn</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.vampireChoice}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Vampire kill target"
          value={props.vampireChoice ?? NULL}
          onChange={(e) => props.setVampireChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player to kill</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.vampireSpawnChoice}>{p}</option>)}
        </select>
        <div>{ waitForHero || heroResult(vampire.player) }</div>
      </div>
    )]);
  }

  const waitForVampire = vampire && !hasDistinctPlayers([props.vampireSpawnChoice, props.vampireChoice]) ? <StorytellerText text="Must wait for vampire" /> : undefined;
  const waitForVillain = waitForMadMagician || waitForGrimReaper || waitForVampire;

  const dreamer = chs.find(c => c.role === 'Dreamer' && c.player);
  if (dreamer && !dreamer.killed) {
    const deadEvilPlayers = chs.filter(c => c.killed && c.registersAsEvil(trs));
    prompts.push([dreamer, waitForDrunks ? waitForDrunks : <CopyText onCopy={copyText} text={`
      You know ${deadEvilPlayers.length} dead player(s) are evil.  
      Note that a recluse appears evil, if there is one.
    `} />, undefined]);
  }

  const bedmaker = chs.find(c => c.role === 'Bedmaker' && c.player);
  if (bedmaker && !bedmaker.killed) {
    const countAbility = (player: string): 0 | 1 => {
      const ch = prompts.map(prompt => prompt[0]).find(ch => ch.player === player);
      if (!ch) {
        return 0;
      }
      if (ch.role === 'Assassin' && assassinSkipped) {
        return 0;
      }
      if (ch.role === 'Grim Reaper' && (grimReaperSkipped || props.executedToday)) {
        return 0;
      }
      return 1;
    };

    prompts.push([bedmaker, 
      <CopyText
        text={`
          Respond with the name of 2 players.
          You learn how many used their abilities tonight.
        `}
        onCopy={copyText}
      />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Bedmaker first player"
          value={props.bedmakerChoices[0] ?? NULL}
          onChange={(e) => props.setBedmakerChoices([
            selectPlayer(e),
            props.bedmakerChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.bedmakerChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Bedmaker second player"
          value={props.bedmakerChoices[1] ?? NULL}
          onChange={(e) => props.setBedmakerChoices([
            props.bedmakerChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.bedmakerChoices[0]}>{p}</option>)}
        </select>
        {
          waitForDrunks ? waitForDrunks : 
          waitForSavedFromDeath ? waitForSavedFromDeath : 
          waitForVillain ? waitForVillain : 
          waitForAssassin ? waitForAssassin :
          !hasDistinctPlayers(props.bedmakerChoices) ? undefined :
          <CopyText onCopy={copyText} text={(countAbility(props.bedmakerChoices[0]) + countAbility(props.bedmakerChoices[1])) + ' player(s) used their ability tonight'} />
        }
      </div>
    )]);
  }

  const getResultingDeaths = (): ReactElement => {
    const deadPlayers: [player: string, note: string][] = [];
    if (props.executedToday) {
      deadPlayers.push([props.executedToday, 'Executed Today'])
    }
    if (assassination) {
      deadPlayers.push([assassination, 'Assassinated']);
    }
    let villainKill: [player: string, note: string] | undefined = undefined;
    if (madMagician && props.madMagicianChoice && !heroStoppedVillain(madMagician.player)) {
      villainKill = [props.madMagicianChoice, 'Killed by Villain'];
    }
    if (
      grimReaper && !props.executedToday && props.grimReaperChoice &&
      !heroStoppedVillain(grimReaper.player) && props.grimReaperChoice !== grimReaper.player
    ) {
      villainKill = [props.grimReaperChoice, 'Killed by Villain'];
    }
    if (
      vampire && props.vampireChoice &&
      !heroStoppedVillain(vampire.player) && props.vampireChoice !== vampire.player
    ) {
      villainKill = [props.vampireChoice, 'Killed by Villain'];
    }
    if (
      villainKill &&
      bardHasTargets &&
      !bard?.killed &&
      !isTempDrunk(bard?.player) &&
      charUndef(props.bardChoices[0])?.isGood && 
      charUndef(props.bardChoices[1])?.isGood && 
      props.bardChoices.find(p => villainKill && p === villainKill[0])
    ) {
      villainKill[1] = 'NO KILL!  Villain stopped by Bard';
    }
    if (
      villainKill &&
      !isTempDrunk(cleric?.player) && 
      props.clericChoice === villainKill[0]
    ) {
      villainKill[1] = 'NO KILL!  Villain stopped by Cleric';
    }
    const townguard = chs.find(c => c.role === 'Townguard' && c.player && !c.killed);
    if (
      villainKill && townguard &&
      !townguard.isDrunk(trs) && !isTempDrunk(townguard.player) &&
      hasDistinctPlayers(props.townguardChoices) &&
      charUndef(props.townguardChoices[0])?.isGood &&
      charUndef(props.townguardChoices[1])?.isGood &&
      props.townguardChoices.find(p => villainKill && p === villainKill[0])
    ) {
      villainKill[1] = 'NO KILL!  Villain stopped by Townguard';
    }
    if (villainKill) {
      deadPlayers.push(villainKill);
      if (villainKill[0] === props.grandParentChoice && !villainKill[1].startsWith('NO KILL!')) {
        const grandparentPlayer = chs.find(c => c.role === 'Grandparent')?.player;
        if (grandparentPlayer) {
          deadPlayers.push([grandparentPlayer, 'Villain killed grandchild']);
        } else {
          console.error('grandchild killed but could not find grandparent');
        }
      }
    }
    return (
      <div className="outcome-list">
        {!deadPlayers.length && <p className="empty-state">No deaths to record.</p>}
        {deadPlayers.map((playerNote, index) => {
          const ch = charUndef(playerNote[0]);
          if (!ch) return null;
          const blocked = playerNote[1].startsWith('NO KILL!');
          const diedAtNight = !blocked && playerNote[1] !== 'Executed Today';
          return (
            <div key={index}>
              <CharacterRecord note={playerNote[1]} killOnly killDisabled={blocked} character={ch} update={props.updateCharacter} />
              {ch.role === 'Ravenkeeper' && diedAtNight && ch.player !== props.executedToday &&
                <div className="ravenkeeper-note">
                  <h3>Ravenkeeper died!</h3>
                  <CopyText
                    text="You were killed tonight!  As the Ravenkeeper, you need to name a player to learn their role."
                    onCopy={copyText}
                  />
                  <p>Look up the chosen player’s role in the player reference.</p>
                </div>
              }
            </div>
          );
        })}
      </div>
    );
  };

  const reset = () => {
    if (assassination) props.markAssassinUsed();
    if (heroStoppedVillain(villain?.player)) props.markHeroUsed();
    props.setExecutedToday(undefined);
    props.setBardChoices([undefined, undefined]);
    props.setDrunkFromBardChoice(undefined);
    props.setFortuneTellerChoices([undefined, undefined]);
    props.setPoisonerChoice(undefined);
    props.setSpyChoice(undefined);
    props.setHeroChoice(undefined);
    props.setClericChoice(undefined);
    props.setMadMagicianChoice(undefined);
    props.setGrimReaperChoice(undefined);
    props.setVampireSpawnChoice(undefined);
    props.setVampireChoice(undefined);
    props.setAssassinChoice(undefined);
    props.setBedmakerChoices([undefined, undefined]);
  };

  const nightWait = waitForDrunks || waitForSavedFromDeath || waitForVillain || waitForAssassin;
  const mastermind = chs.find(c => c.role === 'Mastermind' && c.player && !c.killed);

  return (
    <div className="night-layout">
      <section className="panel night-toolbar" aria-label="Night controls">
        <label>
          <span>Daytime execution</span>
          <select className="storyTellerChoice" value={props.executedToday ?? NULL} onChange={e => props.setExecutedToday(selectPlayer(e))}>
            <option value={NULL} key={NULL}>No execution</option>
            {playerCharacters.map(c => <option value={c.player} key={c.player}>{`${c.player} (${c.role})`}</option>)}
          </select>
        </label>
        <button type="button" className="button" onClick={reset}>Reset Night Phase</button>
      </section>
      {props.executedToday && trs.find(t => t.player === props.executedToday && t.role === 'Saint') &&
        <h3 className="night-alert">Game over! The Saint was executed!</h3>}
      {props.executedToday && villain?.player === props.executedToday && mastermind &&
        <h3 className="night-alert">One last day for the Mastermind to conquer!</h3>}
      {props.executedToday && villain?.player === props.executedToday && !mastermind &&
        <h3 className="night-alert">Game over! The Villain was executed!</h3>}
      <div className="workspace-grid">
        <section className="panel phase-panel" aria-labelledby="night-prompts-title">
          <div className="panel-heading">
            <div><h2 id="night-prompts-title">Night actions</h2><p>Work through each prompt in order. Player choices unlock the results.</p></div>
            <span className="panel-count">{prompts.length}</span>
          </div>
          {(props.assassinUsed || props.heroUsed) && <p className="spent-abilities">
            Used abilities · {[props.assassinUsed && 'Assassin', props.heroUsed && 'Hero'].filter(Boolean).join(', ')}
          </p>}
          <div className="prompt-list">
            {prompts.map(([character, message, controls], index) => (
              <PromptCard key={index} recipient={character} controls={controls}
                impairment={character.isDrunk(trs) ? 'Drunk' : isTempDrunk(character.player) ? 'Poisoned or drunk tonight' : undefined}>
                {message}
              </PromptCard>
            ))}
            {!prompts.length && <p className="empty-state">No player actions are pending. Assign roles in Players to start a game.</p>}
          </div>
        </section>
        <aside className="workspace-side" aria-label="Night results and game details">
          <section className="panel results-panel" aria-labelledby="deaths-title">
            <div className="panel-heading"><div><h2 id="deaths-title">Resulting Deaths</h2><p>Review outcomes and mark confirmed deaths.</p></div></div>
            <div className="result-content" aria-live="polite">{nightWait || getResultingDeaths()}</div>
          </section>
          {props.sidebar}
        </aside>
      </div>
      <CopyFeedback message={copyTextMessage} dismiss={() => setCopyTextMessage('')} />
    </div>
  );
}
