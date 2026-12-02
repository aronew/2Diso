import * as THREE from 'three';
import { floorTexture, wallTexture, plateTexture, solidNoise } from '../render/textures.js';
import { toon, glow } from '../render/materials.js';
import { fbm } from '../core/rng.js';
// Tile grid world: geometry is generated from the grid as merged quads with world-space UVs.
export const T = { VOID: 0, FLOOR: 1, WALL: 2, LOW: 3, DOOR: 4, HAZARD: 5, BRIDGE: 6 };
export const WALL_H = 2.6, LOW_H = 0.55, CLIFF = 5;

class QuadBuf {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  quad(a, b, c, d, n, uvs, shade = 1) {
    for (const [p, t] of [[a, uvs[0]], [b, uvs[1]], [c, uvs[2]], [a, uvs[0]], [c, uvs[2]], [d, uvs[3]]]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(t[0], t[1]); if (Array.isArray(shade)) this.col.push(shade[0], shade[1], shade[2]); else this.col.push(shade, shade, shade);
    }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.computeBoundingSphere(); return g; }
}

export class World {
  constructor(w, h, pal, seed = 1) {
    this.w = w; this.h = h; this.pal = pal; this.seed = seed;
    this.grid = new Uint8Array(w * h); this.height = new Float32Array(w * h); this.tag = new Int16Array(w * h).fill(-1);
    this.group = new THREE.Group(); this.dynamic = [];
    this.locked = new Set(); // door tile indices that are blocking
  }
  idx(x, z) { return z * this.w + x; }
  in(x, z) { return x >= 0 && z >= 0 && x < this.w && z < this.h; }
  get(x, z) { return this.in(x, z) ? this.grid[z * this.w + x] : T.VOID; }
  set(x, z, v) { if (this.in(x, z)) this.grid[z * this.w + x] = v; }
  isWalkable(x, z) { const t = this.get(x, z); if (t === T.DOOR) return !this.locked.has(this.idx(x, z)); return t === T.FLOOR || t === T.HAZARD || t === T.BRIDGE; }
  blocksShot(x, z) { const t = this.get(x, z); if (t === T.DOOR) return this.locked.has(this.idx(x, z)); return t === T.WALL || t === T.LOW; }
  walkableAt(px, pz) { return this.isWalkable(Math.floor(px), Math.floor(pz)); }
  // circle vs grid, axis-separated push-out
  moveCircle(pos, vx, vz, r, canFall = false) {
    const res = { hitX: false, hitZ: false };
    pos.x += vx; if (this.circleBlocked(pos.x, pos.z, r)) { pos.x -= vx; res.hitX = true; // slide a bit to corner-correct
      for (const s of [0.08, -0.08]) if (!this.circleBlocked(pos.x + vx, pos.z + s, r)) { pos.z += s * 0.5; break; } }
    pos.z += vz; if (this.circleBlocked(pos.x, pos.z, r)) { pos.z -= vz; res.hitZ = true;
      for (const s of [0.08, -0.08]) if (!this.circleBlocked(pos.x + s, pos.z + vz, r)) { pos.x += s * 0.5; break; } }
    return res;
  }
  circleBlocked(x, z, r) {
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
    for (let tz = z0; tz <= z1; tz++) for (let tx = x0; tx <= x1; tx++) {
      if (this.isWalkable(tx, tz)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1)), cz = Math.max(tz, Math.min(z, tz + 1));
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return true;
    }
    return false;
  }
  // DDA ray vs shot-blocking tiles; returns distance to hit or max
  raycast(x, z, dx, dz, max) {
    let tx = Math.floor(x), tz = Math.floor(z); const sx = Math.sign(dx), sz = Math.sign(dz);
    const tdx = Math.abs(1 / (dx || 1e-9)), tdz = Math.abs(1 / (dz || 1e-9));
    let mx = (sx > 0 ? tx + 1 - x : x - tx) * tdx, mz = (sz > 0 ? tz + 1 - z : z - tz) * tdz; let d = 0;
    while (d < max) {
      if (mx < mz) { d = mx; mx += tdx; tx += sx; } else { d = mz; mz += tdz; tz += sz; }
      if (this.blocksShot(tx, tz)) return Math.min(d, max);
    }
    return max;
  }
  /* movement line: true if a circle of radius r can walk straight from a to b (low cover and pits block walking but not shots) */
  walkLine(ax, az, bx, bz, r) { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.4); for (let i = 1; i <= n; i++) { const t = i / n; if (this.circleBlocked(ax + dx * t, az + dz * t, r)) return false; } return true; }
  los(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.01) return true; return this.raycast(ax, az, dx / L, dz / L, L) >= L - 0.01; }

  // macro floor variation: material zones from low-frequency noise, worn traffic lanes, grime at wall edges
  floorShade(x, z) {
    const n = fbm(x * 0.085, z * 0.085, this.seed + 91, 3), lane = Math.abs(fbm(x * 0.05, z * 0.05, this.seed + 7, 2) - 0.5);
    const P = this.plateFloor; // ship decks are dark navy: zones need stronger value + hue shifts to read
    let c = n < 0.4 ? (P ? [0.74, 0.92, 0.98] : [0.8, 0.83, 0.88]) : n > 0.6 ? (P ? [1.16, 1.1, 1.0] : [1.07, 1.03, 0.96]) : [0.97, 0.97, 0.97];
    if (lane < 0.035) c = P ? [1.22, 1.12, 1.0] : c.map((v) => v * 1.12);
    let wall1 = false, wall2 = false;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const t = this.get(x + dx, z + dz); if (t === T.WALL) { if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) wall1 = true; else wall2 = true; } }
    const k = wall1 ? 0.7 : wall2 ? 0.86 : 1; return c.map((v) => Math.round(v * k * 20) / 20);
  }
  build(opts = {}) {
    const pal = this.pal, s = this.seed; this.plateFloor = !!opts.plate;
    const tex = {
      floor: opts.plate ? plateTexture(pal, s + 1) : floorTexture(pal, s + 1, 'slab'),
      floor3: opts.plate ? plateTexture(pal, s + 13) : floorTexture(pal, s + 11, 'slab'),
      floor2: opts.plate ? floorTexture({ ...pal, floor: pal.floor.map(c => c) }, s + 7, 'grate') : floorTexture(pal, s + 5, 'slab'),
      wall: wallTexture(pal, s + 2, opts.plate ? 'tech' : 'stone'),
      cap: solidNoise(pal.wall.slice(2, 5), s + 3, 32, 0.25),
      rock: solidNoise(pal.rock, s + 4, 32, 0.3),
      hazard: solidNoise(pal.hazard || [0x4a1e04, 0xa8500c, 0xe08a1c, 0xffc860], s + 6, 32, 0.18),
    };
    for (const t of Object.values(tex)) t.repeat.set(1, 1);
    const B = { floor: new QuadBuf(), floor2: new QuadBuf(), floor3: new QuadBuf(), wall: new QuadBuf(), cap: new QuadBuf(), rock: new QuadBuf(), low: new QuadBuf(), hazard: new QuadBuf(), trim: new QuadBuf() };
    const U = 1 / 8; const W = this.w, H = this.h;
    const solid = (t) => t === T.WALL;
    this.wallHeights = new Float32Array(W * H);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const t = this.get(x, z); if (t === T.VOID) continue;
      const x1 = x + 1, z1 = z + 1;
      if (t === T.FLOOR || t === T.DOOR || t === T.HAZARD || t === T.BRIDGE) {
        const tg = this.tag[this.idx(x, z)]; let fb = t === T.HAZARD ? B.hazard : (tg & 1) ? B.floor2 : (tg >= 0 && ((tg >> 1) % 3) === 2) ? B.floor3 : B.floor;
        if (this.plateFloor && t !== T.HAZARD) { const zn = fbm(x * 0.085, z * 0.085, this.seed + 91, 3), ln = Math.abs(fbm(x * 0.05, z * 0.05, this.seed + 7, 2) - 0.5); let nearWall = false; for (let dz = -2; dz <= 2 && !nearWall; dz++) for (let dx = -2; dx <= 2; dx++) if (this.get(x + dx, z + dz) === T.WALL) { nearWall = true; break; }
          fb = ln < 0.06 ? B.floor3 : (zn < 0.36 && nearWall) || zn < 0.27 ? B.floor2 : B.floor; } // plate dominant; grating clusters near walls (<~25%); bright worn lanes // ship decks: zones swap material, not just tint
        const y = t === T.HAZARD ? -0.08 : 0;
        fb.quad([x, y, z], [x, y, z1], [x1, y, z1], [x1, y, z], [0, 1, 0], [[x * U, z * U], [x * U, z1 * U], [x1 * U, z1 * U], [x1 * U, z * U]], this.floorShade(x, z));
        // cliff sides facing camera (+x / +z) when neighbour is void
        if (this.get(x + 1, z) === T.VOID) B.rock.quad([x1, y, z1], [x1, -CLIFF, z1], [x1, -CLIFF, z], [x1, y, z], [1, 0, 0], [[z1 * U * 2, 0], [z1 * U * 2, -CLIFF * U * 2], [z * U * 2, -CLIFF * U * 2], [z * U * 2, 0]]);
        if (this.get(x, z + 1) === T.VOID) B.rock.quad([x, y, z1], [x, -CLIFF, z1], [x1, -CLIFF, z1], [x1, y, z1], [0, 0, 1], [[x * U * 2, 0], [x * U * 2, -CLIFF * U * 2], [x1 * U * 2, -CLIFF * U * 2], [x1 * U * 2, 0]]);
        // trim lip where floor meets void (bright edge reads platform boundary)
        if (this.get(x + 1, z) === T.VOID) B.trim.quad([x1 - 0.06, 0.02, z], [x1 - 0.06, 0.02, z1], [x1, 0.02, z1], [x1, 0.02, z], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]]);
        if (this.get(x, z + 1) === T.VOID) B.trim.quad([x, 0.02, z1 - 0.06], [x, 0.02, z1], [x1, 0.02, z1], [x1, 0.02, z1 - 0.06], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]]);
      }
      if (t === T.WALL || t === T.LOW) {
        // cutaway: walls in front of floor (toward camera) are drawn low so play stays visible
        let h = t === T.LOW ? LOW_H : WALL_H;
        if (t === T.WALL) {
          const front = [[-1, 0], [0, -1], [-1, -1], [-2, 0], [0, -2], [-2, -1], [-1, -2]].some(([dx, dz]) => { const n = this.get(x + dx, z + dz); return n !== T.WALL && n !== T.VOID && n !== T.LOW; });
          if (front) h = 0.7;
          if (opts.wallVar) h += ((x * 7 + z * 13) % 5 === 0 && h > 1) ? 0.6 : 0;
        }
        this.wallHeights[this.idx(x, z)] = h;
        const capB = t === T.LOW ? B.low : B.cap, sideB = t === T.LOW ? B.low : B.wall;
        capB.quad([x, h, z], [x, h, z1], [x1, h, z1], [x1, h, z], [0, 1, 0], [[x * U * 4, z * U * 4], [x * U * 4, z1 * U * 4], [x1 * U * 4, z1 * U * 4], [x1 * U * 4, z * U * 4]]);
        const nx = this.get(x + 1, z), nz = this.get(x, z + 1);
        const nxH = nx === T.WALL || nx === T.LOW ? (this.wallHeights[this.idx(x + 1, z)] || 0) : 0; // not yet known; approximate by drawing full
        const bot = (n) => (n === T.VOID ? -CLIFF : 0);
        if (!solid(nx) || t === T.LOW) sideB.quad([x1, h, z1], [x1, bot(nx), z1], [x1, bot(nx), z], [x1, h, z], [1, 0, 0], [[z1 * U, h * U], [z1 * U, bot(nx) * U], [z * U, bot(nx) * U], [z * U, h * U]], 0.85);
        if (!solid(nz) || t === T.LOW) sideB.quad([x, h, z1], [x, bot(nz), z1], [x1, bot(nz), z1], [x1, h, z1], [0, 0, 1], [[x * U, h * U], [x * U, bot(nz) * U], [x1 * U, bot(nz) * U], [x1 * U, h * U]]);
        // back faces are only visible where a taller wall stands next to a shorter one; emit the -x/-z faces when neighbour isn't wall
        const px = this.get(x - 1, z), pz = this.get(x, z - 1);
        if (px !== T.WALL && px !== T.VOID) sideB.quad([x, h, z], [x, 0, z], [x, 0, z1], [x, h, z1], [-1, 0, 0], [[z * U, h * U], [z * U, 0], [z1 * U, 0], [z1 * U, h * U]], 0.7);
        if (pz !== T.WALL && pz !== T.VOID) sideB.quad([x1, h, z], [x1, 0, z], [x, 0, z], [x, h, z], [0, 0, -1], [[x1 * U, h * U], [x1 * U, 0], [x * U, 0], [x * U, h * U]], 0.7);
      }
    }
    // second pass: wall sides next to shorter walls (cutaway step) so tops never float
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      if (this.get(x, z) !== T.WALL) continue; const h = this.wallHeights[this.idx(x, z)];
      for (const [dx, dz, n] of [[1, 0, [1, 0, 0]], [0, 1, [0, 0, 1]]]) {
        if (this.get(x + dx, z + dz) !== T.WALL) continue; const h2 = this.wallHeights[this.idx(x + dx, z + dz)];
        if (h2 >= h - 0.01) continue;
        if (dx) B.wall.quad([x + 1, h, z + 1], [x + 1, h2, z + 1], [x + 1, h2, z], [x + 1, h, z], n, [[(z + 1) * U, h * U], [(z + 1) * U, h2 * U], [z * U, h2 * U], [z * U, h * U]], 0.85);
        else B.wall.quad([x, h, z + 1], [x, h2, z + 1], [x + 1, h2, z + 1], [x + 1, h, z + 1], n, [[x * U, h * U], [x * U, h2 * U], [(x + 1) * U, h2 * U], [(x + 1) * U, h * U]]);
      }
    }
    const mats = {
      floor: toon(0xffffff, { map: tex.floor }), floor2: toon(0xffffff, { map: tex.floor2 }), floor3: toon(0xe8e4dc, { map: tex.floor3 }), wall: toon(0xffffff, { map: tex.wall }),
      cap: toon(0xffffff, { map: tex.cap }), rock: toon(0x8a8a9a, { map: tex.rock }), low: toon(0xd0c8c0, { map: tex.wall }),
      _vc: null,
      hazard: new THREE.MeshBasicMaterial({ map: tex.hazard, color: new THREE.Color(2.2, 1.3, 0.8) }), trim: glow(pal.accent, 1.4),
    };
    for (const k of ['floor', 'floor2', 'floor3']) { mats[k] = mats[k].clone(); mats[k].vertexColors = true; }
    if (opts.plate) { mats.floor2.color.setRGB(0.82, 1.0, 1.08); mats.floor3.color.setRGB(1.5, 1.4, 1.24); } // teal grating fields / worn bright traffic lanes
    for (const k of Object.keys(B)) {
      if (!B[k].pos.length) continue;
      const m = new THREE.Mesh(B[k].geo(), mats[k]); m.receiveShadow = k !== 'trim' && k !== 'hazard'; m.castShadow = k === 'wall' || k === 'cap' || k === 'low';
      if (k === 'trim') m.layers.set(1);
      this.group.add(m);
    }
    this.tex = tex; this.mats = mats;
    return this.group;
  }
  dispose() { this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); for (const t of Object.values(this.tex || {})) t.dispose(); }
}
