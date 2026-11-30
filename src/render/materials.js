import * as THREE from 'three';
import { gradientMap } from './textures.js';
// Material factory: toon-banded lit surfaces + HDR emissive surfaces (feed bloom).
export const GRAD = gradientMap([0.14, 0.34, 0.62, 1.0]);
// Panel-detail multiplier map (linear, 16x16): 1px dark seam, top/left bevel highlight, bottom/right shade,
// corner rivets. Mapped per box face (UV 0..1) it turns flat primitives into plated, bevelled parts.
function makeDetail(kind) {
  const S = 16, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0.86;
    if (x === 0 || y === 0 || x === S - 1 || y === S - 1) v = 0.5; // seam
    else if (y === S - 2 || x === 1) v = 1.0; // bevel catch-light (top & left in iso view)
    else if (y === 1 || x === S - 2) v = 0.68; // bevel shade
    if (kind === 'plate') { if ((x === 3 || x === S - 4) && (y === 3 || y === S - 4)) v = 1.0; if ((x === 4 || x === S - 3) && (y === 2 || y === S - 5)) v = 0.6; if (y === 8 && x > 4 && x < 11) v = 0.72; }
    if (kind === 'boss') { // pixel-authored plating: 0.15 seams, 1px top highlight lines, rivets, hard 2-step soot band (matches toon banding)
      v = 0.7; if (x === 0 || y === 0) v = 0.15; else if (y === S - 1) v = 1.0; else if (x === 1) v = 0.92; else if (x === S - 1 || y === 1) v = 0.5;
      if ((x === 3 || x === 12) && (y === 12)) v = 1.0; if ((x === 3 || x === 12) && y === 11) v = 0.35;
      if (y < 5 && v > 0.4) v *= 0.7; if (y < 3 && ((x * 7 + y * 3) % 5 === 0)) v *= 0.75; }
    if (kind === 'stone') { const n = ((x * 7 + y * 13) % 11) / 11; v *= 0.9 + n * 0.12; if ((x + y * 3) % 17 === 0) v = 0.62; }
    const b = Math.round(Math.min(1, v) * 255); d.set([b, b, b, 255], (y * S + x) * 4);
  }
  const t = new THREE.DataTexture(d, S, S); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
export const DETAIL = { plate: makeDetail('plate'), bevel: makeDetail('bevel'), stone: makeDetail('stone'), boss: makeDetail('boss') };
DETAIL.boss.wrapS = DETAIL.boss.wrapT = THREE.RepeatWrapping; DETAIL.boss.repeat.set(2, 2); // one panel = 1/4 of a face, so seams land on whole pixels
// toon material with panel detail; colour is lifted ~16% to compensate for the 0.86 base multiplier
export function toonD(color, kind = 'plate', opts = {}) { const c = new THREE.Color(color).multiplyScalar(1.16); return toon(c.getHex(), { ...opts, map: DETAIL[kind] }); }
const cache = new Map();
export function toon(color, opts = {}) {
  const key = 't' + color + JSON.stringify(Object.keys(opts).filter(k => k !== 'map').map(k => [k, opts[k]])) + (opts.map ? opts.map.uuid : '');
  if (!opts.unique && cache.has(key)) return cache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: GRAD, map: opts.map || null, transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.side || THREE.FrontSide });
  if (opts.emissive) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.emissiveIntensity ?? 1; }
  if (!opts.unique) cache.set(key, m); return m;
}
// emissive colour in HDR units (intensity > 1 blooms)
export function glow(color, intensity = 2.5, opts = {}) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  const m = new THREE.MeshBasicMaterial({ color: c, transparent: !!opts.transparent, opacity: opts.opacity ?? 1, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: opts.depthWrite ?? !opts.additive, side: opts.side || THREE.FrontSide, toneMapped: false });
  return m;
}
