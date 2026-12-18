type PlayerChoice = string | undefined;

export function hasDistinctPlayers(choices: [PlayerChoice, PlayerChoice]): choices is [string, string] {
  const [first, second] = choices;
  return !!first && !!second && first !== second;
}
