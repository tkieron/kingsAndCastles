import { describe, expect, it, vi } from 'vitest';

vi.mock('three', () => ({}));

describe('tooSlow', () => {
  it('flags fewer than about 15 frames a second', async () => {
    const { tooSlow } = await import('../src/game/map3d/Map3D');
    expect(tooSlow(8, 4000)).toBe(true);
    expect(tooSlow(56, 4000)).toBe(true);
    expect(tooSlow(64, 4000)).toBe(false);
    expect(tooSlow(240, 4000)).toBe(false);
    expect(tooSlow(0, 0)).toBe(false);
  });
});

describe('villageSize', () => {
  it('grows in three clear steps', async () => {
    const { villageSize } = await import('../src/game/map3d/models');
    expect([1, 3, 4, 6, 7, 10].map(villageSize)).toEqual([1, 1, 2, 2, 3, 3]);
  });
});
