// The shape of the land for the 3D map: heights, colours and the made-up land around the edge.
// Pure functions with no WebGL, so they can be tested and shared by the scene and the click code.
import type { MapView } from '../../types';

/** Fields of made-up land drawn around the real map, so the world does not end at a cliff. */
export const MARGIN = 6;
/** The water's surface; land below it is under water. */
export const WATER_Y = -0.13;

export type Code = 'M' | 'F' | 'H' | 'A' | 'R' | 'L';

const BASE: Record<Code, number> = { M: 0.04, F: 0.06, H: 0.16, A: 0.35, R: -0.42, L: -0.42 };

export function isWater(c: Code): boolean {
  return c === 'R' || c === 'L';
}

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

/** Smooth noise in 0..1. */
export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = s(xf), v = s(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number): number {
  return vnoise(x, y) * 0.5 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.2;
}

/** A small seeded random generator, so trees and rocks stand in the same places every time. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function inMap(map: MapView, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

/**
 * The land at a field, also outside the map: there it copies the nearest edge field's water (so rivers flow on
 * past the edge) and is otherwise meadow, forest or hills from noise.
 */
export function codeAt(map: MapView, x: number, y: number): Code {
  if (inMap(map, x, y)) return (map.rows[y].charAt(x) || 'M') as Code;
  const ex = Math.max(0, Math.min(map.width - 1, x));
  const ey = Math.max(0, Math.min(map.height - 1, y));
  const edge = (map.rows[ey].charAt(ex) || 'M') as Code;
  if (isWater(edge) && (ex === x || ey === y)) return 'R';
  if (edge === 'A' && Math.abs(x - ex) + Math.abs(y - ey) <= 2) return 'A';
  const n = fbm(x * 0.35 + 10, y * 0.35 + 3);
  return n > 0.58 ? 'F' : n < 0.24 ? 'H' : 'M';
}

function g2(dx: number, dy: number, s: number): number {
  return Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
}

/** Height of the ground at a point (x east, z south; one field is 1 × 1). */
export function heightAt(map: MapView, px: number, pz: number): number {
  let sw = 0, sh = 0;
  const tx = Math.floor(px), tz = Math.floor(pz);
  for (let j = tz - 2; j <= tz + 2; j++) {
    for (let i = tx - 2; i <= tx + 2; i++) {
      const w = g2(px - i - 0.5, pz - j - 0.5, 0.36);
      sw += w;
      sh += w * BASE[codeAt(map, i, j)];
    }
  }
  let h = sh / sw;
  const c = codeAt(map, tx, tz), cx = tx + 0.5, cz = tz + 0.5;
  if (c === 'H') h += 0.2 * g2(px - cx + 0.18, pz - cz - 0.08, 0.2) + 0.16 * g2(px - cx - 0.2, pz - cz + 0.16, 0.17);
  if (c === 'A') {
    const d = Math.hypot(px - cx, pz - cz);
    h += 1.25 * Math.pow(Math.max(0, 1 - d / 0.5), 1.25) * (0.85 + 0.3 * vnoise(px * 5, pz * 5));
  }
  if (!isWater(c)) h += (fbm(px * 2.2, pz * 2.2) - 0.5) * 0.05;
  return h;
}

/**
 * Which kingdom's border runs along each side of a field: true where the neighbour belongs to someone else
 * (or nobody). Used to draw the coloured border lines on the ground.
 */
export function borderSides(owner: (string | null)[][], x: number, y: number): { n: boolean; s: boolean; w: boolean; e: boolean } {
  const o = owner[y]?.[x];
  const at = (xx: number, yy: number) => owner[yy]?.[xx] ?? null;
  return { n: at(x, y - 1) !== o, s: at(x, y + 1) !== o, w: at(x - 1, y) !== o, e: at(x + 1, y) !== o };
}

/** The field under a point on the ground, or undefined outside the real map. */
export function fieldAt(map: MapView, wx: number, wz: number): { x: number; y: number } | undefined {
  const x = Math.floor(wx), y = Math.floor(wz);
  return inMap(map, x, y) ? { x, y } : undefined;
}
