import { describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';
import { eventText, happinessText } from '../src/game/text';

describe('living in an empire', () => {
  it('explains the happiness from a big land', () => {
    setLang('pl');
    expect(happinessText({ key: 'happy.empire', points: 2, params: { fields: 84 } })).toBe('Imperium (pola ziemi: 84)');
    expect(happinessText({ key: 'happy.bigKingdom', points: 1, params: { fields: 63 } })).toContain('Duże królestwo');
  });

  it('tells everyone when a kingdom becomes an empire', () => {
    setLang('pl');
    const e = { phase: 8, key: 'chronicle.empireBecame', visibleTo: [], params: { kingdom: 'fox', fields: 84, happy: 2, prestige: 50 } };
    expect(eventText(e)).toContain('(pola ziemi: 84): to imperium');
    expect(eventText(e)).toContain('o 50');
  });

  it('shows the way to an empire in the goal', () => {
    setLang('pl');
    const text = t('goal.empire', { big: 60, bigPrestige: 25, bigHappy: 1, empire: 80, empirePrestige: 50, empireHappy: 2, fields: 42 });
    expect(text).toContain('przy 60 polach');
    expect(text).toContain('Twoje pola ziemi: 42');
  });
});
