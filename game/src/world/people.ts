// Skinned, animated workers (rigged humanoid with idle / walk / run clips).
// A "working" pose is layered on top of idle by driving the arm bones after the mixer runs.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { loadGLB, solid } from '../engine/assets';

let base: { scene: THREE.Object3D; clips: THREE.AnimationClip[] } | null = null;
export async function loadPeople() {
  const g = await loadGLB('worker', 973980, 'Workers');
  base = { scene: g.scene, clips: g.animations };
}
export type PState = 'idle' | 'walk' | 'run' | 'work' | 'sit' | 'wave' | 'push';
export class Person {
  root = new THREE.Group(); mixer: THREE.AnimationMixer; actions: Record<string, THREE.AnimationAction> = {};
  state: PState = 'idle'; t = Math.random() * 10; speed = 1;
  bones: Record<string, THREE.Bone> = {};
  constructor(shirt: number, hat: number | null = 0xffcc33, opts: { hiVis?: boolean; pants?: number } = {}) {
    const m = SkeletonUtils.clone(base!.scene) as THREE.Object3D;
    m.traverse(o => {
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) {
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
        const name = (mesh.material as THREE.Material).name || '';
        mesh.material = /Joints/i.test(name) ? solid(opts.pants ?? 0x2b313b, .6, .1) : solid(shirt, .55, .05);
      }
      if ((o as THREE.Bone).isBone) this.bones[o.name.replace('mixamorig', '').replace(':', '')] = o as THREE.Bone;
    });
    this.root.add(m);
    // hard hat on the head bone (bone space is in centimetre-ish units of the rig, so scale it up)
    const head = this.bones['Head'];
    if (head && hat !== null) {
      const helmet = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), solid(hat, .35, 0));
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 12.5, 1.2, 18), solid(hat, .35, 0));
      dome.position.y = 12; brim.position.set(0, 12, 2.5); brim.scale.set(1, 1, 1.15);
      helmet.add(dome, brim); helmet.traverse(o => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).castShadow = true));
      head.add(helmet);
    }
    this.mixer = new THREE.AnimationMixer(m);
    for (const c of base!.clips) this.actions[c.name] = this.mixer.clipAction(c);
    this.play('idle', 0);
  }
  private cur?: THREE.AnimationAction;
  play(name: string, fade = .25) {
    const a = this.actions[name] || this.actions['idle']; if (!a || a === this.cur) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }
  set(state: PState) {
    if (state === this.state) return; this.state = state;
    this.play(state === 'walk' || state === 'push' ? 'walk' : state === 'run' ? 'run' : 'idle');
  }
  update(dt: number) {
    this.t += dt;
    this.mixer.update(dt * this.speed);
    const b = this.bones;
    // procedural layers on top of the clip
    if (this.state === 'work') {
      const s = Math.sin(this.t * 3.2), c = Math.cos(this.t * 2.6);
      rot(b['RightArm'], .2, 0, 1.05 + s * .08); rot(b['RightForeArm'], 0, 0, .9 + c * .25);
      rot(b['LeftArm'], .2, 0, -1.05 - c * .08); rot(b['LeftForeArm'], 0, 0, -.9 - s * .25);
      rot(b['Spine1'], .18, 0, 0); rot(b['Head'], .25 + s * .05, s * .1, 0);
    } else if (this.state === 'push') {
      rot(b['RightArm'], -.1, 0, 1.15); rot(b['RightForeArm'], 0, 0, .35);
      rot(b['LeftArm'], -.1, 0, -1.15); rot(b['LeftForeArm'], 0, 0, -.35); rot(b['Spine1'], .2, 0, 0);
    } else if (this.state === 'wave') {
      rot(b['RightArm'], 0, 0, -.2 + Math.sin(this.t * 6) * .15); rot(b['RightForeArm'], 0, 0, 1.6);
    } else if (this.state === 'sit') {
      rot(b['LeftUpLeg'], -1.5, 0, 0); rot(b['RightUpLeg'], -1.5, 0, 0); rot(b['LeftLeg'], 1.5, 0, 0); rot(b['RightLeg'], 1.5, 0, 0);
      rot(b['RightArm'], .4, 0, 1.15); rot(b['LeftArm'], .4, 0, -1.15); rot(b['RightForeArm'], 0, 0, .6); rot(b['LeftForeArm'], 0, 0, -.6);
    }
  }
}
// add a local rotation on top of the animated pose
const e = new THREE.Euler(), q = new THREE.Quaternion();
function rot(bone: THREE.Bone | undefined, x: number, y: number, z: number) { if (!bone) return; e.set(x, y, z); q.setFromEuler(e); bone.quaternion.multiply(q); }
