import { ChangeEvent, FunctionComponent, ReactElement, useMemo } from 'react';
import { Character, Trait } from '../entities/characters';
import { buildPhaseActions, DeliveryProps, PhaseDelivery } from '../rooms/delivery';
import { hasDistinctPlayers } from '../utils/playerChoices';
import { shuffleArray } from '../utils/shuffle';
import { StorytellerText } from './StorytellerText';
import { bluffAnnouncement } from '../rooms/bluffRoles';
import { BluffRoles, MAX_BLUFF_ROLES } from './BluffRoles';
import { PromptCard } from './PromptCard';
import { PromptMessage } from './PromptMessage';
import { StorytellerChoice } from './StorytellerChoice';

type PlayerUndef = string | undefined;
type CharUndef = Character | undefined;

const NULL = '_NULL';

interface Props {
  characters: Character[];
  traits: Trait[];
  bluffChoices: { character: Character; index: number }[];
  updateBluff: (index: number, checked: boolean) => void;
  resendBluffs?: { key: string; disabled: boolean; toPhone: () => Promise<void> };
  sharedRoom?: boolean;
  delivery?: DeliveryProps;
  gossipmongerChoices: [PlayerUndef, PlayerUndef];
  setGossipmongerChoices: (players: [PlayerUndef, PlayerUndef]) => void;
  investigatorChoice: PlayerUndef;
  setInvestigatorChoice: (player: PlayerUndef) => void;
  medicineDoctorChoices: [PlayerUndef, PlayerUndef];
  setMedicineDoctorChoices: React.Dispatch<React.SetStateAction<[PlayerUndef, PlayerUndef]>>;
  grandParentChoice: PlayerUndef;
  setGrandParentChoice: (player: PlayerUndef) => void;
  townguardChoices: [PlayerUndef, PlayerUndef];
  setTownguardChoices: (players: [PlayerUndef, PlayerUndef]) => void;
  fortuneTellerChoice: PlayerUndef;
  setFortuneTellerChoice: (player: PlayerUndef) => void;
  vampireSpawnChoice: PlayerUndef;
  setVampireSpawnChoice: (player: PlayerUndef) => void;
  vampireTargets: string[];
  openingComplete: boolean;
}

export const StartGameScreen: FunctionComponent<Props> = (props): ReactElement => {
  const prompts: [Character | Trait, string | ReactElement, ReactElement | undefined][] = [];
  const traitPrompts: [Trait, string][] = [];
  const chs = props.characters;
  const trs = props.traits;
  
  const charUndef = (player: PlayerUndef): CharUndef => {
    return chs.find(c => c.player === player);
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
  const villain = chs.find(c => c.type === 'villain' && c.player);
  const vampire = villain?.role === 'Vampire' ? villain : undefined;
  const vampireSetup = vampire && minion && !props.openingComplete ? 'Clear all Minion assignments before sending the Vampire’s opening prompt.' : undefined;
  const progress = props.delivery?.progress;
  const bluffRoles = props.bluffChoices.filter(({ character }) => character.sharedWithVillainIfUnused).map(({ character }) => character.role);
  const bluffsReady = bluffRoles.length === MAX_BLUFF_ROLES || !!progress?.legacy;

  const investigatorCandidates = useMemo(() => {
    const candidates = [minion?.player, props.investigatorChoice];
    shuffleArray(candidates);
    return candidates;
  }, [minion?.player, props.investigatorChoice]);
  const [medicineFirst, medicineSecond] = props.medicineDoctorChoices;
  const medicineCandidates = useMemo(() => {
    const candidates = [medicineFirst, medicineSecond];
    shuffleArray(candidates);
    return candidates;
  }, [medicineFirst, medicineSecond]);

  const bluffSuggestion = (hasMinion: boolean) => bluffRoles.length ? `
      ${bluffAnnouncement}
      ${bluffRoles.join(', ')}.
      Choose a role to blend in with${hasMinion && bluffRoles.length > 1 ? ' and give your Minion a different bluff' : ''}.
      You will not be given that role’s abilities.
  ` : '';

  if (vampire) {
    prompts.push([vampire, `
      You are the Vampire. You do not start with any Minions, and you are on the evil team.
      ${bluffSuggestion(false)}
      ${props.openingComplete || props.vampireTargets.length ? 'Choose a player to mark for the coming day. If the town executes them that day, they become your Vampire Spawn at the start of the next night. They stay dead and join the evil team.' : 'There is no eligible player to mark for the coming day.'}
      On later nights, you can mark a player and choose a different player to kill.
    `, !props.openingComplete && props.vampireTargets.length ? <select className="playerChoice" aria-label="Vampire spawn target" data-action="spawn"
      value={props.vampireTargets.includes(props.vampireSpawnChoice ?? '') ? props.vampireSpawnChoice : NULL}
      onChange={event => props.setVampireSpawnChoice(selectPlayer(event))}>
      <option value={NULL}>Select player to mark</option>
      {props.vampireTargets.map(player => <option key={player} value={player}>{player}</option>)}
    </select> : undefined]);
  } else if (minion && villain) {
    prompts.push([minion, `
      You are a Minion.
      You are on the evil team.
      ${villain.player} is your Villain and they are the ${villain.role}.
      They know who you are and you should plan together secretly.
    `, undefined]);

    prompts.push([villain, `
      You are the Villain.
      You are on the evil team.
      ${minion.player} is your Minion and they are the ${minion.role}.
      They know who you are and you should plan together secretly.

      ${bluffSuggestion(true)}
    `, undefined]);
  } else if (villain) {
    prompts.push([villain, `
      You are the Villain.
      You are on the evil team and you have no teammates.

      ${bluffSuggestion(false)}
    `, undefined]);
  }

  const gravekeeper = chs.find(c => c.role === 'Gravekeeper' && c.player);
  if (gravekeeper) {
    prompts.push([gravekeeper, `
      You are the Gravekeeper.
      Each night, I will tell you the role of the characters that were 
      executed (aka, voted by the group for death) the previous day.
    `, undefined]);
  }

  const gossipmonger = chs.find(c => c.role === 'Gossipmonger' && c.player);
  if (gossipmonger) {
    let response: string | undefined = undefined;
    if (hasDistinctPlayers(props.gossipmongerChoices)) {
      const choice0IsEvil = chs.find(c => c.player === props.gossipmongerChoices[0])?.registersAsEvil(trs);
      const choice1IsEvil = chs.find(c => c.player === props.gossipmongerChoices[1])?.registersAsEvil(trs);
      if (choice0IsEvil && choice1IsEvil) {
        response = 'Both are evil';
      } else if (!choice0IsEvil && !choice1IsEvil) {
        response = 'Neither are evil';
      } else {
        response = 'One is evil';
      }
    }
    prompts.push([gossipmonger, `
      You are the Gossipmonger.
      Respond with the name of 2 players (other than yourself);
      you will learn if neither, one, or both of them are evil.
    `, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Gossipmonger first player"
          data-action="gossipmonger-0"
          data-other-player
          value={props.gossipmongerChoices[0]}
          onChange={(e) => props.setGossipmongerChoices([
            selectPlayer(e),
            props.gossipmongerChoices[1],
          ])}
        >
          <option value={''} key="_NULL">Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.gossipmongerChoices[1]} data-sibling-selection={p === props.gossipmongerChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Gossipmonger second player"
          data-action="gossipmonger-1"
          data-other-player
          value={props.gossipmongerChoices[1]}
          onChange={(e) => props.setGossipmongerChoices([
            props.gossipmongerChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={''} key="_NULL">Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.gossipmongerChoices[0]} data-sibling-selection={p === props.gossipmongerChoices[0]}>{p}</option>)}
        </select>
        {!!response && <PromptMessage deliver="result" text={response} />}
      </div>
    )]);
  }

  const investigator = chs.find(c => c.role === 'Investigator' && c.player);
  if (investigator && vampire) {
    prompts.push([investigator, 'You are the Investigator. There is no Minion in play at the start of this game.', undefined]);
  } else if (investigator && !minion) {
    if (!props.sharedRoom) {
      return <div className="panel empty-state"><StorytellerText text="Cannot have an investigator without a minion." /></div>;
    }
    prompts.push([investigator, <StorytellerText text="Assign a Minion to generate the Investigator’s opening clue." />, undefined]);
  } else if (investigator && minion) {
    prompts.push([investigator, props.investigatorChoice ? `
      You are the Investigator.
      You know that either ${investigatorCandidates[0]} or ${investigatorCandidates[1]} is the ${minion?.role} Minion.
    ` : <StorytellerText text="Select a player to appear to be the minion" />, (
      <div className="choice-row">
        <StorytellerChoice
          label="Investigator decoy"
          value={props.investigatorChoice}
          onSelect={value => props.setInvestigatorChoice(value)}
        >
          <option value={''} key="_NULL">Registers as Minion</option>
          {playerCharacters.map(c => <option value={c.player} key={c.player}>{`${c.player} (${c.role})`}</option>)}
        </StorytellerChoice>
      </div>
    )]);
  }

  const bedmaker = chs.find(c => c.role === 'Bedmaker' && c.player);
  if (bedmaker) {
    prompts.push([bedmaker, `
      You are the Bedmaker.
      Each night, I'll ask you to choose 2 players.
      You learn how many (either "neither", "one", or "both")
      used their abilities that night.
    `, undefined]);
  }

  const medicineDoctor = chs.find(c => c.role === 'Medicine Doctor' && c.player);
  if (medicineDoctor) {
    prompts.push([medicineDoctor, hasDistinctPlayers(props.medicineDoctorChoices) ? `
      You are the Medicine Doctor.
      You know that either ${medicineCandidates[0]} or ${medicineCandidates[1]} is the ${charUndef(props.medicineDoctorChoices[0])?.role} Townsfolk.
    ` : <StorytellerText text="Select a Townsfolk and another player to appear as that Townsfolk" />, (
      <div className="choice-row">
        <StorytellerChoice
          label="Medicine Doctor target"
          value={props.medicineDoctorChoices[0]}
          onSelect={value => props.setMedicineDoctorChoices(([, second]) => [value, second])}
        >
          <option value={''} key="_NULL">Target Townsfolk</option>
          {playerCharacters.filter(c => c.isGood).map(c => (
            <option value={c.player} key={c.player} disabled={c.player === props.medicineDoctorChoices[1]}>{`${c.player} (${c.role})`}</option>
          ))}
        </StorytellerChoice>
        <StorytellerChoice
          label="Medicine Doctor decoy"
          value={props.medicineDoctorChoices[1]}
          onSelect={value => props.setMedicineDoctorChoices(([first]) => [first, value])}
        >
          <option value={''} key="_NULL">Registers as Townsfolk</option>
          {playerCharacters.map(c => (
            <option value={c.player} key={c.player} disabled={c.player === props.medicineDoctorChoices[0]}>{`${c.player} (${c.role})`}</option>
          ))}
        </StorytellerChoice>
      </div>
    )]);
  }

  const hero = chs.find(c => c.role === 'Hero' && c.player);
  if (hero) {
    prompts.push([hero, `
      You are the Hero.
      Each night, I'll ask you to choose a player.
      If they are the Villain, they learn that you are the Hero
      but they cannot kill anyone that night.
      This effect only applies once.
    `, undefined]);
  }

  const grandParent = chs.find(c => c.role === 'Grandparent' && c.player);
  if (grandParent) {
    prompts.push([grandParent, props.grandParentChoice ? `
      You are the Grandparent.
      Your grandchild is ${props.grandParentChoice} and is the ${charUndef(props.grandParentChoice)?.role} Townsfolk.
      If the Villain kills your grandchild, you die too.
    ` : <StorytellerText text="Select a player to be the grandchild" />, (
      <div className="choice-row">
        <StorytellerChoice
          label="Grandchild"
          value={props.grandParentChoice}
          onSelect={value => props.setGrandParentChoice(value)}
        >
          <option value={''} key="_NULL">Select Grandchild</option>
          {playerCharacters.filter(c => c.isGood && c.player !== grandParent.player).map(c => <option value={c.player} key={c.player}>{`${c.player} (${c.role})`}</option>)}
        </StorytellerChoice>
      </div>
    )]);
  }

  const oracle = chs.find(c => c.role === 'Oracle' && c.player);
  if (oracle) {
    prompts.push([oracle, `
      You are the Oracle.
      Once per game during the day, you may privately ask me any yes/no question.
      I will answer truthfully.
    `, undefined]);
  }

  const dreamer = chs.find(c => c.role === 'Dreamer' && c.player);
  if (dreamer) {
    prompts.push([dreamer, `
      You are the Dreamer.
      Each night, I will tell you how many dead players are evil.
    `, undefined]);
  }

  const townguard = chs.find(c => c.role === 'Townguard' && c.player);
  if (townguard) {
    prompts.push([townguard, `
      You are the Townguard.
      Respond with the name of 2 players (other than yourself).
      Only if both of them are good, they cannot die at night until you do.
      You do not know if they are good or evil.
    `, (
      <div className="choice-row">
        <select
          className="playerChoice"
          aria-label="Townguard first player"
          data-action="townguard-0"
          data-other-player
          value={props.townguardChoices[0]}
          onChange={(e) => props.setTownguardChoices([
            selectPlayer(e),
            props.townguardChoices[1],
          ])}
        >
          <option value={''} key="_NULL">Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.townguardChoices[1]} data-sibling-selection={p === props.townguardChoices[1]}>{p}</option>)}
        </select>
        <select
          className="playerChoice"
          aria-label="Townguard second player"
          data-action="townguard-1"
          data-other-player
          value={props.townguardChoices[1]}
          onChange={(e) => props.setTownguardChoices([
            props.townguardChoices[0],
            selectPlayer(e),
          ])}
        >
          <option value={''} key="_NULL">Select Player</option>
          {players.map(p => <option value={p} key={p} disabled={p === props.townguardChoices[0]} data-sibling-selection={p === props.townguardChoices[0]}>{p}</option>)}
        </select>
      </div>
    )]);
  }

  const fortuneTeller = chs.find(c => c.role === 'Fortune Teller' && c.player);
  if (fortuneTeller) {
    prompts.push([fortuneTeller, props.fortuneTellerChoice ? `
    You are the Fortune Teller.
    Each night, I'll ask you to choose 2 players and you learn if either is the Villain.
    Note that 1 other player registers as a Villain that is not actually the Villain.
    ` : <StorytellerText text="Select a player to register as a Villain" />, (
      <div className="choice-row">
        <StorytellerChoice
          label="Fortune Teller decoy"
          value={props.fortuneTellerChoice}
          onSelect={value => props.setFortuneTellerChoice(value)}
        >
          <option value={''} key="_NULL">Select Register as Villain</option>
          {playerCharacters.filter(c => c.type !== 'villain' && !trs.some(trait => trait.role === 'Recluse' && trait.player === c.player))
            .map(c => <option value={c.player} key={c.player}>{`${c.player} (${c.role})`}</option>)}
        </StorytellerChoice>
      </div>
    )]);
  }

  const ravenkeeper = chs.find(c => c.role === 'Ravenkeeper' && c.player);
  if (ravenkeeper) {
    prompts.push([ravenkeeper, `
      You are the Ravenkeeper.
      If you die at night, I will let you know and 
      you will choose a player to learn of their role.
    `, undefined]);
  }

  const saint = trs.find(t => t.role === 'Saint' && t.player);
  if (saint) {
    traitPrompts.push([saint, `
      You have the Saint trait.
      If you are executed (aka, voted by the group for death),
      the good team loses.
    `]);
  }

  const recluse = trs.find(t => t.role === 'Recluse' && t.player);
  if (recluse) {
    traitPrompts.push([recluse, `
      You have the Recluse trait.
      You may register as evil, but not the Villain.
    `]);
  }

  const lucky = trs.find(t => t.role === 'Lucky' && t.player);
  if (lucky) {
    traitPrompts.push([lucky, `
      You have the Lucky trait.
      The first time you die at night, you don't.
    `]);
  }

  const poisoner = chs.find(c => c.role === 'Poisoner' && c.player);
  if (poisoner) {
    prompts.push([poisoner, `
      You are the Poisoner.
      Each night, I'll ask you to choose a player.
      Their ability malfunctions (aka doesn't do what they think it does, such as giving false answers)
      until the start of the next night.
    `, undefined]);
  }

  const spy = chs.find(c => c.role === 'Spy' && c.player);
  if (spy) {
    prompts.push([spy, `
      You are the Spy.
      Each night, I'll ask you to choose a player.
      I will tell you their role and traits (if they have any).
    `, undefined]);
  }

  const assassin = chs.find(c => c.role === 'Assassin' && c.player);
  if (assassin) {
    prompts.push([assassin, `
      You are the Assassin.
      At the very beginning of any one night you choose, you may choose a player.
      That player dies tonight, even if they normally wouldn't.
      You can only use this ability once.
    `, undefined]);
  }

  const madMagician = chs.find(c => c.role === 'Mad Magician' && c.player);
  if (madMagician) {
    if (!minion && !props.sharedRoom) {
      return <div className="panel empty-state"><StorytellerText text="Mad Magician requires a minion." /></div>
    }
    prompts.push([madMagician, `
      You are the Mad Magician.
      Each night, I'll ask you to choose a player.
      That player dies.
      ${minion ? `You may choose yourself; if you do, your Minion, ${minion.player}, will become the Mad Magician, replacing their current role.` : ''}
    `, undefined]);
  }

  const grimReaper = chs.find(c => c.role === 'Grim Reaper' && c.player);
  if (grimReaper) {
    if (!minion && !props.sharedRoom) {
      return <div className="panel empty-state"><StorytellerText text="Grim Reaper requires a minion." /></div>
    }
    prompts.push([grimReaper, `
      You are the Grim Reaper.
      Each night, if no one died that day, I'll ask you to choose a player.
      That player dies.
      You may choose yourself.
      The first time you die, you are secretly not dead, 
      meaning you still act like you're dead during the day, 
      but you can keep killing players at night.
    `, undefined]);
  }

  const cleric = chs.find(c => c.role === 'Cleric' && c.player);
  if (cleric) {
    prompts.push([cleric, `
      You are the Cleric.
      Each night, I will ask you to choose a player other than yourself.
      They cannot be killed by the Villain that night.
    `, undefined]);
  }

  const bard = chs.find(c => c.role === 'Bard' && c.player);
  if (bard) {
    prompts.push([bard, `
      You are the Bard.
      Each night, I will ask you to choose 2 players other than yourself.
      They cannot die that night if they are both good, but I will secretly select one of the two
      to be Drunk until dawn if they are a Townsfolk.
    `, undefined]);
  }

  const slayer = chs.find(c => c.role === 'Slayer' && c.player);
  if (slayer) {
    prompts.push([slayer, `
      You are the Slayer.
      Once per game, during the day, publicly choose a player.
      If they are the Villain, they die.
      If they are not the Villain, I won't say anything.
    `, undefined]);
  }

  const mastermind = chs.find(c => c.role === 'Mastermind' && c.player);
  if (mastermind) {
    prompts.push([mastermind, `
      You are the Mastermind, and you are on the evil team.
      If the Villain if executed (aka, voted by the group for death), 
      I will continue the game as if nothing happened.
      The Villain will not be able to use their powers the next night though.
      If a player is choose to execute someone the next day, the evil team wins.
    `, undefined]);
  }

  const evilTwin = chs.find(c => c.role === 'Evil Twin' && c.player);
  if (evilTwin) {
    prompts.push([evilTwin, `
      You are the Evil Twin, and you are on the evil team.
      When the first Minion is killed, the next night, you become that Minion
      with the same role.
    `, undefined]);
  }

  const villainIntro = prompts.findIndex(([recipient]) => recipient === villain);
  const villainRole = prompts.findIndex(([recipient], index) => recipient === villain && index > villainIntro);
  if (villainIntro !== -1 && villainRole !== -1) {
    const [recipient, introduction] = prompts[villainIntro];
    const [, role, controls] = prompts[villainRole];
    if (typeof introduction === 'string' && typeof role === 'string') {
      prompts[villainIntro] = [recipient, `${introduction.trim()}\n\n${role.trim()}`, controls];
      prompts.splice(villainRole, 1);
    }
  }

  // Team introductions come first, so the last prompt is the player's role-specific introduction.
  const rolePromptByPlayer = new Map(prompts.map(([character], index) => [character.player, index]));
  traitPrompts.forEach(([trait, text]) => {
    if (!rolePromptByPlayer.has(trait.player)) prompts.push([trait, text, undefined]);
  });

  const cards = prompts.map(([recipient, message, controls], index) => {
    const picksBluffs = index === villainIntro;
    const messages = typeof message === 'string' ? [message] : [];
    if (rolePromptByPlayer.get(recipient.player) === index) {
      messages.push(...traitPrompts.filter(([trait]) => trait.player === recipient.player).map(([, text]) => text));
    }
    const text = messages.map(part => part.trim()).join('\n\n');
    const impaired = recipient.isDrunk(trs);
    const clue = ['Investigator', 'Medicine Doctor', 'Grandparent'].includes(recipient.role);
    const renderBluffs = picksBluffs && villain?.player
      ? (onChange: Props['updateBluff']) => <BluffRoles choices={props.bluffChoices} selectedCount={bluffRoles.length}
        villain={villain.player!} onChange={onChange} send={props.resendBluffs} />
      : undefined;
    const bluffs = renderBluffs && {
      render: renderBluffs, selected: bluffRoles, onChange: props.updateBluff,
      restore: (roles: string[]) => {
        props.bluffChoices.filter(({ character }) => character.sharedWithVillainIfUnused && !roles.includes(character.role))
          .forEach(({ index }) => props.updateBluff(index, false));
        props.bluffChoices.filter(({ character }) => !character.sharedWithVillainIfUnused && roles.includes(character.role))
          .forEach(({ index }) => props.updateBluff(index, true));
      },
    };
    const setupMessage = recipient === vampire ? vampireSetup : undefined;
    const body = <>
      {!props.delivery && renderBluffs?.(props.updateBluff)}
      {setupMessage && !props.delivery && <StorytellerText text={setupMessage} />}
      {typeof message !== 'string' && <div>{message}</div>}
      {text && (!picksBluffs || bluffsReady || props.delivery) && <PromptMessage text={text} deliver={clue ? 'result' : 'prompt'} />}
    </>;
    const preparation = typeof message !== 'string' && message.type === StorytellerText ? message.props.text : undefined;
    const beforeSend = setupMessage || (picksBluffs && !bluffsReady
      ? props.bluffChoices.length < MAX_BLUFF_ROLES
        ? 'Fewer than three unused good roles are available. Free up more roles or mark this action done.'
        : 'Choose three bluff roles before sending.'
      : preparation && controls ? preparation : undefined);
    return { recipient, impaired, impairment: impaired ? 'Drunk' : undefined, body, controls, preparation, beforeSend, bluffs,
      bluffRoles: picksBluffs ? bluffRoles : undefined };
  });

  if (props.delivery) {
    const actions = buildPhaseActions(cards.map(card => ({ ...card, contents: [card.body, card.controls] })));
    return <>
      <PhaseDelivery {...props.delivery} steps={actions.steps} />
      {props.delivery.renderActions(actions.steps, actions.details)}
    </>;
  }
  return (
    <section className="panel phase-panel" aria-labelledby="opening-title">
      <div className="panel-heading">
        <div><h2 id="opening-title">Opening actions</h2><p>Review role introductions and prepare opening clues.</p></div>
      </div>
      <div className="prompt-list">
        {cards.map(({ recipient, impairment, body, controls }, index) =>
          <PromptCard key={index} recipient={recipient} impairment={impairment} controls={controls}>{body}</PromptCard>)}
        {!cards.length && <p className="empty-state">Assign roles in Players to generate opening messages.</p>}
      </div>
    </section>
  );
}
