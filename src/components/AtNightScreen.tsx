import React, { ChangeEvent, FunctionComponent, ReactElement } from 'react';
import { Character, Trait } from '../entities/characters';
import { bedmakerResultText, buildPhaseActions, DeliveryProps, PhaseDelivery } from '../rooms/delivery';
import { hasDistinctPlayers } from '../utils/playerChoices';
import { CharacterRecord } from './CharacterRecord';
import { PromptCard } from './PromptCard';
import { PromptMessage } from './PromptMessage';
import { StorytellerChoice } from './StorytellerChoice';
import type { resolveNight } from '../engine/night';
import { StorytellerText } from './StorytellerText';

type PlayerUndef = string | undefined;
type CharUndef = Character | undefined;

const NULL = '_NULL';
const SKIP = '~~~Skip~~~';
const nightOrder = ['Evil Twin', 'Poisoner', 'Assassin', 'Bard', 'Spy', 'Gravekeeper', 'Fortune Teller',
  'Hero', 'Cleric', 'Mad Magician', 'Grim Reaper', 'Vampire', 'Dreamer', 'Ravenkeeper', 'Bedmaker'];

interface Props {
  characters: Character[];
  traits: Trait[];
  sidebar: ReactElement;
  sharedRoom?: boolean;
  delivery?: DeliveryProps;
  onFinishNight?: () => void;
  allowReset?: boolean;
  finishDisabled?: boolean;
  ravenkeeperChoice?: string;
  setRavenkeeperChoice: (player: PlayerUndef) => void;
  grandParentChoice: PlayerUndef;
  fortuneTellerRegisterChoice: PlayerUndef;
  townguardChoices: [PlayerUndef, PlayerUndef];
  execution?: { name: string; role?: string };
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
  night: ReturnType<typeof resolveNight>;
  playerId: (name?: string) => string | undefined;
  isPublicDead: (name?: string) => boolean;
  confirmOutcome: (id: string, dead: boolean, publicDead: boolean) => void;
  onResolve: () => void;
  bedmakerChoices: [PlayerUndef, PlayerUndef];
  setBedmakerChoices: (players: [PlayerUndef, PlayerUndef]) => void;
}

export const AtNightScreen: FunctionComponent<Props> = (props): ReactElement => {
  const prompts: [Character | Trait, string | ReactElement, ReactElement | undefined][] = [];
  const chs = props.characters;
  const trs = props.traits;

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
  const { night } = props;
  const isEligible = (character: Character) => night.eligiblePlayers.includes(props.playerId(character.player) ?? '');
  const minion = chs.find(c => c.type === 'minion' && c.player);
  const villain = chs.find(c => c.type === 'villain' && c.player);
  const hero = chs.find(c => c.role === 'Hero' && c.player);
  const heroCanAct = !!hero && isEligible(hero);
  const poisoner = chs.find(c => c.role === 'Poisoner' && c.player);
  const bard = chs.find(c => c.role === 'Bard' && c.player);
  const bardHasTargets = night.bardHasTargets;
  const bardDrunkOptions = players.filter(player => night.bardDrunkOptions.includes(props.playerId(player) ?? ''));
  const bardDrunkChoice = props.drunkFromBardChoice;
  const bardHasDrunkChoice = night.bardRuled && !!bardDrunkChoice;
  const isTempDrunk = (player?: string) => night.impaired.includes(props.playerId(player) ?? '');
  const heroStoppedVillain = (player?: string) => !!player && player === villain?.player && night.heroStopped;
  const heroResult = (player: PlayerUndef) => heroStoppedVillain(player)
    ? <PromptMessage deliver="result" text={`The Hero stopped you from murder tonight, but revealed themselves to be ${hero?.player}.`} />
    : undefined;

  const evilTwin = chs.find(c => c.role === 'Evil Twin' && c.player);
  const minionWasDead = !!night.twinSuccession;
  if (evilTwin && !evilTwin.killed && minion && minionWasDead) {
    prompts.push([evilTwin, (
      <span>
        {villain?.player && <PromptMessage deliver="prompt" recipient={villain.player} text={`
        ${evilTwin.player} is the Evil Twin and 
        is taking on the role of your ${minion.role} Minion since they are dead.
        `} />}
        <br /><br />
        <PromptMessage deliver="prompt" text={`
        The Minion is dead!  The Villain, ${villain?.player}, 
        now knows that you are the Evil Twin
        and you will now have the same powers as the ${minion.role} Minion.
        `} />
      </span>
    ), undefined]);
  }

  if (poisoner && isEligible(poisoner)) {
    prompts.push([poisoner, <PromptMessage deliver="prompt" text={`
      Respond with the name of a player.
      Their ability malfunctions until the start of the next night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Poisoner target"
          data-action="poisoner"
          value={props.poisonerChoice ?? NULL}
          onChange={(e) => props.setPoisonerChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.map(p => <option value={p} key={p}>{p}</option>)}
        </select>
      </div>
    )]);
  }

  const waitForPoisoner = night.waiting.poisoner ? <StorytellerText text="Must wait for poisoner" /> : undefined;

  const spy = chs.find(c => c.role === 'Spy' && c.player);
  if (spy && isEligible(spy)) {
    const spyTarget = charUndef(props.spyChoice === spy.player ? undefined : props.spyChoice);
    const getTraitsText = () => {
      const traits = trs.filter(t => t.player === props.spyChoice);
      if (!traits.length) {
        return '';
      }
      return ' and has the trait(s): ' + traits.map(t => t.role).join(', ');
    };
    prompts.push([spy, <PromptMessage deliver="prompt" text={`
      Respond with the name of a player (other than yourself).
      You will learn their role.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Spy target"
          data-action="spy"
          value={spyTarget?.player ?? NULL}
          onChange={(e) => props.setSpyChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.filter(p => p !== spy.player).map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        {spyTarget &&
          <div><PromptMessage deliver="result" text={`${spyTarget.player} is the ${spyTarget.role}${getTraitsText()}`} /></div>
        }
      </div>
    )]);
  }

  const assassin = chs.find(c => c.role === 'Assassin' && c.player);
  const assassinCanAct = !!assassin && isEligible(assassin) && !props.assassinUsed;
  if (assassin && assassinCanAct) {
    prompts.push([assassin, <PromptMessage deliver="prompt" text={`
      If you wish to use your one-time ability, respond with the name of the 
      player you wish to kill (other than yourself).
      Otherwise, respond with "skip".
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Assassin target or skip"
          data-action="assassin"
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

  const waitForAssassin = night.waiting.assassin ? <StorytellerText text="Must wait for assassin" /> : undefined;

  if (bard && isEligible(bard)) {
    prompts.push([bard, <PromptMessage deliver="prompt" text={`
      Respond with the name of 2 players (other than yourself).
      Only if both of them are good, they cannot die at night until you do.
      One of them is going to be Drunk tonight.
      You do not know if they are good or evil.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Bard first player"
          data-action="bard-0"
          value={props.bardChoices[0] ?? NULL}
          onChange={(e) => props.setBardChoices([
            selectPlayer(e),
            props.bardChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === bard.player || p === props.bardChoices[1]} data-sibling-selection={p !== bard.player && p === props.bardChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Bard second player"
          data-action="bard-1"
          value={props.bardChoices[1] ?? NULL}
          onChange={(e) => props.setBardChoices([
            props.bardChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === bard.player || p === props.bardChoices[0]} data-sibling-selection={p !== bard.player && p === props.bardChoices[0]}>{p}</option>)}
        </select>
        {!bardHasTargets ?
          <div><StorytellerText text="Wait for bard to choose" /></div>
        :
          <div>
            <StorytellerChoice label="Bard drunk player" value={bardHasDrunkChoice ? bardDrunkChoice : undefined}
              onSelect={props.setDrunkFromBardChoice}>
              <option value="" key={NULL}>Drunk Player</option>
              {bardDrunkOptions.map(p => <option value={p} key={p}>{`${p} (${charUndef(p)?.role})`}</option>)}
              {/* Saves represent no drunk with the Bard's own name. */}
              <option value={bard.player} key={bard.player}>No drunk</option>
            </StorytellerChoice>
          </div>
        }
      </div>
    )]);
  }

  const waitForBard = night.waiting.bard ? <StorytellerText text="Must wait for bard" /> : undefined;

  const waitForDrunks = waitForBard || waitForPoisoner;

  const gravekeeper = chs.find(c => c.role === 'Gravekeeper' && c.player);
  if (gravekeeper && props.execution?.role && isEligible(gravekeeper)) {
    prompts.push([gravekeeper, !props.delivery && waitForDrunks ? waitForDrunks : <PromptMessage deliver="result" text={`
      ${props.execution.name}, who was executed today, was the ${props.execution.role}.
    `} />, undefined]);
  }

  const fortuneTeller = chs.find(c => c.role === 'Fortune Teller' && c.player);
  if (fortuneTeller && isEligible(fortuneTeller)) {
    const registersAsVillain = (player: string): boolean => {
      return player === villain?.player || (player === props.fortuneTellerRegisterChoice && !trs.some(trait => trait.role === 'Recluse' && trait.player === player));
    };
    prompts.push([fortuneTeller, <PromptMessage deliver="prompt" text={`
      Respond with the name of 2 players (other than yourself) that you want to 
      see if they register as the Villain or not.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Fortune Teller first player"
          data-action="fortune-0"
          data-other-player
          value={props.fortuneTellerChoices[0] ?? NULL}
          onChange={(e) => props.setFortuneTellerChoices([
            selectPlayer(e),
            props.fortuneTellerChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.fortuneTellerChoices[1]} data-sibling-selection={p === props.fortuneTellerChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Fortune Teller second player"
          data-action="fortune-1"
          data-other-player
          value={props.fortuneTellerChoices[1] ?? NULL}
          onChange={(e) => props.setFortuneTellerChoices([
            props.fortuneTellerChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.fortuneTellerChoices[0]} data-sibling-selection={p === props.fortuneTellerChoices[0]}>{p}</option>)}
        </select>
        <div>{ 
          waitForDrunks ? waitForDrunks :
          !hasDistinctPlayers(props.fortuneTellerChoices) ? undefined :
          registersAsVillain(props.fortuneTellerChoices[0]) || registersAsVillain(props.fortuneTellerChoices[1]) ? 
          <PromptMessage deliver="result" text="At least one of these players register as a Villain" /> :
          <PromptMessage deliver="result" text="Neither of these players register as a Villain" />
        }</div>
      </div>
    )]);
  }

  if (hero && heroCanAct) {
    prompts.push([hero, <PromptMessage deliver="prompt" text={`
      Respond with the name of a player.
      If that player is the Villain, they will know who you are and will not be 
      able to kill anyone tonight.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Hero target"
          data-action="hero"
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

  const waitForHero = night.waiting.hero ? <StorytellerText text="Must wait for hero" /> : undefined;

  const cleric = chs.find(c => c.role === 'Cleric' && c.player);
  if (cleric && isEligible(cleric)) {
    prompts.push([cleric, <PromptMessage deliver="prompt" text={`
      Respond with the name of a player (other than yourself) 
      to protect from the Villain tonight.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Cleric target"
          data-action="cleric"
          data-other-player
          value={props.clericChoice ?? NULL}
          onChange={(e) => props.setClericChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player</option>
          {players.filter(p => p !== cleric.player).map(p => <option value={p} key={p}>{p}</option>)}
        </select>
        <div>{ waitForDrunks ? waitForDrunks : '' }</div>
      </div>
    )]);
  }

  const waitForCleric = night.waiting.cleric ? <StorytellerText text="Must wait for cleric" /> : undefined;
  const waitForSavedFromDeath = waitForCleric || waitForHero;

  const madMagician = chs.find(c => c.role === 'Mad Magician' && c.player);
  if (madMagician && props.sharedRoom && heroStoppedVillain(madMagician.player)) {
    prompts.push([madMagician, heroResult(madMagician.player)!, undefined]);
  } else if (madMagician && isEligible(madMagician)) {
    if (!minion && !props.sharedRoom) {
      return <div className="panel empty-state"><StorytellerText text="Mad Magician requires a minion." /></div>;
    }
    prompts.push([madMagician, !minion || minion.killed ? <PromptMessage deliver="prompt" text="Respond with the name of a player to kill" /> :
    <PromptMessage deliver="prompt" text={`
      Respond with the name of a player to kill,
      which can be yourself if you wish ${minion.player} to become the Mad Magician.
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Mad Magician target"
          data-action="magician"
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

  const grimReaper = chs.find(c => c.role === 'Grim Reaper' && c.player);
  if (grimReaper && props.sharedRoom && heroStoppedVillain(grimReaper.player)) {
    prompts.push([grimReaper, heroResult(grimReaper.player)!, undefined]);
  } else if (grimReaper && isEligible(grimReaper)) {
    if (!minion?.player && !props.sharedRoom) {
      return <div className="panel empty-state"><StorytellerText text="Grim Reaper requires a minion." /></div>;
    }
    prompts.push([grimReaper, night.reaperBlockedByDayDeath ? <PromptMessage deliver="prompt" text="Someone died today, so you cannot kill tonight." /> :
    <PromptMessage deliver="prompt" text={`
      Respond with the name of a player to kill (other than yourself).
      This player will still be able to use their ability this night.
    `} />, (
      <div className="choice-row">
        {!night.reaperBlockedByDayDeath && <select
          className="playerChoice"
          aria-label="Grim Reaper target or skip"
          data-action="reaper"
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

  const vampire = chs.find(c => c.role === 'Vampire' && c.player);
  if (vampire && props.sharedRoom && heroStoppedVillain(vampire.player)) {
    prompts.push([vampire, heroResult(vampire.player)!, undefined]);
  } else if (vampire && isEligible(vampire)) {
    prompts.push([vampire, <PromptMessage deliver="prompt" text={`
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
          data-action="spawn"
          value={props.vampireSpawnChoice ?? NULL}
          onChange={(e) => props.setVampireSpawnChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player to spawn</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.vampireChoice} data-sibling-selection={p === props.vampireChoice}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Vampire kill target"
          data-action="vampire"
          value={props.vampireChoice ?? NULL}
          onChange={(e) => props.setVampireChoice(selectPlayer(e))}
        >
          <option value={NULL} key={NULL}>Select player to kill</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.vampireSpawnChoice} data-sibling-selection={p === props.vampireSpawnChoice}>{p}</option>)}
        </select>
        <div>{ waitForHero || heroResult(vampire.player) }</div>
      </div>
    )]);
  }

  const waitForVillain = night.waiting.villain
    ? <StorytellerText text={`Must wait for ${villain?.role.toLowerCase()}`} /> : undefined;

  const dreamer = chs.find(c => c.role === 'Dreamer' && c.player);
  if (dreamer && isEligible(dreamer)) {
    const deadEvilPlayers = chs.filter(c => c.killed && c.registersAsEvil(trs));
    prompts.push([dreamer, waitForDrunks ? waitForDrunks : <PromptMessage deliver="result" text={`
      You know ${deadEvilPlayers.length} dead player(s) are evil.  
      Note that a recluse appears evil, if there is one.
    `} />, undefined]);
  }

  const bedmaker = chs.find(c => c.role === 'Bedmaker' && c.player);
  if (bedmaker && isEligible(bedmaker)) {
    const activityCount = night.ravenkeeper && !props.ravenkeeperChoice ? undefined : night.bedmakerCount;

    prompts.push([bedmaker, 
      <PromptMessage
        deliver="prompt"
        text={`
          Respond with the name of 2 players.
          You learn how many used their abilities tonight.
        `}
      />, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Bedmaker first player"
          data-action="bedmaker-0"
          value={props.bedmakerChoices[0] ?? NULL}
          onChange={(e) => props.setBedmakerChoices([
            selectPlayer(e),
            props.bedmakerChoices[1],
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.bedmakerChoices[1]} data-sibling-selection={p === props.bedmakerChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Bedmaker second player"
          data-action="bedmaker-1"
          value={props.bedmakerChoices[1] ?? NULL}
          onChange={(e) => props.setBedmakerChoices([
            props.bedmakerChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={NULL} key={NULL}>Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.bedmakerChoices[0]} data-sibling-selection={p === props.bedmakerChoices[0]}>{p}</option>)}
        </select>
        {
          waitForDrunks ? waitForDrunks : 
          waitForSavedFromDeath ? waitForSavedFromDeath : 
          waitForVillain ? waitForVillain : 
          waitForAssassin ? waitForAssassin :
          activityCount === undefined ? undefined :
          <PromptMessage deliver="result" text={bedmakerResultText(activityCount)} resultCount={activityCount} />
        }
      </div>
    )]);
  }

  const nightWait = waitForDrunks || waitForSavedFromDeath || waitForVillain || waitForAssassin;
  const holdResults = (recipient: Character | Trait) => !!waitForDrunks || recipient.isDrunk(trs) || isTempDrunk(recipient.player);
  const outcomes = nightWait ? [] : night.outcomes;
  const impairment = (recipient: Character | Trait) => recipient.isDrunk(trs) ? 'Drunk'
    : isTempDrunk(recipient.player) ? 'Poisoned or drunk tonight' : undefined;
  const ravenkeeper = chs.find(character => character.role === 'Ravenkeeper' && !!character.player);
  const ravenkeeperDied = !!ravenkeeper && !nightWait && !!night.ravenkeeper && props.playerId(ravenkeeper.player) === night.ravenkeeper;
  const ravenkeeperTarget = charUndef(props.ravenkeeperChoice);
  const ravenkeeperMessage = ravenkeeperDied && <>
    <PromptMessage deliver="prompt" text="You were killed tonight. As the Ravenkeeper, choose a player to learn their role." />
    <select className="playerChoice" aria-label="Ravenkeeper target" data-action="ravenkeeper"
      value={props.ravenkeeperChoice ?? NULL} onChange={event => props.setRavenkeeperChoice(selectPlayer(event))}>
      <option value={NULL}>Select player</option>
      {players.filter(player => player !== ravenkeeper?.player).map(player => <option key={player} value={player}>{player}</option>)}
    </select>
    {ravenkeeperTarget && <PromptMessage deliver="result" text={`${ravenkeeperTarget.player} is the ${ravenkeeperTarget.role}.`} />}
  </>;
  const results = <div className="outcome-list">
    {!outcomes.length && <p className="empty-state">No deaths to record.</p>}
    {outcomes.map(outcome => {
      const character = chs.find(entry => props.playerId(entry.player) === outcome.playerId);
      if (!character) return null;
      const view = character.copy();
      if (!outcome.dead) view.killed = props.isPublicDead(character.player);
      return <CharacterRecord key={outcome.playerId} note={outcome.causes.join(' · ')} killOnly killDisabled={!outcome.publicDead}
        character={view} update={updated => props.confirmOutcome(outcome.playerId, updated.killed && outcome.dead, updated.killed)} />;
    })}
    {!props.delivery && ravenkeeperMessage && <div className="ravenkeeper-note"><h3>Ravenkeeper died!</h3>
      {ravenkeeperMessage}
    </div>}
  </div>;

  const reset = () => {
    props.onResolve();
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
    props.setRavenkeeperChoice(undefined);
    props.onFinishNight?.();
  };

  const actions = props.delivery && buildPhaseActions([
    ...prompts.map(([recipient, message, controls]) => ({
      recipient, contents: [message, controls], impaired: holdResults(recipient), impairment: impairment(recipient),
      gmWait: recipient.role === 'Bard' && bardHasTargets && !night.bardRuled
        ? 'Choose who is drunk from the Bard’s selections, or select No drunk.' : undefined,
    })),
    ...(ravenkeeper && ravenkeeperMessage ? [{
      recipient: ravenkeeper, contents: ravenkeeperMessage, impaired: holdResults(ravenkeeper), impairment: impairment(ravenkeeper),
      beforeSend: ravenkeeper.killed ? undefined : 'Confirm the Ravenkeeper’s death in Night outcomes before waking them.',
    }] : []),
  ], nightOrder);

  return (
    <div className="night-layout">
      {night.verdict === 'last-day' && <h3 className="night-alert">One last day for the Mastermind to conquer!</h3>}
      {night.verdict === 'evil' && <h3 className="night-alert">Game over! {night.verdictReason === 'saint' && 'The Saint was executed! '}The evil team wins.</h3>}
      {night.verdict === 'good' && <h3 className="night-alert">Game over! {night.verdictReason === 'villain' && 'The Villain was executed! '}The good team wins.</h3>}
      <div className={actions ? 'workspace-grid live-night-grid' : 'workspace-grid'}>
        <div className="night-action-list">
          {props.assassinUsed && <p className="spent-abilities">Used abilities · Assassin</p>}
          {props.delivery && actions ? <>
            <PhaseDelivery {...props.delivery} steps={actions.steps} />
            {props.delivery.renderActions(actions.steps, actions.details)}
          </> : <section className="panel phase-panel" aria-labelledby="night-prompts-title">
            <div className="panel-heading">
              <div><h2 id="night-prompts-title">Night actions</h2><p>Review each action in order.</p></div>
            </div>
            <div className="prompt-list">
              {prompts.map(([character, message, controls], index) => <PromptCard key={index} recipient={character}
                controls={controls} impairment={impairment(character)}>{message}</PromptCard>)}
              {!prompts.length && <p className="empty-state">No night actions are pending.</p>}
            </div>
          </section>}
        </div>
        <aside className="workspace-side" aria-label="Night outcomes and roster">
          <section className="panel results-panel" id="night-outcomes" aria-labelledby="deaths-title">
            <div className="panel-heading"><div><h2 id="deaths-title">Night outcomes</h2><p>Review and mark confirmed deaths.</p></div></div>
            <div className="result-content" aria-live="polite">{nightWait || results}</div>
          </section>
          {props.sidebar}
        </aside>
      </div>
      {(props.onFinishNight || props.allowReset) && <section className="panel night-toolbar" aria-label="Night controls">
        <p>{props.onFinishNight && (props.finishDisabled ? 'Complete the night actions to continue.' : 'Review the night outcomes before continuing to Day.')}</p>
        <button type="button" className={props.onFinishNight ? 'button button-accent' : 'button'} disabled={props.finishDisabled}
          onClick={reset}>{props.onFinishNight ? 'Finish night' : 'Reset Night Phase'}</button>
      </section>}
    </div>
  );
}
