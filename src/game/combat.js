import * as THREE from 'three';
import { glow } from '../render/materials.js';
// Projectiles, damage resolution, status effects.
export const STATUS = {
  burn: { name: 'BURN', col: [1, 0.45, 0.1], dur: 3, tick: 0.5 },
  shock: { name: 'SHOCK', col: [0.55, 0.85, 1], dur: 0.4 },
  corrode: { name: 'CORRODE', col: [0.5, 1, 0.4], dur: 4 },
  chill: { name: 'CHILL', col: [0.6, 0.9, 1], dur: 2.5 },
};
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Projectiles {
  constructor(game) {
    this.g = game; this.list = [];
    const mk = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); game.scene.add(m); return m; };
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.boltMesh = mk(new THREE.BoxGeometry(0.1, 0.1, 1), white, 400);
    this.orbMesh = mk(new THREE.IcosahedronGeometry(1, 1), white, 600);
    this.orbCore = mk(new THREE.IcosahedronGeometry(1, 0), white, 600);
  }
  spawn(o) {
    o.y ??= 0.75; o.r ??= 0.12; o.life ??= 2; o.t = 0; o.pierce ??= 0; o.hit = new Set(); o.kind ??= 'bolt'; o.len ??= 0.6; o.col ??= [0.4, 1.6, 2.2];
    o.knock ??= 2; o.crit ??= false; this.list.push(o); return o;
  }
  clear(team) { this.list = team ? this.list.filter((p) => p.team !== team) : []; }
  update(dt) {
    const g = this.g, W = g.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]; p.t += dt;
      if (p.homing && p.team === 'player') { const e = g.nearestEnemy(p.x, p.z, 6); if (e) { const a = Math.atan2(p.vz, p.vx), b = Math.atan2(e.pos.z - p.z, e.pos.x - p.x); let d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); const sp = Math.hypot(p.vx, p.vz); const na = a + Math.sign(d) * Math.min(Math.abs(d), p.homing * dt); p.vx = Math.cos(na) * sp; p.vz = Math.sin(na) * sp; } }
      if (p.accel) { const sp = Math.hypot(p.vx, p.vz); const ns = Math.max(0.5, sp + p.accel * dt); p.vx *= ns / sp; p.vz *= ns / sp; }
      if (p.curve) { const a = Math.atan2(p.vz, p.vx) + p.curve * dt, sp = Math.hypot(p.vx, p.vz); p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; }
      const steps = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vz) * dt / 0.25));
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        p.x += p.vx * dt / steps; p.z += p.vz * dt / steps;
        if (W.blocksShot(Math.floor(p.x), Math.floor(p.z))) { dead = true; this.impactWall(p); break; }
        if (p.team === 'player') {
          for (const e of g.enemies) {
            if (e.dead || p.hit.has(e) || e.intangible) continue; const rr = e.radius + p.r;
            if ((e.pos.x - p.x) ** 2 + (e.pos.z - p.z) ** 2 < rr * rr) {
              p.hit.add(e); const L = Math.hypot(p.vx, p.vz) || 1;
              g.damage(e, { amount: p.dmg, crit: p.crit, knockX: p.vx / L * p.knock, knockZ: p.vz / L * p.knock, status: p.status, stagger: p.stagger || 0, src: 'shot', heavy: p.heavy, col: p.col, x: p.x, z: p.z, weapon: p.weapon });
              if (p.explode) { g.explode(p.x, p.z, p.explode.r, p.explode.dmg, 'player', p.col, p.heavy); dead = true; break; }
              if (p.pierce-- <= 0) { dead = true; break; }
            }
          }
        } else if (p.team === 'enemy') {
          const pl = g.player; if (pl && !pl.dead) {
            const rr = pl.radius + p.r, d2 = (pl.pos.x - p.x) ** 2 + (pl.pos.z - p.z) ** 2;
            if (pl.parryActive && d2 < (pl.parryR + p.r) ** 2 && pl.inArc(p.x, p.z)) { this.reflect(p); break; }
            if (d2 < rr * rr) { if (pl.hurt(p.dmg, p.x, p.z, p)) { dead = true; g.fx.sparks(p.x, p.y, p.z, 6, p.colN || [1, 0.4, 0.2], 4); } break; }
            else if (pl.dashing && d2 < (rr + 0.35) ** 2 && p.vx * (pl.pos.x - p.x) + p.vz * (pl.pos.z - p.z) > 0) pl.nearMiss(p);
          }
        }
      }
      if (p.t > p.life) { dead = true; if (p.explode) g.explode(p.x, p.z, p.explode.r, p.explode.dmg, p.team, p.col); else if (p.team === 'enemy') g.fx.sparks(p.x, p.y, p.z, 3, p.colN || [1, 0.4, 0.2], 1.5); }
      if (dead) { this.list.splice(i, 1); continue; }
      // trails
      if (p.trail !== false && p.kind === 'bolt') g.fx.p({ x: p.x, y: p.y, z: p.z, life: 0.12, size: p.big ? 2 : 1, c0: [p.col[0], p.col[1], p.col[2], 1], c1: [p.col[0] * 0.3, p.col[1] * 0.3, p.col[2] * 0.3, 0], drag: 0 });
      if (p.kind === 'orb' && Math.random() < 0.5) g.fx.p({ x: p.x + (Math.random() - 0.5) * 0.1, y: p.y, z: p.z + (Math.random() - 0.5) * 0.1, life: 0.2, size: 2, size1: 1, c0: [p.col[0] * 0.6, p.col[1] * 0.6, p.col[2] * 0.6, 1], c1: [p.col[0] * 0.1, 0, 0, 0], drag: 0 });
    }
    // draw instanced
    let nb = 0, no = 0;
    for (const p of this.list) {
      if (p.kind === 'bolt' && nb < 400) {
        const L = Math.hypot(p.vx, p.vz) || 1; tmpQ.setFromUnitVectors(tmpV.set(0, 0, 1), tmpS.set(p.vx / L, 0, p.vz / L));
        const sc = p.big ? 2.2 : 1; tmpM.compose(tmpV.set(p.x - p.vx / L * p.len * 0.5, p.y, p.z - p.vz / L * p.len * 0.5), tmpQ, tmpS.set(sc, sc, p.len));
        this.boltMesh.setMatrixAt(nb, tmpM); this.boltMesh.instanceColor.setXYZ(nb, p.col[0], p.col[1], p.col[2]); nb++;
      } else if (p.kind === 'orb' && no < 600) {
        const pulse = 1 + Math.sin(p.t * 20) * 0.12; const r = p.r * pulse;
        tmpM.compose(tmpV.set(p.x, p.y, p.z), tmpQ.identity(), tmpS.set(r, r, r)); this.orbMesh.setMatrixAt(no, tmpM); this.orbMesh.instanceColor.setXYZ(no, p.col[0], p.col[1], p.col[2]);
        tmpM.compose(tmpV.set(p.x, p.y + r * 0.2, p.z), tmpQ.identity(), tmpS.set(r * 0.55, r * 0.55, r * 0.55)); this.orbCore.setMatrixAt(no, tmpM); this.orbCore.instanceColor.setXYZ(no, 3.5, 3.2, 2.8); no++;
      }
    }
    for (const [m, n] of [[this.boltMesh, nb], [this.orbMesh, no], [this.orbCore, no]]) { m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  impactWall(p) {
    const g = this.g; const L = Math.hypot(p.vx, p.vz) || 1;
    g.fx.sparks(p.x - p.vx / L * 0.1, p.y, p.z - p.vz / L * 0.1, p.team === 'player' ? 5 : 4, p.colN || [p.col[0] / 3, p.col[1] / 3, p.col[2] / 3], 4, Math.atan2(-p.vz, -p.vx), 1.6);
    if (p.explode) g.explode(p.x - p.vx / L * 0.2, p.z - p.vz / L * 0.2, p.explode.r, p.explode.dmg, p.team, p.col);
  }
  reflect(p) {
    const g = this.g, pl = g.player; p.team = 'player'; p.hit = new Set();
    const a = pl.aimAngle, sp = Math.hypot(p.vx, p.vz) * 1.6; p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.dmg = Math.max(18, p.dmg * 3); p.col = [3, 2.2, 0.8]; p.life = p.t + 1.5; p.crit = true; p.pierce = 1;
    g.fx.sparks(p.x, p.y, p.z, 10, [1, 0.8, 0.3], 6); g.audio.play('clang'); g.hitstop(0.05); g.addAsh(6); g.popText(p.x, p.z, 'PARRY', '#ffd36a'); if (g.run?.mods.parryHeal) pl.heal(g.run.mods.parryHeal);
  }
}
