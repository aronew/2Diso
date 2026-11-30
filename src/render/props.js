import * as THREE from 'three';
import { cbox, taper } from './geo.js';
import { toon, toonD, glow } from './materials.js';
// Procedural prop library. Each builder returns { obj, light?, emit?, block? }.
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const g = new THREE.Mesh(cbox(w, h, d), m); g.position.set(x, y, z); g.castShadow = true; g.receiveShadow = true; return g; };
const cyl = (rt, rb, h, seg, m, x = 0, y = 0, z = 0) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); g.position.set(x, y, z); g.castShadow = true; g.receiveShadow = true; return g; };
const glowOnly = (o) => { o.castShadow = false; o.receiveShadow = false; return o; };

const decalTex = {};
function decalTexture(kind) {
  if (decalTex[kind]) return decalTex[kind]; const S = 32, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  const px = (a, b, col) => { x.fillStyle = col; x.fillRect(a, b, 1, 1); };
  if (kind === 'drain') { x.fillStyle = '#16181c'; x.fillRect(4, 4, 24, 24); x.fillStyle = '#4a4e56'; x.fillRect(4, 4, 24, 2); x.fillRect(4, 4, 2, 24); for (let i = 8; i < 26; i += 4) { x.fillStyle = '#05060a'; x.fillRect(7, i, 18, 2); x.fillStyle = '#5a6068'; x.fillRect(7, i + 2, 18, 1); } }
  else if (kind === 'stain') { for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, r = Math.pow(Math.random(), 0.6) * 13; px(16 + Math.cos(a) * r | 0, 16 + Math.sin(a) * r * 0.8 | 0, `rgba(10,8,8,${0.35 + Math.random() * 0.3})`); } }
  else if (kind === 'tyre') { for (const yy of [9, 21]) for (let i = 0; i < 32; i++) { if (Math.random() < 0.85) { px(i, yy + (Math.sin(i * 0.3) * 1 | 0), 'rgba(8,8,10,0.6)'); px(i, yy + 1 + (Math.sin(i * 0.3) * 1 | 0), 'rgba(8,8,10,0.45)'); } if (i % 3 === 0) px(i, yy + 2, 'rgba(8,8,10,0.4)'); } }
  else if (kind === 'tape') { for (let i = 0; i < 32; i++) for (let j = 13; j < 19; j++) px(i, j, ((i + j) >> 2) % 2 ? 'rgba(200,150,40,0.95)' : 'rgba(20,20,20,0.9)'); for (let i = 0; i < 18; i++) px(Math.random() * 32 | 0, 13 + (Math.random() * 6 | 0), 'rgba(40,40,40,0.8)'); }
  else if (kind === 'fluid') { for (let i = 0; i < 300; i++) { const a = Math.random() * 6.28, r = Math.pow(Math.random(), 0.7) * 12; px(16 + Math.cos(a) * r * 1.2 | 0, 16 + Math.sin(a) * r * 0.7 | 0, Math.random() < 0.15 ? 'rgba(90,200,210,0.5)' : 'rgba(6,14,18,0.55)'); } }
  else if (kind === 'crack') { let a = 3, b = 16; for (let i = 0; i < 40; i++) { px(a, b, 'rgba(0,0,0,0.85)'); px(a + 1, b, 'rgba(255,240,220,0.18)'); a++; b += Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 1) : 0; if (a > 29) break; if (Math.random() < 0.15) { let a2 = a, b2 = b; for (let k = 0; k < 8; k++) { px(a2, b2, 'rgba(0,0,0,0.7)'); a2++; b2 += Math.random() < 0.6 ? 1 : 0; } } } }
  else { x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 1; x.beginPath(); x.arc(16, 16, 11, 0, 6.28); x.stroke(); x.beginPath(); x.arc(16, 16, 6, 0, 6.28); x.stroke(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(16 + Math.cos(a) * 8.5 | 0, 16 + Math.sin(a) * 8.5 | 0, 2, 2); } }
  const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return (decalTex[kind] = t);
}
export function makeProp(kind, pal, rng) {
  const g = new THREE.Group(); const stone = toonD(pal.wall[4], 'stone'), stoneD = toonD(pal.wall[3], 'stone'), stoneL = toonD(pal.wall[5], 'stone');
  const metal = toonD(0x3a4656), metalD = toonD(0x232b36), metalL = toonD(0x6a7a8a), acc = pal.accent;
  const out = { obj: g };
  switch (kind) {
    case 'pillar': {
      g.add(box(0.9, 0.3, 0.9, stoneD, 0, 0.15, 0)); g.add(box(0.7, 2.6, 0.7, stone, 0, 1.55, 0)); g.add(box(0.95, 0.3, 0.95, stoneL, 0, 2.95, 0));
      g.add(glowOnly(box(0.72, 0.12, 0.72, glow(acc, 2.2), 0, 1.1, 0)));
      out.light = { y: 1.2, color: acc, intensity: 1.2, dist: 4 }; out.block = 1; break;
    }
    case 'brokenPillar': {
      g.add(box(0.9, 0.3, 0.9, stoneD, 0, 0.15, 0)); const h = rng.range(0.8, 1.6); const p = box(0.7, h, 0.7, stone, 0, 0.3 + h / 2, 0); p.rotation.z = rng.range(-0.08, 0.08); g.add(p);
      const chunk = box(0.6, 0.5, 0.6, stoneD, rng.range(0.6, 0.9), 0.2, rng.range(-0.3, 0.6)); chunk.rotation.set(0.4, rng.range(0, 3), 0.3); g.add(chunk); out.block = 1; break;
    }
    case 'obelisk': {
      g.add(box(1.2, 0.4, 1.2, stoneD, 0, 0.2, 0)); g.add(box(0.8, 3.6, 0.8, stoneD, 0, 2.2, 0)); g.add(cyl(0, 0.56, 0.7, 4, stone, 0, 4.35, 0)).rotation.y = Math.PI / 4;
      for (let i = 0; i < 4; i++) g.add(glowOnly(box(0.12, 0.3, 0.82, glow(acc, 2.6), 0, 1.2 + i * 0.7, 0)));
      out.light = { y: 2.5, color: acc, intensity: 2, dist: 6 }; out.block = 1; break;
    }
    case 'brazier': {
      g.add(cyl(0.35, 0.25, 0.7, 6, metalD, 0, 0.35, 0)); g.add(cyl(0.45, 0.32, 0.25, 6, metal, 0, 0.8, 0));
      g.add(glowOnly(cyl(0.3, 0.3, 0.1, 6, glow(0xff8a2a, 3.2), 0, 0.93, 0)));
      out.light = { y: 1.5, color: 0xff9a4a, intensity: pal.key === 'marrow' ? 4.2 : 3.2, dist: pal.key === 'marrow' ? 10 : 6.5, flicker: 0.3 }; out.emit = { type: 'flame', y: 1.0 }; out.block = 1; break;
    }
    case 'console': {
      g.add(box(0.9, 0.8, 0.5, metalD, 0, 0.4, 0)); const top = box(0.9, 0.1, 0.6, metal, 0, 0.85, 0.05); top.rotation.x = -0.4; g.add(top);
      const sc = glowOnly(box(0.7, 0.45, 0.04, glow(acc, 1.8), 0, 1.15, -0.12)); sc.rotation.x = -0.25; g.add(sc); g.add(box(0.8, 0.55, 0.06, metalD, 0, 1.15, -0.16)).rotation.x = -0.25;
      out.light = { y: 1.2, color: acc, intensity: 1.0, dist: 3.2, flicker: 0.1 }; out.block = 1; break;
    }
    case 'crate': {
      const s = rng.range(0.55, 0.8); const cc = rng.pick([0x5a4632, 0x3e5058, 0x5a5a3a]); g.add(box(s, s, s, toonD(cc, 'bevel'), 0, s / 2, 0)); g.add(box(s + 0.04, 0.08, s + 0.04, metalD, 0, s * 0.8, 0)); g.add(box(s + 0.04, 0.08, s + 0.04, metalD, 0, s * 0.2, 0));
      g.add(box(0.08, s + 0.02, s + 0.03, toon(0x2a221a), 0, s / 2, 0)); g.add(box(s * 0.4, s * 0.25, 0.02, toon(0xd8d0b8), s * 0.15, s * 0.5, s / 2 + 0.01)); g.add(box(s * 0.25, 0.04, 0.025, toon(0xd9822b), s * 0.15, s * 0.5, s / 2 + 0.02));
      if (rng.chance(0.5)) { const s2 = s * 0.7; const c = box(s2, s2, s2, toonD(0x5a4632, 'bevel'), 0.05, s + s2 / 2, 0); c.rotation.y = 0.4; g.add(c); }
      g.rotation.y = rng.range(0, 1.5); out.block = 1; break;
    }
    case 'barrel': {
      g.add(cyl(0.3, 0.3, 0.8, 8, toon(0x2c5a5e), 0, 0.4, 0)); g.add(cyl(0.32, 0.32, 0.06, 8, metalD, 0, 0.2, 0)); g.add(cyl(0.32, 0.32, 0.06, 8, metalD, 0, 0.62, 0));
      g.add(glowOnly(box(0.12, 0.2, 0.02, glow(0xffb040, 2), 0, 0.42, 0.31))); out.block = 1; out.explosive = true; break;
    }
    case 'crystal': {
      const col = rng.chance(0.5) ? acc : pal.lightB;
      for (let i = 0; i < rng.int(3, 5); i++) { const h = rng.range(0.5, 1.6); const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), glow(col, 1.6)); c.scale.set(1, h * 2, 1); c.position.set(rng.range(-0.3, 0.3), h * 0.4, rng.range(-0.3, 0.3)); c.rotation.set(rng.range(-0.4, 0.4), rng.range(0, 3), rng.range(-0.4, 0.4)); g.add(c); }
      out.light = { y: 0.8, color: col, intensity: 1.4, dist: 4.5 }; out.block = 1; break;
    }
    case 'statue': { // fallen hooded sentinel — ancestor imagery, environmental storytelling
      g.add(box(1.4, 0.5, 1.4, stoneD, 0, 0.25, 0));
      const body = cyl(0.35, 0.6, 2.2, 6, stone, 0, 1.6, 0); g.add(body);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 6), stoneL); hood.position.set(0, 3.1, 0); hood.castShadow = true; g.add(hood);
      g.add(glowOnly(box(0.3, 0.06, 0.1, glow(acc, 3), 0, 2.95, 0.33)));
      const arm = box(0.25, 1.2, 0.25, stone, 0.45, 1.8, 0.2); arm.rotation.z = 0.5; g.add(arm);
      out.light = { y: 2.8, color: acc, intensity: 0.8, dist: 3 }; out.block = 1; break;
    }
    case 'machineWreck': {
      g.add(box(1.3, 0.6, 0.9, metalD, 0, 0.3, 0)).rotation.y = 0.3; const arm = box(0.2, 1.4, 0.2, metal, 0.4, 0.9, 0.1); arm.rotation.z = -0.9; g.add(arm);
      g.add(cyl(0.3, 0.3, 0.4, 8, metalL, -0.4, 0.75, 0)).rotation.x = 1.2;
      g.add(glowOnly(cyl(0.12, 0.12, 0.42, 8, glow(0xff5a2a, 2), -0.4, 0.75, 0))).rotation.x = 1.2;
      out.emit = { type: 'sparks', y: 0.9 }; out.light = { y: 0.9, color: 0xff6a2a, intensity: 0.8, dist: 2.5, flicker: 0.8 }; out.block = 1; break;
    }
    case 'pipes': {
      for (let i = 0; i < 3; i++) { const p = cyl(0.12, 0.12, 2.4, 6, i === 1 ? metalL : metal, -0.3 + i * 0.3, 1.2, 0); g.add(p); }
      g.add(box(1.1, 0.25, 0.4, metalD, 0, 0.6, 0)); g.add(box(1.1, 0.25, 0.4, metalD, 0, 1.9, 0)); out.emit = { type: 'steam', y: 1.9 }; out.block = 1; break;
    }
    case 'rubble': {
      for (let i = 0; i < rng.int(3, 6); i++) { const s = rng.range(0.15, 0.4); const r = box(s, s * 0.7, s, rng.chance(0.5) ? stone : stoneD, rng.range(-0.4, 0.4), s * 0.3, rng.range(-0.4, 0.4)); r.rotation.set(rng.range(0, 1), rng.range(0, 3), rng.range(0, 1)); g.add(r); }
      break;
    }
    case 'cables': {
      const pts = []; for (let i = 0; i < 6; i++) pts.push(new THREE.Vector3(i * 0.3 - 0.75, 0.025, Math.sin(i * 0.9) * 0.15));
      const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.03, 4), toonD(0x4a3a2c, 'bevel')); t.scale.y = 0.6; t.receiveShadow = true; g.add(t);
      const t2 = new THREE.Mesh(t.geometry, toon(0x2c4a4a)); t2.position.z = 0.12; t2.scale.y = 0.6; g.add(t2); break;
    }
    case 'lamp': {
      g.add(cyl(0.06, 0.08, 2.2, 6, metalD, 0, 1.1, 0)); g.add(box(0.5, 0.06, 0.12, metal, 0.2, 2.2, 0)); g.add(glowOnly(box(0.18, 0.12, 0.18, glow(pal.lightA, 3), 0.4, 2.12, 0)));
      out.light = { y: 2.0, color: pal.lightA, intensity: 1.8, dist: 5.5, flicker: 0.05 }; out.block = 1; g.position.x -= 0.2; break;
    }
    case 'banner': {
      g.add(box(0.08, 2.6, 0.08, metalD, -0.5, 1.3, 0)); g.add(box(0.08, 2.6, 0.08, metalD, 0.5, 1.3, 0)); g.add(box(1.1, 0.08, 0.08, metal, 0, 2.55, 0));
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7, 1, 6), toon(0x2c4a52, { side: THREE.DoubleSide })); cloth.position.set(0, 1.65, 0); cloth.castShadow = true; g.add(cloth);
      g.add(glowOnly(box(0.3, 0.3, 0.02, glow(0xff9a3c, 1.4), 0, 1.9, 0.02))).rotation.z = Math.PI / 4;
      out.sway = cloth; out.block = 1; break;
    }
    case 'vent': {
      g.add(box(0.9, 0.08, 0.9, metalD, 0, 0.04, 0)); for (let i = 0; i < 4; i++) g.add(box(0.8, 0.06, 0.08, metal, 0, 0.09, -0.3 + i * 0.2)); g.add(glowOnly(box(0.7, 0.02, 0.7, glow(0xff7a2a, 1.2), 0, 0.05, 0)));
      out.emit = { type: 'steam', y: 0.1 }; break;
    }
    case 'arch': {
      g.add(box(0.6, 3.2, 0.6, stone, -1.2, 1.6, 0)); g.add(box(0.6, 3.2, 0.6, stone, 1.2, 1.6, 0)); g.add(box(3.2, 0.6, 0.7, stoneL, 0, 3.4, 0));
      g.add(glowOnly(box(1.6, 0.12, 0.72, glow(acc, 2.4), 0, 3.4, 0))); out.light = { y: 3, color: acc, intensity: 1.2, dist: 5 }; break;
    }
    case 'plant': { // bioluminescent alien growth
      const col = pal.lightB;
      for (let i = 0; i < rng.int(4, 7); i++) { const h = rng.range(0.3, 1.0); const s = new THREE.Mesh(new THREE.ConeGeometry(0.06, h, 4), toon(0x1a3a3a)); s.position.set(rng.range(-0.35, 0.35), h / 2, rng.range(-0.35, 0.35)); s.rotation.set(rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)); g.add(s);
        const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), glow(col, 2.5)); bulb.position.copy(s.position); bulb.position.y = h; g.add(bulb); }
      out.light = { y: 0.6, color: col, intensity: 0.8, dist: 2.8 }; break;
    }
    case 'sand': { // wind-blown sand drift piled against stone
      const sm = toon(pal.sand || 0x9a8060), sd = toon(pal.sandD || 0x7a6248);
      for (let i = 0; i < rng.int(2, 4); i++) { const r = rng.range(0.35, 0.7); const d = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), i ? sm : sd); d.scale.y = rng.range(0.25, 0.45); d.position.set(rng.range(-0.4, 0.4), 0, rng.range(-0.4, 0.4)); d.receiveShadow = true; d.castShadow = true; g.add(d); }
      break;
    }
    // ---------- wall-mounted dressing (object faces +z, back pressed to z=0) ----------
    case 'wallPipe': { for (const [yy, rr, m] of [[1.55, 0.12, metal], [1.25, 0.08, metalL]]) { const pp = cyl(rr, rr, 3, 6, m, 0, yy, 0.18); pp.rotation.z = Math.PI / 2; g.add(pp); }
      for (const xx of [-1.2, 0, 1.2]) g.add(box(0.12, 0.5, 0.25, metalD, xx, 1.4, 0.1)); g.add(box(0.2, 0.2, 0.2, metalD, 0.6, 1.55, 0.2)); g.add(glowOnly(box(0.06, 0.06, 0.04, glow(pal.accent, 2.4), 0.6, 1.55, 0.31))); break; }
    case 'wallLamp': { g.add(box(0.3, 0.4, 0.12, metalD, 0, 1.7, 0.06)); g.add(box(0.36, 0.06, 0.3, metal, 0, 1.92, 0.15)); g.add(glowOnly(box(0.22, 0.16, 0.06, glow(pal.lightA, 3), 0, 1.72, 0.14)));
      out.light = { y: 1.8, color: pal.lightA, intensity: 1.5, dist: 4.5, flicker: 0.12, dz: 0.5 }; break; }
    case 'niche': { g.add(box(1.0, 1.9, 0.1, stoneD, 0, 0.95, 0.04)); g.add(box(1.15, 0.18, 0.3, stoneL, 0, 1.95, 0.12)); g.add(box(1.15, 0.2, 0.32, stoneL, 0, 0.1, 0.14));
      const st = cyl(0.12, 0.2, 0.8, 6, stone, 0, 0.6, 0.15); g.add(st); g.add(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.35, 6), stoneL)).position.set(0, 1.15, 0.15);
      g.add(glowOnly(box(0.08, 0.1, 0.08, glow(0xffb060, 3), -0.35, 0.3, 0.25))); out.light = { y: 0.6, color: 0xffb060, intensity: 0.7, dist: 2.4, flicker: 0.4, dz: 0.5 }; break; }
    case 'relief': { g.add(box(1.6, 1.4, 0.08, stoneD, 0, 1.2, 0.03)); for (let i = 0; i < 5; i++) g.add(box(0.12, 0.6 + (i % 2) * 0.4, 0.04, stoneL, -0.6 + i * 0.3, 1.2, 0.09));
      g.add(glowOnly(box(1.3, 0.05, 0.03, glow(pal.accent, 2.2), 0, 0.68, 0.09))); g.add(glowOnly(box(0.3, 0.3, 0.03, glow(pal.accent, 1.6), 0, 1.65, 0.09))).rotation.z = Math.PI / 4; break; }
    case 'screen': { g.add(box(1.1, 0.7, 0.08, metalD, 0, 1.55, 0.04)); const sc = glowOnly(box(0.95, 0.55, 0.02, glow(rng.pick([0x5ce6ff, 0x7cf2a0, 0xff9a3c]), 1.3), 0, 1.55, 0.09)); g.add(sc);
      for (let i = 0; i < 4; i++) g.add(glowOnly(box(rng.range(0.2, 0.7), 0.04, 0.01, glow(0xe8fbff, 1.8), -0.2 + rng.range(-0.15, 0.15), 1.7 - i * 0.1, 0.1)));
      g.add(box(0.06, 0.4, 0.06, metal, 0, 1.0, 0.04)); out.light = { y: 1.55, color: 0x5ce6ff, intensity: 0.7, dist: 3, flicker: 0.05, dz: 0.5 }; break; }
    case 'poster': { const pc = rng.pick([0xb8862a, 0x2c6a7a, 0x8a3a2a]); g.add(box(0.7, 1.0, 0.03, toon(0xd8d0b8), 0, 1.5, 0.02)); g.add(box(0.6, 0.45, 0.035, toon(pc), 0, 1.68, 0.025)); for (let i = 0; i < 3; i++) g.add(box(0.5 - i * 0.1, 0.05, 0.036, toon(0x2a2a2a), 0, 1.3 - i * 0.1, 0.026)); break; }
    case 'wallShelf': { g.add(box(1.3, 0.06, 0.32, metal, 0, 1.4, 0.16)); g.add(box(1.3, 0.06, 0.32, metal, 0, 1.9, 0.16)); for (let i = 0; i < 5; i++) g.add(box(0.16, rng.range(0.12, 0.28), 0.16, toon(rng.pick([0xc8c0b0, 0x5a7a8a, 0xb8862a, 0x6a4a3a])), -0.5 + i * 0.25, 1.5 + (i % 2) * 0.5, 0.16)); g.add(glowOnly(box(0.08, 0.08, 0.04, glow(0x7cf2a0, 2.5), 0.55, 1.97, 0.2))); break; }
    case 'wallVent': { g.add(box(1.0, 0.6, 0.1, metalD, 0, 0.5, 0.05)); for (let i = 0; i < 4; i++) g.add(box(0.9, 0.06, 0.08, metal, 0, 0.3 + i * 0.13, 0.1)); g.add(box(0.12, 1.8, 0.14, metal, 0.6, 0.9, 0.07)); break; }
    // ---------- biome scatter ----------
    case 'coral': { const cols = [0x2a8a8a, 0x3a6a8a, 0x6a4a8a]; for (let i = 0; i < rng.int(4, 7); i++) { const h = rng.range(0.2, 0.7); const c = cyl(0.05, 0.08, h, 5, toon(rng.pick(cols)), rng.range(-0.4, 0.4), h / 2, rng.range(-0.4, 0.4)); c.rotation.set(rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)); g.add(c);
        if (rng.chance(0.5)) g.add(glowOnly(new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), glow(0x5ce6ff, 2.4)))).position.set(c.position.x, h, c.position.z); } break; }
    case 'slag': { for (let i = 0; i < rng.int(3, 5); i++) { const r2 = rng.range(0.15, 0.35); const l = new THREE.Mesh(new THREE.DodecahedronGeometry(r2, 0), toon(0x1a1618)); l.position.set(rng.range(-0.4, 0.4), r2 * 0.5, rng.range(-0.4, 0.4)); l.scale.y = 0.6; l.castShadow = true; g.add(l); }
      g.add(glowOnly(box(0.5, 0.02, 0.06, glow(0xff6a1a, 2.6), 0, 0.03, 0))).rotation.y = rng.range(0, 3); out.light = { y: 0.3, color: 0xff6a1a, intensity: 0.6, dist: 2, flicker: 0.3 }; break; }
    // ---------- ship interior kit (The Last Ember) ----------
    case 'holotable': {
      g.add(cyl(1.1, 1.2, 0.7, 10, metalD, 0, 0.35, 0)); g.add(cyl(1.15, 1.15, 0.08, 10, metalL, 0, 0.72, 0)); g.add(glowOnly(cyl(0.95, 0.95, 0.03, 10, glow(0x5ce6ff, 0.9), 0, 0.77, 0)));
      const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), glow(0x5ce6ff, 1.6, { transparent: true, opacity: 0.55, additive: true })); holo.position.y = 1.5; g.add(holo);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.015, 4, 24), glow(0xff9a3c, 2)); ring.position.y = 1.5; ring.rotation.x = 1.2; g.add(ring);
      out.spin = [holo, ring]; out.light = { y: 1.6, color: 0x5ce6ff, intensity: 2.4, dist: 6 }; out.block = 1; break;
    }
    case 'chair': { g.add(box(0.5, 0.1, 0.5, metal, 0, 0.45, 0)); g.add(box(0.5, 0.6, 0.08, toon(0x6a5032), 0, 0.8, -0.22)); g.add(cyl(0.05, 0.05, 0.4, 6, metalD, 0, 0.2, 0)); break; }
    case 'table': { g.add(box(1.4, 0.08, 0.8, toonD(0x4a3a2c, 'bevel'), 0, 0.7, 0)); for (const sx of [-0.6, 0.6]) for (const sz of [-0.3, 0.3]) g.add(box(0.07, 0.7, 0.07, metalD, sx, 0.35, sz));
      g.add(box(0.14, 0.12, 0.14, toon(0xd8d0c0), -0.3, 0.8, 0.1)); g.add(box(0.12, 0.1, 0.12, toon(0x8a6a3a), 0.35, 0.79, -0.1)); g.add(box(0.36, 0.03, 0.26, toonD(0x7a8490, 'bevel'), -0.45, 0.755, -0.2)); g.add(box(0.36, 0.03, 0.26, toonD(0x7a8490, 'bevel'), 0.45, 0.755, 0.18)); g.add(cyl(0.08, 0.08, 0.02, 8, toon(0xe8e4dc), 0.45, 0.78, 0.18)); g.add(cyl(0.05, 0.04, 0.1, 6, toon(0x5ce6ff), -0.05, 0.8, -0.22)); g.add(glowOnly(box(0.06, 0.12, 0.06, glow(0xffb060, 3), 0.05, 0.82, 0)));
      out.light = { y: 1.0, color: 0xffb060, intensity: 0.8, dist: 2.5, flicker: 0.3 }; out.block = 1; break; }
    case 'stool': { g.add(cyl(0.18, 0.18, 0.08, 6, toonD(0x5a4632, 'bevel'), 0, 0.42, 0)); g.add(cyl(0.04, 0.06, 0.4, 5, metalD, 0, 0.2, 0)); break; }
    case 'bed': { g.add(box(0.9, 0.35, 1.9, metalD, 0, 0.18, 0)); g.add(box(0.85, 0.12, 1.8, toonD(0xd8dce0, 'bevel'), 0, 0.42, 0)); g.add(box(0.8, 0.1, 0.35, toon(0xeef0f2), 0, 0.52, -0.7)); g.add(box(0.86, 0.06, 1.0, toonD(0x2c5a6a, 'bevel'), 0, 0.5, 0.35)); out.block = 1; break; }
    case 'scanner': { g.add(box(1.0, 0.3, 2.0, metalD, 0, 0.15, 0)); g.add(box(1.1, 0.12, 0.2, metal, 0, 1.6, 0)); for (const sx of [-0.5, 0.5]) g.add(box(0.1, 1.6, 0.14, metal, sx, 0.8, 0));
      out.scan = glowOnly(box(0.9, 0.04, 0.08, glow(0x7cf2a0, 3), 0, 1.0, 0)); g.add(out.scan); g.add(box(0.8, 0.12, 1.8, toonD(0xc8d0d4, 'bevel'), 0, 0.36, 0));
      out.light = { y: 1.2, color: 0x7cf2a0, intensity: 1.4, dist: 4 }; out.block = 1; break; }
    case 'locker': { for (let i = 0; i < 3; i++) { g.add(box(0.42, 1.7, 0.45, toonD(i === 1 ? 0x3a4a5a : 0x34404e, 'bevel'), -0.44 + i * 0.44, 0.85, 0)); g.add(box(0.06, 0.12, 0.02, metalL, -0.34 + i * 0.44, 0.95, 0.23)); } out.block = 1; break; }
    case 'bunk': { for (const y of [0.35, 1.25]) { g.add(box(0.9, 0.1, 1.9, metalD, 0, y, 0)); g.add(box(0.85, 0.1, 1.8, toon(y > 1 ? 0x5a4a32 : 0x3a4a3a), 0, y + 0.1, 0)); } for (const sx of [-0.42, 0.42]) for (const sz of [-0.9, 0.9]) g.add(box(0.06, 1.5, 0.06, metal, sx, 0.75, sz)); out.block = 1; break; }
    case 'anvil': { g.add(box(0.5, 0.4, 0.5, metalD, 0, 0.2, 0)); g.add(box(0.9, 0.25, 0.4, metal, 0, 0.52, 0)); g.add(box(0.3, 0.15, 0.3, metal, 0.5, 0.58, 0)); g.add(box(0.06, 0.06, 0.5, toon(0x5a3a1a), -0.2, 0.7, 0.1)).rotation.y = 0.5; out.block = 1; break; }
    case 'furnace': { g.add(box(1.4, 1.6, 1.0, stoneD, 0, 0.8, 0)); g.add(box(1.5, 0.2, 1.1, metal, 0, 1.7, 0)); g.add(box(0.4, 1.0, 0.4, metalD, 0.35, 2.2, -0.2)); g.add(glowOnly(box(0.8, 0.5, 0.05, glow(0xff7a2a, 3.2), 0, 0.6, 0.5)));
      out.light = { y: 0.8, color: 0xff7a2a, intensity: 3.2, dist: 6, flicker: 0.25 }; out.emit = { type: 'flame', y: 1.0 }; out.block = 1; break; }
    case 'rack': { g.add(box(1.6, 0.08, 0.3, metalD, 0, 1.6, 0)); g.add(box(1.6, 0.08, 0.3, metalD, 0, 0.9, 0)); for (const sx of [-0.75, 0.75]) g.add(box(0.08, 1.8, 0.3, metal, sx, 0.9, 0));
      for (let i = 0; i < 3; i++) { g.add(box(0.1, 0.1, 0.8, metalD, -0.45 + i * 0.45, 1.25, 0.0)).rotation.x = Math.PI / 2; g.add(glowOnly(box(0.06, 0.06, 0.2, glow([0x5ce6ff, 0xff8a2a, 0xb48cff][i], 2.5), -0.45 + i * 0.45, 1.25, 0.12))); } out.block = 1; break; }
    case 'generator': { g.add(box(1.2, 1.0, 1.0, metalD, 0, 0.5, 0)); g.add(cyl(0.35, 0.35, 1.1, 8, metal, 0, 0.55, 0)).rotation.z = Math.PI / 2; for (let i = 0; i < 4; i++) g.add(box(0.05, 0.6, 1.02, metalL, -0.45 + i * 0.3, 0.5, 0));
      g.add(glowOnly(box(0.2, 0.08, 0.02, glow(0x7cf2a0, 2.5), 0.3, 0.85, 0.51))); out.emit = { type: 'sparks', y: 1.0 }; out.block = 1; break; }
    case 'cargo': { const cols = [0x5a4632, 0x3a5058, 0x5a5a3a]; for (let i = 0; i < 3; i++) { const px = (i % 2) * 0.95 - 0.45, py = 0.4 + (i === 2 ? 0.8 : 0), pz = i === 2 ? 0 : 0.1; g.add(box(0.9, 0.8, 0.9, toonD(cols[i], 'bevel'), px, py, pz));
        g.add(box(0.94, 0.07, 0.94, metalD, px, py + 0.3, pz)); g.add(box(0.94, 0.07, 0.94, metalD, px, py - 0.3, pz)); g.add(box(0.1, 0.82, 0.93, toon(0x2a221a), px, py, pz));
        g.add(box(0.4, 0.22, 0.02, toon(0xd8d0b8), px + 0.18, py, pz + 0.46)); g.add(box(0.26, 0.04, 0.025, toon(0xd9822b), px + 0.18, py + 0.02, pz + 0.47)); g.add(box(0.05, 0.05, 0.03, glow(0x7cf2a0, 2.4), px - 0.32, py + 0.2, pz + 0.47)); } out.block = 1; break; }
    case 'galley': { // mess-hall galley: counter, hot plates, pots, menu screen, steam
      g.add(box(3.0, 0.9, 0.8, metalD, 0, 0.45, 0)); g.add(box(3.1, 0.08, 0.9, metalL, 0, 0.92, 0)); for (let i = 0; i < 3; i++) g.add(box(0.8, 0.5, 0.04, toonD(0x3a4656, 'plate'), -1 + i, 0.45, 0.42));
      for (const px of [-0.9, 0.2]) { g.add(glowOnly(box(0.5, 0.03, 0.5, glow(0xff7a2a, 2.2), px, 0.97, 0))); g.add(cyl(0.2, 0.18, 0.28, 8, toonD(0x8a8a8a, 'bevel'), px, 1.12, 0)); }
      g.add(box(1.0, 0.6, 0.08, metalD, 1.0, 1.55, -0.38)); g.add(glowOnly(box(0.86, 0.46, 0.02, glow(0x7cf2a0, 1.4), 1.0, 1.55, -0.33)));
      for (let i = 0; i < 4; i++) g.add(glowOnly(box(0.5, 0.04, 0.01, glow(0xe8fff0, 1.8), 0.95, 1.7 - i * 0.1, -0.31)));
      out.emit = { type: 'steam', y: 1.3 }; out.light = { y: 1.4, color: 0xffb070, intensity: 2.0, dist: 4.5, flicker: 0.15 }; out.block = 1; break; }
    case 'bookshelf': { g.add(box(1.6, 2.0, 0.45, toonD(0x3a2c22, 'bevel'), 0, 1.0, 0)); const cols = [0xb8583a, 0x3c8a9a, 0xa8a050, 0x7a5aa8, 0xe0b870];
      for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < 7; i++) { const hgt = rng.range(0.32, 0.48); g.add(box(0.16, hgt, 0.34, toon(rng.pick(cols)), -0.6 + i * 0.2, 0.32 + r2 * 0.6 + hgt / 2, 0.04)); g.add(box(0.17, 0.035, 0.35, toon(0xe8dcc0), -0.6 + i * 0.2, 0.32 + r2 * 0.6 + hgt * 0.7, 0.045)); }
      g.add(glowOnly(box(0.12, 0.12, 0.12, glow(0x5ce6ff, 2.5), 0.6, 1.62, 0.18))); out.light = { y: 1.6, color: 0x5ce6ff, intensity: 0.8, dist: 2.5 }; out.block = 1; break; }
    case 'landingLight': { g.add(box(0.3, 0.1, 0.3, metalD, 0, 0.05, 0)); out.blink = glowOnly(box(0.16, 0.08, 0.16, glow(0xff9a3c, 3), 0, 0.12, 0)); g.add(out.blink); break; }
    case 'floorDecal': { const k = pal.decals ? rng.pick(pal.decals) : rng.pick(['drain', 'stain', 'stain', 'crack', 'crack', 'glyph']); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshToonMaterial({ map: decalTexture(k), transparent: true, depthWrite: false, gradientMap: null }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.008 + rng.next() * 0.002; m.receiveShadow = true; const sc = k === 'drain' ? 0.9 : rng.range(0.8, 1.6); m.scale.set(sc, sc, 1); g.add(m); break; }
    case 'skeleton': { // dead colonist remains with emergency beacon
      const bone = toon(0xb8b0a0);
      g.add(box(0.5, 0.12, 0.25, bone, 0, 0.06, 0)); g.add(box(0.18, 0.16, 0.18, bone, 0.35, 0.08, 0.05)); g.add(box(0.5, 0.06, 0.06, bone, -0.3, 0.03, 0.2)).rotation.y = 0.4;
      g.add(box(0.2, 0.1, 0.14, metalD, -0.1, 0.05, -0.3)); g.add(glowOnly(box(0.06, 0.04, 0.06, glow(0xffb02a, 3), -0.1, 0.12, -0.3)));
      out.light = { y: 0.3, color: 0xffb02a, intensity: 0.5, dist: 1.6, flicker: 0.9 }; out.lore = true; break;
    }
  }
  return out;
}
