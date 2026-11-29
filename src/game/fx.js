import * as THREE from 'three';
import { glow } from '../render/materials.js';
// Particle + debris + decal system. Particles are pixel-sized GL points (square, crisp at low res).
const MAXP = 4000;
function makePoints(additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAXP * 3), col = new Float32Array(MAXP * 4), size = new Float32Array(MAXP);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec4 color; attribute float size; varying vec4 vC; varying float vS; void main(){ vC = color; vS = size; vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_PointSize = size; }`,
    fragmentShader: `varying vec4 vC; varying float vS; void main(){ if (vC.a <= 0.01) discard; if (vS >= 3.) { vec2 q = gl_PointCoord - 0.5; if (dot(q,q) > 0.25) discard; } gl_FragColor = vC; }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.layers.set(1); pts.renderOrder = additive ? 20 : 10;
  return { pts, geo, pos, col, size, n: 0 };
}
export class FX {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.parts = [];
    this.add = makePoints(true); this.norm = makePoints(false); scene.add(this.add.pts); scene.add(this.norm.pts);
    // debris + shells: instanced boxes with simple rigid-body-ish behaviour
    this.debrisMax = 260; const dg = new THREE.BoxGeometry(1, 1, 1);
    this.debrisMesh = new THREE.InstancedMesh(dg, new THREE.MeshToonMaterial({ color: 0xffffff }), this.debrisMax); this.debrisMesh.castShadow = true; this.debrisMesh.count = 0; this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.debrisMax * 3), 3); scene.add(this.debrisMesh); this.debris = [];
    // decals (scorch / oil) - flat quads
    this.decalMax = 120; const qg = new THREE.PlaneGeometry(1, 1); qg.rotateX(-Math.PI / 2);
    this.decalMesh = new THREE.InstancedMesh(qg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), this.decalMax); this.decalMesh.count = 0; this.decalMesh.layers.set(1); this.decalMesh.frustumCulled = false;
    this.decalMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.decalMax * 3), 3); scene.add(this.decalMesh); this.decals = []; this.decalIdx = 0;
    this.rings = []; this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._e = new THREE.Euler();
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 32); this.ringGeo.rotateX(-Math.PI / 2);
    this.ambient = null;
  }
  p(o) { // spawn particle
    if (this.parts.length >= MAXP * 1.8) return;
    o.vx ??= 0; o.vy ??= 0; o.vz ??= 0; o.life ??= 0.5; o.t = 0; o.size ??= 1; o.size1 ??= o.size; o.drag ??= 2; o.grav ??= 0; o.add ??= true;
    o.c0 ??= [1, 1, 1, 1]; o.c1 ??= [o.c0[0], o.c0[1], o.c0[2], 0]; this.parts.push(o);
  }
  // ---------- presets ----------
  muzzle(x, y, z, dx, dz, col, n = 8, power = 1) {
    for (let i = 0; i < n; i++) { const s = (Math.random() * 6 + 4) * power, a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.7;
      this.p({ x, y, z, vx: Math.cos(a) * s, vy: (Math.random() - 0.3) * 2, vz: Math.sin(a) * s, life: 0.08 + Math.random() * 0.1, size: 2 + Math.random() * 2 * power, size1: 1, drag: 12, c0: [col[0] * 3, col[1] * 3, col[2] * 3, 1], c1: [col[0], col[1] * 0.5, col[2] * 0.3, 0] }); }
    this.p({ x: x + dx * 0.15, y, z: z + dz * 0.15, life: 0.05, size: 6 * power, size1: 3, c0: [4, 3.5, 3, 1], c1: [col[0] * 2, col[1] * 2, col[2] * 2, 0] });
  }
  sparks(x, y, z, n, col, speed = 6, dir = null, spread = Math.PI) {
    for (let i = 0; i < n; i++) {
      const a = dir !== null ? dir + (Math.random() - 0.5) * spread : Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.p({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * speed * 0.7, vz: Math.sin(a) * s, grav: 18, drag: 1.5, life: 0.25 + Math.random() * 0.35, size: Math.random() < 0.3 ? 2 : 1, c0: [col[0] * 3.5, col[1] * 3.5, col[2] * 3.5, 1], c1: [col[0], col[1] * 0.4, col[2] * 0.2, 0], bounce: true });
    }
  }
  smoke(x, y, z, n, col = [0.08, 0.09, 0.12], size = 5, life = 0.9, rise = 1.2) {
    for (let i = 0; i < n; i++) this.p({ x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 2, vy: rise * (0.5 + Math.random()), vz: (Math.random() - 0.5) * 2, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.6), size1: size * 1.8, drag: 2.5, add: false, c0: [col[0], col[1], col[2], 0.75], c1: [col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 0] });
  }
  dust(x, z, n = 3, col = [0.35, 0.3, 0.26]) { for (let i = 0; i < n; i++) this.p({ x: x + (Math.random() - 0.5) * 0.3, y: 0.05, z: z + (Math.random() - 0.5) * 0.3, vx: (Math.random() - 0.5) * 1.5, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 1.5, life: 0.4 + Math.random() * 0.3, size: 2, size1: 3, drag: 4, add: false, c0: [col[0], col[1], col[2], 0.55], c1: [col[0], col[1], col[2], 0] }); }
  explosion(x, y, z, scale = 1, col = [1, 0.5, 0.15]) {
    for (let i = 0; i < 26 * scale; i++) { const a = Math.random() * Math.PI * 2, s = (3 + Math.random() * 7) * scale;
      this.p({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * 5 * scale, vz: Math.sin(a) * s, drag: 5, life: 0.25 + Math.random() * 0.35, size: 3 + Math.random() * 4 * scale, size1: 1, c0: [col[0] * 4, col[1] * 4, col[2] * 4, 1], c1: [col[0], col[1] * 0.3, col[2] * 0.1, 0] }); }
    this.p({ x, y: y + 0.2, z, life: 0.12, size: 22 * scale, size1: 8, c0: [5, 4.5, 4, 1], c1: [col[0] * 3, col[1] * 2, col[2], 0] });
    this.sparks(x, y, z, 14 * scale, col, 9 * scale);
    this.smoke(x, y + 0.3, z, 10 * scale, [0.06, 0.05, 0.06], 7 * scale, 1.4);
    this.ring(x, z, col, 2.6 * scale, 0.3);
    this.decal(x, z, 1.6 * scale, [0.02, 0.015, 0.02]);
  }
  ring(x, z, col, radius, life = 0.35, y = 0.06, width = 1) {
    const m = glow(col.length ? new THREE.Color(col[0], col[1], col[2]) : col, 3, { transparent: true, additive: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.ringGeo, m); mesh.position.set(x, y, z); mesh.layers.set(1); mesh.renderOrder = 15; this.scene.add(mesh);
    this.rings.push({ mesh, t: 0, life, radius });
  }
  decal(x, z, s, col) {
    if (!this.world.walkableAt(x, z)) return;
    const i = this.decalIdx++ % this.decalMax; this.decalMesh.count = Math.min(this.decalMax, this.decalIdx);
    this._q.setFromAxisAngle(this._v.set(0, 1, 0), Math.random() * 6); this._m.compose(this._v.set(x, 0.012 + (i % 7) * 0.001, z), this._q, this._s.set(s, 1, s * (0.7 + Math.random() * 0.5)));
    this.decalMesh.setMatrixAt(i, this._m); this.decalMesh.instanceColor.setXYZ(i, col[0], col[1], col[2]); this.decalMesh.instanceMatrix.needsUpdate = true; this.decalMesh.instanceColor.needsUpdate = true;
  }
  chunk(x, y, z, col, size = 0.12, power = 5, life = 4) {
    if (this.debris.length >= this.debrisMax) this.debris.shift();
    const a = Math.random() * Math.PI * 2, s = power * (0.4 + Math.random() * 0.8);
    this.debris.push({ x, y, z, vx: Math.cos(a) * s, vy: 3 + Math.random() * power, vz: Math.sin(a) * s, rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - 0.5) * 20, wy: (Math.random() - 0.5) * 20, size: size * (0.6 + Math.random() * 0.8), col, life, t: 0, rest: false });
  }
  shell(x, y, z, dirx, dirz) {
    if (this.debris.length >= this.debrisMax) this.debris.shift();
    const px = -dirz, pz = dirx; const s = 2 + Math.random() * 1.5;
    this.debris.push({ x, y, z, vx: px * s - dirx * 1, vy: 2.5 + Math.random() * 1.5, vz: pz * s - dirz * 1, rx: 0, ry: 0, wx: 25, wy: 12, size: 0.05, sx: 1, sz: 2.2, col: [0.85, 0.6, 0.25], life: 2.5, t: 0, rest: false, shell: true });
  }
  update(dt, audio) {
    // particles
    const W = this.world;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.t += dt; if (p.t >= p.life) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.bounce && p.y < 0.02 && W.walkableAt(p.x, p.z)) { p.y = 0.02; p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
      if (p.follow) { p.x += p.follow.x - p.fx; p.z += p.follow.z - p.fz; p.fx = p.follow.x; p.fz = p.follow.z; }
    }
    for (const sys of [this.add, this.norm]) sys.n = 0;
    for (const p of this.parts) {
      const sys = p.add ? this.add : this.norm; if (sys.n >= MAXP) continue; const j = sys.n++;
      const u = p.t / p.life; sys.pos[j * 3] = p.x; sys.pos[j * 3 + 1] = p.y; sys.pos[j * 3 + 2] = p.z;
      for (let c = 0; c < 4; c++) sys.col[j * 4 + c] = p.c0[c] + (p.c1[c] - p.c0[c]) * u;
      sys.size[j] = Math.max(1, Math.round(p.size + (p.size1 - p.size) * u));
    }
    for (const sys of [this.add, this.norm]) { sys.geo.setDrawRange(0, sys.n); for (const a of ['position', 'color', 'size']) sys.geo.attributes[a].needsUpdate = true; }
    // debris
    const m = this._m, q = this._q;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.t += dt; if (d.t > d.life) { this.debris.splice(i, 1); continue; }
      if (!d.rest) {
        d.vy -= 22 * dt; const nx = d.x + d.vx * dt, nz = d.z + d.vz * dt;
        if (!W.isWalkable(Math.floor(nx), Math.floor(d.z)) && d.y < 2 && W.get(Math.floor(nx), Math.floor(d.z)) !== 0) d.vx *= -0.4; else d.x = nx;
        if (!W.isWalkable(Math.floor(d.x), Math.floor(nz)) && d.y < 2 && W.get(Math.floor(d.x), Math.floor(nz)) !== 0) d.vz *= -0.4; else d.z = nz;
        d.y += d.vy * dt; d.rx += d.wx * dt; d.ry += d.wy * dt;
        const ground = W.walkableAt(d.x, d.z) ? d.size * 0.5 : -20;
        if (d.y < ground) { d.y = ground; if (Math.abs(d.vy) > 1.5) { d.vy = -d.vy * 0.4; d.vx *= 0.6; d.vz *= 0.6; d.wx *= 0.5; d.wy *= 0.5; if (d.shell && audio) audio.play('shell'); } else { d.rest = true; d.rx = Math.round(d.rx / (Math.PI / 2)) * Math.PI / 2; } }
      }
    }
    this.debrisMesh.count = this.debris.length;
    this.debris.forEach((d, i) => {
      const fade = d.t > d.life - 0.5 ? (d.life - d.t) / 0.5 : 1;
      this._e.set(d.rx, d.ry, 0); q.setFromEuler(this._e); const s = d.size * fade;
      m.compose(this._v.set(d.x, d.y, d.z), q, this._s.set(s * (d.sx || 1), s, s * (d.sz || 1))); this.debrisMesh.setMatrixAt(i, m);
      this.debrisMesh.instanceColor.setXYZ(i, d.col[0], d.col[1], d.col[2]);
    });
    this.debrisMesh.instanceMatrix.needsUpdate = true; if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const u = r.t / r.life; if (u >= 1) { this.scene.remove(r.mesh); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - u, 3); r.mesh.scale.setScalar(0.1 + e * r.radius); r.mesh.material.opacity = 1 - u;
    }
    // ambient atmosphere: drifting embers / motes around the focus
    if (this.ambient) {
      const a = this.ambient; a.acc = (a.acc || 0) + dt * a.rate;
      while (a.acc > 1) { a.acc--; const c = a.col;
        this.p({ x: a.focus.x + (Math.random() - 0.5) * 30, y: Math.random() * 3 + (a.fall ? 3 : 0), z: a.focus.z + (Math.random() - 0.5) * 30, vx: a.wind[0] + (Math.random() - 0.5) * 0.4, vy: a.fall ? -0.6 - Math.random() * 0.5 : 0.15 + Math.random() * 0.3, vz: a.wind[1] + (Math.random() - 0.5) * 0.4, drag: 0, life: 3 + Math.random() * 3, size: Math.random() < 0.15 ? 2 : 1, add: a.add, c0: [c[0], c[1], c[2], 0], c1: [c[0], c[1], c[2], 0], pulse: true }); }
    }
    for (const p of this.parts) if (p.pulse) { const u = p.t / p.life; const al = Math.sin(u * Math.PI); p.c0[3] = al; p.c1[3] = al; }
  }
  clear() { this.parts.length = 0; this.debris.length = 0; this.decalMesh.count = 0; this.decalIdx = 0; for (const r of this.rings) this.scene.remove(r.mesh); this.rings.length = 0; }
}
