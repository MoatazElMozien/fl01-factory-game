// Guided tour for presentations: camera keyframes through the site and the departments, each with a
// caption taken from the FL-01 report. Plays by itself (about 8 s a stop) or step with the arrow keys.
import * as THREE from 'three';
import { R } from '../world/layout';

export interface Stop { t: string; d: string; cam: [number, number, number]; at: [number, number, number]; roof?: boolean; flows?: boolean; stats?: boolean }
export const STOPS: Stop[] = [
  { t: 'FL-01 flashlight factory', d: 'One-shift plant for three variants (Budget, Mid-range, Premium): 138 good units a shift, takt 182.6 s. The model is the team\'s Revit model at true scale.', cam: [110, 60, 70], at: [30, -10, 0], roof: true },
  { t: 'Staff arrival', d: 'Main gate, then the 60° double-loaded car park: 11 marked spaces plus an accessible bay, 300.91 m². A protected walk leads past security to the north staff entrance.', cam: [84, 30, 18], at: [60, 10, 0], roof: true },
  { t: 'Hybrid layout', d: 'Process departments in the north band, the product line in the south band, joined by one 4 m main aisle. Building shell 56 × 24 m.', cam: [28, -44, 40], at: [28, -11, 0] },
  { t: 'Receiving and raw stores', d: 'Bar, sheet and resin come in at the west dock (01) and go into raw stores (02), right next to the CNC cell that uses them.', cam: [-6, -12, 10], at: [9, -4, 0] },
  { t: 'CNC body cell (04)', d: 'Haas ST-25 with bar feeder turns the body in 135 s, the Haas Mini Mill mills the switch slot in 40 s. The lathe is the plant\'s bottleneck, loaded above 90%.', cam: [14, -12, 5], at: [18.5, -3.5, .8] },
  { t: 'ABS molding (05)', d: 'Shibaura EC50SXIII injection press with dryer and mold controller makes the retaining ring, head housing and push button.', cam: [4, -11, 5], at: [10.5, -17, .8] },
  { t: 'Reflector forming and contacts (06, 07)', d: 'Hoston spinner and Creusen polisher make the reflector; the HARSLE J23-10T press blanks and forms the brass contact plate.', cam: [26, -12, 6], at: [31, -3, .8] },
  { t: 'Kitting and final assembly (09, 10)', d: 'Variant kits feed one shared assembly bench with three stations S1, S2 and S3 (28, 34 and 26 s), paced by the 182.6 s takt.', cam: [20, -11.5, 4.5], at: [27, -18, .8] },
  { t: 'Test, pack and dispatch (11 to 14)', d: 'Optical test, manual pack and label (20 units per master carton), finished goods racks and the east dispatch dock.', cam: [33, -11, 5], at: [43, -19, .8] },
  { t: 'Welfare and admin (19/20)', d: '81 m² support block: dining for 15 (with an accessible place), 16 lockers, two WCs, first aid, admin office.', cam: [44, -5, 9], at: [51.5, -4.5, 0] },
  { t: 'Material flow', d: 'The from-to chart drawn on the floor: about 42 cart trips a shift, about 568 trip-metres, all on the 4 m aisle.', cam: [28, -46, 34], at: [28, -11, 0], flows: true },
  { t: 'The shift, live', d: 'Every machine, worker and cart here is driven by the project\'s simulation. The chart shows good units against the plan.', cam: [28, -46, 34], at: [28, -11, 0], flows: true, stats: true }
];
export const tour = { on: false, i: 0, t: 0, dur: 9, auto: true, from: { p: new THREE.Vector3(), a: new THREE.Vector3() }, look: new THREE.Vector3() };
const ease = (x: number) => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
export function startTour(camera: THREE.Camera) { tour.on = true; tour.i = 0; tour.t = 0; tour.from.p.copy(camera.position); tour.from.a.copy(R(30, -10, 0)); tour.look.copy(tour.from.a); }
export function goStop(i: number, camera: THREE.Camera) {
  tour.i = (i + STOPS.length) % STOPS.length; tour.t = 0; tour.from.p.copy(camera.position); tour.from.a.copy(tour.look);
}
/** move the camera; returns the current stop */
export function tourStep(dt: number, camera: THREE.PerspectiveCamera) {
  const s = STOPS[tour.i];
  tour.t += dt;
  const k = ease(Math.min(1, tour.t / 3.2));
  const p = R(...s.cam), a = R(...s.at);
  // gentle drift once arrived so the shot stays alive
  const drift = Math.max(0, tour.t - 3.2) * .25;
  p.add(new THREE.Vector3(Math.sin(drift * .6) * .8, 0, Math.cos(drift * .6) * .8 - .8));
  camera.position.lerpVectors(tour.from.p, p, k); tour.look.lerpVectors(tour.from.a, a, k);
  camera.fov = 45; camera.lookAt(tour.look); camera.updateProjectionMatrix();
  if (tour.auto && tour.t > tour.dur) goStop(tour.i + 1, camera);
  return s;
}
