// Renderer + post-processing. Quality tiers keep it light on laptops:
//   low    = no AO, no bloom, 1x pixel ratio, 2K shadows
//   medium = bloom + FXAA-free SMAA, 2K shadows
//   high   = GTAO ambient occlusion + bloom + SMAA, 4K shadows
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export type Quality = 'low' | 'medium' | 'high';
export class Renderer {
  renderer: THREE.WebGLRenderer;
  composer!: EffectComposer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  quality: Quality = 'high';
  private ao?: GTAOPass; private bloom?: UnrealBloomPass; private smaa?: SMAAPass; private rp!: RenderPass;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
    // the sun: one shadow-casting light that covers the whole site
    this.sun = new THREE.DirectionalLight(0xfff0dd, 2.6);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -70, right: 70, top: 55, bottom: -55, near: 1, far: 260 });
    this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.025; this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.setQuality(Renderer.detect());
    addEventListener('resize', () => this.resize());
  }
  static detect(): Quality {
    const coarse = matchMedia('(pointer:coarse)').matches;
    if (coarse || innerWidth < 900) return 'low';
    return 'high';
  }
  setQuality(q: Quality) {
    this.quality = q;
    const pr = Math.min(devicePixelRatio, q === 'high' ? 2 : q === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(pr);
    const ms = q === 'high' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.map?.dispose(); (this.sun.shadow as any).map = null; }
    this.buildComposer();
    this.resize();
  }
  private buildComposer() {
    this.composer?.dispose();
    const c = new EffectComposer(this.renderer);
    this.rp = new RenderPass(this.scene, this.camera); c.addPass(this.rp);
    this.ao = undefined; this.bloom = undefined; this.smaa = undefined;
    if (this.quality === 'high') {
      this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
      this.ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
      this.ao.blendIntensity = 0.85;
      c.addPass(this.ao);
    }
    if (this.quality !== 'low') {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.45, 2.2);
      c.addPass(this.bloom);
    }
    c.addPass(new OutputPass());
    if (this.quality !== 'low') { this.smaa = new SMAAPass(); c.addPass(this.smaa); }
    this.composer = c;
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  /** keep the shadow frustum centred where the camera is looking */
  followSun(focus: THREE.Vector3, dir: THREE.Vector3) {
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(dir, 120);
  }
  render() { this.composer.render(); }
}
