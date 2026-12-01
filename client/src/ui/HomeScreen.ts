import { api, ApiError, isLocal, saveSeat, savedSeat, type Seat } from '../api';
import { append, h } from '../dom';
import { getLang, setLang, t, type Lang } from '../i18n';
import { inkOn } from '../game/sprites';
import { defaultKingdomName, kingdomName } from '../game/text';
import { avatarsOf, avatarSvg, type Who } from '../game/avatars';
import type { Controller, Rules } from '../types';
import { COMPUTER_LEVELS, DEFAULT_COMPUTERS, DEFAULT_PLAYERS, MAX_PLAYERS, seatPlan } from '../game/newGame';
import { castleIcon } from './art';
import { grosikSvg } from './grosik';
import { DEFAULT_TURN_SECONDS, longestGameMinutes, TURN_LENGTHS, WARMUP_TURNS } from '../game/turnClock';

/** A line under the turn length and the number of turns: how long the whole game can last at most. */
function gameLength(turnSel: HTMLSelectElement, turnsSel: HTMLSelectElement): HTMLElement {
  const el = h('p', { class: 'small muted', 'aria-live': 'polite' });
  const update = () => {
    const minutes = longestGameMinutes(Number(turnSel.value), Number(turnsSel.value));
    el.textContent = minutes ? t('home.gameLength', { min: minutes, warmup: WARMUP_TURNS }) : t('home.gameLengthNoLimit');
  };
  turnSel.addEventListener('change', update);
  turnsSel.addEventListener('change', update);
  update();
  return el;
}

/** "End the turn when most children are done": on for a new game, the chosen turn length stays as it is. */
function mostDoneField(): { el: HTMLElement; box: HTMLInputElement } {
  const box = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const el = h('label', { class: 'check-row' }, box,
    h('span', { class: 'col' }, t('home.mostDone'), h('span', { class: 'small muted-dark' }, t('home.mostDoneHint'))));
  return { el, box };
}

/** How long a game can be, in turns. The server takes 10 to 90 (older rooms were shorter). */
const TURN_COUNTS = [30, 45, 60, 75, 90];
const DEFAULT_TURNS = 60;

/**
 * Who the child is: their name (needed), boy or girl (needed: Grosik then says "królu" or "królowo"),
 * one of ten pictures of that kind, and their kingdom's name (optional: empty keeps the kingdom's own name).
 * Used on the start screen and in the lobby. check() returns what is still missing, or null.
 */
export function identityFields(realmPlaceholder = ''): {
  el: HTMLElement; name: HTMLInputElement; realm: HTMLInputElement; avatar: () => number; check: () => string | null;
} {
  const name = h('input', {
    class: 'input', maxlength: 20, autocomplete: 'nickname', required: true, 'aria-label': t('home.name'),
  }) as HTMLInputElement;
  name.addEventListener('invalid', () => name.setCustomValidity(t('error.badName')));
  name.addEventListener('input', () => {
    name.setCustomValidity('');
    name.classList.remove('missing');
  });
  const realm = h('input', {
    class: 'input', maxlength: 24, autocomplete: 'off', 'aria-label': t('home.realm'), placeholder: realmPlaceholder,
  }) as HTMLInputElement;
  let who: Who | undefined;
  let chosen: number | undefined;
  const grid = h('div', { class: 'avatar-grid', role: 'radiogroup', 'aria-label': t('home.avatar') });
  const pictures = h('div', { class: 'col', hidden: true }, h('span', { class: 'field-title' }, t('home.avatar')), grid);
  const showPictures = () => {
    const list = avatarsOf(who!);
    if (chosen === undefined || !list.includes(chosen)) chosen = list[Math.floor(Math.random() * list.length)];
    grid.replaceChildren(...list.map((i, n) => h('button', {
      type: 'button', class: `avatar-pick${i === chosen ? ' chosen' : ''}`, role: 'radio',
      'aria-checked': String(i === chosen), 'aria-label': t('home.avatarN', { n: n + 1 }),
      onclick: () => {
        chosen = i;
        showPictures();
      },
    }, avatarSvg(i, 48))));
    pictures.hidden = false;
  };
  const kinds = (['king', 'queen'] as Who[]).map((k) => h('button', {
    type: 'button', class: 'btn who-pick', role: 'radio', 'aria-checked': 'false',
    onclick: () => {
      who = k;
      whoRow.classList.remove('missing');
      kinds.forEach((b, n) => {
        const on = (['king', 'queen'] as Who[])[n] === k;
        b.classList.toggle('chosen', on);
        b.setAttribute('aria-checked', String(on));
      });
      showPictures();
    },
  }, avatarSvg(k === 'king' ? 0 : 10, 28), t(k === 'king' ? 'home.boy' : 'home.girl')));
  const whoRow = h('div', { class: 'row who-row', role: 'radiogroup', 'aria-label': t('home.who') }, ...kinds);
  const el = h('div', { class: 'col gap' },
    h('label', { class: 'col' }, h('span', {}, t('home.name'), h('span', { class: 'need' }, ' *')), name),
    h('div', { class: 'col' }, h('span', { class: 'field-title' }, t('home.who'), h('span', { class: 'need' }, ' *')), whoRow),
    pictures,
    h('label', { class: 'col' }, t('home.realm'), realm, h('span', { class: 'small muted-dark' }, t('home.realmHint'))));
  return {
    el, name, realm,
    avatar: () => chosen ?? 0,
    // marks what is missing (and leaves everything already filled in as it is), then says what it is
    check: () => {
      const noName = !name.value.trim();
      name.classList.toggle('missing', noName);
      whoRow.classList.toggle('missing', !who);
      if (noName) {
        name.focus({ preventScroll: true });
        return t('error.badName');
      }
      if (!who) {
        kinds[0].focus({ preventScroll: true });
        return t('home.whoMissing');
      }
      return null;
    },
  };
}

type View = 'choose' | 'join' | 'new';

/**
 * The picture at the top of the start screen and the waiting room: the land with a castle, the game's name
 * and, when there is something to say, Grosik with a speech bubble. `main` makes the name the page's heading.
 */
export function heroBanner(main: boolean, speech?: string, ...extra: (Node | null)[]): HTMLElement {
  const el = h('header', { class: 'hero' }, h('div', { class: 'hero-inner' },
    h('div', { class: 'hero-title' }, castleIcon(72), h(main ? 'h1' : 'div', { class: 'hero-name' }, t('app.name'))),
    speech ? h('div', { class: 'hero-speech' },
      h('span', { class: 'hero-grosik' }, grosikSvg('happy', 76)), h('p', { class: 'hero-bubble' }, speech)) : null));
  append(el, ...extra);
  return el;
}

/**
 * The new game's seats: how many children play (buttons 1 to 7) and, for every kingdom the computer plays,
 * how strong it is. `fixedPlayers` (the offline version: one child on one device) hides the number of children.
 */
function seatPicker(rules: Rules | null, fixedPlayers?: number): { el: HTMLElement; seats: () => Controller[] } {
  let players = fixedPlayers ?? DEFAULT_PLAYERS;
  const computers = [...DEFAULT_COMPUTERS];
  const kingdoms = rules?.kingdoms ?? [];
  const list = h('div', { class: 'seats' });
  const counts = Array.from({ length: MAX_PLAYERS }, (_, i) => h('button', {
    type: 'button', class: 'btn count-pick', role: 'radio', 'aria-label': t('home.playersN', { n: i + 1 }),
    onclick: () => {
      players = i + 1;
      render();
    },
  }, String(i + 1)));
  const render = () => {
    counts.forEach((b, i) => {
      b.classList.toggle('chosen', i + 1 === players);
      b.setAttribute('aria-checked', String(i + 1 === players));
    });
    list.replaceChildren(...seatPlan(players, computers).map((c, i) => {
      const k = kingdoms[i];
      const name = k ? kingdomName(k.id) : String(i + 1);
      let what: HTMLElement;
      if (c === 'HUMAN') {
        what = h('span', { class: 'seat-who' }, t(fixedPlayers ? 'home.seatYou' : 'home.seatPlayer'));
      } else {
        const sel = h('select', { class: 'input', 'aria-label': `${name}: ${t('home.level')}` },
          ...COMPUTER_LEVELS.map((l) => h('option', { value: l, selected: l === c }, t(`home.lvl.${l}`)))) as HTMLSelectElement;
        sel.addEventListener('change', () => {
          computers[i - players] = sel.value as Controller;
        });
        what = sel;
      }
      return h('div', { class: `row seat-row${c === 'HUMAN' ? ' human' : ''}` },
        h('div', { class: 'badge', style: k ? `background:${k.color};color:${inkOn(k.color)}` : '' }, name.charAt(0)),
        h('span', { class: 'seat-name' }, name), what);
    }));
  };
  render();
  const el = h('div', { class: 'col gap' },
    fixedPlayers ? null : h('div', { class: 'col' },
      h('span', { class: 'field-title' }, t('home.players')),
      h('div', { class: 'row wrap count-row', role: 'radiogroup', 'aria-label': t('home.players') }, ...counts)),
    h('div', { class: 'col' },
      h('span', { class: 'field-title' }, t('home.kingdoms')),
      h('span', { class: 'small muted-dark' }, t(fixedPlayers ? 'home.kingdomsSoloHint' : 'home.kingdomsHint')),
      list));
  return { el, seats: () => seatPlan(players, computers) };
}

/**
 * First screen: what do you want to do? Join a game with a code, or set up a new one (the number of
 * children and how strong each computer kingdom is). A saved seat offers to go back to that game.
 * The offline version has no rooms to join: only a new game against the computer.
 */
export function homeScreen(rules: Rules | null, go: (seat: Seat) => void, relang: () => void): HTMLElement {
  const error = h('p', { class: 'bad', role: 'alert' });
  const fail = (e: unknown) => {
    error.textContent = t(e instanceof ApiError ? e.key : 'error.badRequest');
  };
  const offline = isLocal();
  const kingdoms = rules?.kingdoms ?? [];

  const langs = h('div', { class: 'row lang' }, h('span', { class: 'small muted' }, t('home.language')),
    ...(['en', 'pl'] as Lang[]).map((l) => h('button', {
      class: `btn small${getLang() === l ? ' chosen' : ''}`,
      onclick: () => {
        setLang(l);
        relang();
      },
    }, l === 'en' ? 'English' : 'Polski')));

  // ---------------------------------------------------------- join with a code (server version only)
  const params = new URLSearchParams(location.search);
  const roomFromLink = (params.get('room') ?? '').replace(/\D/g, '').slice(0, 6);
  const code = h('input', {
    class: 'input code', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', placeholder: '123456',
    value: roomFromLink, 'aria-label': t('home.code'),
  });
  const who = identityFields();
  const join = h('form', {
    class: 'card-light col gap',
    onsubmit: async (e: Event) => {
      e.preventDefault();
      error.textContent = '';
      try {
        const c = code.value.replace(/\D/g, '');
        const missing = who.check();
        if (missing) {
          error.textContent = missing;
          error.scrollIntoView({ block: 'center' });
          return;
        }
        const r = await api.join(c, who.name.value, who.realm.value, who.avatar());
        const seat = { code: c, token: r.token };
        saveSeat(seat);
        go(seat);
      } catch (err) {
        fail(err);
      }
    },
  },
  h('h2', {}, t('home.join')),
  h('label', { class: 'col' }, t('home.code'), code),
  who.el,
  h('button', { class: 'btn-ready', type: 'submit' }, t('home.joinButton')));

  // ---------------------------------------------------------- a new game
  // offline: one child against six computer kings, straight into the game; the child gets the first kingdom,
  // so its own name is the one "z urzędu"
  const soloWho = offline ? identityFields(kingdoms[0] ? defaultKingdomName(kingdoms[0].id) : '') : null;
  const turnSel = h('select', { class: 'input', 'aria-label': t('home.turnLength') },
    ...TURN_LENGTHS.map((s) => h('option', { value: s, selected: s === (offline ? 0 : DEFAULT_TURN_SECONDS) },
      s ? t('home.seconds', { n: s }) : t('home.noLimit'))));
  const turnsSel = h('select', { class: 'input', 'aria-label': t('home.turns') },
    ...TURN_COUNTS.map((n) => h('option', { value: n, selected: n === DEFAULT_TURNS }, String(n))));
  const picker = seatPicker(rules, offline ? 1 : undefined);
  const emptySel = h('select', { class: 'input', 'aria-label': t('lobby.emptyLevel') },
    ...COMPUTER_LEVELS.map((l) => h('option', { value: l }, t(`ctl.${l}`))));
  // one child offline: nobody else to wait for, so the option is only for games with a server
  const mostDone = offline ? null : mostDoneField();
  const create = h('form', {
    class: 'card-light col gap new-game',
    onsubmit: async (e: Event) => {
      e.preventDefault();
      error.textContent = '';
      const missing = soloWho?.check();
      if (missing) {
        error.textContent = missing;
        error.scrollIntoView({ block: 'center' });
        return;
      }
      try {
        const r = await api.create({
          turnSeconds: Number(turnSel.value),
          maxTurns: Number(turnsSel.value),
          seats: picker.seats(),
          emptySeatLevel: emptySel.value as Controller,
          ...(mostDone ? { endWhenMostDone: mostDone.box.checked } : {}),
        });
        if (soloWho) {
          const joined = await api.join(r.code, soloWho.name.value, soloWho.realm.value, soloWho.avatar());
          await api.start(r.code, r.hostToken);
          const seat = { code: r.code, hostToken: r.hostToken, token: joined.token };
          saveSeat(seat);
          go(seat);
          return;
        }
        const seat = { code: r.code, hostToken: r.hostToken };
        saveSeat(seat);
        go(seat);
      } catch (err) {
        fail(err);
      }
    },
  },
  h('h2', {}, t(offline ? 'home.solo' : 'home.create')),
  soloWho?.el,
  h('div', { class: 'row wrap' }, h('label', { class: 'col' }, t('home.turnLength'), turnSel), h('label', { class: 'col' }, t('home.turns'), turnsSel)),
  gameLength(turnSel, turnsSel),
  mostDone?.el,
  picker.el,
  offline ? null : h('label', { class: 'col' }, t('lobby.emptyLevel'), emptySel),
  h('button', { class: 'btn-ready', type: 'submit' }, t(offline ? 'home.soloButton' : 'home.createButton')));

  // ---------------------------------------------------------- what do you want to do?
  const saved = savedSeat();
  const body = h('div', { class: 'col gap' });
  const back = () => h('button', { class: 'btn small back', type: 'button', onclick: () => show('choose') }, t('home.back'));
  const choice = (view: View, icon: Node, title: string, hint: string) => h('button', {
    class: `choice choice-${view}`, type: 'button', onclick: () => show(view),
  }, h('span', { class: 'choice-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'choice-title' }, title),
  h('span', { class: 'choice-hint' }, hint));
  const show = (view: View) => {
    error.textContent = '';
    // a form needs the room: the picture folds to a strip with the game's name
    banner.classList.toggle('compact', view !== 'choose');
    if (view === 'choose') {
      body.replaceChildren();
      append(body,
        offline ? h('p', { class: 'small muted center' }, t('home.offline')) : null,
        saved ? h('button', { class: 'btn-ready', onclick: () => go(saved) }, t('home.continue', { code: saved.code })) : null,
        h('h2', { class: 'choose-title' }, t('home.choose')),
        h('div', { class: 'home-choices' },
          choice('new', castleIcon(84), t('home.newGame'), t(offline ? 'home.newGameSoloHint' : 'home.newGameHint')),
          offline ? null : choice('join', h('span', { class: 'choice-faces' }, avatarSvg(0, 56), avatarSvg(10, 56), avatarSvg(3, 56)),
            t('home.join'), t('home.joinHint'))),
        error);
      return;
    }
    body.replaceChildren(back(), error, view === 'join' ? join : create);
    (view === 'join' ? (code.value ? who.name : code) : (soloWho?.name ?? turnSel)).focus({ preventScroll: true });
  };
  const banner = heroBanner(true, t('home.tagline'), langs);
  // a link with ?room=123456 (from the lobby or a QR code) opens "Join a game" with the code filled in
  show(roomFromLink && !offline ? 'join' : 'choose');

  return h('div', { class: 'home' }, banner, h('div', { class: 'home-inner' }, body));
}
