// Portraits a child can pick on the start screen: ten young kings and ten young queens
// (about 20 to 40 years old). Drawn in code as vector pictures (our own drawings), sharp at every size.

/** 10 kings (0-9) and 10 queens (10-19). */
export const AVATAR_COUNT = 20;
export const AVATARS_PER_KIND = 10;

export type Who = 'king' | 'queen';

/** The pictures for a boy (kings) or a girl (queens). */
export function avatarsOf(who: Who): number[] {
  const first = who === 'king' ? 0 : AVATARS_PER_KIND;
  return Array.from({ length: AVATARS_PER_KIND }, (_, i) => first + i);
}

type Hair = 'short' | 'long' | 'bun' | 'braids' | 'curly' | 'bob' | 'shoulder';
type Beard = 'none' | 'moustache' | 'short' | 'full';
type Hat = 'crown' | 'tiara' | 'circlet';

interface Look {
  /** 'king' or 'queen': used for the greeting ("królu" / "królowo") */
  who: 'king' | 'queen';
  skin: string;
  hair: string;
  style: Hair;
  beard: Beard;
  hat: Hat;
  cloth: string;
  bg: string;
}

const SKIN = { fair: '#f6d3b3', light: '#eabf96', tan: '#c98e5f', brown: '#9a6440', dark: '#6e4429' };

const LOOKS: Look[] = [
  // kings and princes (0-9)
  { who: 'king', skin: SKIN.fair, hair: '#6b3e1f', style: 'short', beard: 'none', hat: 'crown', cloth: '#c0392b', bg: '#f3c9a0' },
  { who: 'king', skin: SKIN.brown, hair: '#1d1716', style: 'short', beard: 'short', hat: 'crown', cloth: '#2f8a4a', bg: '#c6eac0' },
  { who: 'king', skin: SKIN.light, hair: '#e7c35a', style: 'short', beard: 'moustache', hat: 'crown', cloth: '#1f5fa8', bg: '#c4e2f7' },
  { who: 'king', skin: SKIN.fair, hair: '#b5481c', style: 'short', beard: 'full', hat: 'crown', cloth: '#6a2d8f', bg: '#d9c6ec' },
  { who: 'king', skin: SKIN.tan, hair: '#3b2414', style: 'shoulder', beard: 'none', hat: 'circlet', cloth: '#a3203a', bg: '#f6c3cc' },
  { who: 'king', skin: SKIN.dark, hair: '#1d1716', style: 'curly', beard: 'none', hat: 'circlet', cloth: '#d97a12', bg: '#ffe0a8' },
  { who: 'king', skin: SKIN.light, hair: '#1d1716', style: 'short', beard: 'short', hat: 'circlet', cloth: '#17867a', bg: '#bdebe4' },
  { who: 'king', skin: SKIN.fair, hair: '#f2cf5b', style: 'shoulder', beard: 'none', hat: 'crown', cloth: '#23397a', bg: '#c9d2f5' },
  { who: 'king', skin: SKIN.tan, hair: '#6b3e1f', style: 'short', beard: 'full', hat: 'circlet', cloth: '#3f6b1e', bg: '#d4efc0' },
  { who: 'king', skin: SKIN.brown, hair: '#2a1a12', style: 'short', beard: 'moustache', hat: 'crown', cloth: '#7a1f2b', bg: '#f3d0c0' },
  // queens and princesses (10-19)
  { who: 'queen', skin: SKIN.fair, hair: '#f2cf5b', style: 'long', beard: 'none', hat: 'tiara', cloth: '#2f6fd0', bg: '#bfd8ff' },
  { who: 'queen', skin: SKIN.light, hair: '#c4521f', style: 'braids', beard: 'none', hat: 'circlet', cloth: '#7d3fb0', bg: '#e2c9f5' },
  { who: 'queen', skin: SKIN.tan, hair: '#1d1716', style: 'bun', beard: 'none', hat: 'tiara', cloth: '#d97a12', bg: '#ffe0a8' },
  { who: 'queen', skin: SKIN.dark, hair: '#2a1a12', style: 'curly', beard: 'none', hat: 'crown', cloth: '#17867a', bg: '#bdebe4' },
  { who: 'queen', skin: SKIN.fair, hair: '#ece6d8', style: 'bob', beard: 'none', hat: 'crown', cloth: '#3f8d2e', bg: '#d4efc0' },
  { who: 'queen', skin: SKIN.brown, hair: '#1d1716', style: 'long', beard: 'none', hat: 'crown', cloth: '#c0392b', bg: '#f3c9a0' },
  { who: 'queen', skin: SKIN.light, hair: '#6b3e1f', style: 'braids', beard: 'none', hat: 'tiara', cloth: '#d4547e', bg: '#f8cfe0' },
  { who: 'queen', skin: SKIN.fair, hair: '#b5481c', style: 'long', beard: 'none', hat: 'circlet', cloth: '#2f8a4a', bg: '#c6eac0' },
  { who: 'queen', skin: SKIN.tan, hair: '#3b2414', style: 'bob', beard: 'none', hat: 'tiara', cloth: '#6a2d8f', bg: '#d9c6ec' },
  { who: 'queen', skin: SKIN.dark, hair: '#1d1716', style: 'bun', beard: 'none', hat: 'crown', cloth: '#b57d14', bg: '#fff0b8' },
];

const INK = '#3a2413';
const GOLD = '#f8c33c';
const GOLD_DARK = '#b9770e';
const GEM = '#e8364a';

export function avatarWho(i: number | undefined): Who {
  return LOOKS[clamp(i)].who;
}

function clamp(i: number | undefined): number {
  return i === undefined || !Number.isInteger(i) || i < 0 || i >= AVATAR_COUNT ? 0 : i;
}

/** A darker or lighter shade of a #rrggbb colour (f below 1 darkens, above 1 lightens). */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1))));
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Hair that falls behind the head and shoulders. */
function hairBack(style: Hair, hair: string): string {
  const fill = `fill="${hair}"`;
  switch (style) {
    case 'long': return `<path d="M15 31 C12 9 52 9 49 31 L51 58 L13 58 Z" ${fill}/>`;
    case 'shoulder': return `<path d="M16 30 C14 10 50 10 48 30 L49 45 C45 48 41 46 41 41 L23 41 C23 46 19 48 15 45 Z" ${fill}/>`;
    case 'bob': return `<path d="M15 30 C13 9 51 9 49 30 L49 41 C47 46 42 45 40 41 L24 41 C22 45 17 46 15 41 Z" ${fill}/>`;
    case 'bun': return `<circle cx="32" cy="11" r="7.5" ${fill}/><path d="M17 31 C15 12 49 12 47 31 Z" ${fill}/>`;
    case 'braids': return `<path d="M17 31 C15 12 49 12 47 31 Z" ${fill}/>`
      + [0, 1, 2, 3].map((n) => `<ellipse cx="16" cy="${37 + n * 6}" rx="4" ry="3.6" ${fill}/><ellipse cx="48" cy="${37 + n * 6}" rx="4" ry="3.6" ${fill}/>`).join('')
      + '<circle cx="16" cy="60" r="2.4" fill="#e8364a"/><circle cx="48" cy="60" r="2.4" fill="#e8364a"/>';
    case 'curly': return [[18, 27], [17, 20], [21, 14], [27, 11], [34, 10], [40, 12], [45, 16], [47, 22], [46, 28], [16, 33], [48, 33]]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" ${fill}/>`).join('');
    default: return '';
  }
}

/** Hair on the forehead, drawn over the face. */
function hairFront(style: Hair, hair: string): string {
  const fill = `fill="${hair}"`;
  switch (style) {
    case 'short': return `<path d="M18.5 30 C16 12 48 12 45.5 30 C44 24 40 21 36 22 C30 23.5 22 22 18.5 30 Z" ${fill}/>`;
    case 'curly': return [[22, 20], [28, 17], [35, 17], [41, 20]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" ${fill}/>`).join('');
    case 'bob': return `<path d="M18.5 28 C17 13 47 13 45.5 28 L42 26 L38 28 L34 26 L30 28 L26 26 L22 28 Z" ${fill}/>`;
    // a parting in the middle
    default: return `<path d="M18.5 31 C17 14 30 14 32 18 C34 14 47 14 45.5 31 C44 25 38 21 32 21 C26 21 20 25 18.5 31 Z" ${fill}/>`;
  }
}

function beardOf(beard: Beard, hair: string): string {
  const fill = `fill="${hair}"`;
  const moustache = `<path d="M24.5 37.5 Q28 33.5 32 36.5 Q36 33.5 39.5 37.5 Q36 39.5 32 38 Q28 39.5 24.5 37.5 Z" ${fill}/>`;
  if (beard === 'moustache') return moustache;
  // a beard covers the chin; the smile is drawn over it, with a little white so it shows on dark hair
  if (beard === 'short') return `<path d="M19.5 31 C18.5 47 45.5 47 44.5 31 C43.5 35 41 37 38.5 37 Q32 34.5 25.5 37 C23 37 20.5 35 19.5 31 Z" ${fill}/>${moustache}`;
  if (beard === 'full') return `<path d="M19 29 C15 53 49 53 45 29 C44 34 41 36.5 38.5 36.5 Q32 34 25.5 36.5 C23 36.5 20 34 19 29 Z" ${fill}/>${moustache}`;
  return '';
}

function hatOf(hat: Hat): string {
  const line = `stroke="${GOLD_DARK}" stroke-width="1.2" stroke-linejoin="round"`;
  if (hat === 'crown') {
    return `<path d="M19 20 L18 7 L25 13 L32 4 L39 13 L46 7 L45 20 Z" fill="${GOLD}" ${line}/>`
      + `<rect x="19" y="16.5" width="26" height="4" rx="1" fill="${GOLD_DARK}"/>`
      + `<circle cx="18" cy="7" r="2" fill="${GOLD}" ${line}/><circle cx="32" cy="4" r="2.2" fill="${GOLD}" ${line}/><circle cx="46" cy="7" r="2" fill="${GOLD}" ${line}/>`
      + `<circle cx="32" cy="13" r="2.6" fill="${GEM}"/><circle cx="25" cy="18.5" r="1.3" fill="#7fd6ff"/><circle cx="39" cy="18.5" r="1.3" fill="#7fd6ff"/>`
      + '<path d="M22 11 L24 14" stroke="#fff6c8" stroke-width="1.4" stroke-linecap="round"/>';
  }
  if (hat === 'tiara') {
    return `<path d="M20 21 Q26 14 32 8 Q38 14 44 21 Q32 16 20 21 Z" fill="${GOLD}" ${line}/>`
      + '<circle cx="32" cy="14" r="2.6" fill="#5cc8ff" stroke="#2a7fb8" stroke-width=".8"/><circle cx="25.5" cy="18" r="1.2" fill="#fff"/><circle cx="38.5" cy="18" r="1.2" fill="#fff"/>';
  }
  return `<path d="M18.5 24 Q32 17 45.5 24" fill="none" stroke="${GOLD_DARK}" stroke-width="4.4" stroke-linecap="round"/>`
    + `<path d="M18.5 24 Q32 17 45.5 24" fill="none" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round"/>`
    + '<circle cx="32" cy="20.5" r="2.6" fill="#2fbf71" stroke="#1c7a46" stroke-width=".8"/>';
}

/** One portrait: background, robe, hair, face, crown. Coordinates on a 64×64 picture. */
function picture(look: Look): string {
  const { skin, hair, style, beard, hat, cloth, who } = look;
  const dark = shade(skin, 0.82);
  const queen = who === 'queen';
  const eye = (x: number) => `<ellipse cx="${x}" cy="30.5" rx="2.1" ry="2.7" fill="${INK}"/><circle cx="${x + 0.7}" cy="29.5" r=".8" fill="#fff"/>`
    + (queen ? `<path d="M${x - 2.6} 28.6 L${x - 4} 27.2" stroke="${INK}" stroke-width="1" stroke-linecap="round"/>` : '');
  return `<rect width="64" height="64" fill="${look.bg}"/>`
    + `<circle cx="32" cy="30" r="27" fill="${shade(look.bg, 1.45)}" opacity=".7"/>`
    + hairBack(style, hair)
    // the robe with a fur collar and a gold clasp
    + `<path d="M6 64 C6 51 18 47 32 47 C46 47 58 51 58 64 Z" fill="${cloth}"/>`
    + `<path d="M6 64 C6 58 9 54 13 52 L17 64 Z M58 64 C58 58 55 54 51 52 L47 64 Z" fill="${shade(cloth, 0.78)}"/>`
    + `<path d="M19 49 Q32 60 45 49 L42 46.5 Q32 53 22 46.5 Z" fill="#fff8ea" stroke="${shade(cloth, 0.6)}" stroke-width=".8"/>`
    + `<circle cx="32" cy="55.5" r="2.6" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width=".9"/>`
    + `<rect x="27" y="39" width="10" height="10" rx="3" fill="${dark}"/>`
    + `<circle cx="18.5" cy="31.5" r="3.2" fill="${dark}"/><circle cx="45.5" cy="31.5" r="3.2" fill="${dark}"/>`
    + `<ellipse cx="32" cy="30" rx="13.5" ry="14.5" fill="${skin}"/>`
    + beardOf(beard, hair)
    + `<circle cx="23.5" cy="35.5" r="3" fill="#ff6f61" opacity="${queen ? 0.38 : 0.24}"/><circle cx="40.5" cy="35.5" r="3" fill="#ff6f61" opacity="${queen ? 0.38 : 0.24}"/>`
    + eye(26.5) + eye(37.5)
    + `<path d="M23.5 26 Q26.5 24.2 29.5 26 M34.5 26 Q37.5 24.2 40.5 26" fill="none" stroke="${shade(hair, 0.7)}" stroke-width="1.5" stroke-linecap="round"/>`
    + `<path d="M31 33.5 Q32 35 33.2 33.5" fill="none" stroke="${shade(skin, 0.62)}" stroke-width="1.1" stroke-linecap="round"/>`
    + (queen
      ? '<path d="M28 38.5 Q32 42.5 36 38.5 Q32 39.6 28 38.5 Z" fill="#c9364a" stroke="#a02335" stroke-width=".8" stroke-linejoin="round"/>'
      : beard === 'short' || beard === 'full'
        ? '<path d="M28.5 39.6 Q32 43.6 35.5 39.6 Z" fill="#fff8ea" stroke="#5a2418" stroke-width="1" stroke-linejoin="round"/>'
        : `<path d="M28 ${beard === 'none' ? 38.5 : 39.8} Q32 ${beard === 'none' ? 42 : 42.8} 36 ${beard === 'none' ? 38.5 : 39.8}" fill="none" stroke="#8a3a2a" stroke-width="1.5" stroke-linecap="round"/>`)
    + hairFront(style, hair)
    + hatOf(hat);
}

/** One portrait as a vector SVG. */
export function avatarSvg(i: number | undefined, size = 48): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('avatar');
  svg.innerHTML = picture(LOOKS[clamp(i)]);
  return svg;
}
