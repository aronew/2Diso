import * as THREE from 'three';
import { World, T } from './world.js';
import { makeProp } from '../render/props.js';
import { glow, toon, toonD } from '../render/materials.js';
import { RNG } from '../core/rng.js';
import { cbox } from '../render/geo.js';
import { markCharacter } from '../render/pipeline.js';
import { PAL } from '../data/palettes.js';
// Builds playable spaces: procedural dungeons, The Last Ember hub, and the training deck.

export function buildDungeonLevel(game, d) {
  const pal = PAL[d.planet]; const W = new World(d.W, d.H, pal, d.genSeed % 1000);
  W.grid.set(d.grid); W.tag.set(d.tag);
  const lv = { world: W, pal, props: [], interact: [], emitters: [], sway: [], barriers: new Map(), kind: 'dungeon', dungeon: d };
  W.build({ wallVar: true });
  const rng = new RNG(d.genSeed);
  for (const p of d.props) placeProp(game, lv, p, rng);
  // barrier meshes on doors (shown when a room locks)
  const bm = barrierMaterial();
  for (const b of d.bridges) for (const [x, z, rid] of b.doors) {
    const horiz = d.grid[z * d.W + x - 1] === 4 || d.grid[z * d.W + x + 1] === 4; // door row runs along x
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.4), bm); m.position.set(x + 0.5, 0.7, z + 0.5); if (!horiz) m.rotation.y = Math.PI / 2; m.visible = false; m.layers.set(1); m.renderOrder = 6; game.scene.add(m);
    if (!lv.barriers.has(rid)) lv.barriers.set(rid, []); lv.barriers.get(rid).push({ x, z, mesh: m });
  }
  lv.barrierMat = bm;
  // a few scattered landmark obelisks floating in the void for depth/parallax
  addVoidDressing(game, lv, rng, d.W, d.H);
  addUnderlay(game, lv, d.planet, d.W, d.H);
  return lv;
}

export function barrierMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uT; varying vec2 vUv; void main(){ float scan = step(0.5, fract(vUv.y*9. - uT*2.)); float edge = step(0.92, vUv.y) + step(vUv.y, 0.04);
      float side = step(0.94, vUv.x) + step(vUv.x, 0.06); float a = (0.05 + scan*0.07) * (1.-vUv.y*0.7) + (edge + side)*0.45; gl_FragColor = vec4(vec3(1.4,0.45,0.08)*a, 1.); }` });
}
function placeProp(game, lv, p, rng) {
  const W = lv.world, pal = lv.pal;
  const special = { shrine: 1, vendor: 1, chest: 1, terminal: 1, dropship: 1, station: 1, npc: 1, dummy: 1 };
  if (special[p.kind]) return placeInteractable(game, lv, p, rng);
  const pr = makeProp(p.kind, pal, rng); pr.obj.position.set(p.x, 0, p.z); if (!['banner', 'arch', 'statue', 'wallPipe', 'wallLamp', 'niche', 'relief'].includes(p.kind)) pr.obj.rotation.y = rng.int(0, 3) * Math.PI / 2 + (p.kind === 'crate' ? rng.range(-0.3, 0.3) : 0);
  game.scene.add(pr.obj); lv.props.push(pr.obj);
  if (pr.light) { const dz = pr.light.dz || 0, ry = p.rot || 0; game.lights.addStatic(p.x + Math.sin(ry) * dz, pr.light.y, p.z + Math.cos(ry) * dz, pr.light.color, pr.light.intensity, pr.light.dist, pr.light.flicker || 0); }
  if (pr.emit) lv.emitters.push({ ...pr.emit, x: p.x, z: p.z, acc: Math.random() });
  if (pr.sway) lv.sway.push(pr.sway);
  if (pr.spin) (lv.spin ||= []).push(...pr.spin);
  if (pr.scan) (lv.scan ||= []).push(pr.scan);
  if (pr.blink) (lv.blink ||= []).push(pr.blink);
  if (p.rot !== undefined) pr.obj.rotation.y = p.rot;
  if (pr.explosive) lv.interact.push({ kind: 'barrel', x: p.x, z: p.z, obj: pr.obj, hp: 20, passive: true });
}

function npcModel(colors) {
  const g = new THREE.Group(); const m = (c) => toonD(c, 'bevel');
  const b = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(cbox(w, h, d), mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  for (const s of [-1, 1]) b(0.13, 0.6, 0.15, m(colors.legs), 0.1 * s, 0.3, 0);
  b(0.36, 0.46, 0.24, m(colors.body), 0, 0.85, 0); b(0.38, 0.12, 0.26, m(colors.trim), 0, 0.66, 0);
  for (const s of [-1, 1]) { const a = b(0.1, 0.42, 0.11, m(colors.body), 0.24 * s, 0.82, 0); a.rotation.z = 0.12 * s; }
  b(0.2, 0.22, 0.2, m(colors.skin), 0, 1.22, 0);
  if (colors.hair) b(0.22, 0.08, 0.22, m(colors.hair), 0, 1.36, -0.01);
  if (colors.hat) b(0.3, 0.06, 0.3, m(colors.hat), 0, 1.36, 0);
  if (colors.visor) b(0.16, 0.04, 0.02, glow(colors.visor, 2.5), 0, 1.24, 0.11).castShadow = false;
  if (colors.apron) b(0.3, 0.4, 0.02, m(colors.apron), 0, 0.75, 0.13);
  return g;
}
export const NPCS = {
  venn: { name: 'Captain Oda Venn', role: 'Bridge', colors: { legs: 0x22262e, body: 0x2c3e5a, trim: 0xc8a24a, skin: 0xb07a5a, hair: 0xd8d8d8 } },
  hollis: { name: 'Hollis', role: 'Forge', colors: { legs: 0x2a2018, body: 0x4a3a2a, trim: 0x8a6a3a, skin: 0x8a5a3a, hair: 0x1a1210, apron: 0x3a2418 } },
  juno: { name: 'JUNO-7', role: 'Engineering', colors: { legs: 0x3a4250, body: 0x6a7a8a, trim: 0xd9822b, skin: 0x8a9aaa, visor: 0x5ce6ff } },
  iru: { name: 'Dr. Sabe Iru', role: 'Medbay', colors: { legs: 0x2a3036, body: 0xc8d0d4, trim: 0x5ce6ff, skin: 0xd0a080, hair: 0x2a1a3a } },
  pell: { name: 'Pell', role: 'Quartermaster', colors: { legs: 0x2a2a22, body: 0x5a5a3a, trim: 0x8a2a2a, skin: 0xc09070, hat: 0x3a3a2a } },
  wren: { name: 'Wren', role: 'Survivor', colors: { legs: 0x2a2a3a, body: 0x6a3a4a, trim: 0xd8a0a0, skin: 0xe0b090, hair: 0xb04a2a } },
  tallow: { name: 'Old Tallow', role: 'Survivor', colors: { legs: 0x22201a, body: 0x3a4a3a, trim: 0x6a7a5a, skin: 0x9a7050, hair: 0xe8e8e0 } },
  ksi: { name: 'Ksi', role: 'Survivor', colors: { legs: 0x1a2a2a, body: 0x2a5a5a, trim: 0x9dffe6, skin: 0x6a5040, hair: 0x0a0a0a } },
};

function placeInteractable(game, lv, p, rng) {
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z); game.scene.add(g); lv.props.push(g);
  const it = { ...p, obj: g, used: false };
  const acc = lv.pal.accent;
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  switch (p.kind) {
    case 'shrine': { box(1.2, 0.3, 1.2, toon(lv.pal.wall[3]), 0, 0.15, 0); box(0.6, 1.1, 0.6, toon(lv.pal.wall[4]), 0, 0.85, 0); it.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), glow(0x7cf2a0, 3)); it.gem.position.y = 1.8; g.add(it.gem);
      game.lights.addStatic(p.x, 1.8, p.z, 0x7cf2a0, 2.5, 6); it.label = 'Ember Shrine: restore 40% HP'; break; }
    case 'vendor': { const npc = npcModel(NPCS.pell.colors); markCharacter(npc, 3); g.add(npc); box(1.6, 0.8, 0.6, toon(0x3a2e24), 0, 0.4, 0.8); box(1.7, 0.08, 0.7, toon(0x5a4632), 0, 0.82, 0.8); box(0.3, 0.3, 0.3, glow(0xffd36a, 1.5), -0.4, 1.0, 0.8);
      game.lights.addStatic(p.x, 2, p.z + 0.8, 0xffb060, 2.2, 5, 0.1); it.label = 'Pell\'s Drop-Cache: trade Ash'; break; }
    case 'chest': { const c = toon(p.rare ? 0x5a3a6a : 0x3a4a5a); box(1.0, 0.55, 0.65, c, 0, 0.28, 0); it.lid = box(1.04, 0.16, 0.7, toon(0x2a2e36), 0, 0.62, 0); it.glowM = glow(p.rare ? 0xb48cff : 0xffd36a, 2.5); box(0.7, 0.06, 0.02, it.glowM, 0, 0.4, 0.34);
      game.lights.addStatic(p.x, 0.8, p.z, p.rare ? 0xb48cff : 0xffd36a, 1.6, 3.5); it.label = p.rare ? 'Sealed Relic Cache' : 'Salvage Cache'; break; }
    case 'terminal': { const pr = makeProp('console', lv.pal, rng); g.add(pr.obj); game.lights.addStatic(p.x, 1.2, p.z, acc, 1.5, 4, 0.2); it.label = 'Colony Terminal: recover memory'; break; }
    case 'dropship': { buildDropship(g, lv.pal); game.lights.addStatic(p.x, 2.5, p.z, 0xffb060, 2, 7); it.label = p.label || 'Dropship: return to The Last Ember'; it.radius = 3.4;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -1; dx <= 1; dx++) lv.world.set(Math.floor(p.x) + dx, Math.floor(p.z) + dz, T.LOW); for (const dx of [-3, -2, 2, 3]) lv.world.set(Math.floor(p.x) + dx, Math.floor(p.z) - 1, T.LOW); break; }
    case 'station': { const pr = makeProp(p.model || 'console', lv.pal, rng); g.add(pr.obj); if (pr.light) game.lights.addStatic(p.x, pr.light.y, p.z, pr.light.color, pr.light.intensity, pr.light.dist, pr.light.flicker || 0); it.label = p.label; break; }
    case 'npc': { const npc = npcModel(NPCS[p.npc].colors); markCharacter(npc, 3); g.add(npc); it.npcModel = npc; it.label = NPCS[p.npc].name + ' - ' + NPCS[p.npc].role; g.rotation.y = p.rot || 0; break; }
    case 'dummy': { const mat = toon(0x8a7a5a); box(0.1, 1.0, 0.1, toon(0x3a2a1a), 0, 0.5, 0); box(0.5, 0.6, 0.3, mat, 0, 1.1, 0); box(0.3, 0.3, 0.3, mat, 0, 1.55, 0); box(0.9, 0.1, 0.1, toon(0x3a2a1a), 0, 1.2, 0); it.label = 'Training Dummy'; it.passive = true; break; }
  }
  if (p.block !== false && p.kind !== 'dummy') lv.world.set(Math.floor(p.x), Math.floor(p.z), T.LOW);
  lv.interact.push(it); return it;
}

export function buildDropship(g, pal) { // "Cinderwing" drop-shuttle: cockpit canopy, swept wings, twin nacelles, landing gear, ramp
  const hull = toonD(0x484e5a), hullD = toonD(0x2c313a), dark = toonD(0x1a1d24), plate = toonD(0x9a9488), ochre = toon(0xc8a060);
  const b = (w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(cbox(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  // fuselage (tapered via stacked boxes)
  b(1.7, 0.9, 2.6, hull, 0, 1.15, -0.2); b(1.4, 0.7, 1.0, hull, 0, 1.15, 1.45); b(1.0, 0.5, 0.6, hullD, 0, 1.1, 2.2);
  b(1.75, 0.12, 2.65, hullD, 0, 1.62, -0.2); b(0.18, 0.04, 2.4, ochre, 0.5, 1.69, -0.3); b(0.18, 0.04, 2.4, ochre, -0.5, 1.69, -0.3); // cream racing stripes only
  // cockpit canopy
  const can = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.32, 0.75), glow(0x5ce6ff, 1.1)); can.position.set(0, 1.5, 1.55); can.rotation.x = -0.35; g.add(can); for (const sx of [-0.44, 0, 0.44]) b(0.08, 0.38, 0.8, dark, sx, 1.52, 1.55, -0.35); /* canopy frame */ b(1.0, 0.08, 0.95, dark, 0, 1.72, 1.45, -0.35);
  // wings with panel stripes
  for (const s of [-1, 1]) { b(1.9, 0.14, 1.3, hullD, 1.7 * s, 1.15, -0.5, 0, 0.15 * s, -0.06 * s); b(1.6, 0.03, 0.18, ochre, 1.8 * s, 1.24, -0.2, 0, 0.15 * s, -0.06 * s); b(0.5, 0.03, 0.12, plate, 2.4 * s, 1.24, -0.85, 0, 0.15 * s);
    // nacelles
    b(0.6, 0.6, 1.6, dark, 2.25 * s, 1.0, -0.6); b(0.64, 0.12, 1.62, plate, 2.25 * s, 1.3, -0.6); const eg = b(0.46, 0.46, 0.08, glow(0xff8a2a, 3), 2.25 * s, 1.0, -1.42); eg.castShadow = false;
    b(0.12, 0.5, 0.12, dark, 0.6 * s, 0.4, 0.9); b(0.12, 0.5, 0.12, dark, 0.6 * s, 0.4, -1.1); b(0.3, 0.08, 0.4, dark, 0.6 * s, 0.12, 0.9); b(0.3, 0.08, 0.4, dark, 0.6 * s, 0.12, -1.1); }
  // tail fin + nav lights
  b(0.14, 0.9, 0.9, hull, 0, 1.95, -1.25, -0.25); b(0.16, 0.2, 0.5, ochre, 0, 2.2, -1.4, -0.25);
  b(0.08, 0.08, 0.08, glow(0x7cf2a0, 3), 3.5, 1.2, -0.5).castShadow = false; b(0.08, 0.08, 0.08, glow(0xff9a3c, 3), -3.5, 1.2, -0.5).castShadow = false;
  // rear ramp lowered
  b(1.1, 0.08, 1.3, hullD, 0, 0.42, -2.0, 0.55); b(1.0, 0.02, 0.1, ochre, 0, 0.47, -1.6, 0.55);
}

// Biome layer beneath the platforms: drowned sea (Thessa), lava sea (Marrow), dust canyon (Kharon)
function addUnderlay(game, lv, planet, W, H) {
  const geo = new THREE.PlaneGeometry(W + 80, H + 80); geo.rotateX(-Math.PI / 2);
  const common = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
  const noise = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }`;
  let mat, y, layer = 1;
  if (planet === 'thessa') {
    y = -0.42; layer = 0;
    // land mask + distance-to-shore field (tiles) for foam and depth falloff
    const Wd = lv.world.w, Hd = lv.world.h, dist = new Float32Array(Wd * Hd).fill(99), q = [];
    for (let i = 0; i < Wd * Hd; i++) if (lv.world.grid[i] !== 0) { dist[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % Wd, z = (i / Wd) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= Wd || nz >= Hd) continue; const j = nz * Wd + nx; if (dist[j] > dist[i] + 1) { dist[j] = dist[i] + 1; q.push(j); } } }
    const data = new Uint8Array(Wd * Hd * 4); for (let i = 0; i < Wd * Hd; i++) { data[i * 4] = dist[i] === 0 ? 255 : 0; data[i * 4 + 1] = Math.min(255, dist[i] * 32); data[i * 4 + 3] = 255; }
    const landTex = new THREE.DataTexture(data, Wd, Hd); landTex.magFilter = THREE.LinearFilter; landTex.minFilter = THREE.LinearFilter; landTex.needsUpdate = true;
    mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uLand: { value: landTex }, uSize: { value: new THREE.Vector2(Wd, Hd) } }, vertexShader: common, fragmentShader: `uniform float uT; uniform sampler2D uLand; uniform vec2 uSize; varying vec3 vW; ${noise}
      void main(){ vec2 p = floor(vW.xz * 16.) / 16.; // texel-snapped to the 16 texel/unit surface density
        vec2 luv = p / uSize; vec4 L = texture2D(uLand, luv);
        float shore = L.g * 255. / 32.; // tiles from land (blurred)
        float c1 = n(p * 0.9 + vec2(uT * 0.25, uT * 0.1)), c2 = n(p * 1.3 - vec2(uT * 0.18, -uT * 0.22));
        float band = step(0.955, fract((c1 + c2) * 3. + uT * 0.12));
        vec3 shallow = vec3(0.045, 0.12, 0.13), deep = vec3(0.004, 0.022, 0.03);
        vec3 col = mix(shallow, deep, smoothstep(0.2, 3.5, shore)) + vec3(0.1, 0.45, 0.5) * band * (1. - smoothstep(1., 6., shore)) * 0.6;
        // foam: animated 1px lace where water meets stone
        float edge = L.r; float foam = step(0.18, edge) * step(edge, 0.62) * step(0.35, n(p * 4. + uT * 0.8));
        col = mix(col, vec3(0.55, 0.85, 0.85), foam * 0.85);
        float spark = step(0.9996, h(floor(vW.xz * 8.) + floor(uT * 1.5))) * (1. - smoothstep(0., 4., shore));
        gl_FragColor = vec4(col + vec3(0.6, 1.3, 1.4) * spark, 1.); }` });
  } else if (planet === 'marrow') {
    y = -7;
    mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: common, fragmentShader: `uniform float uT; varying vec3 vW; ${noise}
      // voronoi crust plates drifting over a three-tone molten flow
      vec2 cell(vec2 p){ vec2 i = floor(p); float md = 9.; vec2 mv = vec2(0.); for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(float(x),float(y)); vec2 o = vec2(h(i+g), h(i+g+17.)); o = 0.5 + 0.35*sin(uT*0.15 + 6.28*o); vec2 r = g + o - fract(p); float d = dot(r,r); if (d < md) { md = d; mv = i + g; } } return vec2(sqrt(md), h(mv)); }
      void main(){ vec2 p = floor(vW.xz * 8.) / 8.; vec2 flow = p + vec2(uT * 0.12, uT * 0.05);
        vec2 warp = vec2(n(p * 0.15 + 3.), n(p * 0.15 - 7.)) * 2.5; vec2 c = cell((flow + warp) * (0.28 + 0.14 * n(p * 0.05))); float crack = smoothstep(0.30, 0.42, c.x); // 1 inside plate, 0 at seams
        float heat = n(vec2(p.x * 0.25, p.y * 1.2) - vec2(uT * 0.25, 0.)) * 0.6 + n(p * 1.7 + uT * 0.3) * 0.4; // stretched = flow streaks
        vec3 molten = heat > 0.62 ? vec3(2.2, 1.1, 0.25) : heat > 0.45 ? vec3(1.4, 0.4, 0.06) : vec3(0.7, 0.12, 0.03);
        vec3 crust = mix(vec3(0.05, 0.035, 0.035), vec3(0.11, 0.06, 0.05), c.y) * (0.85 + 0.15 * step(0.5, fract(c.y * 7.)));
        float plate = crack * step(0.25, c.y); // some cells are open molten pools
        vec3 col = mix(molten, crust, plate);
        float rim = step(0.3, c.x) * step(c.x, 0.36) * step(0.25, c.y); col = mix(col, vec3(0.012, 0.008, 0.01), rim); // 1px dark crack edge
        col += vec3(0.35, 0.12, 0.04) * step(0.36, c.x) * step(c.x, 0.4) * step(0.25, c.y); // hot lip
        float ember = step(0.9985, h(floor(vW.xz * 8.) + floor(uT * 4.))) * (1. - plate);
        gl_FragColor = vec4(col + vec3(2.5, 1.6, 0.6) * ember, 1.); }` });
  } else {
    y = -9;
    mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, vertexShader: common, fragmentShader: `uniform float uT; varying vec3 vW; ${noise}
      void main(){ vec2 p = floor(vW.xz * 4.) / 4.; float d = n(p * 0.08 + vec2(uT * 0.03, uT * 0.012)) * 0.65 + n(p * 0.22 - uT * 0.02) * 0.35;
        float band = step(0.5, fract(d * 5.)); // contour bands = drifting dust strata
        vec3 col = mix(vec3(0.012, 0.009, 0.007), vec3(0.06, 0.038, 0.022), smoothstep(0.4, 0.85, d)) * (0.85 + band * 0.15);
        gl_FragColor = vec4(col, 1.); }` });
  }
  const m = new THREE.Mesh(geo, mat); m.position.set(W / 2, y, H / 2); m.layers.set(layer); m.receiveShadow = false; game.scene.add(m); lv.props.push(m); lv.underlay = mat;
}
function addVoidDressing(game, lv, rng, W, H) {
  const pal = lv.pal; const stone = toon(pal.wall[2]), stoneL = toon(pal.wall[3]);
  for (let i = 0; i < 26; i++) {
    const x = rng.range(-10, W + 10), z = rng.range(-10, H + 10); const tx = Math.floor(x), tz = Math.floor(z);
    if (lv.world.get(tx, tz) !== 0) continue; let near = false; for (let dz = -4; dz <= 4 && !near; dz++) for (let dx = -4; dx <= 4 && !near; dx++) if (lv.world.get(tx + dx, tz + dz) !== 0) near = true; if (near) continue;
    const g = new THREE.Group(); const s = rng.range(0.8, 2.6); const y = rng.range(-6, -2.5);
    const rock = new THREE.Mesh(new THREE.ConeGeometry(s, s * 2.2, 5), stone); rock.rotation.x = Math.PI; rock.position.y = -s; rock.castShadow = false; g.add(rock);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(s, s * 0.95, 0.3, 5), stoneL); g.add(top);
    if (rng.chance(0.4)) { const ob = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 2 * s, 0.4 * s), stoneL); ob.position.y = s; g.add(ob); const gl = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 0.12, 0.42 * s), glow(pal.accent, 2)); gl.position.y = s * 1.2; g.add(gl); }
    g.position.set(x, y, z); g.rotation.y = rng.range(0, 6); game.scene.add(g); lv.props.push(g); lv.floaters = lv.floaters || []; lv.floaters.push({ g, y, ph: rng.range(0, 6) });
  }
}

// ---------------- THE LAST EMBER (hub) ----------------
export const HUB_STATIONS = {
  bridge: { label: 'Bridge: Star Chart & Missions', model: 'console' }, hangar: { label: 'Hangar: Deploy Dropship' }, forge: { label: 'Forge: Weapons & Upgrades', model: 'brazier' },
  engineering: { label: 'Engineering: Reactor & Ship', model: 'pipes' }, medbay: { label: 'Medbay: Ash Core Analysis', model: 'console' }, training: { label: 'Training Deck: Combat Lab', model: 'console' },
  armory: { label: 'Armory: Loadout', model: 'console' }, quarters: { label: 'Crew Log & Quests', model: 'console' },
};
export function buildHubLevel(game, save) {
  const pal = PAL.hub; const Wd = 64, Hd = 46; const W = new World(Wd, Hd, pal, 77);
  const rect = (x0, z0, w, h) => { for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) W.set(x, z, (x === x0 || z === z0 || x === x0 + w - 1 || z === z0 + h - 1) ? T.WALL : T.FLOOR); };
  const open = (x0, z0, w, h, t = T.FLOOR) => { for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) W.set(x, z, t); };
  rect(20, 1, 24, 10); // bridge
  rect(21, 11, 22, 15); // atrium / mess
  rect(2, 12, 18, 12); // forge & armory
  rect(44, 12, 18, 12); // engineering
  rect(2, 26, 18, 12); // medbay
  rect(44, 26, 18, 12); // crew quarters
  rect(20, 27, 24, 17); // hangar
  // connections
  open(30, 9, 4, 4); open(18, 16, 5, 3); open(41, 16, 5, 3); open(30, 24, 4, 5); open(10, 22, 3, 6); open(52, 22, 3, 6); open(18, 31, 4, 3); open(42, 31, 4, 3);
  // hangar launch bay: open to void on the front edge (dropship pad)
  open(25, 43, 14, 1, T.VOID); for (let x = 25; x < 39; x++) W.set(x, 42, T.FLOOR);
  // viewport windows in the bridge (void inside walls) so the planet below is visible
  open(23, 2, 4, 2, T.VOID); open(37, 2, 4, 2, T.VOID);
  // grate floor variety
  for (let z = 0; z < Hd; z++) for (let x = 0; x < Wd; x++) W.tag[z * Wd + x] = ((x >> 2) + (z >> 2)) % 3 === 0 ? 1 : 0;
  // mess tables (low)
  
  const lv = { world: W, pal, props: [], interact: [], emitters: [], sway: [], barriers: new Map(), kind: 'hub' };
  W.build({ plate: true });
  const rng = new RNG(77);
  const S = (key, x, z, extra = {}) => placeProp(game, lv, { kind: 'station', station: key, label: HUB_STATIONS[key].label, model: HUB_STATIONS[key].model, x, z, ...extra }, rng);
  S('bridge', 32, 4.5); S('forge', 6.5, 15.5); S('armory', 13.5, 15.5); S('engineering', 52.5, 15.5); S('medbay', 7.5, 30.5); S('quarters', 52.5, 30.5); S('training', 15.5, 34.5);
  placeProp(game, lv, { kind: 'dropship', station: 'hangar', label: HUB_STATIONS.hangar.label, x: 32, z: 37 }, rng);
  const N = (npc, x, z, rot = 0) => placeProp(game, lv, { kind: 'npc', npc, x, z, rot }, rng);
  N('venn', 29.5, 5.5, 0.3); N('hollis', 8.5, 17.5, 0.6); N('juno', 50.5, 17.5, -0.6); N('iru', 10.5, 31.5, 0.4); N('pell', 26.5, 34.5, 0.8);
  // rescued crew appear in the mess as the game progresses (unlocks reflected in hub)
  const crewSpots = { wren: [27.5, 18.5, 1.2], tallow: [36.5, 18.5, -1.2], ksi: [31.5, 22.5, 3] };
  for (const c of save.crew) if (crewSpots[c]) N(c, ...crewSpots[c]);
  // decor
  const P = (kind, x, z) => placeProp(game, lv, { kind, x, z }, rng);
  for (const [x, z] of [[21.5, 2.5], [42.5, 2.5], [22.5, 9.5], [41.5, 9.5]]) P('lamp', x, z);
  P('console', 26.5, 7.5); P('console', 37.5, 7.5); P('crate', 22.5, 41.5); P('crate', 23.5, 40.5); P('barrel', 41.5, 41.5); P('crate', 41.5, 29.5); P('barrel', 22.5, 29.5);
  P('pipes', 46.5, 13.5); P('pipes', 59.5, 13.5); P('vent', 55.5, 20.5); P('brazier', 3.5, 13.5); P('crate', 17.5, 22.5); P('banner', 32, 12.5);
  P('lamp', 3.5, 36.5); P('console', 4.5, 27.5); P('crate', 60.5, 36.5); P('plant', 46.5, 36.5); P('lamp', 60.5, 27.5);
  const R = (kind, x, z, rot) => placeProp(game, lv, { kind, x, z, rot }, rng);
  // bridge: star-chart holotable, command chair, window consoles
  R('holotable', 32, 7.5); R('chair', 34.5, 6.5, -0.8); R('console', 24.5, 4.5); R('console', 39.5, 4.5); R('locker', 42, 8.5, -Math.PI / 2);
  // forge & armory
  R('furnace', 4.5, 19.5, Math.PI / 2); R('anvil', 8.5, 20.5, 0.3); R('rack', 16.5, 13.5); R('rack', 12, 13.5); R('cargo', 17, 21);
  // engineering
  R('generator', 47.5, 20.5); R('generator', 60, 21, Math.PI / 2); R('pipes', 53.5, 13.5);
  // medbay
  R('scanner', 5.5, 31, 0); R('bed', 13.5, 28.5); R('bed', 16.5, 28.5); R('locker', 4, 35.5, Math.PI / 2); R('plant', 17.5, 35.5);
  // crew quarters & mess
  R('bunk', 47, 28.5); R('bunk', 50, 28.5); R('locker', 59.5, 33, -Math.PI / 2); R('table', 55.5, 34.5);
  for (const [x, z] of [[24.5, 15.5], [27.5, 15.5], [24.5, 19.5], [27.5, 19.5], [36.5, 15.5], [39.5, 15.5], [36.5, 19.5], [39.5, 19.5]]) R('stool', x, z);
  // side-room density pass (round-16 minor): wall-hugging clusters; door lanes + station approaches kept clear
  for (const [kind, x, z, rot] of [
    ['crate', 15.5, 21.5], ['barrel', 3.5, 16.5], ['barrel', 3.6, 17.3], ['cables', 12.5, 20.5, 0.6], ['table', 14.5, 19.5], ['crate', 9.5, 13.4], ['lamp', 18.5, 21.5], ['locker', 18.4, 13.6, -Math.PI / 2], // forge & armory
    ['console', 49.5, 13.5], ['cargo', 59.5, 16.5], ['crate', 58.5, 13.6], ['barrel', 45.5, 21.5], ['barrel', 46.3, 21.8], ['cables', 57.5, 21.6, 1.0], ['rack', 45.6, 14.2, Math.PI / 2], ['lamp', 60.5, 14.5], // engineering
    ['bed', 13.5, 34.6], ['table', 9.5, 35.5], ['locker', 5.3, 35.5, Math.PI / 2], ['crate', 3.6, 33.5], ['barrel', 8.5, 27.6], ['plant', 3.6, 29.2], ['console', 15.2, 31], // medbay
    ['bunk', 57, 28.5], ['stool', 54.4, 35.4], ['stool', 56.6, 35.4], ['bookshelf', 60.4, 30, -Math.PI / 2], ['crate', 45.6, 35.5], ['cables', 49, 34, 0.5], ['barrel', 47.6, 35.6], ['plant', 45.6, 27.6], // crew quarters
  ]) R(kind, x, z, rot);
  // hangar: cargo, landing lights along the pad
  R('cargo', 23.5, 32); R('cargo', 40.5, 33); R('generator', 41.5, 38.5);
  for (let x = 26; x < 39; x += 3) { R('landingLight', x + 0.5, 41.5); }
  // reactor core in engineering — scales with reactor upgrades
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 2.4, 8), glow(0xff8a2a, 1.6 + save.reactor * 0.7)); core.position.set(56.5, 1.2, 18.5); game.scene.add(core); lv.props.push(core); W.set(56, 18, T.LOW); W.set(57, 18, T.LOW); W.set(56, 19, T.LOW); W.set(57, 19, T.LOW);
  for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.08, 4, 16), toon(0x6a7a8a)); ring.rotation.x = Math.PI / 2; ring.position.set(56.5, 0.4 + i * 0.8, 18.5); game.scene.add(ring); lv.props.push(ring); }
  game.lights.addStatic(56.5, 1.5, 18.5, 0xff8a2a, 3 + save.reactor, 8, 0.08); lv.reactor = core;
  // ambient ship lights
  for (const [x, z, c] of [[32, 18, 0xffd0a0], [11, 18, 0xffa870], [53, 18, 0x9ae0ff], [11, 32, 0xb8f4e8], [53, 32, 0xffd0a8], [32, 34, 0xffe0c0], [32, 6, 0x9aeeff], [28, 22, 0xffc080], [36, 22, 0xffc080], [32, 39, 0xffe0c0], [11, 22, 0xffb070], [53, 22, 0x9ae0ff]]) game.lights.addStatic(x, 3.2, z, c, 3.4, 12);
  for (const [x, z] of [[26, 17.5], [38, 17.5]]) { R('table', x, z); }
  // wall dressing on every camera-facing wall run
  const kinds = ['wallPipe', 'screen', 'poster', 'wallLamp', 'wallShelf', 'wallVent', 'poster', 'screen', 'wallShelf'];
  const used = new Set(lv.interact.map((it) => Math.floor(it.x) + ',' + Math.floor(it.z)));
  let k = 0;
  for (let z = 1; z < Hd - 1; z++) for (let x = 2; x < Wd - 2; x += 1) {
    if (W.get(x, z) !== T.WALL || W.get(x, z + 1) !== T.FLOOR || W.get(x - 1, z) !== T.WALL || W.get(x + 1, z) !== T.WALL) continue;
    if ((x + z * 3) % 3 !== 0 || used.has(x + ',' + (z + 1))) continue; R(kinds[k++ % kinds.length], x + 0.5, z + 1.02, 0);
  }
  for (let x = 1; x < Wd - 1; x++) for (let z = 2; z < Hd - 2; z += 1) {
    if (W.get(x, z) !== T.WALL || W.get(x + 1, z) !== T.FLOOR || W.get(x, z - 1) !== T.WALL || W.get(x, z + 1) !== T.WALL) continue;
    if ((z + x * 3) % 3 !== 0 || used.has((x + 1) + ',' + z)) continue; R(kinds[k++ % kinds.length], x + 1.02, z + 0.5, Math.PI / 2);
  }
  // painted deck markings: hangar pad outline + hazard chevrons, walkway lines
  const paint = (x0, z0, w, h, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toon(col)); m.rotation.x = -Math.PI / 2; m.position.set(x0 + w / 2, 0.006, z0 + h / 2); m.receiveShadow = true; game.scene.add(m); lv.props.push(m); };
  paint(27, 33.4, 10, 0.12, 0xb8862a); paint(27, 40.5, 10, 0.12, 0xb8862a); paint(27, 33.4, 0.12, 7.2, 0xb8862a); paint(36.9, 33.4, 0.12, 7.2, 0xb8862a);
  for (let i = 0; i < 6; i++) paint(26 + i * 2.2, 41.9, 1.0, 0.3, i % 2 ? 0x2a2a2a : 0xc8902a);
  // worn walkway paint: dashed 2-3px off-white strokes that stop short of walls and props
  // one purposeful route: hangar pad -> mess -> bridge. Solid worn edge lines + long dashes (value ~0.45)
  for (const ex of [30.3, 33.6]) paint(ex, 10.5, 0.1, 22, 0x5c5a54);
  for (let z = 11; z < 32; z += 1.25) paint(31.85, z, 0.1, 0.95, 0x6e6a60);
  // deck clutter: hoses, toolboxes, fuel drums, oil puddles
  for (const [kind, x, z, rot] of [['cables', 24.5, 36.5, 0.4], ['cables', 39.5, 30.5, 1.2], ['barrel', 24.5, 29.5], ['barrel', 25.3, 29.8], ['crate', 38.5, 41.5], ['crate', 6.5, 22.5], ['barrel', 47.5, 13.5], ['cables', 50.5, 22.5, 0.2], ['crate', 15.5, 27.5], ['cables', 8.5, 36.5, 2.0], ['rubble', 59.5, 24.5], ['crate', 45.5, 34.5]]) R(kind, x, z, rot);
  // hero prop: maintenance gantry over the hangar with a hoisted engine, work lights and chain
  { const G = new THREE.Group(); G.position.set(40, 0, 37); const st = toonD(0x3a404a), y = toon(0xc8902a);
    for (const [px, pz] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]]) { const c = new THREE.Mesh(cbox(0.22, 3.4, 0.22), st); c.position.set(px, 1.7, pz); c.castShadow = true; G.add(c); }
    for (const pz of [-1.2, 1.2]) { const bm = new THREE.Mesh(cbox(3.5, 0.25, 0.25), st); bm.position.set(0, 3.45, pz); bm.castShadow = true; G.add(bm); }
    const tr = new THREE.Mesh(cbox(0.4, 0.25, 2.7), y); tr.position.set(0.3, 3.45, 0); G.add(tr);
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 0.05), st); ch.position.set(0.3, 2.7, 0); G.add(ch);
    const eng = new THREE.Group(); eng.position.set(0.3, 1.6, 0); G.add(eng);
    eng.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.3, 10), toonD(0x5a6270))).rotation.z = Math.PI / 2;
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.3, 10), glow(0xff8a2a, 1.6)); noz.rotation.z = Math.PI / 2; noz.position.x = -0.75; eng.add(noz);
    for (let i = 0; i < 3; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 4, 12), toon(0x2a2e36)); r.rotation.y = Math.PI / 2; r.position.x = -0.4 + i * 0.4; eng.add(r); }
    eng.traverse((o) => { if (o.isMesh) o.castShadow = true; }); game.scene.add(G); lv.props.push(G);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 0], [0, -1], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) W.set(40 + dx, 37 + dz, T.LOW);
    game.lights.addStatic(40, 3.2, 37, 0xffd8a0, 3.4, 7); game.lights.addStatic(38.5, 0.8, 37, 0xff8a2a, 1.2, 3, 0.2); }
  for (const [kind, x, z, rot] of [['galley', 24.8, 21.6], ['cargo', 27.5, 24.4], ['plant', 30.5, 24.6], ['barrel', 29.2, 24.4],  ['bookshelf', 22.6, 15.8, Math.PI / 2], ['plant', 22.5, 12.5], ['plant', 41.5, 12.5], ['crate', 23.5, 21.5], ['barrel', 40.5, 23.5], ['stool', 29.5, 21.5], ['stool', 34.5, 21.5], ['table', 32, 21.5], ['console', 41.5, 14.5, -Math.PI / 2], ['cables', 26.5, 23.5, 0.6]]) R(kind, x, z, rot);
  { const rugTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const q = c.getContext('2d'); q.fillStyle = '#4a2c24'; q.fillRect(0, 0, 64, 32); q.fillStyle = '#6a3e2c'; q.fillRect(2, 2, 60, 28); q.fillStyle = '#b8862a'; for (let i = 0; i < 64; i += 4) { q.fillRect(i, 4, 2, 1); q.fillRect(i + 2, 27, 2, 1); } q.fillStyle = '#2c4a52'; q.fillRect(8, 9, 48, 14); q.fillStyle = '#c8a060'; q.fillRect(30, 12, 4, 8); q.fillRect(26, 15, 12, 2);
      const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    for (const [rx, rz] of [[26, 17.5], [38, 17.5]]) { const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), toon(0xffffff, { map: rugTex })); rug.rotation.x = -Math.PI / 2; rug.position.set(rx, 0.006, rz); rug.receiveShadow = true; game.scene.add(rug); lv.props.push(rug); } }
  for (const [ax, az] of [[26, 17.5], [38, 17.5], [24.8, 21.6]]) game.lights.addStatic(ax, 1.6, az, 0xffb878, 2.2, 4.5, 0.08);
  { const hubPal = { ...pal, decals: ['tyre', 'tape', 'fluid', 'stain', 'drain', 'crack'] }; const dr = new RNG(991);
    for (let i = 0; i < 70; i++) { const x = dr.int(2, Wd - 3), z = dr.int(2, Hd - 3); if (W.get(x, z) !== T.FLOOR) continue; const pr = makeProp('floorDecal', hubPal, dr); pr.obj.position.set(x + 0.5, 0, z + 0.5); pr.obj.rotation.y = dr.int(0, 3) * Math.PI / 2; game.scene.add(pr.obj); lv.props.push(pr.obj); } }
  const puddle = (x, z, r) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 8), toon(0x0c1016)); m.rotation.x = -Math.PI / 2; m.scale.y = 0.6; m.position.set(x, 0.007, z); game.scene.add(m); lv.props.push(m); };
  puddle(26.5, 38.5, 0.7); puddle(37.5, 31.5, 0.5); puddle(54.5, 21.5, 0.6); puddle(8.5, 20.5, 0.5);
  lv.spawn = { x: 32, z: 30 };
  lv.planetView = true;
  lv.areas = [['BRIDGE', 20, 1, 24, 10], ['MESS HALL', 21, 11, 22, 15], ['FORGE & ARMORY', 2, 12, 18, 12], ['ENGINEERING', 44, 12, 18, 12], ['MEDBAY', 2, 26, 18, 12], ['CREW QUARTERS', 44, 26, 18, 12], ['HANGAR', 20, 27, 24, 17]];
  return lv;
}

// ---------------- TRAINING DECK ----------------
export function buildLabLevel(game) {
  const pal = PAL.hub; const W = new World(30, 26, { ...pal, accent: 0xff9a3c }, 31);
  for (let z = 1; z < 25; z++) for (let x = 1; x < 29; x++) W.set(x, z, (x === 1 || z === 1 || x === 28 || z === 24) ? T.WALL : T.FLOOR);
  for (const [x, z] of [[8, 8], [9, 8], [20, 8], [20, 9], [8, 17], [21, 17], [22, 17]]) W.set(x, z, T.LOW);
  for (let z = 11; z < 15; z++) for (let x = 13; x < 17; x++) W.set(x, z, T.VOID); // central pit for knockback testing
  for (let z = 0; z < 26; z++) for (let x = 0; x < 30; x++) W.tag[z * 30 + x] = (x + z) % 7 === 0 ? 1 : 0;
  const lv = { world: W, pal: W.pal, props: [], interact: [], emitters: [], sway: [], barriers: new Map(), kind: 'lab' };
  W.build({ plate: true }); const rng = new RNG(31);
  const P = (kind, x, z) => placeProp(game, lv, { kind, x, z }, rng);
  for (const [x, z] of [[2.5, 2.5], [27.5, 2.5], [2.5, 22.5]]) P('lamp', x, z);
  P('pillar', 6.5, 2.5); P('pillar', 12.5, 2.5); P('pillar', 18.5, 2.5); P('pillar', 24.5, 2.5);
  placeProp(game, lv, { kind: 'station', station: 'labSpawner', label: 'Simulation Console: spawn enemies', model: 'console', x: 4.5, z: 4.5 }, rng);
  placeProp(game, lv, { kind: 'station', station: 'labExit', label: 'Exit to The Last Ember', model: 'console', x: 25.5, z: 21.5 }, rng);
  placeProp(game, lv, { kind: 'station', station: 'labWeapon', label: 'Weapon Rack: swap weapon archetype', model: 'console', x: 4.5, z: 21.5 }, rng);
  for (const [x, z] of [[18.5, 5.5], [21.5, 5.5], [24.5, 5.5]]) placeProp(game, lv, { kind: 'dummy', x, z }, rng);
  for (const [x, z, c] of [[8, 6, 0xffb070], [22, 6, 0x9ae8ff], [8, 20, 0x9ae8ff], [22, 20, 0xffb070], [15, 13, 0xffffff]]) game.lights.addStatic(x, 3.2, z, c, 3.4, 12);
  lv.spawn = { x: 15, z: 19 };
  return lv;
}
