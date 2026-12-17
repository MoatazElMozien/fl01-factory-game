// Packer job at PK-1, op 0708 "Protect, pack and identify" (pack bench, protective insert, SKU label).
// Variants and drawing numbers from the FL-01 BOMs (FL01-ASM-B / -M / -P); 20 units per master carton
// (calculation reference). Every tested flashlight comes off the optical test (the sim's qtp queue);
// if you fall behind, the queue fills, the test booth blocks and the whole line backs up.
import * as THREE from 'three';
import type { Job, JobCtx } from './jobs';
import { setManual, life } from './life';
import { factory } from '../world/factory';
import { R } from '../world/layout';
import { pbr, solid } from '../engine/assets';

type V = 'B' | 'M' | 'P';
const VN: Record<V, string> = { B: 'Budget', M: 'Mid-range', P: 'Premium' };
const BOX: Record<V, string> = { B: 'Kraft sleeve box', M: 'White retail box', P: 'Black gift box' };
const LENS: Record<V, string> = { B: 'polycarbonate lens (02-B)', M: 'glass lens (02)', P: 'strengthened glass (02-P), anodized body 11-P' };
const PER_CARTON = 20;
type Step = 'pick' | 'box' | 'insert' | 'label' | 'carton' | 'seal';
const st = {
  ctx: null as JobCtx | null, on: false, step: 'pick' as Step, unit: null as null | { v: V; t0: number },
  box: null as V | null, label: null as V | null, cartons: { B: 0, M: 0, P: 0 } as Record<V, number>, sealNeeded: null as V | null,
  pending: 0, near: false, unitMesh: null as THREE.Object3D | null, boxMesh: null as THREE.Object3D | null, stacks: new THREE.Group(),
  cartonMeshes: {} as Record<V, THREE.Group>, fgStack: 0,
  stats: { packed: 0, right: 0, wrongBox: 0, wrongLabel: 0, wrongCarton: 0, cartons: 0, maxQueue: 0, times: [] as number[] }
};
function flashlight(v: V) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0125, .13, 20), v === 'P' ? solid(0x1d1f22, .35, .9) : solid(0xc9ced4, .3, .95));
  body.rotation.z = Math.PI / 2; g.add(body);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(.021, .014, .05, 20), solid(0x2b2e33, .5, 0)); head.rotation.z = Math.PI / 2; head.position.x = .085; g.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.019, 20), solid(v === 'B' ? 0xdde8ee : 0xeef6ff, .05, 0, { transparent: true, opacity: .7 })); lens.rotation.y = Math.PI / 2; lens.position.x = .111; g.add(lens);
  const btn = new THREE.Mesh(new THREE.BoxGeometry(.012, .006, .01), solid(0xff6a1a, .5)); btn.position.set(-.02, .013, 0); g.add(btn);
  g.traverse(o => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).castShadow = true)); return g;
}
function retailBox(v: V) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(.2, .06, .07), v === 'B' ? pbr('cardboard', .3) : solid(v === 'M' ? 0xf4f4f2 : 0x16181b, .6, 0));
  m.castShadow = true; return m;
}
function benchTop() { const b = factory.equipment['PK-1'].bb; return new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2); }
function buildCartons() {
  st.stacks.clear(); const c = factory.equipment['PK-C']?.bb ?? factory.equipment['PK-1'].bb;
  (['B', 'M', 'P'] as V[]).forEach((v, i) => {
    const g = new THREE.Group(); g.position.set(c.min.x + .2 + i * .34, c.max.y + .01, (c.min.z + c.max.z) / 2);
    const carton = new THREE.Mesh(new THREE.BoxGeometry(.32, .28, .42), pbr('cardboard', .5, { side: THREE.DoubleSide })); carton.position.y = .14; carton.castShadow = true; g.add(carton);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(.2, .08), new THREE.MeshBasicMaterial({ color: v === 'B' ? 0xd6b07a : v === 'M' ? 0xffffff : 0x222222 })); tag.position.set(0, .2, .211); g.add(tag);
    st.cartonMeshes[v] = g; st.stacks.add(g);
  });
  st.ctx!.scene.add(st.stacks);
}
function addFG() {
  const f = factory.equipment['FG-1']?.bb; if (!f || st.fgStack >= 18) return;
  const k = st.fgStack++, m = new THREE.Mesh(new THREE.BoxGeometry(.4, .3, .32), pbr('cardboard', .5)); m.castShadow = true;
  m.position.set(f.min.x + .3 + (k % 6) * .42, f.min.y + .45 + Math.floor(k / 6) * .62, (f.min.z + f.max.z) / 2); st.stacks.add(m);
}
function queue() { return life.S.q.qtp as V[]; }

addEventListener('keydown', e => {
  if (!st.on || !st.near || e.repeat) return;
  const map: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2 };
  if (e.code in map) choose((['B', 'M', 'P'] as V[])[map[e.code]]);
  if (e.code === 'Space') { e.preventDefault(); act(); }
});

function act() {
  if (st.step === 'pick') {
    const q = queue(); if (q.length <= st.pending) return st.ctx!.toast('No tested flashlight waiting yet');
    st.unit = { v: q[st.pending], t0: life.S.t }; st.step = 'box';
    st.unitMesh = flashlight(st.unit.v); st.unitMesh.position.copy(benchTop()).add(new THREE.Vector3(-.15, .02, 0)); st.ctx!.scene.add(st.unitMesh);
  } else if (st.step === 'insert') { st.step = 'label'; if (st.unitMesh) st.unitMesh.visible = false; }
  else if (st.step === 'seal' && st.sealNeeded) {
    const v = st.sealNeeded; st.cartons[v] = 0; st.sealNeeded = null;
    const cg = st.cartonMeshes[v]; while (cg && cg.children.length > 2) cg.remove(cg.children[2]); st.stats.cartons++; addFG(); st.step = st.unit ? 'carton' : 'pick';
    st.ctx!.toast(`Master carton FL01-ASM-${v} sealed, labelled and sent to finished goods`, 'ok');
  }
}
function choose(v: V) {
  if (st.step === 'box') { st.box = v; st.step = 'insert'; st.boxMesh = retailBox(v); st.boxMesh.position.copy(benchTop()).add(new THREE.Vector3(.12, .03, 0)); st.ctx!.scene.add(st.boxMesh); }
  else if (st.step === 'label') { st.label = v; st.step = 'carton'; }
  else if (st.step === 'carton') {
    if (st.cartons[v] >= PER_CARTON) { st.sealNeeded = v; st.step = 'seal'; return st.ctx!.toast('That master carton is full: seal it first (Space)', 'bad'); }
    const u = st.unit!; st.cartons[v]++;
    const okBox = st.box === u.v, okLabel = st.label === u.v, okCarton = v === u.v;
    st.stats.packed++; st.stats.times.push(life.S.t - u.t0);
    if (!okBox) st.stats.wrongBox++; if (!okLabel) st.stats.wrongLabel++; if (!okCarton) st.stats.wrongCarton++;
    if (okBox && okLabel && okCarton) st.stats.right++;
    else st.ctx!.toast(`Mispack: a ${VN[u.v]} unit went out with ${!okBox ? 'the wrong box' : !okLabel ? 'the wrong SKU label' : 'the wrong master carton'}`, 'bad');
    st.pending++;                       // the sim's pack station releases it to finished goods
    if (st.boxMesh) { st.ctx!.scene.remove(st.boxMesh); st.boxMesh = null; } if (st.unitMesh) { st.ctx!.scene.remove(st.unitMesh); st.unitMesh = null; }
    const cg = st.cartonMeshes[v]; if (cg) { const b = retailBox(v); b.scale.setScalar(.7); const n = st.cartons[v] - 1; b.position.set(-.08 + (n % 2) * .16, .06 + Math.floor(n / 2) % 5 * .045, -.12 + Math.floor(n / 10) * .2); cg.add(b); }
    st.unit = null; st.box = null; st.label = null;
    if (st.cartons[v] >= PER_CARTON) { st.sealNeeded = v; st.step = 'seal'; st.ctx!.toast(`Master carton FL01-ASM-${v} is full (20): seal it (Space)`); }
    else st.step = 'pick';
  }
}

export const packerJob: Job = {
  id: 'packer', title: 'Packer', ready: true, speed: 20,
  blurb: 'Pack every tested flashlight at PK-1 (op 0708): right box for the variant, protective insert, SKU label FL01-ASM-B/M/P, 20 per master carton.',
  chips: ['PK-1', 'Op 0708'],
  start(ctx) {
    st.ctx = ctx; st.on = true;
    Object.assign(st, { step: 'pick', unit: null, box: null, label: null, cartons: { B: 0, M: 0, P: 0 }, sealNeeded: null, pending: 0, fgStack: 0 });
    st.stats = { packed: 0, right: 0, wrongBox: 0, wrongLabel: 0, wrongCarton: 0, cartons: 0, maxQueue: 0, times: [] };
    setManual(['pack']); buildCartons();
    ctx.player.pos.copy(R(38.4, -18.2)); ctx.player.yaw = Math.PI; ctx.setView('third');
    ctx.hint('At PK-1: <kbd>Space</kbd> pick / fit / seal · <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> choose Budget / Mid-range / Premium · <kbd>Tab</kbd> view');
    ctx.toast('Tested flashlights arrive from the optical test. Keep up with the line!', '', 5000);
    ctx.panel.classList.remove('hidden');
  },
  stop() {
    st.on = false; setManual([]);
    for (const m of [st.unitMesh, st.boxMesh]) if (m) st.ctx?.scene.remove(m);
    st.ctx?.scene.remove(st.stacks); st.ctx?.panel.classList.add('hidden'); (window as any).promptMsg?.('');
  },
  interact() { if (st.near) act(); },
  update() {
    if (!st.on || !life.S) return;
    const S = life.S, b = factory.equipment['PK-1'].bb, p = st.ctx!.player.pos;
    const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
    st.near = Math.hypot(p.x - cx, p.z - cz) < 1.5 || st.ctx!.player.view === 'map' && Math.hypot(p.x - cx, p.z - cz) < 4;
    // hand finished units to the sim's pack station, which releases them to finished goods
    const m = S.machine('pack');
    while (st.pending > 0 && !m.sv[0].busy && !m.sv[0].done && S.has('qtp') > 0) { S.start('pack', 2); st.pending--; break; }
    st.stats.maxQueue = Math.max(st.stats.maxQueue, queue().length);
    (window as any).promptMsg(st.near ? '' : 'Go to the pack bench PK-1');
    render();
  },
  score() { const s = st.stats; if (!s.packed) return 0; return Math.max(0, Math.round(100 * s.right / s.packed) - Math.max(0, s.maxQueue - 3) * 4); },
  report() {
    const s = st.stats, avg = s.times.length ? s.times.reduce((a, b) => a + b, 0) / s.times.length : 0;
    return `<h2 style="margin-top:14px">Your pack bench</h2><dl class="kv">
      <dt>Flashlights packed</dt><dd>${s.packed}</dd><dt>Packed right first time</dt><dd>${s.right} (${s.packed ? Math.round(100 * s.right / s.packed) : 0}%)</dd>
      <dt>Wrong box / label / carton</dt><dd>${s.wrongBox} / ${s.wrongLabel} / ${s.wrongCarton}</dd><dt>Master cartons shipped</dt><dd>${s.cartons}</dd>
      <dt>Average time per unit</dt><dd>${avg.toFixed(0)} s shop time (op 0708 estimate 18 s)</dd><dt>Longest queue from test</dt><dd>${s.maxQueue}</dd></dl>`;
  }
};

let last = '';
function render() {
  const q = queue(), u = st.unit, S = life.S;
  const opt = (label: (v: V) => string) => (['B', 'M', 'P'] as V[]).map((v, i) => `<button class="btn" data-v="${v}">${label(v)} <kbd>${i + 1}</kbd></button>`).join('');
  const steps: [Step, string][] = [['pick', 'Pick'], ['box', 'Box'], ['insert', 'Insert'], ['label', 'SKU label'], ['carton', 'Master carton']];
  const flow = steps.map(([k, t]) => `<span class="pstep ${st.step === k ? 'on' : ''}">${t}</span>`).join('<span class="arr">›</span>');
  let body = '', keys = '';
  if (st.step === 'pick') { body = q.length > st.pending ? `Next unit off the optical test: <b>${q.length - st.pending} waiting</b>` : 'Waiting for the next tested flashlight…'; keys = `<button class="btn go" id="pAct">Pick up the next unit <kbd>Space</kbd></button>`; }
  else if (st.step === 'box') { body = `Unit: <b>FL-01 ${VN[u!.v]}</b> · ${LENS[u!.v]}. Which retail box?`; keys = opt(v => BOX[v]); }
  else if (st.step === 'insert') { body = `Fit the protective insert and seat the flashlight in the ${BOX[st.box!].toLowerCase()}.`; keys = `<button class="btn go" id="pAct">Fit insert and close <kbd>Space</kbd></button>`; }
  else if (st.step === 'label') { body = 'Print and apply the SKU label:'; keys = opt(v => `FL01-ASM-${v}`); }
  else if (st.step === 'carton') { body = 'Place it in the master carton on the trolley:'; keys = opt(v => `Carton ${v} · ${st.cartons[v]}/20`); }
  else if (st.step === 'seal') { body = `Master carton FL01-ASM-${st.sealNeeded} is full.`; keys = `<button class="btn go" id="pAct">Seal and label the carton <kbd>Space</kbd></button>`; }
  const qcls = q.length >= 4 ? 'r' : q.length >= 2 ? 'y' : 'g';
  const html = `<div class="hmi"><div class="scr"><div class="ttl">PK-1 · MANUAL PACK & LABEL · OP 0708</div><div class="flow">${flow}</div>
    <div class="big">${body}</div>
    <div class="grid"><div><small>Queue from test</small><b class="${qcls}">${q.length}${q.length >= 4 ? ' · LINE BLOCKING' : ''}</b></div><div><small>Packed this shift</small><b>${st.stats.packed}</b></div><div><small>Right first time</small><b>${st.stats.packed ? Math.round(100 * st.stats.right / st.stats.packed) : 100}%</b></div></div></div>
    <div class="keys">${keys}</div></div>`;
  if (html === last) return; last = html;
  const panel = st.ctx!.panel; panel.innerHTML = html;
  panel.querySelector('#pAct')?.addEventListener('click', act);
  panel.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => choose((b as HTMLElement).dataset.v as V)));
}
