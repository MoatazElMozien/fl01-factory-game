// The site around the building: ground, roads, car park, fence, gate, landscaping, props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, solid } from '../engine/assets';
import { R, SITE, ROAD_Y, GATE_X, GATE_IN, GATE_OUT, REAR, TPARK, PARK, PLAZA, SECPAD, STAFF_DOOR, addSolid, solids, trees, rng } from './layout';

const rnd = rng(20261217);
export const site = { group: new THREE.Group(), stalls: [] as { x: number; y: number; heading: number; n: number; free: boolean }[], barrier: null as any, flags: [] as THREE.Mesh[], lamps: [] as THREE.Mesh[] };

// ---------- helpers
function plane(x0: number, y0: number, x1: number, y1: number, mat: THREE.Material, h = 0.01, rot = 0) {
  const w = Math.abs(x1 - x0), d = Math.abs(y1 - y0);
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  // world-metre UVs so textures tile at their true scale
  const p = g.attributes.position, uv = g.attributes.uv, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + cx, -(p.getZ(i)) + cy);
  const m = new THREE.Mesh(g, mat); m.position.copy(R(cx, cy, h)); m.rotation.y = rot; m.receiveShadow = true;
  site.group.add(m); return m;
}
export function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = site.group, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
const yawOf = (dx: number, dy: number) => Math.atan2(dx, -dy);
const lineMat = solid(0xf2f2ec, .5), lineY = solid(0xffcc33, .5);
function groundLine(x0: number, y0: number, x1: number, y1: number, mat = lineMat, w = 0.12, h = 0.012) {
  const a = R(x0, y0), b = R(x1, y1), L = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L, w), mat);
  m.rotation.set(-Math.PI / 2, 0, Math.atan2(-(b.z - a.z), b.x - a.x));
  m.position.copy(a.add(b).multiplyScalar(.5)); m.position.y = h; m.receiveShadow = true; site.group.add(m); return m;
}
export function textTex(lines: { t: string; s?: number; c?: string; w?: number }[], o: { w?: number; h?: number; bg?: string; color?: string; r?: number } = {}) {
  const c = document.createElement('canvas'), W = o.w || 512, H = o.h || 128; c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); (g as any).roundRect(0, 0, W, H, o.r ?? 14); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.fillStyle = l.c || o.color || '#fff'; g.font = `${l.w || 700} ${l.s || 44}px "Titillium Web", system-ui, sans-serif`; g.fillText(l.t, W / 2, H * (i + 1) / (lines.length + 1)); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function sign(lines: Parameters<typeof textTex>[0], w: number, h: number, o: Parameters<typeof textTex>[1] = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: textTex(lines, o), transparent: true, roughness: .6 }));
  return m;
}

// ---------- chain-link fence texture (alpha) drawn once
function chainLink() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  g.strokeStyle = '#c8ccd1'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 32); g.lineTo(32, 0); g.lineTo(64, 32); g.lineTo(32, 64); g.closePath(); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function buildSite() {
  const grass = pbr('grass', 3, { color: 0xb9d79a, normal: .6 });
  const asphalt = pbr('asphalt', 5, { color: 0x9a9a9a });
  const asphaltDark = pbr('asphalt', 5, { color: 0x7d7d7d });
  const pavers = pbr('pavers', 1.6, { color: 0xe8dccb });
  const curbMat = pbr('pavers', 1, { color: 0xd0d0d0 });
  // ground and lawns
  const ground = plane(-300, -300, 300, 300, grass, -0.02);
  ground.receiveShadow = true;
  // public road + pavements + kerbs
  plane(-200, ROAD_Y - 4.5, 260, ROAD_Y + 4.5, asphalt, 0.0);
  plane(-200, ROAD_Y - 7, 260, ROAD_Y - 4.6, pavers, 0.08); plane(-200, ROAD_Y + 4.6, 260, ROAD_Y + 7, pavers, 0.08);
  for (const y of [ROAD_Y - 4.55, ROAD_Y + 4.55]) { const k = box(460, .16, .2, curbMat, 30, .08, -y); k.castShadow = false; }
  for (let x = -200; x < 260; x += 6) groundLine(x, ROAD_Y, x + 3, ROAD_Y);
  groundLine(-200, ROAD_Y - 4.1, 260, ROAD_Y - 4.1, lineMat, .1); groundLine(-200, ROAD_Y + 4.1, 260, ROAD_Y + 4.1, lineMat, .1);
  // three independent routes, one per gate, that never cross:
  //   gate 1 -> staff car park, gate 2 -> raw-material road -> dock 1 apron (west), gate 3 <- dispatch road <- dock 2 apron (east)
  plane(GATE_X - 3.6, PARK.y1 - .5, GATE_X + 3.6, ROAD_Y - 4.5, asphaltDark, .004);
  const gi = GATE_IN, go = GATE_OUT;
  // one-way truck loop: in at gate 2, down the west road past dock 1, east along the rear road (truck park),
  // up the east road past dock 2 and out at gate 3. Staff cars never enter it.
  plane(gi.x - gi.half, REAR.y0, gi.x + gi.half, ROAD_Y - 4.5, asphaltDark, .004);      // west road (southbound)
  plane(-15, -10, .2, -1, asphaltDark, .005);                                          // dock 1 truck apron
  plane(gi.x - gi.half, REAR.y0, go.x + go.half, REAR.y1, asphaltDark, .0045);         // rear road (eastbound)
  plane(go.x - go.half, REAR.y0, go.x + go.half, ROAD_Y - 4.5, asphaltDark, .004);      // east road (northbound)
  plane(56.2, -25, go.x + go.half, -12, asphaltDark, .005);                            // dock 2 truck apron
  plane(77.6, -11.5, go.x - go.half - .2, PARK.y1 + .4, solid(0x4a3423, 1) as any, .03); // planted median between car park and truck road
  arrows(gi.x, 26, REAR.y1 + 2, 1); arrows(go.x, REAR.y1 + 4, 26, -1, true); arrowsX((REAR.y0 + REAR.y1) / 2, gi.x + 6, go.x - 5);
  for (const [x, y] of [[gi.x, 29], [go.x, 29]] as const) groundLine(x - gi.half + .3, y, x + gi.half - .3, y, lineMat, .25);  // stop lines at the gates
  truckPark(asphalt);
  // car park (Revit FP401-PAD) with the 60-degree stalls from the report (Chapter 4, W4 module)
  plane(PARK.x0, PARK.y0, PARK.x1, PARK.y1, asphalt, .006);
  stalls();
  // pedestrian route: car park -> plaza -> security -> staff door (Revit pads)
  plane(PLAZA.x0, PLAZA.y0, PLAZA.x1, PLAZA.y1, pavers, .03);
  plane(SECPAD.x0, SECPAD.y0, SECPAD.x1, SECPAD.y1, pavers, .03);
  plane(51.2, 0, 59.3, 1.5, pavers, .03); plane(59.3, 3, 60, 10.5, pavers, .03);
  for (let i = 0; i < 6; i++) plane(55 + i * .7, 7, 55.4 + i * .7, 8, lineMat as any, .035);
  plane(-.8, -24.8, 56.8, -24, pavers, .02); plane(-.8, 0, 51.2, .9, pavers, .02);
  fence(); gate(); landscape(); props();
  addSolid(-.1, -24.1, 56.1, .1, 'building');
  return site.group;
}

// painted lane arrows every 9 m (dir 1 = heading south, -1 = heading north)
let _arrow: THREE.Material;
const arrowMat = () => _arrow ??= new THREE.MeshStandardMaterial({ map: textTex([{ t: '⬇', s: 110 }], { w: 128, h: 128, color: '#f2f2ec' }), transparent: true, depthWrite: false });
function arrows(x: number, y0: number, y1: number, dir: number, up = false) {
  for (let y = y0; up ? y < y1 : y > y1; y += up ? 9 : -9) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), arrowMat()); m.rotation.set(-Math.PI / 2, 0, dir > 0 ? 0 : Math.PI);
    m.position.copy(R(x, y, .014)); site.group.add(m);
  }
}
function arrowsX(y: number, x0: number, x1: number) { // eastbound
  for (let x = x0; x < x1; x += 9) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), arrowMat()); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.position.copy(R(x, y, .014)); site.group.add(m); }
}
/** truck park on the rear road: 60-degree nose-in bays where trucks wait for a dock */
export const truckBays: { x: number; y: number }[] = [];
function truckPark(asphalt: THREE.Material) {
  const T = TPARK; plane(T.x0, T.y0, T.x1, T.y1, asphalt, .0042);
  const dx = Math.cos(Math.PI / 3), dy = -Math.sin(Math.PI / 3), len = 9.6;
  for (let k = 0; k <= T.bays; k++) {
    const x = T.bx0 - T.bw / 2 + k * T.bw; groundLine(x, T.y1 - .3, x + dx * len, T.y1 - .3 + dy * len, lineMat, .12);
    if (k < T.bays) truckBays.push({ x: x + T.bw / 2, y: T.y1 - .3 });
  }
  groundLine(T.bx0 - T.bw / 2, T.y1 - .25, T.bx0 - T.bw / 2 + T.bays * T.bw, T.y1 - .25, lineMat, .1);
  const p = sign([{ t: 'P  TRUCK PARK', s: 54 }, { t: 'Wait here for your dock · engines off', s: 28, w: 600, c: '#ffb347' }], 3.4, .9, { bg: '#2f6fe0', w: 640, h: 170 });
  p.position.copy(R(T.x0 + 1.5, T.y1 + .6, 2.8)); p.rotation.y = 0; site.group.add(p);
  box(.1, 2.4, .1, solid(0x8d969f, .4, .8), ...R(T.x0 + 1.5, T.y1 + .6, 1.2).toArray() as [number, number, number]);
}
function stalls() {
  const ax0 = 66.1, ax1 = 71.3, s60 = Math.sin(Math.PI / 3), c60 = .5, depth = 5.2, w = 2.6 / s60, len = depth / s60;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? ax0 : ax1, dx = side * s60, dy = -c60;
    for (let k = 0; k <= 4; k++) {
      const y = PARK.y1 - 1.2 - k * w;
      groundLine(edge, y, edge + dx * len, y + dy * len);
      if (k < 4) site.stalls.push({ x: edge + dx * len / 2, y: y - w / 2 + dy * len / 2, heading: yawOf(dx, dy), n: site.stalls.length + 1, free: false });
    }
  }
  groundLine(ax0, PARK.y1 - .3, ax0, PARK.y0 + 1, lineMat, .1); groundLine(ax1, PARK.y1 - .3, ax1, PARK.y0 + 1, lineMat, .1);
  for (const y of [20, 15, 10.5]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshStandardMaterial({ map: textTex([{ t: '⬇', s: 110 }], { w: 128, h: 128, color: '#f2f2ec' }), transparent: true }));
    m.rotation.x = -Math.PI / 2; m.position.copy(R(68.7, y, .014)); site.group.add(m);
  }
  const acc = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshStandardMaterial({ map: textTex([{ t: '♿', s: 96 }], { w: 128, h: 128, color: '#5f9cff' }), transparent: true }));
  acc.rotation.x = -Math.PI / 2; acc.position.copy(R(site.stalls[0].x, site.stalls[0].y, .015)); site.group.add(acc);
  const p = sign([{ t: 'P', s: 96 }, { t: 'Staff & visitors', s: 30, w: 600 }], 1.6, 1.6, { w: 256, h: 256, bg: '#2f6fe0' });
  p.position.copy(R(60.4, 23.2, 2.6)); p.rotation.y = Math.PI; site.group.add(p);
  box(.08, 2.2, .08, solid(0x8d969f, .4, .8), ...R(60.4, 23.25, 1.1).toArray() as [number, number, number]);
}

function fence() {
  const tex = chainLink(); const posts: THREE.Vector3[] = [];
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const a = R(x0, y0), b = R(x1, y1), L = a.distanceTo(b);
    const t = tex.clone(); t.repeat.set(L / .12, 1.9 / .12); t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.9), new THREE.MeshStandardMaterial({ map: t, alphaMap: t, transparent: true, alphaTest: .4, side: THREE.DoubleSide, metalness: .7, roughness: .4, color: 0x9aa2aa }));
    m.position.copy(a.clone().add(b).multiplyScalar(.5)); m.position.y = .95; m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); site.group.add(m);
    const n = Math.max(1, Math.round(L / 3)); for (let i = 0; i <= n; i++) posts.push(a.clone().lerp(b, i / n));
    const rail = box(L, .05, .05, solid(0x6f7780, .4, .8), m.position.x, 1.92, m.position.z); rail.rotation.y = m.rotation.y;
    const tt = .3; addSolid(Math.min(x0, x1) - tt, Math.min(y0, y1) - tt, Math.max(x0, x1) + tt, Math.max(y0, y1) + tt, 'fence');
  };
  const { x0, x1, y0, y1 } = SITE;
  const gi = GATE_IN, go = GATE_OUT;
  seg(x0, y1, gi.x - gi.half - .6, y1); seg(gi.x + gi.half + .6, y1, GATE_X - 4.2, y1); seg(GATE_X + 4.2, y1, go.x - go.half - .6, y1); seg(go.x + go.half + .6, y1, x1, y1);
  seg(x1, y1, x1, y0); seg(x1, y0, x0, y0); seg(x0, y0, x0, y1);
  const pg = new THREE.CylinderGeometry(.04, .04, 2.05, 8); pg.translate(0, 1.02, 0);
  const im = new THREE.InstancedMesh(pg, solid(0x6f7780, .4, .8), posts.length), m4 = new THREE.Matrix4();
  posts.forEach((p, i) => { m4.makeTranslation(p.x, 0, p.z); im.setMatrixAt(i, m4); }); im.castShadow = true; site.group.add(im);
}

function gate() {
  const g = new THREE.Group(); g.position.copy(R(GATE_X + 6.2, SITE.y1 - 2.6));
  const white = solid(0xf1f3f6, .55), glass = solid(0x9fc8e8, .05, .1, { transparent: true, opacity: .55 });
  box(2.6, 2.6, 2.4, white, 0, 1.3, 0, g); box(3.1, .18, 2.9, solid(0x2f5fb8, .5, .3), 0, 2.7, 0, g); box(2.64, 1, 1.7, glass, 0, 1.65, 0, g);
  const lamp = box(.3, .12, .3, solid(0xffffff, .3, 0, { emissive: 0xfff2c4, emissiveIntensity: 3 }), 0, 2.6, 1.25, g); site.lamps.push(lamp);
  site.group.add(g); addSolid(GATE_X + 4.8, SITE.y1 - 3.9, GATE_X + 7.6, SITE.y1 - 1.3, 'gatehouse');
  const s = sign([{ t: 'GATE 1 · STAFF', s: 50 }, { t: 'Cars & visitors · Security check', s: 30, w: 500, c: '#ffb347' }], 2.4, .75, { bg: '#0d1526', w: 512, h: 160 });
  s.position.copy(R(GATE_X + 6.2, SITE.y1 - 1.38, 2.25)); s.rotation.y = Math.PI; site.group.add(s);
  // boom barrier
  box(.36, 1.1, .36, solid(0xffcc33, .5), ...R(GATE_X - 3.6, SITE.y1 - .4, .55).toArray() as [number, number, number]);
  const arm = new THREE.Group(); arm.position.copy(R(GATE_X - 3.6, SITE.y1 - .4, 1.0));
  for (let i = 0; i < 7; i++) box(1, .1, .1, solid(i % 2 ? 0xffffff : 0xe63946, .4), .5 + i, 0, 0, arm);
  site.group.add(arm); site.barrier = { arm, open: 0, solid: addSolid(GATE_X - 3.6, SITE.y1 - .6, GATE_X + 3.6, SITE.y1 - .2, 'barrier') };
  // truck gates: sliding gate leaf parked open, a barrier, a guard post and a sign
  const truckGate = (x: number, half: number, title: string, sub: string, color: string) => {
    box(.36, 1.1, .36, solid(0xffcc33, .5), ...R(x - half, SITE.y1 - .4, .55).toArray() as [number, number, number]);
    const a = new THREE.Group(); a.position.copy(R(x - half, SITE.y1 - .4, 1.0));
    for (let i = 0; i < Math.ceil(half * 2); i++) box(1, .1, .1, solid(i % 2 ? 0xffffff : 0xe63946, .4), .5 + i, 0, 0, a);
    a.rotation.z = 1.35; site.group.add(a); // raised: trucks are expected
    const leaf = new THREE.Group(); leaf.position.copy(R(x + half + 3.6, SITE.y1 + .35)); // sliding leaf parked beside the opening
    box(half * 2, .08, .08, solid(0x6f7780, .4, .8), 0, 1.9, 0, leaf); box(half * 2, .08, .08, solid(0x6f7780, .4, .8), 0, .12, 0, leaf);
    for (let i = 0; i <= 8; i++) box(.05, 1.8, .05, solid(0x6f7780, .4, .8), -half + i * half / 4, 1, 0, leaf);
    site.group.add(leaf);
    const post = new THREE.Group(); post.position.copy(R(x + half + 1.6, SITE.y1 - 2.2));
    box(1.6, 2.4, 1.6, solid(0xf1f3f6, .55), 0, 1.2, 0, post); box(1.9, .15, 1.9, solid(0x2f5fb8, .5, .3), 0, 2.45, 0, post); site.group.add(post);
    addSolid(x + half + .7, SITE.y1 - 3.1, x + half + 2.5, SITE.y1 - 1.3, 'post');
    const sg = sign([{ t: title, s: 46 }, { t: sub, s: 28, w: 500, c: '#ffb347' }], 2.6, .7, { bg: color, w: 512, h: 140 });
    sg.position.copy(R(x, SITE.y1 + .2, 3.2)); sg.rotation.y = Math.PI; site.group.add(sg);
    for (const sx of [-1, 1]) box(.1, 3.3, .1, solid(0x6f7780, .4, .8), ...R(x + sx * (half + .2), SITE.y1 + .2, 1.65).toArray() as [number, number, number]);
  };
  truckGate(GATE_IN.x, GATE_IN.half, 'GATE 2 · TRUCKS IN', 'Raw materials · Dock 1 · one way', '#1f4f9c');
  truckGate(GATE_OUT.x, GATE_OUT.half, 'GATE 3 · TRUCKS OUT', 'Finished goods · Dock 2 · one way', '#7a5230');
  // monument sign
  const mon = new THREE.Group(); mon.position.copy(R(GATE_X - 10, SITE.y1 - 3));
  box(5, 1.6, .6, pbr('pavers', 1.2, { color: 0x8a8f98 }), 0, .8, 0, mon);
  const face = sign([{ t: 'FL-01  FLASHLIGHT FACTORY', s: 50 }, { t: 'Facilities Planning · IME 411 · E-JUST', s: 28, w: 500, c: '#ffb347' }], 4.8, 1.4, { w: 1024, h: 300 });
  face.position.set(0, .8, -.31); face.rotation.y = Math.PI; mon.add(face); site.group.add(mon);
  addSolid(GATE_X - 12.6, SITE.y1 - 3.4, GATE_X - 7.4, SITE.y1 - 2.6, 'sign');
}

// three tree shapes merged into single geometries with vertex colours, drawn as instances
function treeGeometry(kind: number) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, c: THREE.Color, jitter = .06) => {
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const k = 1 + (rnd() - .5) * jitter * 2; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  };
  const trunk = new THREE.CylinderGeometry(.11, .18, 2.2, 7); trunk.translate(0, 1.1, 0);
  parts.push(paint(trunk.toNonIndexed(), new THREE.Color(0x5a3d28)));
  const leaf = new THREE.Color(kind === 2 ? 0x2f6b34 : kind === 1 ? 0x5a8f3a : 0x467f37);
  if (kind === 2) { // conifer
    for (let i = 0; i < 3; i++) { const c = new THREE.ConeGeometry(1.5 - i * .38, 1.8, 9); c.translate(0, 2.1 + i * 1.0, 0); parts.push(paint(c.toNonIndexed(), leaf.clone().offsetHSL(0, 0, i * .03))); }
  } else {
    for (let i = 0; i < 5; i++) {
      const s = new THREE.IcosahedronGeometry(.9 + rnd() * .5, 1);
      s.translate((rnd() - .5) * 1.4, 2.6 + rnd() * 1.2, (rnd() - .5) * 1.4); parts.push(paint(s.toNonIndexed(), leaf.clone().offsetHSL((rnd() - .5) * .03, 0, (rnd() - .5) * .08), .1));
    }
  }
  const g = mergeGeometries(parts); g.computeVertexNormals(); return g;
}
function landscape() {
  const pts: [number, number, number][] = [];
  const blocked = (x: number, y: number) =>
    (x > -1.5 && x < 57.5 && y > -25.5 && y < 1.5) || (x > PARK.x0 - 1.4 && x < 85 && y > PARK.y0 - 1.2 && y < SITE.y1 + 1) ||
    (x > GATE_X - 5 && x < GATE_X + 9 && y > SITE.y1 - 6) || (x > GATE_X - 13.5 && x < GATE_X - 6.5 && y > SITE.y1 - 5) ||
    (x > 50 && x < 61 && y > -4 && y < 11) ||
    (x > GATE_IN.x - GATE_IN.half - 1.5 && x < GATE_IN.x + GATE_IN.half + 4 && y > REAR.y0 - 1.5) || (x > -16 && x < 1 && y > -11.5 && y < 2) ||
    (x > GATE_OUT.x - GATE_OUT.half - 6 && x < GATE_OUT.x + GATE_OUT.half + 4 && y > REAR.y0 - 1.5) || (x > 55 && x < 86 && y > -26.5 && y < -10) ||
    (y > REAR.y0 - 1.5 && y < REAR.y1 + 1.5 && x > GATE_IN.x - 5 && x < GATE_OUT.x + 5) || (x > TPARK.x0 - 2 && x < TPARK.x1 + 2 && y > TPARK.y0 - 2 && y < TPARK.y1 + 1);
  const add = (x: number, y: number, s: number) => { if (!blocked(x, y)) pts.push([x, y, s]); };
  for (let x = SITE.x0 + 3; x < SITE.x1 - 2; x += 6.5) { add(x + rnd() * 2, SITE.y0 + 2.5 + rnd(), .9 + rnd() * .5); add(x + rnd() * 2, SITE.y1 - 2.5 - rnd(), .9 + rnd() * .5); }
  for (let y = SITE.y0 + 4; y < SITE.y1 - 3; y += 6.5) { add(SITE.x0 + 2.5 + rnd(), y + rnd() * 2, .9 + rnd() * .5); add(SITE.x1 - 2.4, y, .9 + rnd() * .4); }
  for (let i = 0; i < 120; i++) add(SITE.x0 + rnd() * (SITE.x1 - SITE.x0), SITE.y0 + rnd() * (SITE.y1 - SITE.y0), .75 + rnd() * .6);
  for (let x = -90; x < 200; x += 9) { pts.push([x, ROAD_Y - 9, 1]); pts.push([x + 4.5, ROAD_Y + 9.4, 1.1]); }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, flatShading: false });
  const kinds = [0, 1, 2].map(k => ({ g: treeGeometry(k), list: [] as [number, number, number][] }));
  pts.forEach((p, i) => kinds[i % 5 === 0 ? 2 : i % 2].list.push(p));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const k of kinds) {
    const im = new THREE.InstancedMesh(k.g, mat, k.list.length);
    k.list.forEach(([x, y, s], i) => { const p = R(x, y); q.setFromAxisAngle(up, rnd() * 6.28); sc.set(s, s * (.9 + rnd() * .25), s); m4.compose(p, q, sc); im.setMatrixAt(i, m4); trees.push({ x: p.x, z: p.z, r: .3 * s }); });
    im.castShadow = true; im.receiveShadow = true; site.group.add(im);
  }
  // hedges along the north face and flower beds at the plaza
  const hx: number[] = []; for (let x = 7; x < 50; x += 1.2) if (x < 36.8 || x > 40) hx.push(x);
  const hg = new THREE.BoxGeometry(1.15, .75, .85, 2, 2, 2); const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) hp.setXYZ(i, hp.getX(i) * (1 + (rnd() - .5) * .12), hp.getY(i) * (1 + (rnd() - .5) * .2), hp.getZ(i) * (1 + (rnd() - .5) * .12));
  hg.computeVertexNormals();
  const him = new THREE.InstancedMesh(hg, solid(0x3b6e35, .9), hx.length);
  hx.forEach((x, i) => { m4.makeTranslation(...(R(x, 1.6, .37).toArray() as [number, number, number])); him.setMatrixAt(i, m4); }); him.castShadow = him.receiveShadow = true; site.group.add(him);
  const fl = [0xff6b8b, 0xffd23f, 0xb07cff, 0xff8a3d, 0xffffff];
  const bed = (x0: number, y0: number, x1: number, y1: number) => {
    plane(x0, y0, x1, y1, solid(0x4a3423, 1), .04);
    const n = Math.round((x1 - x0) * (y1 - y0) * 6), g = new THREE.IcosahedronGeometry(.1, 0);
    const im = new THREE.InstancedMesh(g, solid(0xffffff, .7), n), col = new THREE.Color();
    for (let i = 0; i < n; i++) { m4.makeTranslation(...(R(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), .14 + rnd() * .1).toArray() as [number, number, number])); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHex(fl[i % fl.length])); }
    site.group.add(im);
  };
  bed(51.4, 1.9, 54.2, 6.8); bed(GATE_X - 13, SITE.y1 - 5.6, GATE_X - 7, SITE.y1 - 4); bed(-.6, .95, 6, 2.4); bed(20, .95, 34, 2.2);
}

function props() {
  const pole = solid(0x5f6872, .45, .8);
  const lamp = (x: number, y: number) => {
    const p = R(x, y); box(.12, 6, .12, pole, p.x, 3, p.z); box(.1, .1, 1.2, pole, p.x, 5.95, p.z - .5);
    const head = box(.45, .1, .7, solid(0xffffff, .3, 0, { emissive: 0xfff2d0, emissiveIntensity: 2.5 }), p.x, 5.88, p.z - 1.0, site.group, false);
    site.lamps.push(head); trees.push({ x: p.x, z: p.z, r: .25 });
  };
  for (const y of [23.8, 16, 8.5]) lamp(59.4, y);
  for (const y of [24, 12, 0, -12, -26]) lamp(78.6, y);
  for (const y of [24, 12, 2, -14, -26]) lamp(GATE_IN.x + GATE_IN.half + .9, y);
  for (const x of [2, 20, 38, 56, 70]) lamp(x, REAR.y1 + .9);
  [0x2f6fe0, 0xffb347, 0x43b35a].forEach((c, i) => {
    const p = R(55.2 + i * 1.5, 7.6); box(.07, 7, .07, solid(0xd0d5dc, .3, .9), p.x, 3.5, p.z);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1, 8, 1), solid(c, .7, 0, { side: THREE.DoubleSide }));
    f.position.set(p.x + .76, 6.3, p.z); f.castShadow = true; site.group.add(f); site.flags.push(f); trees.push({ x: p.x, z: p.z, r: .2 });
  });
  const wood = pbr('wood', 1, { color: 0xc8a27a });
  for (const y of [3, 5.2]) { const p = R(58.6, y); box(.5, .07, 1.6, wood, p.x, .45, p.z); box(.07, .45, 1.6, wood, p.x + .22, .7, p.z); addSolid(58.3, y - .8, 58.9, y + .8, 'bench'); }
  for (const [x, y, c] of [[54.8, 1.1, 0x3d9a52], [55.5, 1.1, 0x2f6fe0]] as const) { const p = R(x, y); box(.5, .9, .5, solid(c, .5), p.x, .45, p.z); }
  const s = sign([{ t: 'STAFF ENTRANCE', s: 50 }, { t: 'Security check · PPE zone', s: 30, w: 500, c: '#ffb347' }], 2.4, .72, { bg: '#0d1526', w: 512, h: 150 });
  s.position.copy(R(STAFF_DOOR.x, .12, 2.75)); s.rotation.y = Math.PI; site.group.add(s);
  const d1 = sign([{ t: 'DOCK 1 · RECEIVING', s: 46 }], 3.2, .6, { bg: '#2f6fe0', w: 512, h: 96 }); d1.position.copy(R(-.12, -4.45, 4.6)); d1.rotation.y = -Math.PI / 2; site.group.add(d1);
  const d2 = sign([{ t: 'DOCK 2 · DISPATCH', s: 46 }], 3.2, .6, { bg: '#a27442', w: 512, h: 96 }); d2.position.copy(R(56.12, -18.45, 4.6)); d2.rotation.y = Math.PI / 2; site.group.add(d2);
}
export { solids };
