import { describe, expect, it } from 'vitest';
import { DEFAULT_TURN_SECONDS, longestGameMinutes, secondsForTurn, TURN_LENGTHS, WARMUP_TURNS } from '../src/game/turnClock';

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
