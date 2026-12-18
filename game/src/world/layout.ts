// Shared site and factory data (Revit coordinates: x east, y north, metres, origin at the building's NW corner).
// three.js is y-up, so Revit (x, y, z) -> three (x, z, -y).
import * as THREE from 'three';
export const R = (x: number, y: number, z = 0) => new THREE.Vector3(x, z, -y);
export const fromThree = (v: THREE.Vector3) => ({ x: v.x, y: -v.z });

export const DEPT: Record<string, [string, number]> = {
  '01': ['Receiving', 0x5b8fd6], '02': ['Raw stores', 0x7d8ba0], '03': ['Bought parts', 0x7d8ba0],
  '04': ['CNC body cell', 0x3d7cf0], '05': ['ABS molding', 0xf2843a], '06': ['Reflector forming', 0xa071f5],
  '07': ['Contact stamping', 0xf0be3c], '08': ['PCB soldering', 0x1fb5a5], '09': ['Kitting', 0x52bd62],
  '10': ['Final assembly', 0x3faa55], '11': ['Final test', 0xf25a6e], '12': ['Packing', 0xc4955a],
  '13': ['Finished goods', 0xb3874f], '14': ['Dispatch', 0xa27442], '16': ['Toolroom', 0x8a8f99],
  '17': ['Utilities', 0x6f7a8c], '18': ['Waste', 0x7c8b5a], '19': ['Welfare & admin', 0xe28bb0]
};
export const PREFIX_DEPT: Record<string, string> = { RC: '01', RS: '02', BP: '03', CN: '04', MO: '05', RF: '06', ST: '07', EL: '08', KT: '09', AS: '10', QA: '11', PK: '12', FG: '13', DS: '14', TL: '16', UT: '17', WS: '18', WF: '19', LK: '19', WA: '19', WB: '19', FA: '19', AD: '19', SC: '19' };
// Tompkins block layout from the report: north band y 0..-9, aisle -9..-13, south band -13..-24
const NBAND: [string, number][] = [['01', 8], ['02', 7], ['04', 9], ['06', 7], ['07', 6], ['18', 2.5], ['17', 2.5], ['16', 5], ['19', 9]];
const SBAND: [string, number][] = [['03', 7], ['05', 7], ['08', 6.2], ['09', 6], ['10', 6], ['11', 4.9], ['12', 5.2], ['13', 7.9], ['14', 5.8]];
export interface Block { x0: number; x1: number; y0: number; y1: number; band: 'N' | 'S' }
export const BLOCK: Record<string, Block> = {};
{ let x = 0; for (const [c, w] of NBAND) { BLOCK[c] = { x0: x, x1: x + w, y0: -9, y1: 0, band: 'N' }; x += w; } }
{ let x = 0; for (const [c, w] of SBAND) { BLOCK[c] = { x0: x, x1: x + w, y0: -24, y1: -13, band: 'S' }; x += w; } }

export const SITE = { x0: -22, x1: 92, y0: -54, y1: 31 };
export const ROAD_Y = 38, GATE_X = 68.7;
/** three separate gates on the north fence: staff cars, raw material in, finished goods out */
export const GATE_IN = { x: -10.75, half: 3.25 };   // gate 2: raw-material trucks -> dock 1 (receiving, west wall)
export const GATE_OUT = { x: 82.25, half: 3.25 };   // gate 3: finished-goods trucks <- dock 2 (dispatch, east wall)
/** one-way truck loop: gate 2 -> dock 1 -> rear road -> truck park -> dock 2 -> gate 3 */
export const REAR = { y0: -35.5, y1: -29.5 };          // rear road behind the factory (eastbound)
export const TPARK = { x0: 8, x1: 50, y0: -46, y1: -35.5, bays: 7, bx0: 14, bw: 4.4 }; // truck park, 60-degree nose-in bays
export const PARK = { x0: 60, x1: 77.4, y0: 8, y1: 23.75 };
export const PLAZA = { x0: 54.4, x1: 59.3, y0: 1.5, y1: 7 };
export const SECPAD = { x0: 56.3, x1: 58.7, y0: -2.8, y1: -0.3 };
export const STAFF_DOOR = { x: 52.68, y: 0 };

export function deptAt(x: number, y: number): { code: string | null; name: string } | null {
  if (x < 0 || x > 56 || y > 0 || y < -24) return null;
  if (y < -9 && y > -13) return { code: null, name: 'Main aisle (4 m)' };
  for (const [code, b] of Object.entries(BLOCK)) if (x >= b.x0 && x < b.x1 && y >= b.y0 && y <= b.y1) return { code, name: DEPT[code][0] };
  return null;
}

// deterministic random
export function rng(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------------- colliders shared by the walker and the car (three-space x/z boxes)
export interface Solid { x0: number; x1: number; z0: number; z1: number; tag: string; off?: boolean }
export const solids: Solid[] = [];
export const trees: { x: number; z: number; r: number }[] = [];
export const wallMeshes: THREE.Mesh[] = [];
export function addSolid(rx0: number, ry0: number, rx1: number, ry1: number, tag = '') {
  const a = R(rx0, ry0), b = R(rx1, ry1);
  const s: Solid = { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), tag };
  solids.push(s); return s;
}
