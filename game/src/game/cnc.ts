// CNC operator job, built from the FL-01 route sheet for the flashlight body (part 11 / 11-P):
//   0101 verify stock (bar rack RS-1)       0201 bar-feed turn on CN-1 (Haas ST-25 + bar feeder)
//   0401 mill switch slot on CN-2 (Mini Mill) 0501 deburr + 0601 check (CN-3 / CN-4 benches)
// The lathe runs by itself once started (it is bar-fed), so the operator's work is keeping it running:
// bars, the right program for the order, insert wear (the diameter drifts), alarms, loading the mill
// by hand and inspecting every body before it goes to kitting.
// Dimensions are illustrative: the report does not give body tolerances.
import * as THREE from 'three';
import type { Job, JobCtx } from './jobs';
import { setManual, life } from './life';
import { factory } from '../world/factory';
import { R } from '../world/layout';
import { keys } from './player';
import { cue } from '../engine/audio';

type Prog = 'STD' | 'PREM';
interface Part { need: Prog; prog: Prog; od: number; slot: number; n: number }
const NOM = { STD: 25.00, PREM: 24.94 } as const;     // premium leaves 0.06 mm for the hard-anodize build-up (illustrative)
const TOL = 0.04, SLOT_NOM = 6.00, SLOT_TOL = 0.08;
const BARS_MAX = 6, PER_BAR = 8, LATHE_CT = 135, MILL_CT = 40, INSERT_CHANGE = 150;

const st = {
  ctx: null as JobCtx | null, on: false,
  prog: 'STD' as Prog, auto: false, bars: 4, barParts: PER_BAR, wear: 12, broken: false, changing: 0,
  orders: [] as { v: Prog; n: number; done: number }[], latheOut: [] as Part[], inMill: null as Part | null, tray: [] as Part[],
  inspect: null as Part | null, carrying: false, bundle: null as THREE.Object3D | null,
  latheMade: 0, millMade: 0, near: '' as string, partNo: 0, alarm: '' as string,
  stats: { made: 0, accepted: 0, rejectedBad: 0, rejectedGood: 0, escapes: 0, inserts: 0, bars: 0, wrongProg: 0, barOut: 0, broken: 0 },
  trend: [] as { od: number; ok: boolean }[]
};
function rnd() { return Math.random(); }
function gauss() { return (rnd() + rnd() + rnd() - 1.5) * .8; }
function makeOrders() {
  // work orders follow the variant mix (50 / 30 / 20): budget + mid-range share body 11, premium needs 11-P
  st.orders = [];
  for (let i = 0; i < 12; i++) { st.orders.push({ v: 'STD', n: 12 + Math.floor(rnd() * 6), done: 0 }); st.orders.push({ v: 'PREM', n: 3 + Math.floor(rnd() * 3), done: 0 }); }
}
const order = () => st.orders.find(o => o.done < o.n) || st.orders[st.orders.length - 1];
function eqDist(code: string) {
  const e = factory.equipment[code]; if (!e) return 99; const p = st.ctx!.player.pos, b = e.bb;
  const cx = Math.max(b.min.x, Math.min(p.x, b.max.x)), cz = Math.max(b.min.z, Math.min(p.z, b.max.z));
  return Math.hypot(p.x - cx, p.z - cz);
}
function lathe() { return life.S.machine('lathe'); }
function mill() { return life.S.machine('mill'); }
function statusOf(m: any) { const s = m.sv[0]; return s.down > 0 ? 'down' : s.busy ? 'run' : 'idle'; }
function bundleMesh() {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: .9, roughness: .3 });
  for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, 1.6, 10), mat); c.rotation.z = Math.PI / 2; c.position.set(0, (i % 3) * .04, Math.floor(i / 3) * .04); c.castShadow = true; g.add(c); }
  g.position.set(0, 1.0, .35); return g;
}

addEventListener('keydown', e => {
  if (!st.on || !st.ctx || e.repeat) return;
  const click = (id: string) => (st.ctx!.panel.querySelector('#' + id) as HTMLButtonElement | null)?.click();
  if (st.near === 'CN-3' || st.near === 'CN-4') { if (e.code === 'KeyF') click('accept'); if (e.code === 'KeyX') click('reject'); return; }
  if (e.code === 'KeyC') click('cycle'); if (e.code === 'Digit1') click('pSTD'); if (e.code === 'Digit2') click('pPREM'); if (e.code === 'KeyI') click('insert');
});
export const cncJob: Job = {
  id: 'cnc', title: 'CNC operator', ready: true, speed: 20,
  blurb: 'Run CN-1 (Haas ST-25 + bar feeder) and CN-2 (Mini Mill): bars, programs, insert wear, alarms, then deburr and check every body before kitting.',
  chips: ['CN-1 · CN-2', 'Route 0101–0601'],
  start(ctx) {
    st.ctx = ctx; st.on = true;
    Object.assign(st, { prog: 'STD', auto: false, bars: 4, barParts: PER_BAR, wear: 12, broken: false, changing: 0, latheOut: [], inMill: null, tray: [], inspect: null, carrying: false, latheMade: 0, millMade: 0, partNo: 0, alarm: '', trend: [] });
    st.stats = { made: 0, accepted: 0, rejectedBad: 0, rejectedGood: 0, escapes: 0, inserts: 0, bars: 0, wrongProg: 0, barOut: 0, broken: 0 };
    makeOrders();
    setManual(['lathe', 'mill']);
    const S = life.S; S.stock.m1 = 0; mill().out = 'm1'; mill().scrap = 0; lathe().scrap = 0; mill().cap = 6;
    ctx.player.pos.copy(R(18.6, -10.2)); ctx.player.yaw = Math.PI; ctx.setView('third');
    ctx.hint('<kbd>WASD</kbd> move · <kbd>E</kbd> use the machine in front of you · <kbd>Tab</kbd> change view');
    ctx.toast('Your cell: CN-1 lathe, CN-2 mill, CN-3/CN-4 deburr & check. Start the lathe!', '', 6000);
    st.ctx.panel.classList.remove('hidden');
  },
  stop() {
    st.on = false; setManual([]);
    if (life.S) { mill().out = 'body'; }
    if (st.bundle) { st.bundle.parent?.remove(st.bundle); st.bundle = null; }
    st.ctx?.panel.classList.add('hidden'); (window as any).promptMsg?.('');
  },
  interact() {
    const S = life.S;
    if (st.near === 'RS-1') {
      if (st.carrying) return;
      st.carrying = true; st.bundle = bundleMesh(); st.ctx!.player.person.root.add(st.bundle);
      st.ctx!.toast('Picked a bundle of 6061 bars (op 0101: lot checked)');
    } else if (st.near === 'CN-1' && st.carrying) {
      st.carrying = false; st.bundle?.parent?.remove(st.bundle); st.bundle = null;
      st.stats.bars += BARS_MAX - st.bars; st.bars = BARS_MAX; if (st.alarm === 'BAR FEED EMPTY') st.alarm = '';
      st.ctx!.toast('Bar feeder loaded: 6 bars', 'ok');
    } else if (st.near === 'CN-2') {
      const m = mill();
      if (statusOf(m) !== 'idle' || m.sv[0].done) return st.ctx!.toast('Mill is busy');
      if (!st.latheOut.length || !(S.has('b1') > 0)) return st.ctx!.toast('No turned body waiting from the lathe');
      if (S.stock.m1 >= 6) return st.ctx!.toast('Check tray is full: deburr and check first', 'bad');
      st.inMill = st.latheOut.shift()!; S.start('mill', MILL_CT); st.ctx!.toast('Body clamped · milling switch slot (op 0401)');
    } else if (st.near === 'CN-3' || st.near === 'CN-4') {
      if (!st.inspect && st.tray.length) st.inspect = st.tray.shift()!;
      else if (!st.tray.length && !st.inspect) st.ctx!.toast('Nothing to check yet');
    }
  },
  update(dt) {
    if (!st.on || !life.S) return;
    const S = life.S, L = lathe(), M = mill(), ctx = st.ctx!;
    // which station am I at?
    const stations: [string, number][] = [['CN-1', 1.4], ['CN-2', 1.4], ['CN-3', 1.2], ['CN-4', 1.2], ['RS-1', 1.4]];
    st.near = '';
    for (const [c, r] of stations) if (eqDist(c) < r) { st.near = c; break; }
    // completions, counted from the machines' own part counters (robust at any frame rate)
    while (st.latheMade < (L.made || 0)) {
      st.latheMade++;
      const o = order(), wrong = st.prog !== o.v;
      const od = NOM[st.prog] + st.wear * .0009 + gauss() * .006;
      st.latheOut.push({ need: o.v, prog: st.prog, od, slot: SLOT_NOM, n: ++st.partNo });
      o.done++; st.stats.made++; if (wrong) st.stats.wrongProg++;
      st.wear += 1.1 + rnd() * .6; st.barParts--;
      if (st.barParts <= 0) { st.bars--; st.barParts = PER_BAR; }
      if (st.wear >= 100 && !st.broken) { st.broken = true; st.auto = false; st.alarm = 'TOOL BROKEN · change insert'; st.stats.broken++; cue('alarm'); ctx.toast('⚠ CN-1: insert broke! Change it before restarting', 'bad', 5000); }
    }
    while (st.millMade < (M.made || 0)) {
      st.millMade++;
      const p = st.inMill || st.latheOut.shift() || { need: 'STD', prog: 'STD', od: NOM.STD, slot: SLOT_NOM, n: ++st.partNo } as Part;
      p.slot = SLOT_NOM + gauss() * .03; st.tray.push(p); st.inMill = null;
    }
    // insert change in progress (counted as planned downtime on the lathe)
    if (st.changing > 0) { st.changing -= dt * life.speed; if (st.changing <= 0) { st.wear = 0; st.broken = false; st.alarm = ''; st.stats.inserts++; ctx.toast('New insert fitted, offsets reset', 'ok'); } }
    // the bar-fed lathe keeps cycling in AUTO until something stops it
    if (st.auto && !L.sv[0].busy && !L.sv[0].done && L.sv[0].down <= 0 && st.changing <= 0) {
      if (st.bars <= 0) { st.auto = false; st.alarm = 'BAR FEED EMPTY'; st.stats.barOut++; cue('alarm'); ctx.toast('⚠ CN-1: bar feeder empty. Fetch bars from RS-1', 'bad', 5000); }
      else if (S.has('b1') >= 12) { /* out-chute full: waits for you to unload into the mill */ }
      else S.start('lathe', LATHE_CT);
    }
    if (L.sv[0].down > 0 && st.changing <= 0 && !st.alarm.startsWith('SERVO')) st.alarm = 'SERVO ALARM · maintenance called';
    if (L.sv[0].down <= 0 && st.alarm.startsWith('SERVO')) st.alarm = '';
    // prompts
    const prompt = (window as any).promptMsg;
    if (st.near === 'RS-1') prompt(st.carrying ? 'Carrying bars · take them to CN-1' : '<kbd>E</kbd> pick up a bundle of bars');
    else if (st.near === 'CN-1') prompt(st.carrying ? '<kbd>E</kbd> load the bar feeder' : 'Lathe control panel below');
    else if (st.near === 'CN-2') prompt(statusOf(M) === 'idle' ? (st.latheOut.length ? '<kbd>E</kbd> clamp the next body and mill it' : 'Waiting for turned bodies') : 'Milling…');
    else if (st.near === 'CN-3' || st.near === 'CN-4') prompt(st.inspect ? 'Measure and decide below' : st.tray.length ? `<kbd>E</kbd> deburr and check the next body (${st.tray.length} waiting)` : 'No bodies to check');
    else prompt(st.carrying ? 'Carrying bars → CN-1' : '');
    if (keys.KeyR && st.near === 'CN-1') { /* reserved */ }
    renderPanel();
  },
  score() { const s = st.stats; if (!s.made) return 0; return Math.max(0, 100 - 12 * s.escapes - 4 * s.rejectedGood - 6 * s.wrongProg - 10 * s.broken - 5 * s.barOut); },
  report() {
    const s = st.stats;
    return `<h2 style="margin-top:14px">Your CNC cell</h2><dl class="kv">
      <dt>Bodies turned</dt><dd>${s.made}</dd><dt>Accepted to kitting</dt><dd>${s.accepted}</dd>
      <dt>Bad bodies caught</dt><dd>${s.rejectedBad}</dd><dt>Good bodies scrapped</dt><dd>${s.rejectedGood}</dd>
      <dt>Bad bodies let through</dt><dd>${s.escapes}</dd><dt>Wrong-program bodies</dt><dd>${s.wrongProg}</dd>
      <dt>Inserts changed / broken</dt><dd>${s.inserts} / ${s.broken}</dd><dt>Bar feeder ran empty</dt><dd>${s.barOut}×</dd></dl>`;
  }
};

// ------------------------------------------------------------------ panels
let lastHtml = '';
function bar(v: number, max: number, col: string) { return `<div class="prog"><i style="width:${Math.max(0, Math.min(100, 100 * v / max))}%;background:${col}"></i></div>`; }
function renderPanel() {
  const S = life.S, L = lathe(), M = mill(), o = order();
  let html = '';
  const ls = L.sv[0], lp = ls.busy && ls.dur ? 100 * (1 - ls.rem / ls.dur) : 0;
  const near = st.near;
  if (near === 'CN-3' || near === 'CN-4') {
    const p = st.inspect;
    html = `<div class="hmi"><div class="scr"><div class="ttl">CN-3/4 · DEBURR & CHECK (ops 0501, 0601)</div>`;
    if (p) {
      const nom = NOM[p.need], dev = p.od - nom, ok = Math.abs(dev) <= TOL && Math.abs(p.slot - SLOT_NOM) <= SLOT_TOL;
      (p as any).ok = ok;
      html += `<div class="big">Body #${p.n} · order <b>${p.need === 'PREM' ? '11-P premium' : '11 standard'}</b></div>
        <div class="meas"><span>Ø outer (mic)</span><b>${p.od.toFixed(3)} mm</b><small>nominal ${nom.toFixed(2)} ± ${TOL.toFixed(2)}</small></div>
        <div class="meas"><span>Switch slot (gauge)</span><b>${p.slot.toFixed(2)} mm</b><small>nominal ${SLOT_NOM.toFixed(2)} ± ${SLOT_TOL.toFixed(2)}</small></div>
        <div class="note">Dimensions are illustrative (the report gives no body tolerances).</div></div>
        <div class="keys"><button class="btn go" id="accept">✔ Accept → kitting <kbd>F</kbd></button><button class="btn" id="reject">✖ Reject → scrap <kbd>X</kbd></button></div>`;
    } else html += `<div class="big">${st.tray.length} bodies waiting · press <kbd>E</kbd></div></div>`;
    html += `</div>`;
  } else {
    const stLathe = st.changing > 0 ? 'CHANGING INSERT' : ls.down > 0 ? 'ALARM' : ls.busy ? 'RUNNING' : st.auto ? 'WAITING' : 'IDLE';
    const odHist = st.trend.slice(-14).map(t => `<i class="${t.ok ? 'g' : 'r'}" style="height:${Math.max(6, Math.min(40, 20 + (t.od) * 300))}px"></i>`).join('');
    html = `<div class="hmi"><div class="scr"><div class="ttl">CN-1 · HAAS ST-25 + BAR FEEDER · ${st.prog === 'STD' ? 'O01101 BODY 11' : 'O01102 BODY 11-P'}</div>
      <div class="grid">
        <div><small>Status</small><b class="${stLathe === 'RUNNING' ? 'g' : stLathe === 'ALARM' || st.alarm ? 'r' : 'y'}">${stLathe}</b></div>
        <div><small>Order now</small><b>${o.v === 'PREM' ? '11-P premium' : '11 standard'} ${o.done}/${o.n}</b></div>
        <div><small>Bar feeder</small><b>${st.bars} bars · ${st.bars ? st.barParts : 0} parts in bar</b></div>
        <div><small>Insert wear</small><b class="${st.wear > 70 ? 'r' : st.wear > 50 ? 'y' : 'g'}">${st.wear.toFixed(0)}%</b></div>
        <div><small>Out-chute → mill</small><b>${S.has('b1')}</b></div>
        <div><small>Kitting body stock</small><b class="${S.stock.body < 6 ? 'r' : ''}">${S.stock.body}</b></div>
      </div>
      ${bar(lp, 100, 'var(--ok)')}
      ${st.alarm ? `<div class="alarm">⚠ ${st.alarm}</div>` : ''}
      <div class="trend"><small>Checked Ø trend</small><div>${odHist || '<span class="small">no checks yet</span>'}</div></div></div>
      <div class="keys">
        <button class="btn go" id="cycle" ${st.broken || st.changing > 0 ? 'disabled' : ''}>${st.auto ? '■ FEED HOLD' : '▶ CYCLE START'} <kbd>C</kbd></button>
        <button class="btn" id="pSTD" ${st.prog === 'STD' ? 'data-on="1"' : ''}>O01101 · 11 <kbd>1</kbd></button>
        <button class="btn" id="pPREM" ${st.prog === 'PREM' ? 'data-on="1"' : ''}>O01102 · 11-P <kbd>2</kbd></button>
        <button class="btn" id="insert" ${ls.busy || st.changing > 0 ? 'disabled' : ''}>Change insert <kbd>I</kbd></button>
      </div></div>
      <div class="mill small">CN-2 mini mill: <b>${M.sv[0].down > 0 ? 'ALARM' : M.sv[0].busy ? 'milling' : 'idle'}</b> · check tray ${st.tray.length}/6 ${st.near === 'CN-1' ? '' : '· walk to CN-1 to use the lathe panel'}</div>`;
  }
  if (html !== lastHtml) {
    lastHtml = html; st.ctx!.panel.innerHTML = html;
    const $ = (id: string) => st.ctx!.panel.querySelector('#' + id) as HTMLButtonElement | null;
    const atLathe = () => st.near === 'CN-1' || (st.ctx!.player.view === 'map');
    $('cycle') && ($('cycle')!.onclick = () => { if (!atLathe()) return st.ctx!.toast('Go to CN-1 to use its panel'); st.auto = !st.auto; if (st.auto && st.alarm === 'BAR FEED EMPTY' && st.bars > 0) st.alarm = ''; });
    $('pSTD') && ($('pSTD')!.onclick = () => setProg('STD'));
    $('pPREM') && ($('pPREM')!.onclick = () => setProg('PREM'));
    $('insert') && ($('insert')!.onclick = () => { if (!atLathe()) return st.ctx!.toast('Go to CN-1'); if (lathe().sv[0].busy) return; st.auto = false; st.changing = INSERT_CHANGE; lathe().sv[0].down = INSERT_CHANGE; st.ctx!.toast('Changing the turning insert…'); });
    $('accept') && ($('accept')!.onclick = () => decide(true));
    $('reject') && ($('reject')!.onclick = () => decide(false));
  }
}
function setProg(p: Prog) {
  if (st.near !== 'CN-1' && st.ctx!.player.view !== 'map') return st.ctx!.toast('Go to CN-1 to change the program');
  if (lathe().sv[0].busy) return st.ctx!.toast('Feed hold first: the program can only change between cycles', 'bad');
  st.prog = p; st.ctx!.toast(`Program ${p === 'STD' ? 'O01101 (body 11)' : 'O01102 (body 11-P, anodize allowance)'} loaded`);
}
function decide(accept: boolean) {
  const p = st.inspect as any; if (!p) return; const S = life.S;
  S.stock.m1 = Math.max(0, S.stock.m1 - 1);
  st.trend.push({ od: p.od - NOM[p.need], ok: p.ok });
  if (accept) { S.stock.body++; st.stats.accepted++; if (!p.ok) { st.stats.escapes++; st.ctx!.toast('That body was out of tolerance · it will fail at assembly', 'bad'); } }
  else { S.scrap++; if (p.ok) { st.stats.rejectedGood++; st.ctx!.toast('That body was actually good', 'bad'); } else { st.stats.rejectedBad++; st.ctx!.toast('Good catch · out-of-tolerance body scrapped', 'ok'); } }
  st.inspect = st.tray.length ? st.tray.shift()! : null;
}
export { st as cncState };
