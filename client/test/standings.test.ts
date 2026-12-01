import { describe, expect, it } from 'vitest';
import { placeOf, race, standings } from '../src/game/standings';

const k = (id: string, prestige: number) => ({ id, prestige });

describe('race for the crown on the new-turn card', () => {
  it('orders by prestige and shares a place on a tie', () => {
    const s = standings([k('A', 10), k('B', 30), k('C', 30), k('D', 5)]);
    expect(s.map((x) => [x.id, x.rank])).toEqual([['B', 1], ['C', 1], ['A', 3], ['D', 4]]);
    expect(placeOf(30, [10, 30, 30, 5])).toBe(1);
  });

  it('says how much prestige each kingdom won and how many places it moved', () => {
    const s = standings([k('A', 40), k('B', 30), k('C', 20)], { A: 10, B: 30, C: 25 });
    const a = s.find((x) => x.id === 'A')!;
    expect(a).toMatchObject({ rank: 1, gain: 30, moved: 2 });
    expect(s.find((x) => x.id === 'B')).toMatchObject({ rank: 2, gain: 0, moved: -1 });
    expect(s.find((x) => x.id === 'C')).toMatchObject({ rank: 3, gain: -5, moved: -1 });
  });

  it('has no change on the first turn or for a kingdom it did not know before', () => {
    expect(standings([k('A', 5)])[0].gain).toBeUndefined();
    expect(standings([k('A', 5), k('B', 9)], { A: 3 }).find((x) => x.id === 'B')!.moved).toBeUndefined();
  });

  it('shows the first three and the child further down, with how far the next place is', () => {
    const all = standings([k('A', 50), k('B', 40), k('C', 30), k('D', 20), k('E', 12)]);
    const r = race(all, 'E')!;
    expect(r.rows.map((x) => x.id)).toEqual(['A', 'B', 'C', 'E']);
    expect(r.gap).toBe(true);
    expect(r.toNext).toBe(8);
    expect(r.lead).toBe(0);
  });

  it('does not repeat the child in the first three, and counts the lead when first', () => {
    const r = race(standings([k('A', 50), k('B', 41), k('C', 30), k('D', 20)]), 'A')!;
    expect(r.rows.map((x) => x.id)).toEqual(['A', 'B', 'C']);
    expect(r.gap).toBe(false);
    expect(r.lead).toBe(9);
    expect(r.toNext).toBe(0);
  });

  it('knows a tie for the first place is not a lead', () => {
    const r = race(standings([k('A', 50), k('B', 50)]), 'A')!;
    expect(r.tie).toBe(true);
    expect(r.lead).toBe(0);
    expect(r.toNext).toBe(0);
  });

  it('has nothing for a watcher without a kingdom', () => {
    expect(race(standings([k('A', 1)]), 'Z')).toBeUndefined();
  });
});
