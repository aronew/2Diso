import * as THREE from 'three';
import { cbox, taper } from '../render/geo.js';
import { Enemy, ENEMY_DEFS } from './enemies.js';
import { glow, GRAD, DETAIL } from '../render/materials.js';
// Bosses: learnable attack sequences, phase transitions with invulnerable roar + arena change.
Object.assign(ENEMY_DEFS, {
  sexton: { name: 'SEXTON, THE BELL ENGINE', hp: 1400, speed: 2.2, radius: 1.75, poise: 400, weight: 0.95, dmg: 18, ash: 40, scrap: 60, boss: true },
  archivist: { name: 'THE ARCHIVIST MOTHER', hp: 1700, speed: 3, radius: 1.5, poise: 400, weight: 0.95, dmg: 20, ash: 40, scrap: 80, boss: true, flying: true },
  foundryKing: { name: 'VARGAS, THE FOUNDRY KING', hp: 2100, speed: 3.4, radius: 1.6, poise: 450, weight: 0.95, dmg: 24, ash: 40, scrap: 100, boss: true },
});
/* panel-layout variants so adjacent boss parts don't share one uniform 2x2 grid (textures are module-level, never disposed) */
const BOSS_PANELS = [[2, 2, 0, 0], [1, 2, 0.5, 0], [2, 1, 0, 0.5], [2, 2, 0.5, 0.5], [1, 1, 0, 0]].map(([rx, ry, ox, oy]) => {
  const t = DETAIL.boss.clone(); t.repeat.set(rx, ry); t.offset.set(ox, oy); t.needsUpdate = true; return t; });
let panelIx = 0, lameIx = 0;
/* bright brass/bone parts: long lames along one axis on a softened copy of the boss map (seam contrast ~0.4x) — R17: dense grids on bright cubes read as bricks */
const BOSS_LAMES = (() => { const im = DETAIL.boss.image, d = new Uint8Array(im.data); for (let i = 0; i < d.length; i++) if ((i & 3) !== 3) d[i] = 255 - (255 - d[i]) * 0.4;
  return [[1, 2], [2, 1]].map(([rx, ry]) => { const t = new THREE.DataTexture(d, im.width, im.height); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = DETAIL.boss.colorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return t; }); })();
/* painted cloth folds for the Archivist robe: 2 folds per tile (highlight edge, lit band, mid, dark crease), hem darkens; module-level, never disposed */
const ROBE_FOLDS = (() => { const c = document.createElement('canvas'); c.width = 32; c.height = 32; const q = c.getContext('2d');
  for (let f = 0; f < 2; f++) { const x0 = f * 16; q.fillStyle = '#b8b8c8'; q.fillRect(x0, 0, 16, 32); q.fillStyle = '#e8e8f4'; q.fillRect(x0 + 1, 0, 2, 32); q.fillStyle = '#d4d4e2'; q.fillRect(x0 + 3, 0, 5, 32); q.fillStyle = '#8a8a9e'; q.fillRect(x0 + 11, 0, 3, 32); q.fillStyle = '#5a5a70'; q.fillRect(x0 + 14, 0, 2, 32); }
  q.fillStyle = 'rgba(40,36,60,0.55)'; q.fillRect(0, 26, 32, 6); q.fillStyle = 'rgba(40,36,60,0.3)'; q.fillRect(0, 22, 32, 4);
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(8, 1); return t; })();
const tm = (c) => { const col = new THREE.Color(c), lum = col.r * 0.3 + col.g * 0.59 + col.b * 0.11; /* sRGB-space hex -> linear Color; ~0.25 linear is a mid-bright part */
  return new THREE.MeshToonMaterial({ color: col.multiplyScalar(1.45), gradientMap: GRAD, map: lum > 0.12 ? BOSS_LAMES[lameIx++ % 2] : BOSS_PANELS[panelIx++ % BOSS_PANELS.length] }); };
function bx(p, w, h, d, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(cbox(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; }
function mesh(p, geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; }

export class Boss extends Enemy {
  m(c) { const mm = tm(c); this.mats.push(mm); return mm; } // bosses use the boss detail map (the inherited Enemy.m used the generic plate map)
  constructor(game, type, x, z, opts) { super(game, type, x, z, opts); this.phase = 1; this.queue = []; this.atk = null; this.lastAtk = null; this.boss = true; this.cd = 1.5; this.hover = type === 'archivist' ? 1.6 : 0; }
  build() {
    const r = this.root; const P = (this.parts = {});
    const body = this.m(0x3b3540), dark = this.m(0x1b1a20), plate = this.m(0x9a8a70), brass = this.m(0x8a6a3a);
    if (this.type === 'sexton') {
      this.eyeMat = glow(0xff6a2a, 2); this.coreMat = glow(0xff7a2a, 1.6);
      const b = new THREE.Group(); r.add(b); P.body = b;
      // bell: lathe profile
      const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.55 + Math.pow(t, 2.2) * 1.05 + (t > 0.9 ? 0.12 : 0), 3.2 - t * 2.6)); }
      const bellTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#6e5232'; x.fillRect(0, 0, 64, 32);
        for (let i = 0; i < 260; i++) { const px = Math.random() * 64 | 0, py = Math.random() * 32 | 0; x.fillStyle = ['#5a3e24', '#8a6a40', '#3e2a18', '#3a5a4e'][i % 4]; x.fillRect(px, py, 1, 1 + (i % 3)); }
        for (let i = 0; i < 14; i++) { const px = Math.random() * 64 | 0; x.fillStyle = 'rgba(70,40,20,0.8)'; x.fillRect(px, 0, 1, 6 + Math.random() * 20); x.fillStyle = 'rgba(70,110,90,0.6)'; x.fillRect(px + 1, 4, 1, 4 + Math.random() * 8); }
        x.fillStyle = '#3a2614'; for (const y of [5, 13, 24]) x.fillRect(0, y, 64, 1); x.fillStyle = '#d8b878'; for (const y of [6, 14, 25]) x.fillRect(0, y, 64, 1);
        const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1); return t; })();
      const bellMat = new THREE.MeshToonMaterial({ color: 0xffffff, map: bellTex, gradientMap: GRAD, side: THREE.DoubleSide }); this.mats.push(bellMat);
      const bell = mesh(b, new THREE.LatheGeometry(pts, 12), bellMat, 0, 0, 0);
      for (const [yy, rr] of [[0.75, 1.62], [1.6, 1.25], [2.5, 0.85]]) mesh(b, new THREE.TorusGeometry(rr, 0.06, 4, 16), dark, 0, yy, 0).rotation.x = Math.PI / 2;
      const clap = mesh(b, new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), dark, 0, 1.4, 0); P.clapper = clap;
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; bx(b, 0.07, 0.07, 0.07, glow(0xffa040, 1.8), Math.cos(a) * 1.62, 0.75, Math.sin(a) * 1.62).castShadow = false; } // glowing inscription studs
      mesh(b, new THREE.CylinderGeometry(0.4, 0.55, 0.5, 10), dark, 0, 3.4, 0); mesh(b, new THREE.TorusGeometry(0.35, 0.08, 4, 10), plate, 0, 3.75, 0).rotation.x = Math.PI / 2;
      mesh(b, new THREE.SphereGeometry(0.42, 10, 8), this.coreMat, 0, 0.75, 0).castShadow = false;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; bx(b, 0.12, 2.2, 0.12, dark, Math.cos(a) * 1.25, 1.6, Math.sin(a) * 1.25).rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); }
      P.rings = []; for (let i = 0; i < 2; i++) { const ring = mesh(b, new THREE.TorusGeometry(1.9 + i * 0.35, 0.07, 4, 24), plate, 0, 1.3 + i * 0.9, 0); ring.rotation.x = Math.PI / 2; P.rings.push(ring);
        for (let k = 0; k < 4; k++) bx(ring, 0.18, 0.18, 0.18, this.eyeMat, Math.cos(k * Math.PI / 2) * (1.9 + i * 0.35), Math.sin(k * Math.PI / 2) * (1.9 + i * 0.35), 0).castShadow = false; }
      bx(b, 0.9, 0.12, 0.06, this.eyeMat, 0, 2.2, 1.12).castShadow = false;
    } else if (this.type === 'archivist') {
      this.eyeMat = glow(0xd04aff, 3); this.coreMat = glow(0x5ce6ff, 3);
      const b = new THREE.Group(); r.add(b); P.body = b;
      const rg = new THREE.CylinderGeometry(0.42, 1.0, 2.2, 16, 4, true), rp = rg.attributes.position; /* pleated robe: alternate verts pulled in, deeper toward the hem, so toon bands read as folds */
      for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), a = Math.atan2(z, x), seg = Math.round((a + Math.PI) / (Math.PI * 2) * 16) % 2, depth = (1.1 - y) / 2.2; const k = 1 - seg * 0.26 * depth - (Math.sin(a * 3) * 0.04 * depth); rp.setXYZ(i, x * k, y + (seg ? 0.05 * depth : -0.03 * depth), z * k); }
      rg.computeVertexNormals(); const cloth = new THREE.MeshToonMaterial({ color: new THREE.Color(0x3a2c5a).multiplyScalar(1.3), gradientMap: GRAD, flatShading: true, map: ROBE_FOLDS }); this.mats.push(cloth); /* cloth: no panel/rivet map */ const robe = mesh(b, rg, cloth, 0, -0.4, 0); robe.material.side = THREE.DoubleSide; // robed archive-keeper
      const robeD = this.m(0x221a36); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.11, len = 0.16 + ((i * 7) % 5) * 0.06; const rag = bx(b, 0.22, len, 0.05, robeD, Math.cos(a) * 0.97, -1.5 - len / 2 + 0.06, Math.sin(a) * 0.97); rag.rotation.y = -a + Math.PI / 2; } /* ragged dark hem */
      mesh(b, new THREE.CylinderGeometry(0.5, 0.42, 0.5, 8), plate, 0, 0.9, 0); // collar
      const head = mesh(b, new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), this.m(0xd8d0e8), 0, 1.15, 0.05); head.scale.set(1, 1.2, 1.1); // porcelain mask
      for (let i = 0; i < 6; i++) { const bk = mesh(b, cbox(0.22 + (i % 3) * 0.06, 0.5, 0.18), i % 2 ? plate : this.m(0x6a3a2a), -0.45 + i * 0.18, 0.62, -0.45); bk.rotation.z = (i - 2.5) * 0.06; } // book-spine stack on the back
      mesh(b, new THREE.TorusGeometry(1.0, 0.06, 4, 16), plate, 0, 0.3, 0).rotation.x = Math.PI / 2;
      bx(b, 0.5, 0.1, 0.1, this.eyeMat, 0, 1.18, 0.5).castShadow = false; mesh(b, new THREE.IcosahedronGeometry(0.26, 0), this.coreMat, 0, 0.35, 0.62).castShadow = false;
      P.tomes = []; for (let i = 0; i < 6; i++) { const t = new THREE.Group(); b.add(t); const sz = 0.7 + (i % 3) * 0.3; bx(t, 0.5 * sz, 0.7 * sz, 0.1, plate, 0, 0, 0); bx(t, 0.36 * sz, 0.06, 0.11, glow(0x5ce6ff, 2.4), 0, 0.1 * sz, 0).castShadow = false; bx(t, 0.2 * sz, 0.06, 0.11, glow(0x5ce6ff, 2.4), 0, -0.1 * sz, 0).castShadow = false; P.tomes.push(t); }
      for (let i = 0; i < 5; i++) { const c = bx(b, 0.06, 1.4 + i * 0.2, 0.06, dark, (i - 2) * 0.25, -1.4 - i * 0.05, -0.2); c.rotation.z = (i - 2) * 0.1; }
      for (let i = 0; i < 4; i++) { const gl = bx(b, 0.07, 0.9, 0.03, glow(0xe0c8ff, 2.6), Math.cos(i * 1.57) * 0.72, -0.3 + (i % 2) * 0.3, Math.sin(i * 1.57) * 0.72); gl.rotation.y = -i * 1.57; gl.castShadow = false; } // carved glyph filigree
      P.chains = []; for (let i = 0; i < 6; i++) { const ch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 1.8), dark); b.add(ch); P.chains.push(ch); }
    } else { // VARGAS: crowned forge-sovereign, furnace chest, asymmetric hammer arm
      this.eyeMat = glow(0xffb02a, 3); this.coreMat = glow(0xff7a2a, 3);
      const iron = this.m(0x3a3a44), ironL = this.m(0x5a5a66), brassL = this.m(0xc8a060), bronze = this.m(0x8a6034);
      const b = new THREE.Group(); r.add(b); P.body = b;
      // legs: armoured greaves with knee plates
      for (const s of [-1, 1]) { const lg = new THREE.Mesh(taper(0.48, 0.9, 0.52, 0.8), iron); lg.position.set(0.38 * s, 0.45, 0); lg.castShadow = true; b.add(lg); bx(b, 0.5, 0.35, 0.56, brassL, 0.38 * s, 0.95, 0.04); bx(b, 0.55, 0.18, 0.7, dark, 0.38 * s, 0.09, 0.08); }
      bx(b, 1.1, 0.4, 0.7, dark, 0, 1.25, 0); // waist
      bx(b, 1.2, 0.12, 0.8, this.m(0x141218), 0, 1.06, 0); // dark underside band anchors the legs
      // torso: tapered, bevelled plates
      { const tor = new THREE.Mesh(taper(1.25, 1.0, 0.85, 1.35, 1.2), iron); tor.position.set(0, 1.95, 0); tor.castShadow = true; b.add(tor); } bx(b, 1.3, 0.5, 0.2, ironL, 0, 2.3, 0.45); bx(b, 1.7, 0.12, 1.04, brassL, 0, 2.48, 0); bx(b, 1.7, 0.1, 1.04, brassL, 0, 1.45, 0);
      // furnace chest grille
      bx(b, 0.8, 0.6, 0.12, dark, 0, 1.85, 0.5); for (let i = 0; i < 4; i++) bx(b, 0.08, 0.5, 0.06, ironL, -0.27 + i * 0.18, 1.85, 0.58);
      bx(b, 0.7, 0.5, 0.04, this.coreMat, 0, 1.85, 0.54).castShadow = false;
      // head + crown
      { const helm = new THREE.Mesh(taper(0.7, 0.62, 0.66, 0.78, 0.85), dark); helm.position.set(0, 2.86, 0.12); helm.castShadow = true; b.add(helm); }
      bx(b, 0.18, 0.5, 0.12, ironL, 0, 2.72, 0.48); bx(b, 0.56, 0.07, 0.05, this.eyeMat, 0, 2.9, 0.46).castShadow = false; // visor + nasal guard
      for (const s of [-1, 0, 1]) { const bd = new THREE.Mesh(taper(0.18, 0.7, 0.16, 0.25), brassL); bd.position.set(0.2 * s, 2.32, 0.5); bd.rotation.x = 0.35; bd.rotation.z = s * 0.15; bd.castShadow = true; b.add(bd); } /* braided beard plates hanging below the jaw */ bx(b, 0.7, 0.16, 0.64, bronze, 0, 3.08, 0.1);
      for (let i = 0; i < 5; i++) { const hh = 0.36 + (i === 2 ? 0.26 : 0); const sp = new THREE.Mesh(new THREE.ConeGeometry(0.07, hh, 4), brassL); sp.position.set(-0.28 + i * 0.14, 3.16 + hh / 2, 0.38 - Math.abs(i - 2) * 0.12); sp.rotation.z = (i - 2) * 0.14; sp.castShadow = true; b.add(sp); } // tapered crown spikes
      // pauldrons: asymmetric (huge left, smaller right)
      for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(taper(0.95 - i * 0.08, 0.2, 1.05 - i * 0.06, 0.85), i % 2 ? brassL : bronze); l.position.set(-1.0 - i * 0.07, 2.62 - i * 0.17, 0); l.rotation.z = 0.25 + i * 0.12; l.castShadow = true; b.add(l); } // layered lames
      for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(taper(0.75 - i * 0.07, 0.18, 0.85 - i * 0.05, 0.8), i % 2 ? brassL : bronze); l.position.set(0.95 + i * 0.08, 2.58 - i * 0.18, 0); l.rotation.z = -0.25 - i * 0.14; l.castShadow = true; b.add(l); }
      // hammer arm (right, massive)
      const A = new THREE.Group(); A.position.set(1.05, 2.1, 0); b.add(A); bx(A, 0.36, 0.8, 0.36, iron, 0, -0.4, 0); bx(A, 0.44, 0.3, 0.44, brassL, 0, -0.85, 0);
      P.hammer = new THREE.Group(); P.hammer.position.set(0, -1.0, 0.2); A.add(P.hammer);
      bx(P.hammer, 0.24, 0.24, 2.4, ironL, 0, 0, 1.0); bx(P.hammer, 0.36, 0.36, 0.3, brassL, 0, 0, 1.75); bx(P.hammer, 0.32, 0.32, 0.25, brassL, 0, 0, 0.2); { const H = new THREE.Group(); H.position.set(0, 0, 2.2); P.hammer.add(H); // anvil profile: wide face, pinched waist, horn
        const face = new THREE.Mesh(cbox(0.95, 0.42, 1.0), bronze); face.position.set(0, 0.22, 0); face.castShadow = true; H.add(face);
        const waist = new THREE.Mesh(taper(0.5, 0.42, 0.55, 1.6, 1.6), ironL); waist.position.set(0, -0.18, 0); waist.rotation.x = Math.PI; waist.castShadow = true; H.add(waist);
        const foot = new THREE.Mesh(cbox(0.8, 0.18, 0.85), bronze); foot.position.set(0, -0.46, 0); H.add(foot);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 6), brassL); horn.rotation.z = Math.PI / 2; horn.position.set(0.82, 0.24, 0); horn.castShadow = true; H.add(horn); } bx(P.hammer, 1.15, 0.16, 0.5, brassL, 0, 0.38, 2.2); bx(P.hammer, 0.12, 0.6, 0.9, this.coreMat, 0.36, 0, 2.2).castShadow = false; bx(P.hammer, 0.12, 0.6, 0.9, this.coreMat, -0.36, 0, 2.2).castShadow = false; /* anvil head with glowing striking faces */ P.arm = A;
      // left arm: gauntlet + chain
      const A2 = new THREE.Group(); A2.position.set(-1.1, 2.1, 0); b.add(A2); bx(A2, 0.4, 0.9, 0.4, iron, 0, -0.45, 0); bx(A2, 0.55, 0.5, 0.55, bronze, 0, -1.0, 0.1); P.arm2 = A2;
      // edge wear: thin bright catch-light strips on plate edges, and furnace vents on the torso flanks
      for (const [w2, x2, y2, z2] of [[1.24, 0, 2.44, 0.46], [1.0, 0, 1.47, 0.36], [0.6, 0.38, 0.99, 0.32], [0.6, -0.38, 0.99, 0.32]]) bx(b, w2, 0.035, 0.04, this.m(0xe8d8a8), x2, y2, z2);
      for (const s of [-1, 1]) { bx(b, 0.05, 0.75, 0.62, this.m(0x141214), 0.635 * s, 1.85, 0.05); for (let i = 0; i < 3; i++) bx(b, 0.07, 0.15, 0.5, glow(0xff8a2a, 1.15), 0.66 * s, 1.62 + i * 0.22, 0.05).castShadow = false /* vent housing + 3 slots (>=4x8 native px) */; bx(b, 0.06, 0.06, 0.06, glow(0xffb040, 2), 0.5 * s, 2.3, 0.47).castShadow = false; }
      // forge cape / tabard
      const cape = bx(b, 1.3, 1.3, 0.06, this.m(0x4a3a2a), 0, 1.5, -0.55); cape.rotation.x = 0.15;
    }
  }
  resetAttackPose() { // shared recovery: any interrupted attack returns the boss to a targetable, visible, grounded state
    this.hover = this.type === 'archivist' ? 1.6 : 0; this.intangible = false; this.phasing = false; this.root.visible = true; if (this.tg) { this.tg.dead = true; this.tg = null; } if (this.atk?.ghost) { this.g.scene.remove(this.atk.ghost); this.atk.gm.dispose(); } this.atk = null;
  }
  pick() {
    const pools = {
      sexton: [['toll', 'volley', 'summon', 'drop'], ['toll', 'spiral', 'drop', 'volley', 'summon']],
      archivist: [['curtain', 'seekers', 'blink', 'volley'], ['sweep', 'curtain', 'seekers', 'blink', 'sweep']],
      foundryKing: [['charge', 'sweepCone', 'mortars', 'charge'], ['charge', 'erupt', 'sweepCone', 'mortars', 'erupt']],
    }[this.type][this.phase - 1];
    let a; do { a = pools[Math.floor(Math.random() * pools.length)]; } while (a === this.lastAtk && pools.length > 1);
    this.lastAtk = a; return a;
  }
  ai(sdt, nx, nz, dist) {
    const g = this.g, pl = g.player;
    if (this.state === 'roar') { this.vel.multiplyScalar(0.8); this.flash = Math.sin(this.stateT * 30) > 0 ? 0.4 : 0; if (this.stateT > 2.0) { this.setState('chase'); this.invulnerable = false; this.cd = 0.6; } return; }
    if (this.phase === 1 && this.hp < this.maxHp * 0.55) { // phase transition
      this.phase = 2; this.resetAttackPose(); this.setState('roar'); this.invulnerable = true; g.audio.play('bossRoar'); g.shake(1); g.flash(0.3, '#ff3a4a'); g.proj.clear('enemy'); g.fx.ring(this.pos.x, this.pos.z, [3, 0.6, 0.3], 9, 0.7);
      g.popText(this.pos.x, this.pos.z, 'PHASE II', '#ff3a4a', true); g.events.emit('bossPhase', 2); g.clearTelegraphs(); return;
    }
    if (!this.atk) {
      // reposition between attacks
      const want = this.type === 'foundryKing' ? 3 : 6; this.steer(sdt, pl.pos.x - nx * want, pl.pos.z - nz * want, this.def.speed, 3); this.face(this.toP, sdt, 3);
      if (this.cd <= 0) { this.atk = { name: this.pick(), t: 0, n: 0 }; this.vel.multiplyScalar(0.3); }
      return;
    }
    const A = this.atk; A.t += sdt; const P2 = this.phase === 2; let done = false;
    switch (A.name) {
      // ---------------- SEXTON ----------------
      case 'toll': { // concentric bullet rings with a rotating safe gap
        if (A.n === 0) { this.telegraph({ shape: 'circle', x: this.pos.x, z: this.pos.z, r: 3, dur: 0.9, follow: this }); g.audio.play('telegraph'); A.n = 1; A.gap = this.toP + Math.PI + (Math.random() - 0.5); }
        const rings = P2 ? 4 : 3;
        if (A.n >= 1 && A.t > 0.9 + (A.n - 1) * 0.55 && A.n <= rings) { g.audio.play('slam'); g.shake(0.3); g.fx.ring(this.pos.x, this.pos.z, [3, 1, 0.3], 3, 0.3);
          const cnt = 30, gapW = P2 ? 0.55 : 0.7; for (let i = 0; i < cnt; i++) { const a = i / cnt * Math.PI * 2; let d = Math.atan2(Math.sin(a - A.gap), Math.cos(a - A.gap)); if (Math.abs(d) < gapW) continue; this.shoot(a, P2 ? 6 : 5, { y: 0.7, r: 0.2 }); }
          A.gap += (A.n % 2 ? 1 : -1) * (P2 ? 0.9 : 0.6); A.n++; }
        if (A.n > rings && A.t > 0.9 + rings * 0.55 + 0.6) done = true; break;
      }
      case 'volley': { // aimed fans
        if (A.t > A.n * 0.45 + 0.4 && A.n < (P2 ? 4 : 3)) { const k = P2 ? 7 : 5; for (let i = 0; i < k; i++) this.shoot(this.toP + (i - (k - 1) / 2) * 0.16, 8, { y: 1.2, r: 0.17 }); A.n++; this.squash = 0.2; }
        this.face(this.toP, sdt, 5); if (A.t > 2.2) done = true; break;
      }
      case 'spiral': { this.parts.rings && (this.parts.rings[0].rotation.z += sdt * 3); if (A.t > A.n * 0.09 && A.t < 3.2) { for (let k = 0; k < 3; k++) this.shoot(A.n * 0.27 + k * Math.PI * 2 / 3, 5.5, { y: 0.8, r: 0.16 }); A.n++; } this.steer(sdt, pl.pos.x, pl.pos.z, 1.2, 2); if (A.t > 3.6) done = true; break; }
      case 'summon': { if (A.n === 0) { A.n = 1; g.audio.play('bossRoar'); const alive = g.enemies.filter(e => !e.dead && !e.boss).length; for (let i = 0; i < Math.max(0, (P2 ? 3 : 2) - alive); i++) { const a = Math.random() * 6; g.spawnEnemy(this.type === 'sexton' ? (i % 2 ? 'wisp' : 'scrapper') : this.type === 'archivist' ? 'lurker' : 'knight', this.pos.x + Math.cos(a) * 3, this.pos.z + Math.sin(a) * 3); } } if (A.t > 1.2) done = true; break; }
      case 'drop': { // rises and crashes down where the player stood
        if (A.n === 0) { A.n = 1; A.tx = pl.pos.x; A.tz = pl.pos.z; this.intangible = true; this.tg = this.telegraph({ shape: 'circle', x: A.tx, z: A.tz, r: 3.2, dur: 1.25 }); g.audio.play('telegraph'); }
        if (A.t < 0.6) this.hover = A.t * 14; else if (A.t < 1.25) { this.hover = 8; this.pos.x += (A.tx - this.pos.x) * Math.min(1, sdt * 8); this.pos.z += (A.tz - this.pos.z) * Math.min(1, sdt * 8); }
        else if (A.n === 1) { A.n = 2; this.hover = 0; this.intangible = false; g.audio.play('slam'); g.audio.play('explode'); g.shake(0.9); g.fx.ring(A.tx, A.tz, [3, 1, 0.3], 4, 0.5); g.fx.dust(A.tx, A.tz, 20, g.dustCol); for (let i = 0; i < 14; i++) g.fx.chunk(A.tx, 0.2, A.tz, [0.4, 0.3, 0.25], 0.18, 7, 2.5);
          if (Math.hypot(pl.pos.x - A.tx, pl.pos.z - A.tz) < 3.2 + pl.radius) pl.hurt(this.def.dmg * 1.4, A.tx, A.tz, { melee: true });
          if (P2) for (let i = 0; i < 16; i++) this.shoot(i / 16 * Math.PI * 2, 6, { y: 0.5 }); }
        if (A.t > 2.1) done = true; break;
      }
      // ---------------- ARCHIVIST ----------------
      case 'curtain': { // walls of orbs with a single gap you must find
        if (A.t > A.n * 0.7 && A.n < (P2 ? 4 : 3)) { const gap = Math.floor(Math.random() * 7) - 3; const perp = this.toP + Math.PI / 2;
          for (let i = -8; i <= 8; i++) { if (Math.abs(i - gap * 2) <= 1) continue; const ox = this.pos.x + Math.cos(perp) * i * 0.6, oz = this.pos.z + Math.sin(perp) * i * 0.6; g.proj.spawn({ team: 'enemy', kind: 'orb', x: ox, y: 1.0, z: oz, vx: Math.cos(this.toP) * 5, vz: Math.sin(this.toP) * 5, dmg: this.def.dmg * 0.8, r: 0.17, life: 4, col: [2.6, 0.5, 3.2], colN: [0.8, 0.2, 1] }); }
          g.audio.play('enemyShot'); A.n++; }
        if (A.t > 2.6) done = true; break;
      }
      case 'seekers': { if (A.t > A.n * 0.25 && A.n < 6) { const a = this.toP + (A.n - 2.5) * 0.5; this.shoot(a, 4, { r: 0.2, curve: (A.n % 2 ? 1 : -1) * 0.9, col: [0.6, 2.4, 3.2], life: 3.5 }); A.n++; } if (A.t > 2) done = true; break; }
      case 'blink': { // phase-shift: readable departure ghost, telegraphed destination, bubble column, then re-forms
        if (A.n === 0) { A.n = 1; g.fx.sparks(this.pos.x, 2, this.pos.z, 12, [0.6, 0.3, 0.8], 4); g.fx.ring(this.pos.x, this.pos.z, [0.35, 0.15, 0.55], 2, 0.25); // dim, short departure ring vs bright destination telegraph
          const ghost = this.root.clone(true); const gm = glow(0xb48cff, 1.1, { transparent: true, opacity: 0.45, additive: true }); ghost.traverse((o) => { if (o.isMesh) { o.material = gm; o.castShadow = false; } o.layers.set(1); }); ghost.renderOrder = 30; g.scene.add(ghost); A.ghost = ghost; A.gm = gm;
          this.root.visible = false; this.intangible = true; this.phasing = true;
          A.dx = this.pos.x; A.dz = this.pos.z; for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28, tx = pl.pos.x + Math.cos(a) * 5.5, tz = pl.pos.z + Math.sin(a) * 5.5; const sp = g.iso.toScreen(new THREE.Vector3(tx, 0, tz)); if (g.world.walkableAt(tx, tz) && !g.world.circleBlocked(tx, tz, 1.6) && Math.hypot(tx - this.pos.x, tz - this.pos.z) > this.radius * 3 && sp.x > 90 && sp.x < 550 && sp.y > 90 && sp.y < 280) { A.dx = tx; A.dz = tz; break; } } // clear of colliders and well away from the departure point // destination always inside the camera safe area
          this.tg = this.telegraph({ shape: 'circle', x: A.dx, z: A.dz, r: 2.2, dur: 0.9, col: 0xd8b8ff }); }
        if (A.ghost) { A.gm.opacity = A.t < 0.5 ? 0.45 : Math.max(0, 0.45 - (A.t - 0.5) * 1.0); A.ghost.position.y += sdt * 0.8; }
        if (A.n === 1) for (let q = 0; q < 3; q++) g.fx.p({ x: A.dx + (Math.random() - 0.5) * 1.0, y: 0, z: A.dz + (Math.random() - 0.5) * 1.0, vy: 3 + Math.random() * 2.5, life: 0.7, size: Math.random() < 0.4 ? 3 : 2, drag: 0.5, c0: [0.8, 2.2, 2.6, 1], c1: [0.4, 1.2, 1.6, 0] }); // bright bubble column
        if (A.t > 0.9 && A.n === 1) { A.n = 2; this.pos.set(A.dx, 0, A.dz); this.root.visible = true; this.intangible = false; this.phasing = false; g.fx.sparks(this.pos.x, 2, this.pos.z, 20, [0.8, 0.3, 1], 6); g.fx.ring(this.pos.x, this.pos.z, [1.2, 0.4, 2], 3, 0.4); for (let i = 0; i < 12; i++) this.shoot(i / 12 * Math.PI * 2, 4.5, { y: 1.5 }); }
        if (A.t > 1.6) { done = true; if (A.ghost) { g.scene.remove(A.ghost); A.gm.dispose(); } } break; }
      case 'sweep': { // rotating telegraphed beam
        if (A.n === 0) { A.n = 1; A.a = this.toP - 1.4; A.dir = Math.random() < 0.5 ? 1 : -1; if (A.dir < 0) A.a = this.toP + 1.4; this.tg = this.telegraph({ shape: 'line', x: this.pos.x, z: this.pos.z, ang: A.a, len: 16, w: 0.8, dur: 0.8 }); g.audio.play('telegraph'); }
        if (A.t > 0.8 && A.t < 3.0) { A.a += A.dir * sdt * 1.25; const len = g.world.raycast(this.pos.x, this.pos.z, Math.cos(A.a), Math.sin(A.a), 16); g.beamFx(this.pos.x, 1.6, this.pos.z, A.a, len, [2.6, 0.5, 3.2], true);
          const ex = pl.pos.x - this.pos.x, ez = pl.pos.z - this.pos.z, t = ex * Math.cos(A.a) + ez * Math.sin(A.a); if (t > 0 && t < len && Math.abs(-ex * Math.sin(A.a) + ez * Math.cos(A.a)) < 0.4 + pl.radius) pl.hurt(this.def.dmg, this.pos.x, this.pos.z, { x: this.pos.x, z: this.pos.z }); if (Math.random() < 0.3) g.audio.play('lance'); }
        if (A.t > 3.3) done = true; break;
      }
      // ---------------- FOUNDRY KING ----------------
      case 'charge': {
        if (A.n === 0) { A.n = 1; A.a = this.toP; this.tg = this.telegraph({ shape: 'line', x: this.pos.x, z: this.pos.z, ang: A.a, len: 12, w: 2.0, dur: 0.75 }); g.audio.play('telegraph'); this.squash = -0.3; }
        this.face(A.a, sdt, 20);
        if (A.t > 0.75 && A.t < 1.35) { this.noBlockT = g.time + 0.25; /* charge passes through Rook: no carrying (R4) */ this.vel.set(Math.cos(A.a) * 17, 0, Math.sin(A.a) * 17); if (Math.random() < 0.5) g.spawnFirePatch(this.pos.x, this.pos.z, P2 ? 4 : 2.5); if (!A.hit && this.dist < this.radius + 0.8) { A.hit = pl.hurt(this.def.dmg, this.pos.x, this.pos.z, { melee: true }); } }
        if (A.t > 1.35 && A.n === 1) { A.n = 2; this.vel.multiplyScalar(0.1); g.shake(0.4); g.audio.play('slam'); }
        if (A.t > 2.0) done = true; break;
      }
      case 'sweepCone': {
        if (A.n === 0) { A.n = 1; A.a = this.toP; this.tg = this.telegraph({ shape: 'cone', x: this.pos.x, z: this.pos.z, ang: A.a, r: 4.2, arc: 2.6, dur: 0.7, follow: this }); g.audio.play('telegraph'); }
        if (this.parts.arm) this.parts.arm.rotation.y = A.t < 0.7 ? -1.2 * (A.t / 0.7) : Math.min(1.6, -1.2 + (A.t - 0.7) * 14);
        if (A.t > 0.7 && A.n === 1) { A.n = 2; g.audio.play('swing'); g.audio.play('slam'); g.shake(0.5); const da = Math.atan2(Math.sin(this.toP - A.a), Math.cos(this.toP - A.a)); if (this.dist < 4.2 + pl.radius && Math.abs(da) < 1.3) pl.hurt(this.def.dmg * 1.2, this.pos.x, this.pos.z, { melee: true });
          g.fx.sparks(this.pos.x + Math.cos(A.a) * 3, 0.5, this.pos.z + Math.sin(A.a) * 3, 20, [1, 0.5, 0.2], 7); if (P2) for (let i = -3; i <= 3; i++) this.shoot(A.a + i * 0.18, 7, { y: 0.5 }); }
        if (A.t > 1.4) { done = true; if (this.parts.arm) this.parts.arm.rotation.y = 0; } break;
      }
      case 'mortars': { if (A.t > A.n * 0.22 && A.n < (P2 ? 9 : 6)) { const tx = pl.pos.x + (Math.random() - 0.5) * 5 + pl.vel.x * 0.5, tz = pl.pos.z + (Math.random() - 0.5) * 5 + pl.vel.z * 0.5; g.lob(this.pos.x, 3, this.pos.z, tx, tz, 1.1, 1.6, this.def.dmg * 0.9); A.n++; } if (A.t > 2.6) done = true; break; }
      case 'erupt': { // checkerboard eruption: alternate safe tiles
        if (A.n === 0) { A.n = 1; A.par = Math.random() < 0.5 ? 0 : 1; const cx = Math.floor(this.g.arenaCenter.x), cz = Math.floor(this.g.arenaCenter.z); A.cells = [];
          for (let x = -7; x <= 7; x += 2) for (let z = -7; z <= 7; z += 2) { if (((x + z) / 2 + 100) % 2 !== A.par) continue; const px = cx + x, pz = cz + z; if (!g.world.walkableAt(px, pz)) continue; A.cells.push([px, pz]); this.telegraph({ shape: 'square', x: px, z: pz, r: 1, dur: 1.1 }); } g.audio.play('telegraph'); }
        if (A.t > 1.1 && A.n === 1) { A.n = 2; g.audio.play('explode'); g.shake(0.6); for (const [px, pz] of A.cells) { g.fx.explosion(px, 0.3, pz, 0.6, [1, 0.45, 0.1]); if (Math.abs(pl.pos.x - px) < 1 + pl.radius * 0.5 && Math.abs(pl.pos.z - pz) < 1 + pl.radius * 0.5) pl.hurt(this.def.dmg, px, pz, null); } }
        if (A.t > 1.8) done = true; break;
      }
    }
    if (done) { this.resetAttackPose(); this.cd = P2 ? 0.55 : 0.95; }
  }
  sync(dt) {
    super.sync(dt); const P = this.parts, t = this.t;
    if (P.rings) { P.rings[0].rotation.z += dt * 0.8; P.rings[1].rotation.z -= dt * 1.1; }
    if (P.tomes) P.tomes.forEach((tm, i) => { const a = t * 1.3 + i / 6 * Math.PI * 2; tm.position.set(Math.cos(a) * 1.7, Math.sin(t * 2 + i) * 0.3, Math.sin(a) * 1.7); tm.rotation.y = -a; });
    if (P.chains) P.chains.forEach((ch, i) => { const a0 = P.tomes[i].position, a1 = P.tomes[(i + 1) % 6].position; ch.position.set((a0.x + a1.x) / 2, (a0.y + a1.y) / 2, (a0.z + a1.z) / 2); ch.lookAt(ch.parent.localToWorld(a1.clone())); ch.scale.z = a0.distanceTo(a1) / 1.8; });
    if (this.type !== 'archivist') this.root.position.y = this.hover; else this.root.position.y = this.hover + Math.sin(t * 1.5) * 0.25;
    this.g.lights.push(this.pos.x, 2.5, this.pos.z, this.type === 'archivist' ? 0xb48cff : 0xff7a2a, 1.4, 6);
  }
  dmgMul(info) { return this.invulnerable ? 0 : super.dmgMul(info); }
  onHit(info) { this.flash = 0.6; this.squash = 0.08; this.poise -= info.amount; if (this.poise <= 0) { this.poise = this.def.poise; this.resetAttackPose(); this.setState('stagger'); this.g.popText(this.pos.x, this.pos.z, 'BROKEN', '#ffd36a', true); } }
}
