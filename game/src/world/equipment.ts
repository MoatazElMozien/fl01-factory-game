// Detailed equipment, built procedurally at the exact footprint of every Revit equipment box.
// The Revit meshes stay in the scene (invisible) for picking and collision; what you see is built
// here from parts, then merged into one mesh per material so the whole hall is a few dozen draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, solid } from '../engine/assets';
import type { Equip } from './factory';

// ------------------------------------------------------------------ materials
const C = {
  body: () => pbr('paint_metal', 1.2, { color: 0xc4cad0, paint: true, metal: .35, rough: .6, env: 1.1 }),
  bodyDark: () => pbr('paint_metal', 1.2, { color: 0x3a4048, paint: true, metal: .35, rough: .7 }),
  steel: () => solid(0x9aa3ad, .35, .85),
  chrome: () => solid(0xd7dde3, .18, 1),
  rubber: () => solid(0x1c1e21, .8, 0),
  red: () => solid(0xc8322d, .45, .1), amber: () => solid(0xf0a020, .45, .1), green: () => solid(0x2fae5a, .45, .1),
  yellow: () => solid(0xf2c230, .5, .1), orange: () => solid(0xee7a1b, .5, .2),
  glass: () => new THREE.MeshStandardMaterial({ color: 0x9cc0d6, roughness: .05, metalness: .2, transparent: true, opacity: .32, envMapIntensity: 1.5, depthWrite: false }),
  cavity: () => solid(0x22262b, .7, .4),
  frame: () => solid(0x4a5058, .5, .6),
  topSteel: () => pbr('paint_metal2', 1.2, { color: 0x9da5ad, paint: true, metal: .45, rough: .55 }),
  topESD: () => solid(0x4f6f93, .7, 0), topWood: () => pbr('wood', 1, { color: 0xd8b98f }),
  laminate: () => solid(0xe8e4dc, .55, 0), peg: () => solid(0x7f868d, .7, .2),
  rackBlue: () => solid(0x2b5fb5, .5, .3), rackOrange: () => solid(0xe8781c, .5, .3), shelfGrey: () => solid(0x8c949c, .45, .5),
  card: () => pbr('cardboard', .6, { color: 0xffffff }), wood: () => pbr('wood', 1, { color: 0xc9a77a }),
  toteBlue: () => solid(0x2f73d6, .55, 0), toteGrey: () => solid(0x7d858d, .6, 0), toteRed: () => solid(0xc83a32, .55, 0), toteGreen: () => solid(0x2e9a58, .55, 0),
  alu: () => solid(0xc9cfd5, .3, .9), brass: () => solid(0xc9a03c, .3, .9), sack: () => solid(0xe9e5da, .9, 0),
  locker: () => pbr('paint_metal2', 1, { color: 0x8fa9c6, paint: true, metal: .3, rough: .6 }),
  seat: () => solid(0x2e333b, .6, 0), ceramic: () => solid(0xf4f4f1, .15, 0), lamp: () => solid(0xfff4dd, .3, 0, { emissive: 0xfff1d6, emissiveIntensity: 1.5 }),
  screen: () => new THREE.MeshStandardMaterial({ color: 0x0b1320, emissive: 0xffffff, emissiveMap: hmiTexture(), emissiveIntensity: 1.1, roughness: .2 }),
  monitor: () => new THREE.MeshStandardMaterial({ color: 0x0b1320, emissive: 0xffffff, emissiveMap: deskTexture(), emissiveIntensity: .9, roughness: .2 }),
  shadow: () => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .5, depthWrite: false, alphaMap: blobTexture(), polygonOffset: true, polygonOffsetFactor: -3 })
};
const mats = new Map<string, THREE.Material>();
const mat = (k: keyof typeof C) => { let m = mats.get(k); if (!m) { m = C[k](); mats.set(k, m); } return m; };

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _hmi: THREE.Texture, _desk: THREE.Texture, _blob: THREE.Texture;
function hmiTexture() {
  return _hmi ??= canvasTex(256, 192, g => {
    g.fillStyle = '#0c1a2b'; g.fillRect(0, 0, 256, 192); g.fillStyle = '#1e5fa8'; g.fillRect(0, 0, 256, 22);
    g.fillStyle = '#cfe3ff'; g.font = 'bold 14px sans-serif'; g.fillText('PROGRAM  O1025', 8, 16);
    g.font = '13px monospace'; g.fillStyle = '#9fd0ff';
    ['X  12.500', 'Z -48.210', 'S  2800', 'F  0.18'].forEach((s, i) => g.fillText(s, 10, 46 + i * 20));
    g.fillStyle = '#2fd07a'; g.fillRect(140, 36, 100, 14); g.fillStyle = '#123'; g.fillRect(140, 60, 100, 8); g.fillStyle = '#f0b030'; g.fillRect(140, 60, 64, 8);
    for (let i = 0; i < 6; i++) { g.fillStyle = '#28425f'; g.fillRect(8 + i * 41, 160, 37, 22); }
  });
}
function deskTexture() {
  return _desk ??= canvasTex(256, 160, g => {
    g.fillStyle = '#f2f4f7'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#1f3b63'; g.fillRect(0, 0, 256, 18);
    g.fillStyle = '#c9d3df'; for (let i = 0; i < 7; i++) g.fillRect(10, 28 + i * 17, 236, 11);
    g.fillStyle = '#3d7cf0'; g.fillRect(170, 28, 76, 45);
  });
}
function blobTexture() {
  return _blob ??= canvasTex(128, 128, g => {
    const r = g.createRadialGradient(64, 64, 10, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.55, '#aaa'); r.addColorStop(1, '#000');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
}

// ------------------------------------------------------------------ builder
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const cylCache = new Map<number, THREE.BufferGeometry>();
const unitCyl = (seg: number) => { let g = cylCache.get(seg); if (!g) { g = new THREE.CylinderGeometry(1, 1, 1, seg).toNonIndexed(); cylCache.set(seg, g); } return g; };
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1).toNonIndexed();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

class Kit {
  map = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, m: THREE.Material, mx: THREE.Matrix4) {
    const g = geo.clone().applyMatrix4(mx);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    let a = this.map.get(m); if (!a) { a = []; this.map.set(m, a); } a.push(g);
  }
  build() {
    const grp = new THREE.Group();
    for (const [m, gs] of this.map) {
      const merged = mergeGeometries(gs, false); if (!merged) continue;
      const mesh = new THREE.Mesh(merged, m);
      const shadowOnly = m === mats.get('shadow');
      mesh.castShadow = !shadowOnly && !(m as any).transparent; mesh.receiveShadow = !shadowOnly;
      if (shadowOnly) mesh.renderOrder = 1;
      grp.add(mesh);
    }
    return grp;
  }
}
/** Local frame for one object: x along its length, y up from the floor, +z its working front. */
class B {
  constructor(public kit: Kit, public m: THREE.Matrix4) { }
  at(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    _q.setFromEuler(_e.set(rx, ry, rz)); return new B(this.kit, this.m.clone().multiply(new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(1, 1, 1))));
  }
  /** box with its BOTTOM at y */
  box(x: number, y: number, z: number, w: number, h: number, d: number, k: keyof typeof C) {
    _m.compose(_v.set(x, y + h / 2, z), _q.identity(), _s.set(w, h, d));
    this.kit.add(UNIT_BOX, mat(k), this.m.clone().multiply(_m)); return this;
  }
  /** cylinder along `axis`; for 'y' its bottom is at y, otherwise (x,y,z) is its centre */
  cyl(x: number, y: number, z: number, r: number, len: number, k: keyof typeof C, axis: 'x' | 'y' | 'z' = 'y', seg = 16) {
    _q.setFromEuler(_e.set(axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0));
    _m.compose(_v.set(x, axis === 'y' ? y + len / 2 : y, z), _q, _s.set(r, len, r));
    this.kit.add(unitCyl(seg), mat(k), this.m.clone().multiply(_m)); return this;
  }
  /** vertical plane facing +z (screens, labels) */
  plane(x: number, y: number, z: number, w: number, h: number, k: keyof typeof C, rx = 0) {
    _q.setFromEuler(_e.set(rx, 0, 0)); _m.compose(_v.set(x, y, z), _q, _s.set(w, h, 1));
    this.kit.add(UNIT_PLANE, mat(k), this.m.clone().multiply(_m)); return this;
  }
  /** soft contact shadow on the floor */
  blob(w: number, d: number) {
    _q.setFromEuler(_e.set(-Math.PI / 2, 0, 0)); _m.compose(_v.set(0, .006, 0), _q, _s.set(w * 1.25 + .3, d * 1.25 + .3, 1));
    this.kit.add(UNIT_PLANE, mat('shadow'), this.m.clone().multiply(_m)); return this;
  }
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ------------------------------------------------------------------ parts
function legs(b: B, w: number, d: number, h: number, k: keyof typeof C = 'frame', t = .045) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - t / 2 - .02), 0, sz * (d / 2 - t / 2 - .02), t, h, t, k);
}
function carton(b: B, x: number, y: number, z: number, w: number, h: number, d: number) {
  b.box(x, y, z, w, h, d, 'card'); b.box(x, y + h - .002, z, w * .12, .004, d + .002, 'shelfGrey'); // tape strip
}
function tote(b: B, x: number, y: number, z: number, w: number, h: number, d: number, k: keyof typeof C = 'toteBlue', fill?: keyof typeof C) {
  b.box(x, y, z, w, .025, d, k);
  b.box(x, y, z - d / 2 + .012, w, h, .025, k).box(x, y, z + d / 2 - .012, w, h, .025, k);
  b.box(x - w / 2 + .012, y, z, .025, h, d, k).box(x + w / 2 - .012, y, z, .025, h, d, k);
  b.box(x, y + h * .55, z + d / 2, w * .4, .03, .012, k); // grip ridge
  if (fill) for (let i = 0; i < 6; i++) b.cyl(x - w * .3 + (i % 3) * w * .3, y + .03 + Math.floor(i / 3) * .05, z, .025, w * .25, fill, 'z', 10);
}
function pallet(b: B, x: number, z: number, w = 1.2, d = 1.0) {
  for (const sz of [-1, 0, 1]) b.box(x, 0, z + sz * (d / 2 - .05), w, .1, .1, 'wood');
  for (let i = 0; i < 7; i++) b.box(x - w / 2 + .07 + i * (w - .14) / 6, .1, z, .1, .025, d, 'wood');
  return .125;
}
function hmiPendant(b: B, x: number, y: number, z: number, ry = 0) {
  const p = b.at(x, y, z, ry);
  p.box(0, 0, 0, .46, .62, .12, 'bodyDark'); p.plane(0, .4, .062, .36, .27, 'screen');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) p.box(-.16 + j * .08, .05 + i * .045, .06, .055, .03, .012, 'steel');
  p.cyl(.17, .1, .07, .028, .025, 'red', 'z', 14); p.cyl(.17, .1, .085, .02, .02, 'yellow', 'z', 12);
  p.box(0, -.25, -.02, .06, .25, .06, 'frame');
}
function signalTower(b: B, x: number, y: number, z: number) {
  b.cyl(x, y, z, .018, .2, 'steel', 'y', 8);
  (['red', 'amber', 'green'] as const).forEach((k, i) => b.cyl(x, y + .2 + i * .065, z, .035, .06, k, 'y', 12));
}
function monitor(b: B, x: number, y: number, z: number, w = .55) {
  b.box(x, y, z - .05, .2, .015, .15, 'rubber').box(x, y, z - .07, .04, .24, .03, 'rubber');
  b.box(x, y + .14, z - .05, w, w * .6, .03, 'rubber'); b.plane(x, y + .14 + w * .3, z - .034, w - .03, w * .6 - .03, 'monitor');
  b.box(x, y, z + .14, .42, .018, .14, 'rubber');
}
function taskLamp(b: B, x: number, y: number, z: number) {
  b.cyl(x, y, z, .07, .02, 'bodyDark', 'y', 14); b.box(x, y, z, .02, .42, .02, 'bodyDark');
  b.at(x, y + .42, z, 0, .9).box(0, 0, 0, .02, .3, .02, 'bodyDark');
  b.box(x, y + .55, z + .22, .18, .03, .07, 'bodyDark'); b.plane(x, y + .549, z + .22, .16, .05, 'lamp', Math.PI / 2);
}
function binsRow(b: B, x0: number, y: number, z: number, n: number, k: keyof typeof C) {
  for (let i = 0; i < n; i++) { b.box(x0 + i * .13, y, z, .11, .07, .16, k); b.box(x0 + i * .13, y + .045, z + .085, .11, .025, .01, k); }
}
function pegboard(b: B, w: number, y: number, z: number, h = .52) {
  b.box(0, y, z, w, h, .02, 'peg');
  for (let i = 0; i < Math.floor(w / .18); i++) {
    const x = -w / 2 + .12 + i * .18, k = (['red', 'bodyDark', 'yellow', 'steel'] as const)[i % 4];
    if (i % 3 === 0) { b.box(x, y + h * .45, z + .03, .025, .2, .015, 'steel'); b.box(x, y + h * .45 + .2, z + .03, .05, .025, .015, 'steel'); } // spanner
    else { b.cyl(x, y + h * .3, z + .035, .013, .12, k, 'y', 8); b.cyl(x, y + h * .3 + .12, z + .035, .004, .1, 'steel', 'y', 6); } // screwdriver
  }
}

// ------------------------------------------------------------------ archetypes (w along x, d along z, front +z)
function workbench(b: B, w: number, d: number, h: number, top: keyof typeof C, props: (t: B, w: number, d: number) => void, opts: { peg?: boolean; shelf?: boolean } = {}) {
  const th = .04;
  legs(b, w, d, h - th); b.box(0, h - th, 0, w, th, d, top);
  if (opts.shelf !== false) { b.box(0, .14, 0, w - .1, .025, d - .1, 'shelfGrey'); b.box(0, .14 + .025, -d * .15, w * .3, .18, d * .4, 'card'); }
  b.box(0, .14, -d / 2 + .04, w - .1, .04, .04, 'frame');
  if (opts.peg !== false) { b.box(-w / 2 + .03, h, -d / 2 + .02, .04, .6, .04, 'frame').box(w / 2 - .03, h, -d / 2 + .02, .04, .6, .04, 'frame'); pegboard(b, w - .1, h + .06, -d / 2 + .03); }
  props(b.at(0, h, 0), w, d);
}
function desk(b: B, w: number, d: number, h: number, screens = 1) {
  legs(b, w, d, h - .03, 'bodyDark', .05); b.box(0, h - .03, 0, w, .03, d, 'laminate');
  b.box(w / 2 - .25, 0, 0, .42, h - .05, d - .06, 'bodyDark'); // drawer pedestal
  for (let i = 0; i < screens; i++) monitor(b, (i - (screens - 1) / 2) * .6, h, -d * .12, .5);
  b.box(-w * .32, h, d * .1, .22, .03, .3, 'card'); // papers
}
function shelving(b: B, w: number, d: number, h: number, levels: number, fill: (s: B, y: number, w: number, d: number, lvl: number) => void, k: keyof typeof C = 'shelfGrey') {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - .02), 0, sz * (d / 2 - .02), .035, h, .035, k);
  for (let i = 0; i < levels; i++) {
    const y = .1 + i * (h - .15) / (levels - 1 || 1);
    b.box(0, y, 0, w, .025, d, k);
    if (i < levels - 1) fill(b, y + .025, w, d, i);
  }
}
function palletRack(b: B, w: number, d: number, h: number, fill: (s: B, y: number, w: number, d: number, lvl: number) => void) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.box(sx * (w / 2 - .04), 0, sz * (d / 2 - .04), .08, h, .07, 'rackBlue');
    for (let y = .3; y < h - .2; y += .45) b.at(sx * (w / 2 - .04), y, 0, 0, .5).box(0, 0, 0, .03, .5, .03, 'rackBlue');
  }
  const levels = h > 1.8 ? [0, h * .52] : [0, h * .55];
  for (const y of levels) {
    if (y > 0) for (const sz of [-1, 1]) b.box(0, y - .1, sz * (d / 2 - .05), w - .1, .1, .06, 'rackOrange');
    fill(b, y, w, d, levels.indexOf(y));
  }
  b.box(0, h - .08, d / 2 - .05, w - .1, .08, .05, 'rackOrange');
}
function cartTrolley(b: B, w: number, d: number, h: number, load: (s: B, y: number) => void) {
  for (const y of [.2, h * .62]) b.box(0, y, 0, w - .12, .03, d, 'shelfGrey');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.box(sx * (w / 2 - .1), .12, sz * (d / 2 - .03), .03, h * .62 - .1, .03, 'steel'); b.cyl(sx * (w / 2 - .1), .055, sz * (d / 2 - .05), .055, .04, 'rubber', 'z', 12); }
  b.box(-w / 2 + .03, .2, 0, .03, h - .2, .03, 'steel'); b.box(-w / 2 + .03, h - .03, 0, .03, .03, d - .05, 'steel');
  b.box(-w / 2 + .03, .2, d / 2 - .03, .03, h - .2, .03, 'steel').box(-w / 2 + .03, .2, -d / 2 + .03, .03, h - .2, .03, 'steel');
  load(b, h * .62 + .03);
}
function locker(b: B, w: number, d: number, h: number) {
  b.box(0, .08, 0, w, h - .08, d, 'locker'); b.box(0, 0, .02, w - .04, .08, d - .04, 'bodyDark');
  const cols = 2, rows = 2;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = -w / 2 + (c + .5) * w / cols, y = .1 + r * (h - .12) / rows;
    b.box(x, y + .02, d / 2, w / cols - .025, (h - .12) / rows - .03, .01, 'locker');
    for (let v = 0; v < 4; v++) b.box(x, y + (h - .12) / rows - .18 + v * .025, d / 2 + .006, .18, .008, .006, 'bodyDark');
    b.box(x + w / cols / 2 - .07, y + (h - .12) / rows / 2, d / 2 + .012, .02, .09, .02, 'chrome');
  }
}
function chair(b: B, w: number, d: number, office: boolean) {
  if (office) {
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.at(0, .05, 0, a).box(.15, 0, 0, .3, .03, .04, 'rubber'); b.cyl(Math.cos(a) * .28, .02, -Math.sin(a) * .28, .025, .03, 'rubber', 'z', 8); }
    b.cyl(0, .06, 0, .025, .38, 'chrome', 'y', 10); b.box(0, .44, 0, .46, .07, .44, 'seat'); b.box(0, .5, -.2, .44, .5, .06, 'seat');
  } else {
    legs(b, w * .9, d * .9, .44, 'steel', .025); b.box(0, .44, 0, w, .03, d, 'wood'); b.box(0, .47, -d / 2 + .02, w, .4, .025, 'wood');
  }
}

// --- machines
/** service side of a machine (its back, -z): electrical cabinet doors, louvres, cable tray, data plate */
function serviceBack(b: B, w: number, h: number, zBack: number, y0 = .3) {
  const n = Math.max(1, Math.floor(w / 1.1));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + .5) * w / n, dw = w / n - .12, dh = Math.min(1.3, h - y0 - .25);
    b.box(x, y0 + .1, zBack - .015, dw, dh, .02, 'bodyDark');
    for (let v = 0; v < 6; v++) b.box(x, y0 + .2 + v * .05, zBack - .03, dw * .55, .012, .012, 'frame');
    b.box(x + dw / 2 - .08, y0 + .1 + dh / 2, zBack - .035, .03, .1, .03, 'chrome');
    b.box(x - dw / 2 + .12, y0 + dh - .05, zBack - .028, .1, .07, .004, 'laminate');
  }
  b.box(0, h - .12, zBack - .06, w * .9, .05, .1, 'shelfGrey');           // cable tray
  b.cyl(w / 2 - .2, y0, zBack - .1, .03, h - y0 - .1, 'bodyDark', 'y', 8); // conduit
}
function cncLathe(b: B, w: number, d: number, h: number) {
  b.box(0, 0, 0, w, .32, d, 'bodyDark');                                   // base
  b.box(-.1, .32, -.05, w - .2, h - .42, d - .3, 'body');                   // enclosure
  b.box(-.1, h - .1, -.05, w - .3, .1, d - .4, 'body');
  b.box(-w * .12, .55, d / 2 - .2, w * .5, h * .58, .04, 'frame');          // sliding door
  b.plane(-w * .12, .55 + h * .33, d / 2 - .177, w * .42, h * .42, 'glass');
  b.box(-w * .12, .55 + h * .33, d / 2 - .5, w * .5, h * .4, .02, 'cavity');
  b.cyl(-w * .32, .55 + h * .33, d / 2 - .4, .16, .18, 'chrome', 'x', 20); b.cyl(-w * .2, .55 + h * .33, d / 2 - .4, .03, .2, 'brass', 'x', 10); // chuck + bar
  b.box(-w * .12 + w * .25 - .05, .55 + h * .2, d / 2 - .16, .04, .3, .05, 'chrome');  // door handle
  b.box(w / 2 - .45, .32, d / 2 - .12, .3, h * .55, .2, 'body');           // control column
  hmiPendant(b, w / 2 - .45, .32 + h * .55 - .2, d / 2 + .02);
  b.box(-w / 2 + .1, 0, -d / 2 + .25, .7, .55, .5, 'bodyDark');            // coolant tank
  b.at(w / 2 - .1, .3, -d / 2 + .5, 0, 0, -.6).box(0, 0, 0, .6, .12, .35, 'steel'); // chip conveyor
  b.box(-w * .12, .32, d / 2 - .19, w * .52, .04, .02, 'yellow');
  signalTower(b, w / 2 - .25, h - .05, -d / 2 + .4);
  b.box(w * .1, h * .7, d / 2 - .22, w * .3, .05, .01, 'red');             // accent stripe
  serviceBack(b.at(-.1, 0, 0), w - .4, h, -d / 2 + .1);
}
function cncMill(b: B, w: number, d: number, h: number) {
  b.box(0, 0, 0, w, .25, d, 'bodyDark');
  b.box(0, .25, -.05, w - .1, h - .55, d - .25, 'body');
  b.box(0, h - .3, -d * .2, w * .5, .3, d * .4, 'body');                   // spindle motor housing
  for (const s of [-1, 1]) { b.box(s * w * .19, .55, d / 2 - .15, w * .37, h * .52, .04, 'frame'); b.plane(s * w * .19, .55 + h * .3, d / 2 - .127, w * .3, h * .36, 'glass'); }
  b.box(0, .55, d / 2 - .55, w * .74, h * .52, .02, 'cavity');
  b.box(0, .62, d / 2 - .45, w * .55, .1, .35, 'steel');                   // table
  b.box(-.15, .72, d / 2 - .45, .2, .1, .14, 'bodyDark');                  // vice
  b.cyl(0, .9, d / 2 - .45, .05, .45, 'steel', 'y', 14);                   // spindle
  b.box(-.02, .55 + h * .2, d / 2 - .12, .03, .3, .04, 'chrome').box(.02, .55 + h * .2, d / 2 - .12, .03, .3, .04, 'chrome');
  hmiPendant(b, w / 2 + .05, 1.05, d / 2 - .1, -.5);
  signalTower(b, w / 2 - .2, h - .3, -d / 2 + .3);
  b.box(0, .25, d / 2 - .14, w * .75, .04, .02, 'yellow');
  serviceBack(b, w - .2, h - .3, -d / 2 + .075, .25);
  for (const sx of [-1, 1]) for (let v = 0; v < 8; v++) b.box(sx * (w / 2 - .05) + sx * .006, .9 + v * .08, 0, .01, .02, d * .5, 'frame');
}
function injectionPress(b: B, w: number, d: number, h: number) {
  b.box(0, 0, 0, w, .7, d, 'bodyDark');                                    // machine bed
  b.box(-w * .26, .7, 0, w * .44, .75, d * .8, 'body');                    // clamp unit
  for (const y of [.95, 1.3]) for (const z of [-.22, .22]) b.cyl(-w * .26, y, z, .035, w * .44, 'chrome', 'x', 12); // tie bars
  b.box(-w * .26, .7, d / 2 - .05, w * .42, .78, .03, 'frame'); b.plane(-w * .26, 1.1, d / 2 - .03, w * .36, .55, 'glass');
  b.cyl(w * .14, 1.15, 0, .11, w * .36, 'steel', 'x', 18);                 // barrel
  for (let i = 0; i < 4; i++) b.cyl(w * .02 + i * .18, 1.15, 0, .13, .08, 'bodyDark', 'x', 18); // heater bands
  b.box(w * .38, .7, 0, w * .2, .75, d * .65, 'body');                     // injection unit housing
  b.cyl(w * .14, 1.25, 0, .16, .35, 'steel', 'y', 18); b.cyl(w * .14, 1.6, 0, .2, .2, 'body', 'y', 18); // hopper
  b.box(w / 2 - .3, .7, d / 2 + .05, .5, .55, .12, 'bodyDark'); b.plane(w / 2 - .3, 1.05, d / 2 + .115, .4, .25, 'screen');
  b.box(-w / 2 + .2, 0, d / 2 + .25, .5, .4, .45, 'toteBlue');             // parts drop bin
  signalTower(b, w / 2 - .1, 1.45, -d / 2 + .2);
  serviceBack(b, w * .9, 1.45, -d / 2 + .02, .05);
}
function cPress(b: B, w: number, d: number, h: number) {
  b.box(0, 0, -d * .15, w * .9, .1, d * .7, 'bodyDark');
  b.box(0, .1, -d * .32, w * .55, h - .25, d * .3, 'body');                // C-frame back
  b.box(0, .5, -d * .05, w * .7, .18, d * .55, 'body');                    // bed / bolster
  b.box(0, h - .45, -d * .05, w * .6, .3, d * .55, 'body');                // crown
  b.box(0, h - .72, d * .05, w * .25, .27, d * .2, 'chrome');              // ram
  b.cyl(w * .45, h - .35, -d * .2, .22, .08, 'bodyDark', 'x', 22);         // flywheel
  b.box(0, .68, d * .05, w * .4, .06, d * .3, 'steel');                     // die
  b.box(0, .66, d * .3, w * .8, .35, .02, 'yellow');                        // guard
  b.box(w * .1, 0, d * .45, .22, .06, .15, 'yellow');                       // foot pedal
}
function spinner(b: B, w: number, d: number, h: number) {
  b.box(0, 0, 0, w, .75, d * .7, 'bodyDark');
  b.box(-w * .32, .75, 0, w * .3, .55, d * .6, 'body');                    // headstock
  b.cyl(-w * .12, 1.05, 0, .2, .1, 'chrome', 'x', 24); b.cyl(-w * .07, 1.05, 0, .14, .1, 'alu', 'x', 24); // mandrel + blank
  b.box(w * .22, .75, 0, w * .2, .35, d * .45, 'body'); b.cyl(w * .1, 1.05, 0, .05, .3, 'steel', 'x', 12); // tailstock
  b.box(0, .75, d * .35, w * .45, .55, .02, 'frame'); b.plane(0, 1.05, d * .36, w * .4, .4, 'glass');
  hmiPendant(b, w / 2 - .2, .8, d / 2 - .05);
}
function compressor(b: B, w: number, d: number, h: number) {
  b.cyl(0, .45, 0, d * .4, w * .95, 'red', 'x', 22);                        // receiver tank
  for (const s of [-1, 1]) b.box(s * w * .35, 0, 0, .08, .25, d * .7, 'bodyDark');
  b.box(-w * .1, .82, 0, w * .55, .55, d * .6, 'body'); b.cyl(w * .25, 1.1, 0, .14, .3, 'bodyDark', 'x', 16);
  b.cyl(w * .38, .9, 0, .06, .02, 'chrome', 'z', 14);                       // gauge
}
function hopperDryer(b: B, w: number, d: number, h: number) {
  legs(b, w * .8, d * .8, .45, 'frame'); b.cyl(0, .45, 0, Math.min(w, d) * .42, h - .7, 'body', 'y', 18); b.cyl(0, h - .25, 0, Math.min(w, d) * .3, .25, 'bodyDark', 'y', 16);
}
function cabinet(b: B, w: number, d: number, h: number, screen = true) {
  b.box(0, .06, 0, w, h - .06, d, 'body'); b.box(0, 0, 0, w - .04, .06, d - .04, 'rubber');
  if (screen) b.plane(0, h * .72, d / 2 + .002, w * .6, h * .22, 'screen');
  b.box(w * .3, h * .45, d / 2, .03, .12, .02, 'chrome');
}
function extractor(b: B, w: number, d: number, h: number) {
  cabinet(b, w, d, h * .75, false);
  b.cyl(0, h * .75, 0, Math.min(w, d) * .3, h * .25, 'bodyDark', 'y', 14); b.at(0, h, 0, 0, .7).cyl(0, 0, 0, .05, .9, 'frame', 'y', 10);
}

// --- dept props on bench tops (t = local frame at worktop height, front +z)
const P = {
  parts: (t: B, w: number) => { for (let i = 0; i < 4; i++) t.cyl(-w * .25 + i * .07, 0, .05, .016, .11, 'alu', 'y', 10); },
  vice: (t: B, w: number) => { t.box(w * .3, 0, .12, .18, .1, .14, 'bodyDark').box(w * .3, .1, .12, .2, .04, .05, 'steel').cyl(w * .3, .12, .23, .01, .16, 'steel', 'z', 8); },
  gauge: (t: B) => { t.box(-.15, 0, .05, .25, .02, .18, 'chrome').cyl(-.08, .02, .05, .03, .18, 'steel', 'y', 10).box(.2, 0, .1, .16, .015, .05, 'chrome'); },
  tray: (t: B, w: number) => tote(t, -w * .3, 0, 0, .4, .08, .3, 'toteGrey', 'alu'),
  esd: (t: B) => { t.box(-.3, 0, .05, .2, .08, .12, 'bodyDark'); t.cyl(-.15, 0, .1, .025, .12, 'red', 'y', 8); t.box(.1, 0, .05, .3, .005, .2, 'toteGreen'); },
  magnifier: (t: B) => { t.cyl(.3, 0, -.15, .08, .02, 'bodyDark', 'y', 14); t.box(.3, 0, -.15, .02, .35, .02, 'bodyDark'); t.cyl(.3, .4, -.02, .1, .03, 'bodyDark', 'y', 18); },
  fixture: (t: B) => { t.box(0, 0, .05, .3, .06, .2, 'bodyDark').box(0, .06, .05, .2, .05, .05, 'yellow'); },
  flashlights: (t: B, w: number) => { for (let i = 0; i < 5; i++) { t.cyl(-w * .1 + i * .08, .02, .1, .02, .15, 'bodyDark', 'z', 12); t.cyl(-w * .1 + i * .08, .02, .18, .025, .03, 'alu', 'z', 12); } },
  packing: (t: B, w: number) => { carton(t, w * .25, 0, 0, .25, .12, .2); carton(t, w * .25, .12, 0, .25, .12, .2); t.box(-w * .3, 0, .05, .14, .1, .08, 'red'); t.cyl(-w * .3, .1, .05, .05, .03, 'bodyDark', 'z', 14); /* tape dispenser */ },
  kit: (t: B, w: number) => { tote(t, -w * .25, 0, 0, .35, .1, .28, 'toteBlue'); tote(t, w * .05, 0, 0, .35, .1, .28, 'toteGreen'); tote(t, w * .3, 0, 0, .35, .1, .28, 'toteRed'); },
  sheets: (t: B, w: number) => { for (let i = 0; i < 4; i++) t.box(-w * .2, i * .006, 0, .5, .005, .4, 'alu'); t.box(w * .2, 0, 0, .25, .08, .3, 'bodyDark'); },
  label: (t: B) => { t.box(0, 0, 0, .25, .18, .22, 'bodyDark'); t.box(0, .18, .08, .06, .002, .1, 'laminate'); },
  paper: (t: B, w: number) => { t.box(-w * .2, 0, .05, .3, .03, .22, 'laminate'); monitor(t, w * .2, 0, -.1, .45); }
};

// ------------------------------------------------------------------ dispatcher
type Fill = (s: B, y: number, w: number, d: number, lvl: number) => void;
const cartons: Fill = (s, y, w, d) => { const n = Math.max(1, Math.floor(w / .45)); for (let i = 0; i < n; i++) if (rnd() > .15) carton(s, -w / 2 + (i + .5) * w / n, y, 0, w / n - .06, .22 + rnd() * .12, d * .75); };
const totes = (k: keyof typeof C, fill?: keyof typeof C): Fill => (s, y, w, d) => { const n = Math.max(1, Math.floor(w / .4)); for (let i = 0; i < n; i++) tote(s, -w / 2 + (i + .5) * w / n, y, 0, w / n - .05, .16, d * .85, k, fill); };
const mixed: Fill = (s, y, w, d, lvl) => (lvl % 2 ? totes('toteBlue') : cartons)(s, y, w, d, lvl);

function buildOne(e: Equip, b: B, w: number, d: number, h: number) {
  const c = e.code;
  // machines
  if (c === 'CN-1') return cncLathe(b, w, d, h);
  if (c === 'CN-2') return cncMill(b, w, d, h);
  if (c === 'MO-1') return injectionPress(b, w, d, h);
  if (c === 'MO-D') return hopperDryer(b, w, d, h);
  if (c === 'MO-T' || c === 'EL-S') return cabinet(b, w, d, h);
  if (c === 'RF-2') return spinner(b, w, d, h);
  if (c === 'ST-1') return cPress(b, w, d, h);
  if (c === 'UT-1') return compressor(b, w, d, h);
  if (c === 'EL-F' || c === 'RF-W') return extractor(b, w, d, h);
  if (c === 'RF-P') return cabinet(b, w, d, h, false);
  if (c === 'UT-2') { cabinet(b.at(-w / 4, 0, 0), w / 2 - .02, d, h); cabinet(b.at(w / 4, 0, 0), w / 2 - .02, d, h); return; }
  if (c === 'QA-2') { b.box(0, 0, 0, w, .05, d, 'bodyDark'); legs(b, w, d, h, 'frame', .04); b.box(0, h - .04, 0, w, .04, d, 'bodyDark'); b.box(0, .8, -d / 2 + .02, w, h - .85, .02, 'rubber'); b.box(-w / 2 + .02, .8, 0, .02, h - .85, d, 'rubber'); b.box(0, .76, 0, w, .04, d, 'topSteel'); P.fixture(b.at(0, .8, 0)); return; }
  // storage
  if (c === 'RS-1') { for (const sx of [-1, 0, 1]) { b.box(sx * (w / 2 - .08), 0, -d / 2 + .1, .1, h, .12, 'rackBlue'); for (let y = .35; y < h; y += .45) b.box(sx * (w / 2 - .08), y, 0, .07, .05, d - .2, 'rackBlue'); } for (let y = .35; y < h; y += .45) for (let i = 0; i < 9; i++) b.cyl(0, y + .08 + (i % 3) * .045, -d / 2 + .25 + Math.floor(i / 3) * .12, .02, w - .1, 'alu', 'x', 10); return; }
  if (c === 'RS-2') { shelving(b, w, d, h, 4, (s, y, ww, dd) => { for (let i = 0; i < 8; i++) s.box(0, y + i * .006, 0, ww - .1, .005, dd - .08, i % 3 ? 'alu' : 'brass'); }, 'rackBlue'); return; }
  if (c === 'ST-S') { shelving(b, w, d, h, 3, (s, y) => { for (let i = 0; i < 3; i++) s.cyl(-.2 + i * .2, y + .13, 0, .13, .1, 'brass', 'z', 20); }, 'rackBlue'); return; }
  if (/^FG-/.test(c)) { palletRack(b, w, d, h, (s, y, ww, dd) => { for (const x of [-ww / 4, ww / 4]) { const py = y + pallet(s, x, 0, ww / 2 - .12, dd * .9); for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) carton(s, x - ww / 8 + i * ww / 4 - .02 * i, py + r * .22, -dd * .2 + k * dd * .4, ww / 4 - .06, .21, dd * .38); } }); return; }
  if (c === 'MO-B' || c === 'RS-3') { const py = pallet(b, 0, 0, w * .95, d * .9); for (let r = 0; r < (c === 'RS-3' ? 5 : 4); r++) for (let i = 0; i < 2; i++) b.at(0, py + r * .18, 0, (r % 2) * Math.PI / 2).box(0, 0, (i - .5) * d * .4, w * .8, .17, d * .38, 'sack'); return; }
  if (e.kind === 'rack' || c === 'AD-S') {
    if (c === 'AD-S') { b.box(0, 0, 0, w, h, d, 'body'); for (let i = 0; i < 3; i++) b.box(0, .05 + i * h / 3, d / 2, w - .04, h / 3 - .04, .01, 'body').box(0, .05 + i * h / 3 + h / 6, d / 2 + .01, .12, .025, .02, 'chrome'); return; }
    const fill: Fill = /BP-2/.test(c) ? cartons : /EL-R/.test(c) ? totes('toteBlue') : /MO-3|TL-R/.test(c) ? (s, y, ww, dd) => { for (let i = 0; i < 3; i++) s.box(-ww / 3 + i * ww / 3, y, 0, ww / 3 - .08, .18, dd * .7, 'steel'); } : /KT-R|AS-I/.test(c) ? totes('toteBlue', 'alu') : mixed;
    shelving(b, w, d, h, Math.max(3, Math.round(h / .45)), fill, /KT-R|BP-1/.test(c) ? 'rackBlue' : 'shelfGrey'); return;
  }
  if (e.kind === 'tote' || /^WS-/.test(c)) {
    if (/^WS-/.test(c)) { const k = ({ 'WS-1': 'toteGrey', 'WS-2': 'bodyDark', 'WS-3': 'toteGrey', 'WS-4': 'yellow', 'WS-5': 'toteGreen' } as any)[c] as keyof typeof C; b.box(0, .06, 0, w * .9, h * .85, d * .9, k); b.box(0, h * .85 + .06, -.02, w * .94, .04, d * .95, k); for (const sx of [-1, 1]) b.cyl(sx * w * .35, .06, -d * .35, .05, .04, 'rubber', 'x', 10); return; }
    const k = c === 'QA-R' ? 'toteRed' : c === 'CN-S' ? 'toteGrey' : c === 'ST-R' ? 'yellow' : 'toteBlue';
    tote(b, 0, 0, 0, w, h, d, k as any, c === 'ST-R' ? 'brass' : c === 'MO-W' ? 'toteGrey' : 'alu'); return;
  }
  if (e.kind === 'cart') { cartTrolley(b, w, d, h, (s, y) => { if (c === 'PK-C' || c === 'DS-C') { carton(s, -.1, y, 0, .4, .3, .45); carton(s, .3, y, 0, .3, .25, .4); } else if (c === 'ST-D') s.box(0, y, 0, .5, .2, .35, 'steel'); else tote(s, 0, y, 0, .5, .14, .4, 'toteGreen', 'alu'); }); return; }
  if (e.kind === 'locker') return locker(b, w, d, h);
  if (/^(WA|WB)-1$/.test(c)) { b.box(0, 0, -d * .2, w * .55, .4, d * .55, 'ceramic'); b.box(0, .4, -d * .35, w * .6, .02, d * .4, 'ceramic'); b.box(0, .4, -d / 2 + .05, w * .5, .35, .1, 'ceramic'); return; }
  if (/^(WA-2|WB-2)$/.test(c)) { b.box(0, .75, 0, w, h, d, 'ceramic'); b.cyl(0, .75 + h, -d * .3, .015, .12, 'chrome', 'y', 8); return; }
  if (c === 'WA-R') { b.box(0, 0, 0, w, .9, d, 'body'); b.box(0, .9, 0, w, .05, d, 'steel'); b.cyl(0, .95, -d * .3, .015, .15, 'chrome', 'y', 8); return; }
  if (/chair/i.test(e.name)) return chair(b, w, d, /AD-C|SC-C/.test(c));
  if (/bench$/i.test(e.name) && h < .6) { legs(b, w, d, h - .04, 'steel', .04); b.box(0, h - .04, 0, w, .04, d, 'wood'); return; }
  if (c === 'FA-1') { legs(b, w, d, h - .12, 'steel', .04); b.box(0, h - .12, 0, w, .12, d, 'seat'); b.box(0, h, -d * .38, w * .9, .08, d * .2, 'laminate'); return; }
  if (c === 'FA-2') { b.box(0, .9, -d / 2 + .05, w, h, d, 'green'); b.box(0, .9 + h * .4, -d / 2 + .05 + d / 2 + .002, .12, .04, .005, 'laminate'); return; }
  if (/^WF-[12]$/.test(c)) { legs(b, w, d, h - .03, 'steel', .045); b.box(0, h - .03, 0, w, .03, d, 'laminate'); return; }
  if (c === 'WF-P') { b.box(0, 0, 0, w, h - .03, d, 'body'); b.box(0, h - .03, 0, w, .03, d, 'laminate'); b.box(w * .2, h - .04, 0, .5, .02, .38, 'chrome'); b.cyl(w * .2, h, -d * .35, .015, .25, 'chrome', 'y', 8); b.box(-w * .3, h, -d * .2, .3, .3, .3, 'bodyDark'); return; }
  if (c === 'AD-1') return desk(b, w, d, h, 2);
  if (c === 'SC-1') return desk(b, w, d, h, 1);
  if (c === 'PK-M' || c === 'AS-J') { if (c === 'PK-M') P.label(b); else P.fixture(b); return; }
  if (c === 'AS-1') { // three separate 1.0 m stations (S1, S2, S3) instead of one shared 2.1 m bench
    for (const x of [-1.2, 0, 1.2]) workbench(b.at(x, 0, 0), 1.0, d, h, 'topSteel', (t, ww) => { P.flashlights(t, ww * 1.6); binsRow(t, -ww / 2 + .12, 0, -.25, 6, 'toteBlue'); }, { shelf: true });
    for (const x of [-1.2, 0, 1.2]) taskLamp(b, x + .35, h, -d / 2 + .15);
    return;
  }
  // work benches, dressed per department
  const props: Record<string, (t: B, w: number, d: number) => void> = {
    'CN-3': (t, ww) => { P.vice(t, ww); P.tray(t, ww); }, 'CN-4': (t, ww) => { P.gauge(t); P.tray(t, ww); },
    'MO-2': (t, ww) => { P.tray(t, ww); P.gauge(t); }, 'RF-1': (t, ww) => { P.sheets(t, ww); }, 'RF-3': (t, ww) => { P.fixture(t); P.tray(t, ww); },
    'RF-4': (t, ww, dd) => { t.box(0, .05, -dd * .25, ww * .9, .02, dd * .5, 'steel'); }, 'RF-5': (t, ww) => { P.gauge(t); P.magnifier(t); },
    'ST-2': (t, ww) => { P.fixture(t); P.tray(t, ww); }, 'EL-1': (t) => { P.esd(t); }, 'EL-2': (t, ww) => { P.magnifier(t); P.esd(t); },
    'KT-1': (t, ww) => P.kit(t, ww), 'AS-1': (t, ww) => { P.flashlights(t, ww); binsRow(t, -ww / 2 + .15, 0, -.25, Math.floor(ww / .14) - 2, 'toteBlue'); },
    'QA-1': (t, ww) => { P.flashlights(t, ww * .5); monitor(t, ww * .3, 0, -.15, .45); P.fixture(t.at(-ww * .3, 0, 0)); },
    'PK-1': (t, ww) => P.packing(t, ww), 'TL-1': (t, ww) => { P.vice(t, ww); P.gauge(t); }, 'BP-3': (t, ww) => P.kit(t, ww),
    'RC-1': (t, ww) => { P.gauge(t); carton(t, ww * .25, 0, 0, .35, .25, .3); }, 'DS-1': (t, ww) => P.paper(t, ww)
  };
  const top: keyof typeof C = /^EL-/.test(c) ? 'topESD' : /TL-1|KT-1|BP-3|PK-1/.test(c) ? 'topWood' : 'topSteel';
  workbench(b, w, d, h, top, props[c] ?? ((t, ww) => P.parts(t, ww)), { peg: !/RF-4|DS-1|PK-1/.test(c) });
  if (c === 'RF-4') { b.box(0, h + .5, -d * .15, w, .04, d * .7, 'body'); b.box(0, h, -d / 2 + .02, w, .54, .03, 'body'); for (const s of [-1, 1]) b.box(s * (w / 2 - .015), h, -d * .15, .03, .54, d * .7, 'body'); b.cyl(0, h + .54, -d * .3, .08, .6, 'frame', 'y', 12); }
  if (/^(CN-3|CN-4|AS-1|KT-1|QA-1|EL-2|RF-5|TL-1)$/.test(c)) taskLamp(b, w / 2 - .2, h, -d / 2 + .15);
  if (/^(KT-1|AS-1|BP-3|PK-1)$/.test(c)) binsRow(b, -w / 2 + .1, h + .45, -d / 2 + .1, Math.floor((w - .2) / .13), 'toteBlue');
}

/** Where the operator stands for each piece, in its local frame (x along length, +z front, metres from the
 *  front face). Benches: centred, 0.38 m off the front edge. Machines: in front of their control panel. */
function localSpots(e: Equip, w: number, d: number): [number, number][] {
  switch (e.code) {
    case 'AS-1': return [[-1.2, d / 2 + .38], [0, d / 2 + .38], [1.2, d / 2 + .38]];
    case 'CN-1': return [[w / 2 - .5, d / 2 + .42]];
    case 'CN-2': return [[w * .22, d / 2 + .42]];
    case 'MO-1': return [[w / 2 - .3, d / 2 + .55]];
    case 'ST-1': return [[0, d / 2 + .32]];
    case 'RF-2': return [[w * .1, d / 2 + .4]];
  }
  return [[0, d / 2 + (e.kind === 'rack' ? .5 : .38)]];
}
export const workSpots: Record<string, { x: number; z: number; ry: number }[]> = {};

/** Builds the detailed equipment set. Returns the group to add to the scene. */
export function buildEquipment(equipment: Record<string, Equip>, floorY: number, spots: { eq: string; x: number; z: number }[] = []) {
  const kit = new Kit();
  for (const e of Object.values(equipment)) {
    if (e.kind === 'reserve' && !/^(WS-|QA-2|RF-W|RS-3|UT-2|WA-1|WB-1)/.test(e.code)) continue;
    const s = e.bb.getSize(new THREE.Vector3()), cen = e.bb.getCenter(new THREE.Vector3());
    // the working front faces the person who works there (snapped to the nearest side); with nobody
    // assigned, the long side faces the main aisle (three z +11)
    const sp = spots.find(p => p.eq === e.code);
    let alongX = s.x >= s.z, toward: THREE.Vector3;
    if (sp) {
      // operator offset relative to the half-size on each axis decides which side they stand on
      toward = new THREE.Vector3(sp.x - cen.x, 0, sp.z - cen.z);
      alongX = Math.abs(toward.z) / s.z >= Math.abs(toward.x) / s.x;
    } else toward = new THREE.Vector3(alongX ? 0 : (cen.x < 28 ? 1 : -1), 0, alongX ? (cen.z < 11 ? 1 : -1) : 0);
    const w = alongX ? s.x : s.z, d = alongX ? s.z : s.x;
    const ry = alongX ? (toward.z >= 0 ? 0 : Math.PI) : (toward.x >= 0 ? Math.PI / 2 : -Math.PI / 2);
    const base = new B(kit, new THREE.Matrix4().compose(new THREE.Vector3(cen.x, Math.max(floorY, e.bb.min.y), cen.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
    seed = [...e.code].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 2147483647 || 7;
    const onFloor = e.bb.min.y - floorY < .2;
    if (onFloor && s.y > .3) base.blob(w, d);
    buildOne(e, base, w, d, s.y);
    e.o.visible = false; // keep the Revit box for picking and collision
    workSpots[e.code] = localSpots(e, w, d).map(([lx, lz]) => {
      const p = new THREE.Vector3(lx, 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(cen);
      return { x: p.x, z: p.z, ry: ry + Math.PI }; // the person faces back toward the work surface
    });
  }
  return kit.build();
}

// ------------------------------------------------------------------ building dressing
// What every real hall has and the Revit model leaves out: the steel portal frame (columns along the long
// walls, rafters under the roof), guarded column bases, fire points, safety signage, cable trays, spare
// pallets at goods-in/out, bollards at rack ends and bins at the aisle.
let _sign: THREE.Material[] = [];
function signMat(i: number) {
  if (_sign.length) return _sign[i % _sign.length];
  const make = (title: string, sub: string, bg: string, fg = '#fff') => new THREE.MeshStandardMaterial({ roughness: .6, map: canvasTex(256, 360, g => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 360); g.fillStyle = fg; g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
    title.split('|').forEach((t, k) => g.fillText(t, 128, 150 + k * 40)); g.font = '20px sans-serif'; g.fillText(sub, 128, 300);
    g.beginPath(); g.arc(128, 70, 44, 0, Math.PI * 2); g.lineWidth = 8; g.strokeStyle = fg; g.stroke();
  }) });
  _sign = [make('HARD HAT|AREA', 'PPE required beyond this point', '#1f5fb4'), make('SAFETY|FIRST', 'Report every near miss', '#2c8a4a'),
    make('FORKLIFT|ROUTE', 'Pedestrians use marked walkways', '#d88a12', '#111'), make('KEEP AISLE|CLEAR', '4 m main aisle', '#c0392b')];
  return _sign[i % _sign.length];
}
export function buildDressing(floorY: number) {
  const kit = new Kit(); const at = (x: number, y: number, ry = 0) => new B(kit, new THREE.Matrix4().compose(new THREE.Vector3(x, floorY, -y), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
  const H = 6.3; // eaves height under the roof
  for (let x = 0.3; x <= 55.8; x += 6.9) {
    for (const [y, s] of [[-.32, 1], [-23.68, -1]] as const) {
      const c = at(x, y, s > 0 ? 0 : Math.PI);
      c.box(0, 0, 0, .3, H, .03, 'bodyDark').box(0, 0, -.12, .3, H, .03, 'bodyDark').box(0, 0, -.06, .02, H, .12, 'bodyDark'); // I-section
      c.box(0, 0, -.06, .42, .02, .32, 'steel');
      for (let i = 0; i < 6; i++) c.box(0, i * .16, .02, .32, .08, .012, i % 2 ? 'rubber' : 'yellow');                        // guard paint
      if (Math.round(x / 6.9) % 2 === 0) { // fire point: extinguisher on a bracket + sign
        c.cyl(.32, .12, .05, .075, .5, 'red', 'y', 14); c.cyl(.32, .62, .05, .03, .06, 'rubber', 'y', 8); c.box(.32, .8, .0, .22, .3, .012, 'red');
      } else c.plane(.45, 1.65, .02, .3, .42, 'card');
    }
    // rafter across the hall
    const r = at(x, -12, Math.PI / 2); r.box(0, H, 0, 23.4, .32, .03, 'bodyDark'); r.box(0, H - .16, 0, 23.4, .02, .16, 'bodyDark'); r.box(0, H + .3, 0, 23.4, .02, .16, 'bodyDark');
  }
  // cable trays along both long walls
  for (const y of [-.7, -23.3]) { const t = at(28, y); t.box(0, 4.6, 0, 55.4, .02, .3, 'shelfGrey').box(0, 4.6, .14, 55.4, .08, .015, 'shelfGrey').box(0, 4.6, -.14, 55.4, .08, .015, 'shelfGrey'); for (let i = 0; i < 6; i++) t.cyl(0, 4.635, -.11 + i * .044, .012, 55, (['bodyDark', 'rubber', 'orange'] as const)[i % 3], 'x', 6); }
  // spare pallet stacks at goods-in and dispatch, bollards at rack ends, aisle bins
  for (const [x, y, n] of [[1.2, -7.6, 7], [2.6, -7.6, 4], [53.9, -15.0, 6], [55.1, -15.0, 3]] as const) { const p = at(x, y); for (let i = 0; i < n; i++) pallet(p.at(0, i * .145, 0), 0, 0, 1.2, 1.0); }
  for (const [x, y] of [[33.3, -13.4], [38.8, -13.4], [44, -13.4], [7.2, -8.6], [14.2, -8.6], [23.1, -8.6]] as const) { const b = at(x, y); b.cyl(0, 0, 0, .07, 1.0, 'yellow', 'y', 14); b.cyl(0, .85, 0, .072, .06, 'rubber', 'y', 14); b.cyl(0, .6, 0, .072, .06, 'rubber', 'y', 14); }
  for (const [x, y] of [[20, -9.3], [36, -12.7], [46, -9.3]] as const) { const b = at(x, y); b.cyl(0, 0, 0, .25, .75, 'toteGreen', 'y', 16); b.cyl(0, .75, 0, .27, .05, 'bodyDark', 'y', 16); }
  const g = kit.build();
  // safety signs on the long walls (each its own texture)
  [3.5, 17, 31, 45].forEach((x, i) => {
    for (const [y, ry] of [[-.36, 0], [-23.64, Math.PI]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.7, .98), signMat(i + (y < -10 ? 2 : 0)));
      m.position.set(x, floorY + 2.6, -y); m.rotation.y = ry; g.add(m); // north wall faces +z (into the hall), south wall faces -z
    }
  });
  return g;
}
