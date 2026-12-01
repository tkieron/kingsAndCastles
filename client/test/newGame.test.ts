import { describe, expect, it } from 'vitest';
import { COMPUTER_LEVELS, DEFAULT_COMPUTERS, DEFAULT_PLAYERS, KINGDOMS, MAX_PLAYERS, seatPlan } from '../src/game/newGame';

describe('new game seats', () => {
  it('has seven kingdoms and room for one to seven children', () => {
    expect(KINGDOMS).toBe(7);
    expect(MAX_PLAYERS).toBe(7);
    expect(DEFAULT_PLAYERS).toBeGreaterThanOrEqual(1);
    expect(COMPUTER_LEVELS).toEqual(['AI_BEGINNER', 'AI_ADVANCED', 'AI_PRO']);
  });

  it('fills the rest with computers: one advanced, one pro, the others beginners', () => {
    expect(seatPlan(3, DEFAULT_COMPUTERS)).toEqual([
      'HUMAN', 'HUMAN', 'HUMAN', 'AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER',
    ]);
    expect(seatPlan(1, DEFAULT_COMPUTERS)).toEqual([
      'HUMAN', 'AI_ADVANCED', 'AI_PRO', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER', 'AI_BEGINNER',
    ]);
    expect(seatPlan(5, DEFAULT_COMPUTERS)).toEqual(['HUMAN', 'HUMAN', 'HUMAN', 'HUMAN', 'HUMAN', 'AI_ADVANCED', 'AI_PRO']);
    expect(seatPlan(6, DEFAULT_COMPUTERS)).toEqual(['HUMAN', 'HUMAN', 'HUMAN', 'HUMAN', 'HUMAN', 'HUMAN', 'AI_ADVANCED']);
    expect(seatPlan(7, DEFAULT_COMPUTERS)).toEqual(Array(7).fill('HUMAN'));
  });

  it('keeps the levels the host picked for each computer when the number of children changes', () => {
    const levels = ['AI_PRO', 'AI_PRO', 'AI_BEGINNER', 'AI_ADVANCED', 'AI_BEGINNER', 'AI_BEGINNER'] as const;
    expect(seatPlan(2, [...levels]).slice(2)).toEqual(['AI_PRO', 'AI_PRO', 'AI_BEGINNER', 'AI_ADVANCED', 'AI_BEGINNER']);
    expect(seatPlan(4, [...levels]).slice(4)).toEqual(['AI_PRO', 'AI_PRO', 'AI_BEGINNER']);
  });

  it('always gives the server seven valid seats, whatever it is handed', () => {
    for (const n of [-3, 0, 1, 4.6, 7, 9, Number.NaN]) {
      const plan = seatPlan(n, ['HUMAN', 'nonsense' as never]);
      expect(plan).toHaveLength(7);
      expect(plan.filter((c) => c === 'HUMAN').length).toBeGreaterThanOrEqual(1);
      expect(plan.every((c) => c === 'HUMAN' || COMPUTER_LEVELS.includes(c))).toBe(true);
    }
    expect(seatPlan(0, DEFAULT_COMPUTERS)[0]).toBe('HUMAN');
    expect(seatPlan(9, DEFAULT_COMPUTERS)).toEqual(Array(7).fill('HUMAN'));
  });
});
