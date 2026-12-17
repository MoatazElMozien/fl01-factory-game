// Asset loading. Binary assets (GLB, HDR) ship as base64 text so the same build runs on
// GitHub Pages and on the claude.ai artifact host (which only serves text and images).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = 'assets/';
type Prog = (done: number, total: number, label: string) => void;

// overall progress across everything that loads at boot
const track = { done: 0, total: 0, listeners: [] as Prog[], label: '' };
export function onProgress(fn: Prog) { track.listeners.push(fn); }
function report(label = track.label) { track.label = label; for (const f of track.listeners) f(track.done, track.total, label); }

export async function fetchB64(path: string, sizeHint = 0, label = path): Promise<ArrayBuffer> {
  track.total += sizeHint; report(label);
  const res = await fetch(BASE + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const reader = res.body!.getReader(); const parts: Uint8Array[] = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    parts.push(value); got += value.length;
    if (sizeHint) { track.done += Math.min(value.length, Math.max(0, sizeHint - (got - value.length))); report(label); }
  }
  const txt = new TextDecoder().decode(await new Blob(parts as BlobPart[]).arrayBuffer()).trim();
  const bin = atob(txt), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

const gltf = new GLTFLoader(); gltf.setMeshoptDecoder(MeshoptDecoder);
export async function loadGLB(name: string, sizeHint = 0, label = name) {
  const buf = await fetchB64(`models/${name}.glb.txt`, sizeHint, label);
  return await gltf.parseAsync(buf, '');
}
export async function loadHDR(name: string, sizeHint = 0) {
  const buf = await fetchB64(`env/${name}.hdr.txt`, sizeHint, 'Sky lighting');
  // hand the decoded bytes to the stock loader through a blob URL, so orientation and format match three.js exactly
  const url = URL.createObjectURL(new Blob([buf]));
  const t = await new HDRLoader().loadAsync(url);
  URL.revokeObjectURL(url);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// ---------------- PBR texture sets: <name>_col.jpg, <name>_nor.jpg, <name>_arm.jpg
const texLoader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
export let maxAniso = 4;
export function setAniso(n: number) { maxAniso = n; }
function tex(file: string, srgb: boolean) {
  let t = texCache.get(file);
  if (!t) {
    track.total += 1; report('Textures');
    t = texLoader.load(BASE + 'tex/' + file, () => { track.done += 1; report('Textures'); }, undefined, () => { track.done += 1; report('Textures'); });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texCache.set(file, t);
  }
  return t;
}
export interface PBROpts { color?: number; rough?: number; metal?: number; normal?: number; env?: number; side?: THREE.Side; paint?: boolean }
const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** A physically based material from a texture set. UVs are expected in metres (see boxUV), `tile` = metres per texture repeat. */
export function pbr(set: string, tile = 2, o: PBROpts = {}) {
  const key = set + tile + JSON.stringify(o);
  let m = matCache.get(key); if (m) return m;
  const rep = (t: THREE.Texture) => { const c = t.clone(); c.repeat.set(1 / tile, 1 / tile); c.needsUpdate = true; return c; };
  const arm = rep(tex(`${set}_arm.jpg`, false));
  m = new THREE.MeshStandardMaterial({
    map: o.paint ? null : rep(tex(`${set}_col.jpg`, true)), normalMap: rep(tex(`${set}_nor.jpg`, false)),
    aoMap: arm, roughnessMap: arm, metalnessMap: arm,
    color: o.color ?? 0xffffff, roughness: o.rough ?? 1, metalness: o.metal ?? 1,
    envMapIntensity: o.env ?? 1, side: o.side ?? THREE.FrontSide
  });
  m.normalScale.setScalar(o.normal ?? 1);
  matCache.set(key, m); return m;
}
/** Plain coloured PBR material (for painted parts, plastics, people). */
export function solid(color: number, rough = .6, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = `solid${color}_${rough}_${metal}_${JSON.stringify(extra)}`;
  let m = matCache.get(key); if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  matCache.set(key, m); return m;
}

/** World-space box mapping: writes `uv` (and `uv1` for the AO map) in metres from each vertex's
 *  world position, picking the projection plane from the dominant normal axis. Works for the
 *  flat-shaded Revit geometry, which has no usable UVs of its own. */
export function boxUV(mesh: THREE.Mesh) {
  const g = mesh.geometry as THREE.BufferGeometry;
  const pos = g.attributes.position, nor = g.attributes.normal; if (!pos || !nor) return;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(m);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(m); n.fromBufferAttribute(nor, i).applyMatrix3(nm);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (ay >= ax && ay >= az) { uv[i * 2] = p.x; uv[i * 2 + 1] = p.z; }
    else if (ax >= az) { uv[i * 2] = p.z; uv[i * 2 + 1] = p.y; }
    else { uv[i * 2] = p.x; uv[i * 2 + 1] = p.y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
}
/** Same idea for procedurally built planes/boxes placed in world space. */
export function boxUVWorld(mesh: THREE.Mesh) { boxUV(mesh); }
