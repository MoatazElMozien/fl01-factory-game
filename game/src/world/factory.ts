// The FL-01 building and equipment, from the team's Revit model (exported FBX -> GLB, true scale).
import * as THREE from 'three';
import { loadGLB, pbr, solid, boxUV } from '../engine/assets';
import { R, DEPT, PREFIX_DEPT, BLOCK, wallMeshes } from './layout';
import { textTex } from './site';
import { buildEquipment, buildDressing } from './equipment';
import { STATIONS, STAFF } from '../game/life';

export interface Equip { o: THREE.Mesh; code: string; name: string; dept: string | null; bb: THREE.Box3; kind: string }
export const factory = {
  root: null as THREE.Object3D | null, roof: [] as THREE.Mesh[], equipment: {} as Record<string, Equip>,
  zones: new THREE.Group(), floorArt: new THREE.Group(), signs: [] as THREE.Object3D[], eqBoxes: [] as { x0: number; x1: number; z0: number; z1: number; e: Equip }[],
  lights: new THREE.Group()
};

// machine paint schemes (illustrative; close to each maker's usual colours)
const MACHINE_PAINT: [RegExp, number][] = [
  [/Haas/, 0xcfd4d9], [/Shibaura/, 0xc8cdd2], [/HARSLE/, 0x2f5fa8], [/Hoston/, 0x1f6aa5], [/Creusen/, 0x3f8f5a],
  [/Shini/, 0x2d6db5], [/Hakko FA|fume/i, 0x3b4048], [/Hakko FX/, 0x2f343b], [/Compressor/, 0x2f6fb0]
];
function kindOf(name: string): string {
  if (/Haas|Shibaura|HARSLE|Hoston|Creusen|Shini|Hakko|Compressor|press/i.test(name)) return 'machine';
  if (/reserve|envelope|space$|container space/i.test(name) && !/spinner/i.test(name)) return 'reserve';
  if (/rack|shelf|rows?$|supermarket/i.test(name)) return 'rack';
  if (/tote|bin|container|pallet/i.test(name)) return 'tote';
  if (/trolley|cart/i.test(name)) return 'cart';
  if (/locker/i.test(name)) return 'locker';
  if (/chair|bench$|Changing bench|Three-place/i.test(name)) return 'seat';
  if (/WC|basin|water point/i.test(name)) return 'ceramic';
  if (/table|desk|bench|station|fixture|check|inspection|kit$|couch|Pantry|filing|panel/i.test(name)) return 'bench';
  return 'bench';
}

export async function buildFactory(scene: THREE.Scene) {
  const gltf = await loadGLB('factory', 6478668, 'Revit model');
  const root = gltf.scene; root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = []; root.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });

  // materials (texture scale in metres per repeat)
  const floor = pbr('floor_stores', 3, { color: 0xaab0b5, normal: .5, rough: .7 });
  const wallX = pbr('corrugated', 2.4, { color: 0xffffff, normal: .8, metal: .45, rough: .9 });
  const roof = pbr('corrugated', 2.2, { color: 0x9fb4cf, side: THREE.DoubleSide, env: .8, metal: .6 });
  const steel = pbr('paint_metal', 1.2, { color: 0x9aa3ad, paint: true, metal: .5, rough: .8 });
  const rackBlue = pbr('paint_metal', 1.5, { color: 0x2b5fb5, paint: true, metal: .25, rough: .9 });
  const benchTop = pbr('paint_metal2', 1.2, { color: 0xc3c9d0, paint: true, metal: .25, rough: .9 });
  const plasticBlue = pbr('plastic', 1, { color: 0x2f73d6, metal: 0 });
  const plasticGrey = pbr('plastic2', 1, { color: 0x8d949c, metal: 0 });
  const ceramic = solid(0xf7f7f5, .2, 0);
  const seat = solid(0x30353d, .55, 0);
  const locker = pbr('paint_metal2', 1, { color: 0x8fa9c6, paint: true, metal: .25, rough: .9 });
  const reserve = new THREE.MeshStandardMaterial({ color: 0x8fb6ff, transparent: true, opacity: .14, depthWrite: false, roughness: .2 });

  // Walls are split by height with world-space clipping planes, so one Revit wall mesh reads as
  // concrete block below, a steel flashing band, profiled cladding above and a high window strip
  // (exterior), or a painted block dado with plaster above (interior).
  const floorY = Math.max(0, ...meshes.filter(m => /^Floor/.test((m.userData.name || m.name || '').trim())).map(m => new THREE.Box3().setFromObject(m).max.y));
  const band = (mat: THREE.Material, lo: number, hi: number) => {
    const m = mat.clone(); m.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -(floorY + lo)), new THREE.Plane(new THREE.Vector3(0, -1, 0), floorY + hi)]; return m;
  };
  const blockX = pbr('block', 1.6, { color: 0xd8d4cc, normal: 1.1, metal: 0 });
  const blockI = pbr('block', 1.6, { color: 0xffffff, normal: .6, metal: 0, env: 1.3 });
  const clad = pbr('corrugated', 2.4, { color: 0xcfd6dd, normal: .9, metal: .5, rough: .85 });
  const flashing = solid(0x5d646c, .45, .6);
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb8cc, roughness: .06, metalness: .85, envMapIntensity: 1.4 });
  const mullion = solid(0x3b4148, .5, .5);
  const plaster = solid(0xf5f3ee, .9);
  const skirting = solid(0x6b7178, .6, .2);
  const WALL_TOP = 30;
  const dressWall = (o: THREE.Mesh, ext: boolean) => {
    const layers: [THREE.Material, number, number][] = ext
      ? [[blockX, -1, 1.8], [flashing, 1.8, 1.92], [clad, 1.92, 4.7], [mullion, 4.7, 4.78], [glass, 4.78, 5.55], [mullion, 5.55, 5.63], [clad, 5.63, WALL_TOP]]
      : [[skirting, -1, .12], [blockI, .12, 1.25], [flashing, 1.25, 1.29], [plaster, 1.29, WALL_TOP]];
    o.material = band(layers[0][0], layers[0][1], layers[0][2]);
    for (const [mat, lo, hi] of layers.slice(1)) {
      const c = new THREE.Mesh(o.geometry, band(mat, lo, hi)); c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale);
      c.castShadow = true; c.receiveShadow = true; o.parent!.add(c);
    }
  };

  for (const o of meshes) {
    const n = (o.userData.name || o.name || '').trim();
    const bb = new THREE.Box3().setFromObject(o), h = bb.max.y - bb.min.y;
    const code = n.split(' - ')[0].trim(), name = n.split(' - ').slice(1).join(' - ').trim();
    o.castShadow = true; o.receiveShadow = true;
    if (/roof/i.test(n)) { boxUV(o); o.material = roof; o.castShadow = false; factory.roof.push(o); continue; }
    if (/Wall/.test(n)) { boxUV(o); wallMeshes.push(o); dressWall(o, /exterior/.test(n)); continue; }
    if (/^Floor/.test(n)) { boxUV(o); o.material = floor; o.castShadow = false; continue; }
    if (/PAD/.test(n)) { o.visible = false; continue; }
    if (/^CN-DETAIL/.test(n)) { o.visible = false; continue; }
    const dept = code === 'SEC-K' ? null : PREFIX_DEPT[code.slice(0, 2)] ?? null;
    if (h < .06) { // floor zone from Revit: access / staging areas, shown in map view
      o.material = new THREE.MeshBasicMaterial({ color: dept ? DEPT[dept][1] : 0x8fb6ff, transparent: true, opacity: .28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      o.position.y += .02; o.castShadow = false; o.renderOrder = 2; factory.zones.add(o.clone()); o.visible = false; continue;
    }
    if (code === 'SEC-K') { boxUV(o); o.material = wallX; continue; }
    const kind = kindOf(name); boxUV(o);
    switch (kind) {
      case 'machine': {
        const paint = MACHINE_PAINT.find(([re]) => re.test(name))?.[1] ?? 0xdfe3e6;
        o.material = pbr('paint_metal', 1.5, { color: paint, env: 1.1, paint: true, metal: .35, rough: .75 }); break;
      }
      case 'reserve': o.material = reserve; o.castShadow = false; break;
      case 'rack': o.material = rackBlue; break;
      case 'tote': o.material = /pallet/i.test(name) ? pbr('wood', 1, { color: 0xd6b48a }) : /scrap|chip|waste/i.test(name) ? plasticGrey : plasticBlue; break;
      case 'cart': o.material = steel; break;
      case 'locker': o.material = locker; break;
      case 'seat': o.material = seat; break;
      case 'ceramic': o.material = ceramic; break;
      default: o.material = benchTop;
    }
    const e: Equip = { o, code, name, dept, bb, kind };
    factory.equipment[code] = e;
    if (h > .25 && kind !== 'reserve') factory.eqBoxes.push({ x0: bb.min.x - .05, x1: bb.max.x + .05, z0: bb.min.z - .05, z1: bb.max.z + .05, e });
  }
  scene.add(root); factory.root = root;
  // game-only change from the report: AS-1 becomes three 1.0 x 0.75 m stations side by side (70 cm per
  // operator on the shared bench is below ergonomic width); same department area, same depth
  const as1 = factory.equipment['AS-1'];
  if (as1) {
    const cx = (as1.bb.min.x + as1.bb.max.x) / 2, cz = (as1.bb.min.z + as1.bb.max.z) / 2;
    as1.bb.min.set(cx - 1.7, as1.bb.min.y, cz - .375); as1.bb.max.set(cx + 1.7, as1.bb.max.y, cz + .375);
    as1.name = 'Final assembly stations S1 · S2 · S3';
    const box = factory.eqBoxes.find(q => q.e === as1); if (box) Object.assign(box, { x0: cx - 1.75, x1: cx + 1.75, z0: cz - .43, z1: cz + .43 });
    as1.o.scale.x *= 3.4 / 2.1; // keep the pick box matching the new footprint
  }
  const spots = [...STATIONS.map(st => ({ eq: st.eq as string, p: R(st.at[0], st.at[1]) })), ...STAFF.map(([x, y, eq]) => ({ eq, p: R(x, y) }))].map(o => ({ eq: o.eq, x: o.p.x, z: o.p.z }));
  scene.add(buildEquipment(factory.equipment, floorY, spots), buildDressing(floorY));
  floorArt(); lights();
  scene.add(factory.zones, factory.floorArt, factory.lights);
  return factory;
}

// painted department areas, aisle lines and floor lettering (from the block layout)
function floorArt() {
  const g = factory.floorArt;
  const flat = (x0: number, y0: number, x1: number, y1: number, mat: THREE.Material, h: number) => {
    const geo = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0)), uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + (x0 + x1) / 2, p.getY(i) + (y0 + y1) / 2);   // UVs in metres
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2; m.position.copy(R((x0 + x1) / 2, (y0 + y1) / 2, h)); m.receiveShadow = true; g.add(m); return m;
  };
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: .5, polygonOffset: true, polygonOffsetFactor: -1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf0f0ea, roughness: .5, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const [code, b] of Object.entries(BLOCK)) {
    // thin coloured border marks each department's floor area, like taped floor lines
    const c = new THREE.MeshStandardMaterial({ color: DEPT[code][1], roughness: .55, polygonOffset: true, polygonOffsetFactor: -1 });
    const t = .08;
    flat(b.x0 + .15, b.y1 - .15 - t, b.x1 - .15, b.y1 - .15, c, .006); flat(b.x0 + .15, b.y0 + .15, b.x1 - .15, b.y0 + .15 + t, c, .006);
    flat(b.x0 + .15, b.y0 + .15, b.x0 + .15 + t, b.y1 - .15, c, .006); flat(b.x1 - .15 - t, b.y0 + .15, b.x1 - .15, b.y1 - .15, c, .006);
    if (b.x1 - b.x0 < 3) continue;
    const tex = textTex([{ t: `${code} · ${DEPT[code][0].toUpperCase()}`, s: 44 }], { w: 640, h: 90, color: 'rgba(25,30,40,.7)' });
    const w = Math.min(b.x1 - b.x0 - .6, 5.6);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 90 / 640), new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: .6 }));
    m.rotation.set(-Math.PI / 2, 0, b.band === 'N' ? 0 : Math.PI); m.position.copy(R((b.x0 + b.x1) / 2, b.band === 'N' ? -8.45 : -13.55, .012)); g.add(m);
    // hanging department sign
    // double-faced sign: two single-sided panels back to back so both sides read correctly
    const s = new THREE.Group(), face = new THREE.MeshStandardMaterial({ map: textTex([{ t: code, s: 52, c: '#ffb347' }, { t: DEPT[code][0], s: 40 }], { bg: 'rgba(16,20,28,.94)', w: 420, h: 160 }), roughness: .6 });
    const f1 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .84), face), f2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, .84), face);
    f1.position.z = .01; f2.position.z = -.01; f2.rotation.y = Math.PI; s.add(f1, f2);
    s.position.copy(R((b.x0 + b.x1) / 2, b.band === 'N' ? -8.6 : -13.4, 4.4)); g.add(s); factory.signs.push(s);
    for (const dx of [-.9, .9]) { const wire = new THREE.Mesh(new THREE.BoxGeometry(.01, 1.3, .01), solid(0x333333)); wire.position.copy(s.position).add(new THREE.Vector3(dx, 1.07, 0)); g.add(wire); }
  }
  // 4 m main aisle: anti-slip surface, yellow edge lines, dashed centre line (two-way cart traffic)
  flat(.2, -12.98, 55.8, -9.02, pbr('floor_antislip', 2, { color: 0xc9ccd0, normal: .7 }), .004);
  for (const y of [-9.05, -12.95]) flat(.2, y - .05, 55.8, y + .05, yellow, .008);
  for (let x = 1; x < 55; x += 2.2) flat(x, -11.03, x + 1.1, -10.97, white, .008);
  // pedestrian crossings at the staff corridor and the dispatch side
  for (const cx of [52.7, 43]) for (let i = 0; i < 6; i++) flat(cx - .9, -9.3 - i * .65, cx + .9, -9.6 - i * .65, white, .009);
}

// high-bay LED fixtures under the roof: emissive panels (bloom makes them glow); light comes from sky + sun
function lights() {
  const panel = solid(0xffffff, .3, 0, { emissive: 0xfff6e6, emissiveIntensity: 2.2 });
  const housing = solid(0x5a636d, .4, .7);
  const geo = new THREE.BoxGeometry(1.2, .06, .3), hg = new THREE.BoxGeometry(1.26, .08, .36);
  const pts: THREE.Vector3[] = [];
  for (let x = 3; x < 55; x += 6) for (const y of [-4.5, -11, -18.5]) pts.push(R(x, y, 5.5));
  const im = new THREE.InstancedMesh(geo, panel, pts.length), ih = new THREE.InstancedMesh(hg, housing, pts.length), m4 = new THREE.Matrix4();
  pts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m4); m4.makeTranslation(p.x, p.y + .06, p.z); ih.setMatrixAt(i, m4); });
  factory.lights.add(im, ih);
}
export function setRoofVisible(v: boolean) { for (const r of factory.roof) r.visible = v; factory.lights.visible = v; }
