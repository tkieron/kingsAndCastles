import { describe, expect, it } from 'vitest';
import { attackBlock, castleStillProtected, castlesProtectedNow, castlesProtectedUntil, reachable, unitMove } from '../src/game/rules';
import type { GameState, KingdomView, Rules } from '../src/types';

// rules version 11: armies walk twice as far, castles are protected until turn 15, and each game says its own numbers
const rules: Rules = {
  buildings: [], kingdoms: [],
  units: [
    { type: 'SPEARMAN', cost: 20, upkeep: 2, attack: 2, defense: 3, move: 2, needsBarracks: false },
    { type: 'KNIGHT', cost: 50, upkeep: 5, attack: 5, defense: 3, move: 3, needsBarracks: true },
  ],
  balance: { peaceTurns: 5, castleProtectedUntilTurn: 15, movePercent: 200 },
};

function world(turn: number, extra: Partial<GameState> = {}): GameState {
  return {
    code: '123456', status: 'PLAYING', turn, maxTurns: 60, turnSeconds: 30, foodPrice: 3, me: 'fox',
    map: { width: 12, height: 1, rows: ['MMMMMMMMMMMM'], improvements: [], ruins: [] },
    kingdoms: [{ id: 'fox' } as KingdomView, { id: 'owl' } as KingdomView],
    settlements: [{ id: 2, name: 'Sowia', pos: { x: 1, y: 0 }, castle: true, owner: 'owl', families: 3, capacity: 10, buildings: [] }],
    units: [{ id: 1, owner: 'fox', type: 'SPEARMAN', pos: { x: 0, y: 0 } }],
    treaties: [], proposals: [], myOrders: [], ready: [], finished: false, winners: [],
    ...extra,
  };
}

describe('faster armies (rules version 11)', () => {
  it('a unit walks its own move times the game\'s movePercent', () => {
    expect(unitMove(rules, world(20, { movePercent: 200 }), 'SPEARMAN')).toBe(4);
    expect(unitMove(rules, world(20, { movePercent: 200 }), 'KNIGHT')).toBe(6);
    expect(unitMove(rules, world(20, { movePercent: 100 }), 'KNIGHT')).toBe(3);
    expect(unitMove(rules, world(20), 'SPEARMAN')).toBe(2);
  });

  it('a spearman reaches four meadows in a game with twice the movement, two in an older one', () => {
    const s = world(20, { movePercent: 200, settlements: [] });
    const far = (state: GameState) => Math.max(...[...reachable(state, state.units[0], unitMove(rules, state, 'SPEARMAN')).keys()]
      .map((k) => Number(k.split(',')[0])));
    expect(far(s)).toBe(4);
    expect(far({ ...s, movePercent: 100 })).toBe(2);
  });
});

describe('castle protection follows the game\'s own rules', () => {
  it('uses the number the game sends, before the current rules', () => {
    expect(castlesProtectedUntil(rules, world(1, { castleProtectedUntilTurn: 9 }))).toBe(9);
    expect(castlesProtectedUntil(rules, world(1))).toBe(15);
  });

  it('an older game (protected until 9) lets the army take an empty castle on turn 10', () => {
    const old = world(10, { castleProtectedUntilTurn: 9 });
    expect(castlesProtectedNow(rules, old)).toBe(false);
    expect(attackBlock(rules, old, { x: 1, y: 0 })).toBeUndefined();
  });

  it('a new game keeps castles safe until the end of turn 15 and says so', () => {
    const s = world(15, { castleProtectedUntilTurn: 15 });
    expect(castlesProtectedNow(rules, s)).toBe(true);
    expect(attackBlock(rules, s, { x: 1, y: 0 })).toEqual({ key: 'why.castleProtected', params: { lastTurn: 15 } });
    s.units.push({ id: 2, owner: 'owl', type: 'SPEARMAN', pos: { x: 1, y: 0 } });
    expect(castleStillProtected(rules, s, { x: 1, y: 0 })).toBe(true);
    s.turn = 16;
    expect(castleStillProtected(rules, s, { x: 1, y: 0 })).toBe(false);
  });
});
