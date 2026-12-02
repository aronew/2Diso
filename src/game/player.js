import * as THREE from 'three';
import { RookModel } from './rook.js';
import { WEAPONS, weaponStats } from './weapons.js';
import { glow } from '../render/materials.js';
import { markCharacter } from '../render/pipeline.js';
const LC_ARC = new THREE.Color(0.6, 0.4, 1), LC_RAIL = new THREE.Color(0.4, 1.2, 1.6); /* shared light colours: no per-shot allocation */
// Player controller. Timings (seconds) are explicit so cancel windows are designed, not emergent.
export const OVERHEAT = 1.8;
export const TUNING = {
  speed: 6.2, accel: 60, decel: 46, // fast start, crisp stop (~0.13s to halt)
  dashSpeed: 19, dashTime: 0.16, dashIFrames: 0.2, dashCharges: 2, dashRecharge: 0.85, dashEndLag: 0.05,
  meleeActive: [0.05, 0.13], meleeRecover: 0.24, meleeComboWindow: 0.11, meleeRange: 1.55, meleeArc: 2.2, meleeDmg: [16, 16, 30],
  hurtIFrames: 0.9, hurtStun: 0.12, maxHp: 100, ashMax: 100, specialCost: 100,
};
export class Player {
  constructor(game) {
    this.g = game; this.model = new RookModel(); markCharacter(this.model.root, 2); game.scene.add(this.model.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.radius = 0.32;
    this.maxHp = TUNING.maxHp; this.hp = this.maxHp; this.ash = 0; this.dashCharges = TUNING.dashCharges; this.dashRe = 0;
    this.state = 'move'; this.stateT = 0; this.invuln = 0; this.aimAngle = 0; this.moveAngle = 0; this.fireCd = 0; this.heat = 0; this.overheated = 0;
    this.charge = 0; this.charging = false; this.combo = 0; this.comboT = 0; this.meleeHit = new Set(); this.parryActive = false; this.parryR = TUNING.meleeRange;
    this.dead = false; this.ghosts = []; this.burstLeft = 0; this.burstT = 0; this.stepT = 0; this.beamT = 0; this.perfectCd = 0;
    this.loadout = [null, null]; this.slot = 0; this.stats = null; this.boons = null; this.flags = {};
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 12), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false })); this.shadow.rotation.x = -Math.PI / 2; this.shadow.layers.set(1); game.scene.add(this.shadow);
    // aim reticle on ground
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 4), glow(0x5ce6ff, 1.6, { transparent: true, opacity: 0.9 })); this.reticle.rotation.x = -Math.PI / 2; this.reticle.layers.set(1); game.scene.add(this.reticle);
    this.laser = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.03), glow(0x5ce6ff, 1.2, { transparent: true, opacity: 0.25, additive: true })); this.laser.rotation.x = -Math.PI / 2; this.laser.layers.set(1); game.scene.add(this.laser);
  }
  get weapon() { return this.loadout[this.slot]; }
  get dashing() { return this.state === 'dash'; }
  equip(items, boons) { this.loadout = items; this.boons = boons; this.refreshWeapon(); }
  refreshWeapon() { const w = this.weapon; if (!w) return; this.stats = weaponStats(w, this.boons); this.model.setWeapon(w.kind, w.rarity); markCharacter(this.model.root, 2); }
  setPos(x, z) { this.pos.set(x, 0, z); this.vel.set(0, 0, 0); }
  inArc(x, z) { const a = Math.atan2(z - this.pos.z, x - this.pos.x); let d = Math.atan2(Math.sin(a - this.aimAngle), Math.cos(a - this.aimAngle)); return Math.abs(d) < TUNING.meleeArc / 2; }
  remove() { this.g.scene.remove(this.model.root, this.shadow, this.reticle, this.laser); for (const gh of this.ghosts) this.g.scene.remove(gh.obj); }

  update(dt, input, inCombat) {
    const g = this.g, T = TUNING; this.stateT += dt; this.invuln = Math.max(0, this.invuln - dt); this.perfectCd -= dt;
    if (this.dead) { this.animate(dt); return; }
    if (g.run?.mods.plateGuard && !this.plateReady && (this.plateT = (this.plateT || 0) + dt) > 6) { this.plateReady = true; g.popText(this.pos.x, this.pos.z, 'PLATES UP', '#e8dcc8'); g.audio.play('chargeReady'); }
    // --- aim (mouse ground point or right stick)
    const mv = input.moveVec();
    if (input.usingPad) { const r = input.stickR; if (Math.hypot(r.x, r.y) > 0.3) this.aimAngle = g.screenToWorldAngle(r.x, r.y); else if (Math.hypot(mv.x, mv.y) > 0.3) this.aimAngle = g.screenToWorldAngle(mv.x, mv.y); this.aimPoint = null; }
    else { const p = g.mouseGround(); if (p) { this.aimAngle = Math.atan2(p.z - this.pos.z, p.x - this.pos.x); this.aimPoint = p; } }
    // aim assist (soft, controller only)
    if (input.usingPad) { const e = g.enemyInCone(this.pos.x, this.pos.z, this.aimAngle, 0.25, 12); if (e) this.aimAngle = Math.atan2(e.pos.z - this.pos.z, e.pos.x - this.pos.x); }
    // movement intent in world space (screen-relative)
    const wv = g.screenToWorld(mv.x, mv.y); const mag = Math.min(1, Math.hypot(mv.x, mv.y));
    if (mag > 0.1) this.moveAngle = Math.atan2(wv.z, wv.x);
    // dash recharge
    if (this.dashCharges < T.dashCharges) { this.dashRe += dt; if (this.dashRe >= T.dashRecharge) { this.dashRe = 0; this.dashCharges++; } }
    // heat
    this.heavyLock = Math.max(0, (this.heavyLock || 0) - dt); this.ventBuff = Math.max(0, (this.ventBuff || 0) - dt);
    if (this.overheated > 0) {
      // ACTIVE VENT: press vent while the marker crosses the window (0.55-0.85s into the lockout) to clear instantly + gain a damage buff
      const el = (this.overheatTotal || OVERHEAT) - this.overheated; this.ventWindow = el > 0.55 && el < 0.85;
      if (input.consume('vent') && !this.ventTried) { this.ventTried = true; if (this.ventWindow) { this.overheated = 0; this.heat = 0; this.ventBuff = 3; g.audio.play('perfectDodge'); g.popText(this.pos.x, this.pos.z, 'PERFECT VENT', '#5ce6ff'); g.events.emit('perfectVent'); } else { this.overheated += 0.4; this.overheatTotal = OVERHEAT + 0.4; g.audio.play('uiBack'); g.popText(this.pos.x, this.pos.z, 'JAMMED', '#ff9a3c'); } }
      if (this.overheated > 0) { this.overheated -= dt; if (this.overheated <= 0) { this.heat = 0.3; g.audio.play('vent'); } else if (Math.random() < 0.5) { const m = this.model.muzzleWorld(); g.fx.smoke(m.x, m.y, m.z, 1, [0.4, 0.42, 0.45], 2, 0.5, 1.5); } }
    } else { this.ventTried = false; if (this.fireCd <= -0.12) this.heat = Math.max(0, this.heat - dt * (this.stats?.cool || 0.6)); }
    this.fireCd -= dt; this.comboT -= dt;
    const st = this.stats;
    // ===== state machine =====
    const wantDash = input.peek('dash') && this.dashCharges > 0;
    switch (this.state) {
      case 'move': {
        // cancel-able actions from neutral
        if (wantDash) { input.consume('dash'); this.startDash(mag > 0.1 ? this.moveAngle : this.aimAngle); break; }
        if (input.consume('special') && this.ash >= T.specialCost) { this.special(); break; }
        if (input.consume('melee') || (this.combo > 0 && this.comboT > 0 && input.consume('melee'))) { this.startMelee(); break; }
        if (input.consume('swap') && this.loadout[1 - this.slot]) { this.slot = 1 - this.slot; this.refreshWeapon(); g.audio.play('uiConfirm'); this.charging = false; this.charge = 0; }
        // heavy charge
        if (input.held('heavy') && this.overheated <= 0 && this.heavyLock <= 0 && st) { if (!this.charging) { this.charging = true; this.charge = 0; g.audio.play('charge', { dur: st.chargeTime * st.chargeMul }); } const before = this.charge; this.charge = Math.min(1, this.charge + dt / (st.chargeTime * st.chargeMul)); if (before < 1 && this.charge >= 1) { g.audio.play('chargeReady'); const m = this.model.muzzleWorld(); g.fx.sparks(m.x, m.y, m.z, 8, [st.col[0] / 3, st.col[1] / 3, st.col[2] / 3], 3); } }
        else if (this.charging) { if (this.charge >= 1) this.heavy(); else g.audio.play('uiBack'); this.charging = false; this.charge = 0; }
        // light fire (held), bursts continue automatically
        if (this.burstLeft > 0 && this.overheated <= 0) { this.burstT -= dt; if (this.burstT <= 0) { this.fireShot(true); this.burstLeft--; this.burstT = st.burstGap; } }
        else if (input.held('fire') && !this.charging && this.fireCd <= 0 && this.overheated <= 0 && st) this.fire();
        const firing = input.held('fire') || this.charging;
        this.locomote(dt, wv, mag, firing ? (this.charging ? 0.55 : st?.moveMul || 1) : 1);
        break;
      }
      case 'dash': {
        const t = this.stateT; this.vel.set(Math.cos(this.dashAng) * T.dashSpeed, 0, Math.sin(this.dashAng) * T.dashSpeed);
        if (Math.random() < 0.6) g.fx.dust(this.pos.x, this.pos.z, 1);
        if (t > 0.04 && this.ghosts.length < 3 && Math.floor(t / 0.06) !== Math.floor((t - dt) / 0.06)) this.ghost(); /* 3 crisp, spaced afterimages */
        this.slide(dt);
        if (t >= T.dashTime) { this.state = 'dashEnd'; this.stateT = 0; this.vel.multiplyScalar(0.35); }
        break;
      }
      case 'dashEnd': { // short end lag; any action input exits immediately (cancel window)
        this.locomote(dt, wv, mag, 1);
        if (this.stateT >= T.dashEndLag || input.peek('fire') || input.peek('melee') || input.peek('dash') || input.held('fire')) { this.state = 'move'; this.stateT = 0; }
        break;
      }
      case 'melee': {
        const t = this.stateT, [a0, a1] = T.meleeActive;
        this.vel.multiplyScalar(Math.exp(-dt * 14)); if (t < a0 + 0.04) { this.vel.x += Math.cos(this.aimAngle) * 40 * dt; this.vel.z += Math.sin(this.aimAngle) * 40 * dt; }
        this.slide(dt);
        this.model.meleeSwing = Math.min(1, t / a1);
        if (!this.slashSpawned && this.model.meleeSwing >= 0.3) { this.slashSpawned = true; g.spawnSlash(this.pos.x, this.pos.z, this.aimAngle, this.model.meleeSide, this.combo === 3); }
        this.parryActive = t >= a0 - 0.02 && t <= a1 + 0.03;
        if (t >= a0 && t <= a1) this.meleeHits();
        // cancel windows: dash any time after active frames begin; next combo hit after combo window
        if (t > a0 && wantDash) { input.consume('dash'); this.endMelee(); this.startDash(mag > 0.1 ? this.moveAngle : this.aimAngle); break; }
        if (t > a1 + T.meleeComboWindow * 0.5 && this.combo < 3 && input.consume('melee')) { this.startMelee(); break; }
        if (t >= a1 + T.meleeRecover * (this.combo === 3 ? 1.4 : 1)) { this.endMelee(); }
        break;
      }
      case 'drink': { this.vel.multiplyScalar(Math.exp(-dt * 12)); this.slide(dt); if (this.stateT > 0.5) { this.heal(this.maxHp * 0.6); g.fx.ring(this.pos.x, this.pos.z, [0.5, 2.5, 1], 2, 0.4); this.state = 'move'; this.stateT = 0; } if (wantDash && this.stateT < 0.45) { input.consume('dash'); this.startDash(mag > 0.1 ? this.moveAngle : this.aimAngle); g.popText(this.pos.x, this.pos.z, 'SPILLED', '#ff9a3c'); } break; }
      case 'special': { this.vel.multiplyScalar(Math.exp(-dt * 10)); this.slide(dt); if (this.stateT > 0.35) { this.state = 'move'; this.stateT = 0; } break; }
      case 'stun': { this.vel.multiplyScalar(Math.exp(-dt * 8)); this.slide(dt); if (this.stateT > T.hurtStun) { this.state = 'move'; this.stateT = 0; } if (wantDash && this.stateT > 0.06) { input.consume('dash'); this.startDash(mag > 0.1 ? this.moveAngle : this.aimAngle); } break; }
    }
    // hazard floor
    if (g.world.get(Math.floor(this.pos.x), Math.floor(this.pos.z)) === 5 && !this.dashing) { this.hazardT = (this.hazardT || 0) + dt; if (this.hazardT > 0.45) { this.hazardT = 0; this.hurt(8, this.pos.x, this.pos.z, null, true); } }
    this.animate(dt, input);
  }
  locomote(dt, wv, mag, mul) {
    const T = TUNING; mul *= this.rushUntil > this.g.time ? 1 + (this.g.run?.mods.killRush || 0) : 1; const tx = wv.x * T.speed * mul * mag / (Math.hypot(wv.x, wv.z) || 1), tz = wv.z * T.speed * mul * mag / (Math.hypot(wv.x, wv.z) || 1);
    const k = mag > 0.1 ? T.accel : T.decel; const dx = tx - this.vel.x, dz = tz - this.vel.z, d = Math.hypot(dx, dz), step = k * dt;
    if (d <= step) { this.vel.x = tx; this.vel.z = tz; } else { this.vel.x += dx / d * step; this.vel.z += dz / d * step; }
    this.slide(dt);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp > 1) { this.stepT += dt * sp; if (this.stepT > 1.6) { this.stepT = 0; this.g.audio.play('step'); this.g.fx.dust(this.pos.x, this.pos.z, 2, this.g.dustCol); } }
  }
  slide(dt) { this.g.world.moveCircle(this.pos, this.vel.x * dt, this.vel.z * dt, this.radius);
    for (const e of this.g.enemies) { /* grounded bosses are solid: Rook can't stand inside the bell/footprint (R18) */
      if (!e.boss || e.dead || e.intangible || e.def?.flying || (e.noBlockT || 0) > this.g.time) continue; const dx = this.pos.x - e.pos.x, dz = this.pos.z - e.pos.z, dd = Math.hypot(dx, dz) || 0.001, min = e.radius * 0.95 + this.radius;
      if (dd < min) { const k = Math.min(min - dd, 0.6), ox = this.pos.x, oz = this.pos.z; this.push(dx / dd, dz / dd, k);
        if (Math.hypot(this.pos.x - ox, this.pos.z - oz) < k * 0.5) { /* pinned against a wall: escape sideways along the wall, preferring Rook's own heading (R5 Sexton trap) */ const base = Math.atan2(dz, dx), pref = Math.hypot(this.vel.x, this.vel.z) > 0.5 ? Math.atan2(this.vel.z, this.vel.x) : null; let best = null, bd = 1e9;
          for (const da of [1.0, -1.0, 1.6, -1.6, 2.2, -2.2]) { const a = base + da, sc = pref == null ? Math.abs(da) : Math.abs(Math.atan2(Math.sin(a - pref), Math.cos(a - pref))); if (sc < bd && !this.g.world.circleBlocked(ox + Math.cos(a) * 0.15, oz + Math.sin(a) * 0.15, this.radius)) { bd = sc; best = a; } }
          if (best != null) { this.pos.x = ox; this.pos.z = oz; this.push(Math.cos(best), Math.sin(best), k); } } } } }
  /* wall-safe push: sub-stepped so a large correction can never tunnel through a wall or locked door (gameplay R4 C1) */
  push(nx, nz, k) { const steps = Math.ceil(k / 0.15); for (let i = 0; i < steps; i++) { const r = this.g.world.moveCircle(this.pos, nx * k / steps, nz * k / steps, this.radius); if (r.hitX && r.hitZ) break; } }
  startDash(ang) {
    const g = this.g; this.state = 'dash'; this.stateT = 0; this.dashAng = ang; this.dashCharges--; this.relayUsed = false; this.invuln = Math.max(this.invuln, TUNING.dashIFrames);
    this.charging = false; this.charge = 0; this.burstLeft = 0; g.audio.play('dash'); g.fx.dust(this.pos.x, this.pos.z, 6);
    this.g.events.emit('dash');
  }
  ghost() {
    // afterimage: flat dark-crimson silhouette, depth-tested and offset behind Rook so it never draws over him
    const obj = this.model.root.clone(true); const mat = new THREE.MeshBasicMaterial({ color: 0x6e1428 });
    obj.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = false; o.onBeforeRender = () => {}; } o.layers.set(1); });
    const da = this.dashAng ?? this.aimAngle; obj.position.x -= Math.cos(da) * 0.35; obj.position.z -= Math.sin(da) * 0.35;
    obj.visible = false; /* echoes only appear once Rook has cleared them, so they never overprint his silhouette */ this.g.scene.add(obj); this.ghosts.push({ obj, t: 0, mat });
  }
  nearMiss(p) { // perfect dodge: projectile grazes during the first 60% of the dash
    if (this.perfectCd > 0 || !this.dashing || this.stateT > TUNING.dashTime * 0.6) return; this.perfectCd = 1.2; const g = this.g;
    g.audio.play('perfectDodge'); g.slowmo(0.35, 0.3); this.g.addAsh(12); g.popText(this.pos.x, this.pos.z, 'PERFECT', '#5ce6ff'); this.dashCharges = Math.min(TUNING.dashCharges, this.dashCharges + 1); g.events.emit('perfectDodge');
  }
  fire() {
    const st = this.stats; this.fireCd = st.rate / st.rateMul;
    if (st.burst) { this.burstLeft = st.burst - 1; this.burstT = st.burstGap; this.fireShot(true); return; }
    this.fireShot(false);
  }
  fireShot(isBurst) {
    const g = this.g, st = this.stats; const m = this.model.muzzleWorld(); const a0 = this.aimAngle;
    const dmgMul = st.dmgMul * (g.run?.dmgMul || 1) * (this.ventBuff > 0 ? 1.2 : 1);
    this.heat += st.heat * st.heatMul; if (this.heat >= 1) { this.heat = 1; this.overheated = OVERHEAT; this.overheatTotal = OVERHEAT; this.burstLeft = 0; g.audio.play('overheat'); }
    this.model.recoil = st.recoil; g.shake(st.shake, a0);
    const col = st.col, cn = [col[0] / 3, col[1] / 3, col[2] / 3];
    if (st.beam) { this.fireBeam(m, dmgMul); return; }
    g.audio.play(st.sfx); g.fx.muzzle(m.x, m.y, m.z, Math.cos(a0), Math.sin(a0), cn, st.pellets ? 14 : 6, st.pellets ? 1.6 : 1);
    g.lights.push(m.x, m.y + 0.2, m.z, (this._muzCol ||= new THREE.Color()).setRGB(cn[0], cn[1], cn[2]), st.pellets ? 6 : 3, 5);
    if (!st.pellets) g.fx.shell(m.x - Math.cos(a0) * 0.35, m.y, m.z - Math.sin(a0) * 0.35, Math.cos(a0), Math.sin(a0));
    const n = st.pellets || 1;
    for (let i = 0; i < n; i++) {
      const a = a0 + (n > 1 ? (i / (n - 1) - 0.5) * st.spread + (Math.random() - 0.5) * 0.08 : (Math.random() - 0.5) * st.spread);
      const sp = st.speed * (n > 1 ? 0.85 + Math.random() * 0.3 : 1);
      const crit = Math.random() < st.crit + (g.run?.critBonus || 0);
      g.proj.spawn({ team: 'player', kind: 'bolt', x: m.x, y: m.y, z: m.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, dmg: st.dmg * dmgMul * (crit ? st.critMul : 1), crit, col: crit ? [3.2, 2.6, 1.2] : col, life: st.range * 0.95, len: n > 1 ? 0.45 : 1.0, knock: st.knock, pierce: st.pierce, status: this.rollStatus(st), weapon: this.weapon.kind });
    }
    if (n > 1) { g.fx.smoke(m.x, m.y, m.z, 3, [0.2, 0.18, 0.18], 3, 0.5, 0.6); this.vel.x -= Math.cos(a0) * 3; this.vel.z -= Math.sin(a0) * 3; }
  }
  rollStatus(st) { const list = []; if (st.status && Math.random() < st.statusChance) list.push(st.status); for (const [s, c] of st.extraStatus) if (Math.random() < c) list.push(s); return list.length ? list : null; }
  fireBeam(m, dmgMul) {
    const g = this.g, st = this.stats; g.audio.play('lance');
    const a = this.aimAngle, dx = Math.cos(a), dz = Math.sin(a);
    let len = g.world.raycast(m.x, m.z, dx, dz, st.beam);
    // first enemy along beam
    let best = null, bt = len;
    for (const e of g.enemies) { if (e.dead || e.intangible) continue; const ex = e.pos.x - m.x, ez = e.pos.z - m.z; const t = ex * dx + ez * dz; if (t < 0 || t > bt) continue; const px = ex - dx * t, pz = ez - dz * t; if (px * px + pz * pz < (e.radius + 0.2) ** 2) { best = e; bt = t; } }
    len = bt;
    // jagged arc particles along the beam
    let x = m.x, z = m.z; const segs = Math.ceil(len / 0.3);
    for (let i = 0; i <= segs; i++) { const t = i / segs * len, j = (Math.random() - 0.5) * 0.25; g.fx.p({ x: m.x + dx * t - dz * j, y: m.y + (Math.random() - 0.5) * 0.1, z: m.z + dz * t + dx * j, life: 0.08, size: Math.random() < 0.3 ? 2 : 1, c0: [1.8, 1.4, 3.5, 1], c1: [0.5, 0.3, 1.5, 0], drag: 0 }); }
    g.lights.push(m.x + dx * len * 0.5, 0.8, m.z + dz * len * 0.5, LC_ARC, 3, 4);
    if (best) {
      const crit = Math.random() < st.crit + (g.run?.critBonus || 0);
      g.damage(best, { amount: st.dmg * dmgMul * (crit ? st.critMul : 1), crit, knockX: dx * st.knock, knockZ: dz * st.knock, status: this.rollStatus(st), src: 'beam', col: st.col, x: m.x + dx * len, z: m.z + dz * len, weapon: 'lance', quiet: true });
      g.fx.sparks(m.x + dx * len, m.y, m.z + dz * len, 2, [0.6, 0.5, 1], 3);
    }
    this.model.recoil = 0.1;
  }
  heavy() {
    const g = this.g, st = this.stats, m = this.model.muzzleWorld(), a = this.aimAngle, dx = Math.cos(a), dz = Math.sin(a);
    const dmgMul = st.dmgMul * (g.run?.dmgMul || 1) * (this.ventBuff > 0 ? 1.2 : 1); const cn = [st.col[0] / 3, st.col[1] / 3, st.col[2] / 3];
    this.model.recoil = 1.4; this.vel.x -= dx * 5; this.vel.z -= dz * 5;
    this.heat += 0.4 * st.heatMul; this.heavyLock = 0.3; this.fireCd = Math.max(this.fireCd, 0.25);
    if (this.heat >= 1) { this.heat = 1; this.overheated = OVERHEAT; this.overheatTotal = OVERHEAT; g.audio.play('overheat'); }
    const kind = this.weapon.kind; g.events.emit('heavy', kind); if (g.run?.mods.heavyFire) g.after(0.25, () => { const fx = this.pos.x + dx * 3, fz = this.pos.z + dz * 3; if (g.world.walkableAt(fx, fz)) g.fires.push({ x: fx, z: fz, life: 3, t: 0, tick: 0, friendly: true }); });
    if (kind === 'carbine') { // instant piercing rail
      const len = g.world.raycast(m.x, m.z, dx, dz, 18); g.audio.play('rail'); g.shake(0.35, a); g.hitstop(0.04);
      for (let t = 0; t < len; t += 0.12) g.fx.p({ x: m.x + dx * t, y: m.y, z: m.z + dz * t, life: 0.35, size: 3, size1: 1, c0: [2, 4, 5, 1], c1: [0.2, 0.8, 1.4, 0], drag: 0 });
      for (let t = 0; t < len; t += 0.5) g.fx.p({ x: m.x + dx * t, y: m.y, z: m.z + dz * t, vy: 0.5, life: 0.7, size: 2, size1: 4, add: false, c0: [0.5, 0.6, 0.7, 0.5], c1: [0.2, 0.2, 0.3, 0] });
      g.fx.muzzle(m.x, m.y, m.z, dx, dz, cn, 18, 2); g.lights.push(m.x + dx * 2, 1, m.z + dz * 2, LC_RAIL, 10, 8);
      for (const e of g.enemies) { if (e.dead) continue; const ex = e.pos.x - m.x, ez = e.pos.z - m.z; const t = ex * dx + ez * dz; if (t < 0 || t > len) continue; const px = ex - dx * t, pz = ez - dz * t; if (px * px + pz * pz < (e.radius + 0.35) ** 2) g.damage(e, { amount: st.heavyDmg * dmgMul, crit: true, knockX: dx * 9, knockZ: dz * 9, stagger: 1, src: 'heavy', heavy: true, col: st.col, x: e.pos.x, z: e.pos.z, status: this.rollStatus(st) }); }
      g.fx.sparks(m.x + dx * len, m.y, m.z + dz * len, 16, cn, 7);
    } else if (kind === 'scatter') { // explosive slug
      g.audio.play('slug'); g.shake(0.4, a); g.fx.muzzle(m.x, m.y, m.z, dx, dz, cn, 20, 2.2);
      g.proj.spawn({ team: 'player', kind: 'bolt', big: true, heavy: true, x: m.x, y: m.y, z: m.z, vx: dx * 22, vz: dz * 22, dmg: st.heavyDmg * dmgMul, col: [3, 1.6, 0.5], life: 0.7, len: 0.5, knock: 10, stagger: 1, explode: { r: 2.0, dmg: st.heavyDmg * 0.55 * dmgMul } });
    } else if (kind === 'lance') { // arc mine
      g.audio.play('chargeReady'); g.spawnMine(m.x + dx * 0.5, m.z + dz * 0.5, dx * 9, dz * 9, st.heavyDmg * dmgMul);
    } else { // flame vent
      g.audio.play('slug'); g.shake(0.25, a);
      for (let i = 0; i < 16; i++) { const aa = a + (Math.random() - 0.5) * 0.7, sp = 8 + Math.random() * 6; g.proj.spawn({ team: 'player', kind: 'bolt', trail: true, heavy: true, x: m.x, y: m.y, z: m.z, vx: Math.cos(aa) * sp, vz: Math.sin(aa) * sp, dmg: st.heavyDmg * dmgMul, col: [3, 0.9 + Math.random(), 0.2], life: 0.35, len: 0.2, knock: 1.5, pierce: 3, status: ['burn'] }); }
    }
  }
  startMelee() {
    const g = this.g; this.combo = this.comboT > 0 ? (this.combo % 3) + 1 : 1; this.comboT = 0.6; this.state = 'melee'; this.stateT = 0; this.meleeHit.clear();
    this.model.meleeSide = this.combo === 2 ? -1 : 1; this.model.meleeSwing = 0; g.audio.play('swing'); this.charging = false; this.charge = 0; this.burstLeft = 0;
    this.slashSpawned = false; /* the arc spawns on the snap-through key, not at windup (M3: it led the blade by ~100 ms) */
  }
  endMelee() { this.state = 'move'; this.stateT = 0; this.model.meleeSwing = -1; this.parryActive = false; }
  meleeHits() {
    const g = this.g, T = TUNING, dmg = T.meleeDmg[this.combo - 1] * (g.run?.meleeMul || 1) * (g.run?.dmgMul || 1) * (this.ventBuff > 0 ? 1.2 : 1);
    for (const e of g.enemies) {
      if (e.dead || e.intangible || this.meleeHit.has(e)) continue; const dx = e.pos.x - this.pos.x, dz = e.pos.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > T.meleeRange + e.radius || !this.inArc(e.pos.x, e.pos.z)) continue; this.meleeHit.add(e);
      const crit = Math.random() < 0.1 + (g.run?.critBonus || 0);
      g.damage(e, { amount: dmg * (crit ? 2 : 1), crit, knockX: dx / d * (this.combo === 3 ? 11 : 5), knockZ: dz / d * (this.combo === 3 ? 11 : 5), stagger: this.combo === 3 ? 1 : 0.5, src: 'melee', col: [3, 1.6, 0.6], x: e.pos.x, z: e.pos.z });
      g.hitstop(this.combo === 3 ? 0.09 : 0.05); g.addAsh(4);
    }
  }
  special() {
    const g = this.g; this.ash -= TUNING.specialCost; this.state = 'special'; this.stateT = 0; this.invuln = Math.max(this.invuln, 0.5);
    g.audio.play('special'); g.shake(0.7); g.flash(0.25, '#ff9a3c'); g.hitstop(0.08);
    g.fx.ring(this.pos.x, this.pos.z, [3, 1.2, 0.4], 5.5, 0.45); g.fx.ring(this.pos.x, this.pos.z, [1, 2, 3], 4, 0.3);
    g.fx.explosion(this.pos.x, 0.5, this.pos.z, 1.4, [1, 0.5, 0.15]);
    g.proj.list = g.proj.list.filter((p) => { if (p.team === 'enemy' && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 6) { g.fx.sparks(p.x, p.y, p.z, 2, [1, 0.6, 0.2], 2); g.dropAsh(p.x, p.z, 1); return false; } return true; });
    for (const e of g.enemies) { if (e.dead) continue; const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); if (d < 5.5) g.damage(e, { amount: 60 * (g.run?.specialMul || 1), knockX: (e.pos.x - this.pos.x) / d * 12, knockZ: (e.pos.z - this.pos.z) / d * 12, stagger: 1, src: 'special', col: [3, 1.2, 0.4], status: ['burn'], x: e.pos.x, z: e.pos.z }); }
    if (g.run?.mods.pulseHeal) this.heal(g.run.mods.pulseHeal);
    g.events.emit('special');
  }
  hurt(amount, sx, sz, src, environmental = false) {
    const g = this.g; if (this.dead) return false;
    if (this.invuln > 0) { if (this.dashing && src) this.nearMiss(src); return false; }
    if (g.godMode) amount = 0;
    if (g.run?.mods.plateGuard) { this.plateT = 0; if (this.plateReady && amount > 0 && !environmental) { /* Ceramic Plating: plates take the hit */ this.plateReady = false; this.invuln = 0.5; g.audio.play('shieldHit'); g.hitstop(0.05); g.shake(0.25); g.fx.sparks(this.pos.x, 1, this.pos.z, 10, [0.9, 0.85, 0.75], 5); g.popText(this.pos.x, this.pos.z, 'PLATE', '#e8dcc8'); return false; } }
    amount *= g.run?.dmgTakenMul || 1;
    this.hp -= amount; this.invuln = TUNING.hurtIFrames; this.model.flash = 1; g.audio.play('hurt'); g.shake(0.45); g.hitstop(0.08); g.hurtPulse = 1;
    const dx = this.pos.x - sx, dz = this.pos.z - sz, d = Math.hypot(dx, dz) || 1; this.vel.x = dx / d * 7; this.vel.z = dz / d * 7;
    if (!environmental) { this.state = 'stun'; this.stateT = 0; this.charging = false; this.charge = 0; this.burstLeft = 0; this.model.meleeSwing = -1; }
    g.fx.sparks(this.pos.x, 0.9, this.pos.z, 10, [1, 0.15, 0.15], 5); if (amount >= 0.5) g.popText(this.pos.x, this.pos.z, '-' + Math.round(amount), '#ff4a5a');
    g.events.emit('playerHurt', amount);
    if (this.hp <= 0) { this.hp = 0; this.die(); }
    else if (this.hp < this.maxHp * 0.25) g.audio.play('lowHp');
    return true;
  }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); this.g.audio.play('heal'); this.g.popText(this.pos.x, this.pos.z, '+' + Math.round(n), '#7cf2a0'); }
  die() {
    if (this.g.run?.revive) { this.g.run.revive = false; this.hp = this.maxHp * 0.4; this.invuln = 2; this.g.popText(this.pos.x, this.pos.z, 'ASH CORE REIGNITES', '#ff9a3c'); this.g.flash(0.4, '#ff9a3c'); this.g.audio.play('special'); return; }
    this.dead = true; this.state = 'dead'; this.stateT = 0; this.g.audio.play('death'); this.g.slowmo(1.2, 0.25); this.g.events.emit('playerDied');
  }
  animate(dt, input) {
    const m = this.model, sp = Math.hypot(this.vel.x, this.vel.z) / TUNING.speed;
    m.root.position.copy(this.pos);
    if (this.dead) { m.root.rotation.x = Math.min(Math.PI / 2.2, this.stateT * 3); m.root.position.y = -Math.min(0.25, this.stateT * 0.5); }
    else m.root.rotation.x = 0;
    // convert world angle (atan2(z,x)) to model yaw (model faces +z)
    m.animate({ dt, t: this.g.time, speed: Math.min(1.2, sp), aimYaw: Math.PI / 2 - this.aimAngle, moveYaw: Math.PI / 2 - this.moveAngle, dashing: this.dashing, charge: this.charge, invuln: this.invuln > 0, heat: this.heat, overheated: this.overheated > 0 });
    this.shadow.position.set(this.pos.x, 0.015, this.pos.z);
    // reticle + aim laser
    const rp = this.aimPoint; const show = !this.dead && this.g.showReticle;
    this.reticle.visible = show; this.laser.visible = show && (this.charging || input?.usingPad);
    if (rp && !input?.usingPad) this.reticle.position.set(rp.x, 0.03, rp.z); else this.reticle.position.set(this.pos.x + Math.cos(this.aimAngle) * 3.5, 0.03, this.pos.z + Math.sin(this.aimAngle) * 3.5);
    this.reticle.rotation.z = this.g.time * 2; const rs = 1 + this.charge * 0.8; this.reticle.scale.setScalar(rs);
    const L = 6; this.laser.position.set(this.pos.x + Math.cos(this.aimAngle) * L / 2, 0.05, this.pos.z + Math.sin(this.aimAngle) * L / 2); this.laser.scale.x = L; this.laser.rotation.z = -this.aimAngle; this.laser.material.opacity = 0.15 + this.charge * 0.5;
    for (let i = this.ghosts.length - 1; i >= 0; i--) { const gh = this.ghosts[i]; gh.t += dt; gh.obj.visible = Math.hypot(gh.obj.position.x - this.pos.x, gh.obj.position.z - this.pos.z) > 0.9; gh.mat.color.setHex(gh.t / 0.28 < 0.5 ? 0x6e1428 : 0x3a0c18); /* 2 flat colour steps, hard edges */ if (gh.t > 0.28) { this.g.scene.remove(gh.obj); gh.mat.dispose(); this.ghosts.splice(i, 1); } }
    // footstep light from the Ash Core: rook carries a small warm light so they always read
    this.g.lights.push(this.pos.x + 1.6, 3.2, this.pos.z + 1.6, this.g.heroLightCol, 1.1 + this.charge * 1.5, 6.5);
  }
}
