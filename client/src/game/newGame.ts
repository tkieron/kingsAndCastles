import type { Controller } from '../types';

/** A game always has seven kingdoms (the server's RoomSettings wants seven seats). */
export const KINGDOMS = 7;
/** The host picks how many children play: one to seven; the computer plays the other kingdoms. */
export const MAX_PLAYERS = KINGDOMS;
export const DEFAULT_PLAYERS = 3;
/** The computer levels a host can pick for a computer kingdom, easiest first. */
export const COMPUTER_LEVELS: Controller[] = ['AI_BEGINNER', 'AI_ADVANCED', 'AI_PRO'];
/** The computers' levels by default, in order: one advanced, one pro, the others beginners. */
export const DEFAULT_COMPUTERS: Controller[] = ['AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER'];

/**
 * The seven seats of a new game: the first `players` are for children, the others go to the computer.
 * `computers` holds a level for the 1st, 2nd, … computer, so a level the host picked for a computer stays
 * when the number of children changes. Anything odd (a wrong number, a wrong level) falls back to the defaults.
 */
export function seatPlan(players: number, computers: Controller[]): Controller[] {
  const n = Number.isFinite(players) ? Math.min(MAX_PLAYERS, Math.max(1, Math.round(players))) : DEFAULT_PLAYERS;
  return Array.from({ length: KINGDOMS }, (_, i) => {
    if (i < n) return 'HUMAN';
    const c = i - n;
    const level = computers[c];
    return level && COMPUTER_LEVELS.includes(level) ? level : DEFAULT_COMPUTERS[c];
  });
}
