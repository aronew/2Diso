import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
// Chamfered boxes: one-segment rounded boxes give a real 45deg bevel on every edge, which the
// toon ramp turns into a 1px catch-light/shade band at the 640x360 render resolution.
const cache = new Map();
export function cbox(w, h, d) {
  const m = Math.min(w, h, d); if (m < 0.07) return boxCached(w, h, d);
  const r = Math.min(0.045, m * 0.22); const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!cache.has(k)) { const gm = new RoundedBoxGeometry(w, h, d, 1, r); gm.userData.shared = true; cache.set(k, gm); } return cache.get(k);
}
const bcache = new Map();
function boxCached(w, h, d) { const k = `${w}|${h}|${d}`; if (!bcache.has(k)) { const gm = new THREE.BoxGeometry(w, h, d); gm.userData.shared = true; bcache.set(k, gm); } return bcache.get(k); }
// tapered block: a box whose top face is scaled (for limbs, crowns, pauldron lames)
export function taper(w, h, d, top = 0.7, topD = top) {
  const g = new THREE.BoxGeometry(w, h, d); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * top); p.setZ(i, p.getZ(i) * topD); }
  g.computeVertexNormals(); return g;
}
