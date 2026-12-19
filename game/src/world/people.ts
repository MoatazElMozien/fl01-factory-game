// Skinned, animated people: six Mixamo characters sharing one set of Mixamo motion clips.
// Every clip was exported from the same rig (Remy), so bone rotations transfer directly; the Hips
// translation track is rescaled per character so shorter or taller people keep their feet on the floor.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB, solid } from '../engine/assets';

const CHARS: [string, number, 'm' | 'f'][] = [
  ['remy', 590208, 'm'], ['josh', 558776, 'm'], ['adam', 670308, 'm'], ['leonard', 571248, 'm'], ['megan', 627024, 'f'], ['kate', 556516, 'f']
];
const ANIMS: [string, number][] = [
  ['walk', 28024], ['fwalk', 24256], ['push', 46200], ['button', 39452], ['fax', 112780], ['bench', 128768], ['tablet', 123724], ['pickup', 77768],
  ['boxidle', 54492], ['carry', 33844], ['point', 34996], ['lever', 50808], ['kneel', 50492]
];
/** clips that move the body across the floor: their horizontal root motion is removed (the game moves the person) */
const LOCOMOTION = new Set(['walk', 'fwalk', 'push', 'carry']);
/** forward speed (m/s) each locomotion clip was authored at, so playback can be matched to real movement */
export const CLIP_SPEED: Record<string, number> = { walk: 1.35, fwalk: 1.25, push: .9, carry: 1.2 };

interface CharDef { scene: THREE.Object3D; idle: THREE.AnimationClip; sex: 'm' | 'f'; clips: Record<string, THREE.AnimationClip>; scale: number }
const chars: Record<string, CharDef> = {};
const HIPS = 'mixamorigHips';

function hipsRest(scene: THREE.Object3D) {
  let y = 0; scene.traverse(o => { if (o.name === HIPS) y = o.position.y; }); return y;
}
/** copy a clip, scaling the Hips translation to the target body and pinning locomotion in place */
function retarget(clip: THREE.AnimationClip, name: string, ratio: number, inPlace: boolean) {
  const c = clip.clone(); c.name = name;
  for (const t of c.tracks) {
    if (t.name !== `${HIPS}.position`) continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = inPlace ? x0 * ratio : v[i] * ratio; v[i + 1] *= ratio; v[i + 2] = inPlace ? z0 * ratio : v[i + 2] * ratio;
    }
  }
  return c;
}

/** loaded base characters, in roster order */
export const charNames = () => Object.keys(chars);
export async function loadPeople() {
  const [charG, animG] = await Promise.all([
    Promise.all(CHARS.map(([n, s]) => loadGLB(`person_${n}`, s, 'Workers'))),
    Promise.all(ANIMS.map(([n, s]) => loadGLB(`anim_${n}`, s, 'Worker animations')))
  ]);
  const srcRest = hipsRest(animG[0].scene); // the rig every motion was exported from
  CHARS.forEach(([n, , sex], i) => {
    // some Mixamo rigs are numbered (mixamorig9:Hips): unify names so every clip binds to every body
    charG[i].scene.traverse(o => { o.name = o.name.replace(/^mixamorig\d+/, 'mixamorig'); });
    const g = charG[i], rest = hipsRest(g.scene), ratio = rest / srcRest;
    // Mixamo exports mix units and proportions, so size every body from its head bone in the bind
    // pose: head joint at 1.62 m for men and 1.52 m for women (about 1.78 m / 1.67 m tall).
    g.scene.updateMatrixWorld(true);
    let headY = 0; g.scene.traverse(o => { if (o.name === 'mixamorigHead') headY = o.getWorldPosition(new THREE.Vector3()).y; });
    const scale = headY > 0 ? (sex === 'f' ? 1.52 : 1.62) / headY : 1;
    const clips: Record<string, THREE.AnimationClip> = {};
    ANIMS.forEach(([an], k) => { clips[an] = retarget(animG[k].animations[0], an, ratio, LOCOMOTION.has(an)); });
    const idle = g.animations[0].clone(); idle.name = 'idle';
    for (const t of idle.tracks) t.name = t.name.replace(/^mixamorig\d+/, 'mixamorig');
    chars[n] = { scene: g.scene, idle, sex, clips, scale };
  });
}

/** occasional secondary motion mixed into each kind of work, so nobody loops one clip all shift */
const ALT: Record<string, string[]> = { bench: ['pickup'], fax: ['bench'], button: ['point'], tablet: ['bench'], pickup: ['bench'], lever: ['button'] };
/** what the person holds for each clip */
const PROP: Record<string, 'part' | 'tablet' | 'box' | null> = { bench: 'part', fax: 'part', tablet: 'tablet', carry: 'box', boxidle: 'box' };
const propMat = { body: solid(0x2a2e33, .35, .7), lens: solid(0xd7dde3, .15, 1), tab: solid(0x1d2228, .4, .2), screen: solid(0x6fa8ff, .3, 0, { emissive: 0x3f7fd6, emissiveIntensity: .8 }), box: solid(0xc49a62, .85, 0) };

export type PState = 'idle' | 'walk' | 'run' | 'work' | 'sit' | 'wave' | 'push' | 'carry' | 'boxidle';
let nextChar = 0;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

// ---------- coveralls: one plant uniform, painted over each character's own clothes
export interface Outfit { color: number; band?: number; boots?: number }
export const UNIFORM: Outfit = { color: 0x23324a, band: 0xd9ef3c, boots: 0x2b2622 };
const CLOTH = /(shirt|pants|top|bottom|sweater|suit|collar|belt|hoodie)/i, SHOES = /(shoe|sneaker)/i;
const outfitCache = new Map<string, THREE.Material>();
/** geometry space → shared rest-pose space of the character (bone world × bone inverse, identical for every bone at rest) */
function restFrame(m: THREE.SkinnedMesh) {
  const root = m.parent!; root.updateWorldMatrix(true, true);
  const b = m.skeleton.bones[0], inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  return inv.multiply(b.matrixWorld).multiply(m.skeleton.boneInverses[0]);
}
/** bind-pose extent along the character's up axis (some Mixamo exports come out Z-up): [min, max, axis 1=y 2=z] */
const bindRange = new Map<string, [number, number, number]>();
function outfitMat(src: THREE.MeshStandardMaterial, key: string, col: number, band: number | null, hi: [number, number, number], sleeve = false, arm = true, node = new THREE.Matrix4()) {
  const k = key + col + ':' + band + sleeve + arm; let m = outfitCache.get(k) as THREE.MeshStandardMaterial | undefined; if (m) return m;
  m = src.clone(); if (!sleeve) { m.roughness = .86; m.metalness = 0; m.envMapIntensity = .55; }
  const u = { uCol: { value: new THREE.Color(col) }, uBand: { value: new THREE.Color(band ?? col) }, uHi: { value: new THREE.Vector2(hi[0], hi[1]) }, uUp: { value: hi[2] }, uOn: { value: band === null ? 0 : 1 }, uSleeve: { value: sleeve ? 1 : 0 }, uArm: { value: arm ? 1 : 0 }, uNode: { value: node.clone() } };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform mat4 uNode;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = (uNode * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBind; uniform vec3 uCol, uBand; uniform vec2 uHi; uniform float uOn, uSleeve, uArm, uUp;
float bnd(float x, float a, float b) { float w = fwidth(x) * .75; return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
float lum = dot(diffuseColor.rgb, vec3(.299, .587, .114));
float det = clamp(.6 + .95 * sqrt(lum), .62, 1.22);          // keep the folds and seams of the original cloth
float H = uHi.y - uHi.x, h = ((uUp > 1.5 ? vBind.z : vBind.y) - uHi.x) / H, ax = abs(vBind.x) / H;
// on the skin mesh only the arms (T-pose bind: out to the wrist) get covered, as long sleeves
float cover = mix(1., step(.135, ax) * step(.66, h) * (1. - smoothstep(.372, .386, ax)), uSleeve);
float band = cover * uOn * max(max(bnd(h, .12, .145), bnd(h, .175, .2)), max(bnd(h, .585, .61), bnd(ax, .31, .335) * step(.7, h) * uArm));
vec3 cloth = mix(uCol * mix(det, .95, uSleeve), uBand * (.9 + .2 * det), band);
diffuseColor.rgb = mix(diffuseColor.rgb, cloth, cover);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uBand * band * .12;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(.86, .45, band), cover);');
  };
  m.customProgramCacheKey = () => 'outfit';
  outfitCache.set(k, m); return m;
}

// ---------- procedural bench work: two-bone arm IK over the idle clip
const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3();
/** rotate `bone` (in world terms) by the shortest arc that turns direction `from` into `to` */
function turnBone(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, w = 1) {
  _q.setFromUnitVectors(from, to); if (w < 1) _q.slerp(_q2.identity(), 1 - w);
  bone.getWorldQuaternion(_q2); const pw = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(pw.multiply(_q.multiply(_q2))); bone.updateMatrixWorld(true);
}
/** analytic two-bone IK: shoulder→elbow→wrist reaches `target`, elbow bends toward `pole` (all world space) */
function solveArm(arm: THREE.Bone, fore: THREE.Bone, hand: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3, w: number) {
  arm.getWorldPosition(_s); fore.getWorldPosition(_e); hand.getWorldPosition(_w);
  const a = _s.distanceTo(_e), b = _e.distanceTo(_w);
  const toT = _t.copy(target).sub(_s); const c = Math.min(Math.max(toT.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
  const d = toT.normalize();
  const cosA = (a * a + c * c - b * b) / (2 * a * c), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const u = _p.copy(pole).sub(_s); u.addScaledVector(d, -u.dot(d)).normalize();
  const elbow = new THREE.Vector3().copy(_s).addScaledVector(d, a * cosA).addScaledVector(u, a * sinA);
  turnBone(arm, _d1.copy(_e).sub(_s).normalize(), _d2.copy(elbow).sub(_s).normalize(), w);
  fore.getWorldPosition(_e); hand.getWorldPosition(_w);
  const goal = new THREE.Vector3().copy(_s).addScaledVector(d, c);
  turnBone(fore, _d1.copy(_w).sub(_e).normalize(), _d2.copy(goal).sub(_e).normalize(), w);
}
const ease = (x: number) => x * x * (3 - 2 * x);
/** clips replaced by the procedural bench pose */
const IK_CLIPS = new Set(['bench']);

export class Person {
  root = new THREE.Group(); mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction> = {};
  state: PState = 'idle'; t = Math.random() * 10; speed = 1;
  /** clip played in the 'work' state, picked per station (button, fax, bench, tablet, lever, pickup, kneel ...) */
  workClip = 'bench';
  /** real ground speed while moving, so the stride matches the movement (no foot sliding) */
  moveSpeed = 1.2;
  bones: Record<string, THREE.Bone> = {};
  char: string;
  /** personal tempo, so neighbours never move in lockstep */
  rate = .88 + Math.random() * .24;
  private gestureT = 0; private nextAlt = 4 + Math.random() * 10;
  private props: Record<string, THREE.Object3D> = {};
  meshes: THREE.Mesh[] = []; private shadowOn = true;
  /** distant people skip the shadow pass (each skinned body would otherwise be drawn twice) */
  setShadow(on: boolean) { if (on === this.shadowOn) return; this.shadowOn = on; for (const m of this.meshes) m.castShadow = on; }
  outfit: Outfit | null;
  /** bench IK: blend weight, work cycle clock, current reach (side ±1, 0 = none) */
  private ikW = 0; private ikT = Math.random() * 5; private reachT = -1; private reachSide = 1; private nextReach = 3 + Math.random() * 5;
  /** how far in front of the feet the work surface edge is, and its height */
  benchZ = .3; benchY = .91;
  constructor(band: number, hat: number | null = 0xffb300, opts: { char?: string; outfit?: Outfit | null } = {}) {
    this.outfit = opts.outfit === undefined ? UNIFORM : opts.outfit;
    const names = Object.keys(chars);
    this.char = opts.char ?? names[nextChar++ % names.length];
    const def = chars[this.char];
    const m = SkeletonUtils.clone(def.scene) as THREE.Object3D;
    m.scale.setScalar(def.scale);
    let hi = bindRange.get(this.char);
    if (!hi) {   // bind-pose height of the body, so the reflective bands land at the same place on every character
      const b = new THREE.Box3();
      // the bare body mesh only: hoods, hair and props can push the box well past the skull
      // meshopt quantizes every part in its own frame and folds the scale into the inverse bind matrices; restFrame() undoes it
      const add = (o: THREE.Object3D) => { const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !m.geometry) return; m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox!.clone().applyMatrix4(restFrame(m))); };
      def.scene.traverse(o => { if (/body$/i.test(o.name)) add(o); });
      if (b.isEmpty()) def.scene.traverse(add);
      hi = [b.min.y, b.max.y, 1]; bindRange.set(this.char, hi);
    }
    const out = this.outfit;
    m.traverse(o => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) {
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; this.meshes.push(mesh);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && 'envMapIntensity' in mat) { mat.envMapIntensity = .7; mat.metalness = Math.min(mat.metalness, .1); }
        const tpose = true;
        if (out && CLOTH.test(mesh.name)) mesh.material = outfitMat(mat, this.char + mesh.name, out.color, out.band ?? null, hi!, false, tpose, restFrame(def.scene.getObjectByName(mesh.name) as THREE.SkinnedMesh ?? mesh));
        else if (out && tpose && /body$/i.test(mesh.name)) mesh.material = outfitMat(mat, this.char + mesh.name, out.color, out.band ?? null, hi!, true, true, restFrame(def.scene.getObjectByName(mesh.name) as THREE.SkinnedMesh ?? mesh));
        else if (out && SHOES.test(mesh.name)) mesh.material = outfitMat(mat, this.char + mesh.name, out.boots ?? 0x2b2622, null, hi!);
      }
      if ((o as THREE.Bone).isBone) this.bones[o.name.replace('mixamorig', '').replace(':', '')] = o as THREE.Bone;
    });
    this.root.add(m);
    const head = this.bones['Head'];
    if (head && hat !== null) head.add(hardHat(hat, band, head, this.bones['HeadTop_End'], HAT_FIT[this.char] ?? 1));
    this.mixer = new THREE.AnimationMixer(m);
    this.actions.idle = this.mixer.clipAction(def.idle);
    for (const [k, c] of Object.entries(def.clips)) this.actions[k] = this.mixer.clipAction(c);
    if (def.sex === 'f') this.actions.walk = this.actions.fwalk;
    this.mixer.update(this.t); // desync idles between people
    this.play('idle', 0);
    this.buildProps();
  }
  private buildProps() {
    const rh = this.bones['RightHand'], lh = this.bones['LeftHand']; if (!rh || !lh) return;
    const ws = rh.getWorldScale(new THREE.Vector3()).x || 1, k = 1 / ws;
    // flashlight body held in the right hand (bone Y runs along the fingers)
    const part = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(.017, .017, .13, 12), propMat.body); tube.rotation.z = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(.024, .019, .035, 14), propMat.lens); head.rotation.z = Math.PI / 2; head.position.x = .08;
    part.add(tube, head); part.position.set(0, .085 * k, .02 * k); part.scale.setScalar(k); rh.add(part);
    // tablet in the left hand
    const tab = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(.24, .012, .17), propMat.tab), scr = new THREE.Mesh(new THREE.BoxGeometry(.22, .002, .15), propMat.screen); scr.position.y = .007;
    tab.add(slab, scr); tab.position.set(0, .1 * k, .04 * k); tab.rotation.set(0, 0, Math.PI / 2); tab.scale.setScalar(k); lh.add(tab);
    // carton carried in both hands: placed between the hands every frame
    const box = new THREE.Mesh(new THREE.BoxGeometry(.42, .3, .32), propMat.box); this.root.add(box);
    for (const o of [part, tab, box]) { o.visible = false; o.traverse(m => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).castShadow = true; }); }
    this.props = { part, tablet: tab, box };
  }
  /** play a clip once, then return to the current state's clip */
  /** at the bench: the procedural pose runs instead of the clip, gestures become reaches to a parts bin */
  get benchMode() { return this.state === 'work' && IK_CLIPS.has(this.workClip); }
  gesture(name: string) {
    if (this.benchMode) { if (this.reachT < 0) { this.reachT = 0; this.reachSide = Math.random() < .6 ? 1 : -1; } return; }
    const a = this.actions[name]; if (!a || this.gestureT > 0) return;
    a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false;
    this.play(name, .35); this.gestureT = Math.max(1, a.getClip().duration - .4);
  }
  private cur?: THREE.AnimationAction; private curName = '';
  play(name: string, fade = .3) {
    const a = this.actions[name] || this.actions.idle; if (!a || a === this.cur) return;
    if (this.gestureT <= 0) a.setLoop(THREE.LoopRepeat, Infinity);
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a; this.curName = name;
  }
  clipFor(state: PState) {
    switch (state) {
      case 'walk': case 'run': return 'walk';
      case 'push': return 'push';
      case 'carry': return 'carry';
      case 'boxidle': return 'boxidle';
      case 'work': return IK_CLIPS.has(this.workClip) ? 'idle' : this.workClip;
      case 'wave': return 'point';
      case 'sit': return 'tablet';
      default: return 'idle';
    }
  }
  set(state: PState) {
    if (state === this.state) return;
    this.state = state; this.gestureT = 0; this.play(this.clipFor(state));
  }
  update(dt: number) {
    this.t += dt;
    if (this.gestureT > 0) { this.gestureT -= dt * this.rate; if (this.gestureT <= 0) this.play(this.clipFor(this.state), .4); }
    else if (this.state === 'work' && !this.benchMode && (this.nextAlt -= dt) <= 0) {
      this.nextAlt = 9 + Math.random() * 14; const alt = ALT[this.workClip];
      if (alt) this.gesture(alt[Math.floor(Math.random() * alt.length)]);
    }
    const base = CLIP_SPEED[this.curName === 'fwalk' ? 'fwalk' : this.curName];
    if (this.cur) this.cur.timeScale = base ? Math.min(2.2, Math.max(.4, this.moveSpeed / base)) : this.rate;
    this.mixer.update(dt * this.speed);
    this.benchPose(dt * this.speed);
    // props follow what the body is doing
    const want = this.ikW > .5 ? 'part' : PROP[this.curName] ?? null, P = this.props;
    if (P.part) { P.part.visible = want === 'part'; P.tablet.visible = want === 'tablet'; P.box.visible = want === 'box'; }
    if (want === 'box' && P.box) {
      const a = this.bones['LeftHand'].getWorldPosition(_a), b = this.bones['RightHand'].getWorldPosition(_b);
      const mid = this.root.worldToLocal(_a.add(b).multiplyScalar(.5));
      P.box.position.set(mid.x, mid.y - .06, mid.z + .1);
    }
  }
}

const _ax = new THREE.Vector3(), _rq = new THREE.Quaternion(), _bw = new THREE.Quaternion(), _pi = new THREE.Quaternion();
/** rotate a bone about a world-space axis */
function rotWorld(bone: THREE.Bone | undefined, axis: THREE.Vector3, ang: number) {
  if (!bone) return;
  _rq.setFromAxisAngle(axis, ang); bone.getWorldQuaternion(_bw); bone.parent!.getWorldQuaternion(_pi).invert();
  bone.quaternion.copy(_pi.multiply(_rq.multiply(_bw))); bone.updateMatrixWorld(true);
}
const _RT = new THREE.Vector3(), _LT = new THREE.Vector3(), _bin = new THREE.Vector3(), _pole = new THREE.Vector3();
Person.prototype.benchPose = function (this: any, dt: number) {
  const on = this.benchMode && this.gestureT <= 0;
  this.ikW += ((on ? 1 : 0) - this.ikW) * Math.min(1, dt * 3.5);
  if (this.ikW < .01) { this.ikW = 0; return; }
  const B = this.bones, w = ease(Math.min(1, this.ikW)), root = this.root as THREE.Group;
  root.updateMatrixWorld(true);
  // lean in over the work and look down at the hands (person faces +z: +x is the rotation axis that tips the head forward)
  _ax.set(1, 0, 0).transformDirection(root.matrixWorld);
  const breathe = .015 * Math.sin(this.t * 1.7);
  for (const [n, a] of [['Spine', .05], ['Spine1', .06], ['Spine2', .06 + breathe], ['Neck', .05], ['Head', .13]] as [string, number][]) rotWorld(B[n], _ax, a * w);
  // work cycle: small screwing / fitting motions, and every few seconds a reach to a parts bin beside the bench
  this.ikT += dt * this.rate; const t = this.ikT;
  if (this.reachT < 0 && (this.nextReach -= dt) <= 0) { this.reachT = 0; this.reachSide = Math.random() < .6 ? 1 : -1; this.nextReach = 4 + Math.random() * 6; }
  let r = 0;
  if (this.reachT >= 0) {
    this.reachT += dt * this.rate; const T = this.reachT;
    r = T < .6 ? ease(T / .6) : T < .9 ? 1 : T < 1.5 ? 1 - ease((T - .9) / .6) : 0;
    if (T >= 1.5) this.reachT = -1;
  }
  const z = this.benchZ + .14, y = this.benchY + .05;
  _RT.set(-.08 + .016 * Math.cos(t * 6.5), y + .012 * Math.sin(t * 6.5), z + .015 * Math.sin(t * 2.3));
  _LT.set(.09 + .008 * Math.sin(t * 1.3), y + .004 * Math.sin(t * 2.1), z - .02);
  if (this.reachSide > 0) _RT.lerp(_bin.set(-.42, y + .09, z - .06), r); else _LT.lerp(_bin.set(.42, y + .09, z - .06), r);
  solveArm(B.RightArm, B.RightForeArm, B.RightHand, root.localToWorld(_RT), root.localToWorld(_pole.set(-.6, .95, -.35)), w);
  solveArm(B.LeftArm, B.LeftForeArm, B.LeftHand, root.localToWorld(_LT), root.localToWorld(_pole.set(.6, .95, -.35)), w);
};
declare module './people' { interface Person { benchPose(dt: number): void } }

/** A safety hard hat (dome, ridge, short all-round lip and a front peak), sized in metres and
 *  parented to the head bone, whose space may be scaled. */
/** characters with full hair need a slightly roomier shell so the hair doesn't poke through */
const HAT_FIT: Record<string, number> = { remy: 1.12, megan: 1.1, kate: 1.08 };
function hardHat(color: number, band: number, head: THREE.Bone, top?: THREE.Bone, fit = 1) {
  head.updateWorldMatrix(true, false);
  const ws = head.getWorldScale(new THREE.Vector3()).x || 1;
  const g = new THREE.Group(), shell = solid(color, .3, 0, { envMapIntensity: 1.1 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.112, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), shell);
  dome.scale.set(1, 1.05, 1.18);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(.118, .121, .014, 28), shell); lip.scale.set(1, 1, 1.2);
  const peak = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .01, 20, 1, false, -Math.PI * .42, Math.PI * .84), shell);
  peak.scale.set(1.25, 1, 1); peak.position.set(0, -.004, .1); peak.rotation.x = .12;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(.022, 16), solid(band, .5, 0)); badge.position.set(0, .055, .128); badge.rotation.x = -.45;
  g.add(dome, lip, peak, badge);
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  // seat the shell on the skull: the lip sits ~8 cm below the top of the head (HeadTop_End), whatever the character
  const topY = top ? top.position.y : .158 / ws + .08 / ws;
  g.position.set(0, topY - (.074 + .03 * (fit - 1)) / ws, 0); g.scale.setScalar(fit / ws); g.rotation.x = .05;
  return g;
}
