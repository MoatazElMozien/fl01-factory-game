// The manager's ERP terminal (admin desk AD-1): customer orders fed by the live simulation's packed output,
// and a dispatch screen that books trucks. Booked loads go out on the real trucks of the one-way loop:
// "loading" when a truck backs onto dock 2, "shipped" when it leaves for gate 3.
import { SHIFT } from '../sim/core.js';

type Var = 'B' | 'M' | 'P';
export interface Order { id: string; customer: string; city: string; v: Var; qty: number; due: number; packed: number; state: 'open' | 'ready' | 'booked' | 'loading' | 'shipped'; shippedAt?: number; truck?: number }
const VNAME: Record<Var, string> = { B: 'FL-01 Basic', M: 'FL-01 Plus', P: 'FL-01 Pro' };
const CUSTOMERS: [string, string][] = [ // fictional customers for the demo
  ['Delta Hardware Co.', 'Tanta'], ['Nile Outdoor Stores', 'Cairo'], ['Alex Marine Supply', 'Alexandria'], ['Sinai Camping Gear', 'Sharm El-Sheikh'],
  ['Red Sea Field Services', 'Hurghada'], ['Canal Safety Depot', 'Ismailia'], ['Upper Egypt Electric', 'Assiut']
];
export const CARTON = 20, TRUCK_CARTONS = 12;            // 20 units per master carton, 12 cartons per truck load
export const erp = { orders: [] as Order[], queue: [] as { ids: string[]; trucks: number }[], sel: new Set<string>(), trucks: 1, tab: 'orders' as 'orders' | 'dispatch', log: [] as string[] };

const clock = (t: number) => { const m = Math.floor(7 * 60 + t / 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/** a day's order book that roughly matches the shift plan and the 50/30/20 variant mix */
export function newOrderBook(target: number, seed = 5) {
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const mix: [Var, number][] = [['B', .5], ['M', .3], ['P', .2]];
  erp.orders = []; erp.queue = []; erp.sel.clear(); erp.log = [];
  let n = 0;
  for (const [v, share] of mix) {
    let left = Math.round(target * share / CARTON) * CARTON;
    while (left > 0) {
      const qty = Math.min(left, CARTON * (1 + Math.floor(r() * 3))); left -= qty;
      const [customer, city] = CUSTOMERS[n % CUSTOMERS.length];
      erp.orders.push({ id: `SO-${2041 + n}`, customer, city, v, qty, due: 0, packed: 0, state: 'open' }); n++;
    }
  }
  // due times spread over the shift, earliest first
  erp.orders.sort(() => r() - .5).forEach((o, i, a) => { o.due = Math.round(SHIFT * (.42 + .58 * (i + 1) / a.length) / 900) * 900; });
  erp.orders.sort((a, b) => a.due - b.due);
}

/** allocate packed units (by variant, earliest due first) and refresh states */
export function erpUpdate(S: any) {
  const pool: Record<Var, number> = { B: S.goodBy.B, M: S.goodBy.M, P: S.goodBy.P };
  for (const o of erp.orders) {
    const take = Math.min(o.qty, pool[o.v]); pool[o.v] -= take; o.packed = take;
    if (o.state === 'open' && o.packed >= o.qty) o.state = 'ready';
  }
}
/** truck events from the loop */
export function erpTruck(kind: 'atDock2' | 'depart', truck: number, t: number) {
  if (kind === 'atDock2') { // fill this truck with booked orders, oldest booking first, up to its capacity
    let room = TRUCK_CARTONS; const took: string[] = [];
    for (const job of erp.queue) for (const id of job.ids) {
      const o = erp.orders.find(q => q.id === id)!; if (o.state !== 'booked' || o.qty / CARTON > room) continue;
      o.state = 'loading'; o.truck = truck; room -= o.qty / CARTON; took.push(o.id);
    }
    if (took.length) erp.log.unshift(`${clock(t)} Truck ${truck + 1} on dock 2 · loading ${took.join(', ')}`);
  } else {
    const loading = erp.orders.filter(o => o.state === 'loading' && o.truck === truck); if (!loading.length) return;
    for (const o of loading) { o.state = 'shipped'; o.shippedAt = t; }
    erp.queue = erp.queue.filter(j => j.ids.some(id => erp.orders.find(o => o.id === id)!.state !== 'shipped'));
    erp.log.unshift(`${clock(t)} Truck ${truck + 1} left by gate 3 · ${loading.map(o => o.id).join(', ')} shipped`);
  }
}

function kpis(S: any) {
  const shipped = erp.orders.filter(o => o.state === 'shipped'), onTime = shipped.filter(o => (o.shippedAt ?? 0) <= o.due).length;
  const late = erp.orders.filter(o => o.state !== 'shipped' && S.t > o.due).length;
  return { packed: S.good, shippedUnits: shipped.reduce((a, o) => a + o.qty, 0), otif: shipped.length ? Math.round(100 * onTime / shipped.length) : 100, late, open: erp.orders.filter(o => o.state !== 'shipped').length };
}

export function erpRender(S: any): string {
  const k = kpis(S);
  const badge = (o: Order) => {
    const late = o.state !== 'shipped' && S.t > o.due;
    const [txt, cls] = o.state === 'shipped' ? [`Shipped ${clock(o.shippedAt!)}`, 'ok'] : o.state === 'loading' ? [`Loading · truck ${o.truck! + 1}`, 'go'] : o.state === 'booked' ? ['Booked · waiting for truck', 'go'] : o.state === 'ready' ? ['Ready to ship', 'ok'] : ['In production', ''];
    return `<span class="st ${late ? 'bad' : cls}">${late && o.state !== 'shipped' ? 'LATE · ' : ''}${txt}</span>`;
  };
  const head = `<div class="erp-top"><div><b>FL-01 ERP</b> · Plant manager · ${clock(S.t)}</div><button class="btn" id="erpClose">Close ✕</button></div>
    <div class="erp-kpi"><div><i>${k.packed}</i>packed today</div><div><i>${k.shippedUnits}</i>units shipped</div><div><i>${k.otif}%</i>on-time (OTIF)</div><div><i class="${k.late ? 'bad' : ''}">${k.late}</i>late orders</div><div><i>${erp.queue.length}</i>loads booked</div></div>
    <div class="erp-tabs"><button data-tab="orders" class="${erp.tab === 'orders' ? 'on' : ''}">Orders</button><button data-tab="dispatch" class="${erp.tab === 'dispatch' ? 'on' : ''}">Dispatch</button></div>`;
  if (erp.tab === 'orders') {
    return head + `<table class="erp"><tr><th>Order</th><th>Customer</th><th>Product</th><th>Qty</th><th>Packed</th><th>Due</th><th>Status</th></tr>
      ${erp.orders.map(o => `<tr><td>${o.id}</td><td>${o.customer}<small>${o.city}</small></td><td>${VNAME[o.v]}</td><td>${o.qty}</td>
      <td><div class="bar"><i style="width:${Math.round(100 * o.packed / o.qty)}%"></i></div>${o.packed}/${o.qty}</td><td>${clock(o.due)}</td><td>${badge(o)}</td></tr>`).join('')}</table>
      <p class="small">Packed units are allocated to orders by product, earliest due date first. ${CARTON} units per master carton.</p>`;
  }
  const ready = erp.orders.filter(o => o.state === 'ready');
  const selCartons = ready.filter(o => erp.sel.has(o.id)).reduce((a, o) => a + o.qty / CARTON, 0), cap = erp.trucks * TRUCK_CARTONS;
  return head + `<div class="erp-disp"><div><h3>Ready to ship</h3>
      ${ready.length ? ready.map(o => `<label class="erp-row"><input type="checkbox" data-sel="${o.id}" ${erp.sel.has(o.id) ? 'checked' : ''}> <b>${o.id}</b> ${o.customer} · ${o.qty} × ${VNAME[o.v]} <small>${o.qty / CARTON} carton${o.qty / CARTON > 1 ? 's' : ''} · due ${clock(o.due)}</small></label>`).join('') : '<p class="small">Nothing fully packed yet. Orders appear here as soon as packing completes them.</p>'}
    </div><div class="erp-trk"><h3>Trucks</h3>
      <div class="erp-trucks">${[1, 2].map(n => `<button data-trk="${n}" class="${erp.trucks === n ? 'on' : ''}">${n} truck${n > 1 ? 's' : ''}</button>`).join('')}</div>
      <p>Load: <b class="${selCartons > cap ? 'bad' : ''}">${selCartons}</b> / ${cap} cartons<br><small>${TRUCK_CARTONS} cartons per truck · trucks run the one-way loop: dock 2 → gate 3</small></p>
      <div class="bar big"><i style="width:${Math.min(100, 100 * selCartons / Math.max(1, cap))}%;${selCartons > cap ? 'background:#ff3355' : ''}"></i></div>
      <button class="btn go" id="erpBook" ${selCartons === 0 || selCartons > cap ? 'disabled' : ''}>Book dispatch</button>
      <h3>Dock log</h3><div class="erp-log">${erp.log.slice(0, 6).map(l => `<div>${l}</div>`).join('') || '<small>No truck movements yet</small>'}</div>
    </div></div>`;
}
/** wires the clicks inside the rendered screen; returns true if something changed */
export function erpClick(t: HTMLElement, S: any): boolean | 'close' {
  if (t.id === 'erpClose') return 'close';
  const tab = t.dataset.tab; if (tab) { erp.tab = tab as any; return true; }
  const trk = t.dataset.trk; if (trk) { erp.trucks = +trk; return true; }
  const sel = (t as HTMLInputElement).dataset.sel; if (sel) { (t as HTMLInputElement).checked ? erp.sel.add(sel) : erp.sel.delete(sel); return true; }
  if (t.id === 'erpBook') {
    const ids = erp.orders.filter(o => o.state === 'ready' && erp.sel.has(o.id)).map(o => o.id); if (!ids.length) return false;
    for (const o of erp.orders) if (ids.includes(o.id)) o.state = 'booked';
    erp.queue.push({ ids, trucks: erp.trucks }); erp.sel.clear();
    erp.log.unshift(`${clock(S.t)} Booked ${ids.join(', ')} on ${erp.trucks} truck${erp.trucks > 1 ? 's' : ''}`);
    return true;
  }
  return false;
}
