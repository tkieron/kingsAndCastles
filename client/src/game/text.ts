import { hasKey, t } from '../i18n';
import type { ChronicleEvent, GameState, HappinessLine, LedgerLine, Order } from '../types';
import { signed } from './rules';

const KINGDOM_PARAMS = new Set(['kingdom', 'by', 'from', 'to', 'with', 'a', 'b', 'vassal', 'attacker', 'defender', 'target']);

/** Names the children gave their kingdoms, by kingdom id. Set from the lobby and from every game state. */
const realms = new Map<string, string>();

export function setRealms(list: { id: string; realm?: string }[]): void {
  realms.clear();
  for (const k of list) if (k.realm) realms.set(k.id, k.realm);
}

/** The name the child chose for the kingdom, or the kingdom's own name "z urzędu" when they left it empty. */
export function kingdomName(id: string | undefined | null): string {
  if (!id) return '';
  return realms.get(id) ?? defaultKingdomName(id);
}

/** The kingdom's own name in the chosen language. */
export function defaultKingdomName(id: string): string {
  return hasKey(`k.${id}`) ? t(`k.${id}`) : id;
}

const PLACE_PARAMS = new Set(['village', 'castle', 'settlement']);

/** The name of a castle or village in the chosen language (the server names them in English; new villages keep the child's name). */
export function placeName(name: string | undefined | null): string {
  if (!name) return '';
  return hasKey(`place.${name}`) ? t(`place.${name}`) : name;
}

/** Who plays a kingdom: the child's name, or the computer level. */
export function playerLabel(k: { playerName?: string; controller: string }): string {
  return k.controller === 'HUMAN' ? k.playerName ?? '' : t(`ctl.${k.controller}`);
}

/** Turns raw values from the server (kingdom ids, BUILDING names…) into words in the chosen language. */
export function niceParams(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(params)) {
    if (typeof value !== 'string') {
      out[name] = value;
    } else if (KINGDOM_PARAMS.has(name)) {
      out[name] = kingdomName(value);
    } else if (PLACE_PARAMS.has(name)) {
      out[name] = placeName(value);
    } else if (name === 'why' && hasKey(value)) {
      out[name] = t(value);
    } else if (name === 'winners') {
      out[name] = value.split(',').filter(Boolean).map(kingdomName).join(', ');
    } else if (hasKey(`b.${value}`)) {
      out[name] = t(`b.${value}`);
    } else if (hasKey(`u.${value}`)) {
      out[name] = t(`u.${value}`);
    } else if (hasKey(`t.${value}`)) {
      out[name] = t(`t.${value}`);
    } else if (hasKey(`tax.${value}`)) {
      out[name] = t(`tax.${value}`);
    } else {
      out[name] = value;
    }
  }
  return out;
}

/**
 * One line of the chronicle in words. With `short`, a battle is only who fought whom and who won
 * (the turn summary); the chronicle tab keeps the strength, bonus and dice.
 */
export function eventText(e: ChronicleEvent, opts: { short?: boolean } = {}): string {
  const p = niceParams(e.params);
  if (e.key === 'chronicle.battle' || e.key === 'chronicle.meeting') {
    if (opts.short) {
      p.winner = e.params.attackerWins ? p.attacker : p.defender;
      return t('chronicle.battleShort', p);
    }
    p.result = t(e.params.attackerWins ? 'chronicle.attackerWon' : 'chronicle.defenderWon');
    // ", including support +1, terrain −1" after the attacker's sum and ", including terrain +2" after the defender's
    const including = (support: number, terrain: number) => {
      const parts = [
        ...(support ? [t('chronicle.supportPart', { n: signed(support) })] : []),
        ...(terrain ? [t('chronicle.terrainPart', { n: signed(terrain) })] : []),
      ];
      return parts.length ? t('chronicle.including', { list: parts.join(', ') }) : '';
    };
    p.support = including(Number(e.params.attackerSupport ?? 0), Number(e.params.attackerTerrain ?? 0));
    p.defenderExtra = including(0, Number(e.params.defenderTerrain ?? 0));
  }
  // no loot: an empty treasury, or a game from before the stronger vassal
  if (e.key === 'chronicle.castleCaptured' && !Number(e.params.loot ?? 0)) return t('chronicle.castleCapturedNoLoot', p);
  if (e.key === 'chronicle.built') {
    p.where = e.params.settlement ? t('where.at', { settlement: p.settlement }) : '';
  }
  return t(e.key, p);
}

/** One reason for the people's happiness, e.g. "Targ × 2". */
export function happinessText(l: HappinessLine): string {
  return t(l.key, niceParams(l.params));
}

export function ledgerText(l: LedgerLine): string {
  return t(l.key, niceParams(l.params));
}

export function orderText(o: Order, s: GameState): string {
  const settlement = (id: number) => placeName(s.settlements.find((x) => x.id === id)?.name) || '?';
  const unit = (id: number) => {
    const u = s.units.find((x) => x.id === id);
    return u ? t(`u.${u.type}`) : '?';
  };
  switch (o.order) {
    case 'setTax':
      return t('o.setTax', { rate: t(`tax.${o.rate}`) });
    case 'build':
      return t('o.build', { building: t(`b.${o.building}`), settlement: settlement(o.settlementId) });
    case 'buildOnTile':
      return t('o.buildOnTile', { building: t(`b.${o.building}`), x: o.pos.x, y: o.pos.y });
    case 'recruit':
      return t('o.recruit', { unit: t(`u.${o.unit}`), settlement: settlement(o.settlementId) });
    case 'move': {
      const end = o.path[o.path.length - 1];
      return t('o.move', { unit: unit(o.unitId), x: end?.x, y: end?.y });
    }
    case 'attack':
      return t('o.attack', { unit: unit(o.unitId), x: o.target.x, y: o.target.y });
    case 'foundVillage':
      return t('o.foundVillage', { unit: unit(o.unitId), name: o.name });
    case 'gift':
      return t('o.gift', { to: kingdomName(o.to), gold: o.gold, food: o.food });
    case 'market':
      return t('o.market', { buy: o.buyFood, sell: o.sellFood });
    case 'takeLoan':
      return t('o.takeLoan');
    case 'buyFreedom':
      return t('o.buyFreedom');
    case 'proposeTreaty':
      if (o.type === 'SURRENDER') return t('o.demandSurrender', { to: kingdomName(o.to) });
      return t('o.proposeTreaty', { type: t(`t.${o.type}`), to: kingdomName(o.to) });
    case 'acceptTreaty':
      if (o.type === 'SURRENDER') return t('o.giveUp', { from: kingdomName(o.from) });
      return t('o.acceptTreaty', { type: t(`t.${o.type}`), from: kingdomName(o.from) });
    case 'rejectTreaty':
      if (o.type === 'SURRENDER') return t('o.refuseSurrender', { from: kingdomName(o.from) });
      return t('o.rejectTreaty', { type: t(`t.${o.type}`), from: kingdomName(o.from) });
    case 'breakTreaty':
      return t('o.breakTreaty', { type: t(`t.${o.type}`), with: kingdomName(o.with) });
  }
}

export function season(turn: number): string {
  return t(`season.${(turn - 1) % 4}`);
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Chronicle news about someone's Great Palace that every child hears: the way to the economic win. */
export const PALACE_NEWS = new Set(['chronicle.palaceStarted', 'chronicle.palaceDone', 'chronicle.nearEconomicWin']);

/** A mark after a kingdom in the ranking: how far its Great Palace is (" 🏰 3/15"), or " 🏰✓" when it is finished. */
export function palaceMark(k: { palaceDone: boolean; palacePaid: number }, installments: number | undefined): string {
  if (k.palaceDone) return ' 🏰✓';
  return k.palacePaid > 0 ? ` 🏰 ${k.palacePaid}/${installments ?? 15}` : '';
}

/**
 * What a taken castle, or a kingdom that gave up, means for this child, line by line: the new overlord sees what they won, the new vassal
 * what they lost and how to get free. Empty when no castle of theirs, or by them, was taken this turn.
 */
export function vassalNews(events: ChronicleEvent[], me: string, balance: Record<string, unknown>): { won: boolean; lines: string[] }[] {
  const out: { won: boolean; lines: string[] }[] = [];
  const peace = !!balance.vassalPeace;
  for (const e of events) {
    if (e.key === 'chronicle.surrendered') {
      // gave up without a fight (rules version 9): no loot, no tribute
      const won = e.params.by === me;
      if (!won && e.params.vassal !== me) continue;
      const p = { ...niceParams(e.params), prestige: balance.prestigePerVassal ?? 30, price: balance.freedomPrice ?? 150 };
      out.push({
        won,
        lines: won
          ? [t('vassal.gaveUpWonTitle', p), t('vassal.gaveUpWon', p), ...(peace ? [t('vassal.wonPeace', p)] : []), t('vassal.gaveUpFreedom', p)]
          : [t('vassal.gaveUpLostTitle', p), t('vassal.gaveUpLost', p), ...(peace ? [t('vassal.lostPeace', p)] : []), t('vassal.lostFreedom', p)],
      });
      continue;
    }
    if (e.key !== 'chronicle.castleCaptured') continue;
    const won = e.params.by === me;
    if (!won && e.params.vassal !== me) continue;
    const p = { ...niceParams(e.params), prestige: balance.prestigePerVassal ?? 30, price: balance.freedomPrice ?? 150 };
    const loot = Number(e.params.loot ?? 0);
    const lines = won
      ? [t('vassal.wonTitle', p), t('vassal.wonCastle', p), ...(loot ? [t('vassal.wonLoot', p)] : []), t('vassal.wonTribute', p),
        ...(Number(p.prestige) ? [t('vassal.wonPrestige', p)] : []), ...(peace ? [t('vassal.wonPeace', p)] : []), t('vassal.wonFreedom', p)]
      : [t('vassal.lostTitle', p), t('vassal.lostCastle', p), ...(loot ? [t('vassal.lostLoot', p)] : []), t('vassal.lostTribute', p),
        ...(peace ? [t('vassal.lostPeace', p)] : []), t('vassal.lostFreedom', p)];
    out.push({ won, lines });
  }
  return out;
}
