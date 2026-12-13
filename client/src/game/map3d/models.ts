// The 3D models of the map, built in code from simple shapes: no model or image files.
// Castles, villages, the mine, bridge and ruins, and the armies (a figure on a disc in the kingdom's colour,
// with a round badge above it showing what kind of army it is).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { UnitType } from '../../types';
import { drawUnitIcon } from '../unitIcon';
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
  /** One material for every plain-coloured part of a baked model: the colour sits in the vertices. */
  readonly paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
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
  return bake(shadows(g));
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

/** Joins the still parts of a model into one mesh per material, so a rich town costs only a few draw calls. Flags keep waving. */
function bake<T extends THREE.Object3D>(g: T): T {
  g.updateMatrixWorld(true);
  const white = new THREE.Color(1, 1, 1);
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const gone: THREE.Mesh[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || flags.includes(m)) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    geo.applyMatrix4(m.matrixWorld);
    // plain colours go into one mesh painted by vertex; only the textured parts keep their own material
    const std = m.material as THREE.MeshStandardMaterial;
    const plain = std.isMeshStandardMaterial && !std.map && !std.metalness && !std.emissive.getHex() && std.side === THREE.FrontSide;
    const mat = plain ? K().paint : m.material;
    const n = geo.attributes.position.count, tint = new Float32Array(n * 3);
    const c = plain ? std.color : white;
    for (let i = 0; i < n; i++) tint.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const list = by.get(mat) ?? [];
    list.push(geo);
    by.set(mat, list);
    gone.push(m);
  });
  for (const m of gone) {
    m.removeFromParent();
    m.geometry.dispose();
  }
  for (const [mat, list] of by) {
    const all = mergeGeometries(list);
    list.forEach((x) => x.dispose());
    if (!all) continue;
    if (mat !== K().paint) all.deleteAttribute('color');
    const mesh = new THREE.Mesh(all, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

/** A timber-framed house on a stone footing, with a roof in the kingdom's colour, a chimney, a door and shutters. */
function house(color: string, w: number, d: number, hgt: number, extra = 0): THREE.Group {
  const k = K(), g = new THREE.Group();
  const foot = box(w + 0.014, 0.03, d + 0.014, k.stone);
  foot.position.y = 0.012;
  const b = box(w, hgt, d, k.plaster);
  b.position.y = hgt / 2 + 0.02;
  const r = prism(d * 1.32, hgt * 0.95, w * 1.2, k.roof(color));
  r.rotation.y = Math.PI / 2;
  r.position.y = hgt + 0.02;
  // a dark beam under the eaves and along the ridge gives the roof an edge
  const ridge = box(w * 1.22, 0.012, 0.014, k.dark);
  ridge.position.y = hgt * 1.95 + 0.02;
  const ch = box(0.034, 0.13, 0.034, k.stone);
  ch.position.set(w * 0.27, hgt + 0.1, d * 0.16);
  const pot = box(0.04, 0.012, 0.04, k.dark);
  pot.position.set(w * 0.27, hgt + 0.17, d * 0.16);
  const frame = box(0.056, 0.086, 0.006, k.wood);
  frame.position.set(0, 0.062, d / 2 + 0.002);
  const door = box(0.04, 0.074, 0.008, k.dark);
  door.position.set(0, 0.056, d / 2 + 0.004);
  const step = box(0.07, 0.012, 0.03, k.stone);
  step.position.set(0, 0.012, d / 2 + 0.02);
  g.add(foot, b, r, ridge, ch, pot, frame, door, step);
  for (const sx of [-1, 1]) {
    const sh = box(0.012, 0.04, 0.005, k.plain(color));
    sh.position.set(sx * w * 0.36, hgt * 0.62 + 0.02, d / 2 + 0.003);
    g.add(sh);
  }
  if (extra === 1) {
    // a lean-to shed with firewood
    const shed = box(w * 0.5, hgt * 0.55, 0.07, k.wood);
    shed.position.set(-w * 0.2, hgt * 0.28 + 0.01, -d / 2 - 0.035);
    const lid = box(w * 0.56, 0.012, 0.09, k.dark);
    lid.position.set(-w * 0.2, hgt * 0.57, -d / 2 - 0.04);
    lid.rotation.x = -0.3;
    g.add(shed, lid);
    for (let i = 0; i < 3; i++) {
      const log = cyl(0.012, 0.012, 0.06, k.trunk, 6);
      log.rotation.z = Math.PI / 2;
      log.position.set(w * 0.3, 0.014 + (i === 2 ? 0.02 : 0), -d / 2 - 0.03 + (i === 2 ? 0.012 : i * 0.024));
      g.add(log);
    }
  } else if (extra === 2) {
    // a dormer window in the roof
    const dm = box(0.05, 0.05, 0.05, k.plaster);
    dm.position.set(-w * 0.2, hgt * 1.35, d * 0.3);
    const dr = prism(0.07, 0.03, 0.06, k.roof(color));
    dr.position.set(-w * 0.2, hgt * 1.35 + 0.025, d * 0.3);
    g.add(dm, dr);
  }
  return g;
}

/** A small villager: the army figure, smaller, in plain clothes. */
function villager(r: () => number): THREE.Group {
  const cloth = ['#8a5a3a', '#5d7a4a', '#a8763e', '#6a5a7a', '#9a4a3a', '#4a6a8a'];
  const p = person(cloth[(r() * cloth.length) | 0], r() < 0.6 ? 'straw' : 'hood');
  p.scale.setScalar(0.4);
  p.rotation.y = r() * Math.PI * 2;
  return p;
}

function sheep(): THREE.Group {
  const k = K(), g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 1), k.plain('#f4f0e6', { flatShading: true }));
  body.scale.set(1.35, 1, 1);
  body.position.y = 0.04;
  const head = box(0.02, 0.02, 0.02, k.plain('#3a2f2a'));
  head.position.set(0.045, 0.045, 0);
  g.add(body, head);
  for (const [x, z] of [[-0.02, -0.014], [-0.02, 0.014], [0.02, -0.014], [0.02, 0.014]]) {
    const leg = box(0.007, 0.022, 0.007, k.plain('#3a2f2a'));
    leg.position.set(x, 0.011, z);
    g.add(leg);
  }
  return g;
}

function fence(len: number): THREE.Group {
  const k = K(), g = new THREE.Group(), n = Math.max(2, Math.round(len / 0.07) + 1);
  for (let i = 0; i < n; i++) {
    const p = box(0.012, 0.05, 0.012, k.wood);
    p.position.set(-len / 2 + (i * len) / (n - 1), 0.025, 0);
    g.add(p);
  }
  for (const y of [0.022, 0.042]) {
    const rail = box(len, 0.008, 0.006, k.wood);
    rail.position.y = y;
    g.add(rail);
  }
  return g;
}

function well(): THREE.Group {
  const k = K(), g = new THREE.Group();
  const ring = cyl(0.04, 0.045, 0.045, k.stone, 10);
  ring.position.y = 0.022;
  const water = cyl(0.03, 0.03, 0.004, k.plain('#2a5a8a', { roughness: 0.3 }), 10);
  water.position.y = 0.046;
  g.add(ring, water);
  for (const x of [-0.035, 0.035]) {
    const post = box(0.008, 0.09, 0.008, k.wood);
    post.position.set(x, 0.07, 0);
    g.add(post);
  }
  const roof = prism(0.1, 0.035, 0.07, k.wood);
  roof.position.y = 0.11;
  const bucket = cyl(0.01, 0.008, 0.016, k.wood, 6);
  bucket.position.y = 0.07;
  g.add(roof, bucket);
  return g;
}

function scarecrow(): THREE.Group {
  const k = K(), g = new THREE.Group();
  const post = box(0.008, 0.11, 0.008, k.wood);
  post.position.y = 0.055;
  const arms = box(0.08, 0.008, 0.008, k.wood);
  arms.position.y = 0.085;
  const coat = box(0.035, 0.04, 0.014, k.plain('#9a4a3a'));
  coat.position.y = 0.075;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), k.plain('#d8b850'));
  head.position.y = 0.118;
  const hat = cyl(0.004, 0.022, 0.02, k.plain('#4a3018'), 8);
  hat.position.y = 0.136;
  g.add(post, arms, coat, head, hat);
  return g;
}

function cart(): THREE.Group {
  const k = K(), g = new THREE.Group();
  const bed = box(0.08, 0.02, 0.045, k.wood);
  bed.position.y = 0.035;
  const load = box(0.065, 0.02, 0.035, k.plain('#d8b850'));
  load.position.y = 0.055;
  const shaft = box(0.06, 0.006, 0.006, k.wood);
  shaft.position.set(0.065, 0.03, 0);
  g.add(bed, load, shaft);
  for (const z of [-0.027, 0.027]) {
    const wheel = cyl(0.022, 0.022, 0.006, k.dark, 10);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(-0.01, 0.022, z);
    g.add(wheel);
  }
  return g;
}

/** A market stall with a striped awning in the kingdom's colour: a village that has grown. */
function stall(color: string): THREE.Group {
  const k = K(), g = new THREE.Group();
  const table = box(0.1, 0.008, 0.05, k.wood);
  table.position.y = 0.04;
  g.add(table);
  for (const [x, z] of [[-0.045, -0.02], [0.045, -0.02], [-0.045, 0.02], [0.045, 0.02]]) {
    const leg = box(0.007, 0.1, 0.007, k.wood);
    leg.position.set(x, 0.05, z);
    g.add(leg);
  }
  for (let i = 0; i < 4; i++) {
    const strip = box(0.028, 0.006, 0.075, k.plain(i % 2 ? '#fff6e0' : color));
    strip.position.set(-0.042 + i * 0.028, 0.104, 0.004);
    strip.rotation.x = 0.25;
    g.add(strip);
  }
  for (const [x, c] of [[-0.03, '#d04a3a'], [0, '#e8a030'], [0.03, '#7ab040']] as const) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), k.plain(c));
    fruit.position.set(x, 0.052, 0);
    g.add(fruit);
  }
  return g;
}

/** A windmill: the sign of a Farm. The sails stand still (they are part of the baked model). */
function windmill(color: string): THREE.Group {
  const k = K(), g = new THREE.Group();
  const body = cyl(0.045, 0.07, 0.24, k.stone, 10);
  body.position.y = 0.12;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.08, 10), k.roof(color));
  cap.position.y = 0.28;
  const door = box(0.03, 0.05, 0.006, k.dark);
  door.position.set(0, 0.03, 0.068);
  const hub = box(0.016, 0.016, 0.03, k.dark);
  hub.position.set(0, 0.24, 0.06);
  g.add(body, cap, door, hub);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    const spar = box(0.008, 0.17, 0.006, k.wood);
    spar.position.y = 0.085;
    const sail = box(0.04, 0.12, 0.004, k.plain('#f3ead2'));
    sail.position.set(0.022, 0.1, 0);
    arm.add(spar, sail);
    arm.position.set(0, 0.24, 0.075);
    arm.rotation.z = Math.PI / 4 + (i * Math.PI) / 2;
    g.add(arm);
  }
  return g;
}

/** A small chapel with a bell tower: a village that has grown into a little town. */
function chapel(color: string): THREE.Group {
  const k = K(), g = new THREE.Group();
  const nave = box(0.1, 0.1, 0.16, k.stone);
  nave.position.set(0, 0.05, 0.02);
  const roof = prism(0.13, 0.07, 0.17, k.roof(color));
  roof.position.set(0, 0.1, 0.02);
  const tower = box(0.08, 0.3, 0.08, k.stone);
  tower.position.set(0, 0.15, -0.09);
  const bell = box(0.05, 0.04, 0.084, k.dark);
  bell.position.set(0, 0.25, -0.09);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), k.roof(color));
  spire.rotation.y = Math.PI / 4;
  spire.position.set(0, 0.38, -0.09);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), k.gold);
  ball.position.set(0, 0.47, -0.09);
  const door = box(0.03, 0.055, 0.006, k.dark);
  door.position.set(0, 0.03, 0.102);
  g.add(nave, roof, tower, bell, spire, ball, door);
  return g;
}

/** The Inn: a taller house with a second floor, a hanging sign and benches in front. */
function inn(color: string): THREE.Group {
  const k = K(), g = house(color, 0.24, 0.18, 0.21, 2);
  const beam = box(0.242, 0.014, 0.182, k.wood);
  beam.position.y = 0.125;
  const arm = box(0.006, 0.006, 0.07, k.dark);
  arm.position.set(0.09, 0.17, 0.125);
  const sign = box(0.05, 0.04, 0.006, k.plain('#e8b030'));
  sign.position.set(0.09, 0.145, 0.155);
  const mug = box(0.02, 0.02, 0.008, k.plain('#7a4a22'));
  mug.position.set(0.09, 0.145, 0.156);
  const bench = box(0.09, 0.012, 0.02, k.wood);
  bench.position.set(-0.07, 0.03, 0.12);
  const barrel = cyl(0.018, 0.018, 0.04, k.trunk, 8);
  barrel.position.set(0.11, 0.02, 0.11);
  g.add(beam, arm, sign, mug, bench, barrel);
  return g;
}

/** The Barracks: a striped tent, a banner, a rack of spears and an archery target. */
function barracks(color: string): THREE.Group {
  const k = K(), g = new THREE.Group();
  const tent = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.14, 6), k.plain('#efe3c4', { flatShading: true }));
  tent.position.y = 0.07;
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.065, 6), k.plain(color, { flatShading: true }));
  top.position.y = 0.125;
  const flap = box(0.04, 0.07, 0.006, k.dark);
  flap.position.set(0, 0.035, 0.085);
  const pole = cyl(0.005, 0.005, 0.26, k.dark, 5);
  pole.position.set(0.12, 0.13, -0.04);
  const banner = box(0.06, 0.045, 0.004, k.plain(color));
  banner.position.set(0.152, 0.235, -0.04);
  g.add(tent, top, flap, pole, banner);
  for (let i = 0; i < 3; i++) {
    const spear = cyl(0.003, 0.003, 0.13, k.wood, 4);
    spear.position.set(-0.13 + i * 0.012, 0.065, 0.06);
    spear.rotation.z = -0.15 + i * 0.15;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.018, 4), k.metal);
    tip.position.set(-0.13 + i * 0.012 + (-0.15 + i * 0.15) * -0.065, 0.136, 0.06);
    g.add(spear, tip);
  }
  const stand = box(0.008, 0.07, 0.008, k.wood);
  stand.position.set(0.02, 0.035, 0.16);
  g.add(stand);
  ['#f4f0e6', '#d04a3a', '#f4f0e6', '#d04a3a'].forEach((c, i) => {
    const ring = cyl(0.04 - i * 0.01, 0.04 - i * 0.01, 0.006 + i * 0.002, k.plain(c), 12);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0.02, 0.07, 0.165);
    g.add(ring);
  });
  return g;
}

/** How big a village looks: a hamlet (up to 3 families), a village (4 to 6) or a small town (7 and more). */
export function villageSize(families: number): 1 | 2 | 3 {
  return families >= 7 ? 3 : families >= 4 ? 2 : 1;
}

/**
 * A village that grows in clear steps. A hamlet has two timber houses, a well and a vegetable patch; a village has
 * four houses, a wheat field and more people and sheep; a small town adds a chapel with a bell tower.
 * What the child builds is there to see: a windmill for the Farm, a tall house with a sign for the Inn, stalls for
 * the Market, a tent with a banner for the Barracks, and the Walls around it all.
 * `seed` makes every village a little different, always the same for the same place.
 */
export function village(color: string, families: number, buildings: readonly string[] = [], seed = 1): THREE.Group {
  const k = K(), g = new THREE.Group(), r = seeded(seed * 7919 + 13);
  const size = villageSize(families), has = (b: string) => buildings.includes(b);
  const put = <T extends THREE.Object3D>(o: T, x: number, z: number, rot = 0, y = 0): T => {
    o.position.set(x, y, z);
    o.rotation.y = rot;
    g.add(o);
    return o;
  };
  // the trodden yard grows with the village
  put(cyl(0.2 + size * 0.05, 0.23 + size * 0.05, 0.012, k.plain('#b59863', { roughness: 1 }), 14), -0.04, -0.03, 0, 0.006);
  // a vegetable patch from the start
  put(box(0.24, 0.016, 0.2, k.plain('#6f5433', { roughness: 1 })), -0.3, 0.3, -0.05, 0.008);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.014, 0), k.plain(i % 2 ? '#5fa03a' : '#8ab83e', { flatShading: true }));
      put(leaf, -0.39 + i * 0.058, 0.225 + j * 0.05, r() * 3, 0.022);
    }
  }
  put(fence(0.26), -0.445, 0.3, Math.PI / 2);
  // a wheat field with a scarecrow: for a village, or as soon as there is a Farm
  if (size > 1 || has('FARM')) {
    put(box(0.34, 0.03, 0.26, k.field), 0.25, 0.27, 0.06, 0.015);
    put(fence(0.9), 0, 0.445);
    put(fence(0.26), 0.445, 0.3, Math.PI / 2);
    put(scarecrow(), 0.3, 0.3, 0.4 + r(), 0.02);
    for (const [x, z, s] of [[0.1, 0.2, 1], [0.16, 0.36, 0.75]]) {
      const hay = put(cyl(0.012, 0.045, 0.07, k.plain('#d8b850', { flatShading: true }), 8), x, z, 0, 0.03 + 0.035 * s);
      hay.scale.setScalar(s);
    }
  } else put(fence(0.3), -0.3, 0.445);
  if (has('FARM')) put(windmill(color), -0.38, -0.4, 0.5);
  // houses: two in a hamlet, four in a village and a town; the Inn and the Barracks take a house's place
  const spots: [number, number, number, number][] = [[-0.25, -0.2, 0.25, 1], [0.07, -0.31, -0.25, 0.92], [0.35, -0.12, 1.25, 0.8], [-0.37, 0.05, 1.7, 0.7]];
  spots.slice(0, size === 1 ? 2 : 4).forEach(([x, z, rot, s], i) => {
    const turn = rot + (r() - 0.5) * 0.3;
    if (i === 1 && has('INN')) put(inn(color), x, z, turn);
    else if (i === 3 && has('BARRACKS')) return;
    else put(house(color, 0.2 * s + 0.04, 0.16 * s + 0.03, 0.14 * s + 0.03, i === 0 ? 2 : i === 1 ? 1 : 0), x, z, turn);
  });
  if (has('BARRACKS')) put(barracks(color), -0.36, 0.03, 0.6);
  if (size === 3) put(chapel(color), 0.36, -0.38, -0.5);
  put(well(), 0.08, -0.02);
  put(cart(), -0.16, 0.14, 0.5 + r());
  for (let i = 0; i < size; i++) put(sheep(), 0.14 + r() * 0.22, 0.07 + i * 0.03 - r() * 0.02, r() * 6);
  if (has('MARKET')) {
    put(stall(color), -0.1, -0.02, 0.5);
    put(stall(color), 0.21, -0.02, -0.6);
  }
  // villagers in the yard and in the fields: two, three or five
  const people = size === 1 ? 2 : size === 2 ? 3 : 5;
  const stand: [number, number][] = [[-0.03, -0.14], [-0.28, 0.24], [0.16, 0.26], [0.2, -0.1], [-0.2, 0.0]];
  for (let i = 0; i < people; i++) put(villager(r), stand[i][0] + (r() - 0.5) * 0.04, stand[i][1] + (r() - 0.5) * 0.04, r() * 6, i === 1 || i === 2 ? 0.02 : 0.01);
  for (let i = 0; i < 4; i++) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03 + r() * 0.015, 0), k.plain(i % 2 ? '#4f8f3a' : '#6fa544', { flatShading: true }));
    put(bush, 0.4 + r() * 0.05, 0.02 + i * 0.03 - (i > 1 ? 0.5 : 0) + r() * 0.03, r() * 3, 0.02);
  }
  if (has('WALLS')) g.add(outerWalls(k.roof(color)));
  return bake(shadows(g));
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

export { drawUnitIcon } from '../unitIcon';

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

/** A blue shield floating over a castle while castles cannot be taken yet (the first turns of a game). */
export function castleShield(): THREE.Sprite {
  const tex = canvasTex(96, 96, (g) => {
    g.beginPath(); g.moveTo(14, 10); g.lineTo(82, 10); g.lineTo(82, 46); g.quadraticCurveTo(80, 74, 48, 90);
    g.quadraticCurveTo(16, 74, 14, 46); g.closePath();
    g.fillStyle = '#3d8bfd'; g.fill();
    g.lineWidth = 7; g.strokeStyle = '#ffffff'; g.stroke();
    g.fillStyle = '#a9cdff';
    g.beginPath(); g.moveTo(48, 20); g.lineTo(72, 20); g.lineTo(72, 46); g.quadraticCurveTo(70, 66, 48, 78); g.closePath(); g.fill();
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set(0.3, 0.3, 1);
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
  // a second, smaller ball of leaves makes a fuller crown; birches are slim and pale
  const crownB = new THREE.IcosahedronGeometry(0.13, 1); crownB.translate(0.1, 0.36, 0.05);
  const bushGeo = new THREE.IcosahedronGeometry(0.07, 0); bushGeo.translate(0, 0.04, 0);
  const flat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const birch = (p: (typeof spots)[number]) => p.leafy && p.v > 0.72;
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material, list: typeof spots, tint?: (v: number, p: (typeof spots)[number]) => THREE.Color, place?: (p: (typeof spots)[number]) => void) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y - 0.02, p.z);
      dummy.rotation.set(0, p.v * 6, 0);
      dummy.scale.set(p.s, p.s * (0.9 + p.v * 0.25), p.s);
      place?.(p);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (tint) m.setColorAt(i, tint(p.v, p));
    });
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  make(trunk, bark, spots, (_, p) => (birch(p) ? col('#e8e4d8') : col('#6b4424')), (p) => {
    if (birch(p)) dummy.scale.set(p.s * 0.7, p.s * 1.5, p.s * 0.7);
  });
  make(pineA, flat, pines, (v) => col('#24603a').lerp(col('#3a7d3e'), v));
  make(pineB, flat, pines, (v) => col('#2d7040').lerp(col('#4a8f48'), v));
  const leaf = (v: number, p: (typeof spots)[number]) => (birch(p) ? col('#9cc94a').lerp(col('#c9d85a'), (v - 0.72) * 3) : col('#2f7a30').lerp(col('#7fb23a'), v * v * 1.6));
  make(crown, flat, leafy, leaf, (p) => {
    if (birch(p)) {
      dummy.position.y += 0.1 * p.s;
      dummy.scale.set(p.s * 0.72, p.s * 1.15, p.s * 0.72);
    }
  });
  make(crownB, flat, leafy.filter((p) => !birch(p)), (v, p) => leaf(v, p).offsetHSL(0, 0, 0.04));
  // bushes at the foot of some trees
  make(bushGeo, flat, spots.filter((p) => (p.v * 10) % 1 < 0.35), (v) => col('#3f7f35').lerp(col('#7aa63e'), v), (p) => {
    dummy.position.x += Math.cos(p.v * 40) * 0.13;
    dummy.position.z += Math.sin(p.v * 40) * 0.13;
    dummy.scale.set(p.s * 0.9, p.s * 0.7, p.s * 0.9);
  });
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
