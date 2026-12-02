import * as THREE from 'three';
import { cbox, taper } from '../render/geo.js';
import { GRAD, glow, DETAIL } from '../render/materials.js';
import { STATUS } from './combat.js';
import { markCharacter } from '../render/pipeline.js';
// Machine enemies. Every attack = windup (telegraphed) -> active -> recovery (punish window).
const tm = (c) => new THREE.MeshToonMaterial({ color: new THREE.Color(c).multiplyScalar(1.16), gradientMap: GRAD, map: DETAIL.plate });
function bx(p, w, h, d, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(cbox(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; }
function mesh(p, geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; }

export const ENEMY_DEFS = {
  scrapper: { name: 'Scrapper', hp: 42, speed: 4.4, radius: 0.42, poise: 20, weight: 0.3, dmg: 14, ash: 3, scrap: 2 },
  drone: { name: 'Gunner Drone', hp: 30, speed: 3.6, radius: 0.38, poise: 10, weight: 0.1, dmg: 10, ash: 3, scrap: 2, flying: true },
  warden: { name: 'Warden', hp: 190, speed: 2.1, radius: 0.75, poise: 70, weight: 0.85, dmg: 26, ash: 10, scrap: 6 },
  spire: { name: 'Sentry Spire', hp: 95, speed: 0, radius: 0.55, poise: 999, weight: 1, dmg: 10, ash: 6, scrap: 4 },
  wisp: { name: 'Cinder Wisp', hp: 16, speed: 6.4, radius: 0.3, poise: 5, weight: 0.05, dmg: 22, ash: 2, scrap: 1, flying: true },
  lurker: { name: 'Lurker', hp: 55, speed: 5, radius: 0.4, poise: 18, weight: 0.3, dmg: 16, ash: 4, scrap: 3 },
  siren: { name: 'Siren Array', hp: 70, speed: 1.8, radius: 0.5, poise: 30, weight: 0.5, dmg: 22, ash: 5, scrap: 4, flying: true },
  mortar: { name: 'Ember Mortar', hp: 80, speed: 1.6, radius: 0.6, poise: 40, weight: 0.7, dmg: 20, ash: 5, scrap: 4 },
  knight: { name: 'Foundry Knight', hp: 120, speed: 3.0, radius: 0.55, poise: 45, weight: 0.6, dmg: 20, ash: 7, scrap: 5, shielded: true },
};

export class Enemy {
  constructor(game, type, x, z, opts = {}) {
    this.g = game; this.type = type; this.def = ENEMY_DEFS[type]; const d = this.def; const diff = opts.diff || 1;
    this.pos = new THREE.Vector3(x, 0, z); this.vel = new THREE.Vector3(); this.radius = d.radius;
    this.maxHp = Math.round(d.hp * (0.85 + diff * 0.15) * (opts.elite ? 2.2 : 1)); this.hp = this.maxHp; this.poise = d.poise; this.elite = !!opts.elite;
    this.state = 'spawn'; this.stateT = 0; this.facing = Math.random() * 6; this.t = Math.random() * 10; this.flash = 0; this.status = {}; this.dead = false;
    this.cd = 0.6 + Math.random() * 1.2; this.strafe = Math.random() < 0.5 ? 1 : -1; this.hover = d.flying ? 1.0 : 0; this.squash = 0;
    this.pal = opts.pal || game.pal; this.diff = diff;
    this.root = new THREE.Group(); this.mats = []; this.build(); markCharacter(this.root, 3); game.scene.add(this.root);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(d.radius * 1.05, 10), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.42, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.layers.set(1); game.scene.add(this.shadow);
    this.root.position.copy(this.pos); this.root.scale.setScalar(0.01);
    if (this.elite) { this.eliteRing = new THREE.Mesh(new THREE.RingGeometry(d.radius * 1.15, d.radius * 1.3, 16), glow(0xffd36a, 2, { transparent: true, opacity: 0.8 })); this.eliteRing.rotation.x = -Math.PI / 2; this.eliteRing.layers.set(1); game.scene.add(this.eliteRing); }
  }
  m(c) { const mm = tm(c); this.mats.push(mm); return mm; }
  build() {
    const r = this.root, hostile = this.type === 'lurker' || this.type === 'siren' ? 0xd04aff : 0xff4a2a;
    const T = { kharon: [0x4e5c6e, 0x232a34, 0xd2c8b4, 0x3a6a70], thessa: [0x8a6a3c, 0x2e2418, 0xe0d0a8, 0x6a4a28], marrow: [0x45434e, 0x1c1a20, 0xd0a868, 0x8a5a30] }[this.g.run?.planet] || [0x3e4450, 0x1c2026, 0x7e7668, 0x7a4026];
    const body = this.m(T[0]), dark = this.m(T[1]), plate = this.m(T[2]), rust = this.m(T[3]);
    this.eyeMat = glow(hostile, 3); this.parts = {};
    switch (this.type) {
      case 'scrapper': {
        const b = new THREE.Group(); b.position.y = 0.4; r.add(b); this.parts.body = b;
        { const th = new THREE.Mesh(taper(0.62, 0.3, 0.5, 0.75, 0.8), body); th.position.set(0, 0.02, 0.12); th.castShadow = true; b.add(th); } // thorax
        { const ab = new THREE.Mesh(taper(0.5, 0.26, 0.5, 0.6, 0.7), rust); ab.position.set(0, 0.08, -0.36); ab.rotation.x = 0.35; ab.castShadow = true; b.add(ab); } // raised abdomen
        bx(b, 0.5, 0.07, 0.42, plate, 0, 0.19, 0.12); // carapace plate
        const hd = new THREE.Group(); hd.position.set(0, 0.06, 0.46); b.add(hd); bx(hd, 0.26, 0.17, 0.2, dark, 0, 0, 0); bx(hd, 0.16, 0.05, 0.03, this.eyeMat, 0, 0.02, 0.11).castShadow = false; bx(hd, 0.05, 0.05, 0.03, this.eyeMat, 0.09, -0.03, 0.11).castShadow = false; this.parts.head = hd;
        this.parts.legs = [];
        for (const s of [-1, 1]) for (const f of [-1, 0, 1]) { const L = new THREE.Group(); L.position.set(0.28 * s, 0, 0.2 * f); b.add(L); const up = bx(L, 0.07, 0.28, 0.07, dark, 0.14 * s, 0.06, 0); up.rotation.z = -0.9 * s; const lo = bx(L, 0.06, 0.38, 0.06, plate, 0.3 * s, -0.17, 0); lo.rotation.z = 0.25 * s; this.parts.legs.push({ L, s, f }); }
        this.parts.blades = [];
        for (const s of [-1, 1]) { const A = new THREE.Group(); A.position.set(0.3 * s, 0.05, 0.35); b.add(A); bx(A, 0.06, 0.06, 0.4, plate, 0, 0, 0.2); bx(A, 0.04, 0.16, 0.36, this.m(0xb8b0a0), 0, -0.04, 0.45); this.parts.blades.push(A); }
        break;
      }
      case 'drone': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        mesh(b, new THREE.OctahedronGeometry(0.32, 0), body, 0, 0, 0).scale.set(1, 0.8, 1);
        const ring = mesh(b, new THREE.TorusGeometry(0.4, 0.05, 4, 10), plate, 0, 0, 0); ring.rotation.x = Math.PI / 2; this.parts.ring = ring;
        bx(b, 0.16, 0.16, 0.12, dark, 0, 0, 0.26); bx(b, 0.1, 0.1, 0.04, this.eyeMat, 0, 0, 0.33).castShadow = false;
        for (const s of [-1, 1]) { bx(b, 0.12, 0.08, 0.3, dark, 0.44 * s, -0.05, 0); bx(b, 0.05, 0.05, 0.22, glow(0xff8a2a, 2), 0.44 * s, -0.11, 0); }
        bx(b, 0.06, 0.06, 0.3, plate, 0, -0.18, 0.2);
        break;
      }
      case 'warden': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        bx(b, 0.7, 0.6, 0.5, dark, 0, 0.5, 0);
        const chest = bx(b, 1.1, 0.8, 0.75, body, 0, 1.25, 0); bx(b, 0.9, 0.4, 0.06, plate, 0, 1.35, 0.38);
        this.coreMat = glow(0xff6a2a, 3); bx(b, 0.24, 0.24, 0.06, this.coreMat, 0, 1.2, 0.41).castShadow = false;
        bx(b, 0.42, 0.34, 0.42, dark, 0, 1.85, 0.08); bx(b, 0.3, 0.06, 0.04, this.eyeMat, 0, 1.88, 0.3).castShadow = false;
        this.parts.arms = [];
        for (const s of [-1, 1]) { const A = new THREE.Group(); A.position.set(0.72 * s, 1.5, 0); b.add(A); bx(A, 0.5, 0.36, 0.55, plate, 0, 0.05, 0); bx(A, 0.28, 0.6, 0.28, body, 0, -0.4, 0.05); bx(A, 0.45, 0.42, 0.45, rust, 0, -0.85, 0.1); this.parts.arms.push(A); }
        for (const s of [-1, 1]) bx(b, 0.3, 0.5, 0.34, dark, 0.22 * s, 0.2, 0);
        break;
      }
      case 'spire': {
        bx(r, 1.0, 0.3, 1.0, dark, 0, 0.15, 0); bx(r, 0.6, 1.2, 0.6, body, 0, 0.9, 0); bx(r, 0.75, 0.1, 0.75, plate, 0, 0.6, 0);
        const head = new THREE.Group(); head.position.y = 1.7; r.add(head); this.parts.head = head;
        mesh(head, new THREE.CylinderGeometry(0.45, 0.35, 0.4, 6), plate, 0, 0, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; bx(head, 0.12, 0.12, 0.35, dark, Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45).rotation.y = -a + Math.PI / 2; }
        mesh(head, new THREE.OctahedronGeometry(0.18, 0), this.eyeMat, 0, 0.35, 0).castShadow = false;
        break;
      }
      case 'wisp': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b; this.coreMat = glow(0xff7a2a, 3.5);
        mesh(b, new THREE.IcosahedronGeometry(0.18, 0), this.coreMat, 0, 0, 0).castShadow = false; this.parts.shards = [];
        for (let i = 0; i < 4; i++) { const s = mesh(b, new THREE.TetrahedronGeometry(0.12, 0), body, 0, 0, 0); this.parts.shards.push(s); }
        break;
      }
      case 'lurker': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        bx(b, 0.46, 0.8, 0.36, body, 0, 1.15, 0).rotation.x = 0.35; bx(b, 0.62, 0.22, 0.42, plate, 0, 1.5, 0.08).rotation.x = 0.35; // torso + shoulder mantle
        const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 6), dark); cowl.position.set(0, 1.78, 0.2); cowl.rotation.x = 0.6; cowl.castShadow = true; b.add(cowl);
        bx(b, 0.22, 0.05, 0.05, this.eyeMat, 0, 1.66, 0.42).castShadow = false; bx(b, 0.06, 0.06, 0.05, this.eyeMat, 0.08, 1.58, 0.42).castShadow = false;
        this.parts.legs = []; for (const s of [-1, 1]) { const L = bx(b, 0.14, 0.95, 0.14, plate, 0.18 * s, 0.48, -0.1); L.rotation.z = 0.15 * s; this.parts.legs.push(L); bx(b, 0.18, 0.12, 0.3, plate, 0.2 * s, 0.06, 0.0); }
        this.parts.blades = []; for (const s of [-1, 1]) { const A = new THREE.Group(); A.position.set(0.2 * s, 1.4, 0.1); b.add(A); bx(A, 0.05, 0.05, 0.6, plate, 0, -0.1, 0.25).rotation.x = 0.4; bx(A, 0.03, 0.08, 0.5, this.m(0x9ad8e0), 0, -0.3, 0.6).rotation.x = 0.5; this.parts.blades.push(A); }
        break;
      }
      case 'siren': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        mesh(b, new THREE.CylinderGeometry(0.15, 0.4, 0.5, 6), body, 0, 0, 0); mesh(b, new THREE.TorusGeometry(0.5, 0.05, 4, 12), plate, 0, 0.1, 0).rotation.x = Math.PI / 2;
        this.parts.lens = mesh(b, new THREE.SphereGeometry(0.18, 8, 6), this.eyeMat, 0, -0.05, 0.25); this.parts.lens.castShadow = false;
        for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; bx(b, 0.05, 0.5, 0.05, dark, Math.cos(a) * 0.3, -0.4, Math.sin(a) * 0.3); }
        break;
      }
      case 'mortar': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        bx(b, 1.0, 0.45, 1.0, dark, 0, 0.3, 0); bx(b, 0.85, 0.35, 0.85, rust, 0, 0.65, 0);
        const barrel = new THREE.Group(); barrel.position.set(0, 0.9, 0); b.add(barrel); this.parts.barrel = barrel;
        mesh(barrel, new THREE.CylinderGeometry(0.18, 0.22, 0.8, 8), body, 0, 0.35, 0); this.coreMat = glow(0xff7a2a, 2.5); mesh(barrel, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 8), this.coreMat, 0, 0.76, 0).castShadow = false;
        bx(b, 0.2, 0.06, 0.04, this.eyeMat, 0, 0.55, 0.51).castShadow = false;
        for (const s of [-1, 1]) for (const f of [-1, 1]) bx(b, 0.2, 0.3, 0.2, body, 0.45 * s, 0.1, 0.45 * f);
        break;
      }
      case 'knight': {
        const b = new THREE.Group(); r.add(b); this.parts.body = b;
        for (const s of [-1, 1]) bx(b, 0.2, 0.7, 0.22, dark, 0.15 * s, 0.35, 0);
        bx(b, 0.6, 0.6, 0.4, body, 0, 1.0, 0); bx(b, 0.3, 0.3, 0.3, dark, 0, 1.45, 0.02); bx(b, 0.2, 0.04, 0.04, this.eyeMat, 0, 1.46, 0.18).castShadow = false;
        const sh = new THREE.Group(); sh.position.set(-0.4, 0.95, 0.35); b.add(sh); bx(sh, 0.12, 1.0, 0.75, plate, 0, 0, 0).rotation.y = 0.35; bx(sh, 0.13, 0.5, 0.06, glow(0xff8a2a, 2), 0.02, 0, 0.1).rotation.y = 0.35; this.parts.shield = sh;
        const A = new THREE.Group(); A.position.set(0.38, 1.2, 0); b.add(A); bx(A, 0.14, 0.5, 0.14, body, 0, -0.2, 0); bx(A, 0.08, 0.08, 1.0, this.m(0xb8b0a0), 0, -0.45, 0.4); bx(A, 0.04, 0.1, 0.8, glow(0xff8a2a, 1.6), 0, -0.45, 0.5); this.parts.sword = A;
        break;
      }
    }
    if (this.elite) for (const mm of this.mats) mm.color.lerp(new THREE.Color(0xd8b060), 0.2);
  }
  get alive() { return !this.dead; }
  setState(s) { if (this.state === 'blink' && s !== 'blink') { this.intangible = false; this.root.visible = true; this.blinked = false; } this.state = s; this.stateT = 0; }
  update(dt) {
    const g = this.g, pl = g.player, d = this.def; this.t += dt; this.stateT += dt * (this.status.shock && this.status.shock.t > 0.25 && !this.boss && this.state !== 'stagger' && this.state !== 'spawn' ? 0 : this.status.chill && this.state !== 'stagger' ? 0.6 : 1);
    this.flash = Math.max(0, this.flash - dt * 16); this.squash *= Math.exp(-dt * 12);
    this.poise = Math.min(d.poise, this.poise + dt * d.poise * 0.25);
    this.updateStatus(dt); if (this.dead) return;
    const dx = pl.pos.x - this.pos.x, dz = pl.pos.z - this.pos.z, dist = Math.hypot(dx, dz) || 0.001; this.toP = Math.atan2(dz, dx); this.dist = dist;
    const slow = this.status.chill ? 0.6 : 1; const sdt = dt * slow; this.timeScale = slow;
    if (this.state === 'spawn') { const u = Math.min(1, this.stateT / 0.5); this.root.scale.setScalar((0.01 + u * u * 0.99) * (this.boss ? 1.4 : 1.22)); if (u >= 1) this.setState('idle'); this.sync(dt); return; }
    if (this.state === 'stagger') { this.timeScale = 1; this.vel.multiplyScalar(Math.exp(-dt * 6)); this.move(dt); if (this.stateT > 0.45) this.setState('idle'); this.sync(dt); return; }
    if (this.status.shock && this.status.shock.t > 0.25 && !this.boss) { this.timeScale = 0; this.vel.multiplyScalar(Math.exp(-dt * 10)); this.move(dt); this.sync(dt); return; }
    this.cd -= sdt;
    this.ai(sdt, dx / dist, dz / dist, dist);
    this.vel.multiplyScalar(Math.exp(-dt * 5));
    this.move(dt);
    this.sync(dt);
  }
  steer(sdt, tx, tz, speed, accel = 14) { // flow-field assisted seek
    let dirx = tx - this.pos.x, dirz = tz - this.pos.z; const L = Math.hypot(dirx, dirz) || 1; dirx /= L; dirz /= L;
    if (!this.def.flying) { if ((this.walkT = (this.walkT || 0) - sdt) <= 0) { this.walkT = 0.2; this.walkClear = this.g.world.walkLine(this.pos.x, this.pos.z, tx, tz, this.radius * 0.9); } /* walkLine, not los: low cover blocks feet but not shots (Knight stuck on lab rail) */ if (!this.walkClear) { const pl = this.g.player; if (Math.hypot(tx - pl.pos.x, tz - pl.pos.z) < 1.2) { const f = this.g.flowDir(this.pos.x, this.pos.z); if (f) { dirx = f.x; dirz = f.z; } }
      else { /* target isn't Rook (retreat/standoff point): the flow field leads TO Rook, so try a short detour instead, else hold (R8 Mortar) */ if (this.walkT === 0.2) { this.detour = null; const a0 = Math.atan2(dirz, dirx); for (const da of [0.785, -0.785, 1.571, -1.571]) { const a = a0 + da; if (this.g.world.walkLine(this.pos.x, this.pos.z, this.pos.x + Math.cos(a) * 1.5, this.pos.z + Math.sin(a) * 1.5, this.radius * 0.9)) { this.detour = a; break; } } }
        if (this.detour != null) { dirx = Math.cos(this.detour); dirz = Math.sin(this.detour); } else { dirx = 0; dirz = 0; } } } }
    // separation
    for (const o of this.g.enemies) { if (o === this || o.dead) continue; const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, od = Math.hypot(ox, oz); const min = this.radius + o.radius + 0.75; if (od < min && od > 0.001) { const push = (min - od) * (o.type === this.type ? 5 : 3); const sd = (ox - oz) * 0.7071, sgn = Math.abs(sd) > 0.05 ? Math.sign(sd) : (this.yawJit > 0 ? 1 : -1); const sx = 0.7071 * sgn, sz = -0.7071 * sgn; dirx += (ox / od * 0.3 + sx * 0.7) * push; dirz += (oz / od * 0.3 + sz * 0.7) * push; } }
    const l2 = Math.hypot(dirx, dirz) || 1;
    this.vel.x += (dirx / l2 * speed - this.vel.x) * Math.min(1, accel * sdt); this.vel.z += (dirz / l2 * speed - this.vel.z) * Math.min(1, accel * sdt);
  }
  face(a, sdt, k = 10) { let d = Math.atan2(Math.sin(a - this.facing), Math.cos(a - this.facing)); this.facing += d * Math.min(1, k * sdt); }
  separate(dt) {
    const pl = this.g.player; /* hero body: enemies never stand inside Rook (M4) — only the enemy is moved */
    if (pl && !pl.dead && !this.boss && !this.intangible && this.state !== 'spawn') { const hx = this.pos.x - pl.pos.x, hz = this.pos.z - pl.pos.z, hd = Math.hypot(hx, hz) || 0.001, hmin = this.radius * 1.25 + pl.radius + 0.15; /* visual footprint (legs/blades) exceeds the collision radius */
      if (hd < hmin && !pl.dashing) { /* dash passes through bodies (Relay/Static Step need contact); afterwards overlap splits by weight: heavies and spires hold, Rook gives way (R4 M1/M2) */
        const k = hmin - hd, w = this.def.speed === 0 ? 1 : Math.min(1, this.def.weight * (this.def.flying ? 0.5 : 1)), kp = Math.min(k * w, 7 * dt), ke = k * (1 - w); /* unresolved overlap carries to later frames: heavies never pop (R5) */ this.g.world.moveCircle(this.pos, hx / hd * ke, hz / hd * ke, this.radius * 0.9); if (kp > 0.001) pl.push(-hx / hd, -hz / hd, kp); const vn = (this.vel.x * hx + this.vel.z * hz) / hd; if (vn < 0) { this.vel.x -= vn * hx / hd; this.vel.z -= vn * hz / hd; } } }
    for (const o of this.g.enemies) { if (o === this || o.dead || this.boss || o.boss) continue; const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, od = Math.hypot(ox, oz) || 0.001, min = (this.radius + o.radius) * 0.95; if (od < min) { const k = (min - od) * 0.5 * Math.min(1, dt * 12); const sd = (ox - oz) * 0.7071, sgn = Math.abs(sd) > 0.05 ? Math.sign(sd) : (this.yawJit > 0 ? 1 : -1); this.g.world.moveCircle(this.pos, (ox / od * 0.3 + 0.7071 * sgn * 0.7) * k, (oz / od * 0.3 - 0.7071 * sgn * 0.7) * k, this.radius * 0.9); } } }
  move(dt) { this.separate(dt); const r = this.g.world.moveCircle(this.pos, this.vel.x * dt, this.vel.z * dt, this.radius * 0.9); if (r.hitX) this.vel.x *= -0.3; if (r.hitZ) this.vel.z *= -0.3; }
  telegraph(o) { return this.g.telegraph({ owner: this, ...o }); }
  /* windup tracking: steer the committed attack angle toward Rook's predicted position until the lock point, then hold (R4 M3) */
  track(lockT, rate, sdt, windup = 0.5, lungeSpd = 10) { if (this.stateT >= lockT) return; const pl = this.g.player, lead = Math.min(0.5, Math.max(0.15, windup - this.stateT + this.dist / lungeSpd * 0.6)); /* lead = time to impact, so steady circling gets punished; dash still beats the lock (R7) */ const px = pl.pos.x + pl.vel.x * lead - this.pos.x, pz = pl.pos.z + pl.vel.z * lead - this.pos.z, ta = Math.atan2(pz, px), da = Math.atan2(Math.sin(ta - this.lungeA), Math.cos(ta - this.lungeA)); this.lungeA += Math.max(-rate * sdt, Math.min(rate * sdt, da)); if (this.tg) this.tg.ang = this.lungeA; }
  shoot(a, speed, opts = {}) {
    const g = this.g, h = opts.y ?? (this.def.flying ? 1.0 : 0.8);
    const col = opts.col || (this.type === 'siren' || this.type === 'lurker' ? [2.6, 0.5, 3.2] : [3.2, 0.9, 0.35]);
    g.proj.spawn({ team: 'enemy', kind: 'orb', x: this.pos.x + Math.cos(a) * (this.radius + 0.1), y: h, z: this.pos.z + Math.sin(a) * (this.radius + 0.1), vx: Math.cos(a) * speed, vz: Math.sin(a) * speed, dmg: opts.dmg || this.def.dmg * (0.85 + this.diff * 0.15), r: opts.r || 0.16, life: opts.life || 4, col, colN: [col[0] / 3, col[1] / 3, col[2] / 3], curve: opts.curve, accel: opts.accel });
    g.audio.play('enemyShot');
  }
  melee(range, arc, dmg, kx = 1) {
    const pl = this.g.player; if (this.dist > range + pl.radius) return false;
    let da = Math.atan2(Math.sin(this.toP - this.facing), Math.cos(this.toP - this.facing)); if (Math.abs(da) > arc / 2) return false;
    return pl.hurt(dmg * (0.85 + this.diff * 0.15), this.pos.x, this.pos.z, { x: this.pos.x, z: this.pos.z, melee: true });
  }
  ai(sdt, nx, nz, dist) {
    const g = this.g, d = this.def, pl = g.player;
    switch (this.type) {
      case 'scrapper': {
        if (this.state === 'idle' || this.state === 'chase') {
          this.state = 'chase'; this.standoff = this.cd > 0 && dist < 2.2;
          if (this.cd > 0 && dist < 1.8) { /* cooldown standoff: back off and circle instead of parking on Rook */ const sd = (this.pos.x - pl.pos.x) - (this.pos.z - pl.pos.z); if (!this.standSide || sd * this.standSide < -0.8) this.standSide = Math.abs(sd) > 0.1 ? Math.sign(sd) : (this.yawJit > 0 ? 1 : -1); const sg = this.standSide, j = this.yawJit * 0.6; /* side hysteresis kills shimmer (R5) */ /* park on Rook's screen-left/right, never in front of him in depth */ const tx = pl.pos.x + (0.7071 * sg + j * 0.3) * 1.9, tz = pl.pos.z + (-0.7071 * sg + j * 0.3) * 1.9; if (Math.hypot(tx - this.pos.x, tz - this.pos.z) > 0.3) this.steer(sdt, tx, tz, d.speed * 0.55); else this.vel.multiplyScalar(Math.max(0, 1 - sdt * 10)); /* arrival dead zone */ this.face(this.toP, sdt); }
          else { this.steer(sdt, pl.pos.x, pl.pos.z, d.speed); this.face(Math.atan2(this.vel.z, this.vel.x), sdt); }
          if (dist < 3.2 && this.cd <= 0 && g.world.los(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z) && g.claimAttack(this)) { this.setState('windup'); this.lungeA = this.toP; this.tg = this.telegraph({ shape: 'line', x: this.pos.x, z: this.pos.z, ang: this.toP, len: 3.6, w: 0.9, dur: 0.48 }); g.audio.play('telegraph'); }
        } else if (this.state === 'windup') {
          this.vel.multiplyScalar(0.8); this.track(0.3, 5, sdt, 0.48, 13); this.face(this.lungeA, sdt, 20); this.squash = -0.3;
          if (this.stateT > 0.48) { this.setState('attack'); this.vel.set(Math.cos(this.lungeA) * 13, 0, Math.sin(this.lungeA) * 13); g.audio.play('swing'); this.hitDone = false; }
        } else if (this.state === 'attack') {
          if (!this.hitDone && this.melee(0.9, 1.6, d.dmg)) this.hitDone = true;
          if (dist < this.radius * 1.25 + pl.radius + 0.2) { this.setState('recover'); this.vel.set(-Math.cos(this.lungeA) * 2.2, 0, -Math.sin(this.lungeA) * 2.2); } /* stop at contact, short recoil back along the lunge */
          if (this.stateT > 0.24) { this.setState('recover'); this.vel.multiplyScalar(0.2); }
        } else if (this.state === 'recover') { if (this.stateT > 0.6) { this.setState('chase'); this.cd = 1.1 + Math.random() * 0.8; g.releaseAttack(this); } }
        break;
      }
      case 'drone': {
        const want = 6.5; const tx = pl.pos.x - nx * want + -nz * this.strafe * 2.5, tz = pl.pos.z - nz * want + nx * this.strafe * 2.5;
        if (this.state === 'idle' || this.state === 'chase') {
          this.state = 'chase'; this.steer(sdt, tx, tz, d.speed, 5); this.face(this.toP, sdt, 6); if (Math.random() < sdt * 0.3) this.strafe *= -1;
          if (this.cd <= 0 && dist < 11 && g.world.los(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z) && g.claimRanged(this)) { this.setState('windup'); g.audio.play('telegraph'); }
        } else if (this.state === 'windup') { this.vel.multiplyScalar(0.9); this.face(this.toP, sdt, 12); if (this.stateT > 0.5) { this.setState('attack'); this.shots = 0; } }
        else if (this.state === 'attack') { this.face(this.toP, sdt, 4); if (this.stateT > this.shots * 0.16 && this.shots < 3) { this.shoot(this.facing + (this.shots - 1) * 0.12, 8.5); this.shots++; } if (this.shots >= 3 && this.stateT > 0.5) { this.setState('chase'); this.cd = 1.6 + Math.random(); g.releaseAttack(this); } }
        break;
      }
      case 'warden': {
        if (this.state === 'idle' || this.state === 'chase') {
          this.state = 'chase'; this.steer(sdt, pl.pos.x, pl.pos.z, d.speed, 6); this.face(this.toP, sdt, 3);
          if (dist < 3 && this.cd <= 0 && g.claimAttack(this)) { this.setState('windup'); this.tg = this.telegraph({ shape: 'circle', x: this.pos.x + nx * 1.2, z: this.pos.z + nz * 1.2, r: 2.6, dur: 0.85 }); this.slamAt = [this.pos.x + nx * 1.2, this.pos.z + nz * 1.2]; g.audio.play('telegraph'); }
          else if (dist > 5 && dist < 10 && this.cd <= 0) { this.setState('windup2'); g.audio.play('telegraph'); }
        } else if (this.state === 'windup') { this.vel.multiplyScalar(0.85); this.squash = -0.25 * Math.min(1, this.stateT * 2);
          if (this.stateT > 0.85) { this.setState('attack'); const [sx, sz] = this.slamAt; g.audio.play('slam'); g.shake(0.5); g.fx.ring(sx, sz, [3, 1, 0.3], 2.8, 0.35); g.fx.dust(sx, sz, 14, g.dustCol); for (let i = 0; i < 8; i++) g.fx.chunk(sx, 0.2, sz, [0.3, 0.25, 0.22], 0.14, 4, 2);
            if (Math.hypot(pl.pos.x - sx, pl.pos.z - sz) < 2.6 + pl.radius) pl.hurt(d.dmg * (0.85 + this.diff * 0.15), sx, sz, { melee: true });
            if (this.elite || this.diff > 2) for (let i = 0; i < 10; i++) this.shoot(i / 10 * Math.PI * 2, 5, { y: 0.4 }); } }
        else if (this.state === 'windup2') { this.vel.multiplyScalar(0.85); this.face(this.toP, sdt, 8); if (this.stateT > 0.6) { this.setState('attack'); for (let i = -2; i <= 2; i++) this.shoot(this.facing + i * 0.2, 7, { r: 0.22, y: 1.2 }); } }
        else if (this.state === 'attack') { if (this.stateT > 0.9) { this.setState('chase'); this.cd = 1.8; g.releaseAttack(this); } }
        break;
      }
      case 'spire': {
        this.parts.head.rotation.y += sdt * (this.state === 'attack' ? 3 : 0.6);
        if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; if (this.cd <= 0 && dist < 14 && g.claimRanged(this)) { this.setState('windup'); g.audio.play('telegraph'); } }
        else if (this.state === 'windup') { if (this.stateT > 0.6) { this.setState('attack'); this.spin = Math.random() * 6; this.shots = 0; } }
        else if (this.state === 'attack') { if (this.stateT > this.shots * 0.12) { const arms = 4; for (let i = 0; i < arms; i++) this.shoot(this.spin + i / arms * Math.PI * 2 + this.shots * 0.22, 5.5, { y: 1.6, r: 0.15 }); this.shots++; } if (this.shots > 9) { this.setState('chase'); this.cd = 2.4; g.releaseAttack(this); } }
        break;
      }
      case 'wisp': {
        if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; this.steer(sdt, pl.pos.x, pl.pos.z, d.speed, 4); if (dist < 1.6) { this.setState('windup'); this.tg = this.telegraph({ shape: 'circle', x: this.pos.x, z: this.pos.z, r: 2, dur: 0.6, follow: this }); g.audio.play('telegraph'); } }
        else if (this.state === 'windup') { this.vel.multiplyScalar(0.9); this.flash = (Math.sin(this.stateT * 40) > 0) ? 0.8 : 0; if (this.stateT > 0.6) { this.dead = false; g.explode(this.pos.x, this.pos.z, 2, d.dmg * (0.85 + this.diff * 0.15), 'enemy', [3, 1, 0.3]); this.die(true); } }
        break;
      }
      case 'lurker': { // blinks to flank, then slashes
        if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; this.steer(sdt, pl.pos.x, pl.pos.z, d.speed * 0.7); this.face(this.toP, sdt);
          if (this.cd <= 0 && dist < 9 && g.claimAttack(this)) { this.setState('blink'); this.intangible = true; g.fx.sparks(this.pos.x, 1, this.pos.z, 10, [0.8, 0.3, 1], 4); g.audio.play('dash'); } }
        else if (this.state === 'blink') { this.root.visible = this.stateT > 0.35; if (this.stateT > 0.3 && !this.blinked) { this.blinked = true; for (let k = 0; k < 8; k++) { const a = pl.aimAngle + Math.PI + (Math.random() - 0.5) * 1.2 + k * 0.8; const tx = pl.pos.x + Math.cos(a) * 2, tz = pl.pos.z + Math.sin(a) * 2; if (g.world.walkableAt(tx, tz)) { this.pos.x = tx; this.pos.z = tz; break; } } g.fx.sparks(this.pos.x, 1, this.pos.z, 10, [0.8, 0.3, 1], 4); }
          if (this.stateT > 0.4) { this.intangible = false; this.blinked = false; this.root.visible = true; this.setState('windup'); this.lungeA = this.toP; this.tg = this.telegraph({ shape: 'cone', x: this.pos.x, z: this.pos.z, ang: this.toP, r: 2.2, arc: 1.8, dur: 0.42 }); g.audio.play('telegraph'); } }
        else if (this.state === 'windup') { this.track(0.26, 6, sdt, 0.42, 6); this.face(this.lungeA, sdt, 20); if (this.stateT > 0.42) { this.setState('attack'); this.vel.set(Math.cos(this.lungeA) * 6, 0, Math.sin(this.lungeA) * 6); g.audio.play('swing'); this.hitDone = false; } }
        else if (this.state === 'attack') { if (!this.hitDone && this.melee(2.0, 1.8, d.dmg)) this.hitDone = true; if (this.stateT > 0.2) this.setState('recover'); }
        else if (this.state === 'recover') { if (this.stateT > 0.7) { this.setState('chase'); this.cd = 2 + Math.random(); g.releaseAttack(this); } }
        break;
      }
      case 'siren': { // charged beam line
        const want = 7; if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; this.steer(sdt, pl.pos.x - nx * want, pl.pos.z - nz * want, d.speed, 4); this.face(this.toP, sdt, 4);
          if (this.cd <= 0 && dist < 12 && g.world.los(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z) && g.claimRanged(this)) { this.setState('windup'); this.beamA = this.toP; this.tg = this.telegraph({ shape: 'line', x: this.pos.x, z: this.pos.z, ang: this.beamA, len: 14, w: 0.7, dur: 0.9, track: this }); g.audio.play('telegraph'); } }
        else if (this.state === 'windup') { this.vel.multiplyScalar(0.8); if (this.stateT < 0.55) { let dd = Math.atan2(Math.sin(this.toP - this.beamA), Math.cos(this.toP - this.beamA)); this.beamA += dd * Math.min(1, sdt * 3); } this.face(this.beamA, sdt, 20); if (this.tg) { this.tg.ang = this.beamA; this.tg.x = this.pos.x; this.tg.z = this.pos.z; }
          if (this.stateT > 0.9) { this.setState('attack'); g.audio.play('rail'); const len = g.world.raycast(this.pos.x, this.pos.z, Math.cos(this.beamA), Math.sin(this.beamA), 14); g.beamFx(this.pos.x, 1.0, this.pos.z, this.beamA, len, [2.6, 0.5, 3.2]);
            const ex = pl.pos.x - this.pos.x, ez = pl.pos.z - this.pos.z, t = ex * Math.cos(this.beamA) + ez * Math.sin(this.beamA); if (t > 0 && t < len && Math.abs(-ex * Math.sin(this.beamA) + ez * Math.cos(this.beamA)) < 0.35 + pl.radius) pl.hurt(d.dmg, this.pos.x, this.pos.z, { x: this.pos.x, z: this.pos.z }); } }
        else if (this.state === 'attack') { if (this.stateT > 0.8) { this.setState('chase'); this.cd = 2.2 + Math.random(); g.releaseAttack(this); } }
        break;
      }
      case 'mortar': { // lobbed artillery with landing telegraphs
        if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; if (dist < 5) this.steer(sdt, this.pos.x - nx * 3, this.pos.z - nz * 3, d.speed, 4); this.face(this.toP, sdt, 3);
          if (this.cd <= 0 && dist < 15 && g.claimRanged(this)) { this.setState('windup'); this.squash = -0.3; g.audio.play('telegraph'); } }
        else if (this.state === 'windup') { if (this.stateT > 0.5) { this.setState('attack'); g.audio.play('slug'); g.fx.smoke(this.pos.x, 1.6, this.pos.z, 5, [0.2, 0.15, 0.15], 4); const n = this.elite ? 5 : 3;
          for (let i = 0; i < n; i++) { const lead = i === 0 ? 0 : 1; const tx = pl.pos.x + pl.vel.x * 0.6 * lead + (Math.random() - 0.5) * (i ? 4 : 0.5), tz = pl.pos.z + pl.vel.z * 0.6 * lead + (Math.random() - 0.5) * (i ? 4 : 0.5); g.lob(this.pos.x, 1.6, this.pos.z, tx, tz, 1.1 + i * 0.15, 1.5, this.def.dmg); } } }
        else if (this.state === 'attack') { if (this.stateT > 0.6) { this.setState('chase'); this.cd = 2.6 + Math.random(); g.releaseAttack(this); } }
        break;
      }
      case 'knight': { // shield blocks frontal shots; punish by flanking or heavy stagger
        if (this.state === 'idle' || this.state === 'chase') { this.state = 'chase'; this.steer(sdt, pl.pos.x, pl.pos.z, d.speed, 8); this.face(this.toP, sdt, 4);
          if (dist < 2.6 && this.cd <= 0 && g.claimAttack(this)) { this.rush = false; this.setState('windup'); this.lungeA = this.toP; this.tg = this.telegraph({ shape: 'cone', x: this.pos.x, z: this.pos.z, ang: this.toP, r: 2.6, arc: 2.2, dur: 0.6, follow: this }); g.audio.play('telegraph'); }
          else if (dist > 3.4 && dist < 6 && this.cd <= 0 && (this.rushCd || 0) <= g.time && g.world.walkLine(this.pos.x, this.pos.z, pl.pos.x, pl.pos.z, this.radius * 0.9) && g.claimAttack(this)) { /* shield rush: telegraphed gap-closer so a kiting Rook can't ignore Knights (R7) */ this.rush = true; this.rushCd = g.time + 4; this.setState('windup'); this.lungeA = this.toP; this.tg = this.telegraph({ shape: 'line', x: this.pos.x, z: this.pos.z, ang: this.toP, len: 6.2, w: 1.35, dur: 0.62 }); /* width covers the hitbox (centre up to ~0.95 off-axis) */ g.audio.play('telegraph'); } }
        else if (this.state === 'windup' && this.rush) { this.vel.multiplyScalar(0.8); this.track(0.36, 3.5, sdt, 0.62, 13); this.face(this.lungeA, sdt, 12); this.squash = -0.3 * Math.min(1, this.stateT * 2);
          if (this.stateT > 0.62) { this.setState('attack'); this.vel.set(Math.cos(this.lungeA) * 13, 0, Math.sin(this.lungeA) * 13); g.audio.play('swing'); this.hitDone = false; } }
        else if (this.state === 'attack' && this.rush) { this.vel.set(Math.cos(this.lungeA) * 13, 0, Math.sin(this.lungeA) * 13); if (!this.hitDone && this.melee(1.0, 1.8, d.dmg * 0.8)) this.hitDone = true;
          if (this.hitDone || dist < this.radius * 1.25 + pl.radius + 0.2 || this.stateT > 0.44) { this.setState('recover'); this.vel.multiplyScalar(0.15); g.shake(0.15); } }
        else if (this.state === 'windup') { this.track(0.38, 4, sdt, 0.6, 8); this.face(this.lungeA, sdt, 6); if (this.tg) this.tg.ang = this.facing; if (this.stateT > 0.6) { this.setState('attack'); this.vel.set(Math.cos(this.facing) * 8, 0, Math.sin(this.facing) * 8); g.audio.play('swing'); this.hitDone = false; } }
        else if (this.state === 'attack') { if (!this.hitDone && this.melee(2.4, 2.2, d.dmg)) this.hitDone = true; if (this.stateT > 0.25) this.setState('recover'); }
        else if (this.state === 'recover') { if (this.stateT > (this.rush ? 1.0 : 0.8)) { this.setState('chase'); this.cd = this.rush ? 2.0 : 1.4; this.rush = false; g.releaseAttack(this); } }
        break;
      }
    }
  }
  // damage hook returns multiplier (shields / armour)
  dmgMul(info) {
    let m = this.status.corrode ? 1.25 : 1;
    if (this.def.shielded && !info.dot && this.state !== 'stagger' && this.state !== 'recover' && info.src !== 'special') { const ox = info.ox ?? (info.src === 'shot' ? info.x : this.g.player.pos.x), oz = info.oz ?? (info.src === 'shot' ? info.z : this.g.player.pos.z); const a = Math.atan2(oz - this.pos.z, ox - this.pos.x); const da = Math.atan2(Math.sin(a - this.facing), Math.cos(a - this.facing)); if (Math.abs(da) < 1.1) { m *= info.src === 'heavy' || info.src === 'melee' ? 0.6 : 0.2; this.blocked = true; } else this.blocked = false; }
    return m;
  }
  onHit(info) {
    this.flash = Math.min(1, Math.max(this.flash, info.src === 'shot' ? 0.55 : 1)); /* flashes never stack past one full flash */ this.squash = 0.35;
    const w = this.def.weight; if (!info.dot && !this.boss) { /* hit kick: the body visibly jolts away from the shot (visual only; light shots read as impacts) */ const pl = this.g.player, kx = this.pos.x - (info.ox ?? pl.pos.x), kz = this.pos.z - (info.oz ?? pl.pos.z), kl = Math.hypot(kx, kz) || 1; this.kickX = kx / kl; this.kickZ = kz / kl; this.kick = Math.max(this.kick || 0, (info.src === 'shot' && !info.heavy ? 0.09 : 0.14) * (1 - w * 0.4)); }
    this.vel.x += (info.knockX || 0) * (1 - w); this.vel.z += (info.knockZ || 0) * (1 - w);
    this.poise -= info.amount * (info.stagger ? 1.6 : 0.6) + (info.stagger || 0) * 15;
    if (this.poise <= 0 && this.state !== 'stagger' && this.type !== 'spire') { this.setState('stagger'); this.poise = this.def.poise; this.g.releaseAttack(this); if (this.tg) { this.tg.dead = true; this.tg = null; } (() => { const old = this.g.texts.find((t) => t.target === this && t.kind === 'status'); if (old) { old.t = 0; return; } this.g.texts.push({ kind: 'status', target: this, x: this.pos.x, y: 0, z: this.pos.z, txt: 'STAGGER', col: '#ffd36a', t: 0, life: 1.0, fixed: true }); })(); }
  }
  applyStatus(s) {
    const st = this.status; const def = STATUS[s];
    if (s === 'burn') { st.burn = st.burn || { t: 0, stacks: 0, tick: 0 }; st.burn.t = def.dur; st.burn.stacks = Math.min(5, st.burn.stacks + 1); }
    else if (s === 'shock') { if (!st.shock) { st.shock = { t: def.dur }; this.g.chainShock(this); } }
    else st[s] = { t: def.dur };
  }
  updateStatus(dt) {
    const st = this.status;
    for (const k of Object.keys(st)) { st[k].t -= dt; if (st[k].t <= 0) delete st[k]; }
    if (st.burn) { st.burn.tick -= dt; if (st.burn.tick <= 0) { st.burn.tick = 0.5; this.g.damage(this, { amount: 3 * st.burn.stacks * (this.g.run?.burnMul || 1), src: 'burn', quiet: true, col: [3, 1, 0.3], x: this.pos.x, z: this.pos.z, dot: true }); }
      if (Math.random() < 0.4) this.g.fx.p({ x: this.pos.x + (Math.random() - 0.5) * this.radius, y: 0.4 + Math.random() * 0.8, z: this.pos.z + (Math.random() - 0.5) * this.radius, vy: 1.5, life: 0.4, size: 2, size1: 1, c0: [3, 1.2, 0.3, 1], c1: [1, 0.2, 0, 0], drag: 1 }); }
    if (st.shock && Math.random() < 0.3) this.g.fx.p({ x: this.pos.x + (Math.random() - 0.5) * this.radius * 2, y: 0.3 + Math.random(), z: this.pos.z + (Math.random() - 0.5) * this.radius * 2, life: 0.06, size: 2, c0: [2, 2.5, 4, 1] });
    if (st.corrode && Math.random() < 0.15) this.g.fx.p({ x: this.pos.x, y: 0.8, z: this.pos.z, vx: (Math.random() - 0.5), vy: -0.5, life: 0.6, size: 2, add: false, c0: [0.3, 0.8, 0.2, 0.8] });
  }
  sync(dt) {
    const r = this.root; this.kick = (this.kick || 0) > 0.02 ? this.kick * Math.exp(-dt * 22) : 0; const kk = this.kick > 0.03 ? this.kick : 0; r.position.set(this.pos.x + (this.kickX || 0) * kk, this.hover + (this.def.flying ? Math.sin(this.t * 3) * 0.1 : 0), this.pos.z + (this.kickZ || 0) * kk);
    this.yawJit ??= (Math.random() - 0.5) * 0.8; r.rotation.y = Math.PI / 2 - this.facing + (this.state === 'windup' || this.state === 'attack' || this.boss ? 0 : this.yawJit);
    // ANIMATE ON TWELVES: pose + limb keys advance in held 1/12 s steps (pixel-art cadence); position/facing stay 60 fps.
    this.animAcc = (this.animAcc || 0) + dt; const step = this.animAcc >= 1 / 12 || this.state !== this.lastAnimState;
    const adt = step ? Math.min(0.2, this.animAcc) : 0; if (step) { this.animAcc = 0; this.lastAnimState = this.state; }
    const st = this.state, T = this.stateT, P = this.parts;
    const wind = st === 'windup' || st === 'windup2' ? 1 : 0;
    if (step) {
      this.keyT = (this.keyT || 0) + adt; const t = this.keyT;
      let tLean = 0, tStretch = 0, tDrop = 0, tFwd = 0; this.trem = 0;
      if (wind) { tLean = -0.22; tStretch = -0.24; tDrop = -0.096; tFwd = -0.08; this.trem = ((Math.floor(t * 15) % 2) * 2 - 1) * 0.032; } // COIL: drop 2px, lean back, 1px alternating tremble
      else if (st === 'attack') { tLean = T < 0.07 ? 0.2 : 0.12; tStretch = T < 0.07 ? 0.26 : 0.16; tDrop = -0.064; tFwd = T < 0.07 ? 0.22 : 0.14; } /* STRIKE: low, forward lunge (M3: a big pitch read as rearing/tumbling) */
      else if (st === 'recover') { tLean = 0.12; tStretch = -0.1; tDrop = -0.032; } // RECOVER: held sag
      else if (st === 'stagger') { tLean = (Math.floor(T * 12) % 2 ? -0.3 : 0.15) * Math.max(0, 1 - T / 0.45); tStretch = -0.1; }
      else tDrop = (Math.floor(t / 0.6) % 2) * 0.032; // IDLE: stepped 2-pose bob (1 native px, 1.2 s cycle)
      if (this.boss) { tLean *= 0.35; tStretch *= 0.4; this.trem *= 0.6; tFwd = 0; }
      this.pose = tLean; this.str = tStretch; this.drop = tDrop; this.fwd = tFwd;
      // per-type limb keys (held between steps)
      const moving = Math.hypot(this.vel.x, this.vel.z) > 0.6, beat = Math.floor(t / 0.6) % 2;
      if (P.legs && this.type === 'scrapper') P.legs.forEach((L, i) => { L.L.rotation.x = moving ? Math.sin(t * 16 + L.s * L.f * 1.5) * 0.5 : wind ? (L.f < 0 ? 0.35 * L.s : 0) : (Math.floor(t / 0.3) % P.legs.length === i ? 0.25 : 0); L.L.rotation.z = wind && L.f < 0 ? 0.25 * L.s : 0; });
      if (P.blades && this.type === 'scrapper') P.blades.forEach((A, i) => { A.rotation.y = (wind ? -0.95 : st === 'attack' ? 0.65 : this.standoff && st === 'chase' ? -0.6 : beat ? 0.12 : 0.02) * (i ? 1 : -1); /* blades tucked while circling close */ A.rotation.x = wind ? -0.35 : 0; });
      if (P.ring) P.ring.rotation.z += adt * 4;
      if (P.arms) P.arms.forEach((A, i) => { A.rotation.x = wind ? -2.6 * Math.min(1, Math.ceil(T * 6) / 3) : st === 'attack' ? 0.45 : st === 'recover' ? 0.25 : ((beat + i) % 2) * 0.17; });
      if (this.coreMat) { const c = (2.2 * (beat ? 1.15 : 0.85) + wind * 3) * (this.boss ? 0.6 : 1); this.coreMat.color.setRGB(c, c * 0.35, c * 0.1); }
      if (P.shards) P.shards.forEach((sh2, i) => { const a = t * 6 + i * Math.PI / 2; sh2.position.set(Math.cos(a) * 0.32, Math.sin(a * 0.7) * 0.15, Math.sin(a) * 0.32); sh2.rotation.set(a, a, 0); });
      if (P.blades && this.type === 'lurker') P.blades.forEach((A, i) => { A.rotation.x = wind ? -1.2 : st === 'attack' ? 0.8 : -0.2 + beat * 0.06; A.rotation.y = (i ? 1 : -1) * 0.2; });
      if (P.sword) P.sword.rotation.x = wind ? -2.2 : st === 'attack' ? 0.6 : -0.3 + beat * 0.05;
      if (P.barrel) P.barrel.rotation.x = wind ? -0.2 : -0.5;
      if (P.head && this.type === 'scrapper') P.head.position.y = 0.06 + (wind ? -0.03 : 0);
    }
    const PB = P.body; if (PB) { PB.userData.baseY ??= PB.position.y; PB.userData.baseZ ??= PB.position.z; PB.rotation.x = this.pose || 0; PB.position.x = this.trem || 0; PB.position.z = PB.userData.baseZ + (this.fwd || 0); PB.position.y = PB.userData.baseY + (this.drop || 0); }
    const sq = this.squash - (this.str || 0) * 0.6; const fwd = 1 + (this.str || 0) * 0.9; if (this.state !== 'spawn') r.scale.set(1 + sq * 0.3, 1 - sq * 0.35, (1 + sq * 0.3) * fwd).multiplyScalar((this.elite ? 1.15 : 1) * (this.boss ? 1.4 : 1.22));
    this.shadow.position.set(this.pos.x, 0.016, this.pos.z); this.shadow.scale.setScalar(this.def.flying ? 0.7 : 1);
    if (this.eliteRing) { this.eliteRing.position.set(this.pos.x, 0.03, this.pos.z); this.eliteRing.rotation.z += dt; }
    // eye tell: confined to the eye, below the bloom threshold; windup = hard 2-state strobe (readable without a glow blob)
    const k = wind ? (Math.floor(this.t * 10) % 2 ? 1.15 : 0.55) : 0.85; const base = this.type === 'lurker' || this.type === 'siren' ? [0.8, 0.29, 1] : [1, 0.29, 0.16];
    this.eyeMat.color.setRGB(base[0] * k, base[1] * k, base[2] * k);
    const f = this.flash, sh = this.status.shock ? 0.6 : 0, bu = this.status.burn ? 0.25 : 0;
    const fk = this.boss ? 0.22 : 0.3; for (const mm of this.mats) mm.emissive.setRGB(f * fk + bu * 0.5 + sh * 0.2, f * fk + bu * 0.15 + sh * 0.3, f * fk * 0.95 + sh * 0.5);
    if (this.type === 'wisp' || this.type === 'drone') this.g.lights.push(this.pos.x, this.hover + 0.4, this.pos.z, this.type === 'wisp' ? 0xffa040 : 0xffb050, 0.5, 2.2); /* hostile lights stay amber (crimson is Rook's) */
  }
  die(silent = false) {
    if (this.dead) return; this.dead = true; const g = this.g;
    g.releaseAttack(this); if (this.tg) this.tg.dead = true;
    // break apart: every part becomes a physical debris chunk with its own colour
    this.root.updateMatrixWorld(true); const v = new THREE.Vector3();
    this.root.traverse((o) => { if (!o.isMesh) return; o.getWorldPosition(v); const c = o.material.color; const big = Math.min(0.35, (o.geometry.boundingSphere || (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)).radius * 0.8);
      g.fx.chunk(v.x, v.y, v.z, [Math.min(0.8, c.r * 0.7), Math.min(0.8, c.g * 0.7), Math.min(0.8, c.b * 0.7)], Math.min(0.13, Math.max(0.06, big * 0.5)), 6, 3.5 + Math.random() * 2); });
    g.fx.explosion(this.pos.x, 0.6 + this.hover * 0.6, this.pos.z, this.radius > 0.6 ? 1.3 : 0.8, this.type === 'lurker' || this.type === 'siren' ? [0.8, 0.3, 1] : [1, 0.45, 0.15]);
    g.audio.play(this.radius > 0.6 ? 'explode' : 'smallExplode'); g.shake(this.radius > 0.6 ? 0.45 : 0.2);
    g.lights.push(this.pos.x, 1, this.pos.z, 0xff8a3a, 6, 6);
    this.remove(); g.onEnemyDeath(this, silent);
  }
  remove() { this.g.scene.remove(this.root, this.shadow); if (this.eliteRing) this.g.scene.remove(this.eliteRing); this.root.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); this.shadow.geometry.dispose(); for (const m of this.mats) m.dispose(); }
}
