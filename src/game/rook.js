import * as THREE from 'three';
import { cbox, taper } from '../render/geo.js';
import { glow } from '../render/materials.js';
import { GRAD, DETAIL } from '../render/materials.js';
// Rook: crimson hood + short cloak, charcoal armour, pale ceramic plates, luminous weapon core.
// Built from primitives at a scale where 0.045u ~= 1 screen pixel, then animated procedurally.
const M = (c, e, k = 'bevel') => { const m = new THREE.MeshToonMaterial({ color: new THREE.Color(c).multiplyScalar(k ? 1.16 : 1), gradientMap: GRAD, map: k ? DETAIL[k] : null }); if (e) { m.emissive = new THREE.Color(e); } return m; };
function bx(w, h, d, m, x = 0, y = 0, z = 0, parent) { const o = new THREE.Mesh(cbox(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; if (parent) parent.add(o); return o; }

// hood: hexagonal hood that comes to a drooping point behind the head
function hoodGeo() {
  const g = new THREE.ConeGeometry(0.27, 0.5, 7, 2, true); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y > 0.2) { z -= 0.12; y -= 0.04; } // tip droops back
    if (z > 0.1 && y < 0.1) { z += 0.04; } // brim forward
    p.setXYZ(i, x * 1.05, y, z); }
  g.computeVertexNormals(); return g;
}
export const ARMOR_TINTS = { base: 0x50586a, ceramic: 0xece4d2, crimson: 0xa8101e, crimsonD: 0x5a0a12 };

export class RookModel {
  constructor() {
    this.root = new THREE.Group();
    this.mats = {
      armor: M(ARMOR_TINTS.base), armorD: M(0x2a2e38), ceramic: M(ARMOR_TINTS.ceramic), crimson: M(ARMOR_TINTS.crimson, 0, null), crimsonD: M(ARMOR_TINTS.crimsonD, 0, null),
      cloth: M(0x3a2a2a), face: new THREE.MeshBasicMaterial({ color: 0x030304 }), metal: M(0x6a7482, 0, 'plate'), metalD: M(0x30353f, 0, 'plate'), leather: M(0x3a2a1e),
    };
    this.mats.crimson.userData.baseEm = [0.16, 0.0, 0.02]; this.mats.crimsonD.userData.baseEm = [0.07, 0.0, 0.01];
    this.allMats = Object.values(this.mats);
    const m = this.mats;
    this.body = new THREE.Group(); this.root.add(this.body);
    // legs
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(0.1 * s, 0.62, 0); this.body.add(hip);
      bx(0.13, 0.32, 0.15, m.armor, 0, -0.15, 0, hip); bx(0.11, 0.16, 0.04, m.ceramic, 0, -0.12, 0.08, hip); bx(0.14, 0.04, 0.16, m.crimsonD, 0, -0.02, 0, hip);
      const knee = new THREE.Group(); knee.position.set(0, -0.3, 0); hip.add(knee);
      bx(0.12, 0.3, 0.13, m.armorD, 0, -0.14, 0, knee);
      bx(0.1, 0.1, 0.06, m.ceramic, 0, -0.02, 0.07, knee); // knee plate
      bx(0.13, 0.18, 0.15, m.ceramic, 0, -0.16, 0.0, knee); // ceramic greave (reads from every angle)
      bx(0.15, 0.09, 0.22, m.metal, 0, -0.29, 0.03, knee); // boot
      this.legs.push({ hip, knee, s });
    }
    // torso
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.64, 0); this.body.add(this.torso);
    bx(0.3, 0.14, 0.2, m.armorD, 0, 0.04, 0, this.torso); // belt
    bx(0.08, 0.06, 0.05, m.leather, 0.12, 0.04, 0.1, this.torso);
    const chest = bx(0.34, 0.34, 0.22, m.armor, 0, 0.27, 0, this.torso);
    bx(0.26, 0.2, 0.05, m.ceramic, 0, 0.3, 0.11, this.torso); // ceramic breastplate
    // Ash Core: glowing reactor in the sternum (molten orange)
    this.coreMat = glow(0xff8a2a, 3.2); this.core = bx(0.08, 0.08, 0.04, this.coreMat, 0, 0.28, 0.14, this.torso); this.core.castShadow = false;
    // pauldrons
    for (const s of [-1, 1]) { const p = bx(0.2, 0.13, 0.24, m.ceramic, 0.22 * s, 0.45, 0, this.torso); p.rotation.z = -0.3 * s; bx(0.17, 0.04, 0.21, m.crimsonD, 0.215 * s, 0.38, 0, this.torso).rotation.z = -0.3 * s; }
    // head + hood
    this.head = new THREE.Group(); this.head.position.set(0, 0.5, 0); this.torso.add(this.head);
    bx(0.17, 0.18, 0.17, m.face, 0, 0.11, 0.02, this.head);
    this.visorMat = glow(0x5ce6ff, 3.0); bx(0.12, 0.045, 0.03, this.visorMat, 0, 0.1, 0.115, this.head).castShadow = false; // visor slit (2px glint)
    // cowl: partial sphere with a front opening (so the face + visor read from the front), dark lining, drooping back point
    const cowlGeo = new THREE.SphereGeometry(0.2, 10, 7, 0, Math.PI * 1.55, 0, Math.PI * 0.62);
    const hood = new THREE.Mesh(cowlGeo, m.crimson); hood.position.set(0, 0.13, -0.01); hood.scale.set(1.12, 1.25, 1.2); hood.rotation.y = Math.PI * 0.5 + Math.PI * 0.225 - Math.PI * 0.5 + Math.PI * 0.5; hood.castShadow = true; this.head.add(hood); this.hood = hood;
    const lining = new THREE.Mesh(cowlGeo, new THREE.MeshBasicMaterial({ color: 0x1a0306, side: THREE.BackSide })); lining.position.copy(hood.position); lining.scale.copy(hood.scale).multiplyScalar(0.97); lining.rotation.copy(hood.rotation); this.head.add(lining);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), m.crimson); tip.position.set(0, 0.34, -0.15); tip.rotation.x = -1.1; tip.castShadow = true; this.head.add(tip);
    const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 4, 10, Math.PI * 1.1), m.crimsonD); hoodRim.position.set(0, 0.13, 0.12); hoodRim.rotation.z = -0.05 * Math.PI; hoodRim.scale.set(1, 1.2, 0.6); this.head.add(hoodRim);
    // mantle around shoulders
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 7), m.crimson); mantle.position.set(0, 0.44, -0.01); mantle.castShadow = true; this.torso.add(mantle);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.31, 0.035, 7), m.armorD); band.position.set(0, 0.36, -0.01); this.torso.add(band); // dark band separates mantle from cloak
    // short cloak: 3 chained segments behind (sways with motion)
    this.cloak = [];
    let parent = this.torso; let y = 0.42;
    for (let i = 0; i < 3; i++) {
      const piv = new THREE.Group(); piv.position.set(0, i === 0 ? y : -0.15, i === 0 ? -0.12 : 0); parent.add(piv);
      const w = 0.42 - i * 0.04; const seg = bx(w, 0.16, 0.03, i === 2 ? m.crimsonD : m.crimson, 0, -0.075, 0, piv);
      if (i === 2) { bx(w * 0.4, 0.06, 0.03, m.crimsonD, -w * 0.25, -0.17, 0, piv); bx(w * 0.4, 0.09, 0.03, m.crimsonD, w * 0.22, -0.18, 0, piv); }
      this.cloak.push(piv); parent = piv;
    }
    // arms (aim-driven)
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(0.22 * s, 0.38, 0); this.torso.add(sh);
      bx(0.09, 0.24, 0.1, m.armor, 0, -0.11, 0, sh);
      const el = new THREE.Group(); el.position.set(0, -0.22, 0); sh.add(el);
      bx(0.085, 0.22, 0.09, m.armorD, 0, -0.1, 0, el); bx(0.1, 0.08, 0.1, m.ceramic, 0, -0.05, 0.01, el);
      this.arms.push({ sh, el, s });
    }
    // weapon mount (in front of torso, pointed along +z of torso)
    this.gunMount = new THREE.Group(); this.gunMount.position.set(0.08, 0.2, 0.18); this.torso.add(this.gunMount);
    this.gunMount.scale.setScalar(1.45);
    this.gun = null; this.setWeapon('carbine');
    // salvage pack on the back + 'listening' antenna (Rook hears dead machines)
    bx(0.26, 0.24, 0.12, m.metalD, 0, 0.24, -0.17, this.torso); bx(0.2, 0.06, 0.13, m.leather, 0, 0.1, -0.17, this.torso);
    this.packLight = bx(0.05, 0.05, 0.02, glow(0x5ce6ff, 2.4), 0.08, 0.3, -0.235, this.torso); this.packLight.castShadow = false;
    const ant = bx(0.025, 0.34, 0.025, m.metal, 0.1, 0.5, -0.2, this.torso); ant.rotation.z = -0.25; ant.rotation.x = -0.3;
    this.antTip = bx(0.045, 0.045, 0.045, glow(0x5ce6ff, 3), 0.14, 0.67, -0.25, this.torso); this.antTip.castShadow = false;
    // pouches on the belt, holster strap
    for (const sx of [-0.13, 0.0]) bx(0.08, 0.08, 0.06, m.leather, sx, 0.02, 0.11, this.torso);
    const strap = bx(0.04, 0.42, 0.03, m.leather, 0, 0.26, 0.115, this.torso); strap.rotation.z = 0.7;
    // melee cleaver slung across the back
    this.cleaver = new THREE.Group(); this.cleaver.position.set(-0.05, 0.25, -0.16); this.cleaver.rotation.z = 0.7; this.torso.add(this.cleaver);
    bx(0.05, 0.5, 0.03, m.metal, 0, 0, 0, this.cleaver); bx(0.17, 0.27, 0.035, m.ceramic, 0.06, 0.17, 0, this.cleaver); bx(0.02, 0.27, 0.04, m.armorD, 0.15, 0.17, 0, this.cleaver); /* distinct pale blade head + 1px dark edge */ bx(0.04, 0.14, 0.04, m.leather, 0, -0.3, 0, this.cleaver);
    this.cleaverEdge = bx(0.015, 0.45, 0.035, glow(0xff8a2a, 1.2), 0.035, 0.03, 0, this.cleaver); this.cleaverEdge.castShadow = false;
    this.root.scale.setScalar(1.12);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = o.castShadow !== false; });
    this.phase = 0; this.flash = 0; this.cloakVel = [0, 0, 0]; this.cloakAng = [0, 0, 0]; this.recoil = 0; this.aimYaw = 0; this.moveYaw = 0; this.squash = 0;
    this.meleeSwing = -1; this.meleeSide = 1;
  }
  setWeapon(kind, rarity = 0) {
    if (this.gun) this.gunMount.remove(this.gun);
    const g = new THREE.Group(); const m = this.mats; const coreCol = { carbine: 0x5ce6ff, scatter: 0xff8a2a, lance: 0xb48cff, repeater: 0xff5a3a }[kind] || 0x5ce6ff;
    const core = glow(coreCol, 3);
    if (kind === 'carbine') {
      bx(0.07, 0.09, 0.5, m.metalD, 0, 0, 0.18, g); bx(0.05, 0.05, 0.22, m.metal, 0, 0.01, 0.52, g); bx(0.06, 0.12, 0.08, m.metalD, 0, -0.08, 0.06, g);
      bx(0.075, 0.04, 0.18, core, 0, 0.06, 0.18, g); bx(0.05, 0.04, 0.12, m.ceramic, 0, 0.065, 0.36, g);
      this.muzzle = new THREE.Vector3(0, 0.01, 0.66);
    } else if (kind === 'scatter') {
      bx(0.12, 0.12, 0.42, m.metalD, 0, 0, 0.15, g); bx(0.1, 0.06, 0.2, m.metal, 0, 0.03, 0.42, g); bx(0.1, 0.06, 0.2, m.metal, 0, -0.04, 0.42, g);
      bx(0.13, 0.05, 0.12, core, 0, 0.08, 0.1, g); bx(0.08, 0.14, 0.1, m.leather, 0, -0.1, -0.02, g); bx(0.14, 0.06, 0.06, m.ceramic, 0, 0.04, 0.3, g);
      this.muzzle = new THREE.Vector3(0, 0, 0.55);
    } else if (kind === 'lance') {
      bx(0.06, 0.08, 0.38, m.metalD, 0, 0, 0.12, g);
      for (let i = 0; i < 3; i++) bx(0.12 - i * 0.02, 0.12 - i * 0.02, 0.03, m.ceramic, 0, 0, 0.32 + i * 0.07, g);
      bx(0.03, 0.03, 0.3, core, 0, 0, 0.42, g); bx(0.07, 0.07, 0.07, core, 0, 0.0, 0.0, g);
      this.muzzle = new THREE.Vector3(0, 0, 0.6);
    } else {
      bx(0.09, 0.1, 0.46, m.metalD, 0, 0, 0.16, g); bx(0.04, 0.04, 0.2, m.metal, 0.03, 0.03, 0.47, g); bx(0.04, 0.04, 0.2, m.metal, -0.03, -0.01, 0.47, g);
      bx(0.1, 0.06, 0.1, core, 0, 0.07, 0.05, g); bx(0.06, 0.16, 0.06, m.metal, 0, 0.12, 0.25, g);
      this.muzzle = new THREE.Vector3(0, 0.0, 0.6);
    }
    // rarity trim: higher tiers add ceramic fins + brighter cores (equipment visibly alters the gun)
    if (rarity >= 2) { bx(0.02, 0.08, 0.16, m.ceramic, 0.05, 0.05, 0.2, g); bx(0.02, 0.08, 0.16, m.ceramic, -0.05, 0.05, 0.2, g); }
    if (rarity >= 3) { bx(0.12, 0.02, 0.02, core, 0, -0.05, 0.3, g); }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.gun = g; this.gunCore = core; this.gunMount.add(g); this.kind = kind;
  }
  setArmor(tier) { // armour upgrades tint ceramic toward gold-trimmed and add a crest
    const c = [0xd8d2c4, 0xd8d2c4, 0xe6dcc0, 0xf0e0b0][Math.min(3, tier)] || 0xd8d2c4; this.mats.ceramic.color.set(c); delete this.mats.ceramic.userData.baseCol;
    if (tier >= 2 && !this.crest) { this.crest = bx(0.04, 0.1, 0.18, this.mats.ceramic, 0, 0.42, -0.06, this.head); }
  }
  // state: { speed (0-1), moving, aimYaw, moveYaw, dashing, firing, charge, hurt, dead, dt, t }
  animate(s) {
    // root yaw follows aim at 60 fps; limbs, cloak and swing advance in held 1/12 s keys (pixel-art cadence)
    this.root.rotation.y = s.aimYaw;
    this.animAcc = (this.animAcc || 0) + s.dt; const swingOn = this.meleeSwing >= 0;
    const snap = swingOn && this.meleeSwing >= 0.3; const key = this.animAcc >= 1 / 12 || s.dashing !== this.wasDash || swingOn !== this.wasSwing || snap !== this.wasSnap; /* force a key on the snap-through so blade and arc land together */
    if (!key) { this.updateFlash(s); return; }
    const dt = Math.min(0.2, this.animAcc); this.animAcc = 0; this.wasDash = s.dashing; this.wasSwing = swingOn; this.wasSnap = snap;
    this.phase += dt * (4 + s.speed * 8) * (s.speed > 0.05 ? 1 : 0.0);
    const ph = this.phase, sp = s.speed;
    let legYaw = 0; if (sp > 0.1) { let d = s.moveYaw - s.aimYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > Math.PI / 2) d = d - Math.sign(d) * Math.PI; legYaw = THREE.MathUtils.clamp(d, -1, 1) * 0.6; }
    const backward = sp > 0.1 && Math.cos(s.moveYaw - s.aimYaw) < -0.2 ? -1 : 1;
    for (const L of this.legs) {
      L.hip.rotation.y = legYaw;
      const sw = Math.sin(ph + (L.s > 0 ? 0 : Math.PI)) * 0.75 * sp * backward;
      L.hip.rotation.x = -sw; L.knee.rotation.x = Math.max(0, Math.sin(ph + (L.s > 0 ? 0 : Math.PI) - 1.2)) * 0.9 * sp;
    }
    const bob = Math.abs(Math.sin(ph)) * 0.05 * sp + (sp < 0.05 ? (Math.floor(s.t / 0.7) % 2) * 0.032 : 0); /* footfall bob + stepped idle breathing (1 native px) */
    const breathe = Math.sin(s.t * 2.2) * 0.008;
    this.squash += ((s.dashing ? 1 : 0) - this.squash) * Math.min(1, dt * 20);
    this.body.position.y = bob + breathe - this.squash * 0.12;
    this.body.rotation.x = s.dashing ? 0.55 : sp * 0.12 * backward + (s.charge > 0 ? -0.05 : 0); // lean
    this.torso.rotation.y = -legYaw * 0.3; this.torso.rotation.z = Math.sin(ph) * 0.03 * sp;
    this.recoil *= Math.exp(-dt * 18);
    // arms: hold gun; melee swings override right arm
    const [La, Ra] = this.arms;
    La.sh.rotation.set(-1.25 + this.recoil * 0.4, 0.35, 0.1); La.el.rotation.set(-0.35, 0, 0);
    Ra.sh.rotation.set(-1.05 + this.recoil * 0.5, -0.2, -0.05); Ra.el.rotation.set(-0.55, 0, 0);
    this.gunMount.position.z = 0.2 - this.recoil * 0.08; this.gunMount.rotation.x = -this.recoil * 0.3;
    this.gunMount.visible = true;
    if (this.meleeSwing >= 0) { // cleaver swing arc
      const u = this.meleeSwing; const a = (u < 0.3 ? -2.1 : THREE.MathUtils.lerp(-0.9, 1.75, Math.min(1, (u - 0.3) / 0.7))) * this.meleeSide; // pull-back key, then snap through
      Ra.sh.rotation.set(-1.4, a, 0); this.cleaver.position.set(0.12 + Math.sin(a) * 0.35, 0.35, 0.1 + Math.cos(a) * 0.3); this.cleaver.rotation.set(Math.PI / 2, 0, -a);
      this.torso.rotation.y += a * 0.4; this.body.rotation.x += u < 0.3 ? -0.12 : 0.22; this.gunMount.visible = false; /* carbine stowed for the whole swing + follow-through, so it can't pop back mid-fade */ // torso twist + lunge lean
    } else { this.cleaver.position.set(-0.05, 0.25, -0.16); this.cleaver.rotation.set(0, 0, 0.7); }
    // cloak: spring chain reacting to velocity & dash
    const drive = (s.dashing ? 1.4 : sp * 1.0) + (Math.floor(s.t * 2) % 2) * 0.06;
    for (let i = 0; i < 3; i++) {
      const target = drive * (0.7 + i * 0.25) + (i > 0 ? Math.sin(s.t * 6 + i) * 0.08 * sp : 0);
      this.cloakVel[i] += ((target - this.cloakAng[i]) * 90 - this.cloakVel[i] * 12) * dt; this.cloakAng[i] += this.cloakVel[i] * dt;
      this.cloak[i].rotation.x = this.cloakAng[i] * (i === 0 ? 1.1 : 0.7);
    }
    if (this.antTip) { const bl = (Math.sin(s.t * 3) > 0.85 ? 3.5 : 1.4); this.antTip.material.color.setRGB(0.36 * bl, 0.9 * bl, 1 * bl); }
    // core pulse + flash
    const pulse = 2.6 + Math.sin(s.t * 5) * 0.6 + (s.charge || 0) * 3;
    this.coreMat.color.setRGB(1 * pulse, 0.45 * pulse, 0.12 * pulse);
    if (this.gunCore) { const k = (2.6 + (s.charge || 0) * 4 + (s.heat || 0) * 2) * (s.dashing ? 0.35 : 1); /* no bloom haze while dashing */ const base = this.gunCore.userData.base || (this.gunCore.userData.base = this.gunCore.color.clone().multiplyScalar(1 / 3)); this.gunCore.color.copy(base).multiplyScalar(k); if (s.overheated) this.gunCore.color.setRGB(3, 0.6, 0.2); }
    this.updateFlash(s);
  }
  updateFlash(s) { // hurt flash lasts <=2 frames (33 ms); i-frames are shown by a red outline blink in the pipeline, never a body tint
    this.flash = Math.max(0, this.flash - s.dt * 30); const f = this.flash;
    if (f > 0 || this.wasFlash) for (const mm of this.allMats) if (mm.emissive) { /* hurt: red multiply keeps dark armour dark (internal structure survives) + a modest red emissive */
      const b = mm.userData.baseEm || [0, 0, 0]; mm.emissive.setRGB(b[0] + f * 0.05, b[1], b[2]); /* small add: dark armour stays dark */
      const bc = (mm.userData.baseCol ??= mm.color.clone()); const k = f * (mm === this.mats.ceramic ? 0.5 : 1); /* plates at half strength; red trimmed so hood shade bands survive (R19) */ mm.color.setRGB(bc.r * (1 - k * 0.2), bc.g * (1 - k * 0.75), bc.b * (1 - k * 0.75)); }
    this.wasFlash = f > 0;
  }
  // world position of the muzzle
  muzzleWorld(out = new THREE.Vector3()) { this.root.updateMatrixWorld(true); return out.copy(this.muzzle).applyMatrix4(this.gun.matrixWorld); }
}
