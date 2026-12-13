// The flat map's pictures (the map for devices without a graphics card), drawn in the same colours and
// shapes as the 3D map. Everything is drawn in code, so the game has no image files to load.
import type { UnitType } from '../types';
import { drawUnitIcon } from './unitIcon';

export const PALETTE = {
  ink: '#1d1109',
  meadow: '#8ed068',
  forest: '#74b85a',
  hills: '#a4cf6c',
  mountain: '#b4bd9a',
  lake: '#4fa6e6',
  river: '#5ab2ee',
  tree: '#2f8a3c',
  trunk: '#7a4a22',
  hill1: '#c3dc82',
  hill2: '#aecb6a',
  rock: '#8f8a86',
  snow: '#ffffff',
  wave: '#d2efff',
  stone: '#f6e7c4',
  stoneDark: '#e0cc9c',
  door: '#4a3320',
  wall: '#f6e7c4',
  gold: '#f8c33c',
  goldDark: '#b9770e',
  plank: '#a8683a',
};

export const TERRAIN_BG: Record<string, string> = {
  M: PALETTE.meadow,
  F: PALETTE.forest,
  H: PALETTE.hills,
  A: PALETTE.mountain,
  L: PALETTE.lake,
  R: PALETTE.river,
};

type Ctx = CanvasRenderingContext2D;
const LINE = '#3a2413';

/** A pen that draws in field units: the field is 11 units wide, like the old grid, but the shapes are smooth. */
function pen(ctx: Ctx, ox: number, oy: number, size: number) {
  const u = size / 11;
  const X = (x: number) => ox + x * u;
  const Y = (y: number) => oy + y * u;
  const finish = (fill?: string, line?: string | false) => {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line !== false) {
      ctx.strokeStyle = line ?? LINE;
      ctx.lineWidth = Math.max(1, u * 0.32);
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  };
  return {
    u,
    /** a closed shape through the points; `line: false` leaves it without an outline */
    shape(pts: number[], fill: string, line?: string | false) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) ctx.moveTo(X(pts[i]), Y(pts[i + 1]));
        else ctx.lineTo(X(pts[i]), Y(pts[i + 1]));
      }
      ctx.closePath();
      finish(fill, line);
    },
    rect(x: number, y: number, w: number, h: number, fill: string, line?: string | false) {
      ctx.beginPath();
      ctx.rect(X(x), Y(y), w * u, h * u);
      finish(fill, line);
    },
    oval(cx: number, cy: number, rx: number, ry: number, fill: string, line?: string | false) {
      ctx.beginPath();
      ctx.ellipse(X(cx), Y(cy), rx * u, ry * u, 0, 0, Math.PI * 2);
      finish(fill, line);
    },
    /** a mound: a curve from the ground up and back down */
    mound(x0: number, x1: number, base: number, top: number, fill: string, line?: string | false) {
      ctx.beginPath();
      ctx.moveTo(X(x0), Y(base));
      ctx.bezierCurveTo(X(x0 + (x1 - x0) * 0.2), Y(top), X(x1 - (x1 - x0) * 0.2), Y(top), X(x1), Y(base));
      ctx.closePath();
      finish(fill, line);
    },
    /** a door or window with a round top */
    arch(x: number, y: number, w: number, h: number, fill: string) {
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y + h));
      ctx.lineTo(X(x), Y(y + w / 2));
      ctx.arc(X(x + w / 2), Y(y + w / 2), (w / 2) * u, Math.PI, 0);
      ctx.lineTo(X(x + w), Y(y + h));
      ctx.closePath();
      finish(fill, false);
    },
    stroke(pts: number[], color: string, width: number) {
      ctx.beginPath();
      ctx.moveTo(X(pts[0]), Y(pts[1]));
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(X(pts[i]), Y(pts[i + 1]));
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, width * u);
      ctx.lineCap = 'round';
      ctx.stroke();
    },
    wave(x: number, y: number, w: number, color: string) {
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y));
      ctx.quadraticCurveTo(X(x + w / 4), Y(y - 0.7), X(x + w / 2), Y(y));
      ctx.quadraticCurveTo(X(x + (w * 3) / 4), Y(y + 0.7), X(x + w), Y(y));
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, u * 0.4);
      ctx.lineCap = 'round';
      ctx.stroke();
    },
  };
}

/** A round tree with a shadow on the grass, a trunk and a lighter top. */
function tree(p: ReturnType<typeof pen>, x: number, y: number, r: number): void {
  p.oval(x, y + r + 1.2, r * 0.9, r * 0.3, 'rgba(0,0,0,0.18)', false);
  p.rect(x - 0.35, y + r * 0.5, 0.7, r * 0.8 + 0.4, PALETTE.trunk, false);
  p.oval(x, y, r, r, PALETTE.tree, '#1b5a2b');
  p.oval(x - r * 0.3, y - r * 0.3, r * 0.45, r * 0.4, '#58b85c', false);
}

export function drawTerrain(ctx: Ctx, code: string, x: number, y: number, s: number, variant: number): void {
  ctx.fillStyle = TERRAIN_BG[code] ?? PALETTE.meadow;
  ctx.fillRect(x, y, s, s);
  // every other field is a shade lighter, so the land does not look like one flat sheet
  if (variant % 2 === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, s, s);
  }
  const p = pen(ctx, x, y, s);
  switch (code) {
    case 'M':
      // a few grass tufts and, here and there, a flower
      if (variant % 3 === 0) {
        p.stroke([2, 3.6, 2.4, 2.8], '#5fae4a', 0.3);
        p.stroke([2.6, 3.6, 3, 2.9], '#5fae4a', 0.3);
        p.stroke([7.4, 7.8, 7.8, 7], '#5fae4a', 0.3);
      } else if (variant % 3 === 1) {
        p.stroke([5, 2.8, 5.4, 2], '#5fae4a', 0.3);
        p.oval(3.2, 8, 0.45, 0.45, variant === 1 ? '#fff6c8' : '#ffd451', false);
      }
      break;
    case 'F':
      tree(p, 3, 3.6, 2.3);
      tree(p, 8, 4.4, 2);
      tree(p, 5.2, 7.4, 2.2);
      break;
    case 'H':
      p.mound(0.4, 6.4, 8.2, 2.2, PALETTE.hill1, '#8aa94c');
      p.mound(4.4, 10.6, 9.8, 4.6, PALETTE.hill2, '#8aa94c');
      p.stroke([2, 5.6, 2.9, 4.6], 'rgba(255,255,255,0.55)', 0.35);
      break;
    case 'A':
      p.shape([0.6, 10, 5.6, 1, 10.6, 10], PALETTE.rock, '#5f5a58');
      p.shape([5.6, 1, 10.6, 10, 6.6, 10], 'rgba(0,0,0,0.16)', false);
      p.shape([5.6, 1, 7.5, 4.4, 6.3, 3.8, 5.5, 4.8, 4.6, 3.9, 3.7, 4.4], PALETTE.snow, false);
      p.shape([0.4, 10.4, 2.6, 6.6, 4.8, 10.4], '#a39d98', '#5f5a58');
      break;
    case 'R':
    case 'L': {
      const shift = variant % 2;
      p.wave(1.2 + shift, 3.6, 3.6, PALETTE.wave);
      p.wave(5.6 + shift, 4.6, 3, PALETTE.wave);
      p.wave(2.6 - shift, 7.8, 3.6, PALETTE.wave);
      break;
    }
  }
}

/** A castle like the one in the logo: two towers, a keep with a roof and a flag in the kingdom's colour. */
export function drawCastle(ctx: Ctx, x: number, y: number, s: number, flag: string): void {
  const p = pen(ctx, x, y, s);
  p.oval(5.5, 10.2, 5, 0.9, 'rgba(0,0,0,0.2)', false);
  p.stroke([5.5, 2.4, 5.5, 0.3], LINE, 0.3);
  p.shape([5.5, 0.3, 8.2, 1, 5.5, 1.8], flag, LINE);
  p.shape([0.8, 10, 0.8, 4, 1.7, 4, 1.7, 4.8, 2.6, 4.8, 2.6, 4, 3.5, 4, 3.5, 10], PALETTE.stone);
  p.shape([7.5, 10, 7.5, 4, 8.4, 4, 8.4, 4.8, 9.3, 4.8, 9.3, 4, 10.2, 4, 10.2, 10], PALETTE.stoneDark);
  p.rect(3.5, 6, 4, 4, PALETTE.stone);
  p.rect(3.9, 3.8, 3.2, 2.4, PALETTE.stone);
  p.shape([3.3, 4, 5.5, 1.8, 7.7, 4], flag, LINE);
  p.arch(4.7, 7.4, 1.6, 2.6, PALETTE.door);
  p.arch(1.8, 6, 0.7, 1.4, PALETTE.door);
  p.arch(8.5, 6, 0.7, 1.4, PALETTE.door);
}

/** A vassal's castle: a small round banner in the overlord's colour with a gold crown, top-left. */
export function drawVassalCrown(ctx: Ctx, x: number, y: number, s: number, overlord: string): void {
  const p = pen(ctx, x, y, s);
  p.oval(2.4, 2.4, 2.4, 2.4, overlord, LINE);
  p.shape([1, 3.4, 0.9, 1.5, 1.8, 2.3, 2.4, 1.1, 3, 2.3, 3.9, 1.5, 3.8, 3.4], PALETTE.gold, PALETTE.goldDark);
}

/** A blue shield in the castle's top right corner: castles cannot be taken yet (the first turns of a game). */
export function drawCastleShield(ctx: Ctx, x: number, y: number, s: number): void {
  const p = pen(ctx, x, y, s);
  p.shape([6, 0.4, 10.6, 0.4, 10.6, 3, 8.3, 5.3, 6, 3], '#2f7cf6', '#ffffff');
  p.shape([8.3, 1.1, 9.8, 1.1, 9.8, 2.8, 8.3, 4.3], '#a9cdff', false);
}

export function drawVillage(ctx: Ctx, x: number, y: number, s: number, roof: string): void {
  const p = pen(ctx, x, y, s);
  p.oval(5.5, 9.6, 5, 0.8, 'rgba(0,0,0,0.18)', false);
  p.rect(1, 5.6, 4, 3.6, PALETTE.wall);
  p.shape([0.4, 5.8, 3, 3, 5.6, 5.8], roof, LINE);
  p.rect(2.4, 7, 1.2, 2.2, PALETTE.trunk, false);
  p.rect(6, 6.6, 4, 3, PALETTE.wall);
  p.shape([5.4, 6.8, 8, 4, 10.6, 6.8], roof, LINE);
  p.rect(8.6, 7.4, 1, 1, '#8fd0f5', false);
}

export function drawWalls(ctx: Ctx, x: number, y: number, s: number): void {
  const p = pen(ctx, x, y, s);
  const pts = [0.2, 10.8, 0.2, 9];
  for (let i = 0.2; i < 10.6; i += 2) pts.push(i + 1, 9, i + 1, 9.6, i + 2, 9.6, i + 2, 9);
  pts[pts.length - 2] = 10.8;
  pts.push(10.8, 10.8);
  p.shape(pts, '#b9b3a6', '#5f5a58');
}

export function drawMine(ctx: Ctx, x: number, y: number, s: number): void {
  const p = pen(ctx, x, y, s);
  p.mound(1.4, 9.6, 9, 1.6, '#8a6a4a', '#5a3a22');
  p.arch(3.9, 5, 3.2, 4, '#2a1a10');
  p.stroke([3.4, 4.9, 7.6, 4.9], PALETTE.plank, 0.8);
  p.oval(5, 8.2, 0.6, 0.5, PALETTE.gold, false);
  p.oval(6.1, 8.5, 0.5, 0.4, PALETTE.gold, false);
}

export function drawBridge(ctx: Ctx, x: number, y: number, s: number): void {
  const p = pen(ctx, x, y, s);
  p.rect(0, 3.8, 11, 3.4, PALETTE.plank, false);
  for (let i = 1.4; i < 11; i += 1.9) p.stroke([i, 4, i, 7], '#6b4420', 0.22);
  p.stroke([0, 3.7, 11, 3.7], PALETTE.trunk, 0.6);
  p.stroke([0, 7.3, 11, 7.3], PALETTE.trunk, 0.6);
}

export function drawRuins(ctx: Ctx, x: number, y: number, s: number): void {
  const p = pen(ctx, x, y, s);
  p.oval(5.6, 9.3, 4.2, 0.8, 'rgba(0,0,0,0.18)', false);
  p.shape([2, 9.2, 2, 4.4, 2.8, 3.8, 3.6, 4.8, 3.6, 9.2], '#c3bdb0', '#6f6a5c');
  p.shape([5, 9.2, 5, 6.4, 5.8, 6.9, 6.6, 6.2, 6.6, 9.2], '#b3ad9f', '#6f6a5c');
  p.shape([7.6, 9.2, 7.6, 7.8, 9.6, 7.4, 9.6, 9.2], '#c3bdb0', '#6f6a5c');
  // something glitters in the stones
  p.shape([8.4, 3.6, 8.8, 4.8, 10, 5.2, 8.8, 5.6, 8.4, 6.8, 8, 5.6, 6.8, 5.2, 8, 4.8], PALETTE.gold, PALETTE.goldDark);
}

/** An army: a round token in the kingdom's colour with the picture of the unit, as on the 3D map. */
export function drawUnit(ctx: Ctx, x: number, y: number, s: number, type: string, color: string, selected: boolean): void {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const r = s * 0.33;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.95, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(2, s * 0.07);
  ctx.strokeStyle = selected ? '#ffffff' : LINE;
  ctx.stroke();
  drawUnitIcon(ctx, type as UnitType, cx, cy, r * 0.62, inkOn(color));
}

/** Readable text colour on a kingdom colour (the yellow stag needs dark letters). */
export function inkOn(color: string): string {
  const n = parseInt(color.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#2b1d0e' : '#ffffff';
}

export function tint(color: string, alpha: number): string {
  const n = parseInt(color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
