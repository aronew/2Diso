import * as THREE from 'three';
// Ground telegraphs: crisp outline + fill that grows to show exact timing (fill complete = hit).
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`;
const FS = `
uniform float uShape, uProg, uArc, uTime, uAlpha; uniform vec3 uCol; varying vec2 vUv;
void main(){
  vec2 p = vUv * 2. - 1.; float inside = 0., edge = 0., fill = 0.;
  if (uShape < 0.5) { float d = length(p); inside = step(d, 1.); edge = step(0.9, d) * inside; fill = step(d, uProg); }
  else if (uShape < 1.5) { inside = step(abs(p.y), 1.) * step(abs(p.x), 1.); edge = inside * max(step(0.82, abs(p.y)), step(0.985, abs(p.x))); fill = step((p.x + 1.) * 0.5, uProg) * inside; }
  else if (uShape < 2.5) { float d = length(p); float a = atan(p.y, p.x); inside = step(d, 1.) * step(abs(a), uArc * 0.5); edge = inside * max(step(0.92, d), step(uArc*0.5 - 0.06, abs(a))); fill = step(d, uProg) * inside; }
  else { inside = step(abs(p.x), 1.) * step(abs(p.y), 1.); edge = inside * step(0.86, max(abs(p.x), abs(p.y))); fill = step(max(abs(p.x),abs(p.y)), uProg) * inside; }
  if (inside < 0.5) discard;
  // diagonal hazard stripes in the unfilled region: non-colour cue for accessibility
  float stripe = step(0.5, fract((vUv.x + vUv.y) * 6. - uTime * 1.5));
  float dith = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) * 0.5)); float a = edge * 0.95 + fill * (0.18 + dith * 0.14) + (1. - fill) * stripe * 0.10 + 0.05;
  vec3 c = uCol * (edge > 0.5 ? 1.6 : 0.9) + (edge > 0.5 && uProg > 0.97 ? vec3(0.6, 0.5, 0.4) : vec3(0.));
  gl_FragColor = vec4(c, a * uAlpha);
}`;
const SHAPE = { circle: 0, line: 1, cone: 2, square: 3 };
export class Telegraphs {
  constructor(scene) { this.scene = scene; this.list = []; this.geo = new THREE.PlaneGeometry(1, 1); this.geo.rotateX(-Math.PI / 2); }
  add(o) {
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, uniforms: { uShape: { value: SHAPE[o.shape] }, uProg: { value: 0 }, uArc: { value: o.arc || 1.5 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uCol: { value: new THREE.Color(o.col || 0xffa21a) } } });
    const m = new THREE.Mesh(this.geo, mat); m.layers.set(1); m.renderOrder = 5; this.scene.add(m);
    const t = { ...o, mesh: m, mat, t: 0, dead: false }; this.list.push(t); this.place(t); return t;
  }
  place(t) {
    const m = t.mesh; const y = 0.035;
    if (t.follow) { t.x = t.follow.pos.x; t.z = t.follow.pos.z; }
    if (t.shape === 'circle' || t.shape === 'square') { m.position.set(t.x, y, t.z); m.scale.set(t.r * 2, 1, t.r * 2); m.rotation.y = 0; }
    else if (t.shape === 'line') { m.position.set(t.x + Math.cos(t.ang) * t.len / 2, y, t.z + Math.sin(t.ang) * t.len / 2); m.scale.set(t.len, 1, t.w); m.rotation.y = -t.ang; }
    else if (t.shape === 'cone') { m.position.set(t.x, y, t.z); m.scale.set(t.r * 2, 1, t.r * 2); m.rotation.y = -t.ang; }
  }
  update(dt, time) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i]; t.t += dt * (t.owner && t.owner.timeScale !== undefined && !t.owner.dead ? t.owner.timeScale : 1); const u = Math.min(1, t.t / t.dur);
      t.mat.uniforms.uProg.value = t.shape === 'line' ? u : u; t.mat.uniforms.uTime.value = time;
      if (t.follow && t.follow.dead) t.dead = true;
      this.place(t);
      if (t.t > t.dur) { t.mat.uniforms.uAlpha.value = Math.max(0, 1 - (t.t - t.dur) / 0.12); }
      if (t.dead || t.t > t.dur + 0.12) { this.scene.remove(t.mesh); t.mat.dispose(); this.list.splice(i, 1); }
    }
  }
  clear() { for (const t of this.list) { this.scene.remove(t.mesh); t.mat.dispose(); } this.list.length = 0; }
}
