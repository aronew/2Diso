import * as THREE from 'three';
export let LIGHT_SCALE = 9;
export function setLightScale(v) { LIGHT_SCALE = v; }
// Fixed-size point-light pool: shaders compile once; requests are prioritised by distance to focus.
export class LightPool {
  constructor(scene, n = 14) {
    this.lights = []; this.req = []; this.statics = [];
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffffff, 0, 6, 1.2); l.castShadow = false; scene.add(l); this.lights.push(l); }
  }
  addStatic(x, y, z, color, intensity, dist, flicker = 0) { const s = { pos: new THREE.Vector3(x, y, z), color: new THREE.Color(color), intensity, dist, flicker, ph: Math.random() * 10 }; this.statics.push(s); return s; }
  clearStatics() { this.statics.length = 0; }
  // transient light for one frame
  push(x, y, z, color, intensity, dist) { this.req.push({ x, y, z, color, intensity, dist, pri: 1 }); }
  update(focus, t) {
    const all = this.req;
    for (const s of this.statics) {
      const d = (s.pos.x - focus.x) ** 2 + (s.pos.z - focus.z) ** 2; if (d > 26 * 26) continue;
      let k = 1; if (s.flicker) k = 1 - s.flicker * (0.5 + 0.5 * Math.sin(t * 13 + s.ph) * Math.sin(t * 7.3 + s.ph * 2));
      all.push({ x: s.pos.x, y: s.pos.y, z: s.pos.z, color: s.color, intensity: s.intensity * k, dist: s.dist, pri: 0, d });
    }
    for (const r of all) if (r.d === undefined) r.d = (r.x - focus.x) ** 2 + (r.z - focus.z) ** 2 - 40; // transients win
    all.sort((a, b) => a.d - b.d);
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], r = all[i];
      if (!r) { l.intensity = 0; continue; }
      l.position.set(r.x, r.y, r.z); l.color.set(r.color); l.intensity = r.intensity * LIGHT_SCALE; l.distance = r.dist;
    }
    this.req = [];
  }
}
