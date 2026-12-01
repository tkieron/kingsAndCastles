// The game's own small pictures, drawn in code as vector SVG: the castle logo, the mood faces and the icons
// that stand next to numbers and on buttons. All are our own drawings, so they need no licence from anyone.

const INK = '#3a2413';
const NS = 'http://www.w3.org/2000/svg';

function svgOf(size: number, box: number, body: string, cls: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${box} ${box}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add(cls);
  svg.innerHTML = body;
  return svg;
}

const line = `stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"`;

/** The logo: a little castle with a red roof, blue towers and a gold flag, like the castles on the map. */
export function castleIcon(size = 34): SVGSVGElement {
  const stone = '#f6e7c4';
  const l = `stroke="${INK}" stroke-width="2" stroke-linejoin="round"`;
  return svgOf(size, 64, ''
    + `<path d="M32 8 V2" stroke="${INK}" stroke-width="2"/><path d="M32 2 L42 5 L32 8 Z" fill="#f8c33c" ${l} stroke-width="1.2"/>`
    + `<rect x="6" y="26" width="16" height="32" fill="${stone}" ${l}/><rect x="42" y="26" width="16" height="32" fill="#e3cf9f" ${l}/>`
    + `<path d="M3 27 L14 9 L25 27 Z" fill="#3f7fd0" ${l}/><path d="M39 27 L50 9 L61 27 Z" fill="#3f7fd0" ${l}/>`
    + `<rect x="18" y="36" width="28" height="22" fill="${stone}" ${l}/>`
    + `<path d="M18 36 V31 H23 V34 H28 V31 H36 V34 H41 V31 H46 V36 Z" fill="${stone}" ${l}/>`
    + `<rect x="24" y="20" width="16" height="16" fill="${stone}" ${l}/><path d="M20 21 L32 7 L44 21 Z" fill="#d8433b" ${l}/>`
    + `<path d="M27 58 V49 A5 5 0 0 1 37 49 V58 Z" fill="#7a4420" ${l}/>`
    + `<rect x="30" y="25" width="4" height="6" rx="2" fill="${INK}"/><rect x="12" y="34" width="4" height="6" rx="2" fill="${INK}"/><rect x="48" y="34" width="4" height="6" rx="2" fill="${INK}"/>`
    + `<path d="M3 59 H61" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`, 'logo-castle');
}

/** How the people feel: a round face that smiles, shrugs or frowns. */
export function moodFace(mood: string, size = 24): SVGSVGElement {
  const fill = mood === 'HAPPY' ? '#ffd451' : mood === 'SAD' ? '#9fc3ee' : '#f6c06a';
  const mouth = mood === 'HAPPY' ? '<path d="M9.5 18.5 Q16 26 22.5 18.5 Z" fill="#7a2a1c" stroke="#3a2413" stroke-width="1.4" stroke-linejoin="round"/>'
    : mood === 'SAD' ? `<path d="M10.5 22.5 Q16 17 21.5 22.5" fill="none" ${line} stroke-width="1.8"/><path d="M23 15 q2 3.4 0 4.6 q-2 -1.2 0 -4.6 Z" fill="#5cc8ff"/>`
      : `<path d="M11 21 H21" ${line} stroke-width="1.8"/>`;
  const brows = mood === 'SAD' ? `<path d="M8.5 10.5 L13 9 M23.5 10.5 L19 9" ${line}/>` : '';
  return svgOf(size, 32, `<circle cx="16" cy="16" r="13.5" fill="${fill}" ${line}/>`
    + '<path d="M6.5 11 Q9 5.5 15 4.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>'
    + `<ellipse cx="11.5" cy="13.5" rx="1.9" ry="2.5" fill="${INK}"/><ellipse cx="20.5" cy="13.5" rx="1.9" ry="2.5" fill="${INK}"/>${brows}${mouth}`, 'mood-face');
}

export type IconName = 'gold' | 'food' | 'calendar' | 'trophy' | 'ledger' | 'chronicle' | 'army' | 'build' | 'economy'
| 'diplomacy' | 'house' | 'hammer' | 'flag';

const ICONS: Record<IconName, string> = {
  gold: [23, 17.5, 12].map((y) => `<path d="M5 ${y} v3.4 a11 4.4 0 0 0 22 0 v-3.4" fill="#e09a16" ${line}/><ellipse cx="16" cy="${y}" rx="11" ry="4.4" fill="#ffd451" ${line}/>`).join('')
    + '<path d="M9 11 Q12 8.6 16 8.6" fill="none" stroke="#fff8d0" stroke-width="1.6" stroke-linecap="round"/>',
  food: `<path d="M10.5 21.5 L5.5 26.5" stroke="${INK}" stroke-width="5.4" stroke-linecap="round"/><path d="M10.5 21.5 L5.5 26.5" stroke="#fff3d6" stroke-width="2.8" stroke-linecap="round"/>`
    + `<circle cx="4.4" cy="25" r="2.3" fill="#fff3d6" ${line}/><circle cx="7" cy="27.6" r="2.3" fill="#fff3d6" ${line}/>`
    + `<path d="M9 20 C4 11 13 2 22 5 C30 8 30 19 22 23 C17 25.5 12 24 9 20 Z" fill="#c8643c" ${line}/>`
    + '<path d="M12 12 C13 8 18 6.5 22 8" fill="none" stroke="#f0a070" stroke-width="2" stroke-linecap="round"/>',
  calendar: `<rect x="4" y="6" width="24" height="22" rx="3" fill="#fff8ea" ${line}/><path d="M4 13 V9 a3 3 0 0 1 3 -3 h18 a3 3 0 0 1 3 3 v4 Z" fill="#d8433b" ${line}/>`
    + `<path d="M10 3.5 V9 M22 3.5 V9" ${line} stroke-width="2.2"/>`
    + [0, 1, 2].map((c) => [0, 1].map((r) => `<rect x="${8.5 + c * 5.6}" y="${16 + r * 5}" width="3.4" height="3" rx=".8" fill="${c === 1 && r === 0 ? '#f8c33c' : '#c9b48a'}"/>`).join('')).join(''),
  trophy: `<path d="M8 8 H3.5 Q3.5 16 10 16.5 M24 8 H28.5 Q28.5 16 22 16.5" fill="none" ${line} stroke-width="2"/>`
    + `<path d="M8 4.5 H24 V11 A8 8 0 0 1 8 11 Z" fill="#ffd451" ${line}/><path d="M14 18.5 H18 V23 H14 Z" fill="#e09a16" ${line}/>`
    + `<path d="M9.5 28 V25.5 A2.5 2.5 0 0 1 12 23 H20 A2.5 2.5 0 0 1 22.5 25.5 V28 Z" fill="#7a4420" ${line}/>`
    + '<path d="M11 7 V11.5" stroke="#fff8d0" stroke-width="1.8" stroke-linecap="round"/><path d="M16 8 l1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3 Z" fill="#fff3b0"/>',
  ledger: `<path d="M6 5 H23 A3 3 0 0 1 26 8 V27 H9 A3 3 0 0 1 6 24 Z" fill="#8a4f28" ${line}/><path d="M9 27 A3 3 0 0 1 9 21 H26 V27 Z" fill="#fff3d6" ${line}/>`
    + `<circle cx="16" cy="12.5" r="4.6" fill="#ffd451" ${line}/><path d="M16 10.5 V14.5 M14.4 12.5 H17.6" stroke="#b9770e" stroke-width="1.3" stroke-linecap="round"/>`,
  chronicle: `<path d="M8 6 H24 V25 H8 Z" fill="#f5e6bd" ${line}/><rect x="5" y="3.5" width="22" height="5" rx="2.5" fill="#e3cf9f" ${line}/><rect x="5" y="23.5" width="22" height="5" rx="2.5" fill="#e3cf9f" ${line}/>`
    + '<path d="M11.5 12 H20.5 M11.5 15.5 H20.5 M11.5 19 H17" stroke="#8a6a3a" stroke-width="1.5" stroke-linecap="round"/><circle cx="21" cy="20" r="2.4" fill="#c2211c"/>',
  army: ['', ' transform="matrix(-1 0 0 1 32 0)"'].map((flip) => `<g${flip}><path d="M24.5 3.5 L27.5 4.5 L28.5 7.5 L13 23 L9 19 Z" fill="#e8edf2" ${line}/>`
    + `<path d="M26 6 L11.5 20.5" stroke="#aab6c2" stroke-width="1.2"/><path d="M6.5 16.5 L15.5 25.5" ${line} stroke="#b9770e" stroke-width="3.4"/>`
    + `<path d="M10 22 L5.5 26.5" ${line} stroke="#7a4420" stroke-width="3.4"/><circle cx="4.8" cy="27.2" r="2" fill="#f8c33c" ${line}/></g>`).join(''),
  build: `<rect x="8" y="12" width="16" height="16" fill="#f6e7c4" ${line}/><path d="M6 12 V6 H10.5 V9 H13.8 V6 H18.2 V9 H21.5 V6 H26 V12 Z" fill="#e3cf9f" ${line}/>`
    + `<path d="M13 28 V21.5 A3 3 0 0 1 19 21.5 V28 Z" fill="#7a4420" ${line}/><rect x="14.6" y="14" width="2.8" height="4" rx="1.4" fill="${INK}"/>`
    + `<path d="M4 28.5 H28" ${line} stroke-width="1.8"/>`,
  economy: `<path d="M12 9 C4 14 3 28 16 28 C29 28 28 14 20 9 Z" fill="#b9773a" ${line}/><path d="M11 5 H21 L19.5 9.5 H12.5 Z" fill="#8a4f28" ${line}/>`
    + `<path d="M10.5 9.5 H21.5" ${line} stroke="#f8c33c" stroke-width="2.4"/><circle cx="16" cy="19" r="5" fill="#ffd451" ${line}/>`
    + '<path d="M16 16.6 V21.4 M14.2 19 H17.8" stroke="#b9770e" stroke-width="1.4" stroke-linecap="round"/>',
  diplomacy: `<path d="M1.5 11 L8 8.5 L11.5 19 L5 22 Z" fill="#3f7fd0" ${line}/><path d="M30.5 11 L24 8.5 L20.5 19 L27 22 Z" fill="#d8433b" ${line}/>`
    + `<path d="M8.6 10.5 L15 9.5 C19 9.5 22.5 12 23.4 15 L21 20 C18 23.5 13.5 22 11.2 18.6 Z" fill="#f6cfa4" ${line}/>`
    + `<path d="M23.4 10.4 L18 10.4 C15 11 13 13 12.6 15.2 C14 16.6 16.2 16 17.6 14.4 L21.4 18.6" fill="#eab887" ${line}/>`
    + `<path d="M14.6 19 L16.4 20.6 M17 17.6 L19 19.6" ${line} stroke-width="1.1"/>`,
  house: `<rect x="7" y="14" width="18" height="13" fill="#f6e7c4" ${line}/><path d="M4 15 L16 4 L28 15 Z" fill="#d8433b" ${line}/>`
    + `<rect x="13.5" y="19" width="5" height="8" fill="#7a4420" ${line}/><rect x="20" y="7" width="3" height="5" fill="#8a4f28" ${line}/>`,
  flag: `<path d="M8 4 V29" ${line} stroke-width="2.4"/><path d="M8 5 C13 2 17 8 26 5 V17 C17 20 13 14 8 17 Z" fill="#fffaf0" ${line}/>`
    + '<path d="M12 7.5 C15 7 17 10 22 9" fill="none" stroke="#d9cdb0" stroke-width="1.4" stroke-linecap="round"/>',
  hammer: `<path d="M9 13 L24 28" ${line} stroke-width="4.6"/><path d="M9 13 L24 28" stroke="#a8683a" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M4 12 L12 4 L19 8 L15 10 L10 15 L8 19 Z" fill="#c3ccd6" ${line}/>`,
};

/** One of the game's own icons, e.g. next to the gold in the top bar. */
export function icon(name: IconName, size = 22): SVGSVGElement {
  return svgOf(size, 32, ICONS[name], 'ico');
}
