// input.js — named actions over raw keys, edge detection, buffered presses.
// Gameplay reads actions (left, right, jump, block, punch, kick, special); the
// key map below is data. Discrete presses are buffered for 0.15s of game time so
// a press slightly early still fires when the fighter becomes able to act.
// Mouse clicks are routed to canvas buttons the game registers (menus only).
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set(); // physical codes currently held
    this.pressed = new Set(); // codes pressed this tick (edge)
    this.buffer = new Map(); // action -> game time of latest press
    this.bufferWindow = 0.15;
    this.time = 0;
    this.edgeCodes = new Set(); // raw codes pressed since the last tick (edge)
    this.buttons = []; // {x, y, w, h, action} canvas-space click targets
    this.clickedAction = null;
    this._lastTap = new Map(); // code -> time, for double-tap dash
    this.dash = new Map(); // player index -> 'left' | 'right' | null (set on double tap)

    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      // double-tap detection for dash (forward key of either player)
      const now = performance.now() / 1000;
      const last = this._lastTap.get(e.code);
      if (last !== undefined && now - last < 0.28) {
        if (e.code === 'KeyA') this.dash.set(0, 'left');
        if (e.code === 'KeyD') this.dash.set(0, 'right');
        if (e.code === 'ArrowLeft') this.dash.set(1, 'left');
        if (e.code === 'ArrowRight') this.dash.set(1, 'right');
      }
      this._lastTap.set(e.code, now);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => {
      this.down.clear();
      this.pressed.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * canvas.width;
      const y = ((e.clientY - r.top) / r.height) * canvas.height;
      for (const b of this.buttons) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          this.clickedAction = b.action;
          return;
        }
      }
    });
  }

  // Call once per tick, before fighters read actions.
  beginTick(dt) {
    this.time += dt;
    // Edge set: the codes pressed since the last tick, for one-shot keys
    // (pause, mute, menu) that a quick tap must not miss between polls.
    this.edgeCodes = new Set(this.pressed);
    for (const code of this.pressed) {
      for (const [player, map] of [P1_MAP, P2_MAP].entries()) {
        for (const [action, c] of Object.entries(map)) {
          if (c === code) this.buffer.set(`${player}:${action}`, this.time);
        }
      }
      // Menu keys: Enter and Space both count as player 1's jump, which is
      // what the title screen listens for to start a match.
      if (code === 'Enter' || code === 'Space') this.buffer.set('0:jump', this.time);
    }
    this.pressed.clear();
  }

  held(player, action) {
    const code = (player === 0 ? P1_MAP : P2_MAP)[action];
    return code !== undefined && this.down.has(code);
  }

  // True if the raw key was pressed since the last tick (one-shot edge).
  edge(code) {
    return this.edgeCodes.has(code);
  }

  // True once if the action was pressed within the buffer window; consumes it.
  consume(player, action) {
    const key = `${player}:${action}`;
    const at = this.buffer.get(key);
    if (at === undefined || this.time - at > this.bufferWindow) return false;
    this.buffer.delete(key);
    return true;
  }

  // True if the action's key is held right now (continuous actions).
  clearBuffer() {
    this.buffer.clear();
  }

  takeDash(player) {
    const d = this.dash.get(player) ?? null;
    this.dash.delete(player);
    return d;
  }

  takeClick() {
    const a = this.clickedAction;
    this.clickedAction = null;
    return a;
  }

  registerButtons(list) {
    this.buttons = list;
  }
}

// Key maps are data: rebind by editing these two tables, gameplay never reads codes.
export const P1_MAP = {
  left: 'KeyA',
  right: 'KeyD',
  jump: 'KeyW',
  down: 'KeyS',
  punch: 'KeyF',
  kick: 'KeyG',
  special: 'KeyH',
};

export const P2_MAP = {
  left: 'ArrowLeft',
  right: 'ArrowRight',
  jump: 'ArrowUp',
  down: 'ArrowDown',
  punch: 'KeyK',
  kick: 'KeyL',
  special: 'Semicolon',
};
