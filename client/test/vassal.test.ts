import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setLang } from '../src/i18n';
import { eventText, vassalNews } from '../src/game/text';
import type { ChronicleEvent } from '../src/types';

const taken = (loot: number): ChronicleEvent => ({
  phase: 6, key: 'chronicle.castleCaptured', visibleTo: [],
  params: { castle: 'Owlcastle', by: 'fox', vassal: 'owl', tribute: 10, loot },
});
const balance = { vassalPeace: true, prestigePerVassal: 30, freedomPrice: 150 };

describe('a taken castle', () => {
  it('tells the winner they have a vassal, what it gives and that the castle stays', () => {
    setLang('pl');
    const [news] = vassalNews([taken(75)], 'fox', balance);
    expect(news.won).toBe(true);
    const all = news.lines.join('\n');
    expect(news.lines[0]).toContain('jest teraz Twoim wasalem');
    expect(all).toContain('zostaje u niego');
    expect(all).toContain('+75 złota');
    expect(all).toContain('10 złota');
    expect(all).toContain('+30 prestiżu');
    expect(all).toContain('pokoju');
    expect(all).toContain('150 złota');
  });

  it('tells the vassal they play on, what they pay and how to get free', () => {
    setLang('pl');
    const [news] = vassalNews([taken(75)], 'owl', balance);
    expect(news.won).toBe(false);
    const all = news.lines.join('\n');
    expect(all).toContain('dalej jest Twój');
    expect(all).toContain('−75 złota');
    expect(all).toContain('Wykup wolność');
  });

  it('says nothing to others, and no loot or peace in older games', () => {
    setLang('pl');
    expect(vassalNews([taken(75)], 'bear', balance)).toEqual([]);
    const [old] = vassalNews([taken(0)], 'fox', { prestigePerVassal: 0, freedomPrice: 150 });
    const all = old.lines.join('\n');
    expect(all).not.toContain('skarbca');
    expect(all).not.toContain('pokoju');
    expect(all).not.toContain('prestiżu');
    expect(eventText(taken(0))).not.toContain('{loot}');
    expect(eventText(taken(40))).toContain('40 złota');
  });
});

describe('rules version', () => {
  it('the offline game starts new games with the engine\'s rules version', () => {
    const java = readFileSync(join(__dirname, '../../engine/src/main/java/pl/kingscastles/engine/Balance.java'), 'utf8');
    const local = readFileSync(join(__dirname, '../src/local/LocalServer.ts'), 'utf8');
    const engine = java.match(/int VERSION = (\d+);/)?.[1];
    expect(engine).toBeDefined();
    expect(local.match(/const RULES_VERSION = (\d+);/)?.[1]).toBe(engine);
  });
});
