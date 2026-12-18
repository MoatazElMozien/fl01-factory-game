// Arrive by car: drive in from the public road, through the main gate, park in a bay, walk in.
// Also builds the parked staff cars and the road traffic.
import * as THREE from 'three';
import { loadGLB } from '../engine/assets';
import { R, ROAD_Y, GATE_X, SITE, solids, trees } from '../world/layout';
import { site } from '../world/site';
import { keys, player } from './player';

const COLORS = [0xc8102e, 0x1f4e9c, 0xe9e9e6, 0x23262b, 0x2a8f7e, 0x8c939b, 0xd9a21b, 0x5b2a86];
// Kenney "Car Kit" (CC0) bodies, scaled to real vehicle lengths; wheels are separate nodes so they spin and steer
const MODELS = ['sedan', 'sedan-sports', 'suv', 'suv-luxury', 'hatchback-sports', 'van', 'truck', 'delivery'] as const;
type Kind = 'car' | 'van' | 'truck' | 'delivery';
const LENGTH: Record<string, number> = { sedan: 4.6, 'sedan-sports': 4.5, suv: 4.8, 'suv-luxury': 4.9, 'hatchback-sports': 4.1, van: 5.2, truck: 7.6, delivery: 6.6 };
const vehicles: Record<string, THREE.Object3D> = {};
export async function loadVehicles() {
  const g = await loadGLB('vehicles', 210648, 'Vehicles');
  g.scenes.forEach((sc, i) => { vehicles[MODELS[i]] = sc; });
}
export function makeCar(color: number, kind: Kind = 'car') {
  const name = kind === 'car' ? MODELS[Math.abs(COLORS.indexOf(color)) % 5] : kind;
  const src = vehicles[name], g = new THREE.Group(), m = src.clone(true);
  const bb = new THREE.Box3().setFromObject(m), s = LENGTH[name] / (bb.max.z - bb.min.z);
  m.scale.setScalar(s); m.position.y = -bb.min.y * s; g.add(m);
  const wheels: THREE.Object3D[] = [];
  m.traverse(o => {
    if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
    if (/^wheel/.test(o.name)) { o.rotation.order = 'YXZ'; wheels.push(o); }
  });
  wheels.sort((a, b) => (/front/.test(b.name) ? 1 : 0) - (/front/.test(a.name) ? 1 : 0)); // front wheels first (they steer)
  (g as any).wheels = wheels; (g as any).wheelR = .3 * s; (g as any).length = LENGTH[name];
  return g;
}

export const car = { assist: null as null | { a: THREE.Vector3; b: THREE.Vector3; ya: number; yb: number; t: number; T: number; rev: boolean; stall: any }, g: null as THREE.Group | null, pos: R(18, ROAD_Y - 2.2), yaw: Math.PI / 2, v: 0, steer: 0, driving: false, solid: null as any, welcomed: false, parked: null as any, traffic: [] as THREE.Group[], rings: [] as THREE.Mesh[] };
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
    c.position.copy(p); for (const w of (c as any).wheels) w.rotation.x += v * dt / (c as any).wheelR;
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
  // auto-park: a smooth Hermite path from the current pose into the bay, wheels steering along it
  if (car.assist) return parkStep(dt, camera);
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
  (g as any).wheels.forEach((w: THREE.Object3D, i: number) => { w.rotation.x += car.v * dt / (g as any).wheelR; if (i < 2) w.rotation.y = car.steer; });
  // gate: security opens the barrier and greets you
  const nearGate = car.pos.distanceTo(R(GATE_X, SITE.y1)) < 16;
  site.barrier.open += ((nearGate ? 1 : 0) - site.barrier.open) * .06; site.barrier.solid.off = site.barrier.open > .45;
  if (nearGate && !car.welcomed) { car.welcomed = true; toast('Security: welcome to FL-01. Please park in a green bay.', '', 4500); }
  for (const r of car.rings) (r.material as THREE.MeshBasicMaterial).opacity = .45 + .35 * Math.sin(performance.now() / 250);
  // chase camera
  chase(dt, camera);
  player.pos.copy(car.pos);
  // parked?
  car.parked = null;
  if (Math.abs(car.v) < .4) for (const r of car.rings) {
    const s = (r.userData as any).stall, d = r.position.distanceTo(car.pos);
    let dy = Math.abs(((car.yaw - s.heading) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
    if (d < 1.7 && (dy < .5 || dy > Math.PI - .5)) car.parked = s;
  }
  // offer auto-park when slow and close to a free bay
  let near: any = null, nd = 6.5;
  for (const r of car.rings) { const d = r.position.distanceTo(car.pos); if (d < nd) { nd = d; near = (r.userData as any).stall; } }
  if (near && !car.parked && Math.abs(car.v) < 3) {
    if (keys.KeyF) { startPark(near); return `Parking in bay ${near.n}…`; }
    return `<kbd>F</kbd> auto-park in bay ${near.n} · or steer in yourself`;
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

/** chase camera that stays behind the car body (no flip when reversing), eased */
function chase(dt: number, camera: THREE.PerspectiveCamera) {
  const f = fwd(car.yaw), want = car.pos.clone().addScaledVector(f, -7.8).add(new THREE.Vector3(0, 3.3, 0));
  camPos.lerp(want, Math.min(1, dt * 3)); if (camPos.lengthSq() < 1) camPos.copy(want);
  camera.fov = 60; camera.position.copy(camPos); camera.lookAt(car.pos.clone().addScaledVector(f, 3.5).add(new THREE.Vector3(0, 1, 0))); camera.updateProjectionMatrix();
}
function startPark(stall: any) {
  const b = R(stall.x, stall.y), a = car.pos.clone();
  // nose-in or reverse-in, whichever needs less turning
  let yb = stall.heading; const diff = (x: number) => Math.abs(((x - car.yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  if (diff(yb + Math.PI) < diff(yb)) yb += Math.PI;
  const rev = fwd(car.yaw).dot(b.clone().sub(a)) < 0;
  car.assist = { a, b, ya: car.yaw, yb, t: 0, T: Math.max(2.2, a.distanceTo(b) / 1.6), rev, stall }; car.v = 0;
}
function parkStep(dt: number, camera: THREE.PerspectiveCamera) {
  const k = car.assist!; k.t = Math.min(k.T, k.t + dt);
  const u = k.t / k.T, e = u * u * (3 - 2 * u), L = k.a.distanceTo(k.b) * 1.2, sgn = k.rev ? -1 : 1;
  const ta = fwd(k.ya).multiplyScalar(L * sgn), tb = fwd(k.yb).multiplyScalar(L * sgn);
  const h = (p0: number, m0: number, p1: number, m1: number, x: number) => (2 * x ** 3 - 3 * x ** 2 + 1) * p0 + (x ** 3 - 2 * x ** 2 + x) * m0 + (-2 * x ** 3 + 3 * x ** 2) * p1 + (x ** 3 - x ** 2) * m1;
  const pos = new THREE.Vector3(h(k.a.x, ta.x, k.b.x, tb.x, e), 0, h(k.a.z, ta.z, k.b.z, tb.z, e));
  const prev = car.pos.clone(), moved = pos.distanceTo(prev);
  if (moved > 1e-4) { const d = pos.clone().sub(prev).multiplyScalar(sgn); const ny = Math.atan2(d.x, d.z); car.steer = THREE.MathUtils.clamp((((ny - car.yaw) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * 6, -.55, .55); car.yaw = ny; }
  if (u >= 1) { car.yaw = k.yb; car.steer = 0; }
  car.pos.copy(pos); car.v = 0;
  const g: any = car.g!; g.position.copy(car.pos); g.rotation.y = car.yaw;
  g.wheels.forEach((w: THREE.Object3D, i: number) => { w.rotation.x += sgn * moved / g.wheelR; if (i < 2) w.rotation.y = car.steer; });
  chase(dt, camera); player.pos.copy(car.pos);
  if (u >= 1) { car.assist = null; car.parked = k.stall; return `✅ Parked in bay ${k.stall.n} · <kbd>E</kbd> get out`; }
  return `Parking in bay ${k.stall.n}…`;
}
