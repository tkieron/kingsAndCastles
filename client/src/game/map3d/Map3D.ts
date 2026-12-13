// The map as a 3D scene (WebGL, three.js): land with hills, mountains and water, sunlight and shadows,
// castles, villages and armies as small models. It shows the same game state and the same plans as the
// flat map (MapCanvas) and reports clicks as fields, so the game rules do not care which map is shown.
import * as THREE from 'three';
import type { GameState, Pos } from '../../types';
import { samePos, territory } from '../rules';
import type { Overlay } from '../MapCanvas';
import { army, bridge, castle, castleShield, flags, grain, mine, rocks, ruins, trees, vassalCrown, village, villageSize, waterNormals } from './models';
import { borderSides, codeAt, fbm, fieldAt, heightAt, inMap, isWater, MARGIN, seeded, WATER_Y } from './terrain';

/** The camera looks down at this angle (radians above the ground). */
const TILT = 0.62;
/** Pixels across one field when the map opens (a field is about this wide on screen, times √2). */
const START_PX = 56;

/** Castles cannot be taken yet this turn (the first turns of a game). */
function protectedNow(state: GameState): boolean {
  return state.turn <= (state.castleProtectedUntilTurn ?? 0);
}

export class Map3D {
  readonly el = document.createElement('div');
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly sun = new THREE.DirectionalLight(0xfff1d6, 2.7 * Math.PI);
  private readonly hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a6a3a, 0.5 * Math.PI);
  private readonly target = new THREE.Vector3();
  private goal?: THREE.Vector3;
  private az = Math.PI / 4;
  private azGoal = Math.PI / 4;
  /** World units visible from top to bottom. */
  private viewH = 12;
  private state?: GameState;
  private overlay: Overlay = { moves: [], attacks: [], building: [], letters: {} };
  private mapKey = '';
  private townKey = '';
  private armyKey = '';
  private groundKey = '';
  private land?: THREE.Group;
  private towns = new THREE.Group();
  private armies = new THREE.Group();
  private terrain?: THREE.Mesh;
  private water?: THREE.Mesh;
  private waterTex?: THREE.Texture;
  private ground?: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; px: number };
  private readonly ring: THREE.Mesh;
  private readonly arrow: THREE.Mesh;
  private needs = true;
  /** Only the water and the flags moved: draw again, but the shadows stay as they are. */
  private anim = false;
  /** Counting frames for a few seconds, to notice a device that cannot keep up with the 3D map. */
  private pace?: { from: number; prev: number; frames: number };
  private paceDone = false;
  private ringSize = 1;
  private readonly tick: number;
  private frame = 0;
  private last = 0;
  private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly resizer = new ResizeObserver(() => this.resize());
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private drag?: { x: number; y: number; tx: number; tz: number; moved: boolean; pinch?: number; viewH: number };

  constructor(private readonly onClick: (p: Pos) => void, private readonly onView: () => void = () => {}, private readonly onSlow: () => void = () => {}) {
    this.el.className = 'map3d';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // shadows are half of the work, so they are drawn again only when the land, the towns, the armies or the view change
    this.renderer.shadowMap.autoUpdate = false;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'map3d-canvas';
    this.canvas.setAttribute('role', 'img');
    this.el.append(this.canvas);

    this.scene.fog = new THREE.Fog(0xcfe3f2, 48, 95);
    this.sun.castShadow = true;
    // phones get a smaller shadow map and slower water, to save battery
    const small = typeof matchMedia === 'function' && matchMedia('(max-width: 900px)').matches;
    this.tick = small ? 66 : 33;
    this.sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.towns, this.armies);

    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd23f, toneMapped: false }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;
    this.scene.add(this.ring);
    // Grosik's arrow: a gold cone pointing down at the hinted field
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), new THREE.MeshStandardMaterial({ color: 0xffd400, emissive: 0x6a5000, roughness: 0.4 }));
    this.arrow.rotation.x = Math.PI;
    this.arrow.visible = false;
    this.scene.add(this.arrow);

    this.listen();
    this.resizer.observe(this.el);
    this.loop(0);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizer.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  update(state: GameState, overlay: Overlay): void {
    const first = !this.state;
    this.state = state;
    this.overlay = overlay;
    const mk = state.map.rows.join('') + JSON.stringify(state.map.improvements) + JSON.stringify(state.map.ruins);
    if (mk !== this.mapKey) {
      this.mapKey = mk;
      this.groundKey = '';
      this.buildLand(state);
    }
    const colour = new Map(state.kingdoms.map((k) => [k.id, k.color]));
    const tk = JSON.stringify(state.settlements.map((s) => [s.pos, s.owner, s.castle, s.castle ? 0 : villageSize(s.families), s.castle ? s.buildings.includes('WALLS') : [...s.buildings].sort(), colour.get(s.owner)]))
      + JSON.stringify(state.kingdoms.map((k) => k.overlord ?? '')) + (protectedNow(state) ? 'shield' : '');
    if (tk !== this.townKey) {
      this.townKey = tk;
      this.buildTowns(state, colour);
    }
    const sel = overlay.selected;
    const ak = JSON.stringify(state.units.map((u) => [u.id, u.pos, u.type, colour.get(u.owner), !!sel && samePos(sel, u.pos)]));
    if (ak !== this.armyKey) {
      this.armyKey = ak;
      this.buildArmies(state, colour, sel);
    }
    // the ground drawing is a big picture: drawn again only when what it shows has changed (not for blinking)
    const { blink: _blink, ...plans } = overlay;
    const gk = this.townKey + JSON.stringify(plans, (_k, v) => (v instanceof Set ? [...v] : v));
    if (gk !== this.groundKey) {
      this.groundKey = gk;
      this.paintGround(state, colour);
    }
    this.placeMarks(state);
    if (first) {
      this.target.set(state.map.width / 2, 0, state.map.height / 2);
      this.resize();
    }
    this.needs = true;
  }

  // ---------------- camera ----------------

  /** Bigger or smaller fields: steps > 0 zoom in. */
  zoomBy(steps: number): void {
    const h = this.el.clientHeight || 600;
    this.viewH = Math.max(h / 220, Math.min(h / 26, this.viewH / Math.pow(1.25, steps)));
    this.resize();
    this.onView();
  }

  /** Turn the map a quarter round (dir 1 = clockwise). */
  rotate(dir: number): void {
    this.azGoal += (dir * Math.PI) / 2;
    this.needs = true;
  }

  centreOn(p: Pos, up = 0.5): void {
    const goal = new THREE.Vector3(p.x + 0.5, 0, p.y + 0.5);
    // on a phone the card covers the bottom, so the field goes higher up
    if (up !== 0.5) {
      const fwd = new THREE.Vector3(-Math.sin(this.az), 0, -Math.cos(this.az));
      goal.addScaledVector(fwd, -((0.5 - up) * this.viewH) / Math.sin(TILT));
    }
    this.goal = goal;
    this.needs = true;
  }

  /** Where a field is on screen, in pixels from the top left of the map, for placing the card beside it. */
  fieldBox(p: Pos): { left: number; top: number; right: number; bottom: number } {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const map = this.state?.map;
    for (const [dx, dz, up] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0.5, 0.5, 0.9]]) {
      const x = p.x + dx, z = p.y + dz;
      const v = new THREE.Vector3(x, (map ? heightAt(map, Math.min(x, p.x + 0.99), Math.min(z, p.y + 0.99)) : 0) + up, z).project(this.camera);
      const sx = ((v.x + 1) / 2) * w, sy = ((1 - v.y) / 2) * h;
      left = Math.min(left, sx); right = Math.max(right, sx); top = Math.min(top, sy); bottom = Math.max(bottom, sy);
    }
    return { left, top, right, bottom };
  }

  private resize(): void {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    if (!this.sized) {
      this.sized = true;
      this.viewH = h / START_PX;
    }
    this.renderer.setSize(w, h, false);
    const a = w / h;
    this.camera.left = (-this.viewH * a) / 2;
    this.camera.right = (this.viewH * a) / 2;
    this.camera.top = this.viewH / 2;
    this.camera.bottom = -this.viewH / 2;
    this.camera.updateProjectionMatrix();
    this.needs = true;
  }
  private sized = false;

  private placeCamera(): void {
    const d = 40;
    const t = this.target;
    this.camera.position.set(t.x + Math.sin(this.az) * Math.cos(TILT) * d, t.y + Math.sin(TILT) * d, t.z + Math.cos(this.az) * Math.cos(TILT) * d);
    this.camera.lookAt(t);
    // the sun follows the view, so shadows stay sharp around what the child looks at
    this.sun.position.set(t.x + 9, 14, t.z + 7);
    this.sun.target.position.copy(t);
    const sc = this.sun.shadow.camera;
    const r = Math.max(8, this.viewH * 1.1);
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 60;
    sc.updateProjectionMatrix();
  }

  private clampTarget(): void {
    const m = this.state?.map;
    if (!m) return;
    this.target.x = Math.max(-1, Math.min(m.width + 1, this.target.x));
    this.target.z = Math.max(-1, Math.min(m.height + 1, this.target.z));
  }

  // ---------------- pointer ----------------

  private listen(): void {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.setPointerCapture(e.pointerId);
      this.goal = undefined;
      this.drag = { x: e.clientX, y: e.clientY, tx: this.target.x, tz: this.target.z, moved: this.pointers.size > 1, viewH: this.viewH };
      if (this.pointers.size === 2) this.drag.pinch = this.spread();
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const d = this.drag;
      if (!d) return;
      if (d.pinch && this.pointers.size === 2) {
        const h = this.el.clientHeight || 600;
        this.viewH = Math.max(h / 220, Math.min(h / 26, (d.viewH * d.pinch) / Math.max(10, this.spread())));
        this.resize();
        return;
      }
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > 6) d.moved = true;
      if (!d.moved) return;
      c.classList.add('dragging');
      const wpp = this.viewH / (this.el.clientHeight || 1);
      const right = new THREE.Vector3(Math.cos(this.az), 0, -Math.sin(this.az));
      const fwd = new THREE.Vector3(-Math.sin(this.az), 0, -Math.cos(this.az));
      this.target.set(d.tx, 0, d.tz).addScaledVector(right, -dx * wpp).addScaledVector(fwd, (dy * wpp) / Math.sin(TILT));
      this.clampTarget();
      this.needs = true;
      this.onView();
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      c.classList.remove('dragging');
      const d = this.drag;
      if (d && !d.moved && this.pointers.size === 0) this.pick(e.clientX, e.clientY);
      if (this.pointers.size === 0) this.drag = undefined;
      else if (d) d.moved = true;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => {
      this.pointers.delete(e.pointerId);
      this.drag = undefined;
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(e.deltaY < 0 ? 0.5 : -0.5);
    }, { passive: false });
  }

  private spread(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 1;
  }

  private readonly ray = new THREE.Raycaster();

  /** A click: an army or town under the pointer first (they stand up from the ground), else the ground. */
  private pick(cx: number, cy: number): void {
    const s = this.state;
    if (!s) return;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    for (const group of [this.armies, this.towns]) {
      const hit = this.ray.intersectObjects(group.children, true)[0];
      if (hit) {
        let o: THREE.Object3D | null = hit.object;
        while (o && !o.userData.pos) o = o.parent;
        if (o?.userData.pos) return this.onClick(o.userData.pos as Pos);
      }
    }
    const hit = this.terrain && this.ray.intersectObject(this.terrain)[0];
    const f = hit && fieldAt(s.map, hit.point.x, hit.point.z);
    if (f) this.onClick(f);
  }

  // ---------------- building the scene ----------------

  private buildLand(state: GameState): void {
    if (this.land) {
      this.scene.remove(this.land);
      this.land.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    // 6 steps to a field (5 on a phone): the land and its drawing layer are most of the triangles in the scene
    const map = state.map, M = MARGIN, gw = map.width + 2 * M, gh = map.height + 2 * M, seg = this.tick > 40 ? 5 : 6;
    const land = new THREE.Group();
    const geo = new THREE.PlaneGeometry(gw, gh, gw * seg, gh * seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(-M + gw / 2, 0, -M + gh / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(map, pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal, colors = new Float32Array(pos.count * 3);
    const C = (hex: string) => new THREE.Color(hex);
    const P = { g1: C('#5f9a32'), g2: C('#7fb244'), dry: C('#a3a84e'), forest: C('#4d7f2e'), sand: C('#d9c58a'), mud: C('#8f7d55'), rock: C('#8a857a'), rock2: C('#6d6a63'), snow: C('#f4f6f8'), bed: C('#8b7a52') };
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), c = codeAt(map, Math.floor(x), Math.floor(z)), slope = 1 - nrm.getY(i);
      const n = fbm(x * 1.6, z * 1.6);
      tmp.copy(P.g1).lerp(P.g2, n);
      if (c === 'F') tmp.lerp(P.forest, 0.7);
      if (c === 'H') tmp.lerp(P.dry, Math.min(1, 0.25 + y * 0.8));
      if (y < WATER_Y + 0.07) tmp.copy(P.sand).lerp(P.mud, Math.min(1, (WATER_Y + 0.07 - y) * 4));
      if (y < WATER_Y - 0.12) tmp.copy(P.bed);
      if (slope > 0.25 || (c === 'A' && y > 0.45)) tmp.lerp(P.rock, Math.min(1, slope * 2 + (c === 'A' ? 0.6 : 0))).lerp(P.rock2, n * 0.5);
      if (c === 'A' && y > 1.05 - n * 0.25) tmp.lerp(P.snow, 0.92);
      if (!inMap(map, Math.floor(x), Math.floor(z))) tmp.multiplyScalar(0.86);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const g = grain();
    g.repeat.set(gw * 1.5, gh * 1.5);
    this.terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: g, roughness: 0.95 }));
    this.terrain.receiveShadow = true;
    land.add(this.terrain);

    // the ground drawing (borders, grid, plans) lies on a copy of the land just above it
    const px = Math.max(16, Math.min(48, Math.floor(4096 / Math.max(gw, gh))));
    const gc = document.createElement('canvas');
    gc.width = gw * px;
    gc.height = gh * px;
    const tex = new THREE.CanvasTexture(gc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.ground = { canvas: gc, tex, px };
    const og = geo.clone();
    const op = og.attributes.position, uv = og.attributes.uv;
    for (let i = 0; i < op.count; i++) {
      op.setY(i, op.getY(i) + 0.012);
      uv.setXY(i, (op.getX(i) + M) / gw, 1 - (op.getZ(i) + M) / gh);
    }
    const over = new THREE.Mesh(og, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
    over.renderOrder = 2;
    land.add(over);

    this.waterTex = waterNormals();
    this.waterTex.repeat.set(gw / 2, gh / 2);
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gh).rotateX(-Math.PI / 2).translate(-M + gw / 2, WATER_Y, -M + gh / 2),
      new THREE.MeshPhongMaterial({ color: 0x1c64a8, specular: 0xcfe8ff, shininess: 120, normalMap: this.waterTex, normalScale: new THREE.Vector2(0.5, 0.5), transparent: true, opacity: 0.9 }),
    );
    this.water.receiveShadow = true;
    land.add(this.water);

    // trees, rocks; nothing grows where a town stands
    const towns = new Set(state.settlements.map((s) => `${s.pos.x},${s.pos.y}`));
    const tr: Parameters<typeof trees>[0] = [];
    const rk: Parameters<typeof rocks>[0] = [];
    for (let j = -M; j < map.height + M; j++) {
      for (let i = -M; i < map.width + M; i++) {
        const c = codeAt(map, i, j), r = seeded(i * 977 + j * 131 + 17);
        if (towns.has(`${i},${j}`)) continue;
        if (c === 'F') {
          const n = 6 + ((r() * 3) | 0);
          for (let k = 0; k < n; k++) {
            const x = i + 0.12 + r() * 0.76, z = j + 0.12 + r() * 0.76;
            tr.push({ x, z, y: heightAt(map, x, z), leafy: r() >= 0.65, s: 0.8 + r() * 0.5, v: r() });
          }
        } else if (c === 'M' && !inMap(map, i, j) && r() < 0.18) {
          const x = i + 0.2 + r() * 0.6, z = j + 0.2 + r() * 0.6;
          tr.push({ x, z, y: heightAt(map, x, z), leafy: true, s: 0.8 + r() * 0.3, v: r() });
        }
        if (c === 'A' || c === 'H') {
          const n = c === 'A' ? 5 : r() < 0.5 ? 1 : 0;
          for (let k = 0; k < n; k++) {
            const x = i + 0.1 + r() * 0.8, z = j + 0.1 + r() * 0.8;
            rk.push({ x, z, y: heightAt(map, x, z), s: 0.6 + r() * 1.2, v: r() });
          }
        }
      }
    }
    land.add(trees(tr), rocks(rk));

    for (const imp of map.improvements) {
      if (imp.building === 'BRIDGE') {
        // the deck crosses the river: along x when the water runs north-south here
        const ns = isWater(codeAt(map, imp.pos.x, imp.pos.y - 1)) || isWater(codeAt(map, imp.pos.x, imp.pos.y + 1));
        const b = bridge(ns);
        b.position.set(imp.pos.x + 0.5, 0.02, imp.pos.y + 0.5);
        land.add(b);
      } else if (imp.building === 'GOLD_MINE') {
        const m = mine();
        m.position.set(imp.pos.x + 0.5, heightAt(map, imp.pos.x + 0.5, imp.pos.y + 0.5), imp.pos.y + 0.5);
        m.rotation.y = 0.3;
        land.add(m);
      }
    }
    for (const p of map.ruins) {
      const r = ruins();
      r.position.set(p.x + 0.5, heightAt(map, p.x + 0.5, p.y + 0.5), p.y + 0.5);
      r.userData.pos = p;
      land.add(r);
    }
    this.land = land;
    this.scene.add(land);
  }

  private buildTowns(state: GameState, colour: Map<string, string>): void {
    clear(this.towns);
    flags.length = 0;
    for (const s of state.settlements) {
      const c = colour.get(s.owner) ?? '#ffffff';
      const walls = s.buildings.includes('WALLS');
      const o = s.castle ? castle(c, walls) : village(c, s.families, s.buildings, s.pos.x * 131 + s.pos.y * 17);
      o.position.set(s.pos.x + 0.5, heightAt(state.map, s.pos.x + 0.5, s.pos.y + 0.5), s.pos.y + 0.5);
      o.userData.pos = s.pos;
      const lord = s.castle ? state.kingdoms.find((k) => k.id === s.owner)?.overlord : undefined;
      if (lord) {
        const crown = vassalCrown(colour.get(lord) ?? '#ffffff');
        crown.position.set(-0.3, 1.05, -0.3);
        o.add(crown);
      }
      if (s.castle && protectedNow(state)) {
        const shield = castleShield();
        shield.position.set(0.3, 1.05, -0.3);
        o.add(shield);
      }
      this.towns.add(o);
    }
  }

  private buildArmies(state: GameState, colour: Map<string, string>, sel?: Pos): void {
    clear(this.armies);
    for (const u of state.units) {
      const selected = !!sel && samePos(sel, u.pos);
      const o = army(u.type, colour.get(u.owner) ?? '#888888', selected);
      // an army inside a castle or village stands smaller at the corner nearest the viewer, so the town stays visible
      o.userData.town = state.settlements.some((s) => samePos(s.pos, u.pos));
      if (o.userData.town) {
        o.scale.setScalar(0.75);
        const b = o.children.find((c) => (c as THREE.Sprite).isSprite);
        b?.scale.set(0.3 / 0.75, 0.3 / 0.75, 1);
      }
      o.rotation.y = -Math.PI / 4;
      o.userData.pos = u.pos;
      this.armies.add(o);
    }
    this.standArmies();
  }

  /** Where armies stand: in the middle of their field, or in a town at the corner facing the camera. */
  private standArmies(): void {
    const map = this.state?.map;
    if (!map) return;
    const ox = Math.sin(this.az) * 0.42, oz = Math.cos(this.az) * 0.42;
    for (const o of this.armies.children) {
      const p = o.userData.pos as Pos;
      const dx = o.userData.town ? ox : 0, dz = o.userData.town ? oz : 0;
      o.position.set(p.x + 0.5 + dx, heightAt(map, p.x + 0.5 + dx, p.y + 0.5 + dz), p.y + 0.5 + dz);
    }
    this.placeMarks(this.state!);
  }

  /** Borders, grid and the child's plans, painted onto the ground. */
  private paintGround(state: GameState, colour: Map<string, string>): void {
    const gr = this.ground;
    const g = gr?.canvas.getContext('2d');
    if (!gr || !g) return;
    const map = state.map, P = gr.px, M = MARGIN;
    const X = (x: number) => (x + M) * P, Y = (y: number) => (y + M) * P;
    g.clearRect(0, 0, gr.canvas.width, gr.canvas.height);
    // outside the real map: a soft veil
    g.fillStyle = 'rgba(30,40,60,.22)';
    g.fillRect(0, 0, gr.canvas.width, gr.canvas.height);
    g.clearRect(X(0), Y(0), map.width * P, map.height * P);
    // grid, so children can count fields
    g.strokeStyle = 'rgba(20,30,10,.16)';
    g.lineWidth = Math.max(1, P / 32);
    g.beginPath();
    for (let x = 0; x <= map.width; x++) { g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(map.height)); }
    for (let y = 0; y <= map.height; y++) { g.moveTo(X(0), Y(y)); g.lineTo(X(map.width), Y(y)); }
    g.stroke();
    // land: a light tint and a border in the kingdom's colour with a white edge
    const owner = territory(state);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const o = owner[y][x];
      if (!o) continue;
      g.fillStyle = hexA(colour.get(o) ?? '#ffffff', 0.16);
      g.fillRect(X(x), Y(y), P, P);
    }
    for (const pass of [0, 1]) for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const o = owner[y][x];
      if (!o) continue;
      const e = (pass ? 7 : 12) * (P / 64), ins = (pass ? 4 : 1) * (P / 64);
      g.fillStyle = pass ? colour.get(o) ?? '#ffffff' : 'rgba(255,255,255,.9)';
      const b = borderSides(owner, x, y);
      if (b.n) g.fillRect(X(x), Y(y) + ins, P, e);
      if (b.s) g.fillRect(X(x), Y(y + 1) - ins - e, P, e);
      if (b.w) g.fillRect(X(x) + ins, Y(y), e, P);
      if (b.e) g.fillRect(X(x + 1) - ins - e, Y(y), e, P);
    }
    const o = this.overlay, k = P / 64;
    const rr = (x: number, y: number, ins: number, rad: number) => {
      g.beginPath();
      const a = X(x) + ins * k, b = Y(y) + ins * k, s = P - 2 * ins * k;
      if (typeof g.roundRect === 'function') g.roundRect(a, b, s, s, rad * k);
      else g.rect(a, b, s, s);
    };
    g.setLineDash([10 * k, 7 * k]);
    g.lineWidth = 4 * k;
    for (const key of o.reach ?? []) {
      const [x, y] = key.split(',').map(Number);
      rr(x, y, 9, 10);
      g.fillStyle = 'rgba(255,255,255,.28)';
      g.fill();
      g.strokeStyle = '#ffffff';
      g.stroke();
    }
    g.setLineDash([]);
    for (const key of o.targets ?? []) {
      const [x, y] = key.split(',').map(Number);
      rr(x, y, 5, 12);
      g.fillStyle = 'rgba(255,40,40,.25)';
      g.fill();
      g.lineWidth = 6 * k;
      g.strokeStyle = '#ff3b3b';
      g.stroke();
    }
    if (o.selected) {
      rr(o.selected.x, o.selected.y, 4, 14);
      g.lineWidth = 6 * k;
      g.strokeStyle = '#ffd23f';
      g.stroke();
    }
    // planned moves: a dotted line ending in a dot; attacks: a red line and a cross
    const mid = (p: Pos) => [X(p.x) + P / 2, Y(p.y) + P / 2] as const;
    g.lineCap = 'round';
    for (const m of o.moves) {
      g.strokeStyle = 'rgba(255,255,255,.95)';
      g.lineWidth = 7 * k;
      g.setLineDash([14 * k, 12 * k]);
      g.beginPath();
      g.moveTo(...mid(m.from));
      for (const p of m.path) g.lineTo(...mid(p));
      g.stroke();
      g.setLineDash([]);
      const end = m.path[m.path.length - 1];
      if (end) {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(...mid(end), 10 * k, 0, Math.PI * 2);
        g.fill();
      }
    }
    for (const a of o.attacks) {
      g.strokeStyle = '#e0414b';
      g.lineWidth = 7 * k;
      g.beginPath();
      g.moveTo(...mid(a.from));
      g.lineTo(...mid(a.to));
      g.stroke();
      const [tx, ty] = mid(a.to), d = P / 5;
      g.lineWidth = 9 * k;
      g.beginPath();
      g.moveTo(tx - d, ty - d); g.lineTo(tx + d, ty + d);
      g.moveTo(tx + d, ty - d); g.lineTo(tx - d, ty + d);
      g.stroke();
      if (a.extra) {
        const bx = X(a.to.x) + 3 * k, by = Y(a.to.y) + 3 * k;
        g.fillStyle = a.extra > 0 ? '#e0414b' : '#5b6b7a';
        g.fillRect(bx, by, 26 * k, 19 * k);
        g.fillStyle = '#ffffff';
        g.font = `800 ${Math.round(15 * k)}px Nunito, 'Segoe UI', Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(a.extra > 0 ? `+${a.extra}` : `−${-a.extra}`, bx + 13 * k, by + 10 * k);
      }
    }
    // a hammer mark where something will be built
    for (const p of o.building) {
      const bx = X(p.x) + P * 0.66, by = Y(p.y) + P * 0.05;
      g.fillStyle = '#f2b134';
      g.fillRect(bx, by, P * 0.3, P * 0.3);
      g.strokeStyle = '#0a0916';
      g.lineWidth = 2 * k;
      g.strokeRect(bx, by, P * 0.3, P * 0.3);
      g.fillStyle = '#0a0916';
      g.font = `800 ${Math.round(P * 0.26)}px Nunito, 'Segoe UI', Arial, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('+', bx + P * 0.15, by + P * 0.16);
    }
    if (o.hint) {
      g.lineWidth = 9 * k;
      g.strokeStyle = '#ffd400';
      g.strokeRect(X(o.hint.x) + 2 * k, Y(o.hint.y) + 2 * k, P - 4 * k, P - 4 * k);
    }
    gr.tex.needsUpdate = true;
  }

  private placeMarks(state: GameState): void {
    const sel = this.overlay.selected;
    const onArmy = sel && state.units.some((u) => samePos(u.pos, sel));
    this.ring.visible = !!onArmy;
    if (sel && onArmy) {
      const inTown = state.settlements.some((s) => samePos(s.pos, sel));
      const d = inTown ? 0.3 : 0;
      this.ring.position.set(sel.x + 0.5 + d, heightAt(state.map, sel.x + 0.5 + d, sel.y + 0.5 + d) + 0.03, sel.y + 0.5 + d);
      this.ringSize = inTown ? 0.7 : 1;
      this.ring.scale.setScalar(this.ringSize);
    }
    const h = this.overlay.hint;
    this.arrow.visible = !!h;
    if (h) this.arrow.position.set(h.x + 0.5, heightAt(state.map, h.x + 0.5, h.y + 0.5) + 1.45 + (this.overlay.blink ? 0.12 : 0), h.y + 0.5);
  }

  // ---------------- drawing ----------------

  /** Three seconds after the start counts frames for four seconds; a tab in the background starts the count again. */
  private watchPace(now: number): void {
    if (this.paceDone || this.still || now === 0) return;
    const p = this.pace;
    if (!p || now - p.prev > 4000 || document.hidden) {
      this.pace = { from: now + 3000, prev: now, frames: 0 };
      return;
    }
    p.prev = now;
    if (now < p.from) return;
    p.frames++;
    if (now - p.from < 4000) return;
    this.paceDone = true;
    if (tooSlow(p.frames, now - p.from)) this.onSlow();
  }

  private loop(now: number): void {
    this.frame = requestAnimationFrame((t) => this.loop(t));
    if (!this.el.isConnected) return;
    this.watchPace(now);
    if (Math.abs(this.azGoal - this.az) > 0.001) {
      this.az += (this.azGoal - this.az) * 0.15;
      this.standArmies();
      this.needs = true;
      this.onView();
    } else this.az = this.azGoal;
    if (this.goal) {
      this.target.lerp(this.goal, 0.15);
      if (this.target.distanceTo(this.goal) < 0.01) this.goal = undefined;
      this.clampTarget();
      this.needs = true;
      this.onView();
    }
    // water and flags move about 30 times a second (15 on a phone); nothing else is drawn while nothing changes
    if (!this.still && now - this.last > this.tick) {
      const t = now / 1000;
      this.waterTex?.offset.set(t * 0.015, t * 0.01);
      flags.forEach((f, i) => {
        const p = f.geometry.attributes.position;
        for (let j = 0; j < p.count; j++) {
          const x = p.getX(j);
          p.setZ(j, Math.sin(x * 30 - t * 6 + i) * 0.1 * x);
        }
        p.needsUpdate = true;
      });
      this.ring.scale.setScalar(this.ringSize * (1 + Math.sin(t * 4) * 0.04));
      this.anim = true;
    }
    if (!this.needs && !this.anim) return;
    if (this.needs) this.renderer.shadowMap.needsUpdate = true;
    this.needs = false;
    this.anim = false;
    this.last = now;
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
  }
}

/** Says whether a device is too slow for the 3D map: fewer than about 15 frames a second over the measured time. */
export function tooSlow(frames: number, ms: number): boolean {
  return ms > 0 && (frames * 1000) / ms < 15;
}

function clear(g: THREE.Group): void {
  for (const c of [...g.children]) {
    g.remove(c);
    c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}

function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
