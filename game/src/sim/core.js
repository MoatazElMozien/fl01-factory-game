// @ts-nocheck
// FL-01 factory simulation core v3 (no DOM). Times in seconds.
// v3: machines can be put under player control (m.manual) and started with S.start(id, ct).
const MF = 0.85 * 0.95, BF = 0.9, SHIFT = 25200, MTTR = 1200;
const NB = [['01', 8, 'Receiving'], ['02', 7, 'Raw stores'], ['04', 9, 'CNC body cell'], ['06', 7, 'Reflector forming'], ['07', 6, 'Contact stamping'], ['18', 2.5, 'Waste'], ['17', 2.5, 'Utilities'], ['16', 5, 'Toolroom'], ['19', 9, 'Welfare & admin']];
const SB = [['03', 7, 'Bought parts'], ['05', 7, 'ABS molding'], ['08', 6.2, 'PCB soldering'], ['09', 6, 'Kitting'], ['10', 6, 'Final assembly'], ['11', 4.9, 'Final test'], ['12', 5.2, 'Packing'], ['13', 7.9, 'Finished goods'], ['14', 5.8, 'Dispatch']];
const KIT = ['body', 'ring', 'head', 'button', 'refl', 'cont', 'pcba'];
const LINEQ = ['kit', 'q12', 'q23', 'q3t', 'qtp'];
const VAR = [['B', .5], ['M', .3], ['P', .2]];
const LEGS = [
  ['01', '02', .4, 's'], ['01', '03', .8, 's'], ['01', '09', .2, 's'], ['04', '01', .2, 's'],
  ['02', '04', 1, 's'], ['02', '05', .2, 's'], ['02', '06', 1, 's'], ['02', '07', .2, 's'],
  ['03', '08', 1, 's'], ['03', '09', 4, 's'], ['03', '12', 2, 's'],
  ['04', '09', 3, 'p', 'body', 49], ['05', '09', 4, 'p', 'abs', 118], ['06', '09', 3, 'p', 'refl', 51.5],
  ['07', '09', 1, 'p', 'cont', 152], ['08', '09', 3, 'p', 'pcba', 48.7],
  ['09', '10', 8, 'p', 'kits', 18.1], ['10', '11', 4, 'p', 'asm', 36.3], ['11', '12', 4, 'p', 'tested', 34.6],
  ['12', '13', 1, 'p', 'packed', 137.6], ['13', '14', .2, 'p', 'packed', 688]
];
function legGroup(a, b) {
  if (['09', '10', '11', '12', '13'].includes(a)) return 'line';
  if (b === '09' && a !== '01' && a !== '03') return 'parts';
  if (a === '03' && b === '08') return 'parts';
  return 'stores';
}
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function layout(swap) {
  const D = {}; let x = 0;
  for (const [id, w, name] of NB) { D[id] = { id, name, x, y: 0, w, h: 9, band: 'N' }; x += w; }
  x = 0;
  for (const [id, w, name] of SB) { D[id] = { id, name, x, y: 13, w, h: 11, band: 'S' }; x += w; }
  if (swap) { const a = D['03'], b = D['08'];[a.id, b.id] = [b.id, a.id];[a.name, b.name] = [b.name, a.name]; D['03'] = b; D['08'] = a; }
  for (const k in D) D[k].cx = D[k].x + D[k].w / 2;
  return D;
}
function dist(D, a, b) {
  const A = D[a], B = D[b];
  if (A.band === B.band) return Math.abs(A.cx - B.cx) + 2 * 0.70;
  return 4.5 + 4 + 5.5 + Math.abs(A.cx - B.cx);
}
function planTM(D) { return LEGS.reduce((s, l) => s + l[2] * dist(D, l[0], l[1]), 0); }
function lane(D, a, b) {
  const A = D[a], B = D[b];
  if (['09', '10', '11'].includes(a) && ['10', '11', '12'].includes(b)) return -1;
  return A.band !== B.band ? 1 : A.band === 'N' ? 0 : 2;
}

// opt: demand (per year), lathe2, swap, breakdowns, latheCt, defMult, seed, quiet
export function makeSim(opt) {
  const r = rng(opt.seed || 7), dm = opt.defMult ?? 1, brk = !!opt.breakdowns;
  const D = layout(opt.swap);
  const target = (opt.demand || 34400) / 250;
  const sc = d => Math.min(.9, d * dm);
  const starts = target / ((1 - sc(.0471)) * (1 - sc(.005)));
  const S = {
    t: 0, D, target, starts, opt, stock: {}, q: {}, credit: 0, good: 0, goodBy: { B: 0, M: 0, P: 0 }, scrap: 0, trips: 0, tm: 0,
    plan: planTM(D) * target / 137.6, tripPlan: 42.2 * target / 137.6, events: [], sched: [],
    heat: [new Float32Array(56), new Float32Array(56), new Float32Array(56)], series: [], downs: 0
  };
  for (const k of KIT) S.stock[k] = 24; S.stock.ring = S.stock.head = S.stock.button = 30;
  S.stock.b1 = 0; S.stock.b2 = 0; S.stock.fg = 0;
  for (const k of LINEQ) S.q[k] = [];
  S.fg = [];
  const mach = !brk ? MF : 0.95;
  const mk = (id, dept, name, ct, f, inp, out, scrap, n = 1, cap = 24, machine = true) => ({
    id, dept, name, ct, f, inp, out, scrap: sc(scrap), cap, machine,
    sv: Array.from({ length: n }, () => ({ rem: 0, dur: 0, busy: false, done: false, down: 0, up: brk && machine ? -Math.log(1 - r()) * MTTR * .85 / .15 : Infinity, item: null })),
    busyT: 0, downT: 0
  });
  S.M = [
    mk('lathe', '04', 'Lathe ST-25', opt.latheCt || 135, mach, null, 'b1', 0, opt.lathe2 ? 2 : 1, 12),
    mk('mill', '04', 'Mini Mill', 40, mach, 'b1', 'body', .01),
    { ...mk('press', '05', 'Injection press', 0, mach, null, null, .08), press: true, cur: 'ring' },
    mk('spin', '06', 'Spinner', 50, mach, null, 'b2', 0, 1, 10),
    mk('polish', '06', 'Polisher', 25, mach, 'b2', 'refl', .06),
    mk('cpress', '07', 'Contact press', 16, mach, null, 'cont', .0447),
    mk('pcb', '08', 'PCB bench', 55, BF, null, 'pcba', .007, 1, 24, false),
    mk('s1', '10', 'Station S1', 28, BF, 'kit', 'q12', 0, 1, 4, false),
    mk('s2', '10', 'Station S2', 34, BF, 'q12', 'q23', 0, 1, 4, false),
    mk('s3', '10', 'Station S3', 26, BF, 'q23', 'q3t', 0, 1, 4, false),
    mk('test', '11', 'Optical test', 18, BF, 'q3t', 'qtp', .0471, 1, 4, false),
    mk('pack', '12', 'Packing', 18, BF, 'qtp', 'fg', .005, 1, 1e9, false)
  ];
  const PT = { ring: 6, head: 16, button: 5 };
  const ev = e => { if (!opt.quiet) S.events.push(e); };
  S.planShift = (t0) => {
    for (const l of LEGS) if (l[3] === 's') {
      const n = Math.floor(l[2]) + (r() < l[2] % 1 ? 1 : 0);
      for (let i = 0; i < n; i++) S.sched.push({ at: t0 + (i + r()) * SHIFT / Math.max(1, n), leg: l });
    }
    S.sched.sort((a, b) => a.at - b.at);
  };
  S.planShift(0);
  const counters = {}, doneMap = {};
  const trip = (l) => {
    S.trips++; S.tm += dist(D, l[0], l[1]);
    const ln = lane(D, l[0], l[1]);
    if (ln >= 0) { const a = Math.min(D[l[0]].cx, D[l[1]].cx), b = Math.max(D[l[0]].cx, D[l[1]].cx); for (let x = Math.floor(a); x < Math.ceil(b) && x < 56; x++) S.heat[ln][x]++; }
    ev({ type: 'trip', from: l[0], to: l[1], g: legGroup(l[0], l[1]) });
  };
  const count = (key) => {
    counters[key] = (counters[key] || 0) + 1;
    for (const l of LEGS) if (l[3] === 'p' && l[4] === key) {
      const done = Math.round(counters[key] / l[5]), k2 = l[0] + l[1];
      if (done > (doneMap[k2] || 0)) { doneMap[k2] = done; trip(l); }
    }
  };
  const pickVar = () => { const u = r(); return u < .5 ? 'B' : u < .8 ? 'M' : 'P'; };
  const has = k => LINEQ.includes(k) ? S.q[k].length : S.stock[k];
  const put = (k, item) => { if (LINEQ.includes(k)) S.q[k].push(item); else if (k === 'fg') S.fg.push(item); else S.stock[k]++; };
  const take = k => LINEQ.includes(k) ? S.q[k].shift() : (S.stock[k]--, null);
  const busyN = m => m.sv.filter(s => s.busy || s.down > 0).length;
  const outFree = m => m.out === null || m.out === 'fg' || has(m.out) + busyN(m) < m.cap;
  S.has = has; S.put = put; S.take = take; S.count = count; S.ev = ev; S.pickVar = pickVar;
  // player control: start one cycle on a manual machine (consumes its input like the auto logic)
  S.start = (id, ct, item) => {
    const m = S.M.find(x => x.id === id), s = m.sv.find(v => !v.busy && !v.done && v.down <= 0);
    if (!s) return false;
    if (m.inp) { if (!(has(m.inp) > 0)) return false; const it = take(m.inp); s.item = item ?? it; } else s.item = item ?? null;
    const d = (ct ?? m.ct) / (m.manual ? 1 : m.f); s.busy = true; s.rem = d; s.dur = d; return true;
  };
  S.machine = id => S.M.find(x => x.id === id);
  S.step = () => {
    const t = S.t;
    while (S.sched.length && S.sched[0].at <= t) trip(S.sched.shift().leg);
    S.credit = Math.min(30, S.credit + S.starts / SHIFT);
    if (S.credit >= 1 && S.q.kit.length < 10 && KIT.every(k => S.stock[k] > 0)) {
      for (const k of KIT) S.stock[k]--; S.q.kit.push(pickVar()); S.credit -= 1; count('kits');
    }
    for (const m of S.M) {
      for (const s of m.sv) {
        if (s.down > 0) { s.down--; m.downT++; if (s.down <= 0) ev({ type: 'up', m: m.id }); continue; }
        if (s.busy) {
          m.busyT++; s.rem--; s.up--;
          if (s.up <= 0) { s.down = Math.max(300, -Math.log(1 - r()) * MTTR); s.up = -Math.log(1 - r()) * MTTR * .85 / .15; S.downs++; ev({ type: 'down', m: m.id }); }
          if (s.rem <= 0) { s.busy = false; s.done = true; }
        }
        if (s.done) {
          const key = m.press ? s.part : m.out;
          if (r() < m.scrap) { S.scrap++; s.done = false; s.item = null; ev({ type: 'scrap', m: m.id }); }
          else {
            put(key, s.item); s.done = false; m.made = (m.made || 0) + 1;
            if (m.id === 'mill') count('body'); if (m.press) count('abs'); if (m.id === 'polish') count('refl');
            if (m.id === 'cpress') count('cont'); if (m.id === 'pcb') count('pcba'); if (m.id === 's3') count('asm');
            if (m.id === 'test') count('tested');
            if (key === 'fg') { S.good++; S.goodBy[s.item]++; count('packed'); ev({ type: 'good', v: s.item }); }
            s.item = null;
          }
        }
        if (!s.busy && !s.done && s.down <= 0 && !m.manual) {
          let can = false, ct = m.ct;
          if (m.press) {
            const low = ['ring', 'head', 'button'].sort((a, b) => S.stock[a] - S.stock[b])[0];
            if (S.stock[low] < 30) { can = true; s.part = low; m.cur = low; ct = PT[low] + 3.4 * MF; }
          } else if (outFree(m) && (m.inp === null || has(m.inp) > 0)) { can = true; if (m.inp) s.item = take(m.inp); }
          if (can) { const d = ct / m.f * (0.9 + 0.2 * r()); s.busy = true; s.rem = d; s.dur = d; }
        }
      }
    }
    S.t++;
    if (S.t % 300 === 0) S.series.push([S.t, S.good, S.stock.body]);
    if (S.t % SHIFT === 0) S.planShift(S.t);
  };
  return S;
}
export function monteCarlo(opt, n, done, prog) {
  const out = []; let i = 0;
  const chunk = () => {
    const t0 = Date.now();
    while (i < n && Date.now() - t0 < 40) {
      const S = makeSim({ ...opt, seed: 1000 + i * 7919, quiet: true });
      for (let k = 0; k < SHIFT; k++) S.step();
      out.push({ good: S.good, lathe: (S.M[0].busyT + S.M[0].downT) / (SHIFT * S.M[0].sv.length), downs: S.downs, tm: S.tm });
      i++;
    }
    prog && prog(i / n);
    if (i < n) setTimeout(chunk, 0); else done(out, makeSim({ ...opt, quiet: true }).target);
  };
  chunk();
}

export { MF, BF, SHIFT, MTTR, KIT, LINEQ, LEGS, legGroup, rng, layout, dist, lane, planTM };
