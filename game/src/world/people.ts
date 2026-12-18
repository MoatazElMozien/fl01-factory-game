// Skinned, animated people: six Mixamo characters sharing one set of Mixamo motion clips.
// Every clip was exported from the same rig (Remy), so bone rotations transfer directly; the Hips
// translation track is rescaled per character so shorter or taller people keep their feet on the floor.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB, solid } from '../engine/assets';

const CHARS: [string, number, 'm' | 'f'][] = [
  ['remy', 590208, 'm'], ['josh', 558776, 'm'], ['brian', 324016, 'm'], ['leonard', 571248, 'm'], ['megan', 627024, 'f'], ['kate', 556516, 'f']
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
  constructor(band: number, hat: number | null = 0xffb300, opts: { char?: string } = {}) {
    const names = Object.keys(chars);
    this.char = opts.char ?? names[nextChar++ % names.length];
    const def = chars[this.char];
    const m = SkeletonUtils.clone(def.scene) as THREE.Object3D;
    m.scale.setScalar(def.scale);
    m.traverse(o => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) {
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; this.meshes.push(mesh);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && 'envMapIntensity' in mat) { mat.envMapIntensity = .7; mat.metalness = Math.min(mat.metalness, .1); }
      }
      if ((o as THREE.Bone).isBone) this.bones[o.name.replace('mixamorig', '').replace(':', '')] = o as THREE.Bone;
    });
    this.root.add(m);
    const head = this.bones['Head'];
    if (head && hat !== null) head.add(hardHat(hat, band, head));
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
  gesture(name: string) {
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
      case 'work': return this.workClip;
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
    else if (this.state === 'work' && (this.nextAlt -= dt) <= 0) {
      this.nextAlt = 9 + Math.random() * 14; const alt = ALT[this.workClip];
      if (alt) this.gesture(alt[Math.floor(Math.random() * alt.length)]);
    }
    const base = CLIP_SPEED[this.curName === 'fwalk' ? 'fwalk' : this.curName];
    if (this.cur) this.cur.timeScale = base ? Math.min(2.2, Math.max(.4, this.moveSpeed / base)) : this.rate;
    this.mixer.update(dt * this.speed);
    // props follow what the body is doing
    const want = PROP[this.curName] ?? null, P = this.props;
    if (P.part) { P.part.visible = want === 'part'; P.tablet.visible = want === 'tablet'; P.box.visible = want === 'box'; }
    if (want === 'box' && P.box) {
      const a = this.bones['LeftHand'].getWorldPosition(_a), b = this.bones['RightHand'].getWorldPosition(_b);
      const mid = this.root.worldToLocal(_a.add(b).multiplyScalar(.5));
      P.box.position.set(mid.x, mid.y - .06, mid.z + .1);
    }
  }
}

/** A safety hard hat (dome, ridge, short all-round lip and a front peak), sized in metres and
 *  parented to the head bone, whose space may be scaled. */
function hardHat(color: number, band: number, head: THREE.Bone) {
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
  g.position.set(0, .158 / ws, .012 / ws); g.scale.setScalar(1 / ws); g.rotation.x = -.08;
  return g;
}
