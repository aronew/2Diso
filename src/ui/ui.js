import * as THREE from 'three';
import { font } from './font.js';
import { UI } from '../data/palettes.js';
import { LOGICAL_W as W, LOGICAL_H as H } from '../render/pipeline.js';
import { TUNING } from '../game/player.js';
import { WEAPONS, RARITY, modText, weaponDPS, weaponStats, rollWeapon, WEAPON_ORDER } from '../game/weapons.js';
import { ECHOES, RARITY_MUL, offerFragments } from '../game/boons.js';
import { PLANETS, PLANET_ORDER } from '../data/planets.js';
import { UPGRADE_COST, upgradeWeapon, MAX_WEAPON_LEVEL } from '../game/save.js';
import { audio } from '../core/audio.js';
import { NPCS } from '../game/level.js';
import { LORE, DIALOGUE, QUESTS } from '../data/lore.js';
import { RNG } from '../core/rng.js';

const NULL_INPUT = { held: () => false, wasPressed: () => false, consume: () => false, peek: () => false, moveVec: () => ({ x: 0, y: 0 }), usingPad: false, stickR: { x: 0, y: 0 } };
export class GameUI {
  constructor(canvas, game) {
    this.c = canvas; canvas.width = W; canvas.height = H; this.x = canvas.getContext('2d'); this.x.imageSmoothingEnabled = false; this.g = game;
    this.menu = null; this.banners = []; this.toasts = []; this.t = 0; this.nullInput = NULL_INPUT; this.dropIn = 0; this.bossName = null; this.fade = 0; this.fadeTarget = 0; this.fadeCb = null;
    this.titleT = 0; this.hover = -1; this.minimapOpen = false; this.dmgFlash = 0;
  }
  blocking() { return !!(this.menu && this.menu.pause !== false) || this.g.mode === 'title'; }
  inputCaptured() { return !!this.menu || this.fade > 0.5; }
  banner(title, sub, dur = 2.6) { this.banners.push({ title, sub, t: 0, dur }); }
  areaTitle(name) { this.area = { name, t: 0 }; }
  toast(msg, col = UI.ink) { this.toasts.push({ msg, col, t: 0 }); if (this.toasts.length > 4) this.toasts.shift(); }
  bossIntro(name, title) { this.bossName = name; this.bossTitle = title; this.bossT = 0; }
  fadeTo(cb) { this.fadeTarget = 1; this.fadeCb = cb; }
  // ---------------------------------------------------------- menus
  open(m) { this.menu = { sel: 0, scroll: 0, ...m }; this.hover = -1; audio.play('ui'); }
  close() { const m = this.menu; this.menu = null; audio.play('uiBack'); if (m && m.onClose) m.onClose(); }
  update(dt) {
    this.t += dt; const g = this.g, inp = g.input;
    for (const b of this.banners) b.t += dt; this.banners = this.banners.filter((b) => b.t < b.dur);
    for (const t of this.toasts) t.t += dt; this.toasts = this.toasts.filter((t) => t.t < 4);
    if (this.fadeTarget === 1) { this.fade = Math.min(1, this.fade + dt * 2.5); if (this.fade >= 1) { const cb = this.fadeCb; this.fadeCb = null; this.fadeTarget = 0; cb && cb(); } } else this.fade = Math.max(0, this.fade - dt * 1.8);
    if (this.dropIn > 0) this.dropIn -= dt; if (this.bossName) this.bossT += dt;
    if (g.mode === 'title' && !this.menu && !this.fadeCb) this.titleMenu(); /* not while fading out of the title: it re-opened over the new scene */
    // pause
    if (!this.menu && g.mode !== 'title' && inp.wasPressed('pause')) { this.pauseMenu(); return; }
    if (!this.menu && (g.mode === 'run') && inp.wasPressed('map')) this.minimapOpen = !this.minimapOpen;
    if (!this.menu && g.mode === 'run' && inp.wasPressed('inventory')) this.buildScreen();
    if (!this.menu) return;
    if (inp.rebinding) return;
    const m = this.menu; const items = m.items || [];
    // mouse hover
    const lm = this.mouseL(); if (inp.mouse.moved && m.hit) { const h = m.hit(lm.x, lm.y); if (h >= 0 && h !== m.sel) { m.sel = h; audio.play('ui'); } }
    const nav = (d) => { if (!items.length) return; let s = m.sel; for (let k = 0; k < items.length; k++) { s = (s + d + items.length) % items.length; if (!items[s].header) break; } m.sel = s; audio.play('ui'); };
    if (m.cards) { if (inp.wasPressed('left')) { m.sel = (m.sel + m.cards - 1) % m.cards; audio.play('ui'); } if (inp.wasPressed('right')) { m.sel = (m.sel + 1) % m.cards; audio.play('ui'); } }
    else { if (inp.wasPressed('up')) nav(-1); if (inp.wasPressed('down')) nav(1); }
    const it = items[m.sel];
    if (it && it.adjust && (inp.wasPressed('left') || inp.wasPressed('right'))) { it.adjust(inp.wasPressed('right') ? 1 : -1); audio.play('ui'); }
    const click = inp.pressed.has('Mouse0') && m.hit && m.hit(lm.x, lm.y) >= 0;
    if ((m.lockT === undefined || this.t - m.openedAt > m.lockT) && (inp.wasPressed('confirm') || click)) {
      if (m.cards) { m.choose(m.sel); }
      else if (it && !it.disabled && it.action) { audio.play('uiConfirm'); it.action(); }
      else if (it && it.adjust) it.adjust(1);
      else if (it && it.disabled) audio.play('uiBack');
    }
    else if ((inp.wasPressed('back') || (inp.pressed.has('Mouse2'))) && m.back !== false) { if (m.onBack) m.onBack(); else this.close(); }
  }
  mouseL() { const r = this.c.getBoundingClientRect(), m = this.g.input.mouse; return { x: (m.x - r.left) / r.width * W, y: (m.y - r.top) / r.height * H }; }
  titleMenu() {
    const g = this.g; const has = g.save.stats.runs > 0 || g.save.flags.introSeen;
    this.open({ title: null, kind: 'title', pause: true, back: false, items: [
      { label: has ? 'Continue' : 'New Expedition', action: () => { this.menu = null; g.save.flags.introSeen = true; audio.init(); this.fadeTo(() => { g.enterHub(); if (!g.save.flags.tutorial) this.dialogue('venn', 'intro'); }); } },
      { label: 'Training Deck', action: () => { this.menu = null; audio.init(); this.fadeTo(() => { g.enterHub(); g.enterLab(); }); } },
      { label: 'Settings', action: () => this.settingsMenu(() => this.titleMenu()) },
      { label: 'Controls', action: () => this.controlsMenu(() => this.titleMenu()) },
      { label: 'Credits', action: () => this.textScreen('CREDITS', CREDITS, () => this.titleMenu()) },
    ] });
  }
  pauseMenu() {
    const g = this.g; audio.init();
    const items = [{ label: 'Resume', action: () => this.close() }];
    if (g.mode === 'run') items.push({ label: 'Build & Fragments', action: () => this.buildScreen(() => this.pauseMenu()) }, { label: 'Abandon Run', sub: 'Keep Scrap & found weapons. Lose Ash & Fragments.', action: () => { this.menu = null; this.deathScreen(false, true); } });
    if (g.mode === 'lab') items.push({ label: 'Leave Training Deck', action: () => { this.menu = null; this.fadeTo(() => g.enterHub()); } });
    items.push({ label: 'Settings', action: () => this.settingsMenu(() => this.pauseMenu()) }, { label: 'Controls', action: () => this.controlsMenu(() => this.pauseMenu()) }, { label: 'Quit to Title', action: () => { this.menu = null; g.persist(); this.fadeTo(() => { g.mode = 'title'; g.clearLevel(); audio.startMusic('title'); }); } });
    this.open({ title: 'PAUSED', items });
  }
  settingsMenu(back) {
    const g = this.g, s = g.save.settings; const pct = (v) => Math.round(v * 100) + '%';
    const vol = (k, name) => ({ label: name, right: () => pct(s[k]), adjust: (d) => { s[k] = Math.max(0, Math.min(1, Math.round((s[k] + d * 0.1) * 10) / 10)); g.applySettings(); } });
    const tog = (k, name, sub) => ({ label: name, sub, right: () => (s[k] ? 'ON' : 'OFF'), adjust: () => { s[k] = !s[k]; g.applySettings(); }, action: () => { s[k] = !s[k]; g.applySettings(); } });
    this.open({ title: 'SETTINGS', onBack: () => { g.persist(); back(); }, items: [
      vol('master', 'Master Volume'), vol('sfx', 'Effects Volume'), vol('music', 'Music Volume'), vol('ui', 'Interface Volume'),
      { label: 'Screen Shake', right: () => pct(s.shake), adjust: (d) => { s.shake = Math.max(0, Math.min(1, Math.round((s.shake + d * 0.25) * 4) / 4)); } },
      tog('flashes', 'Screen Flashes', 'Off reduces full-screen flashes by 75%'), tog('dmgNumbers', 'Damage Numbers'), tog('reticle', 'Ground Reticle'),
      { label: 'Text Size', right: () => (s.textScale > 1 ? 'LARGE' : 'NORMAL'), adjust: () => { s.textScale = s.textScale > 1 ? 1 : 2; }, action: () => { s.textScale = s.textScale > 1 ? 1 : 2; } },
      tog('colorAssist', 'Telegraph Patterns+', 'Adds high-contrast stripes to all danger zones'),
      { label: 'Back', action: () => { g.persist(); back(); } },
    ] });
  }
  controlsMenu(back) {
    const g = this.g, inp = g.input; const names = { up: 'Move Up', down: 'Move Down', left: 'Move Left', right: 'Move Right', fire: 'Fire (Light)', heavy: 'Charge (Heavy)', melee: 'Cleaver / Parry', dash: 'Dash', special: 'Ash Pulse', interact: 'Interact', vent: 'Active Vent', flask: 'Ember Flask', swap: 'Swap Weapon', map: 'Map', inventory: 'Build', pause: 'Pause' };
    const pretty = (c) => c.replace('Key', '').replace('Mouse0', 'LMB').replace('Mouse2', 'RMB').replace('Mouse1', 'MMB').replace('Arrow', '').replace('Left', ' L').replace('Digit', '');
    const items = Object.keys(names).map((a) => ({ label: names[a], right: () => (inp.rebinding === a ? '...PRESS...' : inp.binds[a].map(pretty).join(' / ')), action: () => inp.startRebind(a, () => { g.persist(); audio.play('uiConfirm'); }) }));
    items.push({ label: 'Reset to Defaults', action: () => { import('../core/input.js').then((m) => { inp.binds = JSON.parse(JSON.stringify(m.DEFAULT_BINDS)); g.persist(); }); } }, { label: 'Back', action: back });
    this.open({ title: 'CONTROLS', sub: 'Gamepad: LS move, RS aim, RT fire, LT heavy, A dash, X melee, RB pulse, Y interact', onBack: back, items });
  }
  textScreen(title, lines, back) { this.open({ title, kind: 'text', lines, onBack: back, items: [{ label: 'Back', action: back }] }); }
  // ---------------------------------------------------------- gameplay popups
  openFragmentChoice(offers) {
    const g = this.g; const pick = (i) => { const f = offers[i]; const r = g.run.mods; f.apply(r, g, RARITY_MUL[f.rarity]); r.fragments.push({ id: f.id, echo: f.echo, name: f.name, rarity: f.rarity }); g.refreshBoons(); this.menu = null; audio.play('uiConfirm'); audio.play('heal'); this.toast('Memory absorbed: ' + f.name, ECHOES[f.echo].col); g.events.emit('fragment', f); };
    this.open({ kind: 'fragments', title: 'ABSORB A MEMORY', cards: offers.length, offers, choose: pick, back: false, sel: 1 % offers.length, pause: true, lockT: 0.5, openedAt: this.t });
  }
  showLoot(item) { this.lootPopup = { item, t: 0 }; this.g.events.emit('loot', item); }
  dialogue(npc, key, after) {
    const lines = DIALOGUE[npc]?.[key] || ['...']; let i = 0;
    const show = () => this.open({ kind: 'dialogue', npc, line: lines[i], idx: i, total: lines.length, items: [{ label: i < lines.length - 1 ? 'Continue' : 'Close', action: () => { i++; if (i < lines.length) show(); else { this.menu = null; if (npc === 'venn' && key === 'intro') { this.g.save.flags.tutorial = true; this.g.persist(); this.toast('Visit the Hangar dropship to deploy. Training Deck is west of the Medbay.', UI.cyan); } after && after(); } } }] });
    show();
  }
  interact(it) {
    const g = this.g, s = g.save;
    switch (it.kind) {
      case 'npc': { const k = this.npcTopic(it.npc); this.dialogue(it.npc, k); break; }
      case 'station': this.station(it.station, it); break;
      case 'dropship': if (g.mode === 'hub') this.planetSelect(); else this.open({ title: 'RETURN TO SHIP?', sub: 'Leaving keeps Scrap and found gear. Ash and Fragments are lost.', items: [{ label: 'Extract now', action: () => { this.menu = null; this.deathScreen(false, true); } }, { label: 'Stay', action: () => this.close() }] }); break;
      case 'extract': this.menu = null; this.deathScreen(true); break;
      case 'shrine': if (it.used) return; it.used = true; g.player.heal(g.player.maxHp * 0.4); if (it.gem) it.gem.material.color.multiplyScalar(0.2); this.toast('The Ember Shrine restores you.', UI.green); break;
      case 'chest': { if (it.used) return; it.used = true; if (it.lid) { it.lid.rotation.x = -1.2; it.lid.position.z -= 0.25; it.lid.position.y += 0.2; } if (it.glowM) it.glowM.color.setRGB(0.3, 0.3, 0.3);
        g.dropScrap(it.x, it.z + 0.8, it.rare ? 40 : 18); g.dropAsh(it.x, it.z + 0.8, it.rare ? 20 : 10); if (it.rare || Math.random() < 0.5) g.dropWeapon(it.x, it.z + 1, (it.rare ? 3 : 1) + g.run.tier); else g.addPickup('health', it.x, it.z + 1, 25); g.audio.play('clear'); g.fx.sparks(it.x, 0.8, it.z, 20, [1, 0.8, 0.3], 5); break; }
      case 'terminal': { if (it.used) return; it.used = true; const key = g.run.planet; const pool = LORE[key].filter((l) => !s.lore.includes(l.id)); const entry = pool[0] || LORE[key][Math.floor(Math.random() * LORE[key].length)]; if (!s.lore.includes(entry.id)) s.lore.push(entry.id);
        this.open({ kind: 'text', title: 'RECOVERED MEMORY', lines: [entry.title, '', ...font.wrap(entry.text, 300)], items: [{ label: 'Absorb residual charge (+30 Ash)', action: () => { g.addAsh(30); this.close(); } }] }); g.events.emit('lore', entry.id); break; }
      case 'vendor': this.vendor(); break;
    }
  }
  npcTopic(npc) { const s = this.g.save; const D = DIALOGUE[npc] || {}; if (npc === 'venn') { if (s.planets.marrow.cleared && D.end) return 'end'; if (s.planets.thessa.cleared && D.after2) return 'after2'; if (s.planets.kharon.cleared && D.after1) return 'after1'; if (s.stats.deaths > 0 && D.death) return 'death'; } return D.idle ? 'idle' : Object.keys(D)[0]; }
  station(key, it) {
    const g = this.g, s = g.save;
    if (key === 'bridge') return this.planetSelect();
    if (key === 'forge') return this.forgeMenu();
    if (key === 'armory') return this.armoryMenu();
    if (key === 'engineering') return this.engineeringMenu();
    if (key === 'medbay') return this.medbayMenu();
    if (key === 'quarters') return this.questMenu();
    if (key === 'training') { this.fadeTo(() => g.enterLab()); return; }
    if (key === 'labExit') { this.fadeTo(() => g.enterHub()); return; }
    if (key === 'labSpawner') return this.labSpawner();
    if (key === 'labWeapon') return this.open({ title: 'WEAPON RACK', sub: 'Test any archetype. Changes reset when you leave.', items: WEAPON_ORDER.map((k) => ({ label: WEAPONS[k].name, sub: WEAPONS[k].desc, action: () => { g.player.equip([{ id: 'lab' + k, kind: k, rarity: 2, level: 2, mods: [] }, g.player.loadout[1]], null); g.player.slot = 0; g.player.refreshWeapon(); this.close(); } })) });
  }
  labSpawner() {
    const g = this.g; const types = ['scrapper', 'drone', 'warden', 'spire', 'wisp', 'lurker', 'siren', 'mortar', 'knight'];
    const items = types.map((t) => ({ label: 'Spawn ' + t, action: () => { g.spawnEnemy(t, 15 + (Math.random() - 0.5) * 8, 7 + Math.random() * 3); } }));
    items.push({ label: 'Spawn elite warden', action: () => g.spawnEnemy('warden', 15, 7, { elite: true }) });
    for (const b of ['sexton', 'archivist', 'foundryKing']) items.push({ label: 'Spawn boss: ' + b, action: () => { import('../game/bosses.js').then(({ Boss }) => { const e = new Boss(g, b, 15, 8, {}); g.enemies.push(e); g.arenaCenter.set(15, 0, 12); this.close(); }); } });
    items.push({ label: 'Clear simulation', action: () => { for (const e of g.enemies) e.die(true); g.proj.clear(); } }, { label: g.godMode ? 'Invulnerability: ON' : 'Invulnerability: OFF', action: () => { g.godMode = !g.godMode; this.labSpawner(); } }, { label: 'Close', action: () => this.close() });
    this.open({ title: 'SIMULATION CONSOLE', items, pause: true });
  }
  planetSelect() {
    const g = this.g, s = g.save;
    const items = PLANET_ORDER.map((k) => { const P = PLANETS[k], ps = s.planets[k]; return { label: P.name, planet: k, sub: ps.unlocked ? P.desc : 'LOCKED: Circuit gate offline. Clear the previous world.', right: () => (ps.cleared ? 'CLEARED' : ps.unlocked ? 'THREAT ' + '*'.repeat(P.threat) : '---'), disabled: !ps.unlocked, action: () => { this.menu = null; audio.play('warp'); this.fadeTo(() => g.startRun(k)); } }; });
    items.push({ label: 'Cancel', action: () => this.close() });
    this.open({ kind: 'planets', title: 'STAR CHART: THE CIRCUIT', items });
  }
  forgeMenu() {
    const g = this.g, s = g.save;
    const items = s.weapons.map((w) => ({ label: `${WEAPONS[w.kind].name} +${w.level}`, weapon: w, right: () => (w.level >= MAX_WEAPON_LEVEL ? 'MAX' : UPGRADE_COST.weapon(w.level) + ' SCRAP'), disabled: w.level >= MAX_WEAPON_LEVEL || s.scrap < UPGRADE_COST.weapon(w.level), action: () => { if (upgradeWeapon(s, w.id)) { audio.play('clang'); g.resetPlayer(); g.persist(); this.forgeMenu(); this.toast('Hollis tempers the ' + WEAPONS[w.kind].name, UI.orange); } } }));
    const bp = WEAPON_ORDER.filter((k) => !s.blueprints.includes(k));
    for (const k of bp) items.push({ label: 'Forge blueprint: ' + WEAPONS[k].name, sub: WEAPONS[k].desc, right: () => '2 CORES', disabled: s.cores < 2, action: () => { s.cores -= 2; s.blueprints.push(k); const w = rollWeapon(new RNG(Date.now()), k, 1); s.weapons.push(w); g.persist(); audio.play('clang'); this.forgeMenu(); this.toast('New weapon forged: ' + WEAPONS[k].name, UI.orange); g.events.emit('forged', k); } });
    items.push({ label: 'Scrap duplicates (keep best of each)', sub: 'Recycle unequipped weapons for Scrap', action: () => { const keep = new Set(s.loadout); const best = {}; for (const w of s.weapons) { const sc = w.rarity * 10 + w.level; if (!best[w.kind] || sc > best[w.kind].sc) best[w.kind] = { id: w.id, sc }; } let gain = 0; s.weapons = s.weapons.filter((w) => { if (keep.has(w.id) || best[w.kind].id === w.id) return true; gain += 15 + w.rarity * 20; return false; }); s.scrap += gain; g.persist(); this.toast('+' + gain + ' Scrap', UI.ink); this.forgeMenu(); } });
    items.push({ label: 'Leave', action: () => this.close() });
    this.open({ kind: 'forge', title: 'THE FORGE', sub: 'Hollis: "Bring me scrap and I\'ll make it sing."', items });
  }
  armoryMenu(slot = 0) {
    const g = this.g, s = g.save; const cur = s.weapons.find((w) => w.id === s.loadout[slot]);
    const items = [{ label: `Editing slot ${slot + 1} (press to switch)`, action: () => this.armoryMenu(1 - slot) }];
    for (const w of s.weapons) items.push({ label: `${RARITY[w.rarity]} ${WEAPONS[w.kind].name} +${w.level}`, weapon: w, compare: cur, right: () => (s.loadout.includes(w.id) ? 'EQUIPPED ' + (s.loadout.indexOf(w.id) + 1) : weaponDPS(w) + ' DPS'), action: () => { const other = s.loadout[1 - slot]; if (other === w.id) s.loadout[1 - slot] = s.loadout[slot]; s.loadout[slot] = w.id; g.resetPlayer(); g.persist(); this.armoryMenu(slot); audio.play('uiConfirm'); } });
    items.push({ label: 'Leave', action: () => this.close() });
    this.open({ kind: 'armory', title: 'ARMORY: LOADOUT', items, sel: this.menu?.kind === 'armory' ? this.menu.sel : 0 });
  }
  engineeringMenu() {
    const g = this.g, s = g.save; const rc = UPGRADE_COST.reactor(s.reactor), ac = UPGRADE_COST.armor(s.armorTier), fc = UPGRADE_COST.flask(s.flasks);
    this.open({ title: 'ENGINEERING', sub: 'JUNO-7: "The Last Ember is held together by spite and rivets."', items: [
      { label: `Reactor Tier ${s.reactor + 1}`, sub: '+15 max HP per tier. Tier 3 adds a dash charge.', right: () => (rc === Infinity ? 'MAX' : rc + ' SCRAP + 1 CORE'), disabled: rc === Infinity || s.scrap < rc || s.cores < 1, action: () => { s.scrap -= rc; s.cores -= 1; s.reactor++; g.persist(); audio.play('special'); this.close(); g.enterHub(); this.toast('Reactor output increased. The ship hums louder.', UI.orange); } },
      { label: `Ceramic Armor Mk ${s.armorTier + 1}`, sub: '+10 max HP. Visibly upgrades Rook\'s plates.', right: () => (ac === Infinity ? 'MAX' : ac + ' SCRAP'), disabled: ac === Infinity || s.scrap < ac, action: () => { s.scrap -= ac; s.armorTier++; g.resetPlayer(); g.persist(); audio.play('clang'); this.engineeringMenu(); } },
      { label: 'Circuit Gate Calibration', sub: 'New regions unlock by defeating each world\'s guardian.', right: () => PLANET_ORDER.filter((k) => s.planets[k].unlocked).length + '/3', disabled: true },
      { label: 'Leave', action: () => this.close() },
    ] });
  }
  medbayMenu() {
    const g = this.g, s = g.save; const fc = UPGRADE_COST.flask(s.flasks);
    this.open({ title: 'MEDBAY', sub: 'Dr. Iru: "Your core is not healing you. It is replacing you."', items: [
      { label: `Ember Flasks: ${s.flasks}`, sub: 'Flasks fully heal once per run each (press H in the field).', right: () => (fc === Infinity ? 'MAX' : fc + ' SCRAP'), disabled: fc === Infinity || s.scrap < fc, action: () => { s.scrap -= fc; s.flasks++; g.persist(); audio.play('heal'); this.medbayMenu(); } },
      { label: 'Ash Core Analysis', sub: 'Review recovered memories', action: () => this.textScreen('ASH CORE: MEMORY LOG', s.lore.length ? s.lore.flatMap((id) => { const e = Object.values(LORE).flat().find((l) => l.id === id); return e ? [e.title] : []; }) : ['No foreign memories catalogued yet.', 'Find colony terminals on the surface.'], () => this.medbayMenu()) },
      { label: 'Talk', action: () => this.dialogue('iru', 'idle') },
      { label: 'Leave', action: () => this.close() },
    ] });
  }
  questMenu() {
    const s = this.g.save; const lines = [];
    for (const q of QUESTS) { const done = q.done(s); lines.push((done ? '[X] ' : '[ ] ') + q.name); lines.push('    ' + q.desc + (done ? '' : '  (' + q.progress(s) + ')')); }
    lines.push('', 'Crew aboard: ' + (['Venn', 'Hollis', 'Juno-7', 'Iru', 'Pell'].concat(s.crew.map((c) => NPCS[c].name)).join(', ')));
    lines.push(`Runs ${s.stats.runs}  Deaths ${s.stats.deaths}  Machines silenced ${s.stats.kills}  Guardians ${s.stats.bosses}`);
    this.textScreen('CREW LOG', lines, () => this.close());
  }
  vendor() {
    const g = this.g, run = g.run, pl = g.player;
    const offer = (label, sub, cost, fn) => ({ label, sub, right: () => cost + ' ASH', disabled: run.ash < cost, action: () => { run.ash -= cost; fn(); audio.play('coin'); this.vendor(); } });
    this.open({ title: "PELL'S DROP-CACHE", sub: 'Ash spent here is Ash you will not lose.', items: [
      offer('Field Repair', 'Restore 50 HP', 25, () => pl.heal(50)),
      offer('Memory Shard', 'Absorb a random fragment', 60, () => { const o = offerFragments(run.rng, run.mods, 3); if (o.length) setTimeout(() => this.openFragmentChoice(o), 50); }),
      offer('Overclock', '+10% damage this run', 45, () => { run.mods.dmgMul *= 1.1; }),
      offer('Salvage Rights', 'Convert to 30 Scrap (persists)', 30, () => { run.scrapGained += 30; }),
      { label: 'Leave', action: () => this.close() },
    ] });
  }
  buildScreen(back) { this.open({ kind: 'build', title: 'BUILD', items: [{ label: 'Close', action: back || (() => this.close()) }], onBack: back }); }
  deathScreen(victory, abandoned = false) {
    const g = this.g; const r = g.endRun(victory);
    const lines = victory ? ['The guardian is silenced. The gate dims.', ''] : abandoned ? ['You signal the dropship and withdraw.', ''] : ['The Ash Core gutters. The dropship recovers your body.', ''];
    lines.push(`Rooms cleared   ${r.rooms}`, `Machines        ${r.kills}`, `Time            ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`, '');
    lines.push('KEPT:', `  +${r.scrap} Scrap   +${r.cores} Cores   ${r.found} weapon(s)   memories`, 'LOST:', `  ${Math.floor(g.run.ash)} Ash   ${r.fragments} Fragments`);
    const planet = g.run.planet; this.open({ kind: 'death', victory, title: victory ? 'EXPEDITION COMPLETE' : abandoned ? 'EXTRACTED' : 'ROOK HAS FALLEN', lines, back: false, items: [{ label: 'Return to The Last Ember', action: () => { this.menu = null; this.fadeTo(() => g.enterHub(true)); } }, { label: 'Redeploy to ' + PLANETS[planet].name + ' (new seed)', action: () => { this.menu = null; audio.play('warp'); this.fadeTo(() => g.startRun(planet)); } }] });
  }
  // ---------------------------------------------------------- drawing
  draw() {
    const x = this.x, g = this.g; x.clearRect(0, 0, W, H);
    if (g.mode === 'title') { this.drawTitle(); this.drawMenu(); this.drawFade(); this.drawCursor(); return; }
    if (g.level && g.player) { this.drawWorldText(); this.drawHUD(); }
    for (const [i, b] of this.banners.entries()) this.drawBanner(b, i);
    this.drawToasts(); this.drawLoot();
    if (this.area && g.mode === 'hub') { this.area.t += 1 / 60; const a = Math.min(1, this.area.t * 3, (3 - this.area.t) * 2); if (a > 0) { this.x.globalAlpha = a; font.draw(this.x, this.area.name, W / 2, 16, UI.ink, 1, 'center'); this.x.fillStyle = UI.orange; this.x.fillRect(W / 2 - 20, 26, 40, 1); font.draw(this.x, 'THE LAST EMBER', W / 2, 30, UI.faint, 1, 'center'); this.x.globalAlpha = 1; } }
    if (this.minimapOpen && g.mode === 'run' && !this.menu) this.drawMap(true);
    this.drawMenu(); this.drawFade(); this.drawCursor();
  }
  panel(px, py, pw, ph, edge = UI.panelEdge, fill = UI.panel) {
    const x = this.x; x.fillStyle = fill; x.fillRect(px, py, pw, ph); x.fillStyle = edge; x.fillRect(px, py, pw, 1); x.fillRect(px, py + ph - 1, pw, 1); x.fillRect(px, py, 1, ph); x.fillRect(px + pw - 1, py, 1, ph);
    x.fillStyle = '#000'; x.fillRect(px - 1, py - 1, pw + 2, 1); x.fillRect(px - 1, py + ph, pw + 2, 1); x.fillRect(px - 1, py, 1, ph); x.fillRect(px + pw, py, 1, ph);
    // corner notches (ship UI motif)
    x.fillStyle = UI.cyan; x.fillRect(px, py, 4, 1); x.fillRect(px, py, 1, 4); x.fillRect(px + pw - 4, py + ph - 1, 4, 1); x.fillRect(px + pw - 1, py + ph - 4, 1, 4);
  }
  bar(px, py, pw, ph, v, col, back = '#11151c', segs = 0, ghost = null) {
    const x = this.x; x.fillStyle = '#000'; x.fillRect(px - 1, py - 1, pw + 2, ph + 2); x.fillStyle = back; x.fillRect(px, py, pw, ph);
    if (ghost !== null) { x.fillStyle = '#f4f0e8'; x.fillRect(px, py, Math.round(pw * Math.max(0, Math.min(1, ghost))), ph); }
    x.fillStyle = col; x.fillRect(px, py, Math.round(pw * Math.max(0, Math.min(1, v))), ph); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(px, py, Math.round(pw * Math.max(0, Math.min(1, v))), 1);
    if (segs) { x.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 1; i < segs; i++) x.fillRect(px + Math.round(pw * i / segs), py, 1, ph); }
  }
  drawHUD() {
    const g = this.g, x = this.x, pl = g.player, f = font;
    // --- vitals (top-left)
    this.ghostHp = this.ghostHp ?? pl.hp; this.ghostHp = Math.max(pl.hp, this.ghostHp - (this.ghostHp - pl.hp) * 0.04 - 0.1);
    this.panel(8, 8, 150, 40);
    this.drawEmblem(14, 13, pl);
    f.draw(x, 'ROOK', 44, 13, UI.ink); f.draw(x, Math.ceil(pl.hp) + '/' + pl.maxHp, 152, 13, pl.hp < pl.maxHp * 0.3 ? UI.crimson : UI.dim, 1, 'right');
    this.bar(44, 23, 108, 6, pl.hp / pl.maxHp, pl.hp < pl.maxHp * 0.3 && Math.sin(this.t * 10) > 0 ? '#ff4a5a' : '#c22a3c', '#2a0c12', Math.round(pl.maxHp / 20), this.ghostHp / pl.maxHp);
    // ash core gauge + dash pips
    const ashFull = pl.ash >= TUNING.specialCost; this.bar(44, 33, 70, 3, pl.ash / TUNING.ashMax, ashFull ? (Math.sin(this.t * 8) > 0 ? '#ffd36a' : '#ff9a3c') : '#d9822b', '#1c1008');
    f.draw(x, ashFull ? 'PULSE' : 'ASH', 120, 31, ashFull ? UI.orange : UI.faint);
    for (let i = 0; i < TUNING.dashCharges; i++) { const full = i < pl.dashCharges; const px = 44 + i * 9; x.fillStyle = '#000'; x.fillRect(px - 1, 39, 8, 5); x.fillStyle = full ? UI.cyan : '#163040'; x.fillRect(px, 40, 6, 3); if (!full && i === pl.dashCharges) { x.fillStyle = '#2a6a80'; x.fillRect(px, 40, Math.round(6 * pl.dashRe / TUNING.dashRecharge), 3); } }
    if (g.run) { f.draw(x, 'FLASK ' + g.run.flasks, 152, 39, g.run.flasks ? UI.green : UI.faint, 1, 'right'); }
    // --- weapon panel (bottom-right)
    const w = pl.weapon; if (w) {
      const st = pl.stats, wx = W - 168, wy = H - 44; this.panel(wx, wy, 160, 36);
      f.draw(x, WEAPONS[w.kind].name + (w.level ? ' +' + w.level : ''), wx + 8, wy + 6, UI.rarity[w.rarity]);
      f.draw(x, RARITY[w.rarity], wx + 152, wy + 6, UI.faint, 1, 'right');
      const heatCol = pl.overheated > 0 ? (Math.sin(this.t * 20) > 0 ? '#ff4a2a' : '#ff9a3c') : pl.heat > 0.7 ? '#ff9a3c' : '#5ce6ff';
      this.bar(wx + 8, wy + 18, 100, 4, pl.heat, heatCol, '#0c1820', 10);
      f.draw(x, pl.overheated > 0 ? 'VENTING' : 'HEAT', wx + 112, wy + 16, pl.overheated > 0 ? UI.orange : UI.faint);
      if (pl.charging) this.bar(wx + 8, wy + 27, 100, 3, pl.charge, pl.charge >= 1 ? '#ffffff' : '#ffd36a', '#1c1808');
      else f.draw(x, 'RMB ' + ({ carbine: 'RAIL', scatter: 'SLUG', lance: 'MINE', repeater: 'VENT' }[w.kind]), wx + 8, wy + 26, UI.faint);
      const o = pl.loadout[1 - pl.slot]; if (o) f.draw(x, 'TAB ' + WEAPONS[o.kind].name.split(' ')[1], wx + 152, wy + 26, UI.faint, 1, 'right');
    }
    // --- run info (top-right) + minimap
    if (g.run) { if (!(g.boss && !g.boss.dead)) this.drawMap(false); const cy0 = g.boss && !g.boss.dead ? 8 : 80; this.panel(W - 96, cy0, 88, 26); f.draw(x, Math.floor(g.run.ash) + ' ASH', W - 14, cy0 + 5, UI.orange, 1, 'right'); f.draw(x, g.run.scrapGained + ' SCRAP', W - 14, cy0 + 15, UI.ink, 1, 'right');
      const fr = g.run.mods.fragments; fr.forEach((fg, i) => { const ex = 10 + i * 9, ey = 54; x.fillStyle = '#000'; x.fillRect(ex - 1, ey - 1, 8, 8); x.fillStyle = ECHOES[fg.echo].col; x.fillRect(ex, ey, 6, 6); if (fg.rarity) { x.fillStyle = '#fff'; x.fillRect(ex + 2, ey + 2, 2, 2); } }); }
    if (g.mode === 'hub') { this.panel(W - 120, 8, 112, 30); f.draw(x, 'SCRAP ' + g.save.scrap, W - 14, 13, UI.ink, 1, 'right'); f.draw(x, 'CORES ' + g.save.cores, W - 14, 24, UI.orange, 1, 'right'); }
    if (g.mode === 'lab') { this.panel(8, 54, 150, 22, UI.panelEdge, 'rgba(6,10,18,0.6)'); f.draw(x, 'DPS ' + Math.round(g.labDps || 0), 14, 58, UI.orange); f.draw(x, 'INVULN ' + (g.godMode ? 'ON' : 'OFF'), 152, 58, UI.dim, 1, 'right'); f.draw(x, 'TRAINING DECK', 14, 67, UI.faint); }
    // --- boss bar
    const b = g.boss; if (b && !b.dead) { const bw = 270, bx0 = Math.round((W - bw) / 2) - 40, by = H - 38; const intro = Math.min(1, this.bossT / 1.2); x.fillStyle = 'rgba(4,6,12,0.72)'; x.fillRect(bx0 - 8, by - 4, bw + 16, 34);
      f.draw(x, this.bossName, bx0, by, UI.ink, 1, 'left'); f.draw(x, this.bossTitle, bx0, by + 22, '#a0aab8', 1, 'left');
      this.bar(bx0, by + 13, bw * intro, 6, b.hp / b.maxHp, b.invulnerable ? '#888' : (Math.sin(this.t * 30) > 0 && b.flash > 0.3 ? '#ffd8a0' : '#e8762a'), '#201008', 10); x.fillStyle = '#ffd36a'; x.fillRect(bx0 + Math.round(bw * 0.55), by + 11, 1, 10);
      if (b.phasing) f.draw(x, 'PHASE-SHIFTING', bx0 + bw, by, Math.sin(this.t * 12) > 0 ? UI.violet : UI.ink, 1, 'right');
      if (b.phase === 2) f.draw(x, 'PHASE II', bx0 + bw, by + 22, UI.orange, 1, 'right'); }
    // --- offscreen enemy indicators (edge chevrons)
    if (g.mode === 'run' || g.mode === 'lab') for (const e of g.enemies) { if (e.dead) continue; const s = g.iso.toScreen(new THREE.Vector3(e.pos.x, 0.8, e.pos.z)); if (s.x > 0 && s.x < W && s.y > 0 && s.y < H) continue;
      const cx = W / 2, cy = H / 2, dx = s.x - cx, dy = s.y - cy, k = Math.min((W / 2 - 14) / Math.abs(dx || 1e-3), (H / 2 - 14) / Math.abs(dy || 1e-3)); const ex = cx + dx * k, ey = cy + dy * k; const a = Math.atan2(dy, dx);
      x.fillStyle = '#000'; x.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 5, 5); x.fillStyle = e.boss ? UI.orange : e.elite ? UI.gold : '#ff6a3a'; x.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 3, 3); x.fillRect(Math.round(ex + Math.cos(a) * 3), Math.round(ey + Math.sin(a) * 3), 1, 1); }
    // --- interaction prompt
    const it = g.nearInteract; if (it && !this.menu) { const s = g.iso.toScreen(new THREE.Vector3(it.x, 2.2, it.z)); const label = it.label || it.kind; const tw = f.width(label) + 24; const px = Math.round(Math.max(4, Math.min(W - tw - 4, s.x - tw / 2))), py = Math.round(s.y - 14 + Math.sin(this.t * 4));
      this.panel(px, py, tw, 13); x.fillStyle = UI.cyan; x.fillRect(px + 3, py + 3, 8, 7); f.draw(x, 'E', px + 5, py + 3, '#000', 1, 'left', null); f.draw(x, label, px + 15, py + 3, UI.ink); }
    // weapon pickup hint
    for (const p of g.pickups) if (p.kind === 'weapon' && Math.hypot(p.x - pl.pos.x, p.z - pl.pos.z) < 1.2) { const s = g.iso.toScreen(new THREE.Vector3(p.x, 1.4, p.z)); this.drawItemCard(p.item, Math.round(s.x - 80), Math.round(s.y - 74), pl.weapon); }
    if (this.dropIn > 0) { x.fillStyle = `rgba(0,0,0,${Math.min(1, this.dropIn)})`; x.fillRect(0, 0, W, H); }
    // low hp vignette text
    if (pl.dead) { this.deadAt = this.deadAt || performance.now(); this.deadT = (performance.now() - this.deadAt) / 1000; f.draw(x, 'SIGNAL LOST', W / 2, H / 2 - 20, UI.crimson, 2, 'center'); if (this.deadT > 2.2 && !this.menu && g.mode === 'run') this.deathScreen(false); } else { this.deadT = 0; this.deadAt = 0; }
  }
  drawEmblem(px, py, pl) { // little hooded portrait
    const x = this.x; x.fillStyle = '#000'; x.fillRect(px - 1, py - 1, 26, 30); x.fillStyle = '#0c1018'; x.fillRect(px, py, 24, 28);
    x.fillStyle = '#5e1219'; x.fillRect(px + 5, py + 4, 14, 18); x.fillStyle = '#9a1f2b'; x.fillRect(px + 6, py + 3, 12, 16); x.fillRect(px + 9, py + 1, 6, 3);
    x.fillStyle = '#030304'; x.fillRect(px + 8, py + 8, 8, 9); x.fillStyle = pl.hp < pl.maxHp * 0.3 ? '#ff4a5a' : '#5ce6ff'; x.fillRect(px + 9, py + 11, 6, 1);
    x.fillStyle = '#d8d2c4'; x.fillRect(px + 3, py + 20, 6, 4); x.fillRect(px + 15, py + 20, 6, 4); x.fillStyle = '#2a2e36'; x.fillRect(px + 8, py + 20, 8, 7);
    const k = 0.6 + Math.sin(this.t * 5) * 0.4; x.fillStyle = `rgb(255,${Math.round(120 + 60 * k)},40)`; x.fillRect(px + 11, py + 22, 2, 2);
  }
  drawItemCard(item, px, py, cmp) {
    const x = this.x, f = font, wd = WEAPONS[item.kind]; const ph = 50 + item.mods.length * 9; py -= item.mods.length * 9; this.panel(px, py, 160, ph, UI.rarity[item.rarity]);
    f.draw(x, RARITY[item.rarity].toUpperCase(), px + 6, py + 5, UI.rarity[item.rarity]); f.draw(x, wd.name, px + 6, py + 15, UI.ink);
    const dps = weaponDPS(item), cd = cmp ? weaponDPS(cmp) : 0; f.draw(x, dps + ' DPS', px + 6, py + 26, UI.dim);
    if (cmp) { const d = dps - cd; f.draw(x, (d >= 0 ? '+' : '') + d + (d >= 0 ? ' ^' : ' v'), px + 154, py + 26, d >= 0 ? UI.green : UI.crimson, 1, 'right'); }
    item.mods.forEach((m, i) => f.draw(x, '+ ' + modText(m), px + 6, py + 37 + i * 9, UI.cyan));
    f.draw(x, 'E EQUIP (KEPT ON DEATH)', px + 6, py + ph - 10, UI.faint);
  }
  hudRects() { const g = this.g, r = [[8, 8, 150, 50], [W - 168, H - 44, 160, 36]]; if (g.run) { if (!(g.boss && !g.boss.dead)) r.push([W - 120, 8, 112, 66]); r.push([W - 96, g.boss && !g.boss.dead ? 8 : 80, 88, 26]); } if (g.boss && !g.boss.dead) r.push([W / 2 - 183, H - 42, 286, 36]); if (g.mode === 'lab') r.push([8, 54, 150, 22]); return r; }
  drawWorldText() {
    const g = this.g, x = this.x; const v = new THREE.Vector3();
    // --- label layout: target-anchored stacks above the HP bar, then greedy vertical de-overlap ---
    const labels = [];
    for (const t of g.texts) {
      const a = 1 - Math.max(0, (t.t - t.life * 0.6) / (t.life * 0.4)); if (a <= 0) continue;
      const sc = t.big ? 2 : 1; const txt = t.txt + (t.crit && t.kind === 'num' ? '!' : ''); const w = font.width(txt, sc), h = 7 * sc + 2;
      let sx, sy;
      if (t.target) { const e = t.target; v.set(e.pos.x, 1.2 + e.hover + e.radius * 1.2, e.pos.z); const p = g.iso.toScreen(v); const rise = Math.min(1, t.t / 0.25) * 6;
        const stack = g.texts.filter((o) => o.target === e && o.t < o.life); const slot = t.kind === 'status' ? 0 : 1 + stack.filter((o) => o.kind === 'num').indexOf(t);
        sx = p.x + (t.jx || 0) + (e.boss ? e.radius * 30 : 0); sy = p.y - 12 - slot * 10 - rise; }
      else { v.set(t.x, t.y, t.z); const p = g.iso.toScreen(v); sx = p.x; sy = p.y; }
      labels.push({ t, txt, sc, a, w, h, x: Math.round(sx - w / 2), y: Math.round(sy) });
    }
    labels.sort((p, q) => q.y - p.y); const placed = [];
    for (const L of labels) { for (let guard = 0; guard < 12; guard++) { const hit = placed.find((P) => L.x < P.x + P.w + 2 && L.x + L.w + 2 > P.x && L.y < P.y + P.h && L.y + L.h > P.y); if (!hit) break; L.y = hit.y - L.h; }
      for (const [rx, ry, rw, rh] of this.hudRects()) if (L.x + L.w > rx - 4 && L.x < rx + rw + 4 && L.y + L.h > ry - 2 && L.y < ry + rh + 2) L.y = ry + rh + 4;
      placed.push(L); const al = L.a > 0.35 ? 1 : L.a / 0.35; x.globalAlpha = al; // full alpha until the final fade
      x.fillStyle = '#05060c'; for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) font.draw(x, L.txt, L.x + ox, L.y + oy, '#05060c', L.sc, 'left', null); // 1px dark outline
      font.draw(x, L.txt, L.x, L.y, L.t.col, L.sc, 'left', null); x.globalAlpha = 1; }
    // enemy health pips for damaged enemies
    for (const e of g.enemies) { if (e.dead || e.boss || e.hp >= e.maxHp) continue; v.set(e.pos.x, 1.2 + e.hover + e.radius * 1.2, e.pos.z); const s = g.iso.toScreen(v); const w = Math.round(14 + e.radius * 14); this.bar(Math.round(s.x - w / 2), Math.round(s.y - 6), w, 2, e.hp / e.maxHp, e.elite ? '#ffd36a' : '#ff4a2a', '#200808');
      let sx = Math.round(s.x - w / 2); for (const k of Object.keys(e.status)) { x.fillStyle = { burn: '#ff9a3c', shock: '#5ce6ff', corrode: '#7cf2a0', chill: '#c0f0ff' }[k]; x.fillRect(sx, Math.round(s.y - 11), 3, 3); sx += 4; } }
  }
  drawMap(big) {
    const g = this.g, x = this.x, run = g.run, d = run.d; const sc = big ? 0.18 * 2.4 : 0.14; const mw = big ? 360 : 112, mh = big ? 260 : 66;
    const ox = big ? (W - mw) / 2 : W - mw - 8, oy = big ? (H - mh) / 2 : 8; if (big) this.panel(ox, oy, mw, mh); else this.panel(ox, oy, mw, mh, UI.panelEdge, 'rgba(6,10,18,0.55)');
    const cx = ox + mw / 2 - g.player.pos.x * sc * (big ? 0 : 1) - (big ? d.W * sc / 2 : 0), cy = oy + mh / 2 - g.player.pos.z * sc * (big ? 0 : 1) - (big ? d.H * sc / 2 : 0);
    // iso-rotated map would confuse direction; we draw a screen-aligned diamond projection instead
    const P = (wx, wz) => { const rx = (wx - wz) * 0.7071, rz = (wx + wz) * 0.7071 * 0.5; const px = (g.player.pos.x - g.player.pos.z) * 0.7071, pz = (g.player.pos.x + g.player.pos.z) * 0.7071 * 0.5;
      if (big) { const mx = (d.W - 0) * 0.7071 * 0.5, mz = (d.W + d.H) * 0.7071 * 0.25; return [ox + mw / 2 + (rx - (d.W - d.H) * 0.35355) * sc, oy + mh / 2 + (rz - mz) * sc]; } return [ox + mw / 2 + (rx - px) * sc * 1.6, oy + mh / 2 + (rz - pz) * sc * 1.6]; };
    x.save(); x.beginPath(); x.rect(ox + 1, oy + 1, mw - 2, mh - 2); x.clip();
    for (const b of d.bridges) { const ra = d.rooms[b.a], rb = d.rooms[b.b]; if (!run.rooms[b.a].visited && !run.rooms[b.b].visited) continue; const [ax, ay] = P(ra.cx, ra.cz), [bx2, by] = P(rb.cx, rb.cz); x.strokeStyle = '#2a3a4c'; x.lineWidth = 1; x.beginPath(); x.moveTo(Math.round(ax) + 0.5, Math.round(ay) + 0.5); x.lineTo(Math.round(bx2) + 0.5, Math.round(by) + 0.5); x.stroke(); }
    for (const r of d.rooms) { const rs = run.rooms[r.id]; const adj = r.links.some((o) => run.rooms[o.id].visited); if (!rs.visited && !adj) continue;
      const pts = [P(r.x, r.z), P(r.x + r.w, r.z), P(r.x + r.w, r.z + r.h), P(r.x, r.z + r.h)]; x.fillStyle = r.id === run.current ? '#3c6a80' : rs.visited ? '#263a4c' : '#121a24'; x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.fill();
      x.strokeStyle = rs.active ? '#d8344a' : rs.visited ? '#3c5468' : '#1e2a36'; x.stroke();
      const icon = { boss: ['#d8344a', 'X'], shop: ['#ffd36a', '$'], rest: ['#7cf2a0', '+'], treasure: ['#ffd36a', '*'], secret: ['#b48cff', '?'], event: ['#5ce6ff', '!'], elite: ['#ff9a3c', '#'], start: ['#5ce6ff', '^'] }[r.type];
      if (icon && (rs.visited || adj || r.type === 'boss')) { const [px, py] = P(r.cx, r.cz); font.draw(x, icon[1], px, py - 3, icon[0], 1, 'center'); } }
    const [ppx, ppy] = P(g.player.pos.x, g.player.pos.z); x.fillStyle = '#fff'; x.fillRect(Math.round(ppx) - 1, Math.round(ppy) - 1, 3, 3); x.fillStyle = UI.crimson; x.fillRect(Math.round(ppx), Math.round(ppy), 1, 1);
    x.restore(); if (big) font.draw(x, 'M CLOSE MAP', ox + mw - 6, oy + mh - 11, UI.faint, 1, 'right');
  }
  drawBanner(b, i) {
    const x = this.x, u = b.t / b.dur; const a = Math.min(1, b.t * 4, (b.dur - b.t) * 3); x.globalAlpha = a;
    const y = 96 + i * 34; const ww = Math.min(1, b.t * 3) * 260; x.fillStyle = 'rgba(4,6,12,0.75)'; x.fillRect(W / 2 - ww / 2, y - 6, ww, b.sub ? 34 : 22);
    x.fillStyle = UI.crimson; x.fillRect(W / 2 - ww / 2, y - 6, ww, 1); x.fillStyle = UI.cyan; x.fillRect(W / 2 - ww / 2, y + (b.sub ? 27 : 15), ww, 1);
    font.draw(x, b.title, W / 2, y, UI.ink, 1, 'center'); if (b.sub) font.draw(x, b.sub, W / 2, y + 14, UI.dim, 1, 'center'); x.globalAlpha = 1;
  }
  drawToasts() { const x = this.x; this.toasts.forEach((t, i) => { const a = Math.min(1, t.t * 5, (4 - t.t) * 2); x.globalAlpha = a; const sc = this.g.save.settings.textScale > 1 ? 2 : 1; const w = font.width(t.msg, sc) + 12; const y = H - 64 - i * (sc * 7 + 8); this.panel(8, y, w, sc * 7 + 6); font.draw(x, t.msg, 14, y + 3, t.col, sc); x.globalAlpha = 1; }); }
  drawLoot() { const l = this.lootPopup; if (!l) return; l.t += 1 / 60; if (l.t > 3) { this.lootPopup = null; return; } const x = this.x; x.globalAlpha = Math.min(1, (3 - l.t) * 2); font.draw(x, 'ACQUIRED: ' + RARITY[l.item.rarity] + ' ' + WEAPONS[l.item.kind].name, W / 2, 150, UI.rarity[l.item.rarity], 1, 'center'); font.draw(x, 'Equipped now. Kept in the Armory after the run.', W / 2, 160, UI.dim, 1, 'center'); x.globalAlpha = 1; }
  drawFade() { if (this.fade > 0) { this.x.fillStyle = `rgba(2,3,8,${this.fade})`; this.x.fillRect(0, 0, W, H); } }
  drawCursor() {
    const g = this.g; if (g.input.usingPad && !this.menu && g.mode !== 'title') return; const m = this.mouseL(); const x = this.x; const cx = Math.round(m.x), cy = Math.round(m.y);
    const inMenu = !!this.menu || g.mode === 'title'; const col = inMenu ? UI.ink : g.player?.charging ? (g.player.charge >= 1 ? '#ffffff' : UI.gold) : UI.cyan;
    x.fillStyle = '#000'; for (const [dx, dy, w, h] of [[-6, -1, 4, 3], [3, -1, 4, 3], [-1, -6, 3, 4], [-1, 3, 3, 4]]) x.fillRect(cx + dx, cy + dy, w, h);
    x.fillStyle = col; for (const [dx, dy, w, h] of [[-5, 0, 3, 1], [3, 0, 3, 1], [0, -5, 1, 3], [0, 3, 1, 3]]) x.fillRect(cx + dx, cy + dy, w, h); x.fillRect(cx, cy, 1, 1);
    const pl = g.player; if (!inMenu && pl && (pl.heat > 0.05 || pl.overheated > 0)) { const n = 24, lit = Math.round(pl.heat * n), OH = pl.overheatTotal || 1.8, el = pl.overheated > 0 ? OH - pl.overheated : 0;
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2; const px2 = Math.round(cx + Math.cos(a) * 10), py2 = Math.round(cy + Math.sin(a) * 10); const f0 = i / n * OH;
        if (pl.overheated > 0) x.fillStyle = f0 >= 0.55 && f0 < 0.85 ? '#5ce6ff' : f0 < el ? '#ff4a2a' : '#3a1208'; else x.fillStyle = i < lit ? (pl.heat > 0.7 ? '#ff9a3c' : '#5ce6ff') : 'rgba(0,0,0,0.5)'; x.fillRect(px2, py2, 1, 1); }
      if (pl.overheated > 0) { const a = -Math.PI / 2 + el / OH * Math.PI * 2; x.fillStyle = '#ffffff'; x.fillRect(Math.round(cx + Math.cos(a) * 10) - 1, Math.round(cy + Math.sin(a) * 10) - 1, 3, 3); if (!pl.ventTried) { const vt = g.input.usingPad ? 'L3 VENT' : 'R VENT'; for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) font.draw(x, vt, cx + ox, cy + 14 + oy, '#05060c', 1, 'center'); /* 1px dark outline, like damage labels */ font.draw(x, vt, cx, cy + 14, pl.ventWindow ? UI.cyan : '#c8ccd8', 1, 'center'); } } }
  }
  drawTitle() {
    const x = this.x, t = this.t; const f = font;
    const g1 = x.createLinearGradient(0, 0, 0, H); g1.addColorStop(0, 'rgba(2,3,9,0.2)'); g1.addColorStop(1, 'rgba(2,3,9,0.85)'); x.fillStyle = g1; x.fillRect(0, 0, W, H);
    f.draw(x, 'ASH CIRCUIT', W / 2, 70, UI.ink, 4, 'center', '#5e1219');
    x.fillStyle = UI.crimson; x.fillRect(W / 2 - 120, 106, 240, 1); x.fillStyle = UI.orange; x.fillRect(W / 2 - 2, 104, 4, 5);
    f.draw(x, 'A SALVAGE HUNTER WHO CAN HEAR DEAD MACHINES', W / 2, 114, UI.dim, 1, 'center');
    f.draw(x, 'v0.1  original work  all assets procedurally generated', W / 2, H - 12, UI.faint, 1, 'center');
  }
  drawMenu() {
    const m = this.menu; if (!m) return; const x = this.x, f = font;
    if (m.kind === 'fragments') return this.drawFragments(m);
    if (m.kind === 'dialogue') return this.drawDialogue(m);
    if (m.kind === 'build') return this.drawBuild(m);
    if (m.kind !== 'title') { x.fillStyle = 'rgba(2,3,8,0.6)'; x.fillRect(0, 0, W, H); }
    const items = m.items || []; const pw = m.kind === 'title' ? 180 : m.kind === 'planets' || m.kind === 'armory' || m.kind === 'forge' ? 300 : 280;
    const textLines = m.lines ? m.lines.length : 0; const rowH = 13; const maxRows = 16; const ph = Math.min(H - 20, 34 + (m.sub ? 14 : 0) + textLines * 10 + Math.min(items.length, maxRows) * rowH + 8);
    const px = m.kind === 'title' ? (W - pw) / 2 : m.kind === 'planets' || m.kind === 'armory' || m.kind === 'forge' ? 20 : (W - pw) / 2, py = m.kind === 'title' ? 150 : Math.round((H - ph) / 2);
    if (m.kind !== 'title') { this.panel(px, py, pw, ph); f.draw(x, m.title || '', px + 10, py + 9, m.victory === false ? UI.crimson : UI.ink); x.fillStyle = UI.panelEdge; x.fillRect(px + 10, py + 20, pw - 20, 1); }
    let y = py + (m.kind === 'title' ? 0 : 26);
    if (m.sub) { const sl = f.wrap(m.sub, pw - 20); sl.forEach((l, i) => f.draw(x, l, px + 10, y + i * 9, UI.dim)); y += sl.length * 9 + 4; }
    if (m.lines) { for (const l of m.lines) { f.draw(x, l, px + 10, y, l.startsWith('KEPT') ? UI.green : l.startsWith('LOST') ? UI.crimson : UI.ink); y += 10; } y += 4; }
    if (m.sel >= m.scroll + maxRows) m.scroll = m.sel - maxRows + 1; if (m.sel < m.scroll) m.scroll = m.sel;
    const rows = []; items.slice(m.scroll, m.scroll + maxRows).forEach((it, k) => { const i = k + m.scroll; const sel = i === m.sel; rows.push([px, y, pw, rowH, i]);
      if (sel) { x.fillStyle = m.kind === 'title' ? 'rgba(154,31,43,0.55)' : 'rgba(92,230,255,0.12)'; x.fillRect(px + 4, y - 2, pw - 8, rowH - 1); x.fillStyle = UI.crimson; x.fillRect(px + 4, y - 2, 2, rowH - 1); }
      const col = it.disabled ? UI.faint : sel ? '#ffffff' : UI.ink; f.draw(x, it.label, m.kind === 'title' ? W / 2 : px + 12, y + 1, col, 1, m.kind === 'title' ? 'center' : 'left');
      if (it.right) f.draw(x, it.right(), px + pw - 10, y + 1, it.disabled ? UI.faint : UI.cyan, 1, 'right'); y += rowH; });
    m.hit = (mx, my) => { for (const [rx, ry, rw, rh, i] of rows) if (mx >= rx && mx < rx + rw && my >= ry - 2 && my < ry + rh - 2) return i; return -1; };
    // detail pane
    const it = items[m.sel]; if (!it) return;
    if (m.kind === 'planets' && it.planet) this.drawPlanetDetail(it.planet, px + pw + 12, 20);
    else if (it.weapon) this.drawWeaponDetail(it.weapon, px + pw + 12, 40, it.compare);
    else if (it.sub && m.kind !== 'title') { const sl = f.wrap(it.sub, pw - 20); const by = py + ph + 6; this.panel(px, by, pw, sl.length * 9 + 8); sl.forEach((l, i) => f.draw(x, l, px + 8, by + 4 + i * 9, UI.dim)); }
  }
  drawPlanetDetail(k, px, py) {
    const x = this.x, f = font, P = PLANETS[k], ps = this.g.save.planets[k]; const pw = W - px - 20; this.panel(px, py, pw, 220);
    // orbital view: dithered pixel planet
    const cx = px + pw / 2, cy = py + 80, R = 50; const A = '#' + P.planetA.toString(16).padStart(6, '0'), B = '#' + P.planetB.toString(16).padStart(6, '0');
    for (let yy = -R; yy <= R; yy++) for (let xx = -R; xx <= R; xx++) { const d = Math.hypot(xx, yy) / R; if (d > 1) continue; const lit = (-xx * 0.6 - yy * 0.5) / R + 0.5; const band = Math.sin((yy + Math.sin(xx * 0.1 + this.t * 0.3) * 6) * 0.25) > 0.3; let v = lit + (band ? 0.15 : 0) + (((xx + yy) & 1) ? 0.06 : 0);
      x.fillStyle = !ps.unlocked ? (v > 0.6 ? '#2a3038' : '#14181e') : d > 0.93 ? B : v > 0.75 ? B : v > 0.45 ? A : '#0a0608'; x.fillRect(cx + xx, cy + yy, 1, 1); }
    const oa = this.t * 0.8; x.fillStyle = UI.ink; x.fillRect(Math.round(cx + Math.cos(oa) * 66), Math.round(cy + Math.sin(oa) * 16), 2, 2);
    f.draw(x, P.name.toUpperCase(), px + 10, py + 142, UI.ink); f.draw(x, P.sub, px + 10, py + 152, UI.dim);
    f.wrap(ps.unlocked ? P.signal : 'Signal unreachable', pw - 20).forEach((l, i) => f.draw(x, l, px + 10, py + 166 + i * 9, UI.orange));
    f.draw(x, 'GUARDIAN: ' + (ps.cleared ? 'SILENCED' : ps.unlocked ? 'ACTIVE' : '???'), px + 10, py + 196, ps.cleared ? UI.green : UI.crimson);
    f.draw(x, 'BEST ' + ps.best + ' ROOMS', px + pw - 10, py + 196, UI.faint, 1, 'right');
  }
  drawWeaponDetail(w, px, py, cmp) {
    const x = this.x, f = font, s = weaponStats(w), wd = WEAPONS[w.kind]; const pw = W - px - 20; this.panel(px, py, pw, 150, UI.rarity[w.rarity]);
    f.draw(x, RARITY[w.rarity] + ' ' + wd.name + ' +' + w.level, px + 8, py + 8, UI.rarity[w.rarity]); f.wrap(wd.desc, pw - 16).forEach((l, i) => f.draw(x, l, px + 8, py + 20 + i * 9, UI.dim));
    const rows = [['DPS', weaponDPS(w), cmp ? weaponDPS(cmp) : null], ['DAMAGE', Math.round(s.dmg * s.dmgMul), cmp ? Math.round(weaponStats(cmp).dmg * weaponStats(cmp).dmgMul) : null], ['CRIT', Math.round(s.crit * 100) + '%', null], ['HEAVY', Math.round(s.heavyDmg * s.dmgMul), null]];
    rows.forEach(([k, v, c], i) => { const yy = py + 52 + i * 10; f.draw(x, k, px + 8, yy, UI.faint); f.draw(x, String(v), px + 80, yy, UI.ink); if (c !== null && c !== undefined && cmp !== w) { const d = v - c; f.draw(x, (d >= 0 ? '+' : '') + d, px + 120, yy, d > 0 ? UI.green : d < 0 ? UI.crimson : UI.faint); } });
    w.mods.forEach((m, i) => f.draw(x, '+ ' + modText(m), px + 8, py + 96 + i * 10, UI.cyan));
  }
  drawFragments(m) {
    const x = this.x, f = font; x.fillStyle = 'rgba(2,3,8,0.72)'; x.fillRect(0, 0, W, H);
    f.draw(x, 'ABSORB A MEMORY', W / 2, 40, UI.ink, 2, 'center'); f.draw(x, 'The machine\'s last thoughts reach for your core. Choose one.', W / 2, 60, UI.dim, 1, 'center');
    const n = m.offers.length, cw = 168, gap = 14, tot = n * cw + (n - 1) * gap, x0 = (W - tot) / 2; const rects = [];
    m.offers.forEach((o, i) => { const sel = i === m.sel; const cx = x0 + i * (cw + gap), cy = 84 - (sel ? 4 : 0); const E = ECHOES[o.echo]; rects.push([cx, cy, cw, 200]);
      this.panel(cx, cy, cw, 200, sel ? E.col : UI.panelEdge); x.fillStyle = E.col; x.globalAlpha = sel ? 0.25 : 0.1; x.fillRect(cx + 1, cy + 1, cw - 2, 40); x.globalAlpha = 1;
      // echo sigil
      const sx = cx + cw / 2, sy = cy + 22; x.fillStyle = '#000'; x.fillRect(sx - 9, sy - 9, 18, 18); x.fillStyle = E.col; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + this.t * (sel ? 1.5 : 0.3); x.fillRect(Math.round(sx + Math.cos(a) * 6) - 1, Math.round(sy + Math.sin(a) * 6) - 1, 3, 3); } x.fillRect(sx - 2, sy - 2, 4, 4);
      f.draw(x, E.name.toUpperCase(), cx + cw / 2, cy + 46, E.col, 1, 'center'); f.draw(x, o.name, cx + cw / 2, cy + 60, '#ffffff', 1, 'center');
      f.draw(x, ['COMMON', 'RARE', 'EPIC'][o.rarity] + (o.duo ? ' DUO' : ''), cx + cw / 2, cy + 72, [UI.dim, UI.cyan, UI.violet][o.rarity], 1, 'center');
      f.wrap(o.text, cw - 16).forEach((l, k) => f.draw(x, l, cx + 8, cy + 90 + k * 10, UI.ink));
      if (o.rarity) f.draw(x, 'x' + RARITY_MUL[o.rarity] + ' potency (rarity)', cx + 8, cy + 130, UI.cyan);
      x.fillStyle = UI.panelEdge; x.fillRect(cx + 8, cy + 146, cw - 16, 1);
      f.wrap('"' + o.mem + '"', cw - 16).forEach((l, k) => f.draw(x, l, cx + 8, cy + 154 + k * 10, UI.faint)); });
    m.hit = (mx, my) => { for (const [i, [rx, ry, rw, rh]] of rects.entries()) if (mx >= rx && mx < rx + rw && my >= ry && my < ry + rh) return i; return -1; };
    f.draw(x, '< A  D >   E / ENTER / CLICK TO ABSORB', W / 2, H - 30, this.t - m.openedAt > m.lockT ? UI.faint : '#20262e', 1, 'center');
  }
  drawDialogue(m) {
    const x = this.x, f = font, N = NPCS[m.npc]; const py = H - 92, px = 60, pw = W - 120; this.panel(px, py, pw, 76);
    // portrait
    x.fillStyle = '#000'; x.fillRect(px + 8, py + 8, 44, 60); x.fillStyle = '#0c1018'; x.fillRect(px + 9, py + 9, 42, 58); const c = N.colors; const hx = (n) => '#' + n.toString(16).padStart(6, '0');
    x.fillStyle = hx(c.body); x.fillRect(px + 14, py + 44, 32, 23); x.fillStyle = hx(c.trim); x.fillRect(px + 14, py + 44, 32, 3); x.fillStyle = hx(c.skin); x.fillRect(px + 20, py + 20, 20, 22); if (c.hair) { x.fillStyle = hx(c.hair); x.fillRect(px + 19, py + 16, 22, 7); } if (c.visor) { x.fillStyle = hx(c.visor); x.fillRect(px + 22, py + 28, 16, 3); } else { x.fillStyle = '#1a1010'; x.fillRect(px + 24, py + 29, 3, 2); x.fillRect(px + 33, py + 29, 3, 2); }
    f.draw(x, N.name, px + 60, py + 8, UI.orange); f.draw(x, N.role.toUpperCase(), px + pw - 10, py + 8, UI.faint, 1, 'right');
    const shown = Math.floor((this.t - (m.openT ?? (m.openT = this.t))) * 60); const txt = m.line.slice(0, shown);
    f.wrap(txt, pw - 76).forEach((l, i) => f.draw(x, l, px + 60, py + 22 + i * 10, UI.ink));
    f.draw(x, 'E ' + (m.idx < m.total - 1 ? 'CONTINUE' : 'CLOSE'), px + pw - 10, py + 64, UI.faint, 1, 'right');
    m.hit = () => 0;
  }
  drawBuild(m) {
    const x = this.x, f = font, g = this.g; x.fillStyle = 'rgba(2,3,8,0.75)'; x.fillRect(0, 0, W, H); this.panel(40, 30, W - 80, H - 60); f.draw(x, 'BUILD', 52, 40, UI.ink);
    const fr = g.run?.mods.fragments || []; if (!fr.length) f.draw(x, 'No memories absorbed yet. Clear rooms to absorb fragments.', 52, 60, UI.dim);
    const counts = {}; fr.forEach((fg, i) => { counts[fg.echo] = (counts[fg.echo] || 0) + 1; f.draw(x, fg.name, 60, 60 + i * 11, ECHOES[fg.echo].col); f.draw(x, ['', 'RARE', 'EPIC'][fg.rarity], 220, 60 + i * 11, UI.faint); });
    Object.entries(counts).forEach(([k, n], i) => { f.draw(x, ECHOES[k].name + ' x' + n, W - 60, 60 + i * 11, ECHOES[k].col, 1, 'right'); });
    const pl = g.player; if (pl.weapon) { f.draw(x, 'WEAPON: ' + WEAPONS[pl.weapon.kind].name + '  ' + weaponDPS(pl.weapon) + ' DPS', 52, H - 52, UI.ink); }
    f.draw(x, 'ESC / I CLOSE', W - 52, H - 52, UI.faint, 1, 'right'); m.hit = () => 0;
  }
}
const CREDITS = ['ASH CIRCUIT', '', 'Design, code, art direction: original work', 'All 3D models, textures, pixel font, music and', 'sound effects are generated procedurally at runtime.', '', 'Engine: three.js r170 (MIT)', 'Built with Vite (MIT)', '', 'No third-party art or audio assets are used.'];
