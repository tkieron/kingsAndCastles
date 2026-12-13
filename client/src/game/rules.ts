import type { BuildingType, GameState, MapView, Order, Pos, Rules, SettlementView, UnitType, UnitView } from '../types';

// Small copies of engine rules the client needs to draw the map and help the child.
// The server always checks orders again; these only make the screen helpful.

export const TERRAIN = {
  M: { name: 'meadow', cost: 1, passable: true },
  F: { name: 'forest', cost: 2, passable: true },
  H: { name: 'hills', cost: 2, passable: true },
  A: { name: 'mountain', cost: 0, passable: false },
  R: { name: 'river', cost: 2, passable: true },
  L: { name: 'lake', cost: 0, passable: false },
} as const;
export type TerrainCode = keyof typeof TERRAIN;

export const samePos = (a: Pos, b: Pos) => a.x === b.x && a.y === b.y;
export const distance = (a: Pos, b: Pos) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const key = (p: Pos) => `${p.x},${p.y}`;

export function neighbours(p: Pos, map: MapView): Pos[] {
  const out: Pos[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const q = { x: p.x + dx, y: p.y + dy };
      if (q.x >= 0 && q.y >= 0 && q.x < map.width && q.y < map.height) out.push(q);
    }
  }
  return out;
}

export function terrainAt(map: MapView, p: Pos): TerrainCode {
  return (map.rows[p.y]?.charAt(p.x) || 'M') as TerrainCode;
}

export function improvementAt(map: MapView, p: Pos): BuildingType | undefined {
  return map.improvements.find((i) => samePos(i.pos, p))?.building;
}

export function moveCost(map: MapView, p: Pos): number {
  const tc = terrainAt(map, p);
  if (tc === 'R' && improvementAt(map, p) === 'BRIDGE') return 1;
  return TERRAIN[tc].cost;
}

export function passable(map: MapView, p: Pos): boolean {
  return TERRAIN[terrainAt(map, p)].passable;
}

/** Owner of each field: nearest settlement within the radius, ties to the older (lower id) settlement. */
export function territory(state: GameState, radius = 2): (string | null)[][] {
  const { width, height } = state.map;
  const owner: (string | null)[][] = Array.from({ length: height }, () => Array<string | null>(width).fill(null));
  const best: number[][] = Array.from({ length: height }, () => Array<number>(width).fill(Infinity));
  const bestId: number[][] = Array.from({ length: height }, () => Array<number>(width).fill(Infinity));
  for (const st of state.settlements) {
    for (let y = st.pos.y - radius; y <= st.pos.y + radius; y++) {
      for (let x = st.pos.x - radius; x <= st.pos.x + radius; x++) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const d = distance({ x, y }, st.pos);
        if (d < best[y][x] || (d === best[y][x] && st.id < bestId[y][x])) {
          best[y][x] = d;
          bestId[y][x] = st.id;
          owner[y][x] = st.owner;
        }
      }
    }
  }
  return owner;
}

/**
 * Where a unit can walk this turn, with the path to each field.
 * A unit may always take one step; further steps must fit into its movement points.
 */
export function reachable(state: GameState, unit: UnitView, move: number): Map<string, Pos[]> {
  const map = state.map;
  const out = new Map<string, Pos[]>();
  const left = new Map<string, number>([[key(unit.pos), move]]);
  const queue: { pos: Pos; points: number; path: Pos[] }[] = [{ pos: unit.pos, points: move, path: [] }];
  while (queue.length) {
    queue.sort((a, b) => b.points - a.points);
    const cur = queue.shift()!;
    for (const next of neighbours(cur.pos, map)) {
      if (!passable(map, next)) continue;
      const cost = moveCost(map, next);
      const first = cur.path.length === 0;
      if (!first && cost > cur.points) continue;
      const points = cur.points - cost;
      const k = key(next);
      const before = left.get(k);
      if (before !== undefined && before >= points) continue;
      left.set(k, points);
      const path = [...cur.path, next];
      out.set(k, path);
      // you cannot walk on through another unit or a settlement that is not yours
      const blocked = state.units.some((u) => samePos(u.pos, next))
        || state.settlements.some((s) => samePos(s.pos, next) && s.owner !== unit.owner);
      if (points > 0 && !blocked) queue.push({ pos: next, points, path });
    }
  }
  out.delete(key(unit.pos));
  return out;
}

export function unitRule(rules: Rules, type: UnitType) {
  return rules.units.find((u) => u.type === type)!;
}

/**
 * Movement points of this unit type in this game (the engine's Balance.move): its own move times the game's
 * movePercent, rounded down, at least 1. Games from rules version 11 walk twice as far.
 */
export function unitMove(rules: Rules, state: Pick<GameState, 'movePercent'>, type: UnitType): number {
  return Math.max(1, Math.floor(unitRule(rules, type).move * (state.movePercent ?? 100) / 100));
}

/** The last turn of this game in which castles cannot be taken (0 = never protected). */
export function castlesProtectedUntil(rules: Rules, state: Pick<GameState, 'castleProtectedUntilTurn'>): number {
  return state.castleProtectedUntilTurn ?? rules.balance.castleProtectedUntilTurn ?? 0;
}

/** Castles are still protected this turn: nobody can take one yet. */
export function castlesProtectedNow(rules: Rules, state: Pick<GameState, 'turn' | 'castleProtectedUntilTurn'>): boolean {
  return state.turn <= castlesProtectedUntil(rules, state);
}

export function buildingCost(rules: Rules, type: BuildingType): number {
  if (type === 'GREAT_PALACE') return rules.balance.palaceInstallment ?? 100;
  return rules.buildings.find((b) => b.type === type)?.cost ?? 0;
}

/**
 * How many orders one move of this kind may hold, besides walking and attacking (the engine's
 * OrderValidator.ordersAllowed): in a Buildings or Army move one per settlement the child owns.
 */
export function ordersAllowed(rules: Rules, state: GameState, kind: string | undefined): number {
  const base = Math.max(0, rules.balance.actionsPerTurn ?? 1);
  if (kind !== 'BUILD' && kind !== 'ARMY') return base;
  const per = Math.max(0, rules.balance.ordersPerSettlement ?? 0);
  return Math.max(base, per * state.settlements.filter((x) => x.owner === state.me).length);
}

/** Gold an order needs this turn; it is put aside when the turn ends. */
export function goldCost(order: Order, rules: Rules, state: GameState): number {
  switch (order.order) {
    case 'build':
    case 'buildOnTile':
      return buildingCost(rules, order.building);
    case 'recruit':
      return unitRule(rules, order.unit).cost;
    case 'gift':
      return order.gold;
    case 'market':
      return order.buyFood * state.foodPrice;
    case 'buyFreedom':
      return rules.balance.freedomPrice ?? 150;
    default:
      return 0;
  }
}

/** Buildings a child may still add in this settlement (the server checks again). */
export function buildOptions(rules: Rules, state: GameState, st: SettlementView, palaceDone: boolean): BuildingType[] {
  const meadowNear = neighbours(st.pos, state.map).some((p) => terrainAt(state.map, p) === 'M');
  return rules.buildings
    .filter((b) => b.place !== 'HILLS_TILE' && b.place !== 'RIVER_TILE')
    .filter((b) => (b.place === 'VILLAGE' ? !st.castle : b.place === 'CASTLE' ? st.castle : true))
    .filter((b) => (b.type === 'GREAT_PALACE' ? !palaceDone : !st.buildings.includes(b.type)))
    .filter((b) => b.type !== 'FARM' || meadowNear)
    .map((b) => b.type);
}

/** Turns until a building has paid for itself, for the ones that make gold. */
export function payback(rules: Rules, type: BuildingType): number | undefined {
  const b = rules.balance;
  const income: Partial<Record<BuildingType, number>> = { MARKET: b.marketIncome, GOLD_MINE: b.goldMineIncome };
  const per = income[type];
  return per ? Math.ceil(buildingCost(rules, type) / per) : undefined;
}

/** Can a settler found a village on this field? The same rule as the engine's foundVillage. */
export function villageSpot(state: GameState, rules: Rules, p: Pos): 'ok' | 'tooClose' | 'badGround' {
  const tc = terrainAt(state.map, p);
  if (tc === 'R' || !passable(state.map, p)) return 'badGround';
  const min = rules.balance.settlerMinDistance ?? 3;
  return state.settlements.some((s) => distance(s.pos, p) < min) ? 'tooClose' : 'ok';
}

/** The nearest field (in steps) where a village can be founded, walking from `from`. */
export function nearestVillageSpot(state: GameState, rules: Rules, from: Pos): Pos | undefined {
  const seen = new Set([key(from)]);
  let ring = [from];
  for (let steps = 0; steps < 30 && ring.length; steps++) {
    const ok = ring.filter((p) => villageSpot(state, rules, p) === 'ok'
      && !state.units.some((u) => samePos(u.pos, p) && !samePos(p, from)));
    if (ok.length) return ok.sort((a, b) => (a.y - b.y) || (a.x - b.x))[0];
    const next: Pos[] = [];
    for (const p of ring) {
      for (const n of neighbours(p, state.map)) {
        if (seen.has(key(n)) || !passable(state.map, n)) continue;
        seen.add(key(n));
        next.push(n);
      }
    }
    ring = next;
  }
  return undefined;
}

/** "+1" / "−1": a signed number the way children read it, with a real minus sign. */
export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `−${-n}`;
}

/** Where a unit will stand after this turn's planned walk. */
function plannedEnd(draft: Order[], u: UnitView): Pos {
  const mv = draft.find((o) => o.order === 'move' && o.unitId === u.id);
  return mv && mv.order === 'move' && mv.path.length ? mv.path[mv.path.length - 1] : u.pos;
}

const FAVOURITE: Partial<Record<UnitType, TerrainCode>> = { ARCHER: 'F', SPEARMAN: 'H' };

/**
 * Terrain in a planned attack (Combat.attackTerrain): +favouriteTerrainBonus when the attacker stands on its
 * favourite field (Archer forest, Spearman hills), −knightRoughTerrainPenalty for a Knight attacking forest or hills.
 */
export function attackTerrain(rules: Rules, state: GameState, draft: Order[], attackerId: number, target: Pos): number {
  const u = state.units.find((x) => x.id === attackerId);
  if (!u) return 0;
  const bonus = rules.balance.favouriteTerrainBonus ?? 0;
  const penalty = rules.balance.knightRoughTerrainPenalty ?? 0;
  const mine = terrainAt(state.map, plannedEnd(draft, u));
  const theirs = terrainAt(state.map, target);
  let out = FAVOURITE[u.type] === mine ? bonus : 0;
  if (u.type === 'KNIGHT' && (theirs === 'F' || theirs === 'H')) out -= penalty;
  return out;
}

/**
 * Support the engine will add to a planned attack (Combat.support): every other fighting unit of yours that
 * stands next to the target after this turn's planned walks adds supportPerUnit, at most supportMax.
 * A preview only: a battle on the way can still change it.
 */
export function attackSupport(rules: Rules, state: GameState, draft: Order[], attackerId: number, target: Pos): number {
  const per = rules.balance.supportPerUnit ?? 0;
  const max = rules.balance.supportMax ?? 0;
  if (per <= 0 || max <= 0) return 0;
  const end = (u: UnitView): Pos => plannedEnd(draft, u);
  const helpers = state.units.filter((u) => u.id !== attackerId && u.owner === state.me && u.type !== 'SETTLER')
    .map(end)
    .filter((p) => Math.max(Math.abs(p.x - target.x), Math.abs(p.y - target.y)) === 1).length;
  return Math.min(max, helpers * per);
}

/**
 * Can `me` ask `other` to surrender (rules version 9)? Undefined when it makes no sense now (no surrender in this
 * game, peace between you, or either of you is a vassal); 'noArmy' when
 * no soldier of yours stands on their land yet; 'ok' when the Diplomacy move may ask. The engine checks again.
 */
export function surrenderAsk(state: GameState, rules: Rules, me: string, other: string): 'ok' | 'noArmy' | undefined {
  if (!state.surrender || !rules.balance.surrender || me === other) return undefined;
  const mine = state.kingdoms.find((k) => k.id === me);
  const them = state.kingdoms.find((k) => k.id === other);
  if (!mine || !them || them.overlord || mine.overlord) return undefined;
  const peace = state.turn <= (rules.balance.peaceTurns ?? 5)
    || state.treaties.some((tr) => (tr.type === 'PACT' || tr.type === 'ALLIANCE')
      && ((tr.a === me && tr.b === other) || (tr.a === other && tr.b === me)) && state.turn <= tr.endsAfterTurn);
  if (peace) return undefined;
  const land = territory(state, rules.balance.territoryRadius ?? 2);
  const onTheirLand = state.units.some((u) => u.owner === me && u.type !== 'SETTLER' && land[u.pos.y]?.[u.pos.x] === other);
  return onTheirLand ? 'ok' : 'noArmy';
}

/** Why an army may not attack a field now: a translation key and its parameters. */
export interface AttackBlock { key: 'why.openingPeace' | 'why.pact' | 'why.ally' | 'why.vassal' | 'why.castleProtected'; params: Record<string, unknown> }

/**
 * Why my army may not attack what stands on `target` this turn, or undefined when it may (the engine's
 * GameState.atPeace and TurnResolver.mayEnter). No attack in the opening peace, against a pact or alliance
 * partner, or between overlord and vassal; an empty castle cannot be taken while castles are protected
 * (a guard standing in it can still be beaten). Nothing foreign there is not a block: it is not a target at all.
 */
export function attackBlock(rules: Rules, state: GameState, target: Pos): AttackBlock | undefined {
  const me = state.me;
  const enemy = state.units.find((u) => samePos(u.pos, target));
  const place = state.settlements.find((s) => samePos(s.pos, target));
  const owner = enemy?.owner ?? place?.owner;
  if (!me || !owner || owner === me) return undefined;
  const b = rules.balance;
  const turn = state.turn;
  const treaty = (type: string) => state.treaties.some((tr) => tr.type === type
    && ((tr.a === me && tr.b === owner) || (tr.b === me && tr.a === owner)) && turn <= tr.endsAfterTurn);
  if (treaty('ALLIANCE')) return { key: 'why.ally', params: { kingdom: owner } };
  const mine = state.kingdoms.find((k) => k.id === me);
  const theirs = state.kingdoms.find((k) => k.id === owner);
  if (b.vassalPeace && (mine?.overlord === owner || theirs?.overlord === me)) return { key: 'why.vassal', params: { kingdom: owner } };
  if (turn <= (b.peaceTurns ?? 0)) return { key: 'why.openingPeace', params: { lastTurn: b.peaceTurns } };
  if (treaty('PACT')) return { key: 'why.pact', params: { kingdom: owner } };
  const until = castlesProtectedUntil(rules, state);
  if (!enemy && place?.castle && turn <= until) {
    return { key: 'why.castleProtected', params: { lastTurn: until } };
  }
  return undefined;
}

/** A guard can be beaten, but its castle is still protected: the army will not walk in this turn. */
export function castleStillProtected(rules: Rules, state: GameState, target: Pos): boolean {
  const place = state.settlements.find((s) => samePos(s.pos, target));
  return !!place?.castle && place.owner !== state.me && castlesProtectedNow(rules, state);
}
