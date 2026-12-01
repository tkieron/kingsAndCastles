// Grosik, the royal treasurer: a living gold coin with a face, little arms and boots. He greets the new ruler,
// leads them through the game and pipes up with advice when clicked. Drawn in code as a vector picture
// (our own drawing), so he stays sharp at every size.

export type GrosikMood = 'happy' | 'talk' | 'wink' | 'think' | 'wow';

const RIM = '#b9770e';
const INK = '#3a2413';
const BOOT = '#7a4420';
const GLOVE = '#fff8e6';

let serial = 0;

/** An open eye: white, a dark pupil looking a little to the side, a glint. */
function eye(x: number, big: boolean): string {
  const r = big ? 6.6 : 5.6;
  return `<ellipse cx="${x}" cy="27" rx="${r - 0.8}" ry="${r}" fill="#fff" stroke="${INK}" stroke-width="1.4"/>`
    + `<circle cx="${x + 0.8}" cy="28" r="${big ? 2.6 : 3}" fill="${INK}"/><circle cx="${x + 1.8}" cy="26.6" r="1" fill="#fff"/>`;
}

function face(mood: GrosikMood, gold: string): string {
  const closed = (x: number) => `<path d="M${x - 5} 28 Q${x} 23 ${x + 5} 28" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
  // the eyelids cover the open eyes for a blink (CSS animates their opacity)
  const lids = (xs: number[]) => `<g class="grosik-lid" opacity="0">${xs.map((x) =>
    `<ellipse cx="${x}" cy="27" rx="6.4" ry="7.2" fill="${gold}"/>${closed(x)}`).join('')}</g>`;
  const brow = (d: string) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
  const cheeks = '<circle cx="15.5" cy="36" r="3.6" fill="#f47c5a" opacity=".55"/><circle cx="48.5" cy="36" r="3.6" fill="#f47c5a" opacity=".55"/>';
  const smile = `<path d="M24 37 Q32 45 40 37" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
  const open = `<path d="M23 36 Q32 49 41 36 Z" fill="#7a2a1c" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`
    + '<path d="M27.5 41.5 Q32 45.5 36.5 41.5 Q32 39.5 27.5 41.5Z" fill="#ff8f7a"/>';
  switch (mood) {
    case 'wink':
      return eye(23, false) + closed(41) + lids([23]) + brow('M17 18 Q23 15 28 18') + brow('M36 19 Q41 17 46 19') + cheeks + open;
    case 'think':
      return eye(23, false) + eye(41, false) + lids([23, 41]) + brow('M17 19 L28 18') + brow('M36 15 Q41 12 46 15') + cheeks
        + `<path d="M27 40 Q31 38 37 40" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`;
    case 'wow':
      return eye(23, true) + eye(41, true) + lids([23, 41]) + brow('M17 15 Q23 11 28 15') + brow('M36 15 Q41 11 46 15') + cheeks
        + `<ellipse cx="32" cy="41" rx="4.2" ry="5" fill="#7a2a1c" stroke="${INK}" stroke-width="1.8"/>`;
    case 'talk':
      // the closed smile shows through when the open mouth blinks away: he is talking
      return eye(23, false) + eye(41, false) + lids([23, 41]) + brow('M17 18 Q23 15 28 18') + brow('M36 18 Q41 15 46 18') + cheeks
        + smile + `<g class="grosik-jaw">${open}</g>`;
    default:
      return eye(23, false) + eye(41, false) + lids([23, 41]) + brow('M17 18 Q23 15 28 18') + brow('M36 18 Q41 15 46 18') + cheeks + open;
  }
}

function arms(mood: GrosikMood): string {
  const arm = (d: string, hx: number, hy: number, cls = '') => `<g${cls ? ` class="${cls}"` : ''}>`
    + `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
    + `<circle cx="${hx}" cy="${hy}" r="4" fill="${GLOVE}" stroke="${INK}" stroke-width="1.4"/></g>`;
  if (mood === 'think') return arm('M6 38 Q2 44 5 50', 5, 51) + arm('M57 40 Q62 46 50 46', 47, 46);
  if (mood === 'happy' || mood === 'wow') return arm('M7 32 Q1 26 3 18', 3, 16) + arm('M57 32 Q63 26 61 18', 61, 16);
  return arm('M6 38 Q2 44 5 50', 5, 51) + arm('M57 34 Q63 28 61 18', 61, 16, 'grosik-wave');
}

/** Grosik as a vector SVG. `size` is the width; he is a little taller than wide. */
export function grosikSvg(mood: GrosikMood = 'happy', size = 48): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(Math.round(size * 18 / 16)));
  svg.setAttribute('viewBox', '0 0 64 72');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('grosik-svg', `grosik-${mood}`);
  // every picture gets its own gradient: a shared id would stop working when the first copy is hidden
  const id = `grosik-g${serial++}`;
  const gold = '#f8c33c';
  svg.innerHTML = `<defs><radialGradient id="${id}" cx="35%" cy="28%" r="80%">`
    + '<stop offset="0" stop-color="#fff0a6"/><stop offset=".45" stop-color="#f8c33c"/><stop offset="1" stop-color="#e09a16"/></radialGradient></defs>'
    // legs and boots
    + `<path d="M25 55 V63 M39 55 V63" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="M15 69 Q15 62 23 62 H27 V69 Z M49 69 Q49 62 41 62 H37 V69 Z" fill="${BOOT}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`
    + arms(mood)
    // the coin: a dark rim, a shining face, a thin stamped ring
    + `<circle cx="32" cy="31" r="27" fill="${RIM}" stroke="${INK}" stroke-width="1.6"/>`
    + `<circle cx="32" cy="30" r="24" fill="url(#${id})"/>`
    + '<circle cx="32" cy="30" r="20.5" fill="none" stroke="#b9770e" stroke-width="1" stroke-dasharray="1.5 3" opacity=".7"/>'
    + '<path d="M13 22 Q17 11 28 8" fill="none" stroke="#fffbe0" stroke-width="3" stroke-linecap="round" opacity=".85"/>'
    + face(mood, gold);
  return svg;
}
