// Unified input: keyboard+mouse and gamepad, remappable, with action buffering.
export const DEFAULT_BINDS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  fire: ['Mouse0'], heavy: ['Mouse2'], melee: ['KeyF'], dash: ['Space', 'ShiftLeft'], special: ['KeyQ'],
  interact: ['KeyE'], flask: ['KeyH'], vent: ['KeyR'], swap: ['Tab'], map: ['KeyM'], inventory: ['KeyI'], pause: ['Escape', 'KeyP'], confirm: ['Enter', 'KeyE'], back: ['Escape', 'Backspace'],
};
const PAD = { fire: 7, heavy: 6, melee: 2, dash: 0, special: 5, interact: 3, flask: 1, vent: 10, swap: 4, map: 8, inventory: 11, pause: 9, confirm: 0, back: 1, up: 12, down: 13, left: 14, right: 15 };

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.binds = JSON.parse(JSON.stringify(DEFAULT_BINDS));
    this.down = new Set(); this.pressed = new Set(); this.released = new Set();
    this.mouse = { x: 0, y: 0, nx: 0, ny: 0, moved: false };
    this.buffer = new Map(); // action -> time remaining
    this.bufferTime = 0.15;
    this.usingPad = false; this.pad = null; this.padPrev = [];
    this.stickL = { x: 0, y: 0 }; this.stickR = { x: 0, y: 0 };
    this.rebinding = null; this.onRebind = null;
    this.scripted = null; // automated test driver
    addEventListener('keydown', (e) => {
      if (this.rebinding) { e.preventDefault(); this.finishRebind(e.code); return; }
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code); this.usingPad = false;
    });
    addEventListener('keyup', (e) => { this.down.delete(e.code); this.released.add(e.code); });
    addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; this.usingPad = false; });
    addEventListener('mousedown', (e) => {
      if (this.rebinding) { this.finishRebind('Mouse' + e.button); return; }
      const c = 'Mouse' + e.button; if (!this.down.has(c)) this.pressed.add(c); this.down.add(c); this.usingPad = false;
    });
    addEventListener('mouseup', (e) => { const c = 'Mouse' + e.button; this.down.delete(c); this.released.add(c); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.down.clear());
  }
  startRebind(action, cb) { this.rebinding = action; this.onRebind = cb; }
  finishRebind(code) { const a = this.rebinding; this.rebinding = null; if (code !== 'Escape') this.binds[a] = [code]; this.onRebind && this.onRebind(a, code); }
  codeHeld(c) { return this.down.has(c); }
  held(a) {
    if (this.scripted && this.scripted.held(a)) return true;
    for (const c of this.binds[a] || []) if (this.down.has(c)) return true;
    if (this.pad && PAD[a] !== undefined) { const b = this.pad.buttons[PAD[a]]; if (b && (b.pressed || b.value > 0.4)) return true; }
    return false;
  }
  wasPressed(a) {
    if (this.scripted && this.scripted.pressed(a)) return true;
    for (const c of this.binds[a] || []) if (this.pressed.has(c)) return true;
    if (this.pad && PAD[a] !== undefined) { const b = this.pad.buttons[PAD[a]]; const p = b && (b.pressed || b.value > 0.4); if (p && !this.padPrev[PAD[a]]) return true; }
    return false;
  }
  // buffered: returns true once if action was pressed within buffer window
  consume(a) { if ((this.buffer.get(a) || 0) > 0) { this.buffer.set(a, 0); return true; } return false; }
  peek(a) { return (this.buffer.get(a) || 0) > 0; }
  poll(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    this.pad = null; for (const p of pads) if (p && p.connected) { this.pad = p; break; }
    if (this.pad) {
      const ax = this.pad.axes; const dz = (x, y) => { const m = Math.hypot(x, y); if (m < 0.2) return { x: 0, y: 0 }; const s = Math.min(1, (m - 0.2) / 0.75) / m; return { x: x * s, y: y * s }; };
      this.stickL = dz(ax[0] || 0, ax[1] || 0); this.stickR = dz(ax[2] || 0, ax[3] || 0);
      if (Math.hypot(this.stickL.x, this.stickL.y) > 0 || Math.hypot(this.stickR.x, this.stickR.y) > 0 || this.pad.buttons.some((b) => b.pressed)) this.usingPad = true;
    }
    for (const [k, v] of this.buffer) this.buffer.set(k, v - dt);
    for (const a of Object.keys(this.binds)) if (this.wasPressed(a)) this.buffer.set(a, this.bufferTime);
  }
  endFrame() {
    this.pressed.clear(); this.released.clear(); this.mouse.moved = false;
    if (this.pad) this.padPrev = this.pad.buttons.map((b) => b.pressed || b.value > 0.4);
    if (this.scripted) this.scripted.endFrame();
  }
  moveVec() {
    let x = 0, y = 0;
    if (this.held('left')) x -= 1; if (this.held('right')) x += 1; if (this.held('up')) y -= 1; if (this.held('down')) y += 1;
    if (this.scripted && this.scripted.move) { x += this.scripted.move.x; y += this.scripted.move.y; }
    if (this.pad && (this.stickL.x || this.stickL.y)) { x += this.stickL.x; y += this.stickL.y; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }
}
