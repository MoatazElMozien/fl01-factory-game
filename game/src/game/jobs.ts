// Jobs the player can do during a shift. Each job takes over one or more simulated machines
// (life.setManual) and drives them from its own mini-game, built from the project's route sheets.
import type * as THREE from 'three';
import { setManual } from './life';

export interface JobCtx { life: any; player: any; toast: (m: string, k?: any, ms?: number) => void; hint: (h: string) => void; panel: HTMLElement; setView: (v: any) => void; scene: THREE.Scene }
export interface Job {
  id: string; title: string; blurb: string; chips: string[]; ready: boolean; speed: number;
  start(ctx: JobCtx): void; stop(): void; update?(dt: number): void; interact?(): void; report?(): string;
}
export const jobs: Record<string, Job> = {};

// ---- Shift supervisor: everyone else works, you walk the floor and watch the plan
jobs.supervisor = {
  id: 'supervisor', title: 'Shift supervisor', ready: true, speed: 20,
  blurb: 'Walk the floor, watch every station and the from-to traffic, and see whether the shift makes its 138 units.',
  chips: ['Whole plant', 'No machine'],
  start(c) { setManual([]); c.hint('<kbd>WASD</kbd> move · <kbd>Tab</kbd> change view · click a machine · <kbd>Alt</kbd> info icons · <kbd>Esc</kbd> menu'); },
  stop() {},
  report() { return '<p>Supervisor shift: the plant ran on the simulation alone. Try the operator jobs to run a machine yourself.</p>'; }
};
jobs.cnc = {
  id: 'cnc', title: 'CNC operator', ready: false, speed: 20,
  blurb: 'Run CN-1 (Haas ST-25 lathe) and CN-2 (Mini Mill) from the body route sheet: load bar, pick the program, cycle, measure, change inserts.',
  chips: ['CN-1 · CN-2', 'Route 0101–0601'],
  start() {}, stop() {}
};
jobs.packer = {
  id: 'packer', title: 'Packer', ready: false, speed: 20,
  blurb: 'Pack every tested flashlight at PK-1: right box and insert for the variant, SKU label, 20 per master carton (op 0708).',
  chips: ['PK-1', 'Op 0708'],
  start() {}, stop() {}
};
jobs.assembler = {
  id: 'assembler', title: 'Assembler', ready: false, speed: 20,
  blurb: 'Build flashlights at S1–S3 from the variant kits at the 182.6 s takt.', chips: ['AS-1', 'Ops 0108–0508'], start() {}, stop() {}
};
jobs.handler = {
  id: 'handler', title: 'Material handler', ready: false, speed: 20,
  blurb: 'Make the from-to chart trips with the cart and keep the kanban supermarkets full.', chips: ['Aisle 15', '42 trips/shift'], start() {}, stop() {}
};
