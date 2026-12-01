import { describe, expect, it } from 'vitest';
import { borderSides, codeAt, fieldAt, heightAt, MARGIN, WATER_Y } from '../src/game/map3d/terrain';
import { placeCard } from '../src/game/sheetPlace';
import type { MapView } from '../src/types';

const map: MapView = {
  width: 6,
  height: 4,
  rows: ['AMMRMM', 'MFFRMH', 'MMLLMM', 'MMMRMM'],
  improvements: [],
  ruins: [],
};

describe('the land of the 3D map', () => {
  it('is under water in the middle of a river or lake and above it on land', () => {
    expect(heightAt(map, 3.5, 0.5)).toBeLessThan(WATER_Y);
    expect(heightAt(map, 2.5, 2.5)).toBeLessThan(WATER_Y);
    expect(heightAt(map, 1.5, 3.5)).toBeGreaterThan(WATER_Y);
    expect(heightAt(map, 4.5, 3.5)).toBeGreaterThan(WATER_Y);
  });

  it('rises highest on a mountain and higher on hills than on a meadow', () => {
    expect(heightAt(map, 0.5, 0.5)).toBeGreaterThan(1);
    expect(heightAt(map, 5.5, 1.5)).toBeGreaterThan(heightAt(map, 4.5, 3.5));
  });

  it('is the same every time (no random bumps between redraws)', () => {
    expect(heightAt(map, 2.3, 1.7)).toBe(heightAt(map, 2.3, 1.7));
  });

  it('lets rivers flow on past the edge of the map and never makes water elsewhere outside', () => {
    expect(codeAt(map, 3, -1)).toBe('R');
    expect(codeAt(map, 3, 4 + MARGIN - 1)).toBe('R');
    for (let x = -MARGIN; x < 0; x++) expect(['M', 'F', 'H', 'A']).toContain(codeAt(map, x, 3));
  });

  it('turns a point on the ground into a field, and nothing outside the map', () => {
    expect(fieldAt(map, 2.9, 1.1)).toEqual({ x: 2, y: 1 });
    expect(fieldAt(map, -0.2, 1)).toBeUndefined();
    expect(fieldAt(map, 6.01, 1)).toBeUndefined();
  });

  it('draws a border only where the land changes owner', () => {
    const owner = [['a', 'a', null], ['a', 'b', 'b']];
    expect(borderSides(owner, 0, 0)).toEqual({ n: true, s: false, w: true, e: false });
    expect(borderSides(owner, 1, 1)).toEqual({ n: true, s: true, w: true, e: false });
  });
});

describe('the card beside a field on the 3D map', () => {
  it('stands right of the fields as they are on screen, not as a flat grid', () => {
    // fields lie on a slant: each step right moves 50 px right and 25 px down
    const box = (p: { x: number; y: number }) => ({ left: p.x * 50, top: p.y * 25 + p.x * 25, right: p.x * 50 + 60, bottom: p.y * 25 + p.x * 25 + 40 });
    const pos = placeCard({
      at: { x: 4, y: 2 }, keepClear: [{ x: 4, y: 2 }, { x: 6, y: 2 }], field: 999, scrollLeft: 0, scrollTop: 0, border: 0,
      width: 300, height: 200, roomWidth: 1200, roomHeight: 700, box,
    });
    expect(pos.left).toBeGreaterThanOrEqual(6 * 50 + 60);
    expect(pos.top).toBe(4 * 25 + 2 * 25 - 24);
  });
});
