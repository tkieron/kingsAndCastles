import * as engine from 'kc-engine';
import type { ServerMessage } from '../api';
import { early, secondsForTurn, shortenedEnd, SUMMARY_WAIT_SECONDS, summaryRead, TURN_LENGTHS } from '../game/turnClock';
import type { Controller, GameState, Lobby, Order, Problem, RoomSettings, Rules, Seat, Status } from '../types';

/**
 * The game server, living inside the page: rooms, seats, Ready and the turn clock, like server/.../RoomService.java.
 * The rules and the computer kings come from the real Java engine compiled to JavaScript, so a game here plays
 * exactly like on the server. The room is saved on this device (seed + children's orders) and replayed on reload.
 */

export class LocalError extends Error {
  constructor(public readonly key: string) {
    super(key);
  }
}

/** realm: the kingdom's name chosen by the child (missing: the kingdom keeps its own name); avatar: the picture, 0-9 kings, 10-19 queens. */
interface Player { token: string; name: string; seat: number; realm?: string; avatar?: number }
interface TurnRecord { orders: Record<string, Order[]>; present: string[] }
interface RoomRecord {
  code: string;
  hostToken: string;
  seed: number;
  status: Status;
  settings: RoomSettings;
  players: Player[];
  turns: TurnRecord[];
  /** Frozen: the clock stands still until someone carries on. */
  paused?: boolean;
  pausedBy?: string;
  /** This turn's orders given before the freeze, so they come back after a reload. */
  pausedOrders?: Record<string, Order[]>;
  /** The engine's Balance.VERSION when the game began; games saved before it was kept have none (0). */
  rulesVersion?: number;
}

/** The engine's Balance.VERSION: the rules a new game is played by. */
const RULES_VERSION = 11;

type Listener = { token?: string; hostToken?: string; send: (m: ServerMessage) => void };

const SAVE_KEY = 'kc.local.room';
const AVATARS = 20;
const REALM_MAX = 24;

let rulesCache: Rules | null = null;
let room: RoomRecord | null = null;
let ready = new Set<string>();
let turnEndsAt: number | undefined;
let turnStartedAt = 0;
let shortened = false;
let timer: number | undefined;
/** The turn's clock waits until most children have closed the turn summary, like the server. */
let waitingForSummary = false;
let readSummary = new Set<string>();
let loaded = false;
const listeners = new Set<Listener>();

function save(): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(room));
  } catch {
    /* private mode: the game still works, it just forgets on reload */
  }
}

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    room = JSON.parse(raw) as RoomRecord;
    if (room.status !== 'LOBBY') {
      replay(room);
      for (const [k, o] of Object.entries(room.pausedOrders ?? {})) engine.submit(k, JSON.stringify(o));
      if (room.status === 'PLAYING' && !room.paused) startClock();
    }
  } catch {
    room = null;
  }
}

function token(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function kingdomOfSeat(seat: number): string {
  return rules().kingdoms[seat].id;
}

function setupJson(r: RoomRecord): string {
  const seats = r.settings.seats.map((c, i) => {
    const p = r.players.find((x) => x.seat === i);
    if (c === 'HUMAN' && p) return { name: p.name, controller: 'HUMAN' };
    if (c === 'HUMAN') return { name: 'Computer', controller: r.settings.emptySeatLevel };
    return { name: 'Computer', controller: c };
  });
  return JSON.stringify({ seed: r.seed, maxTurns: r.settings.maxTurns, seats, rulesVersion: r.rulesVersion ?? 0 });
}

/** Rebuilds the game from its seed and the saved orders, as the server does after a restart. */
function replay(r: RoomRecord): void {
  engine.newGame(setupJson(r));
  for (const t of r.turns) {
    for (const [k, o] of Object.entries(t.orders)) engine.submit(k, JSON.stringify(o));
    t.present.forEach((k) => engine.markPresent(k));
    engine.endTurn();
  }
}

function requireRoom(code: string): RoomRecord {
  load();
  if (!room || room.code !== code) throw new LocalError('error.noSuchRoom');
  return room;
}

function requireHost(r: RoomRecord, hostToken?: string): void {
  if (!hostToken || r.hostToken !== hostToken) throw new LocalError('error.notHost');
}

function playingKingdom(r: RoomRecord, tok?: string): string {
  if (r.status !== 'PLAYING') throw new LocalError('error.notPlaying');
  if (r.paused) throw new LocalError('error.paused');
  const p = r.players.find((x) => x.token === tok);
  if (!p) throw new LocalError('error.notInRoom');
  return kingdomOfSeat(p.seat);
}

function lobbyView(r: RoomRecord): Lobby {
  const seats: Seat[] = r.settings.seats.map((controller, i) => {
    const k = rules().kingdoms[i];
    const p = r.players.find((x) => x.seat === i);
    return {
      seat: i, kingdom: k.id, name: k.name, color: k.color, controller,
      ...(p ? { player: p.name, avatar: p.avatar ?? 0, ...(p.realm ? { realm: p.realm } : {}) } : {}),
    };
  });
  return { code: r.code, status: r.status, settings: r.settings, seats };
}

function stateView(r: RoomRecord, me: string | null): GameState {
  const v = JSON.parse(engine.view(me)) as Omit<GameState, 'code' | 'status' | 'turnSeconds' | 'ready'>;
  // the engine knows only the child's name: the kingdom name and picture they chose live in the room, as on the server
  const kingdoms = v.kingdoms.map((k) => {
    const p = r.players.find((x) => kingdomOfSeat(x.seat) === k.id);
    return p ? { ...k, avatar: p.avatar ?? 0, ...(p.realm ? { realm: p.realm } : {}) } : k;
  });
  return {
    ...v,
    kingdoms,
    code: r.code,
    status: r.status,
    turnEndsAt,
    turnSeconds: secondsForTurn(r.settings.turnSeconds, v.turn),
    ready: [...ready],
    paused: !!r.paused,
    endWhenMostDone: !!r.settings.endWhenMostDone,
    shortened,
    waitingForSummary,
    summaryRead: [...readSummary],
    ...(r.paused && r.pausedBy ? { pausedBy: r.pausedBy } : {}),
  };
}

function viewFor(l: Listener): ServerMessage {
  const r = room!;
  const host = !!l.hostToken && l.hostToken === r.hostToken;
  if (r.status === 'LOBBY') return { type: 'lobby', lobby: lobbyView(r), ...(host ? { host } : {}) };
  const p = r.players.find((x) => x.token === l.token);
  return { type: 'state', state: stateView(r, p ? kingdomOfSeat(p.seat) : null), ...(host ? { host } : {}) };
}

function fire(change: 'view' | 'ready'): void {
  // a moment later, like a message arriving over the network, so the screen never updates mid-click
  window.setTimeout(() => {
    for (const l of listeners) {
      l.send(change === 'view' ? viewFor(l)
        : { type: 'ready', ready: [...ready], turnEndsAt, shortened, waitingForSummary, summaryRead: [...readSummary] });
    }
  }, 0);
}

function startClock(): void {
  window.clearTimeout(timer);
  shortened = false;
  waitingForSummary = false;
  readSummary = new Set();
  const seconds = secondsForTurn(room!.settings.turnSeconds, engine.turn());
  if (seconds <= 0) {
    turnEndsAt = undefined;
    return;
  }
  turnStartedAt = Date.now();
  scheduleEnd(turnStartedAt + seconds * 1000);
}

function scheduleEnd(endsAt: number): void {
  window.clearTimeout(timer);
  turnEndsAt = endsAt;
  const turn = engine.turn();
  timer = window.setTimeout(() => endTurn(turn), Math.max(0, endsAt - Date.now()));
}

/** Half of an even number of children are done: a quarter of the turn is cut off, once per turn, like the server. */
function shorten(): void {
  if (shortened || turnEndsAt === undefined) return;
  shortened = true;
  const endsAt = shortenedEnd(turnStartedAt, secondsForTurn(room!.settings.turnSeconds, engine.turn()), Date.now());
  if (endsAt < turnEndsAt) scheduleEnd(endsAt);
}

function endTurn(turn: number): void {
  const r = room;
  if (!r || r.status !== 'PLAYING' || r.paused || engine.turn() !== turn) return;
  window.clearTimeout(timer);
  r.turns.push({ orders: JSON.parse(engine.humanOrders()), present: JSON.parse(engine.present()) });
  engine.endTurn();
  ready = new Set();
  if (engine.finished()) {
    r.status = 'FINISHED';
    turnEndsAt = undefined;
  } else {
    waitForSummary();
  }
  save();
  fire('view');
}

/** A new turn begins with its summary on the screens: the clock waits for most children, half a minute at most. */
function waitForSummary(): void {
  const players = (JSON.parse(engine.waitingFor()) as string[]).length;
  if (secondsForTurn(room!.settings.turnSeconds, engine.turn()) <= 0 || players === 0) {
    startClock();
    return;
  }
  window.clearTimeout(timer);
  waitingForSummary = true;
  readSummary = new Set();
  shortened = false;
  turnEndsAt = undefined;
  const turn = engine.turn();
  timer = window.setTimeout(() => {
    if (!waitingForSummary || room?.paused || room?.status !== 'PLAYING' || engine.turn() !== turn) return;
    startClockAfterSummary();
    fire('ready');
  }, SUMMARY_WAIT_SECONDS * 1000);
}

/** The clock starts with the full turn; half of an even number of children already Ready cut it short at once. */
function startClockAfterSummary(): void {
  startClock();
  const players = JSON.parse(engine.waitingFor()) as string[];
  const done = players.filter((x) => ready.has(x)).length;
  if (early(!!room!.settings.endWhenMostDone, room!.settings.turnSeconds, done, players.length) === 'shorten') shorten();
}

export function rules(): Rules {
  rulesCache ??= JSON.parse(engine.rules()) as Rules;
  return rulesCache;
}

export const localApi = {
  async rules(): Promise<Rules> {
    return rules();
  },

  /** One room per device: a new room replaces the old one. */
  async create(settings: RoomSettings): Promise<{ code: string; hostToken: string }> {
    load();
    if (!TURN_LENGTHS.includes(settings.turnSeconds) || settings.maxTurns < 10 || settings.maxTurns > 90
      || settings.seats?.length !== 7) {
      throw new LocalError('error.badRequest');
    }
    const emptySeatLevel: Controller = settings.emptySeatLevel === 'HUMAN' ? 'AI_BEGINNER' : settings.emptySeatLevel;
    window.clearTimeout(timer);
    turnEndsAt = undefined;
    waitingForSummary = false;
    readSummary = new Set();
    ready = new Set();
    room = {
      code: String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0'),
      hostToken: token(),
      seed: Math.floor(Math.random() * 2 ** 52),
      status: 'LOBBY',
      settings: { ...settings, emptySeatLevel, endWhenMostDone: !!settings.endWhenMostDone },
      players: [],
      turns: [],
      rulesVersion: RULES_VERSION,
    };
    save();
    return { code: room.code, hostToken: room.hostToken };
  },

  async lobby(code: string): Promise<Lobby> {
    return lobbyView(requireRoom(code));
  },

  async join(code: string, name: string, realm = '', avatar = 0): Promise<{ token: string; seat: number; kingdom: string }> {
    const r = requireRoom(code);
    const clean = (name ?? '').trim();
    if (!clean || clean.length > 20) throw new LocalError('error.badName');
    const realmName = (realm ?? '').trim();
    if (realmName.length > REALM_MAX) throw new LocalError('error.badRealm');
    if (!Number.isInteger(avatar) || avatar < 0 || avatar >= AVATARS) throw new LocalError('error.badRequest');
    if (r.status !== 'LOBBY') throw new LocalError('error.gameStarted');
    const seat = r.settings.seats.findIndex((c, i) => c === 'HUMAN' && !r.players.some((p) => p.seat === i));
    if (seat < 0) throw new LocalError('error.roomFull');
    const p: Player = { token: token(), name: clean, seat, avatar, ...(realmName ? { realm: realmName } : {}) };
    r.players.push(p);
    save();
    fire('view');
    return { token: p.token, seat, kingdom: kingdomOfSeat(seat) };
  },

  async start(code: string, hostToken: string): Promise<Lobby> {
    const r = requireRoom(code);
    requireHost(r, hostToken);
    if (r.status !== 'LOBBY') throw new LocalError('error.gameStarted');
    r.status = 'PLAYING';
    engine.newGame(setupJson(r));
    ready = new Set();
    startClock();
    save();
    fire('view');
    return lobbyView(r);
  },
};

/** What the WebSocket does on the server, for one screen on this device. */
export class LocalConnection {
  private readonly listener: Listener;

  constructor(
    seat: { code: string; token?: string; hostToken?: string },
    onMessage: (m: ServerMessage) => void,
    onOnline: (online: boolean) => void,
  ) {
    this.listener = { token: seat.token, hostToken: seat.hostToken, send: onMessage };
    window.setTimeout(() => {
      try {
        const r = requireRoom(seat.code);
        const isPlayer = r.players.some((p) => p.token === seat.token);
        if (!isPlayer && r.hostToken !== seat.hostToken) throw new LocalError('error.notInRoom');
        listeners.add(this.listener);
        onOnline(true);
        onMessage(viewFor(this.listener));
      } catch (e) {
        onMessage({ type: 'error', error: e instanceof LocalError ? e.key : 'error.badRequest' });
      }
    }, 0);
  }

  private guard(fn: (r: RoomRecord) => void): void {
    try {
      fn(room!);
    } catch (e) {
      const error = e instanceof LocalError ? e.key : 'error.badRequest';
      window.setTimeout(() => this.listener.send({ type: 'error', error }), 0);
    }
  }

  orders(orders: Order[]): void {
    this.guard((r) => {
      const k = playingKingdom(r, this.listener.token);
      const problems = JSON.parse(engine.submit(k, JSON.stringify(orders))) as Problem[];
      window.setTimeout(() => this.listener.send(problems.length ? { type: 'problems', problems } : { type: 'ordersOk' }), 0);
    });
  }

  ready(isReady: boolean): void {
    this.guard((r) => {
      const k = playingKingdom(r, this.listener.token);
      const turn = engine.turn();
      engine.markPresent(k);
      if (isReady) ready.add(k);
      else ready.delete(k);
      const players = JSON.parse(engine.waitingFor()) as string[];
      const waiting = players.filter((x) => !ready.has(x));
      const rule = early(!!r.settings.endWhenMostDone, r.settings.turnSeconds, players.length - waiting.length, players.length);
      if (rule === 'shorten') shorten();
      fire('ready');
      if (waiting.length === 0 || rule === 'end') endTurn(turn);
    });
  }

  /** The child closed the turn summary, like RoomService.summaryRead on the server. */
  summaryRead(): void {
    this.guard((r) => {
      if (r.status !== 'PLAYING') throw new LocalError('error.notPlaying');
      const p = r.players.find((x) => x.token === this.listener.token);
      if (!p) throw new LocalError('error.notInRoom');
      const k = kingdomOfSeat(p.seat);
      if (!waitingForSummary || r.paused || readSummary.has(k)) return;
      readSummary.add(k);
      engine.markPresent(k);
      const players = JSON.parse(engine.waitingFor()) as string[];
      if (summaryRead(players.filter((x) => readSummary.has(x)).length, players.length)) startClockAfterSummary();
      fire('ready');
    });
  }

  endTurn(): void {
    this.guard((r) => {
      requireHost(r, this.listener.hostToken);
      if (r.status !== 'PLAYING') throw new LocalError('error.notPlaying');
      if (r.paused) throw new LocalError('error.paused');
      endTurn(engine.turn());
    });
  }

  /** Freezes the game or carries on, like RoomService.pause on the server. */
  pause(paused: boolean): void {
    this.guard((r) => {
      if (r.status !== 'PLAYING') throw new LocalError('error.notPlaying');
      const host = !!this.listener.hostToken && this.listener.hostToken === r.hostToken;
      const p = r.players.find((x) => x.token === this.listener.token);
      if (!p && !host) throw new LocalError('error.notInRoom');
      if (paused === !!r.paused) return;
      if (paused) {
        window.clearTimeout(timer);
        turnEndsAt = undefined;
        shortened = false;
        waitingForSummary = false;
        readSummary = new Set();
        const orders = JSON.parse(engine.humanOrders()) as Record<string, Order[]>;
        r.paused = true;
        r.pausedBy = p ? kingdomOfSeat(p.seat) : 'host';
        r.pausedOrders = Object.keys(orders).length ? orders : undefined;
        ready = new Set();
      } else {
        delete r.paused;
        delete r.pausedBy;
        delete r.pausedOrders;
        startClock();
      }
      save();
      fire('view');
    });
  }

  close(): void {
    listeners.delete(this.listener);
  }
}
