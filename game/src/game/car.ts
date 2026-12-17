// Arrive by car: drive in from the public road, through the main gate, park in a bay, walk in.
// Also builds the parked staff cars and the road traffic.
import * as THREE from 'three';
import { solid, pbr } from '../engine/assets';
import { R, ROAD_Y, GATE_X, SITE, solids, trees } from '../world/layout';
import { site } from '../world/site';
import { keys, player } from './player';

const COLORS = [0xc8102e, 0x1f4e9c, 0xe9e9e6, 0x23262b, 0x2a8f7e, 0x8c939b, 0xd9a21b, 0x5b2a86];
export function makeCar(color: number, kind: 'car' | 'van' = 'car') {
  const g = new THREE.Group();
  const paint = solid(color, .28, .55, { envMapIntensity: 1.3 } as any), dark = solid(0x16181b, .7, .1), glass = solid(0x1c2a36, .05, .6, { transparent: true, opacity: .85 } as any);
  const chrome = solid(0xd9dde2, .2, 1), lamp = solid(0xfff6d8, .2, 0, { emissive: 0xffeeb0, emissiveIntensity: 1.2 }), tail = solid(0xff2a2a, .3, 0, { emissive: 0xaa0000, emissiveIntensity: 1 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  const L = kind === 'van' ? 4.9 : 4.3, Wd = 1.82;
  // body: rounded slab + tapered cabin
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.36, L - .72, 6, 16), paint); body.rotation.x = Math.PI / 2; body.scale.set(Wd / .72, 1, 1); body.position.y = .62; body.castShadow = true; g.add(body);
  add(new THREE.BoxGeometry(Wd - .02, .34, L - .25), paint, 0, .5, 0);
  if (kind === 'van') { add(new THREE.BoxGeometry(Wd - .06, 1.05, L * .72), paint, 0, 1.25, -.3); add(new THREE.BoxGeometry(Wd - .04, .55, .06), glass, 0, 1.4, L * .72 / 2 - .27); }
  else {
    const cab = new THREE.CylinderGeometry(.7, .9, .52, 4, 1); cab.rotateY(Math.PI / 4); cab.scale(Wd / 1.6 * 1.05, 1, 1.45);
    add(cab, paint, 0, 1.08, -.2);
    const gl = new THREE.CylinderGeometry(.705, .905, .4, 4, 1, true); gl.rotateY(Math.PI / 4); gl.scale(Wd / 1.6 * 1.06, 1, 1.46); add(gl, glass, 0, 1.09, -.2);
  }
  for (const x of [-.62, .62]) { add(new THREE.BoxGeometry(.34, .1, .05), lamp, x, .7, L / 2 - .02); add(new THREE.BoxGeometry(.34, .1, .05), tail, x, .72, -L / 2 + .02); }
  add(new THREE.BoxGeometry(Wd * .5, .12, .04), chrome, 0, .45, L / 2 + .01);
  const wheels: THREE.Mesh[] = [];
  for (const z of [L / 2 - .78, -L / 2 + .78]) for (const x of [-.82, .82]) {
    const w = add(new THREE.CylinderGeometry(.34, .34, .24, 18), dark, x, .34, z); w.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .25, 12), chrome); w.add(hub); wheels.push(w);
  }
  (g as any).wheels = wheels; return g;
}

export const car = { g: null as THREE.Group | null, pos: R(18, ROAD_Y - 2.2), yaw: Math.PI / 2, v: 0, steer: 0, driving: false, solid: null as any, welcomed: false, parked: null as any, traffic: [] as THREE.Group[], rings: [] as THREE.Mesh[] };
export function buildCars(scene: THREE.Scene) {
  // staff cars in the 60-degree bays (bays 1, 3 and 6 stay free)
  const free = new Set([1, 3, 6]);
  for (const s of site.stalls) {
    if (free.has(s.n)) {
      s.free = true;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.3, 32), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: .8, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(R(s.x, s.y, .03)); ring.visible = false; scene.add(ring); car.rings.push(ring); (ring.userData as any).stall = s; continue;
    }
    const c = makeCar(COLORS[s.n % COLORS.length]); c.position.copy(R(s.x, s.y)); c.rotation.y = s.heading; scene.add(c);
    const p = c.position; solids.push({ x0: p.x - 1.4, x1: p.x + 1.4, z0: p.z - 1.4, z1: p.z + 1.4, tag: 'car' });
  }
  // delivery vans at both docks
  const v1 = makeCar(0xf1f1ee, 'van'); v1.position.copy(R(62, -18.45)); v1.rotation.y = -Math.PI / 2; scene.add(v1); solids.push({ x0: 59.4, x1: 64.6, z0: 17.4, z1: 19.5, tag: 'van' });
  const v2 = makeCar(0x1f4e9c, 'van'); v2.position.copy(R(-5.5, -4.45)); v2.rotation.y = Math.PI / 2; scene.add(v2); solids.push({ x0: -8.1, x1: -2.9, z0: 3.4, z1: 5.5, tag: 'van' });
  // traffic on the public road
  for (let i = 0; i < 6; i++) {
    const dir = i % 2 ? 1 : -1, c = makeCar(COLORS[(i * 3 + 1) % COLORS.length], i === 3 ? 'van' : 'car');
    (c.userData as any) = { dir, x: -120 + i * 60, lane: ROAD_Y + (dir > 0 ? -2.2 : 2.2), v: 9 + i * 1.3 };
    c.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(c); car.traffic.push(c);
  }
  car.g = makeCar(0xff6a1a); car.g.position.copy(car.pos); car.g.rotation.y = car.yaw; scene.add(car.g);
}
const fwd = (yaw: number) => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
function hits(x: number, z: number, r: number) {
  for (const s of solids) { if (s === car.solid || s.off) continue; const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1)); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
  for (const t of trees) if ((x - t.x) ** 2 + (z - t.z) ** 2 < (r + t.r) ** 2) return true;
  return false;
}
function blocked(pos: THREE.Vector3, yaw: number) {
  const f = fwd(yaw);
  for (const k of [-1.4, 0, 1.4]) { const p = pos.clone().addScaledVector(f, k); if (hits(p.x, p.z, .95)) return true; }
  for (const c of car.traffic) if (c.position.distanceTo(pos) < 3) return true;
  return Math.abs(pos.x) > 320 || Math.abs(pos.z) > 320;
}
export function trafficStep(dt: number) {
  for (const c of car.traffic) {
    const u = c.userData as any; let v = u.v;
    const p = R(u.x, u.lane), ahead = (car.pos.x - p.x) * u.dir;
    if (car.driving && Math.abs(car.pos.z - p.z) < 2 && ahead > 0 && ahead < 12) v = Math.max(0, (ahead - 6) * 1.5);
    u.x += u.dir * v * dt; if (u.x > 240) u.x = -180; if (u.x < -180) u.x = 240;
    c.position.copy(p); for (const w of (c as any).wheels) w.rotation.x += v * dt / .34;
  }
}
export function startDriving() {
  car.driving = true; car.v = 0; car.welcomed = false; car.parked = null;
  if (car.solid) { solids.splice(solids.indexOf(car.solid), 1); car.solid = null; }
  for (const r of car.rings) r.visible = true;
  player.person!.root.visible = false;
}
export function placeOnRoad() { car.pos.copy(R(18, ROAD_Y - 2.2)); car.yaw = Math.PI / 2; car.v = 0; car.steer = 0; }
const camPos = new THREE.Vector3();
/** returns a message for the HUD prompt */
export function driveStep(dt: number, camera: THREE.PerspectiveCamera, toast: (m: string, k?: any, ms?: number) => void): string {
  const t = player.touch.active ? player.touch : null;
  const up = keys.KeyW || keys.ArrowUp || (t && t.y < -.25), dn = keys.KeyS || keys.ArrowDown || (t && t.y > .25);
  let steerIn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0); if (t) steerIn = -t.x;
  car.steer += (steerIn * .55 - car.steer) * Math.min(1, dt * 6);
  let a = up ? (car.v < -.2 ? 12 : 6) : dn ? (car.v > .2 ? -12 : -4) : -Math.sign(car.v) * Math.min(Math.abs(car.v) / dt, 1.6);
  if (keys.Space) a = -Math.sign(car.v) * Math.min(Math.abs(car.v) / dt, 16);
  car.v = Math.max(-4.5, Math.min(14, car.v + a * dt));
  const ny = car.yaw + car.v / 2.7 * Math.tan(car.steer) * dt, np = car.pos.clone().addScaledVector(fwd(ny), car.v * dt);
  if (!blocked(np, ny)) { car.pos.copy(np); car.yaw = ny; } else { if (Math.abs(car.v) > 2) toast('Bump! Careful', 'bad', 900); car.v *= -.25; }
  const g = car.g!; g.position.copy(car.pos); g.rotation.y = car.yaw;
  (g as any).wheels.forEach((w: THREE.Mesh, i: number) => { w.rotation.order = 'YXZ'; w.rotation.x += car.v * dt / .34; if (i < 2) w.rotation.y = car.steer; });
  // gate: security opens the barrier and greets you
  const nearGate = car.pos.distanceTo(R(GATE_X, SITE.y1)) < 16;
  site.barrier.open += ((nearGate ? 1 : 0) - site.barrier.open) * .06; site.barrier.solid.off = site.barrier.open > .45;
  if (nearGate && !car.welcomed) { car.welcomed = true; toast('Security: welcome to FL-01. Please park in a green bay.', '', 4500); }
  for (const r of car.rings) (r.material as THREE.MeshBasicMaterial).opacity = .45 + .35 * Math.sin(performance.now() / 250);
  // chase camera
  const f = fwd(car.yaw), want = car.pos.clone().addScaledVector(f, car.v < -.5 ? 7.5 : -7.5).add(new THREE.Vector3(0, 3.1, 0));
  camPos.lerp(want, Math.min(1, dt * 4)); if (camPos.lengthSq() < 1) camPos.copy(want);
  camera.fov = 60; camera.position.copy(camPos); camera.lookAt(car.pos.clone().addScaledVector(f, 4).add(new THREE.Vector3(0, 1, 0))); camera.updateProjectionMatrix();
  player.pos.copy(car.pos);
  // parked?
  car.parked = null;
  if (Math.abs(car.v) < .4) for (const r of car.rings) {
    const s = (r.userData as any).stall, d = r.position.distanceTo(car.pos);
    let dy = Math.abs(((car.yaw - s.heading) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    if (d < 1.7 && (dy < .5 || dy > Math.PI - .5)) car.parked = s;
  }
  const kmh = Math.round(Math.abs(car.v) * 3.6);
  const onSite = car.pos.z > -SITE.y1 && car.pos.x > SITE.x0 && car.pos.x < SITE.x1;
  return car.parked ? `✅ Parked in bay ${car.parked.n} · <kbd>E</kbd> get out` : Math.abs(car.v) < .4 && onSite ? `${kmh} km/h · <kbd>E</kbd> get out here` : `${kmh} km/h · <kbd>W</kbd><kbd>S</kbd> drive · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>Space</kbd> brake`;
}
export function leaveCar() {
  if (Math.abs(car.v) > .4) return false;
  car.driving = false; for (const r of car.rings) r.visible = false;
  const p = car.pos; car.solid = { x0: p.x - 1.4, x1: p.x + 1.4, z0: p.z - 1.4, z1: p.z + 1.4, tag: 'mycar' }; solids.push(car.solid);
  let out = p.clone().addScaledVector(fwd(car.yaw), -3.3);
  const door = R(52.68, 0);
  player.pos.copy(out); player.yaw = Math.atan2(door.x - out.x, door.z - out.z); player.person!.root.visible = true;
  return true;
}
