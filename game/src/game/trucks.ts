// Goods trucks: raw material arrives through gate 2 and backs onto dock 1 (receiving, west wall);
// finished goods leave from dock 2 (dispatch, east wall) through gate 3. Each truck follows a scripted
// route of smooth legs (forward or reversing), with wheels that spin and steer with the curve.
import * as THREE from 'three';
import { R, ROAD_Y, GATE_IN, GATE_OUT, solids } from '../world/layout';
import { makeCar } from './car';

type Leg = { pts: [number, number][]; rev?: boolean; v: number; wait?: number };
interface Truck { g: THREE.Group; legs: Leg[]; curves: THREE.CatmullRomCurve3[]; lens: number[]; leg: number; s: number; wait: number; solid: any; label: string }
export const trucks: Truck[] = [];
const IN_S = GATE_IN.x - 1.65, IN_N = GATE_IN.x + 1.65;     // southbound / northbound lanes on the raw-material road
const OUT_S = GATE_OUT.x - 1.65, OUT_N = GATE_OUT.x + 1.65; // same on the dispatch road
const EAST = ROAD_Y - 2.2, WEST = ROAD_Y + 2.2;             // public road lanes

// route keyframes in Revit metres (x east, y north)
const INBOUND: Leg[] = [
  { pts: [[-90, EAST], [-30, EAST], [-17, EAST - .4], [IN_S - .3, ROAD_Y - 7], [IN_S, 22], [IN_S, 2]], v: 7 },
  { pts: [[IN_S, 2], [IN_S, -1.5], [IN_S - 1.8, -3.9], [-14.6, -4.45]], v: 2.6 },            // swing right, nose west
  { pts: [[-14.6, -4.45], [-9, -4.45], [-4.1, -4.45]], rev: true, v: 1.4, wait: 26 },        // back onto dock 1, unload
  { pts: [[-4.1, -4.45], [-8, -4.4], [IN_N - .6, -2.2], [IN_N, 2], [IN_N, 26], [IN_N + .5, ROAD_Y - 6], [-3, WEST - .2], [30, WEST], [120, WEST]], v: 6 },
];
const OUTBOUND: Leg[] = [
  { pts: [[160, WEST], [100, WEST], [OUT_S + 6, WEST - .3], [OUT_S + .3, ROAD_Y - 7], [OUT_S, 22], [OUT_S, -11]], v: 7 },
  { pts: [[OUT_S, -11], [OUT_S - 2, -14.6], [74, -15.2], [67, -15.6], [63.5, -18.2], [66.5, -22.4], [71, -23.2]], v: 2.8 }, // U-turn on the apron, nose east
  { pts: [[71, -23.2], [66, -21], [61.2, -18.45], [60.2, -18.45]], rev: true, v: 1.3, wait: 30 },   // back onto dock 2, load
  { pts: [[60.2, -18.45], [66, -18.3], [OUT_N - 1.5, -16], [OUT_N, -11], [OUT_N, 26], [OUT_N - .5, ROAD_Y - 6], [OUT_N - 6, EAST + .2], [40, EAST], [-120, EAST]], v: 6 },
];

function make(kind: 'truck' | 'delivery', legs: Leg[], label: string, startLeg = 0) {
  const g = makeCar(0, kind);
  const curves = legs.map(l => new THREE.CatmullRomCurve3(l.pts.map(([x, y]) => R(x, y)), false, 'centripetal'));
  const t: Truck = { g, legs, curves, lens: curves.map(c => c.getLength()), leg: startLeg, s: 0, wait: 0, solid: { x0: 0, x1: 0, z0: 0, z1: 0, tag: 'truck' }, label };
  solids.push(t.solid); trucks.push(t); return t;
}
export function buildTrucks(scene: THREE.Scene) {
  const a = make('delivery', INBOUND, 'raw material'), b = make('delivery', OUTBOUND, 'finished goods', 2);
  b.s = 0; scene.add(a.g, b.g);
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
    if (t.wait > 0) { t.wait -= dt * Math.min(simSpeed, 6); place(t, 0); continue; }
    const leg = t.legs[t.leg];
    // stop for the player walking or driving in front
    if (playerPos) { const f = new THREE.Vector3(Math.sin(t.g.rotation.y), 0, Math.cos(t.g.rotation.y)).multiplyScalar(leg.rev ? -1 : 1); const ahead = t.g.position.clone().addScaledVector(f, 5); if (ahead.distanceTo(playerPos) < 3.2) { place(t, 0); continue; } }
    t.s += leg.v * dt;
    if (t.s >= t.lens[t.leg]) { t.s = 0; t.wait = leg.wait ?? 0; t.leg = (t.leg + 1) % t.legs.length; }
    place(t, dt);
  }
}
