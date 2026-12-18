// Loading screen: the report's block layout fills in department by department as the plant loads,
// rotating tips underneath, and an "Enter the plant" gate at the end (which also unlocks audio).
import { BLOCK, DEPT } from '../world/layout';

const $ = (id: string) => document.getElementById(id)!;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

// process order: the order the departments light up in
const ORDER = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '16', '17', '18', '19'];

const TIPS: [string, string][] = [
  ['The plan', '138 good flashlights in one 7-hour shift. That sets a takt time of 182.6 s per unit.'],
  ['Product mix', 'Three variants share the line: FL-01 Basic 50%, Plus 30% and Pro 20%.'],
  ['Layout', 'The plant is a Tompkins block layout: a north band and a south band either side of a 4 m main aisle.'],
  ['Final assembly', 'Department 10 runs three stations in series, S1 → S2 → S3, at 28 s, 34 s and 26 s.'],
  ['Site traffic', 'Staff come in through Gate 1. Trucks use a one-way loop: in at Gate 2, out at Gate 3.'],
  ['Trucks', 'Inbound trucks unload at dock 1, wait in the 7-bay truck park, then backhaul finished goods from dock 2.'],
  ['Views', 'Press Tab to switch between the map, third person and first person.'],
  ['Inspect', 'Click any machine to see its state, utilisation and buffers. Alt shows info icons and the flows.'],
  ['Manager office', 'Walk up to the terminal in the office and press E to open the ERP: orders, allocations and truck bookings.'],
  ['Statistics', 'Press P during a shift for the production chart, utilisation and buffer levels.'],
  ['Driving', 'Arrive by car, then press F near a free bay to let the car park itself.'],
];

let shown = 0, target = 0, tipI = 0, tipTimer = 0, raf = 0, lit = -1;

function plan() {
  const bs = Object.entries(BLOCK);
  const x0 = Math.min(...bs.map(([, b]) => b.x0)), x1 = Math.max(...bs.map(([, b]) => b.x1));
  const y0 = Math.min(...bs.map(([, b]) => b.y0)), y1 = Math.max(...bs.map(([, b]) => b.y1));
  const P = 1.4, W = x1 - x0 + 2 * P, H = y1 - y0 + 2 * P, X = (x: number) => x - x0 + P, Y = (y: number) => y1 - y + P;
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`;
  s += `<rect class="bp-wall" x=".3" y=".3" width="${W - .6}" height="${H - .6}" rx=".4"/>`;
  s += `<line class="bp-aisle" x1="${P}" x2="${W - P}" y1="${Y(-11)}" y2="${Y(-11)}"/>`;
  for (const [c, b] of bs) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    s += `<g class="bp-blk" id="bp${c}" style="--c:${hex(DEPT[c][1])}"><rect x="${X(b.x0) + .12}" y="${Y(b.y1) + .12}" width="${w - .24}" height="${h - .24}" rx=".25"/>` +
      `<text x="${X(b.x0) + w / 2}" y="${Y(b.y1) + h / 2 + .55}">${c}</text></g>`;
  }
  s += `<text class="bp-lbl" x="${W / 2}" y="${Y(-11) + .5}">MAIN AISLE</text>`;
  return s + '</svg>';
}

export function initBoot() {
  $('bpplan').innerHTML = plan();
  showTip(0);
  const loop = (t: number) => {
    shown += (target - shown) * .08; if (target - shown < .05) shown = target;
    ($('loadfill') as HTMLElement).style.width = shown.toFixed(1) + '%';
    $('loadpct').textContent = Math.floor(shown) + '%';
    const n = Math.floor(shown / 100 * ORDER.length + 1e-6) - 1;
    while (lit < n && lit < ORDER.length - 1) { lit++; document.getElementById('bp' + ORDER[lit])?.classList.add('on'); }
    if (t - tipTimer > 5200) { tipTimer = t; showTip(++tipI); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  $('tipnext').onclick = () => { tipTimer = performance.now(); showTip(++tipI); };
}

function showTip(i: number) {
  const [h, b] = TIPS[i % TIPS.length];
  $('tiph').textContent = h; $('tipb').textContent = b;
  // no fill mode: if the animation never runs, the text simply stays visible
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    for (const id of ['tiph', 'tipb']) $(id).animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
}

/** progress 0..100, never goes backwards */
export function bootProgress(pct: number, label?: string, detail = '') {
  target = Math.max(target, Math.min(100, pct));
  if (label) $('loadtxt').textContent = label;
  $('loaddet').textContent = detail;
}

/** everything is loaded: swap the bar for the enter button; resolves when the player enters */
export function bootReady(): Promise<void> {
  bootProgress(100, 'Plant ready', '');
  setTimeout(() => { shown = 100; ORDER.forEach(c => document.getElementById('bp' + c)?.classList.add('on')); lit = ORDER.length - 1; }, 350);
  return new Promise(res => {
    const boot = $('boot');
    setTimeout(() => boot.classList.add('ready'), 500);
    let done = false;
    const go = () => {
      if (done || !boot.classList.contains('ready')) return; done = true;
      removeEventListener('keydown', key); boot.classList.add('out');
      setTimeout(() => { cancelAnimationFrame(raf); boot.classList.add('hidden'); }, 700);
      res();
    };
    const key = (e: KeyboardEvent) => { if (!e.repeat) go(); };
    $('enterBtn').onclick = go; addEventListener('keydown', key);
  });
}

export function bootError(msg: string) {
  $('boot').classList.add('err'); $('loadtxt').textContent = 'Could not start the plant'; $('loaddet').textContent = msg;
}
