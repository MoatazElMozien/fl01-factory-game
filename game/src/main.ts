import * as THREE from 'three';
import { Renderer, Quality } from './engine/render';
import { loadHDR, onProgress, setAniso } from './engine/assets';
import { initBoot, bootProgress, bootReady, bootError } from './ui/boot';
import { initApp } from './ui/app';
import { avatarPane, mountAvatar, unmountAvatar, hasSavedLook, displayName } from './ui/avatar';
import { buildSite, site } from './world/site';
import { buildFactory, factory, setRoofVisible, Equip } from './world/factory';
import { loadPeople } from './world/people';
import { R, DEPT, BLOCK, SITE, ROAD_Y, GATE_X, GATE_IN, GATE_OUT, REAR, TPARK, PARK, PLAZA, fromThree, deptAt } from './world/layout';
import { life, buildLife, lifeStep, newShift, opState, STATIONS, STATE_TXT, BEACON } from './game/life';
import { player, initPlayer, applyLook, updatePlayer, bindLook, requestLook, setView, keys, View } from './game/player';
import { SHIFT } from './sim/core.js';
import { jobs, Job } from './game/jobs';
import { initAudio, ambience, cue, toggleMute, audio } from './engine/audio';
import { buildFlows, updateFlows } from './game/flows';
import { tour, startTour, tourStep, goStop, STOPS } from './game/tour';
import { car, loadVehicles, buildCars, trafficStep, driveStep, startDriving, placeOnRoad, leaveCar } from './game/car';
import { buildTrucks, truckStep, trucks, truckEvents } from './game/trucks';
import { erp, newOrderBook, erpUpdate, erpRender, erpClick, erpTruck } from './game/erp';

const $ = (id: string) => document.getElementById(id)!;
const canvas = $('c') as HTMLCanvasElement;
const R3 = new Renderer(canvas);
const { scene, camera } = R3;
setAniso(R3.renderer.capabilities.getMaxAnisotropy());
const SUN_DIR = R(-40, 50, 70).normalize();
// sun path over the shift (Alexandria, mid-December): low in the south-east at 07:00, highest near 12:00
// Indoors the sky stops lighting everything evenly: the roof shades the sun, the sky fill drops and the
// LED panel field (one soft, near-vertical light) takes over, so machines get contact
// shadows and the hall has contrast instead of a flat, washed-out look.
const hemi = new THREE.HemisphereLight(0xe4eefa, 0x6b665e, 0.55);
const ceil = new THREE.DirectionalLight(0xf3f6ff, 0);
let inMix = 0;
function interiorLight(inside: boolean, dt: number) {
  inMix += ((inside ? 1 : 0) - inMix) * Math.min(1, dt * 3);
  scene.environmentIntensity = .85 - .45 * inMix;
  hemi.intensity = .55 - .3 * inMix;
  ceil.intensity = 3.0 * inMix; ceil.visible = inMix > .01;
  R3.sun.intensity = 2.6 - 2.3 * inMix;
  for (const r of factory.roof) r.castShadow = inMix > .5;
}
function sunAt(simT: number) {
  const hour = 7 + simT / 3600, a = (hour - 12) / 6 * Math.PI / 2;         // -ve morning, +ve afternoon
  const elev = Math.max(.18, Math.cos(a) * .62), az = a * .9;              // radians
  // Revit frame: x east, y north. Sun is south, swinging east -> west through the day
  const dx = Math.sin(az), dy = -Math.cos(az);
  return R(dx * Math.cos(elev), dy * Math.cos(elev), Math.sin(elev)).normalize();
}

// ---------------------------------------------------------------- boot
initBoot();
onProgress((d, t, label) => bootProgress(t ? 85 * d / t : 0, label === 'Revit model' ? 'Loading the Revit model' : 'Loading ' + label.toLowerCase(), t > 1e5 ? `${(d / 1048576).toFixed(1)} / ${(t / 1048576).toFixed(1)} MB` : ''));
const game = { mode: 'menu' as 'menu' | 'sandbox' | 'shift' | 'tour', job: null as Job | null, alt: false, selected: null as Equip | null, hover: null as Equip | null, t: 0, arriving: false, byCar: false };
const tick = () => new Promise(r => setTimeout(r, 30));  // let the loading screen paint between heavy build steps

async function boot() {
  // sky: HDR for lighting + reflections, JPG for what you see
  const [hdr] = await Promise.all([loadHDR('hausdorf_clear_sky_1k', 2063616), loadPeople()]);
  const pm = new THREE.PMREMGenerator(R3.renderer);
  scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = .85; hdr.dispose();
  const bg = await new THREE.TextureLoader().loadAsync('assets/env/hausdorf_clear_sky_bg.jpg');
  bg.mapping = THREE.EquirectangularReflectionMapping; bg.colorSpace = THREE.SRGBColorSpace;
  scene.background = bg; scene.backgroundIntensity = 1; scene.backgroundRotation.y = 1.1; scene.environmentRotation.y = 1.1;
  scene.fog = new THREE.Fog(0xc9dcea, 220, 700);
  scene.add(hemi);
  ceil.position.copy(R(30, -11, 0)).add(new THREE.Vector3(.9, 6.2, .6)); ceil.target.position.copy(R(30, -11, 0)); scene.add(ceil, ceil.target);
  bootProgress(30, 'Laying out the site'); await tick();
  scene.add(buildSite()); await loadVehicles(); buildCars(scene); buildTrucks(scene);
  await buildFactory(scene);
  bootProgress(88, 'Placing the equipment'); await tick();
  buildLife(scene); life.camera = camera; newShift({ seed: 11 }); buildFlows(scene);
  bootProgress(94, 'Clocking in the workers'); await tick();
  initPlayer(scene); bindLook(canvas);
  setRoofVisible(true);
  showMenu(); $('menu').classList.add('hidden');
  requestAnimationFrame(loop);
  // warm-up: compile shaders behind the loading screen so the first frame of the menu doesn't hitch
  bootProgress(97, 'Warming up the renderer'); await tick();
  try { R3.renderer.compile(scene, camera); } catch { /* optional */ }
  (window as any).GAME = { erp, openERP, trucks, car, lights: { ceil, hemi }, R, game, life, player, factory, R3, setView, startSandbox, startShift, keys, tour };
  initApp();
  await bootReady();
  initAudio(camera);
  $('menu').classList.remove('hidden');
}
boot().catch(e => { bootError(e.message); console.error(e); (window as any).BOOTERR = String(e); });

// ---------------------------------------------------------------- menu
/** set when the worker pane was opened on the way to clocking in */
let afterAvatar: (() => void) | null = null;
const panes: Record<string, () => string> = {
  avatar: () => avatarPane(afterAvatar ? 'Save and clock in' : 'Save'),
  shift: () => `<div class="panel"><h2>Start a shift</h2><p>One 7-hour shift of the FL-01 plan (138 good flashlights, takt 182.6 s) compressed into about 20 minutes. Pick your job. Everyone else is run by the plant's simulation.</p>
    <div class="jobs">${Object.values(jobs).map(j => `<div class="job ${j.ready ? '' : 'locked'}" data-job="${j.id}"><b>${j.title}</b><small>${j.blurb}</small><div class="meta">${j.chips.map(c => `<span class="chip">${c}</span>`).join('')}${j.ready ? '' : '<span class="chip soon">In development</span>'}</div></div>`).join('')}</div>
    <div class="row"><button class="btn go" id="goShift" disabled>Clock in</button><button class="btn" id="goAvatar" title="Your worker">☺ ${displayName()}</button><label class="small" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="byCar" ${game.byCar ? 'checked' : ''}> Arrive by car</label><span class="small" style="color:var(--mut)" id="jobnote">Choose a job</span></div></div>`,
  sandbox: () => `<div class="panel"><h2>Sandbox</h2><p>No goals, no clock pressure. Walk the plant, switch between the map and walking views, change the simulation speed and click any machine to see what it is doing.</p><div class="row"><button class="btn go" id="goSandbox">Enter the factory</button><button class="btn" id="goDrive">🚗 Drive in from the road</button></div></div>`,
  tour: () => `<div class="panel"><h2>Guided tour</h2><p>A camera tour of the plant with the report's numbers on screen, made for presenting. It moves on by itself every few seconds, or step through it yourself.</p>
    <p class="small"><kbd>→</kbd> next · <kbd>←</kbd> back · <kbd>Space</kbd> pause or play · <kbd>Esc</kbd> leave</p><div class="row"><button class="btn go" id="goTour">Start the tour</button></div></div>`,
  howto: () => `<div class="panel"><h2>How to play</h2><dl class="kv">
    <dt>Move</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · <kbd>Shift</kbd> run</dd>
    <dt>Views</dt><dd><kbd>Tab</kbd> map → third person → first person</dd>
    <dt>Map view</dt><dd>Mouse wheel zooms · click a machine to inspect it · <kbd>Alt</kbd> shows info icons and the from-to flows</dd>
    <dt>Walking</dt><dd>Click the view to look with the mouse (right-drag also works) · <kbd>Esc</kbd> frees the mouse</dd>
    <dt>Interact</dt><dd><kbd>E</kbd> when a prompt appears</dd>
    <dt>Time</dt><dd>Pause, 1×, 10×, 60× in the top bar</dd>
    <dt>Statistics</dt><dd><kbd>P</kbd> production chart, utilization and buffers</dd>
    <dt>Beacons</dt><dd><span class="st-busy">● working</span> · <span class="st-idle">● waiting</span> · <span class="st-down">● breakdown</span></dd></dl></div>`,
  settings: () => `<div class="panel"><h2>Settings</h2><dl class="kv">
    <dt>Graphics</dt><dd><select id="qSel"><option value="high">High (ambient occlusion, bloom)</option><option value="medium">Medium (bloom)</option><option value="low">Low (fastest)</option></select></dd>
    <dt>Sound</dt><dd><button class="btn" id="sndBtn">${audio.muted ? 'Sound is off' : 'Sound is on'}</button> <kbd>M</kbd></dd></dl>
    <p>Set Low on older laptops or a projector PC if the picture stutters.</p></div>`,
  credits: () => `<div class="panel"><h2>Credits</h2><p><b>Factory design:</b> FL-01 team (Mazen Mohamed, Eyad Mohamed, Doha Tamer, Lara Farahat, Moataz) · IME 411 Facilities Planning, E-JUST.</p>
    <p><b>Model:</b> the team's Revit model, exported at true scale. <b>Plant numbers:</b> the project report (takt, cycle times, from-to chart, route sheets, BOM).</p>
    <p><b>Textures and skies:</b> Poly Haven and ambientCG (CC0). <b>Worker rig:</b> three.js example character (Mixamo rig). <b>Engine:</b> three.js.</p></div>`
};
function showMenu(pane = 'shift') {
  if (game.mode === 'tour') endTour();
  promptMsg(''); if (statsOpen) toggleStats(); if (erpOpen) closeERP();
  if (car.driving) { car.driving = false; for (const r of car.rings) r.visible = false; }
  game.mode = 'menu'; game.arriving = false; $('menu').classList.remove('hidden'); $('hud').classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  openPane(pane);
}
function openPane(p: string) {
  unmountAvatar(); if (p !== 'avatar') afterAvatar = null;
  $('menupane').innerHTML = panes[p]();
  document.querySelectorAll('#mainnav button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.act === p));
  if (p === 'tour') $('goTour').onclick = () => beginTour();
  if (p === 'sandbox') { $('goSandbox').onclick = () => startSandbox(); $('goDrive').onclick = () => startSandbox(true); }
  if (p === 'settings') { const s = $('qSel') as HTMLSelectElement; s.value = R3.quality; s.onchange = () => R3.setQuality(s.value as Quality); $('sndBtn').onclick = () => { initAudio(camera); $('sndBtn').textContent = toggleMute() ? 'Sound is off' : 'Sound is on'; }; }
  if (p === 'shift') {
    let pick: string | null = null;
    document.querySelectorAll('.job').forEach(el => (el as HTMLElement).onclick = () => {
      const id = (el as HTMLElement).dataset.job!; if (!jobs[id].ready) return;
      pick = id; document.querySelectorAll('.job').forEach(x => x.classList.toggle('sel', x === el));
      ($('goShift') as HTMLButtonElement).disabled = false; $('jobnote').textContent = jobs[id].title;
    });
    ($('byCar') as HTMLInputElement).onchange = e => { game.byCar = (e.target as HTMLInputElement).checked; };
    $('goAvatar').onclick = () => openPane('avatar');
    // the first time, the worker screen comes before the shift
    $('goShift').onclick = () => { if (!pick) return; const id = pick; if (hasSavedLook()) startShift(id); else { afterAvatar = () => startShift(id); openPane('avatar'); } };
  }
  if (p === 'avatar') mountAvatar(() => {
    applyLook(); const go = afterAvatar; afterAvatar = null;
    if (go) go(); else { toast(`Saved · ${displayName()}`); openPane('shift'); }
  });
}
document.querySelectorAll('#mainnav button').forEach(b => (b as HTMLElement).onclick = () => openPane((b as HTMLElement).dataset.act!));

function enterGame() {
  // a clean slate for every mode: no stale prompt, statistics window or ERP from the previous one
  promptMsg(''); if (statsOpen) toggleStats(); if (erpOpen) closeERP();
  if (car.driving) { car.driving = false; car.assist = null; for (const r of car.rings) r.visible = false; player.person && (player.person.root.visible = true); }
  unmountAvatar(); $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  setView('map'); life.paused = false;
}
function beginTour() {
  game.mode = 'tour'; stopJob(); newShift({ seed: 9 }); enterGame(); setSpeed(10);
  $('topbar').querySelectorAll('.seg').forEach((el, i) => (el as HTMLElement).style.display = i === 1 ? '' : 'none');
  $('mini').style.display = 'none'; $('where').style.display = 'none'; $('hint').innerHTML = '<kbd>→</kbd> next · <kbd>←</kbd> back · <kbd>Space</kbd> pause/play · <kbd>Esc</kbd> leave the tour';
  startTour(camera); $('caption').classList.remove('hidden');
}
function endTour() {
  $('topbar').querySelectorAll('.seg').forEach(el => (el as HTMLElement).style.display = ''); $('mini').style.display = ''; $('where').style.display = '';
  $('caption').classList.add('hidden'); tour.on = false; if (statsOpen) toggleStats();
}
function arriveByCar() {
  placeOnRoad(); startDriving(); game.arriving = true; life.paused = true;
  toast('Drive east along the road and turn right at the MAIN GATE ➜', '', 5000);
}
function startSandbox(drive = false) {
  game.mode = 'sandbox'; stopJob(); newShift(); enterGame(); setSpeed(10);
  if (drive) arriveByCar();
  hint('<kbd>WASD</kbd> move · <kbd>Tab</kbd> change view · wheel zoom · click a machine · <kbd>Alt</kbd> info icons · <kbd>Esc</kbd> menu');
  toast('Sandbox · the shift runs on its own. Explore!');
}
function startShift(id: string) {
  game.mode = 'shift'; stopJob(); newShift(); enterGame(); setSpeed(jobs[id].speed);
  game.job = jobs[id]; game.job.start({ life, player, toast, hint, panel: $('job'), setView, scene });
  const w = jobs[id].swi;
  if (w) {
    life.paused = true;
    $('modalbox').innerHTML = `<h2>Work instructions</h2><p style="margin:0 0 10px"><b style="color:var(--ink)">${w.title}</b></p>
      <ol class="swi">${w.steps.map(([op, t]) => `<li>${op ? `<span class="chip">${op}</span> ` : ''}${t}</li>`).join('')}</ol>
      <p><b style="color:var(--acc2)">Goal:</b> ${w.goal}</p><p class="small">${w.keys}</p>
      <div class="row"><button class="btn go" id="swiGo">Clock in and start</button></div>`;
    $('modal').classList.remove('hidden');
    $('swiGo').onclick = () => { $('modal').classList.add('hidden'); life.paused = life.speed === 0; if (game.byCar) arriveByCar(); else toast(`${displayName()} clocked in as ${jobs[id].title}`); };
  }
}
function stopJob() { if (game.job) { game.job.stop(); game.job = null; } $('job').classList.add('hidden'); }

// ---------------------------------------------------------------- HUD
function setSpeed(s: number) {
  life.speed = s; life.paused = s === 0;
  document.querySelectorAll('#speeds button').forEach(b => b.classList.toggle('on', +(b as HTMLElement).dataset.s! === s));
}
document.querySelectorAll('#speeds button').forEach(b => (b as HTMLElement).onclick = () => setSpeed(+(b as HTMLElement).dataset.s!));
document.querySelectorAll('#views button').forEach(b => (b as HTMLElement).onclick = () => { setView((b as HTMLElement).dataset.v as View); });
$('altBtn').onclick = () => { game.alt = !game.alt; };
$('statsBtn').onclick = () => toggleStats();
$('menuBtn').onclick = () => showMenu('shift');
addEventListener('keydown', e => {
  if (game.mode === 'menu') return;
  if (game.mode === 'tour') {
    if (e.code === 'ArrowRight') goStop(tour.i + 1, camera); if (e.code === 'ArrowLeft') goStop(tour.i - 1, camera);
    if (e.code === 'Space') { e.preventDefault(); tour.auto = !tour.auto; toast(tour.auto ? 'Tour playing' : 'Tour paused (arrows to step)'); }
    if (e.code === 'Escape') showMenu('tour'); return;
  }
  if (e.code === 'Tab') { e.preventDefault(); setView(player.view === 'map' ? 'third' : player.view === 'third' ? 'first' : 'map'); }
  if (e.code === 'AltLeft' || e.code === 'AltRight') { e.preventDefault(); game.alt = !game.alt; }
  if (e.code === 'Escape' && !document.pointerLockElement) showMenu('shift');
  if (e.code === 'KeyE' && !car.driving && nearTerminal()) { openERP(); return; }
  if (e.code === 'KeyE') { if (car.driving) { if (leaveCar()) { setView('third'); toast(car.parked ? 'Walk to the STAFF ENTRANCE by the flags and security post' : 'Out of the car'); } } else game.job?.interact?.(); }
  if (e.code === 'KeyM') toast(toggleMute() ? 'Sound off (M)' : 'Sound on (M)');
  if (e.code === 'KeyP') toggleStats();
});
// audio needs a user gesture: start it on the first click or key, and click sounds on buttons
const unlock = () => { initAudio(camera); };
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) cue('click'); });
canvas.addEventListener('click', e => {
  if (game.mode === 'menu') return;
  if (player.view === 'map') { game.selected = pick(e.clientX, e.clientY); } else requestLook(canvas);
});
canvas.addEventListener('mousemove', e => { if (player.view === 'map' && game.mode !== 'menu') game.hover = pick(e.clientX, e.clientY); });

let toastN = 0;
export function toast(msg: string, kind: '' | 'ok' | 'bad' = '', ms = 3200) {
  const d = document.createElement('div'); d.textContent = msg; if (kind) d.className = kind; $('toast').appendChild(d);
  if (kind === 'bad') cue('bad'); else if (kind === 'ok') cue('ok'); else cue('pick');
  if (++toastN > 40) toastN = 0; setTimeout(() => d.remove(), ms);
  while ($('toast').children.length > 3) $('toast').firstChild!.remove();
}
function hint(html: string) { $('hint').innerHTML = html; }
// ---------------------------------------------------------------- manager's ERP terminal (admin desk AD-1)
let erpOpen = false, erpFor: any = null, termPrompt = false;
function nearTerminal() {
  const e = factory.equipment['AD-1']; if (!e || player.view === 'map') return false;
  return e.bb.getCenter(new THREE.Vector3()).setY(0).distanceTo(player.pos.clone().setY(0)) < 2.4;
}
function renderERP() { $('modalbox').innerHTML = erpRender(life.S); }
function openERP() {
  erpOpen = true; $('modalbox').classList.add('erpbox'); renderERP(); $('modal').classList.remove('hidden');
  document.exitPointerLock?.(); cue('click');
}
function closeERP() { erpOpen = false; $('modal').classList.add('hidden'); $('modalbox').classList.remove('erpbox'); }
$('modalbox').addEventListener('click', ev => {
  if (!erpOpen) return; const r = erpClick(ev.target as HTMLElement, life.S);
  if (r === 'close') closeERP(); else if (r) { cue('click'); renderERP(); }
});
truckEvents.push((k, i) => { if (life.S) erpTruck(k, i, life.S.t); });
function erpTick() {
  if (!life.S) return;
  if (life.S !== erpFor) { erpFor = life.S; newOrderBook(life.S.target || 138, 5 + Math.floor(Math.random() * 1000)); }
  erpUpdate(life.S); if (erpOpen) renderERP();
}
function promptMsg(html: string) { const p = $('prompt'); if (!html) { p.style.display = 'none'; return; } if (p.innerHTML !== html) p.innerHTML = html; p.style.display = 'block'; }
(window as any).promptMsg = promptMsg;

// map picking: intersect the mouse ray with the floor and find the equipment footprint under it
const rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pick(cx: number, cy: number): Equip | null {
  ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); rc.setFromCamera(ndc, camera);
  const hits = rc.intersectObjects(factory.eqBoxes.map(b => b.e.o), false);
  if (hits.length) return factory.eqBoxes.find(b => b.e.o === hits[0].object)!.e;
  const p = new THREE.Vector3(); if (!rc.ray.intersectPlane(floorPlane, p)) return null;
  const b = factory.eqBoxes.find(b => p.x > b.x0 - .2 && p.x < b.x1 + .2 && p.z > b.z0 - .2 && p.z < b.z1 + .2);
  return b ? b.e : null;
}
function nearestAhead(): Equip | null {
  const p = player.pos, f = new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw)); let best: Equip | null = null, bd = 2.4;
  for (const s of factory.eqBoxes) {
    const cx = Math.max(s.x0, Math.min(p.x, s.x1)), cz = Math.max(s.z0, Math.min(p.z, s.z1)), d = Math.hypot(p.x - cx, p.z - cz); if (d > bd) continue;
    const mx = (s.x0 + s.x1) / 2 - p.x, mz = (s.z0 + s.z1) / 2 - p.z, ml = Math.hypot(mx, mz) || 1;
    if ((mx * f.x + mz * f.z) / ml < .35 && d > .6) continue; bd = d; best = s.e;
  }
  return best;
}
// highlight on hover/select
// the visible equipment is merged geometry, so hover shows the Revit footprint box as a glowing overlay
const hiMat = new Map<THREE.Mesh, [THREE.Material, boolean]>();
const hiOverlay = new THREE.MeshBasicMaterial({ color: 0x4da3ff, transparent: true, opacity: .16, depthWrite: false });
function highlight(e: Equip | null) {
  for (const [m, [mat, vis]] of hiMat) if (!e || m !== e.o) { m.material = mat; m.visible = vis; hiMat.delete(m); }
  if (e && !hiMat.has(e.o)) { hiMat.set(e.o, [e.o.material as THREE.Material, e.o.visible]); e.o.material = hiOverlay; e.o.visible = true; }
}
function simMachineFor(code: string) { const st = STATIONS.filter(s => s.eq === code); return st.length ? st.map(s => life.S.machine(s.m)) : []; }
const BUF_NAME: Record<string, string> = { b1: 'turned bodies', body: 'finished bodies', b2: 'spun reflectors', refl: 'reflectors', cont: 'contacts', pcba: 'PCBAs', kit: 'kits', q12: 'S1→S2', q23: 'S2→S3', q3t: 'to test', qtp: 'to packing', fg: 'packed' };
function entityPanel(e: Equip | null) {
  const el = $('entity'); if (!e) { el.classList.add('hidden'); return; }
  const S = life.S, b = e.bb, ms = simMachineFor(e.code);
  let html = `<div class="code">${e.code}</div><h3>${e.name}</h3>
    <div class="line">Department<b>${e.dept ? e.dept + ' · ' + DEPT[e.dept][0] : 'Site'}</b></div>
    <div class="line">Footprint W×D×H<b>${(b.max.x - b.min.x).toFixed(2)} × ${(b.max.z - b.min.z).toFixed(2)} × ${(b.max.y - b.min.y).toFixed(2)} m</b></div>`;
  for (const m of ms) {
    const st = opState(m), s = m.sv[0], prog = s.busy && s.dur ? 100 * (1 - s.rem / s.dur) : 0, u = S.t > 600 ? 100 * m.busyT / S.t / m.sv.length : 0;
    html += `<div class="line">${m.name}<b class="st-${st}">● ${STATE_TXT[st]}</b></div><div class="prog"><i style="width:${prog.toFixed(0)}%;background:${st === 'down' ? 'var(--bad)' : 'var(--ok)'}"></i></div>
      <div class="line">Utilization (shift)<b>${u.toFixed(0)}%</b></div>`;
    if (m.ct) html += `<div class="line">Cycle time (report)<b>${m.ct} s</b></div>`;
    if (m.inp) html += `<div class="line">Input: ${BUF_NAME[m.inp] ?? m.inp}<b>${S.has(m.inp)}</b></div>`;
    if (m.out && m.out !== 'fg') html += `<div class="line">Output: ${BUF_NAME[m.out] ?? m.out}<b>${S.has(m.out)}</b></div>`;
    if (m.downT) html += `<div class="line">Downtime<b>${Math.round(m.downT / 60)} min</b></div>`;
  }
  if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  el.classList.remove('hidden');
}
function hud() {
  const S = life.S; if (!S) return;
  const m = 7 * 60 + Math.floor(S.t / 60);
  $('hClock').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('hGood').textContent = S.good;
  $('hPlan').textContent = S.t > 600 ? Math.round(100 * S.good / Math.max(1, S.target * S.t / SHIFT)) + '%' : '-';
  $('hTrips').textContent = S.trips;
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === player.view));
  $('altBtn').classList.toggle('on', game.alt);
  const r = fromThree(player.pos), d = deptAt(r.x, r.y);
  $('where').innerHTML = d ? (d.code ? `<b>${d.code}</b> · ${d.name}` : `<b>${d.name}</b>`) : 'Outside · FL-01 site';
  $('cross').style.display = player.view === 'first' ? 'block' : 'none';
}
// info icons above machines (map "alt mode")
const icons = $('icons'); const iconEls: Record<string, HTMLElement> = {};
function drawIcons() {
  const show = game.mode === 'tour' ? (tour.t > 3 && STOPS[tour.i].cam[2] < 12) : game.alt || player.view === 'map' && player.mapZoom < 30;
  for (const [code, b] of Object.entries(life.beacons)) {
    let el = iconEls[code]; if (!el) { el = iconEls[code] = document.createElement('div'); el.className = 'ico'; icons.appendChild(el); }
    if (!show) { el.style.display = 'none'; continue; }
    const p = b.lamp.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .4, 0)).project(camera);
    if (p.z > 1) { el.style.display = 'none'; continue; }
    el.style.display = 'flex'; el.style.left = (p.x * .5 + .5) * innerWidth + 'px'; el.style.top = (-p.y * .5 + .5) * innerHeight + 'px';
    const ms = simMachineFor(code), name = ms.length === 3 ? 'S1 · S2 · S3' : ms[0].name;
    const html = `<i style="background:#${new THREE.Color((BEACON as any)[b.state]).getHexString()}"></i>${name}`;
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }
}
// minimap
const mini = $('mini') as HTMLCanvasElement, mg = mini.getContext('2d')!; let miniBase: HTMLCanvasElement | null = null;
const MINI = { x0: SITE.x0 - 4, x1: SITE.x1 + 4, y0: SITE.y0 - 2, y1: ROAD_Y + 8 };
function miniXY(x: number, y: number) {
  const W = mini.width, H = mini.height, s = Math.min(W / (MINI.x1 - MINI.x0), H / (MINI.y1 - MINI.y0));
  return [(W - s * (MINI.x1 - MINI.x0)) / 2 + (x - MINI.x0) * s, (H - s * (MINI.y1 - MINI.y0)) / 2 + (MINI.y1 - y) * s];
}
function drawMini() {
  if (!miniBase) {
    const dpr = Math.min(devicePixelRatio, 2); mini.width = mini.clientWidth * dpr; mini.height = mini.clientHeight * dpr;
    const c = document.createElement('canvas'); c.width = mini.width; c.height = mini.height; const g = c.getContext('2d')!;
    g.fillStyle = '#5f8a4a'; g.fillRect(0, 0, c.width, c.height);
    const rect = (x0: number, y0: number, x1: number, y1: number, col: string) => { const a = miniXY(x0, y1), b = miniXY(x1, y0); g.fillStyle = col; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); };
    rect(MINI.x0, ROAD_Y - 4.5, MINI.x1, ROAD_Y + 4.5, '#3b3f45'); rect(GATE_X - 3.6, PARK.y1, GATE_X + 3.6, ROAD_Y - 4.5, '#474b52');
    const gi = GATE_IN, go = GATE_OUT;   // one-way truck loop + aprons + truck park
    rect(gi.x - gi.half, REAR.y0, gi.x + gi.half, ROAD_Y - 4.5, '#474b52'); rect(go.x - go.half, REAR.y0, go.x + go.half, ROAD_Y - 4.5, '#474b52');
    rect(gi.x - gi.half, REAR.y0, go.x + go.half, REAR.y1, '#474b52'); rect(-15, -10, .2, -1, '#474b52'); rect(56.2, -25, go.x + go.half, -12, '#474b52');
    rect(TPARK.x0, TPARK.y0, TPARK.x1, TPARK.y1, '#3b3f45');
    rect(PARK.x0, PARK.y0, PARK.x1, PARK.y1, '#3b3f45'); rect(PLAZA.x0, PLAZA.y0, PLAZA.x1, PLAZA.y1, '#c9b99f'); rect(0, -24, 56, 0, '#b9bec4');
    for (const [code, b] of Object.entries(BLOCK)) rect(b.x0 + .3, b.y0 + .3, b.x1 - .3, b.y1 - .3, '#' + new THREE.Color(DEPT[code][1]).getHexString());
    miniBase = c;
  }
  mg.drawImage(miniBase, 0, 0);
  const s = Math.min(devicePixelRatio, 2);
  for (const c of life.carts) { const r = fromThree(c.g.position), [x, y] = miniXY(r.x, r.y); mg.fillStyle = '#ffcc33'; mg.fillRect(x - 1.5 * s, y - 1.5 * s, 3 * s, 3 * s); }
  for (const t of trucks) { const r = fromThree(t.g.position), [x, y] = miniXY(r.x, r.y); mg.fillStyle = '#7fd0ff'; mg.fillRect(x - 3 * s, y - 2 * s, 6 * s, 4 * s); }
  const r = fromThree(player.pos), [x, y] = miniXY(r.x, r.y), yaw = car.driving ? car.yaw : player.person!.root.rotation.y;
  mg.save(); mg.translate(x, y); mg.rotate(Math.PI - yaw); mg.fillStyle = '#ff6a1a'; mg.strokeStyle = '#fff'; mg.lineWidth = 1.5 * s;
  mg.beginPath(); mg.moveTo(0, -7 * s); mg.lineTo(5 * s, 6 * s); mg.lineTo(0, 3 * s); mg.lineTo(-5 * s, 6 * s); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}
addEventListener('resize', () => { miniBase = null; });
life.listeners.push(e => {
  if (game.mode === 'menu') return;
  if (e.type === 'down') { toast(`⚠ ${life.S.machine(e.m).name} broke down · maintenance called`, 'bad'); cue('alarm'); }
  if (e.type === 'up') toast(`${life.S.machine(e.m).name} is running again`, 'ok', 2200);
  if (e.type === 'shiftEnd') shiftReport();
});
function shiftReport() {
  const S = life.S, pct = 100 * S.good / S.target;
  // plant output counts for everyone; in a job, your own quality score counts too
  const own = game.job?.score ? game.job.score() : null, mix = own === null ? pct : pct * .6 + own * .4;
  const grade = mix >= 97 ? 'A' : mix >= 90 ? 'B' : mix >= 80 ? 'C' : mix >= 65 ? 'D' : 'F';
  const extra = game.job?.report?.() ?? '';
  $('modalbox').innerHTML = `<h2>End of shift</h2><div class="row" style="align-items:flex-end;gap:22px"><div class="grade">${grade}</div><dl class="kv">
    <dt>Good units</dt><dd>${S.good} / ${Math.round(S.target)} target (${pct.toFixed(0)}%)</dd>${own !== null ? `<dt>Your job score</dt><dd>${own.toFixed(0)} / 100</dd>` : ''}<dt>Scrapped</dt><dd>${S.scrap}</dd><dt>Breakdowns</dt><dd>${S.downs}</dd><dt>Cart trips</dt><dd>${S.trips} (plan ${S.tripPlan.toFixed(1)})</dd></dl></div>${extra}
    <div class="row"><button class="btn go" id="again">Play another shift</button><button class="btn" id="tomenu">Main menu</button></div>`;
  $('modal').classList.remove('hidden');
  $('again').onclick = () => { $('modal').classList.add('hidden'); game.job ? startShift(game.job.id) : startSandbox(); };
  $('tomenu').onclick = () => { $('modal').classList.add('hidden'); showMenu(); };
}

// touch controls
if (matchMedia('(pointer:coarse)').matches) {
  $('touch').style.display = 'block';
  const st = $('stick'), knob = st.firstElementChild as HTMLElement; let id: number | null = null, cx = 0, cy = 0;
  st.addEventListener('pointerdown', e => { id = e.pointerId; const r = st.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; player.touch.active = true; st.setPointerCapture(id); });
  st.addEventListener('pointermove', e => { if (e.pointerId !== id) return; let dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50; const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; } player.touch.x = dx; player.touch.y = dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`; });
  const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; player.touch.active = false; player.touch.x = player.touch.y = 0; knob.style.transform = ''; };
  st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  $('tAct').addEventListener('click', () => game.job?.interact?.());
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
// adaptive quality: measure real frame rate after entering the game, step down if it is low
const perf = { frames: 0, t: 0, checked: 0 };
function adaptQuality(dt: number) {
  if (game.mode === 'menu' || perf.checked >= 2) return;
  perf.frames++; perf.t += dt;
  if (perf.t < 4) return;
  const fps = perf.frames / perf.t; perf.frames = 0; perf.t = 0; perf.checked++;
  if (fps < 32 && R3.quality !== 'low') { const q = R3.quality === 'high' ? 'medium' : 'low'; R3.setQuality(q); toast(`Graphics set to ${q} for smoother play (Settings to change)`); }
}
function loop() {
  const raw = clock.getDelta(), dt = Math.min(raw, .05); game.t += dt; adaptQuality(raw);
  life.playerPos = player.pos;
  lifeStep(dt);
  if (game.mode === 'menu') {
    // slow cinematic orbit behind the menu
    const a = game.t * .04; camera.fov = 45; camera.position.copy(R(30 + Math.cos(a) * 70, -10 + Math.sin(a) * 70, 34)); camera.lookAt(R(30, -10, 0)); camera.updateProjectionMatrix();
    setRoofVisible(false); player.person!.root.visible = false;
  } else if (game.mode === 'tour') {
    const st = tourStep(dt, camera); player.person!.root.visible = false;
    setRoofVisible(!!st.roof); updateFlows(dt, !!st.flows);
    if (!!st.stats !== statsOpen) toggleStats();
    const cap = `<div class="cn">${tour.i + 1} / ${STOPS.length}</div><h2>${st.t}</h2><p>${st.d}</p><div class="cbar"><i style="width:${tour.auto ? Math.min(100, 100 * tour.t / tour.dur) : 0}%"></i></div>`;
    if ($('caption').dataset.h !== cap.slice(0, 200) + Math.round(tour.t * 4)) { $('caption').innerHTML = cap; $('caption').dataset.h = cap.slice(0, 200) + Math.round(tour.t * 4); }
    drawIcons(); R3.followSun(R(30, -10), SUN_DIR);
    if (Math.floor(game.t * 4) !== (loop as any).h) { (loop as any).h = Math.floor(game.t * 4); hud(); }
  } else {
    if (Math.floor(game.t * 2) !== (loop as any).e) { (loop as any).e = Math.floor(game.t * 2); erpTick(); }
    if (car.driving) { promptMsg(driveStep(dt, camera, toast)); }
    else updatePlayer(dt, camera);
    if (game.arriving && !car.driving && player.inside) { game.arriving = false; life.paused = life.speed === 0; toast(`Clocked in at 07:00${game.job ? ' as ' + game.job.title : ''}. Go to your station.`, 'ok', 4500); }
    setRoofVisible(player.view !== 'map' && player.inside && !car.driving);
    if (!car.driving) game.job?.update?.(dt); ambience(player.inside, dt);
    if (!car.driving && nearTerminal()) { promptMsg('<kbd>E</kbd> open the ERP terminal · orders and dispatch'); termPrompt = true; }
    else if (termPrompt) { termPrompt = false; promptMsg(''); }
    interiorLight(player.inside && player.view !== 'map' && !car.driving, dt);
    const focus = player.view === 'map' ? player.pos : player.pos;
    const e = car.driving ? null : player.view === 'map' ? (game.hover || game.selected) : nearestAhead();
    highlight(e); entityPanel(e);
    drawIcons(); drawMini(); updateFlows(dt, game.alt && player.view === 'map');
    if (Math.floor(game.t * 4) !== (loop as any).h) { (loop as any).h = Math.floor(game.t * 4); hud(); }
    SUN_DIR.lerp(sunAt(life.S?.t ?? 0), Math.min(1, dt * 2)).normalize(); R3.followSun(focus, SUN_DIR);
  }
  if (game.mode === 'menu') R3.followSun(R(30, -10), SUN_DIR);
  trafficStep(dt); truckStep(dt, life.paused ? 1 : life.speed, player.pos);
  if (site.barrier && !car.driving) { const near = player.pos.distanceTo(R(GATE_X, SITE.y1)) < 7; site.barrier.open += ((near ? 1 : 0) - site.barrier.open) * .05; site.barrier.solid.off = site.barrier.open > .45; site.barrier.arm.rotation.z = site.barrier.open * Math.PI / 2 * .95; }
  site.flags.forEach((f, i) => { const p = f.geometry.attributes.position as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) { const x = p.getX(k) + .75; p.setZ(k, Math.sin(x * 3 - game.t * 5 + i) * .08 * x); } p.needsUpdate = true; });
  R3.render();
  (window as any).FRAMES = ((window as any).FRAMES || 0) + 1;
  if (!(window as any).NOLOOP) requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- production statistics (P)
let statsOpen = false, statsTimer = 0;
function toggleStats() { statsOpen = !statsOpen; $('stats').classList.toggle('hidden', !statsOpen); if (statsOpen) drawStats(); }
setInterval(() => { if (statsOpen) drawStats(); }, 1000);
function drawStats() {
  const S = life.S; if (!S) return;
  const W = 560, H = 170, pad = 30, maxT = SHIFT, maxY = Math.max(S.target * 1.1, S.good + 5);
  const X = (t: number) => pad + (W - pad - 8) * t / maxT, Y = (v: number) => H - 22 - (H - 34) * v / maxY;
  const pts = [[0, 0], ...S.series.map((r: number[]) => [r[0], r[1]]), [S.t, S.good]];
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const hours = [0, 1, 2, 3, 4, 5, 6, 7].map(h => `<text x="${X(h * 3600)}" y="${H - 6}" text-anchor="middle">${String(7 + h).padStart(2, '0')}:00</text>`).join('');
  const chart = `<svg viewBox="0 0 ${W} ${H}" class="chart"><line x1="${X(0)}" y1="${Y(0)}" x2="${X(maxT)}" y2="${Y(S.target)}" class="plan"/>
    <text x="${X(maxT) - 4}" y="${Y(S.target) - 6}" text-anchor="end" class="planl">plan ${Math.round(S.target)}</text>
    <path d="${path}" class="act"/><circle cx="${X(S.t)}" cy="${Y(S.good)}" r="4" class="dot"/>${hours}</svg>`;
  const rows = S.M.map((m: any) => {
    const u = S.t > 600 ? 100 * m.busyT / S.t / m.sv.length : 0, d = S.t > 600 ? 100 * m.downT / S.t / m.sv.length : 0;
    return `<div class="urow"><span>${m.name}</span><div class="ubar"><i style="width:${u.toFixed(1)}%"></i><i class="dn" style="width:${d.toFixed(1)}%"></i></div><b>${u.toFixed(0)}%</b></div>`;
  }).join('');
  const bufs: [string, string][] = [['body', 'Bodies at kitting'], ['refl', 'Reflectors'], ['cont', 'Contacts'], ['pcba', 'PCBAs'], ['ring', 'Retaining rings'], ['head', 'Head housings'], ['button', 'Buttons'], ['kit', 'Kits waiting'], ['qtp', 'Waiting to pack']];
  const buf = bufs.map(([k, n]) => `<div class="bf"><small>${n}</small><b>${S.has(k)}</b></div>`).join('');
  $('stats').innerHTML = `<div class="sh"><h3>Production statistics</h3><button class="btn" id="stClose">Close <kbd>P</kbd></button></div>
    <div class="kpis"><div><small>Good units</small><b>${S.good}</b></div><div><small>Plan by now</small><b>${Math.round(S.target * S.t / SHIFT)}</b></div><div><small>Scrap</small><b>${S.scrap}</b></div><div><small>Breakdowns</small><b>${S.downs}</b></div><div><small>Cart trips / plan</small><b>${S.trips} / ${(S.tripPlan * S.t / SHIFT).toFixed(0)}</b></div><div><small>Travel so far</small><b>${S.tm.toFixed(0)} m</b></div></div>
    ${chart}<h4>Utilization this shift <span class="lg"><i></i>working <i class="dn"></i>down</span></h4><div class="urows">${rows}</div><h4>Buffers</h4><div class="bufs">${buf}</div>`;
  $('stClose').onclick = () => toggleStats();
}
