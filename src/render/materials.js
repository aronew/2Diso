import * as THREE from 'three';
import { gradientMap } from './textures.js';
// Material factory: toon-banded lit surfaces + HDR emissive surfaces (feed bloom).
export const GRAD = gradientMap([0.14, 0.34, 0.62, 1.0]);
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
