// Jobs the player can do during a shift. Each job takes over one or more simulated machines
// (life.setManual) and drives them from its own mini-game, built from the project's route sheets.
import type * as THREE from 'three';
import { setManual } from './life';
import { cncJob } from './cnc';
import { packerJob } from './packer';

export interface JobCtx { life: any; player: any; toast: (m: string, k?: any, ms?: number) => void; hint: (h: string) => void; panel: HTMLElement; setView: (v: any) => void; scene: THREE.Scene }
export interface Job {
  id: string; title: string; blurb: string; chips: string[]; ready: boolean; speed: number;
  start(ctx: JobCtx): void; stop(): void; update?(dt: number): void; interact?(): void; report?(): string;
  swi?: { title: string; steps: [string, string][]; keys: string; goal: string }; score?(): number;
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
jobs.cnc = cncJob;
jobs.packer = packerJob;
jobs.assembler = {
  id: 'assembler', title: 'Assembler', ready: false, speed: 20,
  blurb: 'Build flashlights at S1–S3 from the variant kits at the 182.6 s takt.', chips: ['AS-1', 'Ops 0108–0508'], start() {}, stop() {}
};
jobs.handler = {
  id: 'handler', title: 'Material handler', ready: false, speed: 20,
  blurb: 'Make the from-to chart trips with the cart and keep the kanban supermarkets full.', chips: ['Aisle 15', '42 trips/shift'], start() {}, stop() {}
};

// Standard work instructions shown before each job (op numbers from the FL-01 route sheets)
jobs.cnc.swi = {
  title: 'CN-1 / CN-2 · Flashlight body 11 and 11-P',
  steps: [['0101', 'Bar stock: keep the bar feeder loaded. Fetch a bundle from rack RS-1 (raw stores) when it runs low.'],
    ['0201', 'Turning on CN-1: pick the program for the current order (O01101 body 11, O01102 body 11-P) and press Cycle Start. The feeder keeps it cycling.'],
    ['', 'Tool care: the insert wears every part and the diameter drifts up. Change it before the checks drift out, or it will break.'],
    ['0401', 'Milling on CN-2: clamp each turned body and mill the switch slot.'],
    ['0501–0601', 'Deburr and check at CN-3/CN-4: measure every body and accept it to kitting or reject it.']],
  keys: '<kbd>E</kbd> use · <kbd>C</kbd> cycle start / feed hold · <kbd>1</kbd> <kbd>2</kbd> program · <kbd>I</kbd> insert · <kbd>F</kbd> accept · <kbd>X</kbd> reject',
  goal: 'Keep kitting supplied with good bodies so the line makes its 138 flashlights. Bad bodies that get through hurt your score.'
};
jobs.packer.swi = {
  title: 'PK-1 · Final assembly and packout, op 0708',
  steps: [['', 'Pick the next tested flashlight from the optical test.'],
    ['0708', 'Choose the retail box for its variant: kraft for Budget, white for Mid-range, black gift box for Premium.'],
    ['0708', 'Fit the protective insert, print the SKU label (FL01-ASM-B / -M / -P) and put it in the matching master carton.'],
    ['', 'Seal each master carton at 20 units; it goes to finished goods.']],
  keys: '<kbd>Space</kbd> pick / fit / seal · <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> Budget / Mid-range / Premium',
  goal: 'Keep the queue from the test booth short: when it reaches 4, the test booth stops and the whole line backs up.'
};
jobs.supervisor.swi = {
  title: 'Shift supervisor',
  steps: [['', 'Walk the floor or use the map. Click any machine to see its state, utilization and buffers.'], ['', 'Watch the beacons: green working, amber waiting, red breakdown.'], ['', 'Check the cart trips against the from-to chart plan (42 per shift).']],
  keys: '<kbd>Tab</kbd> view · <kbd>Alt</kbd> info icons · speed buttons in the top bar', goal: 'See whether the plan makes 138 good units this shift.'
};
