import { describe, expect, it } from 'vitest';
import { relationsOf } from '../src/game/relations';
import type { GameState } from '../src/types';

const k = (id: string, overlord?: string) => ({ id, overlord }) as GameState['kingdoms'][number];
const tr = (type: 'PACT' | 'TRADE' | 'ALLIANCE', a: string, b: string) => ({ type, a, b, signedTurn: 1, endsAfterTurn: 0 });

describe('relationsOf', () => {
  const s = {
    kingdoms: [k('me'), k('ally'), k('vassal', 'me'), k('far', 'ally'), k('lone')],
    treaties: [tr('ALLIANCE', 'me', 'ally'), tr('TRADE', 'ally', 'me'), tr('PACT', 'ally', 'far'), tr('PACT', 'lone', 'ally')],
  };

  it('lists my treaties with a kingdom, alliance first, whichever side signed', () => {
    expect(relationsOf(s, 'me', 'ally').withMe).toEqual(['ALLIANCE', 'TRADE']);
  });

  it('lists the treaties a kingdom has with others, without me', () => {
    expect(relationsOf(s, 'me', 'ally').withOthers).toEqual([{ type: 'PACT', with: ['far', 'lone'] }]);
  });

  it('says nothing when there are no ties', () => {
    const r = relationsOf({ ...s, treaties: [] }, 'me', 'lone');
    expect(r).toEqual({ withMe: [], lord: undefined, lordOther: undefined, withOthers: [] });
  });

  it('knows my vassal, my lord and somebody else\'s vassal', () => {
    expect(relationsOf(s, 'me', 'vassal').lord).toBe('mine');
    expect(relationsOf(s, 'vassal', 'me').lord).toBe('theirs');
    expect(relationsOf(s, 'me', 'far').lordOther).toBe('ally');
    expect(relationsOf(s, 'me', 'vassal').lordOther).toBeUndefined();
  });
});
