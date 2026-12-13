import type { Link, ServerMessage } from '../api';
import { append, h, word } from '../dom';
import { hasKey, t, type Key } from '../i18n';
import { MapCanvas, type Overlay } from '../game/MapCanvas';
import type { Map3D } from '../game/map3d/Map3D';
import {
  attackBlock, attackSupport, attackTerrain, castleStillProtected, buildOptions, buildingCost, distance, goldCost, improvementAt, key, nearestVillageSpot, neighbours, payback, reachable, samePos,
  ordersAllowed, terrainAt, territory, unitRule, unitMove, castlesProtectedUntil, castlesProtectedNow, villageSpot,
  surrenderAsk,
} from '../game/rules';
import { addToMove, advise, countedOrders, kindOf, KINDS, moveOf, saving, type Kind, type Step } from '../game/advisor';
import { inkOn } from '../game/sprites';
import { keepInside, placeCard } from '../game/sheetPlace';
import { greeted, INTRO, markGreeted, TOUR, Tutorial, tutorialSeen } from './Tutorial';
import { grosikSvg } from './grosik';
import { castleIcon, icon, moodFace, type IconName } from './art';
import { avatarSvg, avatarWho } from '../game/avatars';
import { placeOf, race, standings } from '../game/standings';
import { SUMMARY_WAIT_SECONDS } from '../game/turnClock';
import { relationsOf } from '../game/relations';
import { clock, eventText, happinessText, kingdomName, ledgerText, niceParams, PALACE_NEWS, palaceMark, orderText, placeName, playerLabel, season, setRealms, vassalNews } from '../game/text';
import type {
  BuildingType, ChronicleEvent, GameState, KingdomView, Order, Pos, ProposalView, Problem, Rules, SettlementView, TaxRate, TreatyType,
  UnitType, UnitView,
} from '../types';


type Tab = 'move' | 'ledger' | 'chronicle';
type Selection = { kind: 'unit'; id: number } | { kind: 'settlement'; id: number } | { kind: 'tile'; pos: Pos } | null;

const TABS: { id: Tab; word: Key }[] = [
  { id: 'move', word: 'w.yourMove' },
  { id: 'ledger', word: 'w.ledger' },
  { id: 'chronicle', word: 'w.chronicle' },
];
const KIND_ICON: Record<Kind, IconName> = { ARMY: 'army', BUILD: 'build', ECONOMY: 'economy', DIPLOMACY: 'diplomacy' };
/** The picture of a kind of move, for a button or a heading. */
const kindIcon = (k: Kind, size = 20): SVGSVGElement => icon(KIND_ICON[k], size);
const TREATIES: TreatyType[] = ['PACT', 'TRADE', 'ALLIANCE'];
const TAXES: TaxRate[] = ['LOW', 'MEDIUM', 'HIGH'];

/** The main screen while a game runs: map on the left, the child's kingdom and orders on the right. */
export class GameScreen {
  readonly root = h('div', { class: 'game' });
  private readonly header = h('header', { class: 'topbar' });
  private readonly board = h('main', { class: 'board' });
  private readonly panel = h('aside', { class: 'panel' });
  private readonly mapBox = h('div', { class: 'map-scroll' });
  private readonly map: MapCanvas;
  /** The 3D map (the default where the browser can draw 3D); the flat map stays for the rest and as a choice. */
  private map3d?: Map3D;
  private want3d = map3dChosen();
  private readonly zoomBox = h('div', { class: 'zoom' });
  private loader?: HTMLElement;
  private slowBox?: HTMLElement;
  private state?: GameState;
  private draft: Order[] = [];
  private problems: Problem[] = [];
  private saved = true;
  private online = true;
  private host = false;
  private tab: Tab = 'move';
  /** The kind of move the child picked for this turn (one turn, one move). */
  private kind?: Kind;
  /** The start of a turn: treaty offers and broken treaties are answered first. */
  private intro?: HTMLElement;
  private introTurn = 0;
  private tipNo = -1;
  private selection: Selection = null;
  private toast = '';
  /** The "where does happiness come from" box under the stats is open. */
  private happyOpen = false;
  private timeEl?: HTMLElement;
  private barEl?: HTMLElement;
  private ticker: number;
  private tutorial?: Tutorial;
  /** Grosik's ideas for this turn's move, most useful first. */
  private steps: Step[] = [];
  private readonly quest = h('section', { class: 'quest', 'aria-live': 'polite' });
  /** The choices for what the child clicked, right next to it on the map (a sheet from the bottom on a phone). */
  private readonly sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-live': 'polite' });
  private readonly mapWrap = h('div', { class: 'map-wrap' });
  /** The thing the card was last shown for, so a new click places the card afresh. */
  private sheetFor = '';
  /** Where the child dragged the card (computer), for the thing it shows now. */
  private sheetMoved?: { left: number; top: number };
  /** How far the child pulled the card down (phone), so the map behind it shows. */
  private sheetDown = 0;
  /** The card was closed, but the army stays picked with the fields it can reach. */
  private sheetHidden = false;
  private summary?: HTMLElement;
  /** The card over everything while the game is frozen. */
  private frozen?: HTMLElement;
  /** Tabs the child has opened, so a tab that appears later can say "New!" until then. */
  private readonly seenTabs = new Set<Tab>(['move', 'ledger', 'chronicle']);
  private blink = false;
  /** Field size the child chose with the zoom buttons; the map grows past it to fill the free width. */
  private zoomBase = 33;
  private readonly resizer = new ResizeObserver(() => this.fitMap());
  /** The top bar: the full bar with all seven kingdoms (the default on a computer), or folded to one slim row of icons. */
  private barOpen = pref('kc.barOpen', !phone());
  /** The right panel on a computer: open (full, as before) or folded to a narrow strip of icons. */
  private panelOpen = pref('kc.panelOpen', true);

  constructor(private readonly rules: Rules, private readonly conn: Link, private readonly onLeave: () => void) {
    this.map = new MapCanvas((p) => this.clickMap(p));
    this.mapBox.append(this.map.canvas);
    this.mapWrap.append(this.mapBox, this.zoomBox, this.sheet);
    this.renderZoom();
    this.board.append(this.quest, this.mapWrap, this.phases());
    this.mapBox.addEventListener('scroll', () => this.placeSheet(), { passive: true });
    window.addEventListener('keydown', this.onKey);
    this.root.append(this.header, h('div', { class: 'game-body' }, this.board, this.panel));
    this.map.setFieldSize(33);
    this.resizer.observe(this.mapBox);
    this.ticker = window.setInterval(() => this.tick(), 500);
    if (this.want3d) void this.show3d(true);
  }

  /** The buttons over the map: smaller, bigger, and with the 3D map also turning it and going back to the flat map. */
  private renderZoom(): void {
    const btn = (label: Key, text: string, onclick: () => void, extra = '') =>
      h('button', { class: `btn small ${extra}`.trim(), 'aria-label': t(label), title: t(label), onclick }, text);
    const three = !!this.map3d;
    this.zoomBox.replaceChildren(
      ...(three ? [btn('game.rotateLeft', '⟲', () => this.map3d?.rotate(-1)), btn('game.rotateRight', '⟳', () => this.map3d?.rotate(1))] : []),
      btn('game.zoomOut', '−', () => this.zoom(-11)),
      btn('game.zoomIn', '+', () => this.zoom(11)),
      ...(three || webgl().any ? [btn(three ? 'game.map2d' : 'game.map3d', three ? '2D' : '3D', () => void this.show3d(!three, true), 'map-mode')] : []),
    );
  }

  /** Switches between the 3D map and the flat one; the 3D code is loaded only when it is first needed. */
  private async show3d(on: boolean, remember = false): Promise<void> {
    if (on && !webgl().any) on = false;
    this.want3d = on;
    if (remember) {
      try {
        localStorage.setItem('kc.map3d', on ? '1' : '0');
      } catch { /* private window */ }
    }
    if (on && !this.map3d) {
      // never the flat map for a blink and then a jump to 3D: a loader stands in until the 3D map is ready
      this.mapLoading(true);
      try {
        const { Map3D } = await import('../game/map3d/Map3D');
        if (!this.want3d || this.map3d) {
          if (!this.map3d) this.mapLoading(false);
          return;
        }
        this.map3d = new Map3D((p) => this.clickMap(p), () => this.placeSheet(), () => this.slowMap(true));
      } catch {
        this.want3d = false;
        this.mapLoading(false);
        this.renderZoom();
        return;
      }
      this.mapWrap.insertBefore(this.map3d.el, this.mapBox);
      this.mapLoading(false);
    } else if (!on && this.map3d) {
      this.slowMap(false);
      this.map3d.dispose();
      this.map3d.el.remove();
      this.map3d = undefined;
    }
    this.mapBox.hidden = !!this.map3d;
    this.renderZoom();
    this.renderMap();
    const at = this.selectedPos();
    if (at) this.centreOn(at);
    else this.centreOnCastle();
  }

  /** A slow device gets a kind question over the 3D map: the flat map is lighter. Asked once, never forced. */
  private slowMap(on: boolean): void {
    this.slowBox?.remove();
    this.slowBox = undefined;
    if (!on || !this.map3d) return;
    this.slowBox = h('div', { class: 'map-slow', role: 'status' },
      h('span', {}, t('game.mapSlow')),
      h('button', { class: 'btn small', onclick: () => void this.show3d(false, true) }, t('game.mapSlowFlat')),
      h('button', { class: 'btn small', onclick: () => this.slowMap(false) }, t('game.mapSlowStay')));
    this.mapWrap.append(this.slowBox);
  }

  /** Shows or takes away the "the map is being drawn" card that fills the map's place while the 3D code loads. */
  private mapLoading(on: boolean): void {
    if (on && !this.loader) {
      this.loader = h('div', { class: 'map3d map-loading', role: 'status' },
        h('div', { class: 'map-loading-box' }, grosikSvg('happy', 84), h('b', {}, t('game.mapLoading')), h('span', { class: 'map-loading-dots' }, h('i'), h('i'), h('i'))));
      this.mapWrap.insertBefore(this.loader, this.mapBox);
    } else if (!on) {
      this.loader?.remove();
      this.loader = undefined;
    }
    this.mapBox.hidden = on || !!this.map3d;
    this.zoomBox.hidden = on;
  }

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.selection && !this.summary && !this.tutorial && !this.intro) this.closeSheet();
  };

  destroy(): void {
    window.clearInterval(this.ticker);
    this.resizer.disconnect();
    this.map3d?.dispose();
    window.removeEventListener('keydown', this.onKey);
    this.tutorial?.close();
    this.summary?.remove();
    this.intro?.remove();
    this.frozen?.remove();
  }

  /**
   * The first time a child plays: three short cards (story, goal, Grosik), then straight into the game.
   * The "?" button opens the full tour of the screen.
   */
  private showTutorial(full: boolean): void {
    const me = this.me();
    if (!me || this.tutorial) return;
    const b = this.rules.balance;
    this.tutorial = new Tutorial({
      kingdom: kingdomName(me.id),
      peace: (b.peaceTurns ?? 5) + 1,
      castles: b.militaryWinKingdoms ?? 4,
      gold: b.economicWinGold ?? 2000,
      turns: this.state?.maxTurns ?? 60,
      name: me.playerName ?? '',
      title: t(avatarWho(me.avatar) === 'queen' ? 'intro.queen' : 'intro.king'),
    }, () => {
      this.tutorial = undefined;
      this.showIntro();
    }, full ? TOUR : INTRO);
  }

  setOnline(on: boolean): void {
    this.online = on;
    this.renderHeader();
  }

  // ------------------------------------------------------------------ server messages

  message(m: ServerMessage): void {
    switch (m.type) {
      case 'state': {
        const before = this.state?.turn;
        const was = this.me();
        const old = was ? { gold: was.gold ?? 0, food: was.food ?? 0 } : undefined;
        // everyone's prestige before the turn, so the new-turn card can say who climbed and who fell
        const prestigeBefore = this.state ? Object.fromEntries(this.state.kingdoms.map((k) => [k.id, k.prestige])) : undefined;
        this.host = !!m.host;
        this.state = m.state;
        setRealms(m.state.kingdoms);
        if (before === undefined || m.state.turn !== before) {
          this.draft = [...m.state.myOrders];
          const move = moveOf(this.draft);
          this.kind = move ? kindOf(move) as Kind : undefined;
          this.problems = [];
          this.saved = true;
          if (before !== undefined) {
            // a new turn: a short summary card, then the answers to other kings, then the choice of a move
            this.tab = 'move';
            this.selection = null;
            this.intro?.remove();
            this.intro = undefined;
            this.backToMap();
            if (old && this.me()) this.showSummary(old, prestigeBefore);
          }
        }
        if (before === undefined) this.fitMap();
        if (before === undefined && this.me()) this.centreOnCastle();
        this.render();
        // Grosik greets the ruler at the start of every new game (and the first time ever, whenever they come in)
        const greet = m.state.turn === 1 ? !greeted(m.state.code) : !tutorialSeen();
        if (before === undefined && this.me() && !m.state.finished && greet) {
          markGreeted(m.state.code);
          window.setTimeout(() => this.showTutorial(false), 300);
        } else if (!this.summary && !this.tutorial) {
          this.showIntro();
        }
        // back on the screen after a reload while the others read: no summary here to close, so it counts as closed
        if (m.state.waitingForSummary && m.state.me && !this.summary && !m.state.summaryRead?.includes(m.state.me)) {
          this.conn.summaryRead();
        }
        this.showFrozen();
        return;
      }
      case 'ready':
        if (this.state) {
          this.state.ready = m.ready;
          // "end when most are done" may have just moved the end of the turn closer
          if (m.turnEndsAt) this.state.turnEndsAt = m.turnEndsAt;
          this.state.shortened = !!m.shortened;
          // ... or most children closed the turn summary and the clock has just started
          this.state.waitingForSummary = !!m.waitingForSummary;
          this.state.summaryRead = m.summaryRead ?? [];
        }
        this.render();
        return;
      case 'ordersOk':
        this.saved = true;
        this.problems = [];
        this.renderPanel();
        return;
      case 'problems':
        this.saved = false;
        this.problems = m.problems;
        this.renderPanel();
        return;
      case 'error':
        this.toast = t(m.error);
        this.renderPanel();
        return;
    }
  }

  // ------------------------------------------------------------------ helpers

  private me(): KingdomView | undefined {
    return this.state?.kingdoms.find((k) => k.id === this.state?.me);
  }

  private amReady(): boolean {
    return !!this.state?.me && this.state.ready.includes(this.state.me);
  }

  /** How many orders a move of this kind may hold this turn: in a Buildings or Army move, one per settlement. */
  private allowed(kind: string | undefined = this.kind): number {
    return this.state ? ordersAllowed(this.rules, this.state, kind) : 1;
  }

  /** Places still free in this turn's move (0 when the move is full or not chosen yet). */
  private placesLeft(): number {
    return Math.max(0, this.allowed() - countedOrders(this.draft).length);
  }

  private reserved(): number {
    return this.draft.reduce((sum, o) => sum + goldCost(o, this.rules, this.state!), 0);
  }

  private unitAt(p: Pos): UnitView | undefined {
    return this.state?.units.find((u) => samePos(u.pos, p));
  }

  private settlementAt(p: Pos): SettlementView | undefined {
    return this.state?.settlements.find((s) => samePos(s.pos, p));
  }

  /**
   * Replaces the orders that match `same` with `order` (or just removes them) and sends the list.
   * One turn is one move: a move of another kind takes the place of the old one. Answers to offers stay.
   * In a Buildings or Army move every settlement may give one order.
   */
  private setOrder(same: (o: Order) => boolean, order?: Order): void {
    if (this.amReady()) return;
    this.draft = this.draft.filter((o) => !same(o));
    if (order) {
      const kind = kindOf(order);
      this.draft = addToMove(this.draft, order, this.allowed(kind));
      if (kind !== 'ANSWER') this.kind = kind;
    }
    // an order was given for the clicked thing: close its choices, so Grosik's next step is what the child sees
    if (order && CLOSES.has(order.order)) this.selection = null;
    this.sync();
    if (order && CLOSES.has(order.order)) {
      this.quest.classList.remove('flash');
      void this.quest.offsetWidth;
      this.quest.classList.add('flash');
      if (phone()) this.quest.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  private sync(): void {
    this.saved = false;
    this.conn.orders(this.draft);
    this.render();
  }

  private zoom(delta: number): void {
    if (this.map3d) {
      this.map3d.zoomBy(Math.sign(delta));
      return;
    }
    this.zoomBase = Math.max(22, Math.min(55, this.map.fieldSize() + delta));
    this.fitMap();
  }

  /**
   * The map always fills the width it has: when the panel folds or the window grows, the fields get bigger
   * (in steps of 11 px, so the pixel art stays sharp). The zoom buttons still work above that size.
   */
  private fitMap(): void {
    const cols = this.state?.map.width;
    const w = this.mapBox.clientWidth;
    const fit = cols && w ? Math.min(55, Math.ceil(w / cols / 11) * 11) : 0;
    const size = Math.max(this.zoomBase, fit);
    if (size !== this.map.fieldSize()) this.map.setFieldSize(size);
  }

  private centreOnCastle(): void {
    const castle = this.state?.settlements.find((s) => s.castle && s.owner === this.state?.me);
    if (castle) this.centreOn(castle.pos);
  }

  /** Scrolls the map so the field is in view: in the middle, or in the upper part on a phone (the sheet covers the bottom). */
  private centreOn(p: Pos): void {
    if (this.map3d) {
      this.map3d.centreOn(p, phone() && this.selection ? 0.3 : 0.5);
      return;
    }
    requestAnimationFrame(() => {
      const f = this.map.fieldSize();
      const up = phone() && this.selection ? 0.25 : 0.5;
      this.mapBox.scrollTo({
        left: p.x * f + f / 2 - this.mapBox.clientWidth / 2,
        top: p.y * f + f / 2 - this.mapBox.clientHeight * up,
        behavior: 'smooth',
      });
    });
  }

  private selectedPos(): Pos | undefined {
    const s = this.state;
    const sel = this.selection;
    if (!s || !sel) return undefined;
    if (sel.kind === 'tile') return sel.pos;
    if (sel.kind === 'settlement') return s.settlements.find((x) => x.id === sel.id)?.pos;
    return s.units.find((u) => u.id === sel.id)?.pos;
  }

  /** A new turn: back to the top of the page, the map on the child's castle, and Grosik's new step flashing. */
  private backToMap(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    this.centreOnCastle();
    this.quest.classList.remove('flash');
    void this.quest.offsetWidth;
    this.quest.classList.add('flash');
  }

  /**
   * Closes the card. For an army in an Army move the army stays picked: the fields it can walk to stay on
   * the map and a click on one still gives the order. Closing again (Escape), or a click on the army, lets go.
   */
  private closeSheet(): void {
    if (this.planningArmy() && !this.sheetHidden) {
      this.sheetHidden = true;
      this.renderSheet();
      return;
    }
    this.selection = null;
    this.render();
  }

  /** The child picked one of their own armies during an Army move, so the map shows where it can go. */
  private planningArmy(): boolean {
    const s = this.state;
    const sel = this.selection;
    if (!s || sel?.kind !== 'unit' || this.amReady() || this.kind !== 'ARMY') return false;
    return s.units.some((u) => u.id === sel.id && u.owner === s.me);
  }

  private selectionKey(): string {
    const sel = this.selection;
    if (!sel) return '';
    return sel.kind === 'tile' ? `tile:${sel.pos.x},${sel.pos.y}` : `${sel.kind}:${sel.id}`;
  }

  /** The choices for the selected thing, in a card next to it. */
  private renderSheet(): void {
    const s = this.state;
    this.sheet.replaceChildren();
    const now = this.selectionKey();
    if (now !== this.sheetFor) {
      // something else was clicked: the card finds its own place again and opens
      this.sheetFor = now;
      this.sheetMoved = undefined;
      this.sheetDown = 0;
      this.sheetHidden = false;
    }
    const show = !!s && !!this.me() && !!this.selection && !s.finished && !this.sheetHidden;
    this.sheet.hidden = !show;
    this.mapWrap.classList.toggle('sheet-open', show);
    if (!show) return;
    this.sheet.append(this.sheetHandle(), this.selectionView());
    requestAnimationFrame(() => this.placeSheet());
  }

  /**
   * The strip at the top of the card to move it: on a computer drag it anywhere over the map; on a phone pull
   * it down to see the map behind (a tap folds or unfolds it). Arrow keys move it too.
   */
  private sheetHandle(): HTMLElement {
    const handle = h('div', {
      class: 'sheet-handle', role: 'button', tabindex: '0', title: t('game.moveCard'), 'aria-label': t('game.moveCard'),
    }, h('span', { class: 'grip', 'aria-hidden': 'true' }), h('span', { class: 'grip-text' }, t('game.moveCard')));
    const close = h('button', {
      class: 'sheet-close', 'aria-label': t('game.close'), title: t('game.close'), onclick: () => this.closeSheet(),
    }, '✕');
    // the close button sits on the strip, but is not part of it for dragging or the keyboard
    const bar = h('div', { class: 'sheet-bar' }, handle, close);
    let start: { x: number; y: number; left: number; top: number; down: number } | undefined;
    let moved = false;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, left: this.sheet.offsetLeft, top: this.sheet.offsetTop, down: this.sheetDown };
      moved = false;
      this.sheet.classList.add('dragging');
    });
    handle.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      moved = true;
      if (phone()) this.pullSheet(start.down + dy);
      else this.dragSheet(start.left + dx, start.top + dy);
    });
    const end = () => {
      if (!start) return;
      start = undefined;
      this.sheet.classList.remove('dragging');
      if (!moved && phone()) this.pullSheet(this.sheetDown > 0 ? 0 : this.sheetFolded());
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 40 : 12;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) {
        e.preventDefault();
        if (phone()) this.pullSheet(this.sheetDown + d[1]);
        else this.dragSheet(this.sheet.offsetLeft + d[0], this.sheet.offsetTop + d[1]);
      } else if ((e.key === 'Enter' || e.key === ' ') && phone()) {
        e.preventDefault();
        this.pullSheet(this.sheetDown > 0 ? 0 : this.sheetFolded());
      }
    });
    return bar;
  }

  /** On a computer: the card stays where the child put it, inside the map. */
  private dragSheet(left: number, top: number): void {
    this.sheetMoved = keepInside({ left, top }, this.sheet.offsetWidth, this.sheet.offsetHeight,
      this.mapWrap.clientWidth, this.mapWrap.clientHeight);
    this.sheet.style.left = `${this.sheetMoved.left}px`;
    this.sheet.style.top = `${this.sheetMoved.top}px`;
  }

  /** On a phone: how far down the card can go so that only its strip and close button show. */
  private sheetFolded(): number {
    return Math.max(0, this.sheet.offsetHeight - 52);
  }

  private pullSheet(down: number): void {
    this.sheetDown = Math.max(0, Math.min(this.sheetFolded(), down));
    this.sheet.style.transform = this.sheetDown ? `translateY(${this.sheetDown}px)` : '';
    this.sheet.classList.toggle('folded', this.sheetDown > 0);
  }

  /** On a computer the card stands beside the selected field (right of it, or left when there is no room). */
  private placeSheet(): void {
    const at = this.selectedPos();
    if (this.sheet.hidden || !at) return;
    if (phone()) {
      this.sheet.style.left = '';
      this.sheet.style.top = '';
      this.pullSheet(this.sheetDown);
      return;
    }
    this.sheet.style.transform = '';
    const w = this.sheet.offsetWidth;
    const hgt = this.sheet.offsetHeight;
    const roomWidth = this.mapWrap.clientWidth;
    const roomHeight = this.mapWrap.clientHeight;
    // the child moved the card: it stays there, also while the map scrolls
    const pos = this.sheetMoved
      ? keepInside(this.sheetMoved, w, hgt, roomWidth, roomHeight)
      : placeCard({
        at, keepClear: this.keepClear(at), field: this.map.fieldSize(),
        scrollLeft: this.mapBox.scrollLeft, scrollTop: this.mapBox.scrollTop, border: 4,
        width: w, height: hgt, roomWidth, roomHeight,
        box: this.map3d ? (p) => this.map3d!.fieldBox(p) : undefined,
      });
    this.sheet.style.left = `${pos.left}px`;
    this.sheet.style.top = `${pos.top}px`;
  }

  /** The fields the card must not cover: beside an army, every field it can walk to or attack. */
  private keepClear(at: Pos): Pos[] {
    const s = this.state;
    const sel = this.selection;
    if (!s || !this.planningArmy() || sel?.kind !== 'unit') return [at];
    const u = s.units.find((x) => x.id === sel.id);
    if (!u) return [at];
    const out: Pos[] = [at];
    for (const p of reachable(s, u, unitMove(this.rules, s, u.type)).values()) if (p.length) out.push(p[p.length - 1]);
    for (const k of this.attackTargets(u)) {
      const [x, y] = k.split(',').map(Number);
      out.push({ x, y });
    }
    return out;
  }

  /** Solo game: the child is the only human, so "Ready" simply ends the turn. */
  private solo(): boolean {
    return (this.state?.kingdoms.filter((k) => k.controller === 'HUMAN' && !k.autopilot).length ?? 0) <= 1;
  }

  /** Grosik's idea for the kind of move the child picked, while the move is not made yet. */
  private idea(): Step | undefined {
    if (!this.kind || this.amReady()) return undefined;
    const move = moveOf(this.draft);
    if (!move) return this.steps.find((x) => x.move === this.kind);
    const full = this.placesLeft() === 0;
    if (this.kind === 'BUILD') {
      // a settlement or hill that has no order yet, while the move has room
      if (full) return undefined;
      return this.steps.find((x) => x.move === 'BUILD' && !this.draft.some((o) =>
        (x.target.kind === 'settlement' && o.order === 'build' && o.settlementId === x.target.id)
        || (x.target.kind === 'tile' && o.order === 'buildOnTile' && samePos(o.pos, x.target.pos))));
    }
    if (this.kind !== 'ARMY') return undefined;
    // an Army move: the next army without orders
    return this.steps.find((x) => x.move === 'ARMY' && x.target.kind === 'unit'
      && !(full && x.id.startsWith('found-'))
      && !this.draft.some((o) => 'unitId' in o && x.target.kind === 'unit' && o.unitId === x.target.id));
  }

  /**
   * Picks the kind of move for this turn (army, buildings, economy, diplomacy). A move of another kind
   * already chosen is taken back, because one turn is one move.
   */
  private chooseKind(k: Kind | undefined): void {
    if (this.amReady()) return;
    const move = moveOf(this.draft);
    this.kind = k;
    this.tab = 'move';
    if (move && kindOf(move) !== k) {
      this.draft = this.draft.filter((o) => kindOf(o) === 'ANSWER' || kindOf(o) === k);
      this.sync();
    } else {
      this.render();
    }
    if (k === 'ECONOMY' || k === 'DIPLOMACY') {
      this.openPanel();
      this.bringIntoView(this.panel.querySelector<HTMLElement>('.tab-body'));
    }
  }

  /** Where Grosik's current step points on the map. */
  private hintPos(step?: Step): Pos | undefined {
    const s = this.state!;
    const tg = step?.target;
    if (!tg) return undefined;
    if (tg.kind === 'settlement') return s.settlements.find((x) => x.id === tg.id)?.pos;
    if (tg.kind === 'tile') return tg.pos;
    if (tg.kind === 'unit') {
      const sel = this.selection;
      if (sel?.kind === 'unit' && sel.id === tg.id) return tg.dest;
      return s.units.find((u) => u.id === tg.id)?.pos;
    }
    return undefined;
  }

  /** "Show me": selects the thing Grosik talks about and brings it into view. */
  private showStep(step: Step): void {
    const tg = step.target;
    if (tg.kind === 'settlement') this.selection = { kind: 'settlement', id: tg.id };
    if (tg.kind === 'tile') this.selection = { kind: 'tile', pos: tg.pos };
    if (tg.kind === 'unit') this.selection = { kind: 'unit', id: tg.id };
    this.kind = step.move;
    this.tab = 'move';
    this.render();
    const at = this.hintPos(step) ?? (tg.kind === 'unit' ? this.state!.units.find((u) => u.id === tg.id)?.pos : undefined);
    if (at) this.centreOn(at);
    if (tg.kind === 'panel') this.openPanel();
    this.bringIntoView(tg.kind === 'panel' ? this.panel.querySelector<HTMLElement>('.tab-body') : this.mapBox);
  }

  /** On a phone the page scrolls: brings the map (with its sheet) or a part of the panel into view. */
  private bringIntoView(el: HTMLElement | null): void {
    requestAnimationFrame(() => {
      if (!el) return;
      if (phone()) el.scrollIntoView({ behavior: 'smooth', block: el === this.mapBox ? 'start' : 'center' });
      else el.scrollIntoView({ block: 'nearest' });
    });
  }

  /** "(support +1, terrain −1)" after a planned attack in the list, so the child sees what changes the attack. */
  private attackNote(o: Order): string {
    if (o.order !== 'attack') return '';
    const support = attackSupport(this.rules, this.state!, this.draft, o.unitId, o.target);
    const terrain = attackTerrain(this.rules, this.state!, this.draft, o.unitId, o.target);
    const parts = [
      ...(support ? [t('o.supportPart', { n: signed(support) })] : []),
      ...(terrain ? [t('o.terrainPart', { n: signed(terrain) })] : []),
    ];
    return parts.length ? ` (${parts.join(', ')})` : '';
  }

  private unitEnd(u: UnitView): Pos {
    const mv = this.draft.find((o) => o.order === 'move' && o.unitId === u.id);
    return mv && mv.order === 'move' ? mv.path[mv.path.length - 1] : u.pos;
  }

  private attackTargets(u: UnitView): Set<string> {
    const out = new Set<string>();
    if (u.type === 'SETTLER') return out;
    for (const p of this.foreignNeighbours(u)) {
      if (!attackBlock(this.rules, this.state!, p)) out.add(key(p));
    }
    return out;
  }

  /** On a foreign army's or settlement's card: why it cannot be attacked now (the vassal card says so already). */
  private whyNoAttack(p: Pos): HTMLElement | null {
    const block = attackBlock(this.rules, this.state!, p);
    if (block && block.key !== 'why.vassal') return h('p', { class: 'small why-no-attack' }, t('sel.noAttackNow', { why: t(block.key, niceParams(block.params)) }));
    const place = this.settlementAt(p);
    if (!block && place && castleStillProtected(this.rules, this.state!, p)) {
      return h('p', { class: 'small why-no-attack' }, t('sel.guardOnly', { what: placeName(place.name), lastTurn: castlesProtectedUntil(this.rules, this.state!) }));
    }
    return null;
  }

  /**
   * A field an army may be sent to: no army stands there, and it is not someone's settlement the army may not
   * take now (a protected castle, a town at peace; an ally's town is fine). Walking there would only stop the army at the gate, so a
   * click on such a town shows its card with the reason instead.
   */
  private mayWalkTo(p: Pos): boolean {
    if (this.unitAt(p)) return false;
    const place = this.settlementAt(p);
    if (!place || place.owner === this.state!.me) return true;
    // an ally's town lets the army in (TurnResolver.mayEnter)
    const block = attackBlock(this.rules, this.state!, p);
    return !block || block.key === 'why.ally';
  }

  /** Fields next to where the army ends its walk with someone else's army or settlement on them. */
  private foreignNeighbours(u: UnitView): Pos[] {
    const s = this.state!;
    return neighbours(this.unitEnd(u), s.map).filter((p) => {
      const owner = this.unitAt(p)?.owner ?? this.settlementAt(p)?.owner;
      return !!owner && owner !== s.me;
    });
  }

  /**
   * Under an army's card: the neighbours it may not attack this turn, each with the reason (castles protected,
   * the opening peace, a pact...), so a child standing next to an enemy town knows why nothing lights up.
   */
  private attackNotes(u: UnitView): HTMLElement | null {
    const s = this.state!;
    const lines: HTMLElement[] = [];
    for (const p of this.foreignNeighbours(u)) {
      const block = attackBlock(this.rules, s, p);
      const place = this.settlementAt(p);
      const what = place ? placeName(place.name) : t(`u.${this.unitAt(p)!.type}`);
      if (block) {
        lines.push(h('li', {}, t('sel.cannotAttack', { what, why: t(block.key, niceParams(block.params)) })));
      } else if (place && castleStillProtected(this.rules, s, p)) {
        lines.push(h('li', {}, t('sel.guardOnly', { what, lastTurn: castlesProtectedUntil(this.rules, this.state!) })));
      }
    }
    return lines.length ? h('ul', { class: 'small attack-notes' }, ...lines) : null;
  }

  // ------------------------------------------------------------------ map clicks

  private clickMap(p: Pos): void {
    const s = this.state;
    if (!s) return;
    const sel = this.selection;
    if (sel?.kind === 'unit' && !this.amReady() && this.kind === 'ARMY') {
      const u = s.units.find((x) => x.id === sel.id);
      if (u && u.owner === s.me) {
        const paths = reachable(s, u, unitMove(this.rules, s, u.type));
        if (this.attackTargets(u).has(key(p))) {
          this.setOrder((o) => o.order === 'attack' && o.unitId === u.id, { order: 'attack', unitId: u.id, target: p });
          return;
        }
        const path = paths.get(key(p));
        if (path && this.mayWalkTo(p)) {
          this.setOrder((o) => (o.order === 'move' || o.order === 'attack') && o.unitId === u.id, { order: 'move', unitId: u.id, path });
          return;
        }
      }
    }
    const unit = this.unitAt(p);
    const place = this.settlementAt(p);
    if (place) {
      // first click on a castle shows the castle; a second click picks the army standing in it
      this.selection = unit && sel?.kind === 'settlement' && sel.id === place.id
        ? { kind: 'unit', id: unit.id }
        : { kind: 'settlement', id: place.id };
    } else if (unit) {
      const same = sel?.kind === 'unit' && sel.id === unit.id;
      // a click on the picked army brings its closed card back; with the card open it lets the army go
      if (same && this.sheetHidden) this.sheetHidden = false;
      else this.selection = same ? null : { kind: 'unit', id: unit.id };
    } else {
      this.selection = { kind: 'tile', pos: p };
    }
    this.render();
    if (this.selection && phone()) {
      this.centreOn(p);
      this.bringIntoView(this.mapBox);
    }
  }

  // ------------------------------------------------------------------ drawing

  private render(): void {
    // a closed army card only keeps the army picked while its Army move can still be planned
    if (this.sheetHidden && !this.planningArmy()) {
      this.selection = null;
      this.sheetHidden = false;
    }
    this.steps = this.state && this.me() ? advise(this.state, this.rules) : [];
    this.renderHeader();
    this.renderMap();
    this.renderPanel();
  }

  private tick(): void {
    const s = this.state;
    this.blink = !this.blink;
    if (s && this.idea()) this.renderMap();
    if (!s || !this.timeEl) return;
    if (s.turnEndsAt) {
      const left = s.turnEndsAt - Date.now();
      this.timeEl.textContent = clock(left);
      this.timeEl.classList.toggle('hurry', left < 10_000);
      if (this.barEl) this.barEl.style.width = `${Math.max(0, Math.min(100, (left / (s.turnSeconds * 1000)) * 100))}%`;
    }
  }

  private renderHeader(): void {
    const s = this.state;
    this.header.replaceChildren();
    const logo = h('div', { class: 'logo' }, castleIcon(), h('span', { class: 'logo-text' }, t('app.name')));
    if (!s) {
      this.header.append(logo);
      return;
    }
    this.timeEl = h('span', { class: 'big-num gold-light' }, s.turnEndsAt ? '' : s.paused ? `❄ ${t('pause.short')}`
      : s.waitingForSummary ? this.summaryWaitText() : t('game.noLimit'));
    this.barEl = h('div', { class: 'bar-fill' });
    const help = this.me() ? h('button', {
      class: 'btn small help', title: t('tut.help'), 'aria-label': t('tut.help'), onclick: () => this.showTutorial(true),
    }, '?') : null;
    // anyone at the table may freeze a running game: the clock stops and the game waits, even for days
    const freeze = (this.me() || this.host) && !s.finished && s.status === 'PLAYING' && !s.paused ? h('button', {
      class: 'btn small freeze', title: t('pause.freeze'), 'aria-label': t('pause.freeze'), onclick: () => this.conn.pause(true),
    }, '❄') : null;
    const fold = h('button', {
      class: 'btn small fold', 'aria-expanded': String(this.barOpen),
      title: t(this.barOpen ? 'bar.collapse' : 'bar.expand'), 'aria-label': t(this.barOpen ? 'bar.collapse' : 'bar.expand'),
      onclick: () => {
        this.barOpen = !this.barOpen;
        savePref('kc.barOpen', this.barOpen);
        this.renderHeader();
      },
    }, this.barOpen ? '▴' : '▾', this.barOpen ? null : h('span', { class: 'fold-text' }, ` ${t('bar.kingdoms')}`));
    this.header.classList.toggle('compact', !this.barOpen);
    if (!this.barOpen) {
      // one slim row: the turn, the clock, and the child's own gold, food, mood and place
      const me = this.me();
      const all = s.kingdoms.map((k) => k.prestige);
      this.header.append(
        h('div', { class: 'logo' }, castleIcon()),
        h('span', { class: 'mini', title: t('game.turnOf', { season: season(s.turn), turn: s.turn, max: s.maxTurns }) },
          icon('calendar', 20), h('span', { class: 'season-text' }, `${season(s.turn)} `), h('b', {}, `${s.turn}/${s.maxTurns}`)),
        ...this.castleNotice(),
        // without a turn clock there is nothing to count down: no need to say so in the folded bar
        ...(s.turnEndsAt || s.paused || s.waitingForSummary
          ? [h('span', { class: 'mini', title: t('w.time') }, s.turnEndsAt ? '⏳ ' : '', this.timeEl)] : []),
        ...(me ? [
          h('span', { class: 'mini me-mini', title: playerLabel(me) },
            h('span', { class: 'chip-avatar', style: `border-color:${me.color}` }, avatarSvg(me.avatar, 22)), h('b', {}, kingdomName(me.id))),
          h('span', { class: 'mini', title: t('w.gold') }, icon('gold', 20), h('b', { class: 'gold' }, String(me.gold ?? 0))),
          h('span', { class: 'mini', title: t('w.food') }, icon('food', 20), h('b', {}, String(me.food ?? 0))),
          h('span', { class: 'mini', title: `${t('w.mood')}: ${t(`mood.${me.mood}`)}` }, moodFace(me.mood),
            me.happiness !== undefined ? h('b', {}, ` ${signed(me.happiness)}`) : null),
          h('span', { class: 'mini', title: t('goal.title') }, icon('trophy', 20), h('b', {}, `${placeOf(me.prestige, all)}/${s.kingdoms.length}`)),
        ] : []),
        h('span', { class: 'spacer' }),
        ...(this.online ? [] : [h('div', { class: 'offline' }, t('game.offline'))]),
        ...(freeze ? [freeze] : []), fold, ...(help ? [help] : []));
      this.tick();
      return;
    }
    this.header.append(
      logo,
      h('div', { class: 'stat' }, h('span', { class: 'label' }, word('w.turn')),
        h('span', { class: 'big-num' }, t('game.turnOf', { season: season(s.turn), turn: s.turn, max: s.maxTurns }))),
      ...this.castleNotice(),
      h('div', { class: 'stat time' },
        h('div', { class: 'row' }, h('span', { class: 'label' }, word('w.time')), this.timeEl),
        s.turnEndsAt ? h('div', { class: 'bar' }, this.barEl) : null),
      h('div', { class: 'chips' }, ...s.kingdoms.map((k) => {
        const ready = s.ready.includes(k.id);
        const state = k.controller !== 'HUMAN' ? 'PC' : k.autopilot ? 'zZ' : ready ? 'OK' : '…';
        return h('div', {
          class: `chip${k.id === s.me ? ' mine' : ''}`,
          title: `${kingdomName(k.id)} – ${playerLabel(k)}`,
        },
        k.controller === 'HUMAN' && k.avatar !== undefined
          ? h('div', { class: 'chip-avatar', style: `border-color:${k.color}` }, avatarSvg(k.avatar, 24))
          : h('div', { class: 'badge', style: `background:${k.color};color:${inkOn(k.color)}` }, kingdomName(k.id).charAt(0)),
        h('div', { class: 'chip-text' },
          h('b', {}, kingdomName(k.id)),
          h('span', {}, `${k.prestige} · `, h('i', { class: ready ? 'good' : '' }, state))));
      })),
      ...(this.online ? [] : [h('div', { class: 'offline' }, t('game.offline'))]),
      ...(freeze ? [freeze] : []), fold, ...(help ? [help] : []),
    );
    this.tick();
  }

  private renderMap(): void {
    const s = this.state;
    if (!s) return;
    const overlay: Overlay = { moves: [], attacks: [], building: [], letters: {} };
    for (const u of ['SPEARMAN', 'ARCHER', 'KNIGHT', 'RAM', 'SETTLER'] as UnitType[]) overlay.letters[u] = t(`u.${u}`).charAt(0);
    for (const o of this.draft) {
      const u = 'unitId' in o ? s.units.find((x) => x.id === o.unitId) : undefined;
      if (o.order === 'move' && u) overlay.moves.push({ from: u.pos, path: o.path });
      if (o.order === 'attack' && u) {
        const extra = attackSupport(this.rules, s, this.draft, u.id, o.target) + attackTerrain(this.rules, s, this.draft, u.id, o.target);
        overlay.attacks.push({ from: this.unitEnd(u), to: o.target, extra });
      }
      if (o.order === 'build') {
        const st = s.settlements.find((x) => x.id === o.settlementId);
        if (st) overlay.building.push(st.pos);
      }
      if (o.order === 'buildOnTile') overlay.building.push(o.pos);
    }
    const sel = this.selection;
    if (sel?.kind === 'unit') {
      const u = s.units.find((x) => x.id === sel.id);
      if (u) {
        overlay.selected = u.pos;
        if (u.owner === s.me && !this.amReady() && this.kind === 'ARMY') {
          const paths = reachable(s, u, unitMove(this.rules, s, u.type));
          overlay.reach = new Set([...paths.keys()].filter((k) => {
            const [x, y] = k.split(',').map(Number);
            return this.mayWalkTo({ x, y });
          }));
          overlay.targets = this.attackTargets(u);
        }
      }
    } else if (sel?.kind === 'settlement') {
      overlay.selected = s.settlements.find((x) => x.id === sel.id)?.pos;
    } else if (sel?.kind === 'tile') {
      overlay.selected = sel.pos;
    }
    overlay.hint = this.hintPos(this.idea());
    overlay.blink = this.blink;
    // the hinted field, also for automated play-throughs of the guided turns
    for (const c of [this.map.canvas, this.map3d?.canvas]) {
      if (!c) continue;
      if (overlay.hint) c.dataset.hint = `${overlay.hint.x},${overlay.hint.y}`;
      else delete c.dataset.hint;
    }
    if (this.map3d) this.map3d.update(s, overlay);
    else this.map.update(s, overlay);
  }

  /** The nine phases of a turn: folded away, for children who want to know why things happened in that order. */
  private phases(): HTMLElement {
    return h('details', { class: 'phases' },
      h('summary', { class: 'muted small' }, t('game.phasesShow')),
      h('span', { class: 'muted small' }, t('game.phases')),
      h('div', { class: 'phase-row' }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) =>
        h('div', { class: 'phase' }, h('b', {}, String(n)), h('span', {}, t(`phase.${n}`))))));
  }

  private renderPanel(): void {
    const s = this.state;
    this.panel.replaceChildren();
    this.renderQuest();
    this.renderSheet();
    if (!s) return;
    const me = this.me();
    this.panel.classList.toggle('closed', !this.panelOpen);
    if (!this.panelOpen && me && !phone()) {
      this.panel.append(this.panelStrip(me));
      return;
    }
    if (me && !phone()) {
      this.panel.append(h('button', {
        class: 'btn small panel-fold', title: t('panel.collapse'), 'aria-label': t('panel.collapse'),
        onclick: () => this.setPanel(false),
      }, `${t('panel.collapse')} »`));
    }
    if (this.toast) this.panel.append(h('div', { class: 'toast', role: 'status' }, this.toast));
    if (s.finished) this.panel.append(this.gameOver());
    if (!me) {
      this.panel.append(this.spectator());
      return;
    }
    const settlements = s.settlements.filter((x) => x.owner === me.id);
    const villages = settlements.filter((x) => !x.castle).length;
    const lastTurn = (s.report?.ledger ?? []).reduce((sum, l) => sum + l.gold, 0);
    const free = (me.gold ?? 0) - this.reserved();
    this.panel.append(
      h('div', { class: 'me' },
        h('div', { class: 'me-avatar', style: `border-color:${me.color}` }, avatarSvg(me.avatar, 52)),
        h('div', { class: 'col' },
          h('span', { class: 'title' }, kingdomName(me.id)),
          h('span', { class: 'muted small' }, `${me.playerName ?? ''} · `, word('w.prestige'), ` ${me.prestige} · ${villages} `, word('w.village'),
            me.overlord ? ` · ${t('game.vassalOf', { name: kingdomName(me.overlord) })}` : ''))),
      h('div', { class: 'stats' },
        h('div', { class: 'card' }, h('span', { class: 'label' }, word('w.gold')), h('span', { class: 'big-num gold' }, String(me.gold ?? 0)),
          s.report ? h('span', { class: lastTurn >= 0 ? 'good small' : 'bad small' }, t('game.lastTurn', { sign: lastTurn >= 0 ? '+' : '', n: lastTurn })) : null),
        h('div', { class: 'card' }, h('span', { class: 'label' }, word('w.food')), h('span', { class: 'big-num' }, String(me.food ?? 0))),
        // happiness: the face, the points and a click to see where they come from
        h('button', {
          class: `card mood-card${this.happyOpen ? ' open' : ''}${me.mood === 'SAD' ? ' sad' : ''}`,
          'aria-expanded': String(this.happyOpen), title: t('happy.show'),
          onclick: () => {
            this.happyOpen = !this.happyOpen;
            this.renderPanel();
          },
        }, h('span', { class: 'label' }, t('w.mood')),
        h('div', { class: 'row' }, moodFace(me.mood),
          me.happiness !== undefined ? h('span', { class: 'big-num' }, signed(me.happiness)) : null),
        h('span', { class: 'muted small' }, `${t(`mood.${me.mood}`)} ${this.happyOpen ? '▴' : '▾'}`))),
      ...(this.happyOpen ? [this.happyBox(me)] : []),
      h('div', { class: 'small muted' }, h('b', { class: free < 0 ? 'bad' : 'gold' }, t('game.freeGold', { n: free }))),
      this.goal(),
      h('nav', { class: 'tabs', 'aria-label': 'Panel' }, ...TABS.map((tb) =>
        h('button', {
          class: `tab${this.tab === tb.id ? ' on' : ''}`,
          onclick: () => {
            this.tab = tb.id;
            this.seenTabs.add(tb.id);
            this.renderPanel();
          },
        }, word(tb.word), this.seenTabs.has(tb.id) ? null : h('span', { class: 'new' }, t('game.tabNew'))))),
    );
    const body = h('section', { class: 'tab-body' });
    switch (this.tab) {
      case 'move': body.append(this.moveView()); break;
      case 'ledger': body.append(this.ledgerView()); break;
      case 'chronicle': body.append(this.chronicleView()); break;
    }
    this.panel.append(body, this.ordersList(), this.readyBox(), this.realmsCard(me));
  }

  /** Every other kingdom at a glance: how strong it is and what ties it to the child and to the others. */
  private realmsCard(me: KingdomView): HTMLElement {
    const s = this.state!;
    const box = h('section', { class: 'realms' }, h('div', { class: 'label' }, t('realms.title')));
    const others = s.kingdoms.filter((k) => k.id !== me.id).sort((a, b) => b.prestige - a.prestige);
    for (const k of others) {
      const ties = relationsOf(s, me.id, k.id);
      const pills: HTMLElement[] = [];
      if (ties.lord === 'mine') pills.push(h('span', { class: 'pill rel-vassal' }, t('realms.myVassal')));
      if (ties.lord === 'theirs') pills.push(h('span', { class: 'pill rel-lord' }, t('realms.myLord')));
      for (const type of ties.withMe) pills.push(h('span', { class: `pill rel-${type.toLowerCase()}` }, t(`t.${type}`)));
      if (!pills.length) pills.push(h('span', { class: 'pill rel-none' }, t('realms.noTies')));
      box.append(h('div', { class: 'realm-row' },
        h('div', { class: 'row' },
          k.controller === 'HUMAN' && k.avatar !== undefined
            ? h('span', { class: 'chip-avatar', style: `border-color:${k.color}` }, avatarSvg(k.avatar, 26))
            : h('span', { class: 'badge', style: `background:${k.color};color:${inkOn(k.color)}` }, kingdomName(k.id).charAt(0)),
          h('b', { class: 'realm-name' }, kingdomName(k.id)),
          ...pills,
          h('span', { class: 'realm-prestige', title: t('w.prestige') }, icon('trophy', 16), String(k.prestige))),
        ...ties.withOthers.map((o) => h('div', { class: 'small muted' },
          `${t(`t.${o.type}`)}: ${o.with.map(kingdomName).join(', ')}`)),
        ties.lordOther ? h('div', { class: 'small muted' }, t('realms.vassalOf', { name: kingdomName(ties.lordOther) })) : null));
    }
    return box;
  }

  // ------------------------------------------------------------------ tab: selection

  private selectionView(): HTMLElement {
    const s = this.state!;
    const sel = this.selection;
    if (!sel) return h('div');
    if (sel.kind === 'settlement') {
      const st = s.settlements.find((x) => x.id === sel.id);
      return st ? this.settlementView(st) : h('div');
    }
    if (sel.kind === 'unit') {
      const u = s.units.find((x) => x.id === sel.id);
      return u ? this.unitView(u) : h('div');
    }
    return this.tileView(sel.pos);
  }

  private settlementView(st: SettlementView): HTMLElement {
    const s = this.state!;
    const me = this.me()!;
    const parchment = h('div', { class: 'parchment' },
      h('div', { class: 'row spread' },
        h('span', { class: 'title' }, placeName(st.name)),
        h('span', { class: 'small' }, word(st.castle ? 'w.castle' : 'w.village'), ` · ${st.families}/${st.capacity} `, word('w.families'))));
    if (st.owner !== me.id) {
      const owner = s.kingdoms.find((k) => k.id === st.owner);
      const note = owner?.overlord === me.id ? (owner.surrendered ? 'sel.surrenderedVassalPlace' : 'sel.vassalPlace')
        : me.overlord === st.owner ? (me.surrendered ? 'sel.surrenderedOverlordPlace' : 'sel.overlordPlace') : 'sel.notYours';
      parchment.append(h('p', {}, t(note, { name: kingdomName(st.owner) })));
      const why = this.whyNoAttack(st.pos);
      if (why) parchment.append(why);
      parchment.append(this.nothingHere());
      return parchment;
    }
    const step = this.idea();
    const army = this.unitAt(st.pos);
    if (army && army.owner === me.id) {
      const wanted = step?.target.kind === 'unit' && step.target.id === army.id;
      parchment.append(h('button', {
        class: `option${wanted ? ' suggested' : ''}`,
        onclick: () => {
          this.selection = { kind: 'unit', id: army.id };
          this.render();
        },
      }, h('div', { class: 'opt-title' }, t('sel.armyHere', { unit: t(`u.${army.type}`) })),
      wanted ? h('div', { class: 'opt-sub star' }, `★ ${t('sel.suggested')}`) : null));
    }
    const free = (me.gold ?? 0) - this.reserved();
    parchment.append(h('div', { class: 'small' }, `${t('sel.buildings')}: `,
      ...(st.buildings.length ? st.buildings.flatMap((b, i) => [i ? ', ' : '', word(`b.${b}`)]) : [t('sel.none')])));
    if (st.castle && me.palacePaid > 0 && !me.palaceDone) {
      parchment.append(h('div', { class: 'small' }, t('sel.palace', { paid: me.palacePaid, all: this.rules.balance.palaceInstallments })));
    }
    if (this.kind !== 'BUILD' && this.kind !== 'ARMY') {
      parchment.append(this.needKind(['BUILD', 'ARMY']));
      return parchment;
    }
    const locked = this.amReady();
    if (this.kind === 'ARMY') {
      parchment.append(this.recruitOptions(st, free, locked), this.needKind(['BUILD']));
      return parchment;
    }
    const chosenBuild = this.draft.find((o) => o.order === 'build' && o.settlementId === st.id);
    parchment.append(h('div', { class: 'label dark' }, t('sel.build')));
    const builds = h('div', { class: 'grid2' });
    // the building Grosik suggests comes first and glows; ones the child cannot pay for say how much is missing
    const suggested = step?.target.kind === 'settlement' && step.target.id === st.id ? step.target.building : undefined;
    const options = buildOptions(this.rules, s, st, me.palaceDone).sort((a, b) => Number(b === suggested) - Number(a === suggested));
    for (const b of options) {
      const cost = buildingCost(this.rules, b);
      const pb = payback(this.rules, b);
      const chosen = chosenBuild?.order === 'build' && chosenBuild.building === b;
      const others = chosenBuild ? goldCost(chosenBuild, this.rules, s) : 0;
      const short = chosen ? 0 : cost - (free + others);
      const glow = b === suggested && !chosen;
      builds.append(h('button', {
        class: `option${chosen ? ' chosen' : ''}${glow ? ' suggested' : ''}`,
        disabled: locked || short > 0,
        'data-tip': tipText(`b.${b}`),
        onclick: () => this.setOrder((o) => o.order === 'build' && o.settlementId === st.id,
          chosen ? undefined : { order: 'build', settlementId: st.id, building: b }),
      },
      h('div', { class: 'opt-title' }, `${chosen ? '✔ ' : ''}${t(`b.${b}`)} · ${t('sel.cost', { n: cost })}`),
      h('div', { class: 'opt-sub' }, short > 0 ? t('sel.short', { n: short }) : pb ? t('sel.payback', { n: pb }) : t(`bd.${b}`)),
      glow ? h('div', { class: 'opt-sub star' }, `★ ${t('sel.suggested')}`) : null));
    }
    parchment.append(builds, this.needKind(['ARMY']));
    return parchment;
  }

  /** Where the happiness points come from, and what they mean: opened from the happiness card. */
  private happyBox(me: KingdomView): HTMLElement {
    const lines = me.happinessLines ?? [];
    const face = (mood: string, text: string) => h('li', {}, moodFace(mood), h('span', {}, text));
    return h('div', { class: 'happy-box parchment', role: 'region', 'aria-label': t('happy.title') },
      h('div', { class: 'label dark' }, t('happy.title')),
      h('ul', { class: 'happy-lines' }, ...lines.map((l) => h('li', {},
        h('b', { class: l.points > 0 ? 'good' : l.points < 0 ? 'bad' : 'muted' }, signed(l.points)),
        h('span', {}, happinessText(l))))),
      h('div', { class: 'happy-total' }, moodFace(me.mood), h('b', {}, signed(me.happiness ?? 0)), ` ${t(`mood.${me.mood}`)}`),
      h('ul', { class: 'happy-scale small' },
        face('SAD', t('happy.scaleSad')), face('NORMAL', t('happy.scaleOk')), face('HAPPY', t('happy.scaleHappy'))),
      h('p', { class: 'small muted' }, t('happy.rules', { per: this.rules.balance.familiesPerSoldier ?? 2 }), ' ', t('happy.when')));
  }

  /** Training a new army in a castle or village: one of the Army moves. */
  private recruitOptions(st: SettlementView, free: number, locked: boolean): HTMLElement {
    const s = this.state!;
    const chosenUnit = this.draft.find((o) => o.order === 'recruit' && o.settlementId === st.id);
    const units = h('div', { class: 'grid2' });
    // sad people send nobody to the army; a settler may still go
    const sadPeople = this.me()?.noNewSoldiers === true;
    for (const u of this.rules.units) {
      const noBarracks = u.needsBarracks && !st.buildings.includes('BARRACKS');
      const refused = sadPeople && u.type !== 'SETTLER';
      const chosen = chosenUnit?.order === 'recruit' && chosenUnit.unit === u.type;
      const others = chosenUnit ? goldCost(chosenUnit, this.rules, s) : 0;
      const short = chosen ? 0 : u.cost - (free + others);
      units.append(h('button', {
        class: `option${chosen ? ' chosen' : ''}`,
        disabled: locked || noBarracks || refused || short > 0,
        'data-tip': tipText(`u.${u.type}`),
        onclick: () => this.setOrder((o) => o.order === 'recruit' && o.settlementId === st.id,
          chosen ? undefined : { order: 'recruit', settlementId: st.id, unit: u.type }),
      },
      h('div', { class: 'opt-title' }, `${t(`u.${u.type}`)} · ${t('sel.cost', { n: u.cost })}`),
      h('div', { class: 'opt-sub' }, refused ? t('sel.peopleSad') : noBarracks ? t('sel.needsBarracks') : short > 0 ? t('sel.short', { n: short })
        : `${t(`ud.${u.type}`)} · −${u.upkeep}/${t('w.turn').toLowerCase()}`)));
    }
    // archers, knights and rams need barracks here: one click to build them (a Buildings move)
    const canBarracks = !st.buildings.includes('BARRACKS') && this.rules.units.some((u) => u.needsBarracks)
      && buildOptions(this.rules, s, st, this.me()?.palaceDone ?? false).includes('BARRACKS');
    const barracks = canBarracks ? h('button', {
      class: 'btn small', disabled: locked,
      onclick: () => {
        this.chooseKind('BUILD');
        this.selection = { kind: 'settlement', id: st.id };
        this.render();
      },
    }, icon('hammer', 18), t('sel.buildBarracks', { cost: buildingCost(this.rules, 'BARRACKS') })) : null;
    return h('div', { class: 'recruit' }, h('div', { class: 'label dark' }, t('sel.recruit')),
      sadPeople ? h('p', { class: 'small bad' }, t('sel.peopleSadWhy')) : null, units,
      barracks ? h('p', { class: 'small' }, t('sel.barracksWhy')) : null, barracks);
  }

  /** On a thing that needs another kind of move: say so, with buttons that switch to it. */
  private needKind(kinds: Kind[]): HTMLElement {
    return h('div', { class: 'need-kind' },
      h('p', { class: 'small' }, this.kind ? t('turn.otherKind', { kind: t(`move.${this.kind}`) }) : t('turn.pickFirst')),
      h('div', { class: 'row wrap' }, ...kinds.map((k) => h('button', {
        class: 'btn small', disabled: this.amReady(), onclick: () => this.chooseKind(k),
      }, kindIcon(k, 18), t(`move.${k}`)))));
  }

  private unitView(u: UnitView): HTMLElement {
    const s = this.state!;
    const rule = unitRule(this.rules, u.type);
    const box = h('div', { class: 'parchment' },
      h('div', { class: 'row spread' }, h('span', { class: 'title' }, word(`u.${u.type}`)), h('span', { class: 'small' }, kingdomName(u.owner))),
      h('div', { class: 'small' }, t('sel.unitStats', { a: rule.attack, d: rule.defense, m: unitMove(this.rules, s, u.type) })),
      h('div', { class: 'small' }, t(`ud.${u.type}`)));
    if ((this.rules.balance.favouriteTerrainBonus ?? 0) > 0 && hasKey(`ut.${u.type}`)) {
      box.append(h('div', { class: 'small' }, t(`ut.${u.type}` as Key)));
    }
    if (u.owner !== s.me) {
      const why = this.whyNoAttack(u.pos);
      if (why) box.append(why);
      box.append(this.nothingHere());
      return box;
    }
    if (u.type === 'SETTLER') box.append(this.settlerView(u));
    if (this.kind !== 'ARMY') {
      if (u.type !== 'SETTLER') box.append(this.needKind(['ARMY']));
      return box;
    }
    const step = this.idea();
    if (step?.target.kind === 'unit' && step.target.id === u.id && !samePos(step.target.dest, u.pos)) {
      box.append(h('p', { class: 'suggested-text' }, `★ ${t('adv.clickDest')}`));
    }
    box.append(h('p', { class: 'small' }, t('sel.moveHint')));
    if (u.type !== 'SETTLER') {
      box.append(h('p', { class: 'small' }, t('sel.attackHint')));
      const notes = this.attackNotes(u);
      if (notes) box.append(notes);
    }
    const planned = this.draft.some((o) => (o.order === 'move' || o.order === 'attack') && o.unitId === u.id);
    if (planned) {
      box.append(h('button', {
        class: 'btn', disabled: this.amReady(),
        onclick: () => this.setOrder((o) => (o.order === 'move' || o.order === 'attack') && o.unitId === u.id),
      }, t('sel.cancelMove')));
    }
    return box;
  }

  /**
   * A settler, made easy: one big "Build a village here" button when the field is good, otherwise why not
   * and a button that leads it to the nearest good field (Grosik marks it on the map). Works whatever kind
   * of move was picked: founding a village is an Army move, so it switches to Army.
   */
  private settlerView(u: UnitView): HTMLElement {
    const s = this.state!;
    const box = h('div', { class: 'settler' });
    const locked = this.amReady();
    const founding = this.draft.find((o) => o.order === 'foundVillage' && o.unitId === u.id);
    if (founding?.order === 'foundVillage') {
      box.append(h('p', { class: 'suggested-text' }, `✔ ${t('settler.planned', { name: founding.name })}`),
        h('button', { class: 'btn', disabled: locked, onclick: () => this.setOrder((o) => o === founding) }, t('settler.cancel')));
      return box;
    }
    const spot = villageSpot(s, this.rules, u.pos);
    if (spot === 'ok') {
      const own = s.settlements.filter((x) => x.owner === s.me).length;
      const name = `${kingdomName(s.me)} ${own + 1}`;
      box.append(h('button', {
        class: 'btn-ready found-here', disabled: locked,
        onclick: () => this.setOrder((o) => o.order === 'foundVillage' && o.unitId === u.id, { order: 'foundVillage', unitId: u.id, name }),
      }, icon('house', 20), t('sel.foundVillage')),
      h('p', { class: 'small' }, t('settler.ok', { name })));
      return box;
    }
    box.append(h('p', { class: 'small bad' }, spot === 'tooClose'
      ? t('settler.tooClose', { n: this.rules.balance.settlerMinDistance ?? 3 })
      : t('settler.badGround')));
    const target = nearestVillageSpot(s, this.rules, u.pos);
    if (target) {
      box.append(h('p', { class: 'small' }, t('settler.nearest', { n: distance(u.pos, target) })));
      if (this.kind !== 'ARMY') {
        box.append(h('button', { class: 'btn-ready small-ready', disabled: locked, onclick: () => this.chooseKind('ARMY') }, `★ ${t('settler.lead')}`));
      }
    }
    return box;
  }

  private tileView(p: Pos): HTMLElement {
    const s = this.state!;
    const tc = terrainAt(s.map, p);
    const box = h('div', { class: 'parchment' },
      h('div', { class: 'title' }, t(`terrain.${tc}`)),
      h('p', { class: 'small' }, t(`terrainHint.${tc}`)),
      (this.rules.balance.favouriteTerrainBonus ?? 0) > 0 && hasKey(`terrainFight.${tc}`)
        ? h('p', { class: 'small' }, t(`terrainFight.${tc}` as Key)) : null);
    const owner = territory(s)[p.y][p.x];
    const step = this.idea();
    const free = (this.me()?.gold ?? 0) - this.reserved();
    let asked = false;
    if (s.map.ruins.some((r) => samePos(r, p))) box.append(h('p', {}, t('sel.ruins')));
    if (owner && owner !== s.me) box.append(h('p', {}, t('sel.notYours', { name: kingdomName(owner) })));
    if (owner === s.me && !improvementAt(s.map, p)) {
      const offer = (b: BuildingType, label: Key) => {
        const chosen = this.draft.some((o) => o.order === 'buildOnTile' && samePos(o.pos, p));
        const cost = buildingCost(this.rules, b);
        const short = chosen ? 0 : cost - free;
        const glow = !chosen && step?.target.kind === 'tile' && samePos(step.target.pos, p);
        box.append(h('button', {
          class: `option${chosen ? ' chosen' : ''}${glow ? ' suggested' : ''}`, disabled: this.amReady() || short > 0, 'data-tip': tipText(`b.${b}`),
          onclick: () => this.setOrder((o) => o.order === 'buildOnTile' && samePos(o.pos, p),
            chosen ? undefined : { order: 'buildOnTile', pos: p, building: b }),
        }, h('div', { class: 'opt-title' }, `${chosen ? '✔ ' : ''}${t(label)} · ${t('sel.cost', { n: cost })}`),
        h('div', { class: 'opt-sub' }, short > 0 ? t('sel.short', { n: short }) : t(`bd.${b}`)),
        glow ? h('div', { class: 'opt-sub star' }, `★ ${t('sel.suggested')}`) : null));
      };
      if ((tc === 'H' || tc === 'R') && this.kind !== 'BUILD') {
        box.append(this.needKind(['BUILD']));
        asked = true;
      } else {
        if (tc === 'H') offer('GOLD_MINE', 'sel.mine');
        if (tc === 'R') offer('BRIDGE', 'sel.bridge');
      }
    }
    if (!asked && !box.querySelector('.option')) box.append(this.nothingHere());
    return box;
  }

  // ------------------------------------------------------------------ other tabs

  private ledgerView(): HTMLElement {
    const r = this.state!.report;
    if (!r || !r.ledger.length) return h('p', { class: 'muted' }, t('ledger.empty'));
    const total = r.ledger.reduce((sum, l) => sum + l.gold, 0);
    return h('div', { class: 'parchment' },
      h('div', { class: 'title' }, t('ledger.title')),
      h('table', { class: 'ledger' },
        ...r.ledger.map((l) => h('tr', {}, h('td', {}, ledgerText(l)), h('td', { class: l.gold >= 0 ? 'num good-dark' : 'num bad' }, signed(l.gold)))),
        h('tr', { class: 'total' }, h('td', {}, t('ledger.total')), h('td', { class: 'num' }, signed(total)))));
  }

  private chronicleView(): HTMLElement {
    const s = this.state!;
    const r = s.report;
    if (!r) return h('p', { class: 'muted' }, t('chronicle.empty'));
    const ranking = [...s.kingdoms].sort((a, b) => b.prestige - a.prestige);
    return h('div', { class: 'parchment' },
      h('div', { class: 'title' }, t('chronicle.title', { n: r.turn })),
      h('ol', { class: 'chronicle' }, ...r.events.map((e) => h('li', {}, h('span', { class: 'phase-tag' }, String(e.phase)), eventText(e)))),
      h('div', { class: 'label dark' }, word('w.prestige')),
      h('ol', { class: 'ranking' }, ...ranking.map((k) => h('li', {},
        h('span', { class: 'dot', style: `background:${k.color}` }), `${kingdomName(k.id)} – ${k.prestige}${palaceMark(k, this.rules.balance.palaceInstallments)}`))));
  }

  private marketView(): HTMLElement {
    const s = this.state!;
    const me = this.me()!;
    const b = this.rules.balance;
    const locked = this.amReady();
    const current = this.draft.find((o) => o.order === 'market');
    const amount = h('input', { class: 'input num', type: 'number', min: 1, max: 99, value: 5, 'aria-label': t('market.amount') });
    const taxOrder = this.draft.find((o) => o.order === 'setTax');
    const tax = taxOrder?.order === 'setTax' ? taxOrder.rate : me.tax;
    const box = h('div', { class: 'parchment' },
      h('div', { class: 'title' }, word('w.market')),
      h('p', {}, word('w.price'), ': ', t('market.price', { n: s.foodPrice })),
      current ? h('p', { class: 'small' }, orderText(current, s)) : null,
      h('div', { class: 'row' }, h('label', { class: 'small' }, t('market.amount'), ' ', amount),
        h('button', { class: 'btn', disabled: locked, onclick: () => this.setOrder((o) => o.order === 'market', { order: 'market', buyFood: num(amount), sellFood: 0 }) }, t('market.buy')),
        h('button', { class: 'btn', disabled: locked, onclick: () => this.setOrder((o) => o.order === 'market', { order: 'market', buyFood: 0, sellFood: num(amount) }) }, t('market.sell'))),
      h('div', { class: 'label dark' }, word('w.tax')),
      h('p', { class: 'small' }, t('market.taxHelp', { low: b.taxLow ?? 1, medium: b.taxMedium ?? 2, high: b.taxHigh ?? 3 })),
      h('div', { class: 'row' }, ...TAXES.map((r) => h('button', {
        class: `option slim${tax === r ? ' chosen' : ''}`, disabled: locked, 'data-tip': tipText(`tax.${r}`),
        onclick: () => this.setOrder((o) => o.order === 'setTax', r === me.tax ? undefined : { order: 'setTax', rate: r }),
      }, t(`tax.${r}`)))),
      h('div', { class: 'label dark' }, word('w.loan')),
      (me.loanLeft ?? 0) > 0
        ? h('p', { class: 'small' }, t('market.loanLeft', { n: me.loanLeft }))
        : h('button', {
          class: `option${this.draft.some((o) => o.order === 'takeLoan') ? ' chosen' : ''}`, disabled: locked,
          onclick: () => this.setOrder((o) => o.order === 'takeLoan', this.draft.some((o) => o.order === 'takeLoan') ? undefined : { order: 'takeLoan' }),
        }, t('market.loan', { gold: b.loanAmount, total: b.loanTotal })),
    );
    return box;
  }

  private diplomacyView(): HTMLElement {
    const s = this.state!;
    const me = this.me()!;
    const locked = this.amReady();
    const box = h('div', { class: 'parchment' });
    const offers = s.proposals.filter((p) => p.to === me.id);
    if (offers.length) {
      box.append(h('div', { class: 'label dark' }, t('dip.offers')));
      for (const p of offers) {
        const answer = (o: Order) => (o.order === 'acceptTreaty' || o.order === 'rejectTreaty') && o.from === p.from && o.type === p.type;
        const given = this.draft.find(answer)?.order;
        const giveUp = p.type === 'SURRENDER';
        box.append(h('div', { class: 'row spread' }, `${kingdomName(p.from)}: `, word(`t.${p.type}`),
          h('span', { class: 'row' },
            h('button', {
              class: `btn small${given === 'acceptTreaty' ? ' chosen' : ''}`, disabled: locked,
              onclick: () => this.setOrder(answer, { order: 'acceptTreaty', from: p.from, type: p.type }),
            }, giveUp ? t('intro.giveUp') : t('dip.accept')),
            h('button', {
              class: `btn small${given === 'rejectTreaty' ? ' chosen' : ''}`, disabled: locked,
              onclick: () => this.setOrder(answer, { order: 'rejectTreaty', from: p.from, type: p.type }),
            }, giveUp ? t('intro.fight') : t('dip.reject')))));
      }
    }
    if (me.overlord) {
      const buying = this.draft.some((o) => o.order === 'buyFreedom');
      box.append(h('button', {
        class: `option${buying ? ' chosen' : ''}`, disabled: locked,
        onclick: () => this.setOrder((o) => o.order === 'buyFreedom', buying ? undefined : { order: 'buyFreedom' }),
      }, t('dip.freedom', { n: this.rules.balance.freedomPrice })));
    }
    box.append(h('div', { class: 'label dark' }, word('w.diplomacy')));
    for (const k of s.kingdoms) {
      if (k.id === me.id) continue;
      const mine = s.treaties.filter((tr) => (tr.a === me.id && tr.b === k.id) || (tr.b === me.id && tr.a === k.id));
      const row = h('div', { class: 'kingdom-row' },
        h('div', { class: 'row' },
          k.controller === 'HUMAN' && k.avatar !== undefined
            ? h('span', { class: 'chip-avatar', style: `border-color:${k.color}` }, avatarSvg(k.avatar, 22))
            : h('span', { class: 'dot', style: `background:${k.color}` }),
          h('b', {}, kingdomName(k.id)),
          h('span', { class: 'small' }, k.playerName ? ` ${k.playerName}` : ` ${t(`ctl.${k.controller}`)}`),
          k.overlord === me.id ? h('span', { class: 'small' }, ' · ', word('w.vassal'),
            k.surrendered ? ` (${t('dip.surrendered')})` : '') : null,
          k.promiseBreaker ? h('span', { class: 'small bad' }, ` · ${t('dip.promiseBreaker')}`) : null));
      const actions = h('div', { class: 'row wrap' });
      for (const type of TREATIES) {
        const has = mine.find((tr) => tr.type === type);
        if (has) {
          const breaking = this.draft.some((o) => o.order === 'breakTreaty' && o.with === k.id && o.type === type);
          actions.append(h('span', { class: 'pill' }, word(`t.${type}`),
            has.endsAfterTurn ? ` (${t('dip.endsAfter', { n: has.endsAfterTurn })})` : '',
            h('button', {
              class: `btn tiny${breaking ? ' chosen' : ''}`, disabled: locked, title: t('dip.breakWarn'),
              onclick: () => this.setOrder((o) => o.order === 'breakTreaty' && o.with === k.id && o.type === type,
                breaking ? undefined : { order: 'breakTreaty', with: k.id, type }),
            }, t('dip.break'))));
        } else {
          const offered = this.draft.some((o) => o.order === 'proposeTreaty' && o.to === k.id && o.type === type);
          actions.append(h('button', {
            class: `btn tiny${offered ? ' chosen' : ''}`, disabled: locked, 'data-tip': tipText(`t.${type}`),
            onclick: () => this.setOrder((o) => o.order === 'proposeTreaty' && o.to === k.id && o.type === type,
              offered ? undefined : { order: 'proposeTreaty', to: k.id, type }),
          }, `${t('dip.propose')}: ${t(`t.${type}`)}`));
        }
      }
      // an army on their land may demand that they give up (rules version 9)
      const ask = surrenderAsk(s, this.rules, me.id, k.id);
      if (ask) {
        const asking = this.draft.some((o) => o.order === 'proposeTreaty' && o.to === k.id && o.type === 'SURRENDER');
        actions.append(h('button', {
          class: `btn tiny${asking ? ' chosen' : ''}`, disabled: locked || ask !== 'ok',
          'data-tip': ask === 'ok' ? t('dip.surrenderHelp', { prestige: this.rules.balance.prestigePerVassal ?? 30 }) : t('dip.surrenderNeedsArmy'),
          title: ask === 'ok' ? undefined : t('dip.surrenderNeedsArmy'),
          onclick: () => this.setOrder((o) => o.order === 'proposeTreaty' && o.to === k.id && o.type === 'SURRENDER',
            asking ? undefined : { order: 'proposeTreaty', to: k.id, type: 'SURRENDER' }),
        }, icon('flag', 18), t('dip.surrender')));
      }
      row.append(actions);
      box.append(row);
    }
    const to = h('select', { class: 'input', 'aria-label': t('dip.gift') },
      ...s.kingdoms.filter((k) => k.id !== me.id).map((k) => h('option', { value: k.id }, kingdomName(k.id))));
    const gold = h('input', { class: 'input num', type: 'number', min: 0, value: 10, 'aria-label': t('dip.giftGold') });
    const food = h('input', { class: 'input num', type: 'number', min: 0, value: 0, 'aria-label': t('dip.giftFood') });
    box.append(h('div', { class: 'label dark' }, t('dip.gift')),
      h('div', { class: 'row wrap' }, to, h('label', { class: 'small' }, word('w.gold'), ' ', gold), h('label', { class: 'small' }, word('w.food'), ' ', food),
        h('button', {
          class: 'btn', disabled: locked,
          onclick: () => this.setOrder((o) => o.order === 'gift' && o.to === to.value, { order: 'gift', to: to.value, gold: num(gold), food: num(food) }),
        }, t('dip.send'))));
    return box;
  }

  // ------------------------------------------------------------------ orders, tips, ready

  private ordersList(): HTMLElement {
    const s = this.state!;
    const list = h('section', { class: 'orders' },
      h('div', { class: 'row spread' }, h('span', { class: 'label' }, t('game.yourMove')),
        h('span', { class: `small ${this.saved ? 'good' : 'muted'}` }, this.saved && this.draft.length ? `✔ ${t('game.saved')}` : '')));
    if (!moveOf(this.draft)) list.append(h('p', { class: 'muted small' }, t('game.noMove')));
    this.draft.forEach((o, i) => {
      const problem = this.problems.find((p) => p.orderIndex === i);
      const cost = goldCost(o, this.rules, s);
      list.append(h('div', { class: `order${problem ? ' problem' : ''}` },
        h('span', { class: 'n' }, String(i + 1)),
        h('span', { class: 'text' }, orderText(o, s), this.attackNote(o), problem ? h('span', { class: 'why' }, t(problem.key)) : null),
        h('span', { class: 'cost' }, cost ? `${cost}` : ''),
        h('button', {
          class: 'x', 'aria-label': t('o.remove'), title: t('o.remove'), disabled: this.amReady(),
          onclick: () => {
            this.draft.splice(i, 1);
            this.sync();
          },
        }, '×')));
    });
    for (const p of this.problems.filter((x) => x.orderIndex < 0)) list.append(h('p', { class: 'bad small' }, t(p.key)));
    return list;
  }

  /**
   * Grosik's card above the map, which leads through the turn: pick a kind of move, make the move, end the turn.
   */
  private renderQuest(): void {
    const s = this.state;
    this.quest.replaceChildren();
    const me = this.me();
    this.quest.hidden = !s || !me || s.finished;
    if (this.quest.hidden || !s) return;
    const ready = this.amReady();
    const move = moveOf(this.draft);
    const body = h('div', { class: 'quest-body' });
    let go: HTMLElement | null = null;
    if (ready) {
      body.append(h('div', { class: 'quest-now' }, t('game.waiting')));
    } else if (move) {
      const moves = this.draft.filter((o) => kindOf(o) !== 'ANSWER');
      const next = this.idea();
      const left = this.placesLeft();
      append(body,
        h('div', { class: 'quest-label' }, t('w.yourMove')),
        h('div', { class: 'quest-now' }, `✔ ${moves.length <= 1 ? t('turn.done', { move: orderText(move, s) })
          : this.kind === 'BUILD' ? t('turn.doneManyBuild', { n: moves.length }) : t('turn.doneMany', { n: moves.length })}`),
        h('div', { class: 'quest-why' }, this.kind === 'ARMY' ? t('turn.doneArmy') : t('turn.doneWhy')),
        left > 0 ? h('div', { class: 'quest-why' }, t('turn.placesLeft', { n: left })) : null,
        h('div', { class: 'row wrap' },
          next ? h('button', { class: 'link', onclick: () => this.showStep(next) }, `★ ${next.text}`) : null,
          h('button', { class: 'link', onclick: () => this.setOrder((o) => kindOf(o) !== 'ANSWER') }, t('turn.changeMove'))));
      go = h('button', { class: 'btn-ready quest-go', onclick: () => this.endTurnNow() }, t('game.endTurn'));
    } else if (!this.kind) {
      const best = this.steps[0];
      // the first turn explains the four kinds in big cards; after that the child knows them: small icon buttons
      const small = s.turn > 1;
      append(body,
        small ? null : h('div', { class: 'quest-label' }, t('turn.pickWhy')),
        h('div', { class: small ? 'quest-now small-now' : 'quest-now' }, t('turn.pick')),
        this.kindPicker(small),
        h('div', { class: 'quest-why' }, best ? `★ ${t('turn.advice', { text: best.text })}` : saving(s, this.rules) ?? ''));
    } else {
      const idea = this.idea();
      append(body,
        h('div', { class: 'quest-label with-icon' }, kindIcon(this.kind, 18), t(`move.${this.kind}`)),
        h('div', { class: 'quest-now' }, idea ? `★ ${idea.text}` : t(`moveHow.${this.kind}`)),
        idea?.why ? h('div', { class: 'quest-why' }, idea.why) : null,
        h('button', { class: 'link', onclick: () => this.chooseKind(undefined) }, t('turn.change')));
      if (idea) go = h('button', { class: 'btn-ready quest-go', onclick: () => this.showStep(idea) }, t('adv.show'));
    }
    const face = h('button', {
      class: 'quest-face', title: t('tip.click'), 'aria-label': t('tip.click'),
      onclick: () => this.grosikTip(face),
    }, grosikSvg(ready ? 'happy' : move ? 'wink' : this.kind ? 'talk' : 'think', 48));
    append(this.quest, face, body, go);
  }

  /**
   * In the top bar while castles cannot be taken yet: a shield and until when (children wondered why a castle would not
   * fall), and for one turn after it ends: castles can be taken now.
   */
  private castleNotice(): HTMLElement[] {
    const s = this.state;
    const until = s ? castlesProtectedUntil(this.rules, s) : 0;
    if (!s || until <= 0 || s.finished) return [];
    if (castlesProtectedNow(this.rules, s)) {
      return [h('span', { class: 'mini castles-note', role: 'note', title: t('castles.protectedWhy', { lastTurn: until }) },
        '🛡️', h('b', {}, t('castles.protected', { lastTurn: until })))];
    }
    if (s.turn === until + 1) {
      return [h('span', { class: 'mini castles-note open', role: 'note', title: t('castles.openWhy') }, '⚔️', h('b', {}, t('castles.open')))];
    }
    return [];
  }

  /** Clicking Grosik: he pipes up with a piece of advice in a speech bubble, like an old desktop helper. */
  private grosikTip(face: HTMLElement): void {
    const s = this.state;
    const me = this.me();
    if (!s || !me) return;
    this.quest.querySelector('.grosik-pop')?.remove();
    const b = this.rules.balance;
    const upkeep = s.units.filter((u) => u.owner === me.id)
      .reduce((sum, u) => sum + (this.rules.units.find((x) => x.type === u.type)?.upkeep ?? 0), 0);
    const tips: string[] = [];
    if (s.turn <= (b.peaceTurns ?? 5)) tips.push(t('tip.peace', { n: (b.peaceTurns ?? 5) + 1 }));
    else if (castlesProtectedNow(this.rules, s)) tips.push(t('tip.castles', { n: castlesProtectedUntil(this.rules, s) }));
    if ((me.food ?? 0) < 20) tips.push(t('tip.hungry'));
    if (me.mood === 'SAD') tips.push(t('tip.sad'));
    if ((me.happinessLines ?? []).some((l) => l.key === 'happy.army' && l.points < 0)) tips.push(t('tip.army'));
    if ((me.gold ?? 0) >= 150) tips.push(t('tip.rich'));
    if (upkeep >= 6) tips.push(t('tip.upkeep', { n: upkeep }));
    tips.push(t('tip.default'), t('tip.joke1'), t('tip.joke2'));
    this.tipNo = (this.tipNo + 1) % tips.length;
    const close = () => pop.remove();
    const pop = h('div', { class: 'grosik-pop', role: 'status' },
      h('b', {}, `${t('tip.name')}: `), tips[this.tipNo],
      h('button', { class: 'x', 'aria-label': t('tip.close'), onclick: close }, '×'));
    face.after(pop);
    window.setTimeout(close, 9000);
  }

  /** The four kinds of move as big buttons; the one Grosik would pick has a star. */
  private kindPicker(small = false): HTMLElement {
    const best = this.steps[0]?.move;
    return h('div', { class: `kinds${small ? ' small' : ''}` }, ...KINDS.map((k) => h('button', {
      class: `kind-btn${k === best ? ' suggested' : ''}`, 'data-kind': k, disabled: this.amReady(),
      title: `${t(`move.${k}`)}: ${t(`moveSub.${k}`)}`,
      onclick: () => this.chooseKind(k),
    },
    h('span', { class: 'kind-icon', 'aria-hidden': 'true' }, kindIcon(k, small ? 24 : 40)),
    h('span', { class: 'kind-name' }, t(`move.${k}`)),
    small ? null : h('span', { class: 'kind-sub' }, t(`moveSub.${k}`)),
    k === best ? h('span', { class: 'kind-star' }, small ? '★' : t('turn.advised')) : null)));
  }

  /** The "Your move" tab: what to do for the chosen kind of move; economy and diplomacy are chosen right here. */
  private moveView(): HTMLElement {
    const k = this.kind;
    if (!k) return h('p', { class: 'muted small' }, t('turn.pick'));
    const box = h('div', { class: 'col gap' },
      h('div', { class: 'row spread' },
        h('span', { class: 'title with-icon' }, kindIcon(k, 26), t(`move.${k}`)),
        h('button', { class: 'btn small', disabled: this.amReady(), onclick: () => this.chooseKind(undefined) }, t('turn.change'))));
    if (k === 'ECONOMY') box.append(this.marketView());
    else if (k === 'DIPLOMACY') box.append(this.diplomacyView());
    else box.append(h('p', { class: 'muted small' }, t(`moveHow.${k}`)));
    return box;
  }

  /** For a field or a stranger's place: there is nothing to do here, and a way to what can be done. */
  private nothingHere(): HTMLElement {
    const idea = this.idea();
    const move = moveOf(this.draft);
    return h('div', { class: 'nothing' },
      h('p', { class: 'small' }, `${t('sel.nothingHere')} ${t('game.clickMap')}`),
      this.amReady() ? null : h('button', {
        class: 'btn-ready small-ready',
        onclick: () => {
          if (move) this.endTurnNow();
          else if (idea) this.showStep(idea);
          else this.closeSheet();
        },
      }, move ? t('game.endTurn') : t('sel.whatNow')));
  }

  /** Offers and broken treaties for this kingdom, answered before the move. */
  private introNews(): { offers: ProposalView[]; wars: ChronicleEvent[] } {
    const s = this.state!;
    const me = s.me;
    return {
      offers: s.proposals.filter((p) => p.to === me),
      wars: (s.report?.events ?? []).filter((e) => e.key === 'chronicle.treatyBroken' && e.params.with === me && e.params.type !== 'TRADE'),
    };
  }

  /**
   * The start of a turn, when another king asked us something: an offer of a treaty to accept or decline,
   * or news that someone broke a treaty with us (they may attack soon). Answering is free; then the child picks a move.
   */
  private showIntro(): void {
    const s = this.state;
    if (!s || !this.me() || s.finished || this.amReady() || this.intro || this.introTurn === s.turn) return;
    const { offers, wars } = this.introNews();
    if (!offers.length && !wars.length) return;
    this.introTurn = s.turn;
    const card = h('div', { class: 'tut-card middle summary intro' });
    this.intro = h('div', { class: 'tut dim', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('intro.title') }, card);
    const close = () => {
      this.intro?.remove();
      this.intro = undefined;
      this.render();
      this.quest.querySelector<HTMLElement>('.kind-btn')?.focus();
    };
    const draw = () => {
      const answerOf = (p: ProposalView) => this.draft.find((o) =>
        (o.order === 'acceptTreaty' || o.order === 'rejectTreaty') && o.from === p.from && o.type === p.type)?.order;
      const answer = (p: ProposalView, yes: boolean) => {
        this.setOrder((o) => (o.order === 'acceptTreaty' || o.order === 'rejectTreaty') && o.from === p.from && o.type === p.type,
          { order: yes ? 'acceptTreaty' : 'rejectTreaty', from: p.from, type: p.type });
        draw();
      };
      const all = offers.every((p) => answerOf(p));
      card.replaceChildren();
      append(card,
        h('div', { class: 'title' }, t('intro.title')),
        offers.length ? h('p', { class: 'small' }, t('intro.text')) : null,
        ...wars.map((e) => h('div', { class: 'intro-item war' },
          h('p', { class: 'with-icon' }, icon('army', 22), t('intro.war', {
            by: kingdomName(String(e.params.by)), type: t(`t.${String(e.params.type)}`), turn: Number(e.params.lastTurn) + 1,
          })))),
        ...offers.map((p) => {
          const given = answerOf(p);
          if (p.type === 'SURRENDER') {
            const b = this.rules.balance;
            return h('div', { class: 'intro-item war' },
              h('p', { class: 'with-icon' }, icon('flag', 22), t('intro.surrender', { from: kingdomName(p.from) })),
              h('p', { class: 'small' }, t('intro.surrenderYes', { price: b.freedomPrice ?? 150 })),
              h('p', { class: 'small' }, t('intro.surrenderNo', { loot: b.vassalLootPercent ?? 50, tribute: b.vassalTribute ?? 10 })),
              h('div', { class: 'row wrap' },
                h('button', { class: `option slim${given === 'acceptTreaty' ? ' chosen' : ''}`, onclick: () => answer(p, true) },
                  `${given === 'acceptTreaty' ? '✔ ' : ''}${t('intro.giveUp')}`),
                h('button', { class: `option slim${given === 'rejectTreaty' ? ' chosen' : ''}`, onclick: () => answer(p, false) },
                  `${given === 'rejectTreaty' ? '✔ ' : ''}${t('intro.fight')}`)));
          }
          return h('div', { class: 'intro-item' },
            h('p', { class: 'with-icon' }, icon('diplomacy', 22), t('intro.offer', { from: kingdomName(p.from), type: t(`t.${p.type}`) })),
            h('div', { class: 'row wrap' },
              h('button', { class: `option slim${given === 'acceptTreaty' ? ' chosen' : ''}`, onclick: () => answer(p, true) },
                `${given === 'acceptTreaty' ? '✔ ' : ''}${t('intro.yes')}`),
              h('button', { class: `option slim${given === 'rejectTreaty' ? ' chosen' : ''}`, onclick: () => answer(p, false) },
                `${given === 'rejectTreaty' ? '✔ ' : ''}${t('intro.no')}`)));
        }),
        all ? null : h('p', { class: 'small muted-dark' }, t('intro.answerAll')),
        h('button', { class: 'btn-ready', disabled: !all, onclick: close }, offers.length ? t('intro.go') : t('intro.ok')));
    };
    draw();
    document.body.append(this.intro);
    this.intro.querySelector<HTMLElement>('button')?.focus();
  }

  private setPanel(open: boolean): void {
    this.panelOpen = open;
    savePref('kc.panelOpen', open);
    this.renderPanel();
  }

  private openPanel(): void {
    if (!this.panelOpen) this.setPanel(true);
  }

  /** The folded panel: a narrow strip with the most important things as icons; any of them opens the panel. */
  private panelStrip(me: KingdomView): HTMLElement {
    const s = this.state!;
    const open = () => this.setPanel(true);
    const ready = this.amReady();
    const item = (label: string, ...kids: (Node | string)[]) =>
      h('button', { class: 'strip-item', title: label, 'aria-label': label, onclick: open }, ...kids);
    return h('div', { class: 'strip' },
      h('button', { class: 'btn small strip-open', title: t('panel.expand'), 'aria-label': t('panel.expand'), onclick: open }, '«'),
      item(kingdomName(me.id), h('span', { class: 'chip-avatar', style: `border-color:${me.color}` }, avatarSvg(me.avatar, 36))),
      item(t('w.gold'), icon('gold', 26), h('b', { class: 'gold' }, String(me.gold ?? 0))),
      item(t('w.food'), icon('food', 26), h('b', {}, String(me.food ?? 0))),
      item(`${t('w.mood')}: ${t(`mood.${me.mood}`)}`, moodFace(me.mood),
        ...(me.happiness !== undefined ? [h('b', {}, signed(me.happiness))] : [])),
      item(t('w.ledger'), icon('ledger', 26)),
      item(t('w.chronicle'), icon('chronicle', 26)),
      h('span', { class: 'spacer' }),
      s.finished ? null : h('button', {
        class: `btn-ready strip-end${ready ? ' waiting' : ''}`, title: ready ? t('game.notReady') : t('game.endTurn'),
        'aria-label': ready ? t('game.notReady') : t('game.endTurn'), onclick: () => this.conn.ready(!ready),
      }, ready ? '⏸' : '▶'));
  }

  private endTurnNow(): void {
    if (!this.amReady()) this.conn.ready(true);
  }

  /** The goal in one line, the child's place among the seven kings, and how to win (folded). */
  private goal(): HTMLElement {
    const s = this.state!;
    const me = this.me()!;
    const b = this.rules.balance;
    const ranking = [...s.kingdoms].sort((a, c) => c.prestige - a.prestige);
    const rank = placeOf(me.prestige, ranking.map((k) => k.prestige));
    const left = Math.max(0, s.maxTurns - s.turn + 1);
    return h('details', { class: 'goal' },
      h('summary', {},
        h('span', { class: 'goal-title with-icon' }, icon('trophy', 18), t('goal.title')),
        h('span', { class: 'goal-text' }, t('goal.text', { left }), ' ', h('b', {}, t('goal.rank', { rank, all: s.kingdoms.length }))),
        h('span', { class: 'goal-how' }, t('goal.how'))),
      h('ul', {},
        h('li', {}, t('goal.way1', { goldPer: b.prestigeGoldPer ?? 20 })),
        h('li', {}, t('goal.way2', { palace: b.prestigePalace ?? 100 })),
        h('li', {}, t('goal.war', { vassal: b.prestigePerVassal ?? 30, conquest: b.prestigePerConquest ?? 15 })),
        // living in an empire (rules version 10): only in games that count the land
        me.fields != null && b.empireFields ? h('li', {}, t('goal.empire', {
          big: b.bigKingdomFields, bigPrestige: b.prestigeBigKingdom, bigHappy: b.happyBigKingdom,
          empire: b.empireFields, empirePrestige: b.prestigeEmpire, empireHappy: b.happyEmpire, fields: me.fields,
        })) : null,
        h('li', {}, t('goal.way3', { castles: b.militaryWinKingdoms ?? 4 }))),
      h('ol', { class: 'ranking light' }, ...ranking.map((k) => h('li', { class: k.id === me.id ? 'me-row' : '' },
        h('span', { class: 'dot', style: `background:${k.color}` }), `${kingdomName(k.id)} – ${k.prestige}${palaceMark(k, this.rules.balance.palaceInstallments)}`))));
  }

  /** While the clock waits for the turn summary: "⏳ read 1 of 3" (or just "⏳ waiting" for a child playing alone). */
  private summaryWaitText(): string {
    const s = this.state!;
    const players = s.kingdoms.filter((k) => k.controller === 'HUMAN' && !k.autopilot);
    const read = players.filter((k) => s.summaryRead?.includes(k.id)).length;
    return this.solo() ? `⏳ ${t('sumWait.short')}` : `⏳ ${t('sumWait.count', { n: read, all: players.length })}`;
  }

  /** After a turn: gold and food before and after, where the gold went, and what happened to the child's kingdom. */
  private showSummary(old: { gold: number; food: number }, prestigeBefore?: Record<string, number>): void {
    const s = this.state!;
    const me = this.me()!;
    const r = s.report;
    this.summary?.remove();
    const close = () => {
      this.summary?.remove();
      this.summary = undefined;
      // most children closing it starts the new turn's clock for everyone
      if (this.state?.waitingForSummary) this.conn.summaryRead();
      this.backToMap();
      window.removeEventListener('keydown', onKey);
      this.showIntro();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') close();
    };
    const change = (label: Key, before: number, after: number) => {
      const d = after - before;
      return h('div', { class: 'sum-row' }, h('span', { class: 'label dark' }, word(label)),
        h('span', { class: 'big-num' }, `${before} → ${after}`),
        h('span', { class: d >= 0 ? 'good-dark' : 'bad' }, signed(d)));
    };
    const mineIds = new Set([me.id]);
    // someone building the Great Palace or close to the economic win: every child must see it, first
    const palace = (r?.events ?? []).filter((e) => PALACE_NEWS.has(e.key));
    // my castle taken, or a castle taken by me: say plainly what being an overlord or a vassal means
    const vassal = vassalNews(r?.events ?? [], me.id, this.rules.balance);
    const aboutMe = (r?.events ?? []).filter((e) => !PALACE_NEWS.has(e.key) && (e.visibleTo.includes(me.id)
      || Object.values(e.params).some((v) => typeof v === 'string' && mineIds.has(v))
      || e.key.startsWith('event.')));
    const next = h('button', { class: 'btn-ready', onclick: close }, t('sum.next', { n: s.turn }));
    this.summary = h('div', { class: 'tut dim', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('sum.title', { n: r?.turn ?? s.turn - 1 }) },
      h('div', { class: 'tut-card middle summary' },
        h('div', { class: 'title' }, t('sum.title', { n: r?.turn ?? s.turn - 1 })),
        this.raceView(me.id, prestigeBefore),
        change('w.gold', old.gold, me.gold ?? 0),
        change('w.food', old.food, me.food ?? 0),
        r && r.ledger.length ? h('details', { class: 'sum-money' }, h('summary', {}, t('sum.money')),
          h('table', { class: 'ledger' }, ...r.ledger.map((l) => h('tr', {}, h('td', {}, ledgerText(l)),
            h('td', { class: l.gold >= 0 ? 'num good-dark' : 'num bad' }, signed(l.gold)))))) : null,
        palace.length ? h('ul', { class: 'sum-events sum-palace' }, ...palace.map((e) => h('li', { class: 'with-icon' }, icon('build', 22), eventText(e)))) : null,
        ...vassal.map((v) => h('div', { class: `sum-vassal${v.won ? ' won' : ' lost'}` },
          h('div', { class: 'sum-vassal-title' }, v.lines[0]),
          h('ul', {}, ...v.lines.slice(1).map((l) => h('li', {}, l))))),
        h('div', { class: 'label dark' }, t('sum.happened')),
        aboutMe.length
          ? h('ul', { class: 'sum-events' }, ...aboutMe.slice(0, 6).map((e) => h('li', {}, eventText(e, { short: true }))))
          : h('p', { class: 'small' }, t('sum.nothing')),
        h('p', { class: 'small muted-dark' }, t('sum.more')),
        s.waitingForSummary ? h('p', { class: 'small sum-clock' }, t(this.solo() ? 'sumWait.solo' : 'sumWait.text', { n: s.turn, s: SUMMARY_WAIT_SECONDS })) : null,
        next));
    document.body.append(this.summary);
    window.addEventListener('keydown', onKey);
    next.focus();
  }

  /**
   * The race for the crown on the new-turn card: the child's place, what changed since the last turn, the first
   * three kingdoms (and the child's own row when further down), and how much prestige the next place up needs.
   */
  private raceView(me: string, before?: Record<string, number>): HTMLElement | null {
    const s = this.state!;
    const all = standings(s.kingdoms, before);
    const view = race(all, me);
    if (!view) return null;
    const byId = new Map(s.kingdoms.map((k) => [k.id, k]));
    const left = Math.max(0, s.maxTurns - s.turn + 1);
    const moved = view.me.moved ?? 0;
    const row = (st: typeof view.me) => {
      const k = byId.get(st.id)!;
      const mine = st.id === me;
      return h('li', { class: mine ? 'me-row' : '' },
        h('span', { class: 'race-place' }, `${st.rank}.`),
        h('span', { class: 'dot', style: `background:${k.color}` }),
        h('span', { class: 'race-name' }, kingdomName(k.id), mine ? ` (${t('race.you')})` : '', palaceMark(k, this.rules.balance.palaceInstallments)),
        h('b', { class: 'race-points' }, String(st.prestige)),
        h('span', { class: `race-gain ${(st.gain ?? 0) > 0 ? 'good-dark' : (st.gain ?? 0) < 0 ? 'bad' : 'muted-dark'}` },
          st.gain === undefined ? '' : signed(st.gain)));
    };
    const hint = view.me.rank === 1
      ? (view.tie ? t('race.tieFirst') : view.lead > 0 ? t('race.lead', { n: view.lead }) : '')
      : t('race.toNext', { n: view.toNext });
    return h('div', { class: 'sum-race', role: 'group', 'aria-label': t('race.title') },
      h('div', { class: 'race-head' },
        h('span', { class: 'race-title with-icon' }, icon('trophy', 22), t('race.title')),
        h('span', { class: 'small muted-dark' }, t('race.left', { left }))),
      h('div', { class: 'race-me' },
        h('b', {}, t('race.place', { rank: view.me.rank, all: s.kingdoms.length })),
        moved > 0 ? h('span', { class: 'race-move good-dark' }, ` ▲ ${t('race.up', { n: moved })}`) : null,
        moved < 0 ? h('span', { class: 'race-move bad' }, ` ▼ ${t('race.down', { n: -moved })}`) : null),
      h('ol', { class: 'race-list' }, ...view.rows.slice(0, view.gap ? -1 : undefined).map(row),
        ...(view.gap ? [h('li', { class: 'race-gap', 'aria-hidden': 'true' }, '…'), row(view.me)] : [])),
      hint ? h('p', { class: 'small race-hint' }, hint) : null);
  }

  /** While the game is frozen: a card over everything that says who froze it, with the button to carry on. */
  private showFrozen(): void {
    const s = this.state;
    if (!s?.paused || s.finished) {
      this.frozen?.remove();
      this.frozen = undefined;
      return;
    }
    const by = s.pausedBy === 'auto' ? t('pause.byNobody')
      : s.pausedBy === 'host' ? t('pause.byHost')
        : s.pausedBy ? t('pause.byKingdom', { name: kingdomName(s.pausedBy) }) : '';
    const resume = h('button', { class: 'btn-ready', onclick: () => this.conn.pause(false) }, t('pause.resume'));
    this.frozen?.remove();
    this.frozen = h('div', { class: 'tut dim frozen', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('pause.title') },
      h('div', { class: 'tut-card middle' },
        h('div', { class: 'title' }, t('pause.title')),
        by ? h('p', {}, by) : null,
        h('p', { class: 'small' }, t('pause.text')),
        // no "Leave" here: leaving forgets this device's seat, and after a break the child wants to come back to it
        h('div', { class: 'tut-buttons' }, resume)));
    // appended last, so it stays above a turn summary or the offers card
    document.body.append(this.frozen);
    resume.focus();
  }

  private readyBox(): HTMLElement {
    const s = this.state!;
    const humans = s.kingdoms.filter((k) => k.controller === 'HUMAN' && !k.autopilot);
    const readyCount = humans.filter((k) => s.ready.includes(k.id)).length;
    const ready = this.amReady();
    const box = h('div', { class: 'ready-box' });
    if (s.finished) return box;
    const solo = this.solo();
    const moved = !!moveOf(this.draft);
    box.append(h('button', {
      class: `btn-ready${ready ? ' waiting' : ''}${!ready && moved ? ' suggested' : ''}`,
      onclick: () => this.conn.ready(!ready),
    }, ready ? t('game.notReady') : solo ? t('game.endTurn') : word('w.ready'),
    solo ? null : h('span', { class: 'small' }, ` (${t('game.readyCount', { n: readyCount, all: humans.length })})`)));
    if (!solo && s.endWhenMostDone) {
      box.append(h('p', { class: 'small muted most-done', 'aria-live': 'polite' },
        t(s.shortened ? 'game.mostDoneShortened' : 'game.mostDoneHint')));
    }
    // alone against the computer, "End turn" already ends it: a second button would only confuse
    if (this.host && !solo) box.append(h('button', { class: 'btn', onclick: () => this.conn.endTurn() }, t('game.hostEnd')));
    return box;
  }

  private spectator(): HTMLElement {
    const s = this.state!;
    const ranking = [...s.kingdoms].sort((a, b) => b.prestige - a.prestige);
    const humans = s.kingdoms.filter((k) => k.controller === 'HUMAN' && !k.autopilot);
    return h('div', { class: 'col gap' },
      h('div', { class: 'title' }, t('game.code', { code: s.code })),
      h('p', { class: 'muted' }, t('game.spectator')),
      h('ol', { class: 'ranking light' }, ...ranking.map((k) => h('li', {},
        h('span', { class: 'dot', style: `background:${k.color}` }),
        `${kingdomName(k.id)} (${playerLabel(k)}) – ${k.prestige}${palaceMark(k, this.rules.balance.palaceInstallments)}`,
        s.ready.includes(k.id) ? ' ✔' : ''))),
      h('p', {}, t('game.readyCount', { n: humans.filter((k) => s.ready.includes(k.id)).length, all: humans.length })),
      this.host && !s.finished ? h('button', { class: 'btn-ready', onclick: () => this.conn.endTurn() }, t('game.hostEnd')) : null,
      this.chronicleView(),
      h('button', { class: 'btn', onclick: () => this.onLeave() }, t('game.leave')));
  }

  private gameOver(): HTMLElement {
    const s = this.state!;
    // the goal the game was really played by (an older game keeps its own), as the last turn's chronicle says
    const over = s.report?.events.find((e) => e.key === 'chronicle.gameOver');
    const winGold = Number(over?.params.gold ?? this.rules.balance.economicWinGold ?? 2000);
    return h('div', { class: 'game-over' },
      h('div', { class: 'title with-icon' }, icon('trophy', 34), t('game.over')),
      h('p', {}, t('game.winner', { names: s.winners.map(kingdomName).join(', ') })),
      s.winReason ? h('p', { class: 'small' }, t(`game.win.${s.winReason}`, { gold: winGold })) : null,
      h('p', { class: 'small' }, t('game.overHint')),
      h('button', { class: 'btn-ready small-ready', onclick: () => this.onLeave() }, t('game.playAgain')));
  }
}

// ------------------------------------------------------------------ small pieces

/** Orders that finish what the child was doing with the clicked thing. */
const CLOSES = new Set<Order['order']>(['build', 'buildOnTile', 'recruit', 'move', 'attack', 'foundVillage']);

/** A remembered yes/no for this device (folded bar or panel). */
function pref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function savePref(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* private mode: forgotten on reload */
  }
}

/**
 * Which map to open with. What the child picked with the 2D/3D button wins. With no choice yet: the 3D map
 * where a graphics card draws it, the flat one where the browser would have to draw 3D slowly in software.
 */
function map3dChosen(): boolean {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem('kc.map3d');
  } catch { /* private window */ }
  if (stored === '0') return false;
  const gl = webgl();
  return stored === '1' || stored === 'force' ? gl.any : gl.fast;
}

let canWebgl: { any: boolean; fast: boolean } | undefined;
/**
 * Can this browser draw the 3D map at all (`any`), and with a graphics card (`fast`)? Asked once.
 * Software drawing (test browsers, computers with graphics acceleration off) gets the flat map first,
 * but the 3D button stays, so the child can still try the 3D map.
 */
function webgl(): { any: boolean; fast: boolean } {
  if (canWebgl === undefined) {
    try {
      const c = document.createElement('canvas');
      const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const name = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      canWebgl = { any: !!gl, fast: !!gl && !/swiftshader|llvmpipe|softpipe|software/i.test(name) };
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      canWebgl = { any: false, fast: false };
    }
  }
  return canWebgl;
}

function phone(): boolean {
  return window.matchMedia('(max-width: 900px)').matches;
}

function num(input: HTMLInputElement): number {
  const n = Math.floor(Number(input.value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

function tipText(k: Key): string | null {
  return word(k).dataset.tip ?? null;
}
