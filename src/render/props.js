import * as THREE from 'three';
import { toon, glow } from './materials.js';
// Procedural prop library. Each builder returns { obj, light?, emit?, block? }.
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.set(x, y, z); g.castShadow = true; g.receiveShadow = true; return g; };
const cyl = (rt, rb, h, seg, m, x = 0, y = 0, z = 0) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); g.position.set(x, y, z); g.castShadow = true; g.receiveShadow = true; return g; };
const glowOnly = (o) => { o.castShadow = false; o.receiveShadow = false; return o; };

export function makeProp(kind, pal, rng) {
  const g = new THREE.Group(); const stone = toon(pal.wall[4]), stoneD = toon(pal.wall[3]), stoneL = toon(pal.wall[5]);
  const metal = toon(0x3a4656), metalD = toon(0x232b36), metalL = toon(0x6a7a8a), acc = pal.accent;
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
      out.light = { y: 1.3, color: 0xff8a3a, intensity: 2.6, dist: 6, flicker: 0.35 }; out.emit = { type: 'flame', y: 1.0 }; out.block = 1; break;
    }
    case 'console': {
      g.add(box(0.9, 0.8, 0.5, metalD, 0, 0.4, 0)); const top = box(0.9, 0.1, 0.6, metal, 0, 0.85, 0.05); top.rotation.x = -0.4; g.add(top);
      const sc = glowOnly(box(0.7, 0.45, 0.04, glow(acc, 1.8), 0, 1.15, -0.12)); sc.rotation.x = -0.25; g.add(sc); g.add(box(0.8, 0.55, 0.06, metalD, 0, 1.15, -0.16)).rotation.x = -0.25;
      out.light = { y: 1.2, color: acc, intensity: 1.0, dist: 3.2, flicker: 0.1 }; out.block = 1; break;
    }
    case 'crate': {
      const s = rng.range(0.55, 0.8); g.add(box(s, s, s, toon(0x4a3a2a), 0, s / 2, 0)); g.add(box(s + 0.04, 0.08, s + 0.04, metalD, 0, s * 0.8, 0)); g.add(box(s + 0.04, 0.08, s + 0.04, metalD, 0, s * 0.2, 0));
      if (rng.chance(0.5)) { const s2 = s * 0.7; const c = box(s2, s2, s2, toon(0x5a4632), 0.05, s + s2 / 2, 0); c.rotation.y = 0.4; g.add(c); }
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
      const pts = []; for (let i = 0; i < 6; i++) pts.push(new THREE.Vector3(i * 0.35 - 0.9, 0.04, Math.sin(i * 1.3) * 0.3));
      const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.05, 4), metalD); t.receiveShadow = true; g.add(t);
      const t2 = t.clone(); t2.position.z = 0.2; t2.scale.x = -1; g.add(t2); break;
    }
    case 'lamp': {
      g.add(cyl(0.06, 0.08, 2.2, 6, metalD, 0, 1.1, 0)); g.add(box(0.5, 0.06, 0.12, metal, 0.2, 2.2, 0)); g.add(glowOnly(box(0.18, 0.12, 0.18, glow(pal.lightA, 3), 0.4, 2.12, 0)));
      out.light = { y: 2.0, color: pal.lightA, intensity: 1.8, dist: 5.5, flicker: 0.05 }; out.block = 1; g.position.x -= 0.2; break;
    }
    case 'banner': {
      g.add(box(0.08, 2.6, 0.08, metalD, -0.5, 1.3, 0)); g.add(box(0.08, 2.6, 0.08, metalD, 0.5, 1.3, 0)); g.add(box(1.1, 0.08, 0.08, metal, 0, 2.55, 0));
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7, 1, 6), toon(0x7a1a24, { side: THREE.DoubleSide })); cloth.position.set(0, 1.65, 0); cloth.castShadow = true; g.add(cloth);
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
    case 'skeleton': { // dead colonist remains with emergency beacon
      const bone = toon(0xb8b0a0);
      g.add(box(0.5, 0.12, 0.25, bone, 0, 0.06, 0)); g.add(box(0.18, 0.16, 0.18, bone, 0.35, 0.08, 0.05)); g.add(box(0.5, 0.06, 0.06, bone, -0.3, 0.03, 0.2)).rotation.y = 0.4;
      g.add(box(0.2, 0.1, 0.14, metalD, -0.1, 0.05, -0.3)); g.add(glowOnly(box(0.06, 0.04, 0.06, glow(0xff3a4a, 3), -0.1, 0.12, -0.3)));
      out.light = { y: 0.3, color: 0xff3a4a, intensity: 0.5, dist: 1.6, flicker: 0.9 }; out.lore = true; break;
    }
  }
  return out;
}
