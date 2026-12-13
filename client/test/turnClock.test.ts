import { describe, expect, it } from 'vitest';
import { DEFAULT_TURN_SECONDS, early, longestGameMinutes, secondsForTurn, shortenedEnd, SUMMARY_WAIT_SECONDS, summaryRead, TURN_LENGTHS, WARMUP_TURNS } from '../src/game/turnClock';

describe('turn clock', () => {
  it('gives the first ten turns half as much time again', () => {
    expect(WARMUP_TURNS).toBe(10);
    expect(secondsForTurn(30, 1)).toBe(45);
    expect(secondsForTurn(30, 10)).toBe(45);
    expect(secondsForTurn(30, 11)).toBe(30);
    expect(secondsForTurn(45, 1)).toBe(67);
    expect(secondsForTurn(0, 1)).toBe(0);
  });

  it('fits the default 60-turn game in an hour', () => {
    expect(DEFAULT_TURN_SECONDS).toBe(30);
    expect(TURN_LENGTHS).toContain(DEFAULT_TURN_SECONDS);
    expect(longestGameMinutes(30, 60)).toBe(33); // 10 × 45 s + 50 × 30 s = 32.5 min
    expect(longestGameMinutes(45, 60)).toBe(49);
    expect(longestGameMinutes(60, 60)).toBe(65); // over an hour: the lobby says so
    expect(longestGameMinutes(0, 60)).toBe(0);
  });

  it('offers the same turn lengths as the server', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const java = readFileSync(join(__dirname, '../../server/src/main/java/pl/kingscastles/server/room/RoomSettings.java'), 'utf8');
    const m = java.match(/TURN_LENGTHS = List\.of\(([^)]*)\)/);
    expect(m).not.toBeNull();
    expect(m![1].split(',').map((x) => Number(x.trim()))).toEqual(TURN_LENGTHS);
  });
});

describe('end the turn when most are done', () => {
  it('does nothing when the option is off', () => {
    expect(early(false, 30, 2, 3)).toBe('none');
    expect(early(false, 30, 2, 4)).toBe('none');
  });

  it('ends the turn when most of an odd number are done', () => {
    expect(early(true, 30, 1, 3)).toBe('none');
    expect(early(true, 30, 2, 3)).toBe('end');
    expect(early(true, 30, 2, 5)).toBe('none');
    expect(early(true, 30, 3, 5)).toBe('end');
    expect(early(true, 0, 2, 3)).toBe('end');
  });

  it('cuts the turn short when half of an even number are done', () => {
    expect(early(true, 30, 1, 4)).toBe('none');
    expect(early(true, 30, 2, 4)).toBe('shorten');
    expect(early(true, 30, 1, 2)).toBe('shorten');
    expect(early(true, 0, 2, 4)).toBe('none');
    expect(early(true, 30, 0, 0)).toBe('none');
  });

  it('cuts a quarter of the full turn, leaving at least 5 s', () => {
    expect(shortenedEnd(0, 90, 10_000)).toBe(67_500);
    expect(shortenedEnd(0, 45, 40_000)).toBe(45_000);
  });

  it('starts the next turn when more than half of the children have closed the summary', () => {
    expect(summaryRead(0, 0)).toBe(true);
    expect(summaryRead(1, 1)).toBe(true);
    expect(summaryRead(1, 2)).toBe(false);
    expect(summaryRead(2, 2)).toBe(true);
    expect(summaryRead(1, 3)).toBe(false);
    expect(summaryRead(2, 3)).toBe(true);
    expect(summaryRead(2, 4)).toBe(false);
    expect(summaryRead(3, 4)).toBe(true);
  });

  it('waits for the summary as long as the server does', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const java = readFileSync(join(__dirname, '../../server/src/main/java/pl/kingscastles/server/room/RoomSettings.java'), 'utf8');
    expect(java).toContain(`SUMMARY_WAIT_SECONDS = ${SUMMARY_WAIT_SECONDS};`);
    expect(java).toContain('read * 2 > players');
  });
});
