import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { pl } from '../src/i18n/pl';
import { setLang, t } from '../src/i18n';
import { eventText, happinessText } from '../src/game/text';

function javaFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? javaFiles(p) : p.endsWith('.java') ? [p] : [];
  });
}

describe('texts', () => {
  it('has an English and a Polish text for every message the server can send', () => {
    const sources = [
      ...javaFiles(join(__dirname, '../../engine/src/main/java')),
      ...javaFiles(join(__dirname, '../../server/src/main/java')),
    ].map((f) => readFileSync(f, 'utf8')).join('\n');
    const keys = new Set([...sources.matchAll(/"((?:chronicle|ledger|error|event)\.[A-Za-z]+)"/g)].map((m) => m[1]));
    expect(keys.size).toBeGreaterThan(80);
    const missing = [...keys].filter((k) => k !== 'error.key' && (!(k in en) || !(k in pl)));
    expect(missing).toEqual([]);
  });

  it('explains every reason for happiness and every change of mood', () => {
    const happiness = readFileSync(join(__dirname, '../../engine/src/main/java/pl/kingscastles/engine/turn/Happiness.java'), 'utf8');
    const keys = [...happiness.matchAll(/"(happy\.[A-Za-z]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual(expect.arrayContaining(['happy.tax', 'happy.building', 'happy.army', 'happy.hunger']));
    for (const mood of ['HAPPY', 'NORMAL', 'SAD']) keys.push(`chronicle.mood.${mood}`);
    expect(keys.filter((k) => !(k in en) || !(k in pl))).toEqual([]);
  });

  it('tells how much gold every family pays at each tax', () => {
    setLang('pl');
    expect(t('market.taxHelp', { low: 1, medium: 2, high: 3 })).toContain('niski 1, średni 2, wysoki 3 złota');
    setLang('en');
    expect(t('market.taxHelp', { low: 1, medium: 2, high: 3 })).toContain('low 1, medium 2, high 3 gold');
  });

  it('writes happiness lines in words', () => {
    setLang('pl');
    expect(happinessText({ key: 'happy.tax', points: -2, params: { rate: 'HIGH' } })).toBe('Wysoki podatek');
    expect(happinessText({ key: 'happy.building', points: 2, params: { building: 'MARKET', n: 2 } })).toBe('Targ × 2');
    expect(happinessText({ key: 'happy.army', points: -1, params: { units: 4, calm: 3 } }))
      .toBe('Żołnierze: 4. Bez narzekania: 3');
    setLang('en');
    expect(happinessText({ key: 'happy.tax', points: 1, params: { rate: 'LOW' } })).toBe('Low tax');
  });

  it('keeps the same placeholders in both languages', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const differ = (Object.keys(en) as (keyof typeof en)[]).filter((k) => names(en[k]) !== names(pl[k]));
    expect(differ).toEqual([]);
  });

  it('writes a battle with kingdom and unit names in the chosen language', () => {
    const battle = {
      phase: 5, key: 'chronicle.battle', visibleTo: ['fox', 'owl'],
      params: {
        attacker: 'fox', attackerUnit: 'KNIGHT', attackerBase: 5, attackerBonus: 0, attackerDice: 3, attackerTotal: 8,
        defender: 'owl', defenderUnit: 'ARCHER', defenderBase: 2, defenderBonus: 1, defenderDice: 1, defenderTotal: 4,
        attackerWins: true,
      },
    };
    setLang('en');
    expect(eventText(battle)).toContain('Fox Knight');
    expect(eventText(battle)).toContain('The attacker won!');
    setLang('pl');
    expect(eventText(battle)).toContain('Lis Rycerz');
    expect(t('w.gold')).toBe('Złoto');
    setLang('en');
  });

  it('names the support in a battle only when there was some', () => {
    const params = {
      attacker: 'fox', attackerUnit: 'SPEARMAN', attackerBase: 2, attackerBonus: 2, attackerSupport: 2, attackerDice: 3, attackerTotal: 7,
      defender: 'owl', defenderUnit: 'SPEARMAN', defenderBase: 3, defenderBonus: 0, defenderDice: 1, defenderTotal: 4,
      attackerWins: true,
    };
    setLang('pl');
    expect(eventText({ phase: 5, key: 'chronicle.battle', visibleTo: [], params })).toContain('= 7, w tym wsparcie +2)');
    const alone = eventText({ phase: 5, key: 'chronicle.battle', visibleTo: [], params: { ...params, attackerSupport: 0 } });
    expect(alone).not.toContain('wsparcie');
    expect(alone).not.toContain('{support}');
    setLang('en');
  });

  it('in the turn summary says only who fought whom and who won', () => {
    const fight = (key: string, attackerWins: boolean) => ({
      phase: 5, key, visibleTo: ['fox', 'owl'],
      params: {
        attacker: 'fox', attackerUnit: 'KNIGHT', attackerBase: 5, attackerBonus: 0, attackerDice: 3, attackerTotal: 8,
        defender: 'owl', defenderUnit: 'ARCHER', defenderBase: 2, defenderBonus: 1, defenderDice: 1, defenderTotal: 4,
        attackerWins,
      },
    });
    setLang('pl');
    expect(eventText(fight('chronicle.battle', true), { short: true })).toBe('⚔ Lis (Rycerz) kontra Sowa (Łucznik): wygrywa Lis.');
    expect(eventText(fight('chronicle.meeting', false), { short: true })).toBe('⚔ Lis (Rycerz) kontra Sowa (Łucznik): wygrywa Sowa.');
    // no strength, bonus or dice in the short line
    expect(eventText(fight('chronicle.battle', true), { short: true })).not.toMatch(/kostka|\d/);
    // the chronicle tab keeps the full story
    expect(eventText(fight('chronicle.battle', true))).toContain('kostka 3');
    setLang('en');
    expect(eventText(fight('chronicle.battle', false), { short: true })).toBe('⚔ Fox (Knight) against Owl (Archer): Owl won.');
  });

  it('names the terrain of both sides in a battle', () => {
    const params = {
      attacker: 'fox', attackerUnit: 'KNIGHT', attackerBase: 5, attackerBonus: 0, attackerSupport: 1, attackerTerrain: -1, attackerDice: 3, attackerTotal: 8,
      defender: 'owl', defenderUnit: 'SPEARMAN', defenderBase: 3, defenderBonus: 2, defenderTerrain: 2, defenderDice: 1, defenderTotal: 6,
      attackerWins: true,
    };
    setLang('pl');
    const text = eventText({ phase: 5, key: 'chronicle.battle', visibleTo: [], params });
    expect(text).toContain('= 8, w tym wsparcie +1, teren −1)');
    expect(text).toContain('= 6, w tym teren +2)');
    // an older game has no terrain numbers: nothing extra is written
    const old = eventText({ phase: 5, key: 'chronicle.battle', visibleTo: [], params: { ...params, attackerSupport: 0, attackerTerrain: undefined, defenderTerrain: undefined } });
    expect(old).not.toContain('teren');
    expect(old).not.toContain('{');
    setLang('en');
  });
});
