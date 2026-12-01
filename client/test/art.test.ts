import { describe, expect, it } from 'vitest';
import { AVATAR_COUNT, avatarSvg } from '../src/game/avatars';
import { castleIcon, icon, moodFace, type IconName } from '../src/ui/art';
import { grosikSvg, type GrosikMood } from '../src/ui/grosik';

describe('the game\'s own pictures', () => {
  it('draws twenty different portraits, and the first one for a number it does not know', () => {
    const all = Array.from({ length: AVATAR_COUNT }, (_, i) => avatarSvg(i).innerHTML);
    expect(new Set(all).size).toBe(AVATAR_COUNT);
    expect(avatarSvg(99).innerHTML).toBe(all[0]);
    expect(avatarSvg(undefined, 30).getAttribute('width')).toBe('30');
  });

  it('draws Grosik in every mood, with the parts the animations move', () => {
    const moods: GrosikMood[] = ['happy', 'talk', 'wink', 'think', 'wow'];
    for (const m of moods) {
      const svg = grosikSvg(m, 64);
      expect(svg.classList.contains(`grosik-${m}`)).toBe(true);
      expect(svg.querySelector('.grosik-lid')).not.toBeNull();
      expect(svg.getAttribute('height')).toBe('72');
    }
    expect(grosikSvg('talk').querySelector('.grosik-jaw')).not.toBeNull();
    expect(grosikSvg('wink').querySelector('.grosik-wave')).not.toBeNull();
  });

  it('gives every Grosik its own gradient, so a hidden copy cannot blank the others', () => {
    const id = (svg: SVGSVGElement) => svg.querySelector('radialGradient')!.id;
    const a = grosikSvg();
    const b = grosikSvg();
    expect(id(a)).not.toBe(id(b));
    expect(a.innerHTML).toContain(`url(#${id(a)})`);
  });

  it('has a picture for every icon, the logo and the three moods', () => {
    const names: IconName[] = ['gold', 'food', 'calendar', 'trophy', 'ledger', 'chronicle', 'army', 'build', 'economy', 'diplomacy', 'house', 'hammer', 'flag'];
    for (const n of names) expect(icon(n).childElementCount).toBeGreaterThan(0);
    expect(castleIcon(40).getAttribute('width')).toBe('40');
    expect(new Set(['HAPPY', 'OK', 'SAD'].map((m) => moodFace(m).innerHTML)).size).toBe(3);
  });
});
