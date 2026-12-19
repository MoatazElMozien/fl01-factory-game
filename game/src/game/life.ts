// The simulation (same engine as the presentation) drives everyone and everything you see:
// operators at their Revit stations, machine beacons, carts for each from-to trip, support staff.
import * as THREE from 'three';
import { makeSim, SHIFT } from '../sim/core.js';
import { R, DEPT, BLOCK, rng } from '../world/layout';
import { factory } from '../world/factory';
import { workSpots } from '../world/equipment';
import { Person } from '../world/people';
import { solid, pbr } from '../engine/assets';
import { MachineSound } from '../engine/audio';

const rnd = rng(99);
export const STATIONS = [
  { m: 'lathe', eq: 'CN-1', at: [18.2, -4.0] }, { m: 'mill', eq: 'CN-2', at: [18.1, -8.2] },
  { m: 'press', eq: 'MO-1', at: [10.2, -15.5] }, { m: 'spin', eq: 'RF-2', at: [28.8, -3.0] },
  { m: 'polish', eq: 'RF-4', at: [25.4, -5.4] }, { m: 'cpress', eq: 'ST-1', at: [33.6, -3.0] },
  { m: 'pcb', eq: 'EL-1', at: [15.5, -17.75] }, { m: 's1', eq: 'AS-1', at: [27.55, -18.0] },
  { m: 's2', eq: 'AS-1', at: [28.25, -18.05] }, { m: 's3', eq: 'AS-1', at: [28.95, -18.0] },
  { m: 'test', eq: 'QA-1', at: [33.3, -18.0] }, { m: 'pack', eq: 'PK-1', at: [38.4, -18.0] }
] as const;
export const STAFF: [number, number, string, string | null, string][] = [
  [5.1, -5.4, 'RC-1', '01', 'pickup'], [11.1, -5.7, 'RS-2', '02', 'pickup'], [22.8, -16.4, 'KT-R', '09', 'pickup'],
  [45.8, -16.9, 'FG-1', '13', 'pickup'], [51.8, -15.3, 'DS-1', '14', 'point'], [43.5, -2.5, 'TL-1', '16', 'bench'],
  [57.4, -1.85, 'SC-1', null, 'idle'], [47.9, -8.0, 'AD-1', '19', 'tablet'], [5.1, -18.3, 'BP-3', '03', 'pickup']
];
/** the Mixamo motion each station's operator plays while the machine is running */
export const WORK_CLIP: Record<string, string> = {
  lathe: 'button', mill: 'button', press: 'button', cpress: 'lever', spin: 'fax', polish: 'bench',
  pcb: 'bench', s1: 'bench', s2: 'bench', s3: 'bench', test: 'tablet', pack: 'pickup'
};
export const BEACON = { busy: 0x3ddc84, idle: 0xffb020, down: 0xff3355 } as const;
export const STATE_TXT = { busy: 'Working', idle: 'Waiting for material', down: 'Breakdown, being repaired' } as const;

export const life = {
  S: null as any, speed: 10, acc: 0, scene: null as THREE.Scene | null,
  ops: [] as { m: string; eq: string; w: Person; manual?: boolean; made?: number }[], staff: [] as Person[],
  beacons: {} as Record<string, { lamp: THREE.Mesh; mat: THREE.MeshStandardMaterial; state: string; snd: MachineSound }>,
  carts: [] as { g: THREE.Group; p: Person; path: THREE.Vector3[]; i: number; wait: number; mode: 'push' | 'carry' }[],
  sup: null as null | { w: Person; x: number; dir: number; pause: number },
  listeners: [] as ((e: any) => void)[], playerPos: null as THREE.Vector3 | null, paused: false, camera: null as THREE.Camera | null
};
export function newShift(opt: any = {}) {
  life.S = makeSim({ demand: 34400, breakdowns: true, seed: opt.seed ?? Math.floor(Math.random() * 1e6), ...opt });
  for (const o of life.ops) if (o.manual) life.S.machine(o.m).manual = true;
  return life.S;
}
export function setManual(ids: string[]) {
  for (const o of life.ops) { o.manual = ids.includes(o.m); o.w.root.visible = !o.manual; if (life.S) life.S.machine(o.m).manual = o.manual; }
}
const eqCenter = (code: string) => factory.equipment[code]?.bb.getCenter(new THREE.Vector3());
function facing(p: THREE.Vector3, code: string) { const c = eqCenter(code); return c ? Math.atan2(c.x - p.x, c.z - p.z) : 0; }
export function opState(m: any): 'busy' | 'idle' | 'down' { const s = m.sv[0]; return s.down > 0 ? 'down' : s.busy ? 'busy' : 'idle'; }

export function buildLife(scene: THREE.Scene) {
  life.scene = scene;
  const used: Record<string, number> = {};
  /** the operator's stand point and heading, from the equipment's working face (falls back to the layout table) */
  const place = (w: Person, eq: string, x: number, y: number) => {
    const k = used[eq] = (used[eq] ?? -1) + 1, sp = workSpots[eq]?.[k] ?? workSpots[eq]?.[0];
    if (sp) { w.root.position.set(sp.x, 0, sp.z); w.root.rotation.y = sp.ry; }
    else { w.root.position.copy(R(x, y)); w.root.rotation.y = facing(w.root.position, eq); }
  };
  for (const st of STATIONS) {
    const dept = factory.equipment[st.eq].dept!, w = new Person(DEPT[dept][1]); w.workClip = WORK_CLIP[st.m];
    place(w, st.eq, st.at[0], st.at[1]); scene.add(w.root);
    life.ops.push({ m: st.m, eq: st.eq, w });
  }
  for (const code of new Set(STATIONS.map(s => s.eq))) {
    const b = factory.equipment[code].bb, g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .4, 8), solid(0x50565e, .4, .8)); pole.position.y = .2; g.add(pole);
    const mat = new THREE.MeshStandardMaterial({ color: BEACON.busy, emissive: BEACON.busy, emissiveIntensity: 2.5, roughness: .3 });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, .18, 14), mat); lamp.position.y = .48; g.add(lamp);
    g.position.set(b.max.x - .15, b.max.y, b.min.z + .15); scene.add(g);
    const kind = code === 'CN-1' || code === 'CN-2' ? 'spindle' : code === 'ST-1' ? 'press' : /MO-1|RF-2|RF-4|QA-1/.test(code) ? 'motor' : 'bench';
    const snd = new MachineSound(kind as any, g, kind === 'spindle' ? .55 : kind === 'press' ? .7 : kind === 'motor' ? .35 : .4);
    life.beacons[code] = { lamp, mat, state: 'busy', snd };
  }
  for (const [x, y, eq, dept, kind] of STAFF) {
    // office staff (no department) keep their own clothes; everyone on the floor wears the plant coveralls
    const w = new Person(dept ? DEPT[dept][1] : 0x1d2129, dept ? 0xffb300 : null, dept ? {} : { outfit: null });
    place(w, eq, x, y);
    w.workClip = kind; w.set(kind === 'idle' ? 'idle' : 'work'); scene.add(w.root); life.staff.push(w);
  }
  const sup = new Person(0xffffff, 0xffffff, { outfit: { color: 0x9aa3ad, band: 0xd9ef3c, boots: 0x2b2622 } }); scene.add(sup.root);
  life.sup = { w: sup, x: 4, dir: 1, pause: 0 };
}

function deptDoor(code: string) { const b = BLOCK[code]; return { x: (b.x0 + b.x1) / 2, y: b.band === 'N' ? -8.6 : -13.4 }; }
function makeCart(code: string, group: string) {
  const g = new THREE.Group(), frame = solid(0x5a636d, .4, .8), deck = pbr('paint_metal', 1, { color: 0x2f62b8 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(1.1, .05, .7), deck, 0, .42, 0);
  for (const x of [-.5, .5]) for (const z of [-.3, .3]) { add(new THREE.CylinderGeometry(.02, .02, .36, 6), frame, x, .22, z); add(new THREE.CylinderGeometry(.05, .05, .04, 10).rotateX(Math.PI / 2), solid(0x222222), x, .05, z); }
  add(new THREE.CylinderGeometry(.02, .02, .6, 6), frame, -.56, .72, -.3); add(new THREE.CylinderGeometry(.02, .02, .6, 6), frame, -.56, .72, .3);
  add(new THREE.CylinderGeometry(.02, .02, .62, 6).rotateX(Math.PI / 2), frame, -.56, 1.02, 0);
  const n = group === 'line' ? 2 : 3;
  for (let i = 0; i < n; i++) add(new THREE.BoxGeometry(.32, .24, .48), i % 2 ? pbr('plastic', 1, { color: DEPT[code][1], metal: 0 }) : pbr('cardboard', .6), -.3 + i * .33, .57, 0);
  return g;
}
function spawnCart(from: string, to: string, group: string) {
  if (life.carts.length > 12 || !BLOCK[from] || !BLOCK[to]) return;
  const a = deptDoor(from), b = deptDoor(to), pts: [number, number][] = [];
  if (group === 'line') pts.push([a.x, -14.2], [b.x, -14.2]);
  else { const laneY = b.x >= a.x ? -11.6 : -10.4; pts.push([a.x, a.y], [a.x, laneY], [b.x, laneY], [b.x, b.y]); }
  // short line-side moves are carried by hand in a carton; bulk moves between departments go on a push cart
  const carry = group === 'line' || rnd() < .35;
  const g = new THREE.Group(), p = new Person(DEPT[from][1]);
  if (carry) { p.set('carry'); g.add(p.root); }
  else { const cart = makeCart(from, group); cart.rotation.y = -Math.PI / 2; cart.position.z = .25; p.root.position.z = -.75; p.set('push'); g.add(cart, p.root); }
  const path = pts.map(q => R(q[0], q[1])); g.position.copy(path[0]); life.scene!.add(g);
  life.carts.push({ g, p, path, i: 1, wait: 0, mode: carry ? 'carry' : 'push' });
}

const _cam = new THREE.Vector3();
let shadowTick = 0;
/** every half second: only people within 28 m of the camera cast shadows */
function shadowLOD() {
  const cam = life.camera; if (!cam) return; cam.getWorldPosition(_cam);
  const all = [...life.ops.map(o => o.w), ...life.staff, ...life.carts.map(c => c.p), ...(life.sup ? [life.sup.w] : [])];
  for (const w of all) w.setShadow(w.root.getWorldPosition(new THREE.Vector3()).distanceTo(_cam) < 28);
}
export function lifeStep(dt: number) {
  const S = life.S; if (!S || !life.ops.length) return;
  if ((shadowTick += dt) > .5) { shadowTick = 0; shadowLOD(); }
  if (!life.paused) {
    life.acc += dt * life.speed; let n = Math.min(1200, Math.floor(life.acc)); life.acc -= n;
    while (n-- > 0) { S.step(); if (S.t >= SHIFT) { for (const f of life.listeners) f({ type: 'shiftEnd' }); life.paused = true; break; } }
  }
  const anim = Math.min(life.speed, 3);
  const byEq: Record<string, string> = {};
  for (const op of life.ops) {
    const m = S.machine(op.m), st = opState(m);
    op.w.set(st === 'busy' ? 'work' : st === 'down' ? 'wave' : 'idle');
    // a finished cycle: the operator unloads / passes the part on before starting the next one
    if (op.made !== undefined && m.made > op.made && st !== 'down') op.w.gesture(op.w.workClip === 'pickup' ? 'bench' : 'pickup');
    op.made = m.made; op.w.update(dt);
    const prev = byEq[op.eq]; byEq[op.eq] = prev === 'down' || st === 'down' ? 'down' : prev === 'busy' || st === 'busy' ? 'busy' : 'idle';
  }
  for (const [code, st] of Object.entries(byEq)) {
    const b = life.beacons[code]; if (!b || b.state === st) continue; b.state = st;
    b.mat.color.setHex((BEACON as any)[st]); b.mat.emissive.setHex((BEACON as any)[st]);
  }
  for (const b of Object.values(life.beacons)) b.snd.set(b.state === 'busy', dt);
  for (const b of Object.values(life.beacons)) b.mat.emissiveIntensity = b.state === 'down' ? 1.5 + Math.sin(performance.now() / 90) * 1.4 : 2.5;
  for (const w of life.staff) w.update(dt);
  const sp = life.sup!;
  if (sp.pause > 0) { sp.pause -= dt; sp.w.set('idle'); }
  else { sp.x += sp.dir * 1.2 * dt; sp.w.moveSpeed = 1.2; sp.w.set('walk'); if (sp.x > 52 || sp.x < 3) { sp.dir *= -1; sp.pause = 4; } if (rnd() < dt * .06) sp.pause = 3; }
  sp.w.root.position.copy(R(sp.x, -10.9)); sp.w.root.rotation.y = sp.dir > 0 ? Math.PI / 2 : -Math.PI / 2; sp.w.update(dt);
  for (const e of S.events.splice(0)) {
    if (e.type === 'trip') spawnCart(e.from, e.to, e.g);
    for (const f of life.listeners) f(e);
  }
  for (let k = life.carts.length - 1; k >= 0; k--) {
    const c = life.carts[k];
    if (c.i >= c.path.length) { // arrived: hand over the load, then leave
      if (c.wait === 0 && c.mode === 'carry') c.p.gesture('pickup');
      c.wait += dt; if (c.mode === 'push') c.p.set('idle'); c.p.update(dt);
      if (c.wait > 3.2) { life.scene!.remove(c.g); life.carts.splice(k, 1); } continue;
    }
    const tgt = c.path[c.i], d = tgt.clone().sub(c.g.position); d.y = 0; const L = d.length();
    const ahead = c.g.position.clone().addScaledVector(d.clone().normalize(), 1.2);
    if (life.playerPos && life.playerPos.distanceTo(ahead) < 1.2) { c.p.set(c.mode === 'carry' ? 'boxidle' : 'idle'); c.p.update(dt); continue; } // give way to the player
    const v = (c.mode === 'carry' ? 1.25 : 1.1) * anim, step = v * dt;
    if (L <= step) { c.g.position.copy(tgt); c.i++; } else { c.g.position.addScaledVector(d.normalize(), step); c.g.rotation.y = Math.atan2(d.x, d.z); }
    c.p.moveSpeed = v; c.p.set(c.mode); c.p.update(dt);
  }
}
