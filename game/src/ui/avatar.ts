// "Your worker": pick a base character, coverall, hi-vis band and hard-hat colours and a name,
// with a live 3D preview (its own small renderer). The choice is kept in the browser.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Person, charNames, UNIFORM, type Outfit } from '../world/people';

export interface Look { char: string; coverall: number; band: number; hat: number; name: string }

const KEY = 'fl01.look.v1';
export const DEFAULT_LOOK: Look = { char: 'adam', coverall: UNIFORM.color, band: UNIFORM.band!, hat: 0xffffff, name: '' };

const CHAR_LABEL: Record<string, string> = { remy: 'Remy', josh: 'Josh', adam: 'Adam', leonard: 'Leonard', megan: 'Megan', kate: 'Kate' };
export const COVERALLS: [number, string][] = [[0x23324a, 'Navy'], [0x3a3f45, 'Charcoal'], [0x4b5a3a, 'Olive'], [0x1f4fa3, 'Royal blue'], [0xc85a1a, 'Orange'], [0x6b2430, 'Maroon']];
export const BANDS: [number, string][] = [[0xd9ef3c, 'Hi-vis yellow'], [0xff8a1f, 'Hi-vis orange'], [0xc8ced4, 'Reflective silver']];
export const HATS: [number, string][] = [[0xffffff, 'White'], [0xffb300, 'Yellow'], [0xff6a1a, 'Orange'], [0x1f6fd1, 'Blue'], [0xd33b2c, 'Red'], [0x2e9e4f, 'Green']];

export const look: Look = { ...DEFAULT_LOOK };
let saved = false;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) { Object.assign(look, JSON.parse(raw)); saved = true; }
} catch { /* storage unavailable: keep the defaults */ }
export const hasSavedLook = () => saved;
export function saveLook() { saved = true; try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* ignore */ } }
export const outfitOf = (l: Look): Outfit => ({ color: l.coverall, band: l.band, boots: 0x2b2622 });
export const displayName = () => look.name.trim() || CHAR_LABEL[look.char] || 'You';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const swatches = (id: string, list: [number, string][], cur: number) =>
  `<div class="sw" id="${id}">${list.map(([c, n]) => `<button style="--c:${hex(c)}" data-c="${c}" title="${n}" class="${c === cur ? 'on' : ''}"></button>`).join('')}</div>`;

/** pane markup; `cta` is the label of the main button (e.g. "Clock in" when it came from the shift pane) */
export function avatarPane(cta: string) {
  const names = charNames();
  return `<div class="panel avatar"><h2>Your worker</h2>
  <div class="av-grid">
    <div class="av-stage"><canvas id="avCanvas"></canvas>
      <div class="av-pose" id="avPose"><button data-p="idle" class="on">Standing</button><button data-p="walk">Walking</button><button data-p="work">At the bench</button></div>
      <div class="av-hint">drag to turn</div></div>
    <div class="av-opts">
      <label>Character</label>
      <div class="av-char"><button id="avPrev" aria-label="Previous character">‹</button><b id="avCharName">${CHAR_LABEL[look.char] ?? look.char}</b><span id="avCharIdx">${names.indexOf(look.char) + 1} / ${names.length}</span><button id="avNext" aria-label="Next character">›</button></div>
      <label>Coverall</label>${swatches('swCov', COVERALLS, look.coverall)}
      <label>Reflective bands</label>${swatches('swBand', BANDS, look.band)}
      <label>Hard hat</label>${swatches('swHat', HATS, look.hat)}
      <label for="avName">Name on your badge</label><input id="avName" maxlength="18" placeholder="${CHAR_LABEL[look.char] ?? ''}" value="${look.name.replace(/"/g, '&quot;')}">
      <div class="row"><button class="btn go" id="avSave">${cta}</button><button class="btn" id="avRand">Shuffle</button></div>
    </div>
  </div></div>`;
}

// ---------- live preview
let R: THREE.WebGLRenderer | null = null, raf = 0, person: Person | null = null, bench: THREE.Mesh | null = null;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 50);
let pose: 'idle' | 'walk' | 'work' = 'idle', spin = .5, drag: number | null = null, auto = true, last = 0;

function rebuild() {
  if (person) scene.remove(person.root);
  person = new Person(0xff6a1a, look.hat, { char: look.char, outfit: outfitOf(look) });
  person.root.rotation.y = spin; scene.add(person.root); applyPose();
}
function applyPose() {
  if (!person) return;
  person.workClip = 'bench'; person.moveSpeed = 1.35;
  const st = pose === 'walk' ? 'walk' : pose === 'work' ? 'work' : 'idle';
  if (person.state === st) person.play(person.clipFor(st)); else person.set(st);   // a fresh Person starts with no clip at all
  if (bench) bench.visible = pose === 'work';
}

export function mountAvatar(onDone: () => void) {
  const cv = document.getElementById('avCanvas') as HTMLCanvasElement;
  R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  R.setPixelRatio(Math.min(2, devicePixelRatio)); R.toneMapping = THREE.AgXToneMapping; R.toneMappingExposure = 1.1;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  // the environment map lives in this renderer's GL context, so it is rebuilt on every mount
  const pm = new THREE.PMREMGenerator(R); scene.environment?.dispose();
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55; pm.dispose();
  if (!scene.children.length) {
    const key = new THREE.DirectionalLight(0xfff1dc, 2.4); key.position.set(1.6, 3, 2.2); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.2, bottom: -.2, near: .5, far: 8 });
    const rim = new THREE.DirectionalLight(0xbcd4ff, 1.6); rim.position.set(-2, 2.2, -2.4);
    scene.add(key, rim, new THREE.HemisphereLight(0xdfe8f2, 0x2a2d31, .6));
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(.85, .9, .06, 64), new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: .55, metalness: .3 }));
    disc.position.y = -.03; disc.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.86, .012, 8, 96), new THREE.MeshStandardMaterial({ color: 0xff9a1f, emissive: 0xff9a1f, emissiveIntensity: .8 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = .002;
    // a small workbench: laminate top on steel legs, edge 0.3 m in front of the feet like the plant's benches
    const top = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: .5, metalness: .2 }), steel = new THREE.MeshStandardMaterial({ color: 0x5b636c, roughness: .45, metalness: .6 });
    bench = new THREE.Mesh(new THREE.BoxGeometry(.9, .04, .5), top); bench.position.set(0, .89, .55); bench.castShadow = bench.receiveShadow = true;
    for (const [x, z] of [[-.41, -.21], [.41, -.21], [-.41, .21], [.41, .21]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.035, .87, .035), steel); leg.position.set(x, -.455, z); leg.castShadow = true; bench.add(leg);
    }
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(.84, .02, .44), steel); shelf.position.y = -.7; bench.add(shelf);
    const part = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .16, 16), new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: .35, metalness: .7 }));
    part.rotation.z = Math.PI / 2; part.position.set(.12, .035, -.1); bench.add(part);
    scene.add(disc, ring);
  }
  cam.position.set(0, 1.25, 4.7); cam.lookAt(0, .93, 0);
  pose = 'idle'; auto = true; rebuild();
  const size = () => { const w = cv.clientWidth, h = cv.clientHeight; if (w && h && (cv.width !== Math.round(w * R!.getPixelRatio()) || cv.height !== Math.round(h * R!.getPixelRatio()))) { R!.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } };
  last = performance.now();
  const loop = (t: number) => {
    const dt = Math.min(.05, (t - last) / 1000); last = t; size();
    if (auto && drag === null) spin += dt * .35;
    if (person) {
      if (bench && bench.parent !== person.root) person.root.add(bench);
      person.root.rotation.y = spin; person.update(dt);
    }
    R!.render(scene, cam); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  // drag to turn
  cv.onpointerdown = e => { drag = e.clientX; auto = false; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (drag !== null) { spin += (e.clientX - drag) * .012; drag = e.clientX; } };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };

  const names = charNames(), $ = (id: string) => document.getElementById(id)!;
  const setChar = (d: number) => {
    const i = (names.indexOf(look.char) + d + names.length) % names.length; look.char = names[i];
    $('avCharName').textContent = CHAR_LABEL[look.char] ?? look.char; $('avCharIdx').textContent = `${i + 1} / ${names.length}`;
    ($('avName') as HTMLInputElement).placeholder = CHAR_LABEL[look.char] ?? ''; rebuild();
  };
  $('avPrev').onclick = () => setChar(-1); $('avNext').onclick = () => setChar(1);
  const bindSw = (id: string, key: 'coverall' | 'band' | 'hat') => document.querySelectorAll(`#${id} button`).forEach(b => (b as HTMLElement).onclick = () => {
    look[key] = +(b as HTMLElement).dataset.c!; document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); rebuild();
  });
  bindSw('swCov', 'coverall'); bindSw('swBand', 'band'); bindSw('swHat', 'hat');
  document.querySelectorAll('#avPose button').forEach(b => (b as HTMLElement).onclick = () => {
    pose = (b as HTMLElement).dataset.p as typeof pose; document.querySelectorAll('#avPose button').forEach(x => x.classList.toggle('on', x === b)); applyPose();
  });
  ($('avName') as HTMLInputElement).oninput = e => { look.name = (e.target as HTMLInputElement).value.slice(0, 18); };
  $('avRand').onclick = () => {
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    look.char = pick(names); look.coverall = pick(COVERALLS)[0]; look.band = pick(BANDS)[0]; look.hat = pick(HATS)[0];
    for (const [id, v] of [['swCov', look.coverall], ['swBand', look.band], ['swHat', look.hat]] as [string, number][])
      document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', +(x as HTMLElement).dataset.c! === v));
    setChar(0);
  };
  $('avSave').onclick = () => { saveLook(); onDone(); };
}

export function unmountAvatar() {
  cancelAnimationFrame(raf); raf = 0;
  if (person) { scene.remove(person.root); person = null; }
  if (bench?.parent) bench.parent.remove(bench);
  if (R) { R.dispose(); R.forceContextLoss(); R = null; }
}
