import { describe, expect, it } from 'vitest';
import { attackBlock, castleStillProtected } from '../src/game/rules';
import type { GameState, KingdomView, Rules, SettlementView } from '../src/types';

const rules: Rules = {
  buildings: [], units: [], kingdoms: [],
  balance: { peaceTurns: 5, castleProtectedUntilTurn: 9, vassalPeace: 1 },
};

const town = (castle: boolean): SettlementView =>
  ({ id: 2, name: 'Sowia', pos: { x: 1, y: 0 }, castle, owner: 'owl', families: 3, capacity: 10, buildings: [] });

function world(turn: number, castle: boolean): GameState {
  return {
    code: '123456', status: 'PLAYING', turn, maxTurns: 60, turnSeconds: 30, foodPrice: 3, me: 'fox',
    map: { width: 3, height: 1, rows: ['MMM'], improvements: [], ruins: [] },
    kingdoms: [{ id: 'fox' } as KingdomView, { id: 'owl' } as KingdomView],
    settlements: [town(castle)],
    units: [{ id: 1, owner: 'fox', type: 'KNIGHT', pos: { x: 0, y: 0 } }],
    treaties: [], proposals: [], myOrders: [], ready: [], finished: false, winners: [],
  };
}
const target = { x: 1, y: 0 };

describe('attackBlock: why an army next to a town cannot attack it', () => {
  it('names the opening peace in the first turns', () => {
    expect(attackBlock(rules, world(5, false), target)).toEqual({ key: 'why.openingPeace', params: { lastTurn: 5 } });
    expect(attackBlock(rules, world(6, false), target)).toBeUndefined();
  });

  it('protects an empty castle until turn 9, but not a village', () => {
    expect(attackBlock(rules, world(9, true), target)).toEqual({ key: 'why.castleProtected', params: { lastTurn: 9 } });
    expect(attackBlock(rules, world(10, true), target)).toBeUndefined();
    expect(attackBlock(rules, world(7, false), target)).toBeUndefined();
  });

  it('lets the army beat a guard in a protected castle, and says it will not walk in', () => {
    const s = world(7, true);
    s.units.push({ id: 2, owner: 'owl', type: 'SPEARMAN', pos: target });
    expect(attackBlock(rules, s, target)).toBeUndefined();
    expect(castleStillProtected(rules, s, target)).toBe(true);
  });

  it('blocks a pact partner while the pact lasts, then lets the army attack', () => {
    const s = world(12, false);
    s.treaties = [{ type: 'PACT', a: 'owl', b: 'fox', signedTurn: 6, endsAfterTurn: 12 }];
    expect(attackBlock(rules, s, target)).toEqual({ key: 'why.pact', params: { kingdom: 'owl' } });
    s.turn = 13;
    expect(attackBlock(rules, s, target)).toBeUndefined();
  });

  it('blocks an ally and an overlord or vassal', () => {
    const s = world(20, false);
    s.treaties = [{ type: 'ALLIANCE', a: 'fox', b: 'owl', signedTurn: 6, endsAfterTurn: 2147483647 }];
    expect(attackBlock(rules, s, target)?.key).toBe('why.ally');
    s.treaties = [];
    (s.kingdoms[1] as { overlord?: string }).overlord = 'fox';
    expect(attackBlock(rules, s, target)?.key).toBe('why.vassal');
  });

  it('does not block my own town or an empty field', () => {
    const s = world(20, false);
    s.settlements[0].owner = 'fox';
    expect(attackBlock(rules, s, target)).toBeUndefined();
    expect(attackBlock(rules, s, { x: 2, y: 0 })).toBeUndefined();
  });
});
