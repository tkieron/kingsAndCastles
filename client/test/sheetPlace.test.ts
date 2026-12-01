import { describe, expect, it } from 'vitest';
import { keepInside, placeCard, type PlaceInput } from '../src/game/sheetPlace';
import type { Pos } from '../src/types';

const F = 40;
/** A knight at (5,5) that can walk 3 fields every way. */
function around(at: Pos, r: number): Pos[] {
  const out: Pos[] = [];
  for (let x = at.x - r; x <= at.x + r; x++) for (let y = at.y - r; y <= at.y + r; y++) out.push({ x, y });
  return out;
}
const base = (over: Partial<PlaceInput>): PlaceInput => ({
  at: { x: 5, y: 5 }, keepClear: around({ x: 5, y: 5 }, 3), field: F, scrollLeft: 0, scrollTop: 0, border: 4,
  width: 360, height: 300, roomWidth: 1200, roomHeight: 700, ...over,
});
/** Does the card cover any of the fields? */
function covers(p: PlaceInput, pos: { left: number; top: number }): boolean {
  return p.keepClear.some((f) => {
    const x = f.x * F + p.border - p.scrollLeft;
    const y = f.y * F + p.border - p.scrollTop;
    return x < pos.left + p.width && x + F > pos.left && y < pos.top + p.height && y + F > pos.top;
  });
}

describe('the card beside an army', () => {
  it('stands to the right of the furthest field the army can reach', () => {
    const p = base({});
    const pos = placeCard(p);
    expect(pos.left).toBeGreaterThanOrEqual(9 * F + 4);
    expect(covers(p, pos)).toBe(false);
  });

  it('goes to the left when the army stands near the right edge', () => {
    const p = base({ at: { x: 25, y: 5 }, keepClear: around({ x: 25, y: 5 }, 3) });
    const pos = placeCard(p);
    expect(pos.left + p.width).toBeLessThanOrEqual(22 * F + 4);
    expect(covers(p, pos)).toBe(false);
  });

  it('goes below or above when neither side has room', () => {
    const p = base({ roomWidth: 700, at: { x: 8, y: 2 }, keepClear: around({ x: 8, y: 2 }, 2) });
    const pos = placeCard(p);
    expect(covers(p, pos)).toBe(false);
    expect(pos.top).toBeGreaterThanOrEqual(5 * F + 4);
  });

  it('follows the scrolled map', () => {
    const p = base({ scrollLeft: 120, scrollTop: 80 });
    const pos = placeCard(p);
    expect(covers(p, pos)).toBe(false);
  });

  it('stays inside the map when no place is free', () => {
    const p = base({ roomWidth: 500, roomHeight: 400, keepClear: around({ x: 5, y: 5 }, 4) });
    const pos = placeCard(p);
    expect(pos.left).toBeGreaterThanOrEqual(8);
    expect(pos.left + p.width).toBeLessThanOrEqual(500 - 8);
    expect(pos.top).toBeGreaterThanOrEqual(8);
  });

  it('beside a castle or a field keeps right next to it', () => {
    const p = base({ keepClear: [] });
    expect(placeCard(p).left).toBe(6 * F + 4 + 14);
  });

  it('keeps a dragged card inside the map', () => {
    expect(keepInside({ left: 2000, top: -50 }, 360, 300, 1200, 700)).toEqual({ left: 1200 - 360 - 8, top: 8 });
    expect(keepInside({ left: 300, top: 200 }, 360, 300, 1200, 700)).toEqual({ left: 300, top: 200 });
  });
});
