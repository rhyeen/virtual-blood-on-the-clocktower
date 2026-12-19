export const roleReference = [
  { title: 'Traits', summary: 'At the beginning of the game, up to two Townsfolk receive one or more traits.', roles: {
    Saint: 'If you are executed, the good team loses.',
    Recluse: 'You may register as evil, and you never register as the Villain.',
    Drunk: 'Your ability malfunctions and you do not know you are Drunk. The group can nominate someone as Drunk. On a majority vote the group learns whether they are Drunk, and the group cannot make another such nomination.',
    Lucky: 'You survive the first time you would die at night.',
  } },
  { title: 'Townsfolk', summary: 'Townsfolk are on the good team. Their abilities help the town gather information, protect players, and find the Villain.', roles: {
    Investigator: 'You start knowing that one of two players is a particular Minion.',
    'Medicine Doctor': 'You start knowing that one of two players is a particular Townsfolk.',
    Grandparent: 'You start knowing a good player’s role. If the Villain kills them, you die too.',
    Gossipmonger: 'At the start, choose two players. You learn how many are evil.',
    Townguard: 'At the start, choose two players. If both are good, they cannot be killed at night while you are alive.',
    'Fortune Teller': 'Each night, choose two players. You learn whether either registers as the Villain. One other player also registers as the Villain.',
    Bedmaker: 'Each night, choose two players. You learn how many used their abilities tonight.',
    Hero: 'Each night, choose a player. If they are the Villain, they learn you are the Hero and cannot kill anyone that night.',
    Gravekeeper: 'Each night, you learn the role of the player executed that day.',
    Dreamer: 'Each night, you learn how many dead players are evil.',
    Ravenkeeper: 'If you die at night, choose a player to learn their role.',
    Oracle: 'Once per game, during the day, privately ask the Storyteller a yes/no question. They answer truthfully.',
  } },
  { title: 'Villains', summary: 'The Villain leads the evil team and can usually kill at night. They know who their Minion is, if they have one.', roles: {
    'Mad Magician': 'Each night, choose a player to kill. If you choose yourself, the Minion becomes the Mad Magician.',
    'Grim Reaper': 'Each night, if nobody died that day, choose a player to kill. The first time you die, you are secretly still alive.',
    Vampire: 'You start without a Minion. At the opening and each night, mark a player. If they are executed the following day, they join your team as a Vampire Spawn when the next night begins. Each night, you can also kill a different player.',
  } },
  { title: 'Minions', summary: 'Minions are on the evil team. They know who the Villain is and use their abilities to help the Villain and mislead the town.', roles: {
    Poisoner: 'Each night, choose a player. Their ability malfunctions until the start of the next night.',
    Spy: 'Each night, choose a player. You learn their role and traits.',
    Assassin: 'Once per game at night, choose a player. They die at the end of the night, even if they would normally survive.',
    'Vampire Spawn': 'If the town executes you on the day the Vampire marked you, you become a Vampire Spawn at the start of the next night. You learn who the Vampire is and join the evil team. You stay dead, keep your final vote status, and have no night action.',
  } },
  { title: 'Outsiders', summary: 'Players joining late or after the regular seats fill can join as Outsiders. An Outsider can be good or evil, depending on their role.', roles: {
    Cleric: 'Each night, choose another player. The Villain cannot kill them that night.',
    Bard: 'Each night, choose two players. If both are good, they cannot die that night. One is Drunk until dawn if they are a Townsfolk.',
    Slayer: 'Once per game during the day, publicly choose a player. If they are the Villain, they die.',
    Mastermind: 'If the Villain is executed, play for one more day. If a player is executed that day, the evil team wins.',
    'Evil Twin': 'If the Minion is killed, you take on their role the following night.',
  } },
];

const descriptions = new Map(roleReference.flatMap(group => Object.entries(group.roles)).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
export const roleDescription = (role: string) => descriptions.get(role);
export const roleGroup = (role?: string | null) => role ? roleReference.find(group =>
  Object.prototype.hasOwnProperty.call(group.roles, role)) : undefined;
export const isVillainRole = (role?: string | null) => roleGroup(role)?.title === 'Villains';
