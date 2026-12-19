// The player character and the three views:
//   map   - Factorio-style: camera high above, north up, WASD moves the character, wheel zooms
//   third - over-the-shoulder, mouse looks
//   first - eye level
import * as THREE from 'three';
import { Person } from '../world/people';
import { R, solids, trees, wallMeshes, deptAt, fromThree } from '../world/layout';
import { factory } from '../world/factory';
import { look, outfitOf } from '../ui/avatar';

export type View = 'map' | 'third' | 'first';
export const keys: Record<string, boolean> = {};
addEventListener('keydown', e => { keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

export const player = {
  pos: R(57.6, 5.2), yaw: Math.atan2(-4.9, 5.2), pitch: -.12, view: 'map' as View, mapZoom: 34, mapYaw: 0,
  person: null as Person | null, inside: false, enabled: true, touch: { x: 0, y: 0, active: false },
  camYaw: 0, moving: false
};
let playerScene: THREE.Scene | null = null;
export function initPlayer(scene: THREE.Scene) { playerScene = scene; applyLook(); }
/** (re)build the player's character from the saved look, keeping where it stands */
export function applyLook() {
  const old = player.person, p = new Person(0xff6a1a, look.hat, { char: look.char, outfit: outfitOf(look) });
  if (old) { p.root.position.copy(old.root.position); p.root.rotation.copy(old.root.rotation); p.root.visible = old.root.visible; old.root.parent?.remove(old.root); }
  player.person = p; playerScene?.add(p.root);
}
const ray = new THREE.Raycaster();
function wallHit(from: THREE.Vector3, dir: THREE.Vector3, dist: number) {
  ray.far = dist;
  for (const h of [.35, 1.2]) { ray.set(new THREE.Vector3(from.x, h, from.z), dir); if (ray.intersectObjects(wallMeshes, false).length) return true; }
  return false;
}
export function blocked(x: number, z: number, r = .28) {
  for (const s of solids) {
    if (s.tag === 'building' || s.tag === 'barrier' || s.off) continue;
    const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1));
    if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
  }
  for (const s of factory.eqBoxes) { const cx = Math.max(s.x0, Math.min(x, s.x1)), cz = Math.max(s.z0, Math.min(z, s.z1)); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true; }
  for (const t of trees) if ((x - t.x) ** 2 + (z - t.z) ** 2 < (r + t.r) ** 2) return true;
  return Math.abs(x) > 320 || Math.abs(z) > 320;
}
function tryMove(dx: number, dz: number) {
  const p = player.pos;
  const ok = (mx: number, mz: number) => {
    const l = Math.hypot(mx, mz); if (l < 1e-6) return false;
    if (blocked(p.x + mx, p.z + mz)) return false;
    if (wallHit(p, new THREE.Vector3(mx / l, 0, mz / l), l + .3)) return false;
    p.x += mx; p.z += mz; return true;
  };
  return ok(dx, dz) || ok(dx, 0) || ok(0, dz);
}
// mouse look (pointer lock in 3rd/1st person, right-drag as a fallback) and wheel zoom in map view
let drag: { x: number; y: number; id: number } | null = null;
export function bindLook(canvas: HTMLCanvasElement) {
  canvas.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== canvas || player.view === 'map') return;
    player.yaw -= e.movementX * .0024; player.pitch = Math.max(-1.2, Math.min(1.0, player.pitch - e.movementY * .0024));
  });
  canvas.addEventListener('pointerdown', e => { if (player.view !== 'map' && document.pointerLockElement !== canvas && (e.button === 2 || e.pointerType === 'touch')) drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    player.yaw -= (e.clientX - drag.x) * .005; player.pitch = Math.max(-1.2, Math.min(1.0, player.pitch - (e.clientY - drag.y) * .005));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) drag = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => {
    if (player.view === 'map') player.mapZoom = Math.max(9, Math.min(110, player.mapZoom * (1 + Math.sign(e.deltaY) * .12)));
    else if (player.view === 'third' && e.deltaY < 0) setView('first');
    else if (player.view === 'first' && e.deltaY > 0) setView('third');
    e.preventDefault();
  }, { passive: false });
}
export function requestLook(canvas: HTMLCanvasElement) {
  if (player.view === 'map' || matchMedia('(pointer:coarse)').matches) return;
  try { const r: any = canvas.requestPointerLock(); r?.catch?.(() => {}); } catch { /* not allowed here */ }
}
export function setView(v: View) {
  player.view = v;
  if (v === 'map' && document.pointerLockElement) document.exitPointerLock();
  if (v !== 'map') player.pitch = -.12;
}
const fwd = (yaw: number) => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camBlockers: THREE.Object3D[] = [];
export function updatePlayer(dt: number, camera: THREE.PerspectiveCamera) {
  const p = player.person!;
  let mf = 0, ms = 0;
  if (player.enabled) {
    mf = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    ms = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (player.touch.active) { mf = -player.touch.y; ms = player.touch.x; }
  }
  const run = keys.ShiftLeft || keys.ShiftRight;
  let mv: THREE.Vector3;
  if (player.view === 'map') mv = new THREE.Vector3(ms, 0, -mf);       // north-up map: W = north
  else { const f = fwd(player.yaw), right = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(-1); mv = f.multiplyScalar(mf).add(right.multiplyScalar(-ms)); }
  player.moving = mv.lengthSq() > .01;
  if (player.moving) {
    mv.normalize();
    tryMove(mv.x * (run ? 3.2 : 1.7) * dt, mv.z * (run ? 3.2 : 1.7) * dt);
    if (player.view === 'map') { const target = Math.atan2(mv.x, mv.z); let d = target - p.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); p.root.rotation.y += d * Math.min(1, dt * 12); }
  }
  if (player.view !== 'map') p.root.rotation.y = player.yaw;
  else player.yaw = p.root.rotation.y;
  p.root.position.copy(player.pos);
  p.moveSpeed = run ? 3.2 : 1.7; p.set(player.moving ? (run ? 'run' : 'walk') : 'idle'); p.update(dt);
  p.root.visible = player.view !== 'first';
  const r = fromThree(player.pos); player.inside = !!deptAt(r.x, r.y);
  // cameras
  const eye = player.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
  if (player.view === 'map') {
    const H = player.mapZoom; camera.fov = 32;
    camPos.set(player.pos.x, H, player.pos.z + H * .42); camLook.copy(player.pos);
  } else {
    camera.fov = player.view === 'first' ? 72 : 60;
    const look = new THREE.Vector3(Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), Math.cos(player.yaw) * Math.cos(player.pitch));
    if (player.view === 'third') {
      const want = eye.clone().addScaledVector(look, -3.4).add(new THREE.Vector3(.0, .45, 0));
      if (player.inside) want.y = Math.min(want.y, 4.6);
      // keep the camera out of walls
      const dir = want.clone().sub(eye), L = dir.length(); dir.normalize(); ray.set(eye, dir); ray.far = L;
      if (!camBlockers.length || camBlockers.length < wallMeshes.length) { camBlockers.length = 0; camBlockers.push(...wallMeshes, ...factory.eqBoxes.filter(b => b.e.kind !== 'reserve').map(b => b.e.o)); }
      const hit = ray.intersectObjects(camBlockers, false)[0]; if (hit) want.copy(eye).addScaledVector(dir, Math.max(.35, hit.distance - .2));
      camPos.copy(want); camLook.copy(eye).addScaledVector(look, 3);
    } else {
      camPos.copy(eye).y += player.moving ? Math.sin(p.t * 9) * .02 : 0; camLook.copy(eye).add(look);
    }
  }
  const k = player.view === 'map' ? Math.min(1, dt * 6) : 1;
  camera.position.lerp(camPos, k); camera.lookAt(camLook); camera.updateProjectionMatrix();
}
