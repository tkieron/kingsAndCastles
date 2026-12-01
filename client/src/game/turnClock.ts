/** Turn lengths the host can pick, in seconds; 0 is "no limit". The server takes the same list. */
export const TURN_LENGTHS = [0, 30, 45, 60, 90, 120, 180];
/** A new game's turn length: 60 turns of 30 s (45 s in the first ten) fit well under an hour. */
export const DEFAULT_TURN_SECONDS = 30;
/** The first turns of a game get more time: the children are still learning what to do. */
export const WARMUP_TURNS = 10;

/** How long the given turn may last, in seconds: 50% more in the first ten turns, 0 without a turn clock. */
export function secondsForTurn(turnSeconds: number, turn: number): number {
  if (turnSeconds <= 0) return 0;
  return turn <= WARMUP_TURNS ? turnSeconds + Math.floor(turnSeconds / 2) : turnSeconds;
}

/** The longest the whole game can last on the turn clock, in whole minutes rounded up; 0 without a turn clock. */
export function longestGameMinutes(turnSeconds: number, maxTurns: number): number {
  let sum = 0;
  for (let turn = 1; turn <= maxTurns; turn++) sum += secondsForTurn(turnSeconds, turn);
  return Math.ceil(sum / 60);
}
