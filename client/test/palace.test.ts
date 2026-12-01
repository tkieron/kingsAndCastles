import { describe, expect, it } from 'vitest';
import { PALACE_NEWS, palaceMark } from '../src/game/text';
import { t } from '../src/i18n';

describe('Great Palace news', () => {
  it('marks a palace in progress and a finished one in the ranking', () => {
    expect(palaceMark({ palaceDone: false, palacePaid: 0 }, 15)).toBe('');
    expect(palaceMark({ palaceDone: false, palacePaid: 4 }, 15)).toBe(' 🏰 4/15');
    expect(palaceMark({ palaceDone: true, palacePaid: 15 }, 15)).toBe(' 🏰✓');
  });

  it('every palace news has a text', () => {
    for (const key of PALACE_NEWS) expect(t(key as never)).not.toBe(key);
  });
});
