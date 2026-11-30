// Procedural dungeon generator (pure logic, no rendering: unit-testable in node).
// Layout: rooms are floating platforms on a coarse cell grid, linked by bridges.
// Shapes are authored modules; interiors stamp authored cover/prop modules.
import { RNG } from '../core/rng.js';
export const TILE = { VOID: 0, FLOOR: 1, WALL: 2, LOW: 3, DOOR: 4, HAZARD: 5, BRIDGE: 6 };
const CELL = 25;
// authored cover modules ('o' low cover, 'p' pillar prop, 'c' crate, 'x' pit, '~' hazard, 'b' brazier, '.' floor)
const MODULES = [
  ['oo', 'o.'], ['.o.', 'ooo', '.o.'], ['p'], ['c.', '.c'], ['xx', 'xx'], ['~~~', '~~~'], ['o.o'], ['b'], ['p.p'], ['.x.', 'xxx', '.x.'], ['cc'], ['ooo'],
];
export const SHAPES = ['rect', 'cross', 'ring', 'hall', 'L', 'dais', 'twin'];

export function generateDungeon(seed, planet, opts = {}) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const s = (seed + attempt * 7919) >>> 0; const d = tryGenerate(s, planet, opts);
    const v = validate(d); if (v.ok) { d.attempts = attempt + 1; d.seed = seed; d.genSeed = s; return d; }
    if (opts.log) opts.log(`dungeon seed ${s} rejected: ${v.reason}`);
  }
  throw new Error('dungeon generation failed for seed ' + seed);
}

function tryGenerate(seed, planet, opts) {
  const rng = new RNG(seed); const mainLen = opts.mainLen || rng.int(7, 9); const GW = 9, GH = 9;
  const cells = new Map(); const key = (x, y) => x + ',' + y;
  // main path random walk (no self intersection), biased to keep moving away from start
  let cx = 4, cy = 4; const path = [[cx, cy]]; cells.set(key(cx, cy), 0);
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  while (path.length < mainLen) {
    const opts2 = rng.shuffle(dirs.slice()).filter(([dx, dy]) => { const nx = cx + dx, ny = cy + dy; return nx >= 0 && ny >= 0 && nx < GW && ny < GH && !cells.has(key(nx, ny)); });
    if (!opts2.length) return { fail: 'path stuck' };
    const [dx, dy] = opts2[0]; cx += dx; cy += dy; cells.set(key(cx, cy), path.length); path.push([cx, cy]);
  }
  const rooms = path.map(([x, y], i) => ({ id: i, gx: x, gy: y, type: i === 0 ? 'start' : i === path.length - 1 ? 'boss' : 'combat', depth: i, main: true, links: [] }));
  for (let i = 1; i < rooms.length; i++) link(rooms[i - 1], rooms[i]);
  // mark special main-path rooms
  const mid = rooms.slice(2, -2); rng.shuffle(mid);
  if (mid[0]) mid[0].type = 'elite';
  rooms[rooms.length - 2].type = 'rest'; // breather before boss (pacing)
  // branches
  const branchTypes = rng.shuffle(['treasure', 'shop', 'event', 'secret', 'combat', 'treasure']).slice(0, opts.branches || rng.int(4, 5));
  for (const bt of branchTypes) {
    const hosts = rng.shuffle(rooms.filter((r) => r.main && r.type !== 'boss' && r.type !== 'start' && r.links.length < 3));
    let placed = false;
    for (const h of hosts) { for (const [dx, dy] of rng.shuffle(dirs.slice())) { const nx = h.gx + dx, ny = h.gy + dy; if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || cells.has(key(nx, ny))) continue;
        // never put a branch adjacent to the boss room (keeps boss approach singular)
        const boss = rooms[rooms.length - 1]; if (Math.abs(nx - boss.gx) + Math.abs(ny - boss.gy) <= 1) continue;
        const r = { id: rooms.length, gx: nx, gy: ny, type: bt, depth: h.depth, main: false, links: [] }; rooms.push(r); cells.set(key(nx, ny), r.id); link(h, r); placed = true; break; }
      if (placed) break; }
  }
  // grid bounds -> tile map
  const minX = Math.min(...rooms.map((r) => r.gx)), minY = Math.min(...rooms.map((r) => r.gy)), maxX = Math.max(...rooms.map((r) => r.gx)), maxY = Math.max(...rooms.map((r) => r.gy));
  const W = (maxX - minX + 1) * CELL + 4, H = (maxY - minY + 1) * CELL + 4;
  const grid = new Uint8Array(W * H), tag = new Int16Array(W * H).fill(-1), props = [];
  const set = (x, z, v) => { if (x >= 0 && z >= 0 && x < W && z < H) grid[z * W + x] = v; };
  const get = (x, z) => (x >= 0 && z >= 0 && x < W && z < H ? grid[z * W + x] : 0);
  for (const r of rooms) {
    const big = r.type === 'boss', small = ['treasure', 'shop', 'rest', 'event', 'secret'].includes(r.type);
    r.w = big ? 23 : small ? rng.int(10, 12) : r.type === 'start' ? 12 : rng.int(15, 21); r.h = big ? 23 : small ? rng.int(10, 12) : r.type === 'start' ? 12 : rng.int(15, 21);
    const ox = (r.gx - minX) * CELL + 2 + Math.floor((CELL - r.w) / 2), oz = (r.gy - minY) * CELL + 2 + Math.floor((CELL - r.h) / 2);
    r.x = ox; r.z = oz; r.cx = ox + r.w / 2; r.cz = oz + r.h / 2;
    r.shape = big ? 'dais' : small || r.type === 'start' ? 'rect' : rng.pick(SHAPES);
    carveRoom(r, rng, set, get);
    for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) if (get(x, z) !== 0) tag[z * W + x] = r.id * 2 + ((Math.floor(x / 4) + Math.floor(z / 4)) % 5 === 0 ? 1 : 0);
  }
  // bridges between linked rooms: 3 wide, doors at room walls
  const bridges = [];
  for (const r of rooms) for (const o of r.links) { if (o.id < r.id) continue; bridges.push(carveBridge(r, o, set, get, rng)); }
  // interiors after bridges so openings are known
  for (const r of rooms) decorate(r, rng, set, get, props, planet);
  return { W, H, grid, tag, rooms, props, bridges, planet };
}
function link(a, b) { a.links.push(b); b.links.push(a); }

function carveRoom(r, rng, set, get) {
  const { x, z, w, h } = r;
  const inside = (px, pz) => {
    const lx = px - x, lz = pz - z, cx = w / 2, cz = h / 2;
    switch (r.shape) {
      case 'cross': { const a = Math.floor(w * 0.3), b = Math.floor(h * 0.3); return (lx >= a && lx < w - a) || (lz >= b && lz < h - b); }
      case 'L': { const corner = r.lc ?? (r.lc = rng.int(0, 3)); const hx = lx < w / 2, hz = lz < h / 2; return !((corner === 0 && hx && hz) || (corner === 1 && !hx && hz) || (corner === 2 && hx && !hz) || (corner === 3 && !hx && !hz)) || Math.abs(lx - cx) < 3 || Math.abs(lz - cz) < 3; }
      default: return true;
    }
  };
  for (let pz = z; pz < z + h; pz++) for (let px = x; px < x + w; px++) {
    if (!inside(px, pz)) continue;
    const edge = px === x || pz === z || px === x + w - 1 || pz === z + h - 1 || !inside(px - 1, pz) || !inside(px + 1, pz) || !inside(px, pz - 1) || !inside(px, pz + 1);
    set(px, pz, edge ? TILE.WALL : TILE.FLOOR);
  }
  // shape features
  const cx = Math.floor(x + w / 2), cz = Math.floor(z + h / 2);
  if (r.shape === 'ring') { const rr = Math.floor(Math.min(w, h) * 0.17); for (let pz = cz - rr; pz <= cz + rr; pz++) for (let px = cx - rr; px <= cx + rr; px++) set(px, pz, TILE.VOID); r.pit = { cx, cz, rr }; }
  if (r.shape === 'twin') { for (let pz = z + 4; pz < z + h - 4; pz++) { set(cx, pz, TILE.VOID); set(cx - 1, pz, TILE.VOID); } for (let pz = cz - 1; pz <= cz + 1; pz++) { set(cx, pz, TILE.BRIDGE); set(cx - 1, pz, TILE.BRIDGE); } }
  if (r.shape === 'dais') { r.dais = true; }
}

function carveBridge(a, b, set, get, rng) {
  // horizontal or vertical neighbour cells
  const horiz = a.gy === b.gy; const [p, q] = horiz ? (a.gx < b.gx ? [a, b] : [b, a]) : (a.gy < b.gy ? [a, b] : [b, a]);
  const out = { a: p.id, b: q.id, tiles: [], doors: [] };
  if (horiz) {
    const zc = Math.floor((Math.max(p.z, q.z) + Math.min(p.z + p.h, q.z + q.h)) / 2);
    const x0 = p.x + p.w - 1, x1 = q.x;
    for (let x = x0; x <= x1; x++) for (let dz = -1; dz <= 1; dz++) {
      const t = get(x, zc + dz);
      if (x === x0 || x === x1 || t === TILE.WALL) { set(x, zc + dz, TILE.DOOR); out.doors.push([x, zc + dz, x === x0 ? p.id : q.id]); }
      else if (t === TILE.VOID) { set(x, zc + dz, TILE.BRIDGE); out.tiles.push([x, zc + dz]); }
    }
    // keep door frames: walls above/below opening
    for (const x of [x0, x1]) { if (get(x, zc - 2) !== TILE.FLOOR) set(x, zc - 2, TILE.WALL); if (get(x, zc + 2) !== TILE.FLOOR) set(x, zc + 2, TILE.WALL); }
    // extend opening inward through shape gaps (cross/L rooms)
    for (const [r, dir, xs] of [[p, -1, x0 - 1], [q, 1, x1 + 1]]) { let x = xs; for (let k = 0; k < 12; k++, x += dir) { let solid = false; for (let dz = -1; dz <= 1; dz++) { const t = get(x, zc + dz); if (t === TILE.WALL || t === TILE.VOID) { set(x, zc + dz, TILE.FLOOR); solid = true; } } if (!solid && k > 0) break; } }
  } else {
    const xc = Math.floor((Math.max(p.x, q.x) + Math.min(p.x + p.w, q.x + q.w)) / 2);
    const z0 = p.z + p.h - 1, z1 = q.z;
    for (let z = z0; z <= z1; z++) for (let dx = -1; dx <= 1; dx++) {
      const t = get(xc + dx, z);
      if (z === z0 || z === z1 || t === TILE.WALL) { set(xc + dx, z, TILE.DOOR); out.doors.push([xc + dx, z, z === z0 ? p.id : q.id]); }
      else if (t === TILE.VOID) { set(xc + dx, z, TILE.BRIDGE); out.tiles.push([xc + dx, z]); }
    }
    for (const z of [z0, z1]) { if (get(xc - 2, z) !== TILE.FLOOR) set(xc - 2, z, TILE.WALL); if (get(xc + 2, z) !== TILE.FLOOR) set(xc + 2, z, TILE.WALL); }
    for (const [r, dir, zs] of [[p, -1, z0 - 1], [q, 1, z1 + 1]]) { let z = zs; for (let k = 0; k < 12; k++, z += dir) { let solid = false; for (let dx = -1; dx <= 1; dx++) { const t = get(xc + dx, z); if (t === TILE.WALL || t === TILE.VOID) { set(xc + dx, z, TILE.FLOOR); solid = true; } } if (!solid && k > 0) break; } }
  }
  return out;
}

function decorate(r, rng, set, get, props, planet) {
  const { x, z, w, h } = r; const cx = Math.floor(x + w / 2), cz = Math.floor(z + h / 2);
  const clearOf = (px, pz, rad) => { for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) { const t = get(px + dx, pz + dz); if (t !== TILE.FLOOR) return false; } return true; };
  const nearDoor = (px, pz) => { for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (get(px + dx, pz + dz) === TILE.DOOR) return true; return false; };
  const addProp = (kind, px, pz, block = true) => { props.push({ kind, x: px + 0.5, z: pz + 0.5, room: r.id, block }); if (block) set(px, pz, TILE.LOW); };
  const theme = { kharon: ['brazier', 'machineWreck', 'brokenPillar', 'sand', 'statue', 'crate', 'barrel', 'sand'], thessa: ['crystal', 'plant', 'console', 'brokenPillar', 'statue', 'lamp'], marrow: ['brazier', 'pipes', 'machineWreck', 'banner', 'barrel', 'obelisk'] }[planet] || ['crate'];
  // wall dressing on the two camera-facing (back) walls: authored rhythm of pipes / lamps / niches / reliefs
  const wallKinds = { kharon: ['niche', 'relief', 'wallLamp', 'niche'], thessa: ['relief', 'wallPipe', 'wallLamp', 'relief'], marrow: ['wallPipe', 'wallLamp', 'wallPipe', 'relief'] }[planet] || ['wallLamp'];
  for (let px = x + 3, k = 0; px < x + w - 3; px += 4, k++) if (get(px, z) === TILE.WALL && get(px, z + 1) === TILE.FLOOR && get(px - 1, z) === TILE.WALL && get(px + 1, z) === TILE.WALL && !nearDoor(px, z + 1)) props.push({ kind: wallKinds[k % wallKinds.length], x: px + 0.5, z: z + 1.02, rot: 0, room: r.id, block: false });
  for (let pz = z + 3, k = 1; pz < z + h - 3; pz += 4, k++) if (get(x, pz) === TILE.WALL && get(x + 1, pz) === TILE.FLOOR && get(x, pz - 1) === TILE.WALL && get(x, pz + 1) === TILE.WALL && !nearDoor(x + 1, pz)) props.push({ kind: wallKinds[k % wallKinds.length], x: x + 1.02, z: pz + 0.5, rot: Math.PI / 2, room: r.id, block: false });
  // floor decals: drains, stains, cracks, carved glyph plates
  for (let i = 0; i < Math.floor(w * h / 12); i++) { const px = rng.int(x + 1, x + w - 2), pz = rng.int(z + 1, z + h - 2); if (get(px, pz) === TILE.FLOOR) props.push({ kind: 'floorDecal', x: px + 0.5, z: pz + 0.5, room: r.id, block: false }); }
  if (planet === 'marrow' && (r.type === 'combat' || r.type === 'elite')) for (const [px, pz] of [[x + 3, z + 3], [x + w - 4, z + h - 4], [x + w - 4, z + 3], [x + 3, z + h - 4], [Math.floor(x + w / 2) + 3, Math.floor(z + h / 2) - 3]]) if (get(px, pz) === TILE.FLOOR && !nearDoor(px, pz)) addProp('brazier', px, pz); // guaranteed warm pools
  // biome scatter (non-blocking)
  const scatter = { kharon: 'sand', thessa: 'coral', marrow: 'slag' }[planet];
  if (scatter && r.type !== 'boss') for (let i = 0; i < Math.floor(w * h / 45); i++) { const px = rng.int(x + 2, x + w - 3), pz = rng.int(z + 2, z + h - 3); if (get(px, pz) === TILE.FLOOR && !nearDoor(px, pz)) props.push({ kind: scatter, x: px + 0.5, z: pz + 0.5, room: r.id, block: false }); }
  // perimeter pillars along back walls (monumental rhythm)
  if (r.type !== 'secret') for (let px = x + 5; px < x + w - 2; px += 8) { if (get(px, z + 1) === TILE.FLOOR && !nearDoor(px, z + 1) && get(px, z) === TILE.WALL) addProp(rng.chance(0.75) ? 'pillar' : 'brokenPillar', px, z + 1); }
  for (let pz = z + 5; pz < z + h - 2; pz += 8) { if (get(x + 1, pz) === TILE.FLOOR && !nearDoor(x + 1, pz) && get(x, pz) === TILE.WALL) addProp(rng.chance(0.5) ? 'pillar' : rng.pick(theme), x + 1, pz); }
  if (r.type === 'combat' || r.type === 'elite' || r.type === 'start') {
    // stamp authored cover modules on a jittered lattice, never blocking the centre lane
    const n = Math.floor((w * h) / 70);
    for (let i = 0; i < n; i++) {
      const mod = rng.pick(MODULES); const mx = rng.int(x + 3, x + w - 3 - mod[0].length), mz = rng.int(z + 3, z + h - 3 - mod.length);
      if (Math.abs(mx - cx) < 2 && Math.abs(mz - cz) < 2) continue;
      let ok = true; for (let dz = -1; dz <= mod.length && ok; dz++) for (let dx = -1; dx <= mod[0].length && ok; dx++) if (get(mx + dx, mz + dz) !== TILE.FLOOR || nearDoor(mx + dx, mz + dz)) ok = false;
      if (!ok) continue;
      mod.forEach((row, dz) => [...row].forEach((ch, dx) => { const px = mx + dx, pz = mz + dz;
        if (ch === 'o') set(px, pz, TILE.LOW); else if (ch === 'x') set(px, pz, TILE.VOID); else if (ch === '~') set(px, pz, planet === 'thessa' ? TILE.FLOOR : TILE.HAZARD);
        else if (ch === 'p') addProp('pillar', px, pz); else if (ch === 'c') addProp(rng.pick(['crate', 'barrel']), px, pz); else if (ch === 'b') addProp(theme[0], px, pz); }));
    }
    for (let i = 0; i < 4; i++) { const px = rng.int(x + 2, x + w - 3), pz = rng.int(z + 2, z + h - 3); if (clearOf(px, pz, 0) && !nearDoor(px, pz)) addProp(rng.chance(0.5) ? 'rubble' : 'cables', px, pz, false); }
  }
  if (r.type === 'boss') { // ring of obelisks around the dais
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const px = Math.round(cx + Math.cos(a) * (w / 2 - 3)), pz = Math.round(cz + Math.sin(a) * (h / 2 - 3)); if (clearOf(px, pz, 0) && !nearDoor(px, pz)) addProp(i % 2 ? 'obelisk' : theme[0], px, pz); }
  }
  if (r.type === 'rest') { props.push({ kind: 'shrine', x: cx + 0.5, z: cz + 0.5, room: r.id }); set(cx, cz, TILE.LOW); }
  if (r.type === 'shop') { props.push({ kind: 'vendor', x: cx + 0.5, z: cz - 1.5, room: r.id }); set(cx, cz - 2, TILE.LOW); }
  if (r.type === 'treasure' || r.type === 'secret') { props.push({ kind: 'chest', x: cx + 0.5, z: cz + 0.5, room: r.id, rare: r.type === 'secret' }); }
  if (r.type === 'event') { props.push({ kind: 'terminal', x: cx + 0.5, z: cz - 1.5, room: r.id }); set(cx, cz - 2, TILE.LOW); }
  if (r.type === 'start') { props.push({ kind: 'dropship', x: cx + 0.5, z: cz + 0.5, room: r.id }); }
  // ambient storytelling: remains of colonists in some rooms
  if (rng.chance(0.4) && r.type !== 'boss') { const px = rng.int(x + 2, x + w - 3), pz = rng.int(z + 2, z + h - 3); if (clearOf(px, pz, 0) && !nearDoor(px, pz)) addProp('skeleton', px, pz, false); }
  if (planet === 'kharon') for (let i = 0; i < 6; i++) { const px = rng.int(x + 1, x + w - 2), pz = rng.int(z + 1, z + 3); if (get(px, pz) === TILE.FLOOR && !nearDoor(px, pz)) props.push({ kind: 'sand', x: px + 0.5, z: pz + 0.5, room: r.id, block: false }); }
  // corner decor
  for (const [px, pz] of [[x + 1, z + 1], [x + w - 2, z + 1], [x + 1, z + h - 2]]) if (get(px, pz) === TILE.FLOOR && !nearDoor(px, pz)) addProp(rng.pick(theme), px, pz);
}

// Connectivity + safety validation (also used by tests)
export function validate(d) {
  if (d.fail) return { ok: false, reason: d.fail };
  const { W, H, grid, rooms } = d; const walk = (t) => t === TILE.FLOOR || t === TILE.DOOR || t === TILE.HAZARD || t === TILE.BRIDGE;
  const start = rooms[0]; const sx = Math.floor(start.cx), sz = Math.floor(start.cz);
  if (!walk(grid[sz * W + sx])) return { ok: false, reason: 'start not walkable' };
  const seen = new Uint8Array(W * H); const q = [sz * W + sx]; seen[q[0]] = 1;
  while (q.length) { const i = q.pop(); const x = i % W, z = (i / W) | 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue; const j = nz * W + nx; if (!seen[j] && walk(grid[j])) { seen[j] = 1; q.push(j); } } }
  for (const r of rooms) {
    // every room must have a reachable interior tile with clearance (safe spawn)
    const sp = spawnPoints(d, r, 1); if (!sp.length) return { ok: false, reason: `room ${r.id} has no safe spawn` };
    if (!seen[Math.floor(sp[0][1]) * W + Math.floor(sp[0][0])]) return { ok: false, reason: `room ${r.id} unreachable` };
  }
  const boss = rooms.find((r) => r.type === 'boss'); if (!boss || boss.links.length !== 1) return { ok: false, reason: 'boss placement invalid' };
  return { ok: true };
}
// spawn points: floor tiles in room with all 8 neighbours walkable, away from doors
export function spawnPoints(d, r, n, rng = null, avoid = null) {
  const { W, grid } = d; const pts = [];
  for (let z = r.z + 2; z < r.z + r.h - 2; z++) for (let x = r.x + 2; x < r.x + r.w - 2; x++) {
    let ok = true; for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) if (grid[(z + dz) * W + x + dx] !== TILE.FLOOR) ok = false;
    if (!ok) continue; for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3 && ok; dx++) if (grid[(z + dz) * W + x + dx] === TILE.DOOR) ok = false;
    if (!ok) continue; if (avoid && Math.hypot(x + 0.5 - avoid.x, z + 0.5 - avoid.z) < 5) continue;
    pts.push([x + 0.5, z + 0.5]);
  }
  if (rng) rng.shuffle(pts); else pts.sort((a, b) => Math.hypot(a[0] - r.cx, a[1] - r.cz) - Math.hypot(b[0] - r.cx, b[1] - r.cz));
  return pts.slice(0, n);
}
// encounter composition by planet + depth (budget system)
export const ENEMY_COST = { scrapper: 2, drone: 2, warden: 6, spire: 4, wisp: 1, lurker: 3, siren: 4, mortar: 4, knight: 5 };
export const PLANET_POOL = { kharon: ['scrapper', 'drone', 'wisp', 'warden', 'spire'], thessa: ['lurker', 'drone', 'siren', 'spire', 'scrapper'], marrow: ['knight', 'mortar', 'wisp', 'scrapper', 'warden'] };
export const RANGED = new Set(['drone', 'spire', 'siren', 'mortar']);
export function composeWaves(rng, planet, depth, type, tier = 0) {
  const pool = PLANET_POOL[planet]; const waves = []; const nW = type === 'elite' ? 2 : depth < 2 ? 1 : depth < 4 ? rng.int(1, 2) : rng.int(2, 3);
  const melee = pool.filter((e) => !RANGED.has(e)), ranged = pool.filter((e) => RANGED.has(e));
  for (let w = 0; w < nW; w++) {
    // smooth curve: total budget grows ~linearly with depth; split across waves so rooms escalate without a cliff
    let budget = (7 + depth * 2.1 + tier * 3) / Math.sqrt(nW) + w * 1.5; const wave = [];
    const take = (list) => { const avail = list.filter((e) => ENEMY_COST[e] <= Math.max(2, budget)); if (!avail.length) return false; const e = rng.weighted(avail, (k) => 2 / ENEMY_COST[k]); wave.push({ type: e, elite: false }); budget -= ENEMY_COST[e]; return true; };
    // role quotas: every wave mixes melee pressure with ranged denial; ranged capped at ~40%
    take(melee); if (ranged.length) take(ranged);
    while (budget > 0 && wave.length < 9) { const rangedShare = wave.filter((x) => RANGED.has(x.type)).length / wave.length; if (!take(rangedShare >= 0.4 ? melee : rng.chance(0.5) ? melee : ranged)) break; }
    if (type === 'elite' && w === nW - 1) { const heavy = pool.filter((e) => ENEMY_COST[e] >= 3); wave.unshift({ type: rng.pick(heavy), elite: true }); }
    waves.push(wave);
  }
  return waves;
}
