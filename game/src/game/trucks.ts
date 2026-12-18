// Goods trucks: raw material arrives through gate 2 and backs onto dock 1 (receiving, west wall);
// finished goods leave from dock 2 (dispatch, east wall) through gate 3. Each truck follows a scripted
// route of smooth legs (forward or reversing), with wheels that spin and steer with the curve.
import * as THREE from 'three';
import { R, ROAD_Y, GATE_IN, GATE_OUT, REAR, TPARK, solids } from '../world/layout';
import { makeCar } from './car';

type Leg = { pts: [number, number][]; rev?: boolean; v: number; wait?: number };
interface Truck { g: THREE.Group; legs: Leg[]; curves: THREE.CatmullRomCurve3[]; lens: number[]; leg: number; s: number; wait: number; solid: any; label: string }
export const trucks: Truck[] = [];
/** loop events for the ERP: a truck has backed onto dock 2 / is leaving dock 2 for gate 3 */
export const truckEvents: ((kind: 'atDock2' | 'depart', truck: number) => void)[] = [];
const WX = GATE_IN.x, EX = GATE_OUT.x, RY = (REAR.y0 + REAR.y1) / 2;   // one-way loop centrelines
const EAST = ROAD_Y - 2.2, WEST = ROAD_Y + 2.2;                            // public road lanes (right-hand traffic)

/** the whole one-way loop for a truck that waits in truck-park bay `k` (Revit metres: x east, y north) */
function loop(k: number): Leg[] {
  const bx = TPARK.bx0 + k * TPARK.bw;
  return [
    { pts: [[-90, EAST], [-30, EAST], [WX - 6, EAST - .4], [WX, ROAD_Y - 7], [WX, 22], [WX, 1.5]], v: 7 },                 // in at gate 2
    { pts: [[WX, 1.5], [WX, -1.6], [WX - 2, -3.9], [-14.6, -4.45]], v: 2.6 },                                            // swing out, nose west
    { pts: [[-14.6, -4.45], [-9, -4.45], [-4.1, -4.45]], rev: true, v: 1.4, wait: 26 },                                  // back onto dock 1: unload raw material
    { pts: [[-4.1, -4.45], [-8, -5], [WX + .4, -8.5], [WX, -14], [WX, -27], [WX + 3, RY - .2], [WX + 9, RY], [bx - 10, RY], [bx - 3, RY - .7], [bx + .6, TPARK.y1 - 1], [bx + 3.4, TPARK.y1 - 6.5]], v: 4.5, wait: 18 }, // rear road into the truck park: wait for dock 2
    { pts: [[bx + 3.4, TPARK.y1 - 6.5], [bx + .8, TPARK.y1 - 2], [bx - 3, RY - .8], [bx - 7, RY]], rev: true, v: 1.6 }, // reverse out of the bay
    { pts: [[bx - 7, RY], [EX - 7, RY], [EX - 1.5, RY + 1.6], [EX, RY + 6], [EX, -17.5], [EX - 2.6, -14.9], [74, -14.6], [67, -15.6], [63.5, -18.2], [66.5, -22.4], [71, -23.2]], v: 4.5 }, // up the east road, U-turn on the apron
    { pts: [[71, -23.2], [66, -21], [61.2, -18.45], [60.2, -18.45]], rev: true, v: 1.3, wait: 30 },                      // back onto dock 2: load finished goods
    { pts: [[60.2, -18.45], [66, -18.3], [EX - 3, -16], [EX, -10], [EX, 26], [EX - .5, ROAD_Y - 6], [EX - 6, WEST - .3], [40, WEST], [-120, WEST]], v: 6 } // out at gate 3
  ];
}

function make(kind: 'truck' | 'delivery', legs: Leg[], label: string, startLeg = 0) {
  const g = makeCar(0, kind);
  const curves = legs.map(l => new THREE.CatmullRomCurve3(l.pts.map(([x, y]) => R(x, y)), false, 'centripetal'));
  const t: Truck = { g, legs, curves, lens: curves.map(c => c.getLength()), leg: startLeg, s: 0, wait: 0, solid: { x0: 0, x1: 0, z0: 0, z1: 0, tag: 'truck' }, label };
  solids.push(t.solid); trucks.push(t); return t;
}
export function buildTrucks(scene: THREE.Scene) {
  // two trucks on the same loop, half a cycle apart, each with its own waiting bay
  const a = make('delivery', loop(1), 'backhaul A'), b = make('delivery', loop(4), 'backhaul B', 4);
  scene.add(a.g, b.g);
  for (const t of trucks) place(t, 0);
}
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _t2 = new THREE.Vector3();
function place(t: Truck, dt: number) {
  const c = t.curves[t.leg], L = t.lens[t.leg], u = Math.min(1, t.s / L), leg = t.legs[t.leg];
  c.getPointAt(u, _p); c.getTangentAt(u, _t); c.getTangentAt(Math.min(1, u + .02), _t2);
  const dir = leg.rev ? -1 : 1, yaw = Math.atan2(_t.x * dir, _t.z * dir);
  const turn = Math.atan2(_t.x * _t2.z - _t.z * _t2.x, _t.x * _t2.x + _t.z * _t2.z) / Math.max(.05, L * .02);
  t.g.position.copy(_p); t.g.rotation.y = yaw;
  const g: any = t.g; g.wheels.forEach((w: THREE.Object3D, i: number) => { w.rotation.x += dir * leg.v * dt / g.wheelR; if (i < 2) w.rotation.y = THREE.MathUtils.clamp(-turn * 4 * dir, -.6, .6); });
  const h = g.length / 2 + .3; Object.assign(t.solid, { x0: _p.x - h, x1: _p.x + h, z0: _p.z - h, z1: _p.z + h });
}
/** advance the trucks (sim-speed aware: a busy shift sees more deliveries) */
export function truckStep(dt: number, simSpeed = 1, playerPos?: THREE.Vector3) {
  for (const t of trucks) {
    if (t.wait > 0) {
      t.wait -= dt * Math.min(simSpeed, 6); place(t, 0);
      if (t.wait <= 0 && t.leg === 7) for (const f of truckEvents) f('depart', trucks.indexOf(t));
      continue;
    }
    const leg = t.legs[t.leg];
    // keep 10 m behind another truck, and stop for the player walking or driving in front
    { const f = new THREE.Vector3(Math.sin(t.g.rotation.y), 0, Math.cos(t.g.rotation.y)).multiplyScalar(leg.rev ? -1 : 1);
      if (trucks.some(o => o !== t && o.g.position.distanceTo(t.g.position) < 11 && o.g.position.clone().sub(t.g.position).dot(f) > 2)) { place(t, 0); continue; } }
    if (playerPos) { const f = new THREE.Vector3(Math.sin(t.g.rotation.y), 0, Math.cos(t.g.rotation.y)).multiplyScalar(leg.rev ? -1 : 1); const ahead = t.g.position.clone().addScaledVector(f, 5); if (ahead.distanceTo(playerPos) < 3.2) { place(t, 0); continue; } }
    t.s += leg.v * dt;
    if (t.s >= t.lens[t.leg]) {
      t.s = 0; t.wait = leg.wait ?? 0; t.leg = (t.leg + 1) % t.legs.length;
      if (t.leg === 7) for (const f of truckEvents) f('atDock2', trucks.indexOf(t));
    }
    place(t, dt);
  }
}
