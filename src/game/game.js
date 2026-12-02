import * as THREE from 'three';
import { Pipeline, IsoCamera, LOGICAL_W, LOGICAL_H } from '../render/pipeline.js';
import { LightPool } from '../render/lights.js';
import { glow, toon } from '../render/materials.js';
import { Input } from '../core/input.js';
import { audio } from '../core/audio.js';
import { RNG, clamp, damp } from '../core/rng.js';
import { FX } from './fx.js';
import { Projectiles } from './combat.js';
import { Telegraphs } from './telegraph.js';
import { Player, TUNING } from './player.js';
import { Enemy } from './enemies.js';
import { Boss } from './bosses.js';
import { buildDungeonLevel, buildHubLevel, buildLabLevel } from './level.js';
import { generateDungeon, spawnPoints, composeWaves } from './dungeon.js';
import { PAL } from '../data/palettes.js';
import { load, save as writeSave } from './save.js';
import { newRunMods, offerFragments } from './boons.js';
import { rollWeapon, WEAPON_ORDER } from './weapons.js';
import { PLANETS } from '../data/planets.js';

class Events { constructor() { this.h = {}; } on(e, f) { (this.h[e] ||= []).push(f); } emit(e, ...a) { for (const f of this.h[e] || []) f(...a); } }

export class Game {
  constructor(canvas) {
    this.pipe = new Pipeline(canvas); this.iso = new IsoCamera(); this.scene = new THREE.Scene();
    this.input = new Input(canvas); this.audio = audio; this.events = new Events(); this.save = load();
    this.time = 0; this.realTime = 0; this.timeScale = 1; this.hitstopT = 0; this.slowT = 0; this.slowScale = 1; this.trauma = 0; this.shakeDir = null; this.flashA = 0; this.flashCol = '#ffffff'; this.hurtPulse = 0;
    this.texts = []; this.enemies = []; this.pickups = []; this.mines = []; this.lobs = []; this.fires = []; this.slashes = []; this.beams = [];
    this.mode = 'title'; this.level = null; this.run = null; this.attackTokens = new Set(); this.showReticle = true; this.godMode = false;
    this.heroLightCol = new THREE.Color(1.0, 0.78, 0.6); this.dustCol = [0.3, 0.28, 0.26]; this.camLead = new THREE.Vector3(); this.arenaCenter = new THREE.Vector3();
    this.ui = null; // set by main
    this.events.on('perfectVent', () => { if (this.run?.mods.capacitor) { const p = this.player; p.dashCharges = Math.min(TUNING.dashCharges, p.dashCharges + 1); for (const e of this.enemies) if (!e.dead && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 4) e.applyStatus('shock'); } if (this.run?.mods.backdraft) { const p = this.player.pos; this.explode(p.x, p.z, 3.2, 40, 'player', [3, 1.2, 0.3]); for (const e of this.enemies) if (!e.dead && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 3.5) e.applyStatus('burn'); } });
    this.applySettings();
    // persistent scene lighting
    this.hemi = new THREE.HemisphereLight(0x2a3a5c, 0x0a0c12, 0.9); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0x9ab8ff, 0.6); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80; this.sun.shadow.bias = -0.003; this.sun.shadow.normalBias = 0.14;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.lights = new LightPool(this.scene, 14);
    this.backdrop = new THREE.Group(); this.scene.add(this.backdrop); this.buildBackdrop();
  }
  applySettings() {
    const s = this.save.settings; Object.assign(audio.vol, { master: s.master, sfx: s.sfx, music: s.music, ui: s.ui }); audio.applyVolumes();
    if (s.binds) Object.assign(this.input.binds, s.binds); this.showReticle = s.reticle;
  }
  persist() { this.save.settings.binds = this.input.binds; writeSave(this.save); }
  // ---------------------------------------------------------------- backdrop: stars + planet below
  buildBackdrop() {
    const n = 900, pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n); const r = new RNG(42);
    for (let i = 0; i < n; i++) { pos[i * 3] = r.range(-80, 80); pos[i * 3 + 1] = r.range(-60, -20); pos[i * 3 + 2] = r.range(-80, 80); const b = r.range(0.3, 1.4); col.set([b * 0.8, b * 0.9, b * 1.1, 1], i * 4); size[i] = r.chance(0.08) ? 2 : 1; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4)); geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: `attribute vec4 color; attribute float size; varying vec4 vC; void main(){ vC=color; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=size; }`, fragmentShader: `varying vec4 vC; void main(){ gl_FragColor=vC; }` });
    this.stars = new THREE.Points(geo, mat); this.stars.layers.set(1); this.stars.frustumCulled = false; this.backdrop.add(this.stars);
    // planet sphere far below with atmosphere rim (shader) — visible through the void
    this.planetMat = new THREE.ShaderMaterial({ uniforms: { uA: { value: new THREE.Color(0x3a1a12) }, uB: { value: new THREE.Color(0xff8a2a) }, uT: { value: 0 } }, vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uA,uB; uniform float uT; varying vec3 vN; varying vec3 vP; float h(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
      void main(){ float rim = pow(1.-abs(vN.z),3.); float band = sin(vP.y*0.35 + sin(vP.x*0.2+uT*0.05)*2.)*0.5+0.5; float lit = clamp(dot(vN, normalize(vec3(-0.6,0.5,0.6)))*0.8+0.3,0.,1.);
      vec3 c = mix(uA*0.6, uA*1.6, band) * lit + uB * rim * 1.8; c = floor(c*24.)/24.; gl_FragColor = vec4(c,1.); }` });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), this.planetMat); this.planet.position.set(-20, -70, -20); this.planet.layers.set(1); this.backdrop.add(this.planet);
  }
  // ---------------------------------------------------------------- level management
  clearLevel() {
    if (this.level) { for (const o of this.level.props) this.scene.remove(o); this.scene.remove(this.level.world.group); this.level.world.dispose(); for (const [, bs] of this.level.barriers) for (const b of bs) this.scene.remove(b.mesh); }
    this.boss = null; for (const e of this.enemies) e.remove(); this.enemies = []; this.attackTokens.clear(); this.rangedTokens?.clear();
    for (const p of this.pickups) this.scene.remove(p.mesh); this.pickups = []; for (const m of this.mines) this.scene.remove(m.mesh); this.mines = [];
    for (const l of this.lobs) this.scene.remove(l.mesh); this.lobs = []; this.fires = []; for (const s of this.slashes) this.scene.remove(s.mesh); this.slashes = []; for (const b of this.beams) this.scene.remove(b.mesh); this.beams = []; for (const s of this.smears || []) this.scene.remove(s.m); this.smears = [];
    if (this.proj) { this.proj.clear(); } if (this.tele) this.tele.clear(); if (this.fx) this.fx.clear();
    this.lights.clearStatics(); this.texts = [];
  }
  setLevel(lv) {
    this.clearLevel(); this.levelGen = (this.levelGen || 0) + 1; this.sched = []; this.level = lv; this.world = lv.world; this.pal = lv.pal; this.scene.add(lv.world.group);
    if (!this.fx) { this.fx = new FX(this.scene, this.world); this.proj = new Projectiles(this); this.tele = new Telegraphs(this.scene); } else this.fx.world = this.world;
    if (!this.player) this.player = new Player(this);
    const p = lv.pal; this.hemi.color.set(p.ambient); this.hemi.groundColor.set(p.ambientGround); this.hemi.intensity = p.ambientI; this.sun.color.set(p.sun); this.sun.intensity = p.sunI;
    this.planetMat.uniforms.uA.value.set(lv.planetA || 0x2a3a5c); this.planetMat.uniforms.uB.value.set(lv.planetB || 0x5ce6ff);
    this.post = { clear: p.clear, void: p.void, shadow: p.shadow, mist: p.mist, mistAmt: p.mistAmt, bloom: 0.8, exposure: 1.0, voidDepth: 4.5, bloomThreshold: 1.25 };
    const amb = { hub: { col: [0.6, 0.8, 1.0], rate: 6, fall: false, add: true, wind: [0.1, 0.05] }, kharon: { col: [1.6, 0.6, 0.2], rate: 22, fall: false, add: true, wind: [0.6, 0.3] }, thessa: { col: [0.4, 1.2, 1.4], rate: 18, fall: false, add: true, wind: [0.15, -0.1] }, marrow: { col: [0.5, 0.45, 0.5], rate: 30, fall: true, add: false, wind: [0.4, 0.4] } }[lv.dungeon ? lv.dungeon.planet : 'hub'];
    this.fx.ambient = { ...amb, focus: this.player.pos };
    this.dustCol = lv.dungeon ? { kharon: [0.4, 0.28, 0.2], thessa: [0.2, 0.35, 0.38], marrow: [0.3, 0.22, 0.28] }[lv.dungeon.planet] : [0.3, 0.32, 0.36];
  }
  enterHub(fromRun = false) {
    this.mode = 'hub'; this.run = null; const lv = buildHubLevel(this, this.save); lv.planetA = 0x1a2a4a; lv.planetB = 0x5ce6ff; this.setLevel(lv);
    this.resetPlayer(); this.player.setPos(lv.spawn.x, lv.spawn.z); this.snapCamera(); audio.startMusic('hub'); audio.setIntensity(0);
    if (fromRun) this.ui.banner('THE LAST EMBER', 'Orbit stable. Welcome back, Rook.');
    this.persist();
  }
  enterLab() { this.mode = 'lab'; const lv = buildLabLevel(this); this.setLevel(lv); this.player.setPos(lv.spawn.x, lv.spawn.z); this.player.hp = this.player.maxHp; this.player.ash = 100; this.snapCamera(); this.ui.banner('TRAINING DECK', 'Simulation online. Nothing here can kill you.'); this.godMode = true; }
  resetPlayer() {
    const pl = this.player, s = this.save; pl.dead = false; pl.state = 'move'; pl.model.root.rotation.x = 0; pl.model.root.position.y = 0; this.godMode = false;
    pl.maxHp = TUNING.maxHp + s.reactor * 15 + s.armorTier * 10; pl.hp = pl.maxHp; pl.ash = 0; pl.heat = 0; pl.overheated = 0; pl.invuln = 0;
    TUNING.dashCharges = 2 + (s.reactor >= 2 ? 1 : 0); TUNING.speed = 6.2; TUNING.specialCost = 100;
    pl.dashCharges = TUNING.dashCharges; pl.model.setArmor(s.armorTier);
    const items = s.loadout.map((id) => s.weapons.find((w) => w.id === id)).filter(Boolean); if (!items.length) items.push(s.weapons[0]);
    pl.slot = 0; pl.equip([items[0], items[1] || null], null);
  }
  // ---------------------------------------------------------------- runs
  startRun(planetKey, seed = (Math.random() * 1e9) | 0) {
    const P = PLANETS[planetKey]; const d = generateDungeon(seed, planetKey, { log: (m) => console.warn(m) });
    this.mode = 'run'; this.resetPlayer();
    const lv = buildDungeonLevel(this, d); lv.planetA = P.planetA; lv.planetB = P.planetB; this.setLevel(lv);
    const run = (this.run = { planet: planetKey, seed, d, rng: new RNG(seed ^ 0x5bd1e995), mods: newRunMods(), ash: 0, scrapGained: 0, coresGained: 0, kills: 0, rooms: d.rooms.map((r) => ({ visited: false, cleared: r.type !== 'combat' && r.type !== 'elite' && r.type !== 'boss', waves: null, wave: -1, active: false })), current: 0, t: 0, found: [], tier: Object.values(this.save.planets).filter((p) => p.cleared).length, flasks: this.save.flasks });
    // shorthand accessors used by combat code
    Object.defineProperties(run, { dmgMul: { get: () => run.mods.dmgMul }, critBonus: { get: () => run.mods.critBonus }, meleeMul: { get: () => run.mods.meleeMul }, burnMul: { get: () => run.mods.burnMul }, dmgTakenMul: { get: () => run.mods.dmgTakenMul }, specialMul: { get: () => run.mods.specialMul }, revive: { get: () => run.mods.revive, set: (v) => { run.mods.revive = v; } } });
    this.refreshBoons();
    const st = d.rooms[0]; this.player.setPos(st.cx + 0.5, st.cz + 3.8); run.rooms[0].visited = true; this.snapCamera();
    audio.startMusic(planetKey); this.save.stats.runs++; this.persist();
    this.ui.banner(P.name.toUpperCase(), P.sub); this.ui.dropIn = 1.2;
    this.events.emit('runStart', planetKey);
  }
  refreshBoons() {
    const m = this.run.mods; const pl = this.player;
    pl.boons = { apply: (s) => { for (const st of m.status) s.extraStatus.push(st); s.cool *= m.coolMul; s.heavyDmg *= m.heavyMul; } };
    pl.refreshWeapon(); TUNING.dashCharges = 2 + (this.save.reactor >= 2 ? 1 : 0) + m.dashBonus; TUNING.specialCost = m.specialCost; TUNING.speed = 6.2 * m.speedMul;
  }
  roomAt(x, z) { if (!this.run) return -1; const d = this.run.d; for (const r of d.rooms) if (x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.h) return r.id; return -1; }
  updateRun(dt) {
    const run = this.run, d = run.d, pl = this.player; run.t += dt;
    const rid = this.roomAt(pl.pos.x, pl.pos.z);
    if (rid >= 0 && rid !== run.current) { run.current = rid; const rs = run.rooms[rid]; if (!rs.visited) { rs.visited = true; this.onEnterRoom(d.rooms[rid], rs); } }
    // combat room logic
    for (const [i, rs] of run.rooms.entries()) {
      if (!rs.active) continue; const r = d.rooms[i];
      const alive = this.enemies.filter((e) => !e.dead).length;
      if (alive === 0 && !(rs.pending > 0)) {
        if (rs.wave < rs.waves.length - 1) { rs.wave++; this.spawnWave(r, rs.waves[rs.wave], 0.9); }
        else { rs.active = false; rs.cleared = true; this.unlockRoom(r); this.onRoomCleared(r); }
      }
    }
    const active = run.rooms.some((r) => r.active); audio.setIntensity(active ? 1 : 0.15);
  }
  onEnterRoom(r, rs) {
    if (r.type === 'combat' || r.type === 'elite') {
      rs.waves = composeWaves(this.run.rng, this.run.planet, r.depth, r.type, this.run.tier); rs.wave = 0; rs.active = true; this.lockRoom(r);
      this.spawnWave(r, rs.waves[0], 0.7); if (r.type === 'elite') this.ui.banner('ELITE SIGNAL', 'A hardened machine guards this hall.');
    } else if (r.type === 'boss') {
      rs.active = true; this.lockRoom(r); this.arenaCenter.set(r.cx, 0, r.cz); const P = PLANETS[this.run.planet];
      audio.startMusic('boss'); setTimeout(() => this.audio.play('bossRoar'), 600);
      const b = new Boss(this, P.boss, r.cx, r.cz - 3, { diff: 1 + this.run.tier * 0.3, pal: this.pal }); this.enemies.push(b); this.boss = b; rs.waves = []; rs.wave = 0; rs.pending = 0;
      this.ui.bossIntro(b.def.name, P.bossTitle); this.events.emit('bossStart', P.boss);
    } else if (r.type === 'secret') this.ui.toast('Hidden vault discovered', '#b48cff');
    else if (r.type === 'rest') this.ui.toast('A quiet place. The Ash Core hums.', '#7cf2a0');
  }
  lockRoom(r) { const bs = this.level.barriers.get(r.id) || []; for (const b of bs) { this.world.locked.add(this.world.idx(b.x, b.z)); b.mesh.visible = true; } if (bs.length) this.audio.play('barrier'); this.pushOut(r); }
  unlockRoom(r) { const bs = this.level.barriers.get(r.id) || []; for (const b of bs) { this.world.locked.delete(this.world.idx(b.x, b.z)); b.mesh.visible = false; this.fx.sparks(b.x + 0.5, 0.8, b.z + 0.5, 4, [1, 0.3, 0.3], 3); } this.audio.play('door'); }
  pushOut(r) { const pl = this.player; if (this.world.circleBlocked(pl.pos.x, pl.pos.z, pl.radius)) { pl.pos.x = clamp(pl.pos.x, r.x + 2, r.x + r.w - 2); pl.pos.z = clamp(pl.pos.z, r.z + 2, r.z + r.h - 2); } }
  spawnWave(r, wave, delay) {
    const rs = this.run.rooms[r.id]; const pts = spawnPoints(this.run.d, r, wave.length + 4, this.run.rng, this.player.pos); rs.pending = (rs.pending || 0) + wave.length;
    wave.forEach((w, i) => { const [x, z] = pts[i % pts.length]; this.telegraph({ shape: 'circle', x, z, r: 0.7, dur: delay + i * 0.08, col: 0xff9a3c });
      for (let k = 0; k < 3; k++) this.fx.p({ x, y: 0.1, z, vy: 3 + k, life: delay, size: 2, c0: [3, 1, 0.4, 1], c1: [1, 0.2, 0, 0], drag: 1 });
      this.after(delay + i * 0.08, () => { rs.pending--; this.spawnEnemy(w.type, x, z, { elite: w.elite }); this.fx.ring(x, z, [3, 2.0, 0.7], 1.4, 0.3); this.fx.sparks(x, 0.5, z, 10, [1, 0.65, 0.25], 5); this.audio.play('smallExplode'); }); });
  }
  spawnEnemy(type, x, z, opts = {}) { const e = new Enemy(this, type, x, z, { diff: 1 + (this.run ? this.run.tier * 0.35 + this.run.d.rooms[this.run.current].depth * 0.06 : 0), pal: this.pal, ...opts }); this.enemies.push(e); return e; }
  onRoomCleared(r) {
    this.audio.play('clear'); this.ui.banner(r.type === 'boss' ? 'SIGNAL SILENCED' : 'AREA CLEAR', null, 1.4); this.slowmo(0.5, 0.4);
    this.events.emit('roomCleared', r);
    if (r.type === 'boss') return this.onBossDefeated(r);
    // reward: fragment choice (elite: rare weapon too)
    const offers = offerFragments(this.run.rng, this.run.mods); if (offers.length) this.after(1.0, () => this.ui.openFragmentChoice(offers));
    if (r.type === 'elite') this.dropWeapon(r.cx, r.cz, 2 + this.run.tier);
  }
  onBossDefeated(r) {
    const P = PLANETS[this.run.planet]; const ps = this.save.planets[this.run.planet]; const first = !ps.cleared; ps.cleared = true; this.save.stats.bosses++;
    this.run.coresGained += first ? 3 : 1; this.dropScrap(r.cx, r.cz, 40); this.dropWeapon(r.cx + 2, r.cz, 3 + this.run.tier);
    if (P.unlocks && this.save.planets[P.unlocks]) this.save.planets[P.unlocks].unlocked = true;
    if (P.crew && !this.save.crew.includes(P.crew)) { this.save.crew.push(P.crew); this.ui.toast('Survivor rescued: ' + P.crew.toUpperCase() + ' joins The Last Ember', '#7cf2a0'); }
    this.boss = null; audio.startMusic(this.run.planet);
    // extraction beacon
    const it = { kind: 'extract', x: r.cx + 0.5, z: r.cz + 3, label: 'Extraction Beacon: return to ship', obj: new THREE.Group() };
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 14, 8, 1, true), glow(0xffd36a, 1.5, { transparent: true, opacity: 0.4, additive: true })); beam.position.y = 7; beam.layers.set(1); it.obj.add(beam); it.obj.position.set(it.x, 0, it.z); this.scene.add(it.obj); this.level.props.push(it.obj); this.level.interact.push(it);
    this.lights.addStatic(it.x, 2, it.z, 0xffd36a, 3, 7); this.persist();
  }
  endRun(victory) {
    const run = this.run; const s = this.save;
    s.scrap += run.scrapGained; s.cores += run.coresGained; s.stats.kills += run.kills; if (!victory) s.stats.deaths++;
    const ps = s.planets[run.planet]; ps.best = Math.max(ps.best, run.rooms.filter((r) => r.cleared).length);
    for (const w of run.found) if (!s.weapons.some((x) => x.id === w.id)) s.weapons.push(w);
    this.persist();
    return { scrap: run.scrapGained, cores: run.coresGained, kills: run.kills, found: run.found.length, time: run.t, fragments: run.mods.fragments.length, ash: run.ash, rooms: run.rooms.filter((r) => r.cleared && r.visited).length };
  }
  // ---------------------------------------------------------------- combat helpers
  after(sec, fn) { (this.sched ||= []).push({ t: sec, fn, gen: this.levelGen }); }
  damage(e, info) {
    if (e.dead || e.intangible) return; let amt = info.amount * e.dmgMul(info);
    const r = this.run?.mods;
    if (r) { if (r.mark && (info.src === 'heavy' || info.heavy)) e.markUntil = this.time + 4; if (e.markUntil > this.time) amt *= 1 + r.mark; if (r.execute && e.hp < e.maxHp * 0.3) { amt *= 1.5; if (info.src === 'melee' && !e.boss) { amt = Math.max(amt, e.hp + 1); info.executed = true; } } if (r.corrodeBonus && e.status.corrode) amt *= 1 + r.corrodeBonus; if (r.faultLine && info.crit && e.status.corrode) amt *= 1.5; if (info.src === 'heavy') amt *= 1; }
    if (amt <= 0) { if (!info.dot) { this.fx.sparks(info.x ?? e.pos.x, 1, info.z ?? e.pos.z, 3, [0.8, 0.8, 1], 3); this.audio.play('shieldHit'); } return; }
    e.hp -= amt; if (!info.dot) e.onHit(info);
    if (this.mode === 'lab') { (this.dpsLog ||= []).push([this.time, amt]); }
    if (info.status) for (const s of info.status) { if (r?.plasma && s === 'shock' && e.status.burn) { this.explode(e.pos.x, e.pos.z, 1.8, 20, 'player', [2, 1.5, 3]); } e.applyStatus(s); }
    if (r?.ricochet && info.crit && info.src === 'shot' && !info.ricochet) { let best = null, bd = 5; for (const o of this.enemies) { if (o === e || o.dead) continue; const d = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z); if (d < bd) { bd = d; best = o; } } if (best) { this.arcFx(e.pos, best.pos); const tg = best; this.after(0.05, () => !tg.dead && this.damage(tg, { amount: amt * 0.5, src: 'shot', ricochet: true, x: tg.pos.x, z: tg.pos.z, col: info.col })); } }
    if (!info.dot) {
      const big = info.src === 'heavy' || info.src === 'melee' || info.src === 'special';
      if (!info.quiet || Math.random() < 0.15) this.audio.play(info.crit ? 'crit' : e.blocked ? 'shieldHit' : 'hit');
      const c = info.col || [1, 1, 1]; const L0 = Math.hypot(e.pos.x - (info.x ?? e.pos.x), e.pos.z - (info.z ?? e.pos.z)) || 1; const sx = e.pos.x + ((info.x ?? e.pos.x) - e.pos.x) / L0 * e.radius, sz = e.pos.z + ((info.z ?? e.pos.z) - e.pos.z) / L0 * e.radius; this.fx.sparks(sx, 0.7 + e.hover * 0.8, sz, big ? 6 : info.crit ? 4 : 2, [c[0] / 4, c[1] / 4, c[2] / 4], big ? 5 : 3, Math.atan2(sz - e.pos.z, sx - e.pos.x), 1.4);
      if (big || info.crit) this.hitSmear(e.pos.x - Math.cos(Math.atan2(e.pos.z - (info.oz ?? this.player.pos.z), e.pos.x - (info.ox ?? this.player.pos.x))) * e.radius * 1.05, 0.9 + e.hover * 0.8, e.pos.z - Math.sin(Math.atan2(e.pos.z - (info.oz ?? this.player.pos.z), e.pos.x - (info.ox ?? this.player.pos.x))) * e.radius * 1.05, Math.atan2(e.pos.z - (info.oz ?? this.player.pos.z), e.pos.x - (info.ox ?? this.player.pos.x)), big ? 1.25 : 0.9, info.crit);
      if (big) this.hitstop(info.src === 'heavy' ? 0.06 : 0.04); else if (info.crit) this.hitstop(0.025); else if (info.src === 'shot' && this.time - (e.lastLightHit || -1) > 0.25) { this.hitstop(0.012); e.lastLightHit = this.time; e.squash = 0.45; }
      this.addAsh(info.src === 'melee' ? 3 : 0.6 * (amt / 10));
    }
    if (this.save.settings.dmgNumbers) this.dmgNumber(e, amt, info.crit, info.dot);
    if (e.hp <= 0) { /* verb fragments that fire on the kill */
      if (r?.execute && info.executed) { const pl = this.player; pl.dashCharges = Math.min(TUNING.dashCharges, pl.dashCharges + 1); /* TUNING.dashCharges already includes dashBonus */ this.popText(e.pos.x, e.pos.z, 'EXECUTE', '#ffd36a'); this.hitstop(0.09); }
      if (r?.heavyVent && (info.heavy || info.src === 'heavy') && this.player.heat > 0) { this.player.heat = 0; this.popText(this.player.pos.x, this.player.pos.z, 'VENTED', '#5ce6ff'); this.audio.play('perfectDodge'); }
      if (r?.pulseRefund && info.src === 'special') this.player.ash = Math.min(TUNING.ashMax, this.player.ash + 6);
      e.die(); }
  }
  dmgNumber(e, amt, crit, dot) {
    // merge rapid hits into one rising number per enemy (keeps the screen readable)
    // one label stack per target: hits within 0.3s merge into one rolling number; at most 2 numbers per target
    const ex = this.texts.find((t) => t.target === e && t.kind === 'num' && t.age < 0.3 && t.dot === !!dot);
    if (ex) { ex.val += amt; ex.txt = String(Math.round(ex.val)); ex.age = 0; ex.t = Math.min(ex.t, 0.1); ex.crit = ex.crit || crit; if (ex.crit && !dot) ex.col = '#ffd36a'; return; }
    const mine = this.texts.filter((t) => t.target === e && t.kind === 'num'); if (mine.length >= 2) mine[0].t = mine[0].life;
    const nums = this.texts.filter((t) => t.kind === 'num' && t.t < t.life); if (nums.length >= 8) nums[0].t = nums[0].life; // global cap
    this.texts.push({ kind: 'num', x: e.pos.x, y: 0, z: e.pos.z, txt: String(Math.round(amt)), val: amt, col: dot ? '#ff9a3c' : crit ? '#ffd36a' : '#e9eef2', t: 0, age: 0, life: 0.8, crit: e.boss ? false : crit, target: e, dot: !!dot, jx: Math.round((Math.random() - 0.5) * 12) });
  }
  popText(x, z, txt, col = '#fff', big = false) { this.texts.push({ x, y: 2.1, z, txt, col, t: 0, life: 1.1, fixed: true, big }); }
  explode(x, z, r, dmg, team, col = [3, 1, 0.3], heavy = false) {
    this.fx.explosion(x, 0.5, z, r / 2, [col[0] / 3, col[1] / 3, col[2] / 3]); this.audio.play('explode'); this.shake(0.4); this.lights.push(x, 1, z, 0xff8a3a, 8, r * 3);
    if (team === 'player') { for (const e of this.enemies) { if (e.dead) continue; const d = Math.hypot(e.pos.x - x, e.pos.z - z); if (d < r + e.radius) this.damage(e, { heavy, ox: x, oz: z, amount: dmg * (1 - d / (r + e.radius) * 0.5), knockX: (e.pos.x - x) / (d || 1) * 8, knockZ: (e.pos.z - z) / (d || 1) * 8, stagger: 0.5, src: 'explosion', col, x: e.pos.x, z: e.pos.z }); } }
    else { const pl = this.player; if (Math.hypot(pl.pos.x - x, pl.pos.z - z) < r + pl.radius) pl.hurt(dmg, x, z, null); }
    // chain barrels
    if (this.level) for (const it of this.level.interact) if (it.kind === 'barrel' && !it.used && Math.hypot(it.x - x, it.z - z) < r + 0.5) this.detonateBarrel(it);
  }
  detonateBarrel(it) { if (it.used) return; it.used = true; this.scene.remove(it.obj); this.world.set(Math.floor(it.x), Math.floor(it.z), 1); this.after(0.08, () => this.explode(it.x, it.z, 2.6, 45, 'player', [3, 1.2, 0.3])); }
  hitstop(t) { this.hitstopT = Math.max(this.hitstopT, t); }
  slowmo(dur, scale) { this.slowT = Math.max(this.slowT, dur); this.slowScale = scale; }
  shake(a, dir) { this.trauma = Math.min(1, this.trauma + a * (this.save.settings.shake ?? 1)); if (dir !== undefined) this.shakeDir = dir; }
  flash(a, col) { if (!this.save.settings.flashes) a *= 0.25; this.flashA = Math.max(this.flashA, a); this.flashCol = col; }
  addAsh(n) { const pl = this.player; const m = this.run?.mods?.ashMul || 1; const before = pl.ash; pl.ash = Math.min(TUNING.ashMax, pl.ash + n * m); if (before < TUNING.specialCost && pl.ash >= TUNING.specialCost) { this.audio.play('chargeReady'); this.popText(pl.pos.x, pl.pos.z, 'ASH PULSE READY', '#ff9a3c'); } }
  claimAttack(e) { // fairness: at most 2 melee attackers commit at once
    if (this.attackTokens.has(e)) return true; if (this.attackTokens.size >= 2) return false; this.attackTokens.add(e); return true; }
  releaseAttack(e) { this.attackTokens.delete(e); this.rangedTokens?.delete(e); }
  claimRanged(e) { // at most 3 ranged attackers commit at once; must be on screen (no offscreen artillery)
    const s = this.iso.toScreen((this._crV ||= new THREE.Vector3()).set(e.pos.x, 0.5, e.pos.z)); if (s.x < 10 || s.x > 630 || s.y < 16 || s.y > 350) return false;
    this.rangedTokens ||= new Set(); if (this.rangedTokens.has(e)) return true; if (this.rangedTokens.size >= 3) return false; this.rangedTokens.add(e); return true; }
  nearestEnemy(x, z, max) { let b = null, bd = max; for (const e of this.enemies) { if (e.dead) continue; const d = Math.hypot(e.pos.x - x, e.pos.z - z); if (d < bd) { bd = d; b = e; } } return b; }
  enemyInCone(x, z, a, cone, max) { let b = null, bs = Infinity; for (const e of this.enemies) { if (e.dead) continue; const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz); if (d > max) continue; const da = Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - a), Math.cos(Math.atan2(dz, dx) - a))); if (da < cone && da * d < bs && this.world.los(x, z, e.pos.x, e.pos.z)) { bs = da * d; b = e; } } return b; }
  chainShock(src) { const n = this.run?.mods?.chain || 1; const hit = [src]; let cur = src; for (let k = 0; k < n; k++) { let best = null, bd = 4; for (const e of this.enemies) { if (e.dead || hit.includes(e)) continue; const d = Math.hypot(e.pos.x - cur.pos.x, e.pos.z - cur.pos.z); if (d < bd) { bd = d; best = e; } } if (!best) break; hit.push(best); this.arcFx(cur.pos, best.pos); const tgt = best; this.after(0.06, () => !tgt.dead && this.damage(tgt, { amount: 8, src: 'shock', col: [1.5, 2.5, 4], x: tgt.pos.x, z: tgt.pos.z, quiet: true, dot: true })); cur = best; } }
  arcFx(a, b) { const n = 10; for (let i = 0; i <= n; i++) { const t = i / n; this.fx.p({ x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 0.3, y: 1 + (Math.random() - 0.5) * 0.3, z: a.z + (b.z - a.z) * t + (Math.random() - 0.5) * 0.3, life: 0.12, size: 2, c0: [2, 3, 5, 1], c1: [0.5, 1, 2, 0] }); } }
  telegraph(o) { return this.tele.add(o); }
  clearTelegraphs() { this.tele.clear(); }
  screenToWorld(sx, sy) { // screen-space direction -> world xz direction (iso)
    const r = this.iso.right, u = this.iso.up; const fx = -u.x, fz = -u.z; const L = Math.hypot(fx, fz) || 1; // screen-down projected on ground
    return { x: r.x * sx + (fx / L) * sy, z: r.z * sx + (fz / L) * sy };
  }
  screenToWorldAngle(sx, sy) { const w = this.screenToWorld(sx, sy); return Math.atan2(w.z, w.x); }
  mouseGround() { const m = this.input.mouse; const rect = this.pipe.canvas.getBoundingClientRect(); const lx = (m.x - rect.left) / rect.width * LOGICAL_W, ly = (m.y - rect.top) / rect.height * LOGICAL_H; this.mouseLogical = { x: lx, y: ly }; return this.iso.toGround(lx, ly, 0.75); }
  spawnSlash(x, z, ang, side, big) { // cleaver arc: the same tapered 3-tone pixel crescent as the crit, large, bowing along the swing
    this.ensureSmearTex();
    const m = new THREE.Mesh(this.smearGeo, new THREE.MeshBasicMaterial({ map: this.smearTex, transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false }));
    const p0 = this.iso.toScreen(new THREE.Vector3(x, 0.7, z)), p1 = this.iso.toScreen(new THREE.Vector3(x + Math.cos(ang), 0.7, z + Math.sin(ang)));
    m.quaternion.copy(this.iso.cam.quaternion); m.rotateZ(-Math.atan2(p1.y - p0.y, p1.x - p0.x)); const sc = big ? 1.7 : 1.45; m.scale.set(sc, sc * side, 1);
    m.layers.set(1); m.renderOrder = 24; this.scene.add(m); this.slashes.push({ mesh: m, t: 0, life: 0.22, follow: this.player, ang, crescent: true, off: 0.25 + 0.31 * sc });
  }

  ensureSmearTex() {
    if (!this.smearTex) {
      const mk = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 32; const q = c.getContext('2d'); draw(q); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };
      this.smearTex = mk((q) => { // crescent: thickness tapers to 1px at both tips; amber rim -> pale yellow -> white core
        for (let i = 0; i <= 40; i++) { const u = i / 40, a = -1.15 + u * 2.3, th = Math.sin(u * Math.PI); const cx = 6 + Math.cos(a) * 20, cy = 16 + Math.sin(a) * 13;
          const w = Math.max(1, Math.round(th * 4)); for (let k = 0; k < w; k++) { const px = Math.round(cx - k), py = Math.round(cy); q.fillStyle = k === 0 ? '#ffb040' : k === w - 1 ? '#fffae0' : '#ffe890'; q.fillRect(px, py, 1, 1); } } });
      this.starTex = mk((q) => { q.fillStyle = '#ffffff'; q.fillRect(14, 15, 5, 3); q.fillRect(15, 13, 3, 7); q.fillStyle = '#fff0b0'; q.fillRect(16, 11, 1, 11); q.fillRect(12, 16, 9, 1); });
      this.smearGeo = new THREE.PlaneGeometry(1, 1);
    }
  }
  hitSmear(x, y, z, ang, s, crit) { // signature impact: tapered 3-tone crescent anchored on the hull + 1-frame contact star + spark streaks
    this.ensureSmearTex(); s = Math.min(s, 1);
    const p0 = this.iso.toScreen(new THREE.Vector3(x, y, z)), p1 = this.iso.toScreen(new THREE.Vector3(x - Math.cos(ang), y, z - Math.sin(ang)));
    const sa = Math.atan2(p1.y - p0.y, p1.x - p0.x); // screen direction from contact point toward the attacker
    const add = (tex, size, life, rot) => { const m = new THREE.Mesh(this.smearGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthTest: false, depthWrite: false }));
      m.position.set(x, y, z); m.quaternion.copy(this.iso.cam.quaternion); m.rotateZ(rot); m.scale.setScalar(size); m.layers.set(1); m.renderOrder = 26; this.scene.add(m); (this.smears ||= []).push({ m, t: 0, s: size, life }); };
    add(this.smearTex, 1.0 * s, 0.12, -sa + Math.PI); // crescent ~24 native px, bowing toward the attacker
    add(this.starTex, 0.55, 0.035, 0); // single-frame contact flash
    for (let i = 0; i < (crit ? 4 : 2); i++) { const a = ang + Math.PI + (Math.random() - 0.5) * 1.1, sp = 6 + Math.random() * 4; this.fx.p({ x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: Math.random() * 1.5, life: 0.1, size: 1, drag: 5, c0: [1.0, 0.95, 0.75, 1], c1: [0.9, 0.5, 0.15, 0] }); }
  }
  spawnMine(x, z, vx, vz, dmg) { while (this.mines.length >= 2) { const o = this.mines.shift(); this.scene.remove(o.mesh); } const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glow(0xb48cff, 3)); m.position.set(x, 0.6, z); this.scene.add(m); this.mines.push({ x, z, vx, vz, dmg, t: 0, mesh: m, tick: 0 }); }
  beamFx(x, y, z, a, len, col, cont = false) {
    this.beamGeo ||= new THREE.BoxGeometry(1, 0.14, 0.14); const m = new THREE.Mesh(this.beamGeo, glow(new THREE.Color(col[0] / 3, col[1] / 3, col[2] / 3), 3.2, { transparent: true, opacity: 1, additive: true })); m.scale.x = len; m.position.set(x + Math.cos(a) * len / 2, y, z + Math.sin(a) * len / 2); m.rotation.y = -a; m.layers.set(1); this.scene.add(m);
    this.beams.push({ mesh: m, t: 0, life: cont ? 0.04 : 0.25 }); if (!cont) { this.shake(0.3); for (let t = 0; t < len; t += 0.4) this.fx.p({ x: x + Math.cos(a) * t, y, z: z + Math.sin(a) * t, vy: Math.random(), life: 0.4, size: 2, c0: [col[0], col[1], col[2], 1], c1: [col[0] * 0.2, 0, col[2] * 0.2, 0] }); }
    this.lights.push(x + Math.cos(a) * len / 2, y, z + Math.sin(a) * len / 2, new THREE.Color(col[0] / 3, col[1] / 3, col[2] / 3), 4, len / 1.5);
  }
  lob(x, y, z, tx, tz, dur, r, dmg) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), glow(0xff7a2a, 3.2)); m.position.set(x, y, z); this.scene.add(m); this.lobs.push({ x0: x, y0: y, z0: z, tx, tz, dur, r, dmg, t: 0, mesh: m, tg: this.telegraph({ shape: 'circle', x: tx, z: tz, r, dur }) }); }
  spawnFirePatch(x, z, life) { this.fires.push({ x, z, life, t: 0, tick: 0 }); }
  dropAsh(x, z, n) { for (let i = 0; i < n; i++) this.addPickup('ash', x, z); }
  dropScrap(x, z, n) { for (let i = 0; i < Math.min(n, 18); i++) this.addPickup('scrap', x, z, Math.ceil(n / Math.min(n, 18))); }
  dropWeapon(x, z, tier) {
    const kinds = WEAPON_ORDER.filter((k) => this.save.blueprints.includes(k) || this.run?.rng.chance(0.4)); const w = rollWeapon(this.run.rng, this.run.rng.pick(kinds), tier);
    this.addPickup('weapon', x, z, 1, w);
  }
  addPickup(kind, x, z, value = 1, item = null) {
    const col = { ash: 0xff8a2a, scrap: 0x9aa8b8, health: 0x7cf2a0, weapon: 0xffd36a }[kind];
    const geo = kind === 'scrap' ? new THREE.BoxGeometry(0.12, 0.08, 0.16) : kind === 'weapon' ? new THREE.BoxGeometry(0.5, 0.14, 0.18) : new THREE.OctahedronGeometry(kind === 'health' ? 0.16 : 0.1, 0);
    const m = new THREE.Mesh(geo, kind === 'scrap' ? toon(col) : glow(col, kind === 'weapon' ? 2 : 2.6)); m.castShadow = kind !== 'ash'; this.scene.add(m);
    const a = Math.random() * 6, s = 2 + Math.random() * 3;
    this.pickups.push({ kind, x, z, y: 0.6, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 4 + Math.random() * 2, value, item, mesh: m, t: 0 });
  }
  onEnemyDeath(e, silent) {
    this.releaseAttack(e); const lm = this.run?.mods?.lootMul || 1;
    if (this.run) { this.run.kills++; const d = e.def; this.dropAsh(e.pos.x, e.pos.z, Math.round(d.ash * lm)); this.dropScrap(e.pos.x, e.pos.z, Math.round(d.scrap * lm)); if (Math.random() < 0.09 || e.elite) this.addPickup('health', e.pos.x, e.pos.z, e.elite ? 25 : 12);
      if (this.run.mods.pyre && e.status.burn) this.explode(e.pos.x, e.pos.z, 2, 25, 'player');
      if (this.run.mods.rustSpread && e.status.corrode) { let n = 0; for (const o of this.enemies) if (o !== e && !o.dead && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 2.6) { o.applyStatus('corrode'); n++; } if (n) this.fx.ring(e.pos.x, e.pos.z, [0.6, 1.4, 0.3], 2.6, 0.35); }
      if (this.run.mods.attritionCell && this.run.kills % 12 === 0) this.addPickup('health', e.pos.x, e.pos.z, 10); }
    if (!e.boss) this.hitstop(e.elite ? 0.12 : 0.045); else { for (const o of this.enemies) if (o !== e && !o.dead) o.die(true); this.slowmo(2, 0.2); this.hitstop(0.3); this.flash(0.6, '#ffffff'); this.shake(1); for (let i = 0; i < 6; i++) this.after(i * 0.18, () => this.fx.explosion(e.pos.x + (Math.random() - 0.5) * 3, 1, e.pos.z + (Math.random() - 0.5) * 3, 1.5)); }
    if (this.run?.mods.killRush) { this.player.rushUntil = this.time + 2; this.player.dashCharges = TUNING.dashCharges; }
    this.events.emit('enemyKilled', e);
  }
  flowDir(x, z) { // follow BFS distance field toward player
    const F = this.flow; if (!F) return null; const W = this.world.w; const tx = Math.floor(x), tz = Math.floor(z); const here = F[tz * W + tx]; if (here === undefined || here === 65535) return null;
    let best = here, bx = 0, bz = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const v = F[(tz + dz) * W + tx + dx]; if (v !== undefined && v < best && (dx === 0 || dz === 0 || (F[tz * W + tx + dx] < 65535 && F[(tz + dz) * W + tx] < 65535))) { best = v; bx = dx; bz = dz; } }
    if (best === here) return null; const L = Math.hypot(bx, bz); return { x: (tx + 0.5 + bx - x) / Math.max(0.3, Math.hypot(tx + 0.5 + bx - x, tz + 0.5 + bz - z)), z: (tz + 0.5 + bz - z) / Math.max(0.3, Math.hypot(tx + 0.5 + bx - x, tz + 0.5 + bz - z)) };
  }
  computeFlow() {
    const W = this.world, w = W.w, h = W.h; if (!this.flow || this.flow.length !== w * h) this.flow = new Uint16Array(w * h); const F = this.flow; F.fill(65535);
    const px = Math.floor(this.player.pos.x), pz = Math.floor(this.player.pos.z); const q = [pz * w + px]; F[q[0]] = 0; let head = 0;
    while (head < q.length && head < 6000) { const i = q[head++]; const x = i % w, z = (i / w) | 0; const d = F[i]; if (d > 40) continue; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (!W.isWalkable(nx, nz)) continue; const j = nz * w + nx; if (F[j] > d + 1) { F[j] = d + 1; q.push(j); } } }
  }
  snapCamera() { this.iso.target.set(this.player.pos.x, 0, this.player.pos.z); this.camLead.set(0, 0, 0); }
  // ---------------------------------------------------------------- frame
  update(rdt) {
    this.realTime += rdt; const input = this.input; input.poll(rdt);
    this.ui.update(rdt);
    const paused = this.ui.blocking();
    let dt = rdt;
    if (this.slowT > 0) { this.slowT -= rdt; dt *= this.slowScale; }
    if (this.hitstopT > 0) { this.hitstopT -= rdt; dt *= 0.02; }
    if (paused || this.mode === 'title') dt = 0;
    if (dt > 0 && this.level) this.simulate(dt, input);
    this.updateCamera(rdt, paused);
    audio.update(rdt);
    input.endFrame();
  }
  simulate(dt, input) {
    this.time += dt; const pl = this.player;
    if (this.sched && this.sched.length) { const due = []; this.sched = this.sched.filter((j) => { if (j.gen !== this.levelGen) return false; j.t -= dt; if (j.t <= 0) { due.push(j); return false; } return true; }); for (const j of due) j.fn(); }
    if (this.mode === 'run' && !pl.dead) { this.updateRun(dt); if (input.consume('flask') && this.run.flasks > 0 && pl.hp < pl.maxHp && pl.state === 'move') { this.run.flasks--; pl.state = 'drink'; pl.stateT = 0; this.audio.play('heal'); } }
    this.flowT = (this.flowT || 0) - dt; if (this.flowT <= 0) { this.computeFlow(); this.flowT = 0.25; }
    pl.update(dt, this.ui.inputCaptured() ? this.ui.nullInput : input, this.mode === 'run');
    for (const e of this.enemies) e.update(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.proj.update(dt); this.tele.update(dt, this.time); this.fx.update(dt, audio);
    // pickups: pop out, bounce, then magnetise to Rook
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]; p.t += dt; const dx = pl.pos.x - p.x, dz = pl.pos.z - p.z, d = Math.hypot(dx, dz);
      const magnet = p.kind !== 'weapon' && p.t > 0.45 && (d < 3.2 || p.t > 3.5);
      if (magnet) { const s = Math.min(22, 4 + p.t * 8); p.x += dx / d * s * dt; p.z += dz / d * s * dt; p.y += (0.8 - p.y) * dt * 8; }
      else { p.vy -= 20 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 3); p.vz *= Math.exp(-dt * 3); if (!this.world.walkableAt(p.x, p.z)) { p.x -= p.vx * dt; p.z -= p.vz * dt; p.vx *= -0.5; p.vz *= -0.5; } if (p.y < 0.15) { p.y = 0.15; p.vy = Math.abs(p.vy) > 1 ? -p.vy * 0.4 : 0; } }
      p.mesh.position.set(p.x, p.y + (p.kind === 'weapon' ? Math.sin(this.time * 3) * 0.1 + 0.3 : 0), p.z); p.mesh.rotation.y += dt * 4;
      if (p.kind === 'weapon') { this.lights.push(p.x, 0.8, p.z, 0xffd36a, 1.5, 3); if (Math.random() < 0.2) this.fx.p({ x: p.x, y: 0.3, z: p.z, vy: 1.5, life: 0.6, size: 1, c0: [3, 2.5, 1, 1] }); }
      if ((magnet && d < 0.5) || (p.kind === 'weapon' && d < 0.9 && input.consume('interact'))) { this.collect(p); this.scene.remove(p.mesh); p.mesh.geometry.dispose(); this.pickups.splice(i, 1); }
    }
    // mines
    for (let i = this.mines.length - 1; i >= 0; i--) { const m = this.mines[i]; m.t += dt; if (m.t < 0.35) { m.x += m.vx * dt; m.z += m.vz * dt; if (!this.world.walkableAt(m.x, m.z)) { m.vx = m.vz = 0; } }
      m.tick -= dt; m.mesh.position.set(m.x, 0.25 + (m.t < 0.35 ? Math.sin(m.t / 0.35 * Math.PI) * 0.6 : 0), m.z); m.mesh.rotation.y += dt * 6;
      if (m.t > 0.35 && m.tick <= 0) { m.tick = 0.45; this.fx.ring(m.x, m.z, [1.5, 1, 3], 2.2, 0.25); this.audio.play('lance'); for (const e of this.enemies) if (!e.dead && Math.hypot(e.pos.x - m.x, e.pos.z - m.z) < 2.2 + e.radius) { this.damage(e, { heavy: true, ox: m.x, oz: m.z, amount: m.dmg, src: 'mine', status: ['shock'], col: [1.5, 1, 3], x: e.pos.x, z: e.pos.z, quiet: true }); this.arcFx(m.mesh.position, e.pos); } }
      this.lights.push(m.x, 0.5, m.z, 0xb48cff, 1.5, 3); if (m.t > 3.2) { this.scene.remove(m.mesh); this.mines.splice(i, 1); } }
    // lobbed artillery
    for (let i = this.lobs.length - 1; i >= 0; i--) { const l = this.lobs[i]; l.t += dt; const u = Math.min(1, l.t / l.dur); l.mesh.position.set(l.x0 + (l.tx - l.x0) * u, l.y0 * (1 - u) + Math.sin(u * Math.PI) * 5, l.z0 + (l.tz - l.z0) * u); if (Math.random() < 0.6) this.fx.p({ x: l.mesh.position.x, y: l.mesh.position.y, z: l.mesh.position.z, life: 0.3, size: 2, size1: 1, c0: [3, 1, 0.3, 1], c1: [0.5, 0.1, 0, 0] });
      if (u >= 1) { this.explode(l.tx, l.tz, l.r, l.dmg, 'enemy', [3, 1, 0.3]); this.scene.remove(l.mesh); this.lobs.splice(i, 1); } }
    // fire patches (boss / ember step)
    for (let i = this.fires.length - 1; i >= 0; i--) { const f = this.fires[i]; f.t += dt; f.tick -= dt; if (Math.random() < 0.5) this.fx.p({ x: f.x + (Math.random() - 0.5) * 0.8, y: 0.1, z: f.z + (Math.random() - 0.5) * 0.8, vy: 1.5 + Math.random(), life: 0.4, size: 2, size1: 1, c0: [3, f.friendly ? 1.5 : 0.9, 0.3, 1], c1: [1, 0.2, 0, 0] });
      if (f.tick <= 0) { f.tick = 0.4; if (f.friendly) { for (const e of this.enemies) if (!e.dead && Math.hypot(e.pos.x - f.x, e.pos.z - f.z) < 0.9) e.applyStatus('burn'); } else if (Math.hypot(pl.pos.x - f.x, pl.pos.z - f.z) < 0.8) pl.hurt(8, f.x, f.z, null, true); }
      if (f.t > f.life) this.fires.splice(i, 1); }
    if (this.run?.mods.emberStep && pl.dashing && Math.random() < 0.5) this.fires.push({ x: pl.pos.x, z: pl.pos.z, life: 2, t: 0, tick: 0, friendly: true });
    if (this.run?.mods.relayDash && pl.dashing && !pl.relayUsed && this.time > (pl.relayCd || 0)) for (const e of this.enemies) if (!e.dead && Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) < e.radius * 1.25 + 0.5) { pl.relayUsed = true; pl.relayCd = this.time + 0.7; pl.dashCharges = Math.min(TUNING.dashCharges, pl.dashCharges + 1); this.popText(pl.pos.x, pl.pos.z, 'RELAY', '#5ce6ff'); break; }
    if (this.run?.mods.staticDash && pl.dashing) for (const e of this.enemies) if (!e.dead && !e.status.shock && Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) < 1.4) e.applyStatus('shock');
    for (let i = this.slashes.length - 1; i >= 0; i--) { const s = this.slashes[i]; s.t += dt; const u = s.t / s.life; s.mesh.position.set(s.follow.pos.x + Math.cos(s.ang) * (s.off || 0.9), 0.85, s.follow.pos.z + Math.sin(s.ang) * (s.off || 0.9)); /* arc's centre of curvature sits at Rook's hand */ s.mesh.material.opacity = s.crescent ? (u < 0.4 ? 1 : u < 0.75 ? 0.55 : 0.25) : 1 - u * u; /* stepped fade across the follow-through hold */ if (u >= 1) { this.scene.remove(s.mesh); s.mesh.material.dispose(); this.slashes.splice(i, 1); } }
    if (this.smears) for (let i = this.smears.length - 1; i >= 0; i--) { const s = this.smears[i]; s.t += dt; const u = s.t / (s.life || 0.12); s.m.material.opacity = 1 - u * u; s.m.scale.setScalar(s.s * (0.85 + u * 0.35)); if (u >= 1) { this.scene.remove(s.m); s.m.material.dispose(); this.smears.splice(i, 1); } }
    for (let i = this.beams.length - 1; i >= 0; i--) { const b = this.beams[i]; b.t += dt; b.mesh.material.opacity = 1 - b.t / b.life; b.mesh.scale.y = b.mesh.scale.z = 1 + (1 - b.t / b.life) * 1.5; if (b.t >= b.life) { this.scene.remove(b.mesh); b.mesh.material.dispose(); this.beams.splice(i, 1); } }
    // barrels can be shot
    if (this.level) for (const it of this.level.interact) if (it.kind === 'barrel' && !it.used) for (const p of this.proj.list) if (p.team === 'player' && Math.hypot(p.x - it.x, p.z - it.z) < 0.5) { this.detonateBarrel(it); p.t = 99; }
    // environmental emitters
    for (const em of this.level.emitters) { if (Math.abs(em.x - pl.pos.x) > 18 || Math.abs(em.z - pl.pos.z) > 18) continue; em.acc += dt;
      if (em.type === 'flame' && em.acc > 0.04) { em.acc = 0; this.fx.p({ x: em.x + (Math.random() - 0.5) * 0.3, y: em.y, z: em.z + (Math.random() - 0.5) * 0.3, vy: 1.6 + Math.random(), vx: (Math.random() - 0.5) * 0.4, life: 0.5, size: 2, size1: 1, drag: 1, c0: [3.2, 1.4, 0.4, 1], c1: [1.2, 0.2, 0.05, 0] }); }
      if (em.type === 'steam' && em.acc > 0.1) { em.acc = 0; this.fx.smoke(em.x, em.y, em.z, 1, [0.62, 0.66, 0.7], 4, 1.6, 1.3); }
      if (em.type === 'sparks' && em.acc > 0.8 + Math.random()) { em.acc = 0; this.fx.sparks(em.x, em.y, em.z, 5, [1, 0.6, 0.2], 3); } }
    for (const s of this.level.sway) s.rotation.y = Math.sin(this.time * 1.3 + s.id) * 0.12;
    if (this.level.floaters) for (const f of this.level.floaters) f.g.position.y = f.y + Math.sin(this.time * 0.5 + f.ph) * 0.3;
    if (this.level.spin) for (const o of this.level.spin) o.rotation.y += dt * 0.6;
    if (this.level.scan) for (const o of this.level.scan) o.position.y = 0.6 + (Math.sin(this.time * 1.5) * 0.5 + 0.5) * 0.9;
    if (this.level.blink) this.level.blink.forEach((o, i) => { o.visible = Math.sin(this.time * 3 - i * 0.7) > 0.3; });
    if (this.level.areas) { const a = this.level.areas.find(([, x, z, w, h]) => pl.pos.x >= x && pl.pos.x < x + w && pl.pos.z >= z && pl.pos.z < z + h); const name = a ? a[0] : null; if (name && name !== this.areaName) { this.areaName = name; this.ui.areaTitle(name); } }
    for (const it of this.level.interact) { if (it.gem) { it.gem.rotation.y += dt; it.gem.position.y = 1.8 + Math.sin(this.time * 2) * 0.1; } }
    if (this.dpsLog) { this.dpsLog = this.dpsLog.filter((d) => this.time - d[0] < 3); this.labDps = this.dpsLog.reduce((a, d) => a + d[1], 0) / 3; }
    // texts
    for (let i = this.texts.length - 1; i >= 0; i--) { const t = this.texts[i]; t.t += dt; t.age = (t.age || 0) + dt; if (t.target && t.target.dead && t.t < t.life - 0.25) t.t = t.life - 0.25; t.y += dt * (t.fixed ? 0.6 : 1.4) * (1 - t.t / t.life); if (t.t > t.life) this.texts.splice(i, 1); }
    this.lights.update(pl.pos, this.time); if (this.level.barrierMat) this.level.barrierMat.uniforms.uT.value = this.time; if (this.level.underlay) this.level.underlay.uniforms.uT.value = this.time;
    this.planetMat.uniforms.uT.value = this.time;
    // interaction prompt
    this.nearInteract = null; if (!pl.dead) { let bd = 1.8; for (const it of this.level.interact) { if (it.used || it.passive) continue; const d = Math.hypot(it.x - pl.pos.x, it.z - pl.pos.z) - (it.radius ? it.radius - 1.8 : 0); if (d < bd) { bd = d; this.nearInteract = it; } } }
    if (this.nearInteract && input.consume('interact') && !this.ui.inputCaptured()) this.ui.interact(this.nearInteract);
  }
  collect(p) {
    const pl = this.player;
    if (p.kind === 'ash') { if (this.run) this.run.ash += 1; this.addAsh(1.2); this.audio.play('pickup'); }
    else if (p.kind === 'scrap') { if (this.run) this.run.scrapGained += p.value; this.audio.play('coin'); }
    else if (p.kind === 'health') pl.heal(p.value);
    else if (p.kind === 'weapon') { this.run.found.push(p.item); const old = pl.loadout[pl.slot]; pl.loadout[pl.slot] = p.item; pl.refreshWeapon(); if (old) this.addPickup('weapon', pl.pos.x, pl.pos.z, 1, old); this.ui.showLoot(p.item); this.audio.play('uiConfirm'); }
  }
  updateCamera(rdt, paused) {
    const pl = this.player; if (!pl) { this.iso.update(); return; }
    // look-ahead toward aim, critically damped; disabled in hub
    const lead = this.mode === 'run' || this.mode === 'lab' ? 1.6 : 0.6;
    const ax = Math.cos(pl.aimAngle) * lead, az = Math.sin(pl.aimAngle) * lead;
    this.camLead.x = damp(this.camLead.x, ax, 3, rdt); this.camLead.z = damp(this.camLead.z, az, 3, rdt);
    const tx = pl.pos.x + this.camLead.x + pl.vel.x * 0.08, tz = pl.pos.z + this.camLead.z + pl.vel.z * 0.08;
    this.iso.target.x = damp(this.iso.target.x, tx, 7, rdt); this.iso.target.z = damp(this.iso.target.z, tz, 7, rdt);
    if (this.boss && !this.boss.dead) { // frame the duel: midpoint of hero and boss, biased slightly toward screen-down so the boss clears the top HUD
      const mx = (pl.pos.x + this.boss.pos.x) / 2, mz = (pl.pos.z + this.boss.pos.z) / 2; this.iso.target.x = damp(this.iso.target.x, mx, 4, rdt); this.iso.target.z = damp(this.iso.target.z, mz, 4, rdt);
      // safe-area clamp: keep the boss's crown below y=48 and the hero above the boss bar
      this.iso.update(); const bh = { sexton: 5.4, archivist: 3.6, foundryKing: 5.2 }[this.boss.type] || 4; const top = this.iso.toScreen(new THREE.Vector3(this.boss.pos.x, this.boss.root.position.y + bh, this.boss.pos.z));
      if (top.y < 44) { const k = (44 - top.y) / 31.1 * 1.6; this.iso.target.x -= k * 0.707; this.iso.target.z -= k * 0.707; }
      const hero = this.iso.toScreen(new THREE.Vector3(pl.pos.x, 0, pl.pos.z)); if (hero.y > 300) { const k = (hero.y - 300) / 31.1 * 1.6; this.iso.target.x += k * 0.707; this.iso.target.z += k * 0.707; } }
    // trauma shake (quadratic), directional bias for weapon kick
    this.trauma = Math.max(0, this.trauma - rdt * 1.8); const s = this.trauma * this.trauma * 0.35;
    const n = this.realTime * 37; this.iso.shake.set((Math.sin(n) + Math.sin(n * 1.7)) * s, (Math.cos(n * 1.3) + Math.sin(n * 0.7)) * s);
    this.iso.update();
    this.sun.position.set(this.iso.target.x - 12, 26, this.iso.target.z + 6); this.sun.target.position.set(this.iso.target.x, 0, this.iso.target.z);
    this.backdrop.position.set(this.iso.target.x * 0.85, 0, this.iso.target.z * 0.85);
    this.flashA = Math.max(0, this.flashA - rdt * 3); this.hurtPulse = Math.max(0, this.hurtPulse - rdt * 6.5);
  }
  render() {
    const p = this.post || { clear: 0x020309 }; const pl = this.player;
    const lowHp = pl && this.mode !== 'title' && pl.hp < pl.maxHp * 0.3 ? (0.25 + Math.sin(this.realTime * 6) * 0.15) : 0;
    this.pipe.render(this.scene, this.iso.cam, { ...p, subpixel: this.iso.subpixel, offX: this.iso.offX, offY: this.iso.offY, time: this.time, flash: this.flashA, flashColor: this.flashCol, hurt: Math.max(this.hurtPulse * 0.8, lowHp), chroma: 0, heroOutline: pl && pl.invuln > 0 && !pl.dashing && !pl.dead && Math.floor(this.realTime * 12) % 2 ? 0xd8202e : 0x05060c });
  }
}
