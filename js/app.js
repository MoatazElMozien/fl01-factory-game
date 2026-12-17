/* FL-01 Factory: Site Experience
   Coordinates: the Revit model uses x = east, y = north, z = up, in metres,
   origin at the building's north-west corner. three.js uses y = up, so
   Revit (x, y, z) -> three (x, z, -y). R() does that conversion. */
'use strict';
const R = (x, y, z = 0) => new THREE.Vector3(x, z, -y);
const $ = id => document.getElementById(id);
const rnd = rng(20261215);

// ---------- renderer, scene, camera ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
const SKY_TOP = new THREE.Color(0x3f86d6), SKY_BOT = new THREE.Color(0xd5ebfa);
scene.fog = new THREE.Fog(0xcfe5f6, 260, 760);

// gradient sky dome
{
  const g = new THREE.SphereGeometry(600, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY_TOP }, bot: { value: SKY_BOT } },
    vertexShader: 'varying vec3 w; void main(){ w = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 w; void main(){ float h = clamp(w.y*1.6+.08,0.,1.); gl_FragColor = vec4(mix(bot,top,pow(h,.7)),1.); }'
  });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky);
}
scene.add(new THREE.HemisphereLight(0xdbeeff, 0x6b7f4e, 0.75));
const sun = new THREE.DirectionalLight(0xfff1dc, 1.25);
sun.position.copy(R(-40, 50, 70)).add(R(28, -12));
sun.target.position.copy(R(28, -12));
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 260 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ---------- materials ----------
const mats = {};
const C = hex => new THREE.Color(hex).convertSRGBToLinear();
const M = (hex, o = {}) => { const k = hex + JSON.stringify(o); if (mats[k]) return mats[k]; const p = Object.assign({ roughness: .78, metalness: 0, flatShading: true }, o); if (p.emissive !== undefined) p.emissive = C(p.emissive); return (mats[k] = new THREE.MeshStandardMaterial(Object.assign(p, { color: C(hex) }))); };
// department palette (codes from the report)
const DEPT = {
  '01': ['Receiving', 0x7aa7d9], '02': ['Raw stores', 0x8d99ae], '03': ['Bought parts', 0x8d99ae],
  '04': ['CNC body cell', 0x4f86f7], '05': ['ABS molding', 0xff8a3d], '06': ['Reflector forming', 0xb07cff],
  '07': ['Contact stamping', 0xf6c445], '08': ['PCB soldering', 0x22c1b0], '09': ['Kitting', 0x5cc46b],
  '10': ['Final assembly', 0x43b35a], '11': ['Final test', 0xff5d73], '12': ['Packing', 0xc99b62],
  '13': ['Finished goods', 0xb88a55], '14': ['Dispatch', 0xa8794a], '16': ['Toolroom', 0x8a8f99],
  '17': ['Utilities', 0x6f7a8c], '18': ['Waste', 0x7c8b5a], '19': ['Welfare & admin', 0xe58fb4]
};
const PREFIX_DEPT = { RC: '01', RS: '02', BP: '03', CN: '04', MO: '05', RF: '06', ST: '07', EL: '08', KT: '09', AS: '10', QA: '11', PK: '12', FG: '13', DS: '14', TL: '16', UT: '17', WS: '18', WF: '19', LK: '19', WA: '19', WB: '19', FA: '19', AD: '19', SC: '19', SE: '19' };
// department floor blocks (Tompkins block layout, report section 8): north band y 0..-9, aisle -9..-13, south band -13..-24
const NBAND = [['01', 8], ['02', 7], ['04', 9], ['06', 7], ['07', 6], ['18', 2.5], ['17', 2.5], ['16', 5], ['19', 9]];
const SBAND = [['03', 7], ['05', 7], ['08', 6.2], ['09', 6], ['10', 6], ['11', 4.9], ['12', 5.2], ['13', 7.9], ['14', 5.8]];
const BLOCK = {};
{ let x = 0; for (const [c, w] of NBAND) { BLOCK[c] = { x0: x, x1: x + w, y0: -9, y1: 0, band: 'N' }; x += w; } }
{ let x = 0; for (const [c, w] of SBAND) { BLOCK[c] = { x0: x, x1: x + w, y0: -24, y1: -13, band: 'S' }; x += w; } }

// ---------- helpers ----------
function box(w, h, d, mat, x, y, z, parent = scene, cast = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
// flat rectangle on the ground, in Revit coords
function patch(x0, y0, x1, y1, mat, h = 0.01, parent = scene) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0)), mat);
  m.rotation.x = -Math.PI / 2; m.position.copy(R((x0 + x1) / 2, (y0 + y1) / 2, h)); m.receiveShadow = true; parent.add(m); return m;
}
function textTex(lines, o = {}) {
  const c = document.createElement('canvas'), W = o.w || 512, H = o.h || 128; c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (o.bg) { g.fillStyle = o.bg; roundRect(g, 0, 0, W, H, o.r ?? 18); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    g.fillStyle = l.c || o.color || '#fff'; g.font = `${l.w || 700} ${l.s || 44}px Inter, system-ui, sans-serif`;
    g.fillText(l.t, W / 2, H * (i + 1) / (lines.length + 1));
  });
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function sprite(tex, w, h) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  s.scale.set(w, h, 1); return s;
}

// ---------- colliders (three-space x/z) ----------
const solids = [];   // {x0,z0,x1,z1,tag} axis-aligned boxes: car + walker
const trees = [];    // {x,z,r}
const wallMeshes = []; // walls are ray-tested so door openings stay open
function addSolid(rx0, ry0, rx1, ry1, tag = '') {
  const a = R(rx0, ry0), b = R(rx1, ry1);
  const s = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), tag };
  solids.push(s); return s;
}

// =====================================================================
// SITE (outside the building)
// The Revit model gives the building, the security post pad, the plaza
// pad and the 60-degree parking pad. Road, gate, fence, landscaping and
// parked cars are added around them.
// =====================================================================
const SITE = { x0: -22, x1: 92, y0: -46, y1: 31 };         // fence line
const ROAD_Y = 38;                                          // public road centreline
const GATE_X = 68.7;                                        // main gate centreline (enters the parking pad)
const PARK = { x0: 60, x1: 77.4, y0: 8, y1: 23.75 };        // Revit FP401-PAD parking surface
const PLAZA = { x0: 54.4, x1: 59.3, y0: 1.5, y1: 7 };       // Revit pedestrian pad
const SECPAD = { x0: 56.3, x1: 58.7, y0: -2.8, y1: -0.3 };   // Revit security post pad
const STAFF_DOOR = { x: 52.68, y: 0 };                      // opening in the north wall (Revit)

const mGrass = M(0x6aa84f), mGrass2 = M(0x5e9c49), mAsph = M(0x41464f, { roughness: .95 }), mAsph2 = M(0x4b515b, { roughness: .95 });
const mCurb = M(0xd9dde3), mPave = M(0xcdbfa8), mPave2 = M(0xb9c4cf), mWhite = M(0xffffff, { roughness: .6 }), mYellow = M(0xffcf3f, { roughness: .6 });
const mLine = new THREE.MeshBasicMaterial({ color: C(0xf4f4f0) }), mLineY = new THREE.MeshBasicMaterial({ color: C(0xffd23f) });

function buildSite() {
  // ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), M(0x78b35a));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
  patch(SITE.x0, SITE.y0, SITE.x1, SITE.y1, mGrass, -0.01);
  // public road + pavements
  patch(-200, ROAD_Y - 4.5, 260, ROAD_Y + 4.5, mAsph, 0.0);
  patch(-200, ROAD_Y - 6.5, 260, ROAD_Y - 4.5, mPave2, 0.06);
  patch(-200, ROAD_Y + 4.5, 260, ROAD_Y + 6.5, mPave2, 0.06);
  for (let x = -200; x < 260; x += 6) patch(x, ROAD_Y - 0.08, x + 3, ROAD_Y + 0.08, mLine, 0.012);
  // gate apron and driveway into the parking pad
  patch(GATE_X - 3.6, PARK.y1 - 0.5, GATE_X + 3.6, ROAD_Y - 4.5, mAsph2, 0.003);
  // service road for trucks: around the east and south side to both docks
  patch(77.4, -30, 84, 23.75, mAsph2, 0.003);               // east road
  patch(56, -24.5, 84, -12, mAsph2, 0.004);                  // dispatch apron (east dock y -16.45..-20.45)
  patch(-14, -36, 84, -29.5, mAsph2, 0.003);                 // south road
  patch(-14, -36, -7.5, -1, mAsph2, 0.003);                  // west road
  patch(-14, -9, 0, 0.5, mAsph2, 0.004);                     // receiving apron (west dock y -2.45..-6.45)
  patch(77.4, 18, 84, 23.75, mAsph2, 0.004);
  // parking pad (asphalt) with 60-degree stalls on both sides of a one-way aisle
  patch(PARK.x0, PARK.y0, PARK.x1, PARK.y1, mAsph, 0.005);
  buildStalls();
  // pedestrian route: parking -> plaza -> security -> staff door
  patch(PLAZA.x0, PLAZA.y0, PLAZA.x1, PLAZA.y1, mPave, 0.03);
  patch(SECPAD.x0, SECPAD.y0, SECPAD.x1, SECPAD.y1, mPave, 0.03);
  patch(51.2, 0, 59.3, 1.5, mPave, 0.03);                      // apron at the staff door
  patch(59.3, 3, 60, 10.5, mPave, 0.03);                       // link into the parking pad
  for (let i = 0; i < 6; i++) patch(55 + i * 0.7, 7, 55.4 + i * 0.7, 8, mWhite, 0.035); // zebra crossing feel
  // building plinth path around the building
  patch(-0.8, -24.8, 56.8, -24, mPave2, 0.02); patch(-0.8, 0, 51.2, 0.8, mPave2, 0.02);
  // fence (with gate opening)
  buildFence();
  buildGate();
  buildLandscape();
  buildParkedCars();
  buildProps();
  // building footprint as a solid for the car (walls stop the walker separately)
  addSolid(-0.1, -24.1, 56.1, 0.1, 'building');
}

// thin painted line on the ground between two Revit points
function groundLine(x0, y0, x1, y1, mat = mLine, w = 0.12, h = 0.012) {
  const a = R(x0, y0), b = R(x1, y1), L = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L, w), mat);
  m.rotation.set(-Math.PI / 2, 0, Math.atan2(-(b.z - a.z), b.x - a.x));
  m.position.copy(a.add(b).multiplyScalar(.5)); m.position.y = h; m.receiveShadow = true; scene.add(m); return m;
}
// heading for three.js objects whose forward is local +z, from a Revit direction
const yawOf = (dx, dy) => Math.atan2(dx, -dy);
function buildStalls() {
  // one-way aisle runs north -> south down the middle of the pad; 60-degree stalls on both sides,
  // angled for southbound traffic (report: 60-degree layout, 300.91 m2)
  const ax0 = 66.1, ax1 = 71.3, s60 = Math.sin(Math.PI / 3), c60 = .5, depth = 5.2, w = 2.6 / s60, len = depth / s60;
  const stalls = [];
  for (const side of [-1, 1]) {
    const edge = side < 0 ? ax0 : ax1, dx = side * s60, dy = -c60;   // into-stall direction
    for (let k = 0; k <= 4; k++) {
      const y = PARK.y1 - 1.2 - k * w;
      groundLine(edge, y, edge + dx * len, y + dy * len);
      if (k < 4) stalls.push({ side, x: edge + dx * len / 2, y: y - w / 2 + dy * len / 2, heading: yawOf(dx, dy), n: stalls.length + 1 });
    }
  }
  groundLine(ax0, PARK.y1 - .3, ax0, PARK.y0 + 1, mLine, .1); groundLine(ax1, PARK.y1 - .3, ax1, PARK.y0 + 1, mLine, .1);
  // aisle arrows
  for (const y of [20, 15, 10.5]) {
    const t = textTex([{ t: '⬇', s: 120 }], { w: 128, h: 128, color: '#f4f4f0' });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
    m.rotation.x = -Math.PI / 2; m.position.copy(R(68.7, y, 0.013)); scene.add(m);
  }
  // accessible bay marking on stall 1
  const t = textTex([{ t: '♿', s: 100 }], { w: 128, h: 128, color: '#6fa8ff' });
  const acc = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
  acc.rotation.x = -Math.PI / 2; acc.position.copy(R(stalls[0].x, stalls[0].y, 0.014)); scene.add(acc);
  SITE.stalls = stalls;
  // "P" sign
  const p = sprite(textTex([{ t: 'P', s: 96 }, { t: 'Staff & visitors', s: 30, w: 600 }], { w: 256, h: 256, bg: '#2f6fe0' }), 2.2, 2.2);
  p.position.copy(R(60.4, 23.2, 3.2)); scene.add(p);
  const pole = box(0.1, 2.2, 0.1, M(0x9aa3ad), 0, 0, 0); pole.position.copy(R(60.4, 23.2, 1.1));
}

function buildFence() {
  const mPost = M(0x52606d), mMesh = new THREE.MeshStandardMaterial({ color: 0x3c4a57, transparent: true, opacity: .35, side: THREE.DoubleSide });
  const seg = (x0, y0, x1, y1) => {
    const a = R(x0, y0), b = R(x1, y1), L = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.9), mMesh);
    m.position.copy(a.clone().add(b).multiplyScalar(.5)); m.position.y = .95; m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); scene.add(m);
    const n = Math.max(1, Math.round(L / 3));
    for (let i = 0; i <= n; i++) posts.push(a.clone().lerp(b, i / n));
    const rail = box(L, .06, .06, mPost, 0, 1.95, 0); rail.position.x = m.position.x; rail.position.z = m.position.z; rail.rotation.y = m.rotation.y;
    // thin solid so the car and walker cannot pass
    const t = .3; addSolid(Math.min(x0, x1) - t, Math.min(y0, y1) - t, Math.max(x0, x1) + t, Math.max(y0, y1) + t, 'fence');
  };
  const posts = [];
  const { x0, x1, y0, y1 } = SITE;
  seg(x0, y1, GATE_X - 4.2, y1); seg(GATE_X + 4.2, y1, x1, y1);
  seg(x1, y1, x1, y0); seg(x1, y0, x0, y0); seg(x0, y0, x0, y1);
  const pg = new THREE.BoxGeometry(.09, 2, .09); pg.translate(0, 1, 0);
  const im = new THREE.InstancedMesh(pg, mPost, posts.length), m4 = new THREE.Matrix4();
  posts.forEach((p, i) => { m4.makeTranslation(p.x, 0, p.z); im.setMatrixAt(i, m4); });
  im.castShadow = true; scene.add(im);
}

let barrier = null;
function buildGate() {
  // gatehouse beside the entrance
  const g = new THREE.Group(); g.position.copy(R(GATE_X + 6.2, SITE.y1 - 2.6));
  box(2.6, 2.6, 2.4, M(0xf2f4f7), 0, 1.3, 0, g); box(3, .2, 2.8, M(0x2f6fe0), 0, 2.7, 0, g);
  const glass = M(0x9fd3ff, { roughness: .1, metalness: .2 }); box(2.62, 1, 1.6, glass, 0, 1.6, 0, g);
  scene.add(g); addSolid(GATE_X + 4.8, SITE.y1 - 3.9, GATE_X + 7.6, SITE.y1 - 1.3, 'gatehouse');
  const sign = sprite(textTex([{ t: 'MAIN GATE', s: 54 }, { t: 'FL-01 · Security check', s: 30, w: 500 }], { bg: '#0d1526', w: 512, h: 160 }), 4.2, 1.3);
  sign.position.copy(R(GATE_X + 6.2, SITE.y1 - 2.6, 3.6)); scene.add(sign);
  // boom barrier
  const post = box(.4, 1.1, .4, M(0xffcf3f), 0, 0, 0); post.position.copy(R(GATE_X - 3.6, SITE.y1 - 0.4, .55));
  const arm = new THREE.Group(); arm.position.copy(R(GATE_X - 3.6, SITE.y1 - 0.4, 1.0));
  for (let i = 0; i < 7; i++) box(1, .12, .12, i % 2 ? M(0xffffff) : M(0xe63946), .5 + i, 0, 0, arm);
  scene.add(arm); barrier = { arm, open: 0, solid: addSolid(GATE_X - 3.6, SITE.y1 - 0.6, GATE_X + 3.6, SITE.y1 - 0.2, 'barrier') };
  // monument sign
  const mon = new THREE.Group(); mon.position.copy(R(GATE_X - 10, SITE.y1 - 3));
  box(5, 1.6, .6, M(0x0d1526), 0, .8, 0, mon);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.4), new THREE.MeshBasicMaterial({ map: textTex([{ t: 'FL-01  FLASHLIGHT FACTORY', s: 50 }, { t: 'Facilities Planning · IME 411 · E-JUST', s: 28, w: 500, c: '#ffb347' }], { w: 1024, h: 300 }), transparent: true }));
  face.position.set(0, .8, .31); mon.add(face); mon.rotation.y = Math.PI; scene.add(mon);
  addSolid(GATE_X - 12.6, SITE.y1 - 3.4, GATE_X - 7.4, SITE.y1 - 2.6, 'sign');
}

// trees: instanced trunks + two canopy shapes
function buildLandscape() {
  const pts = [];
  const blocked = (x, y) =>
    (x > -1.5 && x < 57.5 && y > -25.5 && y < 1.5) ||                   // building
    (x > PARK.x0 - 1.4 && x < 85 && y > PARK.y0 - 1.2 && y < SITE.y1 + 1) ||
    (x > GATE_X - 5 && x < GATE_X + 9 && y > SITE.y1 - 6) ||
    (x > GATE_X - 13.5 && x < GATE_X - 6.5 && y > SITE.y1 - 5) ||
    (x > 50 && x < 61 && y > -4 && y < 11) ||                          // plaza + security
    (x > 55 && x < 86 && y > -32 && y < -10) || (x > 76 && x < 86) ||   // east road + dispatch apron
    (y > -37.5 && y < -28) || (x > -15.5 && x < -6 && y < 1.5) || (x > -15 && x < 1 && y > -10 && y < 2);
  const add = (x, y, s) => { if (!blocked(x, y)) pts.push([x, y, s]); };
  // rows along the fence
  for (let x = SITE.x0 + 3; x < SITE.x1 - 2; x += 6.5) { add(x + rnd() * 2, SITE.y0 + 2.5 + rnd(), .9 + rnd() * .5); add(x + rnd() * 2, SITE.y1 - 2.5 - rnd(), .9 + rnd() * .5); }
  for (let y = SITE.y0 + 4; y < SITE.y1 - 3; y += 6.5) { add(SITE.x0 + 2.5 + rnd(), y + rnd() * 2, .9 + rnd() * .5); add(SITE.x1 - 2.4, y, .9 + rnd() * .4); }
  // clusters on the lawns
  for (let i = 0; i < 160; i++) add(SITE.x0 + rnd() * (SITE.x1 - SITE.x0), SITE.y0 + rnd() * (SITE.y1 - SITE.y0), .7 + rnd() * .7);
  // avenue along the public road (outside the fence)
  for (let x = -80; x < 200; x += 9) { pts.push([x, ROAD_Y - 8.2, 1]); pts.push([x + 4.5, ROAD_Y + 8.4, 1.1]); }
  const trunkG = new THREE.CylinderGeometry(.14, .2, 1.6, 6); trunkG.translate(0, .8, 0);
  const crownA = new THREE.IcosahedronGeometry(1.6, 0); crownA.translate(0, 2.9, 0);
  const crownB = new THREE.ConeGeometry(1.4, 3.6, 7); crownB.translate(0, 3.2, 0);
  const trunks = new THREE.InstancedMesh(trunkG, M(0x7a5536), pts.length);
  const A = pts.filter((_, i) => i % 3), B = pts.filter((_, i) => !(i % 3));
  const cA = new THREE.InstancedMesh(crownA, M(0xffffff), A.length), cB = new THREE.InstancedMesh(crownB, M(0xffffff), B.length);
  const greens = [0x4f9a4a, 0x5fae52, 0x3f8a46, 0x78b84f, 0x8cc152, 0xe0a33a, 0xd9634a]; // a few autumn trees for colour
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color();
  pts.forEach(([x, y, s], i) => { const p = R(x, y); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6); sc.set(s, s, s); m4.compose(p, q, sc); trunks.setMatrixAt(i, m4); trees.push({ x: p.x, z: p.z, r: .35 * s }); });
  const fill = (im, arr) => arr.forEach(([x, y, s], i) => { const p = R(x, y); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6); sc.set(s, s * (.9 + rnd() * .3), s); m4.compose(p, q, sc); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHex(greens[Math.floor(rnd() * (rnd() < .85 ? 5 : 7))]).convertSRGBToLinear()); });
  fill(cA, A); fill(cB, B);
  for (const im of [trunks, cA, cB]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  // flower beds near the plaza and gate
  const fl = [0xff6b8b, 0xffd23f, 0xb07cff, 0xff8a3d, 0xffffff];
  const bed = (x0, y0, x1, y1) => {
    patch(x0, y0, x1, y1, M(0x6b4a33), .04);
    const n = Math.round((x1 - x0) * (y1 - y0) * 5), g = new THREE.IcosahedronGeometry(.13, 0);
    const im = new THREE.InstancedMesh(g, M(0xffffff), n);
    for (let i = 0; i < n; i++) { m4.makeTranslation(...R(x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), .15 + rnd() * .12).toArray()); im.setMatrixAt(i, m4); im.setColorAt(i, col.setHex(fl[i % fl.length]).convertSRGBToLinear()); }
    scene.add(im);
  };
  bed(51.4, 1.9, 54.2, 6.8); bed(GATE_X - 13, SITE.y1 - 5.6, GATE_X - 7, SITE.y1 - 4); bed(-0.6, 0.9, 6, 2.4); bed(20, 0.9, 34, 2.2);
  // hedge along the building's north face
  const hx = []; for (let x = 7; x < 50; x += 1.2) if (x < 36.8 || x > 40) hx.push(x);
  const hg = new THREE.BoxGeometry(1.1, .7, .8), him = new THREE.InstancedMesh(hg, M(0x3f7d3c), hx.length);
  hx.forEach((x, i) => { m4.makeTranslation(...R(x, 1.6, .35).toArray()); him.setMatrixAt(i, m4); }); him.castShadow = him.receiveShadow = true; scene.add(him);
}

const CAR_COLORS = [0xe63946, 0x2f6fe0, 0xf4f4f0, 0x2a2d34, 0x2ec4b6, 0xffb347, 0x8d99ae, 0x9b5de5];
function makeCar(color, kind = 'car') {
  const g = new THREE.Group();
  const body = M(color, { roughness: .35, metalness: .25 }), dark = M(0x1d2129), glass = M(0x9fd3ff, { roughness: .1, metalness: .3 }), lamp = M(0xfff3b0, { emissive: 0x666633 }), tail = M(0xff3344, { emissive: 0x440000 });
  if (kind === 'truck') {
    box(2.4, 2.6, 2.2, body, 0, 1.6, 3.2, g); box(2.3, .9, .1, glass, 0, 2.3, 4.31, g);
    box(2.5, 3, 6.4, M(0xf2f4f7), 0, 1.9, -1.4, g); box(2.4, .3, 9.6, dark, 0, .45, .2, g);
    for (const z of [3.1, -0.6, -3.4]) for (const x of [-1.1, 1.1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .35, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(x, .5, z); w.castShadow = true; g.add(w); }
    return g;
  }
  box(1.8, .6, 4.2, body, 0, .62, 0, g);
  box(1.6, .55, 2.2, body, 0, 1.18, -.25, g);
  box(1.62, .42, 1.9, glass, 0, 1.2, -.25, g);
  box(1.2, .38, .05, glass, 0, 1.16, .87, g);
  box(.35, .14, .05, lamp, -.62, .72, 2.1, g); box(.35, .14, .05, lamp, .62, .72, 2.1, g);
  box(.35, .14, .05, tail, -.62, .72, -2.1, g); box(.35, .14, .05, tail, .62, .72, -2.1, g);
  g.wheels = [];
  for (const z of [1.35, -1.35]) for (const x of [-.86, .86]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .24, 14), dark); w.rotation.z = Math.PI / 2; w.position.set(x, .34, z); w.castShadow = true; g.add(w); g.wheels.push(w);
  }
  return g;
}

const parked = [];
function buildParkedCars() {
  // staff cars already parked (stall 1 = accessible bay stays free, plus two more free bays for the player)
  const free = new Set([1, 3, 6]);
  for (const s of SITE.stalls) {
    if (free.has(s.n)) continue;
    const c = makeCar(CAR_COLORS[s.n % CAR_COLORS.length]);
    c.position.copy(R(s.x, s.y)); c.rotation.y = s.heading; scene.add(c);
    parked.push(c);
    const p = c.position; solids.push({ x0: p.x - 1.5, x1: p.x + 1.5, z0: p.z - 1.5, z1: p.z + 1.5, tag: 'car' });
  }
  // a delivery truck at the dispatch dock
  const tr = makeCar(0x2f6fe0, 'truck'); tr.position.copy(R(62.5, -18.45)); tr.rotation.y = -Math.PI / 2; scene.add(tr);
  addSolid(57.5, -19.8, 67.7, -17.1, 'truck');
  // a coil/bar delivery van at receiving
  const v = makeCar(0xf4f4f0, 'truck'); v.position.copy(R(-6.5, -4.45)); v.rotation.y = Math.PI / 2; scene.add(v);
  addSolid(-11.7, -5.8, -1.4, -3.1, 'truck');
}

function buildProps() {
  // street lamps along the driveway and parking
  const pole = M(0x52606d), head = M(0xfff6d5, { emissive: 0x8a7a40 });
  const lamp = (x, y) => { const p = R(x, y); box(.12, 5, .12, pole, p.x, 2.5, p.z); box(.5, .14, .9, head, p.x, 5, p.z); trees.push({ x: p.x, z: p.z, r: .25 }); };
  for (const y of [23.8, 16, 8.5]) { lamp(59.4, y); lamp(78, y); }
  for (const x of [-6, 14, 34, 54]) lamp(x, -27.8);
  // flags at the plaza
  const fc = [0x2f6fe0, 0xffb347, 0x43b35a];
  fc.forEach((c, i) => {
    const p = R(55.2 + i * 1.5, 7.6); box(.08, 6, .08, M(0xd0d5dc), p.x, 3, p.z);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .9), M(c, { side: THREE.DoubleSide })); f.position.set(p.x + .72, 5.4, p.z); f.castShadow = true; scene.add(f); FLAGS.push(f);
    trees.push({ x: p.x, z: p.z, r: .2 });
  });
  // benches + bike rack on the plaza
  const wood = M(0xb07a4a);
  for (const y of [3, 5.2]) { const p = R(58.6, y); box(.5, .08, 1.6, wood, p.x, .45, p.z); box(.08, .45, 1.6, wood, p.x + .22, .7, p.z); addSolid(58.3, y - .8, 58.9, y + .8, 'bench'); }
  // bins
  for (const [x, y, c] of [[54.8, 1.1, 0x43b35a], [55.5, 1.1, 0x2f6fe0]]) { const p = R(x, y); box(.5, .9, .5, M(c), p.x, .45, p.z); }
  // signboard by the staff door
  const s = sprite(textTex([{ t: 'STAFF ENTRANCE', s: 50 }, { t: 'Security check · PPE zone', s: 30, w: 500, c: '#ffb347' }], { bg: '#0d1526', w: 512, h: 150 }), 3, .9);
  s.position.copy(R(52.68, 0.4, 3.2)); scene.add(s);
  // dock signs
  const d1 = sprite(textTex([{ t: 'DOCK 1 · RECEIVING', s: 46 }], { bg: '#2f6fe0', w: 512, h: 96 }), 3.6, .7); d1.position.copy(R(-0.4, -4.45, 4.8)); scene.add(d1);
  const d2 = sprite(textTex([{ t: 'DOCK 2 · DISPATCH', s: 46 }], { bg: '#a8794a', w: 512, h: 96 }), 3.6, .7); d2.position.copy(R(56.4, -18.45, 4.8)); scene.add(d2);
}
const FLAGS = [];

// =====================================================================
// THE FACTORY: Revit model (GLB exported from the team's .rvt)
// =====================================================================
const FACTORY = { roof: null, equipment: {}, zones: [], walls: [], labels: [], deptFloor: new THREE.Group() };
const STATUS = {}; // machine status beacons, filled in step 4

function classify(o) {
  const n = (o.userData.name || o.name || '').trim();
  o.geometry.computeBoundingBox();
  const bb = new THREE.Box3().setFromObject(o);
  const h = bb.max.y - bb.min.y;
  if (/roof/i.test(n)) return { kind: 'roof', n, bb };
  if (/Wall/.test(n)) return { kind: /exterior/.test(n) ? 'xwall' : 'iwall', n, bb };
  if (/^Floor/.test(n)) return { kind: 'slab', n, bb };
  if (/PAD/.test(n)) return { kind: 'pad', n, bb };
  if (/^CN-DETAIL/.test(n)) return { kind: 'detail', n, bb };
  if (h < 0.06) return { kind: 'zone', n, bb };
  return { kind: 'equip', n, bb };
}

// meshopt stores positions as normalized integers; r128 only de-normalizes on the GPU,
// so convert once to floats for bounding boxes, ray casts and collision
function dequantize(geo) {
  for (const k of Object.keys(geo.attributes)) {
    const a = geo.attributes[k];
    if (!a.normalized || a.array instanceof Float32Array) continue;
    const A = a.array, max = A instanceof Int8Array ? 127 : A instanceof Uint8Array ? 255 : A instanceof Int16Array ? 32767 : 65535, signed = A instanceof Int8Array || A instanceof Int16Array;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < a.itemSize; j++) { const v = a.isInterleavedBufferAttribute ? A[i * a.data.stride + a.offset + j] : A[i * a.itemSize + j]; out[i * a.itemSize + j] = signed ? Math.max(v / max, -1) : v / max; }
    geo.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
  }
  geo.computeBoundingBox(); geo.computeBoundingSphere();
}
function styleFactory(root) {
  root.traverse(o => { if (o.isMesh) dequantize(o.geometry); });
  root.updateMatrixWorld(true);
  const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const mWallX = M(0xeef1f5), mWallI = M(0xf7f3ea), mRoof = M(0x3b5f99, { side: THREE.DoubleSide, roughness: .55, metalness: .3 }), mSlab = M(0xc9ccd2, { roughness: .9 });
  for (const o of meshes) {
    const c = classify(o), code = c.n.split(' - ')[0].trim(), name = c.n.split(' - ').slice(1).join(' - ').trim();
    o.castShadow = c.kind !== 'zone' && c.kind !== 'slab'; o.receiveShadow = true;
    const dept = code === 'SEC-K' ? null : PREFIX_DEPT[code.slice(0, 2)];
    const tint = dept ? DEPT[dept][1] : 0xd6dbe4;
    switch (c.kind) {
      case 'roof': o.material = mRoof; FACTORY.roof = o; break;
      case 'xwall': o.material = mWallX; FACTORY.walls.push(o); wallMeshes.push(o); break;
      case 'iwall': o.material = mWallI; FACTORY.walls.push(o); wallMeshes.push(o); break;
      case 'slab': o.material = mSlab; break;
      case 'pad': o.visible = false; break;  // replaced by the site paving
      case 'detail': o.material = M(0xd1d7df, { roughness: .45, metalness: .45 }); break;
      case 'zone': {
        o.material = new THREE.MeshBasicMaterial({ color: C(tint), transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
        o.position.y += 0.015; o.renderOrder = 2; FACTORY.zones.push({ o, code, name, dept }); break;
      }
      default: {
        // equipment: machines get a cleaner industrial look, furniture stays light
        const machine = /Haas|Shibaura|HARSLE|Hoston|Creusen|Hakko|Shini|press|dryer|extract|Compressor/i.test(name);
        const base = new THREE.Color(tint);
        if (!machine) base.lerp(new THREE.Color(0xffffff), .45);
        o.material = M(base.getHex(), machine ? { roughness: .5, metalness: .25 } : {});
        FACTORY.equipment[code] = { o, code, name, dept, bb: c.bb, machine };
      }
    }
  }
}

function buildDeptFloors() {
  // painted department areas, aisle lines and floor labels
  for (const [code, b] of Object.entries(BLOCK)) {
    const col = new THREE.Color(DEPT[code][1]).lerp(new THREE.Color(0xc9ccd2), .72);
    patch(b.x0 + .08, b.y0 + .08, b.x1 - .08, b.y1 - .08, M(col.getHex(), { roughness: .9 }), 0.004, FACTORY.deptFloor);
    if (b.x1 - b.x0 < 3) continue;
    const t = textTex([{ t: `${code} · ${DEPT[code][0].toUpperCase()}`, s: 44 }], { w: 640, h: 90, color: 'rgba(13,21,38,.75)' });
    const w = Math.min(b.x1 - b.x0 - .6, 5.6);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 90 / 640), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, b.band === 'N' ? 0 : Math.PI); m.position.copy(R((b.x0 + b.x1) / 2, b.band === 'N' ? -8.45 : -13.55, 0.02)); FACTORY.deptFloor.add(m);
    // hanging department sign (visible in walk mode and overview)
    const s = sprite(textTex([{ t: code, s: 52, c: '#ffb347' }, { t: DEPT[code][0], s: 40 }], { bg: 'rgba(13,21,38,.86)', w: 420, h: 160 }), 2.3, .88);
    s.position.copy(R((b.x0 + b.x1) / 2, b.band === 'N' ? -8.2 : -13.8, 4.7)); FACTORY.labels.push(s); FACTORY.deptFloor.add(s);
  }
  // aisle: 4 m main aisle between the bands, yellow safety lines + walkway strip
  patch(0.2, -12.98, 55.8, -9.02, M(0x9ea6b3, { roughness: .9 }), 0.005, FACTORY.deptFloor);
  for (const y of [-9.05, -12.95]) patch(0.2, y - .06, 55.8, y + .06, mLineY, 0.012, FACTORY.deptFloor);
  for (let x = 1; x < 55; x += 2.2) patch(x, -11.04, x + 1.1, -10.96, mLine, 0.012, FACTORY.deptFloor);
  scene.add(FACTORY.deptFloor);
}

// =====================================================================
// SIMULATION (same engine as the presentation simulation)
// =====================================================================
const SIM = { S: null, speed: 10, acc: 0 };
function newSim() { SIM.S = makeSim({ demand: 34400, breakdowns: true, seed: 11 }); }
function simTick(dt) {
  const S = SIM.S; if (!S) return;
  SIM.acc += dt * SIM.speed;
  let n = Math.min(600, Math.floor(SIM.acc)); SIM.acc -= n;
  while (n-- > 0) { S.step(); if (S.t >= SHIFT) { newSim(); toast('New shift started'); break; } }
}
function hud() {
  const S = SIM.S; if (!S) return;
  const m = 7 * 60 + Math.floor(S.t / 60); $('sClock').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('sGood').textContent = S.good;
  $('sPlan').textContent = Math.round(100 * S.good / Math.max(1, S.target * S.t / SHIFT)) + '%';
  $('sTrips').textContent = S.trips;
}

// =====================================================================
// UI helpers
// =====================================================================
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => t.style.opacity = 0, ms); }
function hint(html) { $('hint').innerHTML = html; $('hint').style.opacity = html ? 1 : 0; }
function prompt(html) { const p = $('prompt'); if (!html) { p.style.display = 'none'; p.dataset.h = ''; return; } if (p.dataset.h !== html) { p.innerHTML = html; p.dataset.h = html; } p.style.display = 'block'; }

// minimap: static site drawing + live markers
const mini = $('mini'), mg = mini.getContext('2d');
let miniBase = null;
const MINI = { x0: SITE.x0 - 4, x1: SITE.x1 + 4, y0: SITE.y0 - 2, y1: ROAD_Y + 8 };
function miniXY(p) { // three-space point -> minimap pixel
  const W = mini.width, H = mini.height, sx = W / (MINI.x1 - MINI.x0), sy = H / (MINI.y1 - MINI.y0), s = Math.min(sx, sy);
  const ox = (W - s * (MINI.x1 - MINI.x0)) / 2, oy = (H - s * (MINI.y1 - MINI.y0)) / 2;
  return [ox + (p.x - MINI.x0) * s, oy + (MINI.y1 + p.z) * s, s];
}
function drawMiniBase() {
  const dpr = Math.min(devicePixelRatio, 2); mini.width = mini.clientWidth * dpr; mini.height = mini.clientHeight * dpr;
  const c = document.createElement('canvas'); c.width = mini.width; c.height = mini.height; const g = c.getContext('2d');
  g.fillStyle = '#8cbf72'; g.fillRect(0, 0, c.width, c.height);
  const rect = (x0, y0, x1, y1, col) => { const a = miniXY(R(x0, y1)), b = miniXY(R(x1, y0)); g.fillStyle = col; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); };
  rect(MINI.x0, ROAD_Y - 4.5, MINI.x1, ROAD_Y + 4.5, '#41464f');
  rect(GATE_X - 3.6, PARK.y1, GATE_X + 3.6, ROAD_Y - 4.5, '#4b515b');
  rect(77.4, -30, 84, 23.75, '#4b515b'); rect(56, -24.5, 84, -12, '#4b515b'); rect(-14, -36, 84, -29.5, '#4b515b'); rect(-14, -36, -7.5, -1, '#4b515b'); rect(-14, -9, 0, .5, '#4b515b');
  rect(PARK.x0, PARK.y0, PARK.x1, PARK.y1, '#41464f');
  rect(PLAZA.x0, PLAZA.y0, PLAZA.x1, PLAZA.y1, '#cdbfa8'); rect(51.2, 0, 59.3, 1.5, '#cdbfa8');
  rect(0, -24, 56, 0, '#c9ccd2');
  for (const [code, b] of Object.entries(BLOCK)) rect(b.x0 + .3, b.y0 + .3, b.x1 - .3, b.y1 - .3, '#' + new THREE.Color(DEPT[code][1]).getHexString());
  g.strokeStyle = '#3c4a57'; g.lineWidth = 1; const a = miniXY(R(SITE.x0, SITE.y1)), b = miniXY(R(SITE.x1, SITE.y0)); g.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  miniBase = c;
}
function drawMini(player, heading) {
  if (!miniBase) drawMiniBase();
  mg.drawImage(miniBase, 0, 0);
  if (!player) return;
  const [x, y] = miniXY(player), s = Math.min(devicePixelRatio, 2);
  mg.save(); mg.translate(x, y); mg.rotate(Math.PI - heading); mg.fillStyle = '#ff3355'; mg.strokeStyle = '#fff'; mg.lineWidth = 1.5 * s;
  mg.beginPath(); mg.moveTo(0, -7 * s); mg.lineTo(5 * s, 6 * s); mg.lineTo(0, 3 * s); mg.lineTo(-5 * s, 6 * s); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}

// =====================================================================
// MODES
// =====================================================================
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (MODE.cur && MODE[MODE.cur].key) MODE[MODE.cur].key(e); });
addEventListener('keyup', e => { keys[e.code] = false; });
const MODE = { cur: null };
let roofForced = null; // null = automatic
function setMode(m) {
  if (MODE.cur && MODE[MODE.cur].exit) MODE[MODE.cur].exit();
  MODE.cur = m;
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  MODE[m].enter();
}

// --- overview: orbit around the site ---
let orbit;
MODE.overview = {
  enter() {
    orbit.enabled = true; camera.fov = 45; camera.updateProjectionMatrix();
    camera.position.copy(R(98, 52, 46)); orbit.target.copy(R(36, -6, 0)); orbit.update();
    hint('Drag to orbit · right-drag to pan · scroll to zoom · <kbd>R</kbd> roof on/off');
    prompt('');
  },
  exit() { orbit.enabled = false; },
  update() { orbit.update(); drawMini(null); },
  key(e) { if (e.code === 'KeyR') toggleRoof(); }
};
function roofVisibleAuto() { return MODE.cur !== 'overview' && !(MODE.cur === 'walk' && PLAYER.inside); }
function toggleRoof() { roofForced = !(FACTORY.roof && FACTORY.roof.visible); }
function updateRoof() { if (FACTORY.roof) FACTORY.roof.visible = roofForced ?? roofVisibleAuto(); $('roofBtn').classList.toggle('on', !!(FACTORY.roof && FACTORY.roof.visible)); }
const PLAYER = { inside: false };

// =====================================================================
// boot
// =====================================================================
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); miniBase = null; }
addEventListener('resize', resize); resize();
orbit = new THREE.OrbitControls(camera, canvas); orbit.enableDamping = true; orbit.maxPolarAngle = Math.PI * .47; orbit.minDistance = 6; orbit.maxDistance = 260; orbit.enabled = false;

buildSite();
buildDeptFloors();
newSim();

const loader = new THREE.GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
// the model ships as base64 text (the artifact host serves text, not .glb); stream it with real progress
async function loadModel() {
  const res = await fetch('factory-model.txt');
  const total = +res.headers.get('Content-Length') || 6478668;
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('bar').firstChild.style.width = Math.min(100, 100 * got / total) + '%'; }
  const txt = new TextDecoder().decode(await new Blob(parts).arrayBuffer());
  const bin = atob(txt.trim()), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return new Promise((ok, bad) => loader.parse(buf.buffer, '', ok, bad));
}
loadModel().then(gltf => {
  styleFactory(gltf.scene); scene.add(gltf.scene);
  FACTORY.root = gltf.scene;
  if (window.onFactory) window.onFactory();
  $('load').textContent = `Revit model loaded · ${Object.keys(FACTORY.equipment).length} pieces of equipment · ${FACTORY.zones.length} floor zones`;
  document.querySelectorAll('#start button').forEach(b => b.disabled = false);
  window.READY = true;
}).catch(err => { $('load').textContent = 'Could not load the model: ' + err; window.LOADERR = String(err); });

document.querySelectorAll('#start button').forEach(b => b.onclick = () => { $('start').style.display = 'none'; setMode(b.dataset.go); });
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => setMode(b.dataset.m));
document.querySelectorAll('#speeds button').forEach(b => b.onclick = () => { SIM.speed = +b.dataset.s; document.querySelectorAll('#speeds button').forEach(x => x.classList.toggle('on', x === b)); });
document.querySelector('#speeds button[data-s="10"]').classList.add('on');
$('roofBtn').onclick = toggleRoof;

const clock = new THREE.Clock();
let frameHook = [];
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  simTick(dt);
  for (const f of frameHook) f(dt, t);
  if (MODE.cur) MODE[MODE.cur].update(dt, t);
  FLAGS.forEach((f, i) => { f.rotation.y = Math.sin(t * 2 + i) * .25; });
  if (barrier) barrier.arm.rotation.z = barrier.open * Math.PI / 2 * .95;
  updateRoof();
  if (Math.floor(t * 4) !== frame.h) { frame.h = Math.floor(t * 4); hud(); }
  renderer.render(scene, camera);
  window.FRAMES = (window.FRAMES || 0) + 1;
  if (!window.NOLOOP) requestAnimationFrame(frame);
}
// before a mode is picked: slow cinematic orbit behind the start screen
MODE.intro = { enter() {}, update(dt, t) { const a = t * .05; camera.position.copy(R(28 + Math.cos(a) * 85, -8 + Math.sin(a) * 85, 42)); camera.lookAt(R(30, -4, 0)); } };
MODE.cur = 'intro';
requestAnimationFrame(frame);
window.APP = { setMode, SIM, FACTORY, R, camera, scene, renderer, MODE, frame, solids, trees, wallMeshes, SITE, barrier: () => barrier };

// =====================================================================
// STEP 2 · DRIVE: arcade car from the public road to a parking bay
// =====================================================================
const CAR = { g: makeCar(0xff4d6d), pos: new THREE.Vector3(), yaw: 0, v: 0, steer: 0, cam: 'chase', parkedBay: null, solid: null };
scene.add(CAR.g);
function placeCarOnRoad() {
  CAR.pos.copy(R(18, ROAD_Y - 2.2)); CAR.yaw = Math.PI / 2; CAR.v = 0; CAR.steer = 0; CAR.parkedBay = null; CAR.welcomed = false;
  if (CAR.solid) { solids.splice(solids.indexOf(CAR.solid), 1); CAR.solid = null; }
  CAR.g.position.copy(CAR.pos); CAR.g.rotation.y = CAR.yaw;
}
placeCarOnRoad();
// glowing rings on the free bays
const bayRings = [];
for (const s of SITE.stalls) {
  if (parked.some(c => c.position.distanceTo(R(s.x, s.y)) < .5)) continue;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 32), new THREE.MeshBasicMaterial({ color: C(0x4ade80), transparent: true, opacity: .8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(R(s.x, s.y, .03)); ring.visible = false; scene.add(ring);
  bayRings.push({ ring, s });
}
// traffic on the public road
const traffic = [];
for (let i = 0; i < 5; i++) {
  const dir = i % 2 ? 1 : -1, c = makeCar(CAR_COLORS[(i * 3 + 1) % CAR_COLORS.length], i === 3 ? 'truck' : 'car');
  c.userData = { dir, x: -120 + i * 70, lane: ROAD_Y + (dir > 0 ? -2.2 : 2.2), v: 9 + i };
  c.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(c); traffic.push(c);
}
function trafficStep(dt) {
  for (const c of traffic) {
    const u = c.userData; let v = u.v;
    // keep a gap behind the player's car when it is in the same lane
    const p = R(u.x, u.lane), ahead = (CAR.pos.x - p.x) * u.dir;
    if (MODE.cur === 'drive' && Math.abs(CAR.pos.z - p.z) < 2 && ahead > 0 && ahead < 12) v = Math.max(0, (ahead - 6) * 1.5);
    u.x += u.dir * v * dt; if (u.x > 240) u.x = -180; if (u.x < -180) u.x = 240;
    c.position.copy(R(u.x, u.lane));
    if (c.wheels) for (const w of c.wheels) w.rotation.x += v * dt / .34;
  }
}
frameHook.push(trafficStep);

const fwd = yaw => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
function hitsSolid(x, z, r, ignore) {
  for (const s of solids) {
    if (s === ignore || s.off) continue;
    const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1));
    if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return s;
  }
  for (const t of trees) if ((x - t.x) ** 2 + (z - t.z) ** 2 < (r + t.r) ** 2) return t;
  return null;
}
function carBlocked(pos, yaw) {
  const f = fwd(yaw);
  for (const k of [-1.35, 0, 1.35]) { const p = pos.clone().addScaledVector(f, k); if (hitsSolid(p.x, p.z, 1.0, CAR.solid)) return true; }
  for (const c of traffic) if (c.position.distanceTo(pos) < 3) return true;
  return Math.abs(pos.x) > 320 || Math.abs(pos.z) > 320;
}
function carStep(dt) {
  const touch = TOUCH.active ? TOUCH : null;
  const up = keys.KeyW || keys.ArrowUp || (touch && touch.y < -.25), dn = keys.KeyS || keys.ArrowDown || (touch && touch.y > .25);
  const lf = keys.KeyA || keys.ArrowLeft, rt = keys.KeyD || keys.ArrowRight, hb = keys.Space;
  let steerIn = (lf ? 1 : 0) - (rt ? 1 : 0); if (touch) steerIn = -touch.x;
  CAR.steer += (steerIn * .55 - CAR.steer) * Math.min(1, dt * 6);
  let a = 0;
  if (up) a = CAR.v < -0.2 ? 12 : 6.5;
  else if (dn) a = CAR.v > 0.2 ? -12 : -4;
  else a = -Math.sign(CAR.v) * Math.min(Math.abs(CAR.v) / dt, 1.6);
  if (hb) a = -Math.sign(CAR.v) * Math.min(Math.abs(CAR.v) / dt, 16);
  CAR.v = Math.max(-4.5, Math.min(15, CAR.v + a * dt));
  const yawRate = CAR.v / 2.7 * Math.tan(CAR.steer);
  const ny = CAR.yaw + yawRate * dt, np = CAR.pos.clone().addScaledVector(fwd(ny), CAR.v * dt);
  if (!carBlocked(np, ny)) { CAR.pos.copy(np); CAR.yaw = ny; }
  else { CAR.v *= -0.25; if (Math.abs(CAR.v) > 1.5) toast('Bump! Careful 🙂', 900); }
  CAR.g.position.copy(CAR.pos); CAR.g.rotation.y = CAR.yaw;
  CAR.g.wheels.forEach((w, i) => { w.rotation.x += CAR.v * dt / .34; if (i < 2) { w.rotation.y = CAR.steer; w.rotation.order = 'YXZ'; } });
}
function gateStep() {
  const target = CAR.pos.distanceTo(R(GATE_X, SITE.y1)) < 16 || (MODE.cur === 'walk' && PLAYER.pos && PLAYER.pos.distanceTo(R(GATE_X, SITE.y1)) < 6) ? 1 : 0;
  barrier.open += (target - barrier.open) * .06;
  barrier.solid.off = barrier.open > .45;
  if (target && MODE.cur === 'drive' && !CAR.welcomed) { CAR.welcomed = true; toast('🛂 Security: Welcome to FL-01. Please park in a free bay (green).', 4200); }
}
frameHook.push(gateStep);
function bayCheck() {
  if (Math.abs(CAR.v) > .4) return null;
  for (const b of bayRings) {
    const c = R(b.s.x, b.s.y), d = c.distanceTo(CAR.pos);
    let dy = Math.abs(((CAR.yaw - b.s.heading) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    if (d < 1.6 && (dy < .45 || dy > Math.PI - .45)) return b;
  }
  return null;
}
MODE.drive = {
  enter() {
    camera.fov = 60; camera.updateProjectionMatrix();
    if (CAR.solid) { solids.splice(solids.indexOf(CAR.solid), 1); CAR.solid = null; }
    if (!MODE.drive.started) { MODE.drive.started = true; placeCarOnRoad(); }
    bayRings.forEach(b => b.ring.visible = true);
    $('speedo').style.display = 'flex';
    hint('<kbd>W</kbd><kbd>S</kbd> drive · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>Space</kbd> brake · <kbd>C</kbd> camera · <kbd>E</kbd> get out · <kbd>R</kbd> reset car');
    MODE.drive.camPos = CAR.pos.clone().addScaledVector(fwd(CAR.yaw), -8).add(new THREE.Vector3(0, 3.4, 0));
    if (!CAR.welcomedGate) { CAR.welcomedGate = true; setTimeout(() => MODE.cur === 'drive' && toast('Head east and turn right at the MAIN GATE ➜', 4000), 600); }
  },
  exit() { bayRings.forEach(b => b.ring.visible = false); $('speedo').style.display = 'none'; prompt(''); },
  update(dt, t) {
    carStep(dt);
    bayRings.forEach(b => b.ring.material.opacity = .45 + .35 * Math.sin(t * 4));
    // camera
    const f = fwd(CAR.yaw);
    if (CAR.cam === 'chase') {
      const back = CAR.v < -0.5 ? -1 : 1;
      const want = CAR.pos.clone().addScaledVector(f, -7.5 * back).add(new THREE.Vector3(0, 3.2, 0));
      MODE.drive.camPos.lerp(want, Math.min(1, dt * 4));
      camera.position.copy(MODE.drive.camPos); camera.lookAt(CAR.pos.clone().addScaledVector(f, 4).add(new THREE.Vector3(0, 1, 0)));
    } else {
      camera.position.copy(CAR.pos).addScaledVector(f, .2).add(new THREE.Vector3(0, 1.35, 0));
      camera.lookAt(camera.position.clone().addScaledVector(f, 10).add(new THREE.Vector3(0, -.6, 0)));
    }
    $('kmh').textContent = Math.round(Math.abs(CAR.v) * 3.6); $('gear').textContent = CAR.v < -0.1 ? 'R' : Math.abs(CAR.v) < .1 ? 'P' : 'D';
    const bay = bayCheck();
    if (bay && CAR.parkedBay !== bay) { CAR.parkedBay = bay; toast(`✅ Parked in bay ${bay.s.n}. Nice!`); }
    if (!bay) CAR.parkedBay = null;
    const onSite = CAR.pos.x > SITE.x0 && CAR.pos.x < SITE.x1 && -CAR.pos.z > SITE.y0 && -CAR.pos.z < SITE.y1;
    prompt(Math.abs(CAR.v) < .4 && onSite ? (bay ? '✅ Parked · press <kbd>E</kbd> to get out' : 'Press <kbd>E</kbd> to get out here') : '');
    drawMini(CAR.pos, CAR.yaw);
  },
  key(e) {
    if (e.code === 'KeyC') CAR.cam = CAR.cam === 'chase' ? 'hood' : 'chase';
    if (e.code === 'KeyR') { placeCarOnRoad(); toast('Car back on the main road'); }
    if (e.code === 'KeyE' && Math.abs(CAR.v) < .4) leaveCar();
  }
};
function leaveCar() {
  // the parked car becomes an obstacle; the player steps out on the driver's (left) side
  const p = CAR.pos; CAR.solid = { x0: p.x - 1.5, x1: p.x + 1.5, z0: p.z - 1.5, z1: p.z + 1.5, tag: 'mycar' }; solids.push(CAR.solid);
  // step out behind the car (in a bay that is the parking aisle) and face the staff entrance
  let out = p.clone().addScaledVector(fwd(CAR.yaw), -3.3);
  if (walkerBlocked(out.x, out.z)) out = p.clone().addScaledVector(new THREE.Vector3(Math.cos(CAR.yaw), 0, -Math.sin(CAR.yaw)), 1.8);
  const door = R(STAFF_DOOR.x, STAFF_DOOR.y);
  PLAYER.spawn = { pos: out, yaw: Math.atan2(door.x - out.x, door.z - out.z) };
  if (CAR.parkedBay) setTimeout(() => toast('🚶 Walk to the STAFF ENTRANCE by the flags and security post', 4500), 400);
  setMode('walk');
}
// minimal touch stick shared by drive and walk
const TOUCH = { active: false, x: 0, y: 0 };
{
  const st = $('stick'), knob = st.firstElementChild;
  const isTouch = matchMedia('(pointer:coarse)').matches; if (isTouch) $('touch').style.display = 'block';
  let id = null, cx = 0, cy = 0;
  st.addEventListener('pointerdown', e => { id = e.pointerId; const r = st.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; TOUCH.active = true; st.setPointerCapture(id); move(e); });
  const move = e => { if (e.pointerId !== id) return; let dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50; const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; } TOUCH.x = dx; TOUCH.y = dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; };
  st.addEventListener('pointermove', move);
  const end = e => { if (e.pointerId !== id) return; id = null; TOUCH.active = false; TOUCH.x = TOUCH.y = 0; knob.style.transform = ''; };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  $('tAct').addEventListener('pointerdown', e => { e.preventDefault(); const m = MODE[MODE.cur]; m && m.key && m.key({ code: 'KeyE' }); });
  $('tRun').addEventListener('pointerdown', () => keys.ShiftLeft = true); $('tRun').addEventListener('pointerup', () => keys.ShiftLeft = false);
}
// placeholder walk mode (completed in step 3)
MODE.walk = MODE.walk || { enter() { hint('Walking mode coming in step 3'); }, update() {}, exit() {} };
Object.assign(window.APP, { CAR, keys, bayRings, traffic });

// =====================================================================
// STEP 3 · WALK: first person (or third person) on foot, outside and inside
// =====================================================================
// a low-poly person, reused for the factory workers in step 4
function makePerson(shirt = 0x2f6fe0, hat = 0xffcf3f, opts = {}) {
  const g = new THREE.Group(), skin = M(opts.skin || 0xe0ac69), pants = M(opts.pants || 0x2d3648), vest = M(shirt);
  const legL = new THREE.Group(), legR = new THREE.Group();
  box(.17, .82, .2, pants, 0, -.41, 0, legL); box(.17, .82, .2, pants, 0, -.41, 0, legR);
  box(.19, .1, .28, M(0x1d2129), 0, -.82, .04, legL); box(.19, .1, .28, M(0x1d2129), 0, -.82, .04, legR);
  legL.position.set(-.11, .88, 0); legR.position.set(.11, .88, 0); g.add(legL, legR);
  box(.48, .62, .28, vest, 0, 1.2, 0, g);
  if (opts.hiVis !== false) { box(.5, .06, .3, M(0xd9ff3a, { emissive: 0x334000 }), 0, 1.08, 0, g); box(.5, .06, .3, M(0xd9ff3a, { emissive: 0x334000 }), 0, 1.32, 0, g); }
  const armL = new THREE.Group(), armR = new THREE.Group();
  box(.13, .6, .15, vest, 0, -.28, 0, armL); box(.1, .1, .12, skin, 0, -.6, 0, armL);
  box(.13, .6, .15, vest, 0, -.28, 0, armR); box(.1, .1, .12, skin, 0, -.6, 0, armR);
  armL.position.set(-.31, 1.48, 0); armR.position.set(.31, 1.48, 0); g.add(armL, armR);
  box(.26, .28, .26, skin, 0, 1.68, 0, g);
  if (hat) { box(.32, .1, .34, M(hat, { roughness: .4 }), 0, 1.85, .01, g); box(.3, .06, .1, M(hat, { roughness: .4 }), 0, 1.82, .18, g); }
  g.parts = { legL, legR, armL, armR };
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function animatePerson(p, phase, walking, working) {
  const { legL, legR, armL, armR } = p.parts;
  if (walking) {
    const s = Math.sin(phase) * .6; legL.rotation.x = s; legR.rotation.x = -s; armL.rotation.x = -s * .8; armR.rotation.x = s * .8;
  } else if (working) {
    legL.rotation.x = legR.rotation.x = 0;
    armL.rotation.x = -1.1 + Math.sin(phase * 1.7) * .25; armR.rotation.x = -1.0 + Math.cos(phase * 2.1) * .3;
  } else {
    legL.rotation.x = legR.rotation.x = 0; armL.rotation.x *= .9; armR.rotation.x *= .9;
  }
}

Object.assign(PLAYER, { pos: R(57.6, 5.2), yaw: Math.atan2(-4.9, 5.2), pitch: -.05, view: 'first', phase: 0, dept: null, seenSec: false, avatar: makePerson(0xff4d6d, 0xffffff) });
PLAYER.avatar.visible = false; scene.add(PLAYER.avatar);
const eqBoxes = []; // equipment footprints for the walker (three-space)
window.onFactory = () => {
  for (const e of Object.values(FACTORY.equipment)) {
    const b = e.bb; if (b.max.y - b.min.y < .25) continue;
    eqBoxes.push({ x0: b.min.x - .05, x1: b.max.x + .05, z0: b.min.z - .05, z1: b.max.z + .05, e });
  }
};
const ray = new THREE.Raycaster();
function wallHit(from, dir, dist) {
  ray.far = dist;
  for (const h of [.35, 1.2]) {
    ray.set(new THREE.Vector3(from.x, h, from.z), dir);
    if (ray.intersectObjects(wallMeshes, false).length) return true;
  }
  return false;
}
function walkerBlocked(x, z) {
  const r = .28;
  for (const s of solids) {
    if (s.tag === 'building' || s.tag === 'barrier' || s.off) continue;
    const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1));
    if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
  }
  for (const s of eqBoxes) { const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1)); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
  for (const t of trees) if ((x - t.x) ** 2 + (z - t.z) ** 2 < (r + t.r) ** 2) return true;
  return Math.abs(x) > 320 || Math.abs(z) > 320;
}
function tryMove(dx, dz) {
  const p = PLAYER.pos, L = Math.hypot(dx, dz); if (L < 1e-6) return;
  const ok = (mx, mz) => {
    const l = Math.hypot(mx, mz); if (l < 1e-6) return false;
    if (walkerBlocked(p.x + mx, p.z + mz)) return false;
    if (wallHit(p, new THREE.Vector3(mx / l, 0, mz / l), l + .3)) return false;
    p.x += mx; p.z += mz; return true;
  };
  ok(dx, dz) || ok(dx, 0) || ok(0, dz);
}
function deptAt(p) {
  const x = p.x, y = -p.z;
  if (x < 0 || x > 56 || y > 0 || y < -24) return null;
  if (y < -9 && y > -13) return { code: null, name: 'Main aisle (4 m)' };
  for (const [code, b] of Object.entries(BLOCK)) if (x >= b.x0 && x < b.x1 && y >= b.y0 && y <= b.y1) return { code, name: DEPT[code][0] };
  return null;
}
// pointer lock + drag look
let looking = null;
canvas.addEventListener('click', () => {
  if (MODE.cur !== 'walk' || matchMedia('(pointer:coarse)').matches) return;
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
});
document.addEventListener('mousemove', e => {
  if (MODE.cur !== 'walk') return;
  if (document.pointerLockElement === canvas) { PLAYER.yaw -= e.movementX * .0024; PLAYER.pitch = Math.max(-1.3, Math.min(1.2, PLAYER.pitch - e.movementY * .0024)); }
});
canvas.addEventListener('pointerdown', e => { if (MODE.cur === 'walk' && document.pointerLockElement !== canvas) looking = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
addEventListener('pointermove', e => {
  if (!looking || e.pointerId !== looking.id) return;
  PLAYER.yaw -= (e.clientX - looking.x) * .005; PLAYER.pitch = Math.max(-1.3, Math.min(1.2, PLAYER.pitch - (e.clientY - looking.y) * .005));
  looking.x = e.clientX; looking.y = e.clientY;
});
addEventListener('pointerup', e => { if (looking && e.pointerId === looking.id) looking = null; });

let hover = null;
function setHover(e) {
  if (hover === e) return;
  if (hover) hover.o.material = hover.orig;
  hover = e;
  if (e) { e.orig = e.o.material; e.o.material = e.orig.clone(); e.o.material.emissive = C(0x335577); }
}
function nearestEquipment() {
  const p = PLAYER.pos, f = fwd(PLAYER.yaw); let best = null, bd = 2.6;
  for (const s of eqBoxes) {
    const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1));
    const d = Math.hypot(p.x - cx, p.z - cz); if (d > bd) continue;
    const mx = (s.x0 + s.x1) / 2 - p.x, mz = (s.z0 + s.z1) / 2 - p.z, ml = Math.hypot(mx, mz) || 1;
    if ((mx * f.x + mz * f.z) / ml < .35 && d > .6) continue;
    bd = d; best = s.e;
  }
  return best;
}
const LIVE = {}; // filled in step 4: code -> () => html rows
function showCard(e) {
  const c = $('card'); if (!e) { c.style.display = 'none'; c.dataset.k = ''; return; }
  const b = e.bb, dims = `${(b.max.x - b.min.x).toFixed(2)} × ${(b.max.z - b.min.z).toFixed(2)} × ${(b.max.y - b.min.y).toFixed(2)} m`;
  const live = LIVE[e.code] ? LIVE[e.code]() : '';
  const html = `<div class="code">${e.code}</div><h3>${e.name}</h3>
    <div class="row">Department<b>${e.dept ? e.dept + ' · ' + DEPT[e.dept][0] : 'Site'}</b></div>
    <div class="row">Footprint (W × D × H)<b>${dims}</b></div>${live}`;
  if (c.dataset.k !== html) { c.innerHTML = html; c.dataset.k = html; }
  c.style.display = 'block';
}
MODE.walk = {
  enter() {
    camera.fov = 70; camera.updateProjectionMatrix();
    if (PLAYER.spawn) { PLAYER.pos.copy(PLAYER.spawn.pos); PLAYER.yaw = PLAYER.spawn.yaw; PLAYER.spawn = null; }
    $('cross').style.display = 'block'; $('where').style.display = 'block';
    hint('<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · click + mouse to look (drag also works) · <kbd>Shift</kbd> run · <kbd>V</kbd> 1st/3rd person · <kbd>E</kbd> use');
  },
  exit() {
    $('cross').style.display = 'none'; $('where').style.display = 'none'; showCard(null); setHover(null); prompt('');
    PLAYER.avatar.visible = false; if (document.pointerLockElement) document.exitPointerLock();
  },
  update(dt, t) {
    const run = keys.ShiftLeft || keys.ShiftRight, sp = run ? 4.2 : 1.6;
    let mf = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    let ms = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    if (keys.ArrowLeft) PLAYER.yaw += dt * 1.8; if (keys.ArrowRight) PLAYER.yaw -= dt * 1.8;
    if (TOUCH.active) { mf = -TOUCH.y; ms = TOUCH.x; }
    const f = fwd(PLAYER.yaw), rgt = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(-1);
    let mv = f.clone().multiplyScalar(mf).add(rgt.multiplyScalar(-ms));
    const moving = mv.lengthSq() > .01;
    if (moving) { mv.normalize().multiplyScalar(sp * dt); tryMove(mv.x, mv.z); PLAYER.phase += dt * (run ? 11 : 7); }
    // camera
    const eye = PLAYER.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
    const look = new THREE.Vector3(Math.sin(PLAYER.yaw) * Math.cos(PLAYER.pitch), Math.sin(PLAYER.pitch), Math.cos(PLAYER.yaw) * Math.cos(PLAYER.pitch));
    if (PLAYER.view === 'third') {
      PLAYER.avatar.visible = true; PLAYER.avatar.position.copy(PLAYER.pos); PLAYER.avatar.rotation.y = PLAYER.yaw;
      animatePerson(PLAYER.avatar, PLAYER.phase, moving, false);
      const back = eye.clone().addScaledVector(look, -3.6).add(new THREE.Vector3(0, .5, 0));
      if (PLAYER.inside) back.y = Math.min(back.y, 4.5);
      camera.position.copy(back); camera.lookAt(eye.clone().addScaledVector(look, 2));
    } else {
      PLAYER.avatar.visible = false;
      eye.y += moving ? Math.sin(PLAYER.phase * 2) * .025 : 0;
      camera.position.copy(eye); camera.lookAt(eye.clone().add(look));
    }
    // where am I
    const d = deptAt(PLAYER.pos), wasInside = PLAYER.inside;
    PLAYER.inside = !!d;
    if (PLAYER.inside && !wasInside) toast('🏭 Inside FL-01 · hybrid layout, 56 × 24 m · PPE on', 3000);
    const label = d ? (d.code ? `You are in <b>${d.code}</b> · ${d.name}` : `<b>${d.name}</b> · carts and people`) : (Math.hypot(PLAYER.pos.x - CAR.pos.x, PLAYER.pos.z - CAR.pos.z) < 30 ? 'Outside · parking area' : 'Outside · FL-01 site');
    if ($('where').dataset.h !== label) { $('where').innerHTML = label; $('where').dataset.h = label; }
    if (!PLAYER.seenSec && PLAYER.pos.distanceTo(R(57.5, -1.5)) < 4.5) { PLAYER.seenSec = true; toast('🛂 Security post: badge checked ✔ Safety glasses and hi-vis inside, please.', 4200); }
    // interactions
    const nearCar = PLAYER.pos.distanceTo(CAR.pos) < 3.8;
    const eq = nearestEquipment(); setHover(eq); showCard(eq);
    prompt(nearCar ? 'Press <kbd>E</kbd> to drive' : '');
    drawMini(PLAYER.pos, PLAYER.yaw);
  },
  key(e) {
    if (e.code === 'KeyV') PLAYER.view = PLAYER.view === 'first' ? 'third' : 'first';
    if (e.code === 'KeyE' && PLAYER.pos.distanceTo(CAR.pos) < 3.8) setMode('drive');
  }
};
// switching to drive from the menu while walking far away brings the car? no: it just takes you to the car
const _driveEnter = MODE.drive.enter;
Object.assign(window.APP, { PLAYER, eqBoxes, showCard, LIVE, makePerson, animatePerson, deptAt });

// =====================================================================
// STEP 4 · LIVING FACTORY: the presentation's simulation engine drives
// operators at their real Revit stations, beacons on the machines and
// a cart for every trip in the from-to chart.
// =====================================================================
// station = where the operator stands (Revit x, y) and the equipment they face
const STATIONS = [
  { m: 'lathe', eq: 'CN-1', at: [18.2, -4.0] }, { m: 'mill', eq: 'CN-2', at: [18.1, -8.2] },
  { m: 'press', eq: 'MO-1', at: [10.2, -15.5] }, { m: 'spin', eq: 'RF-2', at: [28.8, -3.0] },
  { m: 'polish', eq: 'RF-4', at: [25.4, -5.4] }, { m: 'cpress', eq: 'ST-1', at: [33.6, -3.0] },
  { m: 'pcb', eq: 'EL-1', at: [15.5, -17.75] }, { m: 's1', eq: 'AS-1', at: [27.55, -18.0] },
  { m: 's2', eq: 'AS-1', at: [28.25, -18.05] }, { m: 's3', eq: 'AS-1', at: [28.95, -18.0] },
  { m: 'test', eq: 'QA-1', at: [33.3, -18.0] }, { m: 'pack', eq: 'PK-1', at: [38.4, -18.0] }
];
// supporting staff: [Revit x, y, faces equipment, dept, kind]
const STAFF = [
  [5.1, -5.4, 'RC-1', '01', 'work'], [11.1, -5.7, 'RS-2', '02', 'pick'], [22.8, -16.4, 'KT-R', '09', 'kit'],
  [45.8, -16.9, 'FG-1', '13', 'pick'], [51.8, -15.3, 'DS-1', '14', 'work'], [43.5, -2.5, 'TL-1', '16', 'work'],
  [57.4, -1.85, 'SC-1', null, 'sit'], [47.9, -8.0, 'AD-1', '19', 'sit'], [5.1, -18.3, 'BP-3', '03', 'pick']
];
const LIFE = { ops: [], staff: [], beacons: {}, carts: [], sup: null };
const eqCenter = code => { const e = FACTORY.equipment[code]; return e ? e.bb.getCenter(new THREE.Vector3()) : null; };
function facing(p, code) { const c = eqCenter(code); return c ? Math.atan2(c.x - p.x, c.z - p.z) : 0; }
function buildLife() {
  // operators
  for (const st of STATIONS) {
    const dept = FACTORY.equipment[st.eq].dept, w = makePerson(DEPT[dept][1], 0xffcf3f);
    w.position.copy(R(...st.at)); w.rotation.y = facing(w.position, st.eq); scene.add(w);
    LIFE.ops.push({ ...st, w, phase: rnd() * 6 });
  }
  // beacons on top of each simulated machine / bench
  for (const code of new Set(STATIONS.map(s => s.eq))) {
    const e = FACTORY.equipment[code], b = e.bb, g = new THREE.Group();
    box(.08, .35, .08, M(0x52606d), 0, .17, 0, g);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, .22, 12), new THREE.MeshStandardMaterial({ color: C(0x4ade80), emissive: C(0x4ade80), emissiveIntensity: 1.2 }));
    lamp.position.y = .45; g.add(lamp);
    const halo = sprite(textTex([{ t: '●', s: 120 }], { w: 128, h: 128, color: '#ffffff' }), .9, .9); halo.position.y = .45; halo.material.opacity = .35; halo.material.color = C(0x4ade80); g.add(halo);
    g.position.set(b.max.x - .15, b.max.y, b.min.z + .15); scene.add(g);
    LIFE.beacons[code] = { lamp, halo, state: '' };
  }
  // supporting staff
  for (const [x, y, eq, dept, kind] of STAFF) {
    const w = makePerson(dept ? DEPT[dept][1] : 0x1d2129, dept ? 0xffcf3f : 0x1d2129, { hiVis: !!dept });
    w.position.copy(R(x, y)); w.rotation.y = facing(w.position, eq);
    if (kind === 'sit') { w.parts.legL.rotation.x = w.parts.legR.rotation.x = -1.45; w.position.y = -.42; }
    scene.add(w); LIFE.staff.push({ w, kind, phase: rnd() * 6, base: w.rotation.y });
  }
  // a supervisor walking the main aisle
  const sup = makePerson(0xffffff, 0xffffff); scene.add(sup);
  LIFE.sup = { w: sup, x: 4, dir: 1, phase: 0, pause: 0 };
}
// operator state from the simulation
function opState(m) {
  const s = m.sv[0];
  if (s.down > 0) return 'down';
  if (s.busy) return 'busy';
  return 'idle';
}
const BEACON = { busy: 0x4ade80, idle: 0xffb347, down: 0xff3355 };
const STATE_TXT = { busy: '🟢 Working', idle: '🟠 Waiting for material / blocked', down: '🔴 Breakdown, being repaired' };
// cart path endpoints: the side of each department that faces the aisle
function deptDoor(code) { const b = BLOCK[code]; return { x: (b.x0 + b.x1) / 2, y: b.band === 'N' ? -8.6 : -13.4 }; }
function makeCart(code, group) {
  const g = new THREE.Group(), frame = M(0x52606d), deck = M(0x2f6fe0);
  box(1.1, .06, .7, deck, 0, .42, 0, g);
  for (const x of [-.5, .5]) for (const z of [-.3, .3]) box(.06, .38, .06, frame, x, .2, z, g);
  box(.06, .6, .7, frame, -.56, .72, 0, g); box(.06, .06, .7, frame, -.56, 1.02, 0, g);
  const load = M(DEPT[code][1]);
  const n = group === 'line' ? 2 : 3;
  for (let i = 0; i < n; i++) box(.34, .26, .5, i % 2 ? load : M(0xc99b62), -.3 + i * .34, .58, 0, g);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function spawnCart(from, to, group) {
  if (LIFE.carts.length > 14 || !BLOCK[from] || !BLOCK[to]) return;
  const a = deptDoor(from), b = deptDoor(to), pts = [];
  if (group === 'line') { pts.push([a.x, -14.2], [b.x, -14.2]); }
  else {
    const laneY = b.x >= a.x ? -11.6 : -10.4; // keep right
    pts.push([a.x, a.y], [a.x, laneY], [b.x, laneY], [b.x, b.y]);
  }
  const cart = makeCart(from, group), pusher = makePerson(DEPT[from][1], 0xffcf3f);
  const g = new THREE.Group(); g.add(cart, pusher); pusher.position.set(0, 0, -1.0); cart.position.set(0, 0, .2); cart.rotation.y = -Math.PI / 2;
  pusher.parts.armL.rotation.x = pusher.parts.armR.rotation.x = -1.2;
  scene.add(g);
  const path = pts.map(p => R(...p)); g.position.copy(path[0]);
  LIFE.carts.push({ g, pusher, path, i: 1, wait: 0, from, to, phase: 0 });
}
function lifeStep(dt, t) {
  const S = SIM.S; if (!S || !LIFE.ops.length) return;
  const anim = Math.min(SIM.speed, 3);
  // operators + beacons
  const byEq = {};
  for (const op of LIFE.ops) {
    const m = S.M.find(x => x.id === op.m), st = opState(m);
    op.phase += dt * (st === 'busy' ? 4 * anim : 1);
    animatePerson(op.w, op.phase, false, st === 'busy');
    if (st === 'down') { op.w.parts.armL.rotation.x = -.3; op.w.parts.armR.rotation.x = -2.6 + Math.sin(t * 3) * .2; } // waving for maintenance
    const prev = byEq[op.eq]; byEq[op.eq] = prev === 'down' || st === 'down' ? 'down' : prev === 'busy' || st === 'busy' ? 'busy' : 'idle';
  }
  for (const [code, st] of Object.entries(byEq)) {
    const b = LIFE.beacons[code]; if (b.state === st) continue; b.state = st;
    b.lamp.material.color = C(BEACON[st]); b.lamp.material.emissive = C(BEACON[st]); b.halo.material.color = C(BEACON[st]);
  }
  for (const b of Object.values(LIFE.beacons)) b.halo.material.opacity = b.state === 'down' ? .35 + .3 * Math.sin(t * 8) : .3;
  // supporting staff: small working motions, pickers turn around now and then
  for (const s of LIFE.staff) {
    s.phase += dt * (s.kind === 'sit' ? 1 : 2.5);
    if (s.kind === 'sit') { s.w.parts.armL.rotation.x = -1.2 + Math.sin(s.phase) * .1; s.w.parts.armR.rotation.x = -1.1; }
    else if (s.kind === 'pick') { s.w.rotation.y = s.base + Math.sin(s.phase * .3) * 1.2; animatePerson(s.w, s.phase * 2, false, true); }
    else animatePerson(s.w, s.phase * 2, false, true);
  }
  // supervisor patrol
  const sp = LIFE.sup; if (sp.pause > 0) { sp.pause -= dt; animatePerson(sp.w, 0, false, false); }
  else {
    sp.x += sp.dir * 1.2 * dt; sp.phase += dt * 7;
    if (sp.x > 52 || sp.x < 3) { sp.dir *= -1; sp.pause = 4; }
    if (rnd() < dt * .08) sp.pause = 3;
    animatePerson(sp.w, sp.phase, true, false);
  }
  sp.w.position.copy(R(sp.x, -10.9)); sp.w.rotation.y = sp.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  // events from the simulation
  for (const e of S.events.splice(0)) {
    if (e.type === 'trip') spawnCart(e.from, e.to, e.g);
    if (e.type === 'down' && (PLAYER.inside || MODE.cur === 'overview')) { const m = S.M.find(x => x.id === e.m); toast(`⚠️ ${m.name} broke down · maintenance called`, 3000); }
  }
  // carts
  for (let k = LIFE.carts.length - 1; k >= 0; k--) {
    const c = LIFE.carts[k];
    if (c.i >= c.path.length) { c.wait += dt; c.pusher.parts.legL.rotation.x = c.pusher.parts.legR.rotation.x = 0; if (c.wait > 3) { scene.remove(c.g); LIFE.carts.splice(k, 1); } continue; }
    const tgt = c.path[c.i], d = tgt.clone().sub(c.g.position); d.y = 0;
    const L = d.length();
    // give way to the player
    if (MODE.cur === 'walk' && PLAYER.pos.distanceTo(c.g.position.clone().addScaledVector(d.clone().normalize(), 1.2)) < 1.3) { animatePerson(c.pusher, 0, false, false); continue; }
    const step = 1.1 * anim * dt;
    if (L <= step) { c.g.position.copy(tgt); c.i++; }
    else { c.g.position.addScaledVector(d.normalize(), step); c.g.rotation.y = Math.atan2(d.x, d.z); }
    c.phase += dt * 7 * anim; const s = Math.sin(c.phase) * .5; c.pusher.parts.legL.rotation.x = s; c.pusher.parts.legR.rotation.x = -s;
  }
}
frameHook.push(lifeStep);
// live rows on the equipment card
for (const st of STATIONS) {
  const prev = LIVE[st.eq];
  LIVE[st.eq] = () => {
    const S = SIM.S, m = S.M.find(x => x.id === st.m), u = S.t ? (100 * m.busyT / S.t / m.sv.length) : 0;
    const row = `<div class="row">${m.name}<b>${STATE_TXT[opState(m)]}</b></div><div class="row">Utilization this shift<b>${u.toFixed(0)}%</b></div>` +
      (m.downT ? `<div class="row">Downtime<b>${Math.round(m.downT / 60)} min</b></div>` : '') +
      (m.ct ? `<div class="row">Cycle time (report)<b>${m.ct} s</b></div>` : '');
    return (prev && prev !== LIVE[st.eq] ? prev() : '') + row;
  };
}
// AS-1 is one shared bench with three stations: show them together, not three times
LIVE['AS-1'] = () => {
  const S = SIM.S; return ['s1', 's2', 's3'].map(id => { const m = S.M.find(x => x.id === id); return `<div class="row">${m.name} · ${m.ct} s<b>${STATE_TXT[opState(m)]}</b></div>`; }).join('') +
    `<div class="row">Good units packed this shift<b>${S.good}</b></div>`;
};
const _onFactory = window.onFactory;
window.onFactory = () => { _onFactory(); buildLife(); };
Object.assign(window.APP, { LIFE, spawnCart });

// =====================================================================
// STEP 5 · POLISH
// =====================================================================
// lighter settings on phones and tablets
if (matchMedia('(pointer:coarse)').matches || innerWidth < 760) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.map && sun.shadow.map.dispose(); sun.shadow.map = null;
}
// drifting low-poly clouds
const clouds = [];
for (let i = 0; i < 14; i++) {
  const g = new THREE.Group(), m = M(0xffffff, { roughness: 1 });
  for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + rnd() * 3, 0), m); b.position.set(k * 5 - 7, rnd() * 2, rnd() * 4); b.scale.y = .55; g.add(b); }
  g.position.set(-250 + rnd() * 500, 70 + rnd() * 30, -250 + rnd() * 500); scene.add(g); clouds.push(g);
}
frameHook.push(dt => { for (const c of clouds) { c.position.x += dt * 2.2; if (c.position.x > 280) c.position.x = -280; } });

// guide marker above the staff entrance until you have been inside
const guide = new THREE.Group();
{
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.35, 0), new THREE.MeshStandardMaterial({ color: C(0x4ade80), emissive: C(0x22aa55), emissiveIntensity: .8 }));
  gem.scale.y = 1.6; guide.add(gem);
  const lbl = sprite(textTex([{ t: 'Staff entrance', s: 44 }], { bg: 'rgba(34,170,85,.9)', w: 420, h: 90 }), 1.9, .42); lbl.position.y = .9; guide.add(lbl);
  guide.position.copy(R(STAFF_DOOR.x, 1.0, 3.1)); guide.visible = false; scene.add(guide);
}
let beenInside = false;
frameHook.push((dt, t) => {
  if (PLAYER.inside) beenInside = true;
  guide.visible = !beenInside && (MODE.cur === 'walk' || (MODE.cur === 'drive' && CAR.parkedBay));
  guide.position.y = 3.1 + Math.sin(t * 2.5) * .15; guide.children[0].rotation.y = t * 1.5;
});

// colleagues walking from the car park to the staff entrance
const COMMUTE = [[63.5, 18], [63.5, 11], [59.6, 8.6], [57.2, 4.2], [54.2, 1.5], [STAFF_DOOR.x, .7], [STAFF_DOOR.x, -2.5]];
const commuters = [];
let nextCommuter = 3;
frameHook.push((dt, t) => {
  nextCommuter -= dt;
  if (nextCommuter <= 0 && commuters.length < 3) {
    nextCommuter = 25 + rnd() * 30;
    const w = makePerson([0x2f6fe0, 0xff8a3d, 0x9b5de5, 0x2ec4b6][Math.floor(rnd() * 4)], null, { hiVis: false, pants: 0x3c4a57 });
    const path = COMMUTE.map(p => R(p[0] + (rnd() - .5) * .4, p[1]));
    w.position.copy(path[0]); scene.add(w); commuters.push({ w, path, i: 1, phase: 0 });
  }
  for (let k = commuters.length - 1; k >= 0; k--) {
    const c = commuters[k], tgt = c.path[c.i], d = tgt.clone().sub(c.w.position); d.y = 0;
    if (MODE.cur === 'walk' && PLAYER.pos.distanceTo(c.w.position) < .9) { animatePerson(c.w, 0, false, false); continue; }
    const L = d.length(), step = 1.3 * dt; c.phase += dt * 7;
    if (L <= step) { c.w.position.copy(tgt); c.i++; if (c.i >= c.path.length) { scene.remove(c.w); commuters.splice(k, 1); continue; } }
    else { c.w.position.addScaledVector(d.normalize(), step); c.w.rotation.y = Math.atan2(d.x, d.z); }
    animatePerson(c.w, c.phase, true, false);
  }
});
// Escape leaves pointer lock; H shows the controls again
addEventListener('keydown', e => {
  if (e.code === 'KeyH' && MODE.cur && MODE[MODE.cur].enter && MODE.cur !== 'intro') { const h = $('hint'); h.style.opacity = h.style.opacity === '0' ? 1 : 0; }
});
Object.assign(window.APP, { commuters, guide });
