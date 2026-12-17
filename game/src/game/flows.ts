// Factorio-style flow overlay: the from-to chart as animated arrows on the floor (map view + Info)
import * as THREE from 'three';
import { LEGS } from '../sim/core.js';
import { R, BLOCK } from '../world/layout';

export const flows = { group: new THREE.Group(), tex: null as THREE.CanvasTexture | null };
function arrowTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,190,60,0)'; g.fillRect(0, 0, 64, 32);
  g.fillStyle = 'rgba(255,170,40,.95)'; g.beginPath(); g.moveTo(14, 4); g.lineTo(40, 16); g.lineTo(14, 28); g.lineTo(24, 16); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function buildFlows(scene: THREE.Scene) {
  flows.tex = arrowTex();
  // aggregate trips per department pair
  const agg = new Map<string, number>();
  for (const l of LEGS as any[]) { const k = l[0] + '>' + l[1]; agg.set(k, (agg.get(k) || 0) + l[2]); }
  const door = (c: string) => { const b = BLOCK[c]; return { x: (b.x0 + b.x1) / 2, y: b.band === 'N' ? -8.3 : -13.7 }; };
  for (const [k, trips] of agg) {
    const [a, b] = k.split('>'); if (!BLOCK[a] || !BLOCK[b]) continue;
    const A = door(a), B = door(b), lane = B.x >= A.x ? -11.6 : -10.4, line = ['09', '10', '11', '12'].includes(a) && ['10', '11', '12', '13'].includes(b);
    const pts = line ? [[A.x, -14.6], [B.x, -14.6]] : [[A.x, A.y], [A.x, lane], [B.x, lane], [B.x, B.y]];
    const w = .3 + Math.min(.7, trips * .08);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = R(pts[i][0], pts[i][1], .03 + (trips % 3) * .002), p1 = R(pts[i + 1][0], pts[i + 1][1], .03), L = p0.distanceTo(p1); if (L < .05) continue;
      const t = flows.tex!.clone(); t.repeat.set(L / .9, 1); t.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L, w), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      m.rotation.set(-Math.PI / 2, 0, Math.atan2(-(p1.z - p0.z), p1.x - p0.x)); m.position.copy(p0.clone().add(p1).multiplyScalar(.5)); m.renderOrder = 3;
      (m.userData as any).tex = t; flows.group.add(m);
    }
  }
  flows.group.visible = false; scene.add(flows.group);
}
export function updateFlows(dt: number, show: boolean) {
  flows.group.visible = show; if (!show) return;
  for (const m of flows.group.children) ((m.userData as any).tex as THREE.Texture).offset.x -= dt * .9;
}
