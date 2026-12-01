import { describe, expect, it } from 'vitest';
import { setLang } from '../src/i18n';
import { surrenderAsk } from '../src/game/rules';
import { eventText, orderText, vassalNews } from '../src/game/text';
import type { ChronicleEvent, GameState, KingdomView, Rules } from '../src/types';

const gaveUp: ChronicleEvent = { phase: 1, key: 'chronicle.surrendered', visibleTo: [], params: { vassal: 'owl', by: 'fox' } };
const balance = { vassalPeace: true, prestigePerVassal: 30, freedomPrice: 150 };

const kingdom = (id: string, extra: Partial<KingdomView> = {}): KingdomView => ({
  id, name: id, color: '#000', controller: 'HUMAN', autopilot: false, mood: 'NORMAL', prestige: 0,
  palaceDone: false, palacePaid: 0, promiseBreaker: false, ...extra,
});

function state(extra: Partial<GameState> = {}): GameState {
  const tiles = Array.from({ length: 10 }, () => 'M'.repeat(16));
  return {
    code: '1', status: 'RUNNING', turn: 12, maxTurns: 60, turnSeconds: 30, foodPrice: 3, me: 'fox',
    map: { width: 16, height: 10, tiles } as unknown as GameState['map'],
    kingdoms: [kingdom('fox'), kingdom('owl')],
    settlements: [
      { id: 1, name: 'Fox', pos: { x: 2, y: 5 }, castle: true, owner: 'fox', families: 3, capacity: 6, buildings: [] },
      { id: 2, name: 'Owl', pos: { x: 12, y: 5 }, castle: true, owner: 'owl', families: 3, capacity: 6, buildings: [] },
    ],
    units: [{ id: 3, owner: 'fox', type: 'SPEARMAN', pos: { x: 10, y: 5 } }],
    treaties: [], proposals: [], myOrders: [], ready: [], finished: false, winners: [], surrender: true,
    ...extra,
  } as GameState;
}
const rules = { balance: { surrender: 1, peaceTurns: 5, territoryRadius: 2 } } as unknown as Rules;

describe('surrender', () => {
  it('may be demanded with a soldier on the enemy\'s land', () => {
    expect(surrenderAsk(state(), rules, 'fox', 'owl')).toBe('ok');
    expect(surrenderAsk(state({ units: [{ id: 3, owner: 'fox', type: 'SPEARMAN', pos: { x: 9, y: 5 } }] }), rules, 'fox', 'owl')).toBe('noArmy');
    expect(surrenderAsk(state({ units: [{ id: 3, owner: 'fox', type: 'SETTLER', pos: { x: 10, y: 5 } }] }), rules, 'fox', 'owl')).toBe('noArmy');
  });

  it('is not offered in peace, to a vassal, or in older games', () => {
    expect(surrenderAsk(state({ turn: 3 }), rules, 'fox', 'owl')).toBeUndefined();
    expect(surrenderAsk(state({ treaties: [{ type: 'PACT', a: 'owl', b: 'fox', signedTurn: 10, endsAfterTurn: 15 }] }), rules, 'fox', 'owl')).toBeUndefined();
    expect(surrenderAsk(state({ kingdoms: [kingdom('fox'), kingdom('owl', { overlord: 'bear' })] }), rules, 'fox', 'owl')).toBeUndefined();
    expect(surrenderAsk(state({ kingdoms: [kingdom('fox', { overlord: 'owl' }), kingdom('owl')] }), rules, 'fox', 'owl')).toBeUndefined();
    expect(surrenderAsk(state({ surrender: false }), rules, 'fox', 'owl')).toBeUndefined();
    expect(surrenderAsk(state({ kingdoms: [kingdom('fox', { overlord: 'bear' }), kingdom('owl')] }), rules, 'fox', 'owl')).toBeUndefined();
  });

  it('tells the new overlord and the vassal what giving up means', () => {
    setLang('pl');
    const [won] = vassalNews([gaveUp], 'fox', balance);
    expect(won.won).toBe(true);
    expect(won.lines.join('\n')).toContain('nie płaci daniny');
    expect(won.lines.join('\n')).toContain('+30 prestiżu');
    const [lost] = vassalNews([gaveUp], 'owl', balance);
    expect(lost.won).toBe(false);
    expect(lost.lines.join('\n')).toContain('całe złoto');
    expect(lost.lines.join('\n')).toContain('Wykup wolność');
    expect(vassalNews([gaveUp], 'bear', balance)).toEqual([]);
  });

  it('reads well in the chronicle and in the list of orders', () => {
    setLang('pl');
    expect(eventText(gaveUp)).toContain('poddaje się bez walki');
    const why: ChronicleEvent = { phase: 1, key: 'chronicle.surrenderNotAsked', visibleTo: [], params: { to: 'owl', why: 'error.surrenderNoArmy' } };
    expect(eventText(why)).toContain('Najpierw postaw żołnierza');
    expect(orderText({ order: 'proposeTreaty', to: 'owl', type: 'SURRENDER' }, state())).toContain('poddał');
    expect(orderText({ order: 'acceptTreaty', from: 'fox', type: 'SURRENDER' }, state())).toContain('Poddaj się');
    expect(eventText({ phase: 1, key: 'chronicle.surrenderRefused', visibleTo: [], params: { by: 'owl', from: 'fox' } })).toContain('będzie walczyć');
    setLang('en');
    expect(orderText({ order: 'proposeTreaty', to: 'owl', type: 'SURRENDER' }, state())).toContain('surrender');
  });
});
