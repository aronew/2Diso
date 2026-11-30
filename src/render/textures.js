import * as THREE from 'three';
import { RNG, fbm, noise2, clamp } from '../core/rng.js';
// Procedural pixel textures. 16 texels per world unit; each texture spans 8x8 world units (128px)
// so repetition is not obvious. All colours come from a per-planet palette ramp.
export const TEXELS = 16;
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function ramp(cols, t) { t = clamp(t, 0, 0.9999) * (cols.length - 1); const i = Math.floor(t); return mix(cols[i], cols[i + 1], t - i); }
// quantise a colour to the nearest step of a ramp (keeps textures in-palette)
function stepRamp(cols, t) { const i = clamp(Math.round(t * (cols.length - 1)), 0, cols.length - 1); return cols[i]; }

class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.ctx = this.c.getContext('2d'); this.img = this.ctx.createImageData(w, h); this.d = this.img.data; }
  set(x, y, c, a = 255) { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; const i = (y * this.w + x) * 4; this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; this.d[i + 3] = a; }
  get(x, y) { x = ((x % this.w) + this.w) % this.w; y = ((y % this.h) + this.h) % this.h; const i = (y * this.w + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2]]; }
  shade(x, y, k) { const c = this.get(x, y); this.set(x, y, [c[0] * k, c[1] * k, c[2] * k]); }
  tex(repeat = true) {
    this.ctx.putImageData(this.img, 0, 0);
    const t = new THREE.CanvasTexture(this.c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t;
  }
}

// --- floor: irregular monumental slabs with bevel highlights, cracks, inlaid circuit lines
export function floorTexture(pal, seed = 1, style = 'slab') {
  const S = 128, p = new Pix(S, S), rng = new RNG(seed);
  const base = pal.floor.map(hex), accent = hex(pal.accent), grime = hex(pal.grime);
  // partition into slabs: 2x2 / 2x1 / 1x1 world-tile blocks (32/16 px)
  const owner = new Int32Array(S * S).fill(-1); const slabs = [];
  for (let by = 0; by < S; by += 16) for (let bx = 0; bx < S; bx += 16) {
    if (owner[by * S + bx] >= 0) continue;
    let w = 16, h = 16; const r = rng.next();
    if (style !== 'grate') { if (r < 0.35 && bx + 32 <= S && by + 32 <= S && owner[by * S + bx + 16] < 0 && owner[(by + 16) * S + bx] < 0 && owner[(by + 16) * S + bx + 16] < 0) { w = 32; h = 32; } else if (r < 0.55 && bx + 32 <= S && owner[by * S + bx + 16] < 0) w = 32; else if (r < 0.7 && by + 32 <= S && owner[(by + 16) * S + bx] < 0) h = 32; }
    const id = slabs.length; slabs.push({ x: bx, y: by, w, h, tone: rng.range(0.25, 0.75), worn: rng.next(), inlay: rng.chance(0.05) });
    for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) owner[y * S + x] = id;
  }
  for (const s of slabs) {
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
      const lx = x - s.x, ly = y - s.y;
      const n = fbm(x * 0.09, y * 0.09, seed, 3) * 0.5 + noise2(x * 0.5, y * 0.5, seed + 3) * 0.12;
      let t = s.tone * 0.6 + n * 0.55 - 0.12;
      // bevel: light top-left, dark bottom-right, gap line
      if (lx === 0 || ly === 0) t = 0.02; else if (lx === 1 || ly === 1) t += 0.22; else if (lx === s.w - 1 || ly === s.h - 1) t -= 0.18;
      let c = stepRamp(base, clamp(t, 0, 1));
      // grime pooling near seams
      const seam = Math.min(lx, ly, s.w - 1 - lx, s.h - 1 - ly);
      if (seam < 3 && noise2(x * 0.7, y * 0.7, seed + 9) > 0.55) c = mix(c, grime, 0.35);
      if (style === 'grate' && lx > 2 && ly > 2 && lx < s.w - 3 && ly < s.h - 3 && (lx % 3 === 0)) c = mix(c, [0, 0, 0], 0.38);
      if (pal.sand) { const sn = fbm(x * 0.04, y * 0.04, seed + 21, 3); if (sn > 0.6) c = mix(c, hex(sn > 0.66 ? pal.sand : pal.sandD), Math.min(1, (sn - 0.6) * 8) * 0.55); }
      p.set(x, y, c);
    }
    // carved inlay: concentric glyph ring / circuit lines
    if (s.inlay && s.w === 32 && s.h === 32) {
      const cx = s.x + 16, cy = s.y + 16;
      for (let a = 0; a < 64; a++) { const an = (a / 64) * Math.PI * 2; for (const rr of [9, 12]) { const x = Math.round(cx + Math.cos(an) * rr), y = Math.round(cy + Math.sin(an) * rr); p.set(x, y, mix(p.get(x, y), [0, 0, 0], 0.45)); } }
      for (let i = -2; i <= 2; i++) { p.set(cx + i, cy, mix(accent, [0, 0, 0], 0.5)); p.set(cx, cy + i, mix(accent, [0, 0, 0], 0.5)); }
    }
  }
  // cracks
  for (let k = 0; k < 14; k++) {
    let x = rng.int(0, S), y = rng.int(0, S), dx = rng.pick([-1, 1]), dy = rng.pick([-1, 1]); const len = rng.int(5, 18);
    for (let i = 0; i < len; i++) { p.shade(x, y, 0.45); p.shade(x + 1, y, 0.85); if (rng.chance(0.5)) x += dx; else y += dy; if (rng.chance(0.15)) dx = -dx; }
  }
  // scattered pebbles / ash flecks
  for (let k = 0; k < 140; k++) { const x = rng.int(0, S), y = rng.int(0, S); p.set(x, y, mix(p.get(x, y), rng.chance(0.5) ? grime : base[base.length - 1], 0.5)); }
  return p.tex();
}

// --- wall face: ashlar masonry with a carved frieze band & a tech seam
export function wallTexture(pal, seed = 2, style = 'stone') {
  const S = 128, p = new Pix(S, S), rng = new RNG(seed);
  const base = pal.wall.map(hex), accent = hex(pal.accent);
  let rowY = 0, row = 0;
  while (rowY < S) {
    const rh = row % 4 === 1 ? 8 : rng.pick([12, 16, 16, 20]); let x = rng.int(-20, 0);
    while (x < S) {
      const bw = rng.int(14, 30), tone = rng.range(0.3, 0.75);
      for (let y = rowY; y < Math.min(S, rowY + rh); y++) for (let xx = x; xx < x + bw; xx++) {
        const lx = xx - x, ly = y - rowY; let t = tone + fbm(xx * 0.12, y * 0.12, seed, 3) * 0.35 - 0.18;
        if (lx === 0 || ly === 0) t = 0.0; else if (ly === 1) t += 0.25; else if (ly === rh - 1 || lx === bw - 1) t -= 0.2;
        if (row % 4 === 1 && style === 'stone') { // frieze: repeating carved chevrons
          const m = (xx + 64) % 8; if (ly > 1 && ly < rh - 1 && (m === ly || m === 8 - ly)) t -= 0.3;
        }
        p.set(xx, y, stepRamp(base, clamp(t, 0, 1)));
      }
      x += bw;
    }
    rowY += rh; row++;
  }
  if (style === 'tech') {
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x++) { p.set(x, y + 4, mix(accent, [0, 0, 0], 0.3)); p.set(x, y + 5, [10, 14, 20]); }
    for (let k = 0; k < 6; k++) { const vx = rng.int(0, S - 12), vy = rng.int(0, S - 8); for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) if (y % 2 === 0) p.shade(vx + x, vy + y, 0.4); }
  }
  // drips & weathering streaks (vertical)
  for (let k = 0; k < 18; k++) { const x = rng.int(0, S), y0 = rng.int(0, S), len = rng.int(6, 30); for (let i = 0; i < len; i++) p.shade(x, y0 + i, 0.78 + i / len * 0.2); }
  return p.tex();
}

// --- metal plating (hub ship) : panels, rivets, warning stripes
export function plateTexture(pal, seed = 3) {
  const S = 128, p = new Pix(S, S), rng = new RNG(seed);
  const base = pal.floor.map(hex), accent = hex(pal.accent), warn = hex(pal.warn || 0xc8742a);
  for (let by = 0; by < S; by += 32) for (let bx = 0; bx < S; bx += 32) {
    const tone = rng.range(0.35, 0.65), kind = rng.next();
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let t = tone + noise2((bx + x) * 0.3, (by + y) * 0.3, seed) * 0.08 + fbm((bx + x) * 0.05, (by + y) * 0.05, seed + 1, 2) * 0.15 - 0.08;
      if (x === 0 || y === 0) t = 0.04; else if (x === 1 || y === 1) t += 0.2; else if (x === 31 || y === 31) t -= 0.15;
      if (kind < 0.25 && x > 3 && x < 28 && y > 3 && y < 28 && y % 3 === 0) t -= 0.25; // grille
      let c = stepRamp(base, clamp(t, 0, 1));
      if (kind > 0.97 && (y < 4) && ((x + y) >> 2) % 2 === 0) c = mix(warn, [30, 20, 10], 0.25);
      p.set(bx + x, by + y, c);
    }
    for (const [rx, ry] of [[3, 3], [28, 3], [3, 28], [28, 28]]) { p.set(bx + rx, by + ry, stepRamp(base, 0.95)); p.set(bx + rx + 1, by + ry + 1, stepRamp(base, 0.05)); }
    if (kind > 0.6 && kind < 0.66) for (let x = 12; x < 20; x++) p.set(bx + x, by + 16, mix(accent, [0, 0, 0], 0.35));
  }
  for (let k = 0; k < 30; k++) { let x = rng.int(0, S), y = rng.int(0, S); for (let i = 0; i < rng.int(3, 10); i++) { p.shade(x, y, 1.18); x++; if (rng.chance(0.3)) y++; } } // scratches
  return p.tex();
}

// --- small utility textures
export function solidNoise(cols, seed = 4, size = 32, scale = 0.2) {
  const p = new Pix(size, size); const c = cols.map(hex);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) p.set(x, y, stepRamp(c, fbm(x * scale, y * scale, seed, 3)));
  return p.tex();
}
export function gradientMap(steps = [0.18, 0.42, 0.72, 1.0]) {
  const d = new Uint8Array(steps.length * 4);
  steps.forEach((s, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.round(s * 255); d[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(d, steps.length, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
// soft round sprite for particles/lights (pixel-stepped falloff)
export function dotTexture(size = 16, hard = false) {
  const p = new Pix(size, size); const r = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r; let a = hard ? (d < 0.8 ? 1 : 0) : Math.max(0, 1 - d);
    a = Math.round(a * 4) / 4; p.set(x, y, [255, 255, 255], a * 255);
  }
  const t = p.tex(false); t.colorSpace = THREE.NoColorSpace; return t;
}
