// The 3D models of the map, built in code from simple shapes: no model or image files.
// Castles, villages, the mine, bridge and ruins, and the armies (a figure on a disc in the kingdom's colour,
// with a round badge above it showing what kind of army it is).
import * as THREE from 'three';
import type { UnitType } from '../../types';
import { seeded, vnoise } from './terrain';

const col = (hex: string) => new THREE.Color(hex);

function canvasTex(w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Textures and materials shared by every model (made once, on first use). */
class Kit {
  readonly stone: THREE.Material;
  readonly plaster: THREE.Material;
  readonly wood: THREE.Material;
  readonly dark = new THREE.MeshStandardMaterial({ color: col('#2a1c10'), roughness: 0.9 });
  readonly trunk = new THREE.MeshStandardMaterial({ color: col('#6b4424'), roughness: 0.9 });
  readonly gold = new THREE.MeshStandardMaterial({ color: col('#ffcf3f'), metalness: 0.6, roughness: 0.3, emissive: col('#4a3000') });
  readonly metal = new THREE.MeshStandardMaterial({ color: col('#b8bec8'), metalness: 0.7, roughness: 0.35 });
  readonly skin = new THREE.MeshStandardMaterial({ color: col('#f1c9a5'), roughness: 0.8 });
  readonly field: THREE.Material;
  readonly roofTex: THREE.Texture;
  private readonly cache = new Map<string, THREE.Material>();

  constructor() {
    const r = seeded(3);
    this.stone = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#d8cfba'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) {
        const v = (200 + r() * 40) | 0;
        g.fillStyle = `rgb(${v},${v - 8},${v - 26})`;
        g.fillRect(x * 26 + (y % 2) * 13 - 26 + 1, y * 16 + 1, 24, 14);
      }
    }, true) });
    this.plaster = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#f3e7cc'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#6b4424';
      g.fillRect(0, 0, w, 8); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillRect(w / 2 - 4, 0, 8, h);
      g.lineWidth = 6; g.strokeStyle = '#6b4424';
      g.beginPath(); g.moveTo(8, h - 10); g.lineTo(w / 2 - 4, 8); g.moveTo(w - 8, h - 10); g.lineTo(w / 2 + 4, 8); g.stroke();
      g.fillStyle = '#3d5a7a'; g.fillRect(20, 40, 22, 22); g.fillRect(w - 42, 40, 22, 22);
      g.fillStyle = '#9cc4e8'; g.fillRect(22, 42, 8, 8); g.fillRect(w - 40, 42, 8, 8);
    }) });
    this.wood = new THREE.MeshStandardMaterial({ roughness: 0.9, map: canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = '#9a6a3a'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.18)';
      for (let x = 0; x < w; x += 10) g.fillRect(x, 0, 2, h);
    }, true) });
    this.field = new THREE.MeshStandardMaterial({ roughness: 1, map: canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = '#c9b24a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#9e8a2e';
      for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h);
    }, true) });
    this.roofTex = canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.16)';
      for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 2);
      for (let y = 0; y < h; y += 8) for (let x = ((y / 8) % 2) * 4; x < w; x += 8) g.fillRect(x, y, 1, 8);
    }, true);
  }

  /** A plain material in one colour, shared by everything of that colour. */
  plain(hex: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.Material {
    const k = hex + JSON.stringify(extra);
    let m = this.cache.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: col(hex), roughness: 0.85, ...extra });
      this.cache.set(k, m);
    }
    return m;
  }

  roof(hex: string): THREE.Material {
    const k = 'roof' + hex;
    let m = this.cache.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: col(hex), map: this.roofTex, roughness: 0.7 });
      this.cache.set(k, m);
    }
    return m;
  }
}

let kit: Kit | undefined;
const K = () => (kit ??= new Kit());

function box(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, seg = 12): THREE.Mesh {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
}
function shadows<T extends THREE.Object3D>(o: T): T {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
}
/** A roof ridge: a triangle pushed out along z. */
function prism(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 4);
  return new THREE.Mesh(g, m);
}

/** Flags that wave: the scene moves their corners every frame. */
export const flags: THREE.Mesh[] = [];

function flag(color: string, h: number): THREE.Group {
  const g = new THREE.Group();
  const pole = cyl(0.01, 0.01, h, K().dark, 6);
  pole.position.y = h / 2;
  g.add(pole);
  const fg = new THREE.PlaneGeometry(0.2, 0.12, 8, 1);
  fg.translate(0.1, 0, 0);
  const f = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: col(color), side: THREE.DoubleSide, roughness: 0.7 }));
  f.position.y = h - 0.07;
  g.add(f);
  flags.push(f);
  return g;
}

function tower(r: number, h: number, roof: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const t = cyl(r, r * 1.08, h, K().stone, 14);
  t.position.y = h / 2;
  const top = cyl(r * 1.18, r * 1.18, 0.05, K().stone, 14);
  top.position.y = h;
  const rf = new THREE.Mesh(new THREE.ConeGeometry(r * 1.3, r * 2.6, 14), roof);
  rf.position.y = h + 0.025 + r * 1.3;
  g.add(t, top, rf);
  return g;
}

function wall(len: number, h: number, th: number): THREE.Group {
  const g = new THREE.Group();
  const w = box(len, h, th, K().stone);
  w.position.y = h / 2;
  g.add(w);
  for (let i = -len / 2 + 0.03; i < len / 2; i += 0.07) {
    const m = box(0.035, 0.04, th * 1.05, K().stone);
    m.position.set(i + 0.017, h + 0.02, 0);
    g.add(m);
  }
  return g;
}

export function castle(color: string, walls: boolean): THREE.Group {
  const k = K(), g = new THREE.Group(), roof = k.roof(color);
  const plinth = box(0.82, 0.08, 0.82, k.stone);
  plinth.position.y = 0.02;
  const keep = box(0.32, 0.5, 0.32, k.stone);
  keep.position.y = 0.29;
  const kr = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.3, 4), roof);
  kr.rotation.y = Math.PI / 4;
  kr.position.y = 0.69;
  const f = flag(color, 0.32);
  f.position.y = 0.78;
  g.add(plinth, keep, kr, f);
  const s = 0.29;
  for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]]) {
    const t = tower(0.075, 0.42, roof);
    t.position.set(x, 0.06, z);
    g.add(t);
  }
  for (const [x, z, r] of [[0, -s, 0], [0, s, 0], [-s, 0, Math.PI / 2], [s, 0, Math.PI / 2]]) {
    const w = wall(0.5, 0.24, 0.06);
    w.position.set(x, 0.06, z);
    w.rotation.y = r;
    g.add(w);
  }
  const gate = box(0.12, 0.15, 0.03, k.dark);
  gate.position.set(0, 0.13, s + 0.03);
  const arch = cyl(0.06, 0.06, 0.03, k.dark, 12);
  arch.rotation.x = Math.PI / 2;
  arch.position.set(0, 0.2, s + 0.03);
  g.add(gate, arch);
  for (const x of [-0.13, 0.13]) {
    const banner = box(0.06, 0.12, 0.005, k.plain(color));
    banner.position.set(x, 0.2, s + 0.035);
    g.add(banner);
  }
  if (walls) g.add(outerWalls(roof));
  return shadows(g);
}

/** The Walls building: a lower ring of walls with small towers around a castle or village. */
function outerWalls(roof: THREE.Material): THREE.Group {
  const g = new THREE.Group(), o = 0.46;
  for (const [x, z, r] of [[0, -o, 0], [-o, 0, Math.PI / 2], [o, 0, Math.PI / 2]]) {
    const w = wall(0.84, 0.13, 0.05);
    w.position.set(x, 0, z);
    w.rotation.y = r;
    g.add(w);
  }
  for (const x of [-0.26, 0.26]) {
    const w = wall(0.32, 0.13, 0.05);
    w.position.set(x, 0, o);
    g.add(w);
  }
  for (const [x, z] of [[-o, -o], [o, -o], [-o, o], [o, o]]) {
    const t = tower(0.05, 0.2, roof);
    t.position.set(x, 0, z);
    g.add(t);
  }
  return g;
}

function house(color: string, w: number, d: number, hgt: number): THREE.Group {
  const k = K(), g = new THREE.Group();
  const b = box(w, hgt, d, k.plaster);
  b.position.y = hgt / 2;
  const r = prism(d * 1.25, hgt * 0.9, w * 1.15, k.roof(color));
  r.rotation.y = Math.PI / 2;
  r.position.y = hgt;
  const ch = box(0.03, 0.1, 0.03, k.stone);
  ch.position.set(w * 0.25, hgt + 0.08, d * 0.15);
  const door = box(0.04, 0.07, 0.005, k.dark);
  door.position.set(0, 0.035, d / 2 + 0.003);
  g.add(b, r, ch, door);
  return g;
}

/** A village: more houses as more families live there (up to five), a field and a fence. */
export function village(color: string, families: number, walls: boolean): THREE.Group {
  const k = K(), g = new THREE.Group();
  const f = box(0.36, 0.02, 0.3, k.field);
  f.position.set(0.22, 0.01, 0.22);
  f.rotation.y = 0.1;
  g.add(f);
  const spots: [number, number, number, number][] = [[-0.2, -0.15, 0.2, 1], [0.15, -0.22, -0.3, 0.9], [-0.22, 0.2, 0.5, 0.85], [0.05, 0.05, 0, 0.7], [0.3, -0.02, 0.8, 0.75]];
  const n = Math.max(2, Math.min(spots.length, Math.ceil(families / 2) + 1));
  for (const [x, z, r, s] of spots.slice(0, n)) {
    const hs = house(color, 0.2 * s + 0.04, 0.16 * s + 0.03, 0.14 * s + 0.03);
    hs.position.set(x, 0, z);
    hs.rotation.y = r;
    g.add(hs);
  }
  const hay = cyl(0.04, 0.05, 0.06, k.plain('#d8b850'), 8);
  hay.position.set(0.35, 0.03, -0.25);
  g.add(hay);
  for (let i = 0; i < 6; i++) {
    const p = box(0.012, 0.05, 0.012, k.wood);
    p.position.set(0.02 + i * 0.07, 0.025, 0.4);
    g.add(p);
  }
  const rail = box(0.38, 0.01, 0.008, k.wood);
  rail.position.set(0.2, 0.04, 0.4);
  g.add(rail);
  if (walls) g.add(outerWalls(k.roof(color)));
  return shadows(g);
}

export function mine(): THREE.Group {
  const k = K(), g = new THREE.Group();
  const l = box(0.03, 0.2, 0.03, k.wood), r = box(0.03, 0.2, 0.03, k.wood), t = box(0.22, 0.03, 0.04, k.wood);
  l.position.set(-0.09, 0.1, 0.05);
  r.position.set(0.09, 0.1, 0.05);
  t.position.set(0, 0.21, 0.05);
  const hole = box(0.15, 0.18, 0.02, k.dark);
  hole.position.set(0, 0.09, 0.04);
  const cart = box(0.12, 0.06, 0.08, k.wood);
  cart.position.set(0.12, 0.06, 0.25);
  g.add(l, r, t, hole, cart);
  for (let i = 0; i < 6; i++) {
    const n = new THREE.Mesh(new THREE.IcosahedronGeometry(0.028, 0), k.gold);
    n.position.set(0.1 + (i % 3) * 0.03, 0.1 + (i > 2 ? 0.02 : 0), 0.24 + (i % 2) * 0.02);
    g.add(n);
  }
  return shadows(g);
}

export function ruins(): THREE.Group {
  const k = K(), g = new THREE.Group(), sm = k.plain('#bdb6a3');
  for (const [x, z, h] of [[-0.22, -0.1, 0.32], [-0.05, -0.25, 0.18], [0.18, -0.12, 0.26], [0.2, 0.18, 0.1]]) {
    const c = cyl(0.04, 0.045, h, sm, 10);
    c.position.set(x, h / 2, z);
    g.add(c);
  }
  const lying = cyl(0.04, 0.04, 0.26, sm, 10);
  lying.rotation.set(0, 0.5, Math.PI / 2);
  lying.position.set(-0.05, 0.04, 0.15);
  const chest = box(0.12, 0.07, 0.08, k.wood);
  chest.position.set(0.05, 0.035, -0.02);
  const lid = box(0.125, 0.025, 0.085, k.gold);
  lid.position.set(0.05, 0.08, -0.02);
  g.add(lying, chest, lid);
  return shadows(g);
}

/** A bridge along x (east-west), its deck just above the water. */
export function bridge(alongX: boolean): THREE.Group {
  const k = K(), g = new THREE.Group();
  g.add(box(1.3, 0.04, 0.32, k.wood));
  for (const z of [-0.16, 0.16]) {
    const r = box(1.3, 0.02, 0.02, k.wood);
    r.position.set(0, 0.1, z);
    g.add(r);
    for (let x = -0.6; x <= 0.6; x += 0.2) {
      const p = box(0.025, 0.12, 0.025, k.wood);
      p.position.set(x, 0.05, z);
      g.add(p);
    }
  }
  for (const x of [-0.25, 0.25]) {
    const s = box(0.05, 0.4, 0.05, k.wood);
    s.position.set(x, -0.2, 0);
    g.add(s);
  }
  if (!alongX) g.rotation.y = Math.PI / 2;
  return shadows(g);
}

// ---------------- armies ----------------

/** The unit's sign: drawn on its badge and on the card. */
export function drawUnitIcon(ctx: CanvasRenderingContext2D, t: UnitType, cx: number, cy: number, r: number, colour: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r / 10, r / 10);
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (t === 'SPEARMAN') {
    ctx.lineWidth = 2.6; ctx.moveTo(-8, 8); ctx.lineTo(4, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9, -9); ctx.lineTo(1.5, -5.5); ctx.lineTo(5.5, -1.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(-3.5, 4.5, 4.2, 0, 7); ctx.fill();
  } else if (t === 'ARCHER') {
    ctx.lineWidth = 2.8; ctx.arc(-3, 0, 8.5, -1.15, 1.15); ctx.stroke();
    ctx.beginPath(); ctx.lineWidth = 1.2; ctx.moveTo(0.5, -7.7); ctx.lineTo(0.5, 7.7); ctx.stroke();
    ctx.beginPath(); ctx.lineWidth = 2.2; ctx.moveTo(-8, 0); ctx.lineTo(6, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(9.5, 0); ctx.lineTo(4.5, -3.5); ctx.lineTo(4.5, 3.5); ctx.closePath(); ctx.fill();
  } else if (t === 'KNIGHT') {
    ctx.moveTo(5, 9); ctx.lineTo(-3, 9); ctx.quadraticCurveTo(-2, 3, 0, 0); ctx.lineTo(-7, 2.5); ctx.quadraticCurveTo(-9.5, 1.5, -8.5, -1.5);
    ctx.lineTo(-2, -7); ctx.lineTo(-1, -10); ctx.lineTo(1.5, -7.5); ctx.quadraticCurveTo(8, -6, 8, 2); ctx.closePath(); ctx.fill();
  } else if (t === 'RAM') {
    ctx.fillRect(-9, -4, 15, 6);
    ctx.beginPath(); ctx.arc(-5, 5, 3.2, 0, 7); ctx.arc(3, 5, 3.2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(10, -1); ctx.lineTo(6, 4); ctx.closePath(); ctx.fill();
  } else {
    ctx.moveTo(-9, 0); ctx.lineTo(0, -8.5); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill();
    ctx.fillRect(-6.5, 0, 13, 8.5);
  }
  ctx.restore();
}

const badgeCache = new Map<string, THREE.SpriteMaterial>();
function badge(t: UnitType, color: string, selected: boolean): THREE.Sprite {
  const k = `${t}${color}${selected}`;
  let m = badgeCache.get(k);
  if (!m) {
    const tex = canvasTex(128, 128, (g, w) => {
      const r = w / 2;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(r, r + 4, r - 6, 0, 7); g.fill();
      g.fillStyle = selected ? '#ffd23f' : '#ffffff'; g.beginPath(); g.arc(r, r, r - 6, 0, 7); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(r, r, r - 15, 0, 7); g.fill();
      drawUnitIcon(g, t, r, r, r * 0.62, '#ffffff');
    });
    m = new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false });
    badgeCache.set(k, m);
  }
  const s = new THREE.Sprite(m);
  s.scale.set(0.3, 0.3, 1);
  s.renderOrder = 5;
  return s;
}

function person(color: string, hat: 'helmet' | 'hood' | 'straw'): THREE.Group {
  const k = K(), g = new THREE.Group();
  const legs = box(0.07, 0.1, 0.05, k.plain('#3a2a1a'));
  legs.position.y = 0.05;
  const body = cyl(0.045, 0.06, 0.14, k.plain(color), 10);
  body.position.y = 0.17;
  const belt = cyl(0.062, 0.062, 0.015, k.plain('#4a3018'), 10);
  belt.position.y = 0.12;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), k.skin);
  head.position.y = 0.285;
  g.add(legs, body, belt, head);
  if (hat === 'straw') {
    const brim = cyl(0.09, 0.09, 0.01, k.plain('#d8b850'), 14);
    brim.position.y = 0.315;
    const top = cyl(0.04, 0.05, 0.04, k.plain('#d8b850'), 10);
    top.position.y = 0.335;
    g.add(brim, top);
  } else {
    const c = new THREE.Color(color);
    c.offsetHSL(0, 0, -0.12);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat === 'helmet' ? k.metal : k.plain('#' + c.getHexString()));
    hm.position.y = 0.29;
    g.add(hm);
  }
  return g;
}

/** An army: a figure on a disc in the kingdom's colour, with a badge above. `small` for an army inside a town. */
export function army(t: UnitType, color: string, selected: boolean): THREE.Group {
  const k = K(), g = new THREE.Group();
  const rim = cyl(0.29, 0.31, 0.035, k.plain(selected ? '#ffd23f' : '#ffffff'), 28);
  rim.position.y = 0.018;
  const plate = cyl(0.26, 0.26, 0.045, k.plain(color, { roughness: 0.5 }), 28);
  plate.position.y = 0.03;
  g.add(rim, plate);
  const fig = new THREE.Group();
  fig.position.y = 0.05;
  fig.scale.setScalar(1.75);
  g.add(fig);
  if (t === 'SPEARMAN') {
    fig.add(person(color, 'helmet'));
    const sp = cyl(0.008, 0.008, 0.5, k.wood, 6);
    sp.position.set(0.08, 0.25, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6), k.metal);
    tip.position.set(0.08, 0.53, 0);
    const sh = cyl(0.06, 0.06, 0.015, k.plain(color), 16);
    sh.rotation.z = Math.PI / 2;
    sh.position.set(-0.07, 0.17, 0.02);
    fig.add(sp, tip, sh);
  } else if (t === 'ARCHER') {
    fig.add(person(color, 'hood'));
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.008, 6, 16, Math.PI), k.wood);
    bow.rotation.z = -Math.PI / 2;
    bow.position.set(0.07, 0.2, 0);
    const q = cyl(0.02, 0.02, 0.12, k.plain('#6b4424'), 8);
    q.position.set(-0.03, 0.2, -0.05);
    q.rotation.x = 0.3;
    fig.add(bow, q);
  } else if (t === 'KNIGHT') {
    const horse = k.plain('#8a5a2b');
    const b = box(0.24, 0.09, 0.09, horse);
    b.position.y = 0.16;
    const cap = box(0.25, 0.05, 0.1, k.plain(color));
    cap.position.y = 0.14;
    const nk = box(0.05, 0.12, 0.05, horse);
    nk.position.set(0.12, 0.22, 0);
    nk.rotation.z = -0.4;
    const hd = box(0.09, 0.045, 0.045, horse);
    hd.position.set(0.17, 0.28, 0);
    fig.add(b, cap, nk, hd);
    for (const [x, z] of [[-0.09, -0.03], [-0.09, 0.03], [0.09, -0.03], [0.09, 0.03]]) {
      const l = box(0.025, 0.12, 0.025, horse);
      l.position.set(x, 0.06, z);
      fig.add(l);
    }
    const rider = person(color, 'helmet');
    rider.scale.setScalar(0.85);
    rider.position.set(-0.02, 0.13, 0);
    const lance = cyl(0.007, 0.012, 0.45, k.wood, 6);
    lance.rotation.z = -1.2;
    lance.position.set(0.12, 0.33, 0.05);
    fig.add(rider, lance);
  } else if (t === 'RAM') {
    const fr = box(0.3, 0.03, 0.14, k.wood);
    fr.position.y = 0.07;
    const rf = prism(0.18, 0.12, 0.3, k.roof(color));
    rf.rotation.y = Math.PI / 2;
    rf.position.y = 0.17;
    fig.add(fr, rf);
    for (const [x, z] of [[-0.1, -0.07], [-0.1, 0.07], [0.1, -0.07], [0.1, 0.07]]) {
      const p = box(0.02, 0.1, 0.02, k.wood);
      p.position.set(x, 0.12, z);
      const w = cyl(0.04, 0.04, 0.02, k.wood, 12);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, 0.04, z * 1.25);
      fig.add(p, w);
    }
    const log = cyl(0.03, 0.03, 0.38, k.trunk, 8);
    log.rotation.z = Math.PI / 2;
    log.position.set(0.03, 0.12, 0);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.06, 8), k.metal);
    head.rotation.z = -Math.PI / 2;
    head.position.set(0.24, 0.12, 0);
    fig.add(log, head);
  } else {
    const p = person(color, 'straw');
    p.position.x = -0.05;
    const cart = box(0.12, 0.05, 0.1, k.wood);
    cart.position.set(0.1, 0.07, 0);
    const bundle = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), k.plain('#c9a36b'));
    bundle.position.set(0.1, 0.11, 0);
    const wheel = cyl(0.035, 0.035, 0.015, k.wood, 10);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(0.1, 0.035, 0.06);
    fig.add(p, cart, bundle, wheel);
  }
  shadows(g);
  const b = badge(t, color, selected);
  b.position.y = 1.02;
  g.add(b);
  return g;
}

/** A small crown in the overlord's colour floating over a vassal's castle. */
export function vassalCrown(overlord: string): THREE.Sprite {
  const tex = canvasTex(96, 96, (g) => {
    g.fillStyle = overlord; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = '#ffcf3f';
    g.beginPath(); g.moveTo(22, 64); g.lineTo(22, 32); g.lineTo(35, 46); g.lineTo(48, 26); g.lineTo(61, 46); g.lineTo(74, 32); g.lineTo(74, 64); g.closePath(); g.fill();
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set(0.28, 0.28, 1);
  s.renderOrder = 5;
  return s;
}

/** Trees for every forest field (and a few lone ones on meadows), as two instanced meshes. */
export function trees(spots: { x: number; z: number; y: number; leafy: boolean; s: number; v: number }[]): THREE.Group {
  const g = new THREE.Group();
  const dummy = new THREE.Object3D();
  const pines = spots.filter((p) => !p.leafy), leafy = spots.filter((p) => p.leafy);
  const pineA = new THREE.ConeGeometry(0.17, 0.42, 7); pineA.translate(0, 0.42, 0);
  const pineB = new THREE.ConeGeometry(0.13, 0.34, 7); pineB.translate(0, 0.64, 0);
  const trunk = new THREE.CylinderGeometry(0.025, 0.035, 0.25, 5); trunk.translate(0, 0.12, 0);
  const crown = new THREE.IcosahedronGeometry(0.19, 1); crown.translate(0, 0.42, 0);
  const flat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material, list: typeof spots, tint?: (v: number) => THREE.Color) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y - 0.02, p.z);
      dummy.rotation.set(0, p.v * 6, 0);
      dummy.scale.set(p.s, p.s * (0.9 + p.v * 0.25), p.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (tint) m.setColorAt(i, tint(p.v));
    });
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  make(trunk, K().trunk, spots);
  make(pineA, flat, pines, (v) => col('#24603a').lerp(col('#3a7d3e'), v));
  make(pineB, flat, pines, (v) => col('#2d7040').lerp(col('#4a8f48'), v));
  make(crown, flat, leafy, (v) => col('#3f8a34').lerp(col('#8bb83a'), v * v));
  return g;
}

export function rocks(spots: { x: number; z: number; y: number; s: number; v: number }[]): THREE.Object3D {
  const m = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.06, 0), K().plain('#9a958a', { flatShading: true }), Math.max(1, spots.length));
  const d = new THREE.Object3D();
  spots.forEach((p, i) => {
    d.position.set(p.x, p.y, p.z);
    d.rotation.set(p.v * 3, p.v * 5, p.v);
    d.scale.setScalar(p.s);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
  });
  m.count = spots.length;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A normal map for small waves on the water. */
export function waterNormals(): THREE.Texture {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (g) {
    const id = g.createImageData(n, n);
    const f = (a: number, b: number) => vnoise(a / 9, b / 9) + 0.5 * vnoise(a / 4, b / 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = f(x + 1, y) - f(x - 1, y), dy = f(x, y + 1) - f(x, y - 1), i = (y * n + x) * 4;
      id.data[i] = 128 + dx * 90; id.data[i + 1] = 128 + dy * 90; id.data[i + 2] = 255; id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Fine grain on the grass, so it does not look like plastic. */
export function grain(): THREE.Texture {
  const r = seeded(7);
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = (205 + r() * 50) | 0;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
  }, true);
}
