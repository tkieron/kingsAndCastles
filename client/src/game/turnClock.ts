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

/** What "end the turn when most children are done" does with the turn right now. */
export type Early = 'none' | 'shorten' | 'end';

/**
 * The same rule as RoomSettings.early on the server. Only children who play count (not computer kings, not children
 * the computer took over). An odd number of them: more than half done ends the turn. An even number: half of them
 * done cuts a quarter off the turn's full length (nothing to cut without a turn clock).
 */
export function early(on: boolean, turnSeconds: number, done: number, players: number): Early {
  if (!on || players <= 0 || done <= 0) return 'none';
  if (players % 2 === 1) return done * 2 > players ? 'end' : 'none';
  return done * 2 >= players && turnSeconds > 0 ? 'shorten' : 'none';
}

/** A shortened turn ends a quarter of its full length early, but never sooner than 5 s from now. */
export function shortenedEnd(startedAt: number, fullSeconds: number, now: number): number {
  return Math.max(startedAt + Math.round(fullSeconds * 1000 * 0.75), now + 5000);
}

/** The longest the whole game can last on the turn clock, in whole minutes rounded up; 0 without a turn clock. */
export function longestGameMinutes(turnSeconds: number, maxTurns: number): number {
  let sum = 0;
  for (let turn = 1; turn <= maxTurns; turn++) sum += secondsForTurn(turnSeconds, turn);
  return Math.ceil(sum / 60);
}

/**
 * The same rule as RoomSettings.summaryRead on the server: after a turn the next turn's clock waits until more than
 * half of the children who play have closed the turn summary (1 of 1, 2 of 2, 2 of 3, 3 of 4). Nobody counted: at once.
 */
export function summaryRead(read: number, players: number): boolean {
  return players <= 0 || read * 2 > players;
}

/** The clock starts anyway this long after a turn ended, so a child who walked away never holds up the game. */
export const SUMMARY_WAIT_SECONDS = 30;
