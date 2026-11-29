// fighters.js — the two original fighters and their state machines.
// Every move is data: startup / active / recovery frames, damage, reach,
// knockback and hit-stop. The Fighter class is one explicit state machine:
// idle, walk, jump, crouch, block, punch, kick, special, hitstun, blockstun,
// ko, win. Visuals never drive the simulation; render.js only reads state.
export const STAGE = { left: 70, right: 1210, floor: 600 };

export const FIGHTER_DEFS = {
  kira: {
    id: 'kira',
    name: 'KIRA',
    title: 'the Ember Fox',
    body: '#ff7a2f',
    dark: '#c24e12',
    accent: '#ffd23e',
    skin: '#ffe3c2',
    speed: 4.4,
    jumpVel: -16.5,
    height: 150,
    crouchHeight: 104,
    bulk: 18, // torso thickness: Kira is slim and fast
    // move table: frames at 60fps, damage, reach in px, knockback px, hitstop frames
    moves: {
      punch: { startup: 4, active: 3, recovery: 8, damage: 5, reach: 62, knockback: 3, hitstop: 3, meter: 6 },
      kick: { startup: 8, active: 4, recovery: 14, damage: 9, reach: 92, knockback: 8, hitstop: 5, meter: 8 },
      special: { startup: 12, active: 1, recovery: 20, damage: 8, reach: 0, knockback: 6, hitstop: 6, meter: 0, cost: 25, kind: 'bolt' },
    },
  },
  bram: {
    id: 'bram',
    name: 'BRAM',
    title: 'the Stone Ox',
    body: '#4a7fb5',
    dark: '#2c5378',
    accent: '#9fd8ff',
    skin: '#e8dcc8',
    speed: 3.3,
    jumpVel: -15.5,
    height: 158,
    crouchHeight: 108,
    bulk: 26, // torso thickness: Bram is broad and heavy
    moves: {
      punch: { startup: 6, active: 3, recovery: 10, damage: 6, reach: 64, knockback: 4, hitstop: 3, meter: 6 },
      kick: { startup: 11, active: 4, recovery: 18, damage: 12, reach: 94, knockback: 11, hitstop: 6, meter: 8 },
      special: { startup: 14, active: 1, recovery: 22, damage: 10, reach: 0, knockback: 9, hitstop: 7, meter: 0, cost: 25, kind: 'quake' },
    },
  },
};

const GRAVITY = 0.9;

export class Fighter {
  constructor(def, x, facing) {
    this.def = def;
    this.x = x;
    this.y = STAGE.floor; // feet
    this.vx = 0;
    this.vy = 0;
    this.facing = facing; // 1 = faces right, -1 = faces left
    this.state = 'idle';
    this.stateT = 0; // frames in state
    this.hp = 100;
    this.meter = 0;
    this.wins = 0;
    this.onGround = true;
    this.move = null; // active move def
    this.moveName = null;
    this.moveHitDone = false;
    this.moveFired = false; // special projectile already spawned
    this.combo = 0; // hits landed in a row (for the HUD counter)
    this.comboT = 0;
    this.walkPhase = 0;
    this.dashT = 0;
    this.dashDir = 0;
    this.flashT = 0; // white flash frames after being hit
  }

  get height() {
    return this.state === 'crouch' || this.state === 'block' ? this.def.crouchHeight : this.def.height;
  }

  get busy() {
    return ['punch', 'kick', 'special', 'hitstun', 'blockstun', 'ko'].includes(this.state);
  }

  get attacking() {
    return (this.state === 'punch' || this.state === 'kick' || this.state === 'special') && this.move !== null;
  }

  get attackActive() {
    if (!this.attacking) return false;
    const t = this.stateT;
    return t >= this.move.startup && t < this.move.startup + this.move.active;
  }

  setState(s) {
    this.state = s;
    this.stateT = 0;
  }

  startMove(name) {
    const mv = this.def.moves[name];
    if (!mv) return false;
    if (name === 'special' && this.meter < mv.cost) return false;
    if (name === 'special') this.meter -= mv.cost;
    this.move = mv;
    this.moveName = name;
    this.moveHitDone = false;
    this.moveFired = false;
    this.setState(name);
    return true;
  }

  // Called by combat when this fighter lands a hit.
  registerHit(move) {
    this.meter = Math.min(100, this.meter + move.meter);
    this.combo += 1;
    this.comboT = 72; // combo window, frames
  }

  takeHit(move, blocked) {
    if (this.state === 'ko') return;
    if (blocked) {
      this.hp = Math.max(1, this.hp - 1); // chip damage never KOs
      this.meter = Math.min(100, this.meter + 2);
      this.setState('blockstun');
      this.vx = -this.facing * 2;
    } else {
      this.hp = Math.max(0, this.hp - move.damage);
      this.meter = Math.min(100, this.meter + 4);
      this.flashT = 6;
      this.vx = -this.facing * move.knockback;
      if (this.hp <= 0) {
        this.setState('ko');
        this.vy = -7;
        this.onGround = false;
      } else {
        this.setState('hitstun');
      }
    }
  }

  // act: {left, right, jump, down, punch, kick, special} booleans/edges for this tick.
  // edges: {punch, kick, special, jump} true only on the press tick.
  update(act, edges, foe) {
    this.stateT++;
    if (this.flashT > 0) this.flashT--;
    if (this.comboT > 0 && --this.comboT === 0) this.combo = 0;

    // face the opponent while standing
    if (this.state !== 'ko') this.facing = foe.x >= this.x ? 1 : -1;

    // dash burst
    if (this.dashT > 0) {
      this.dashT--;
      this.vx = this.dashDir * 9;
    } else if (this.state === 'walk') {
      this.vx = (act.right ? 1 : 0) * this.def.speed - (act.left ? 1 : 0) * this.def.speed;
    } else if (this.onGround && !this.busy) {
      this.vx = 0;
    } else if (this.onGround) {
      this.vx *= 0.8; // knockback friction while stunned
    }

    switch (this.state) {
      case 'idle':
      case 'walk': {
        if (edges.jump && this.onGround) {
          this.vy = this.def.jumpVel;
          this.onGround = false;
          this.setState('jump');
          break;
        }
        if (edges.punch) { this.startMove('punch'); break; }
        if (edges.kick) { this.startMove('kick'); break; }
        if (edges.special) { this.startMove('special'); break; }
        if (act.down) { this.setState('crouch'); break; }
        if (act.left || act.right) {
          if (this.state !== 'walk') this.setState('walk');
          this.walkPhase += 0.22;
        } else if (this.state !== 'idle') {
          this.setState('idle');
        }
        break;
      }
      case 'crouch': {
        if (!act.down) { this.setState('idle'); break; }
        if (edges.punch) { this.startMove('punch'); break; }
        if (edges.kick) { this.startMove('kick'); break; }
        break;
      }
      case 'jump': {
        if (this.onGround) { this.setState('idle'); break; }
        if (edges.punch) { this.startMove('punch'); break; }
        if (edges.kick) { this.startMove('kick'); break; }
        break;
      }
      case 'block': {
        const away = this.facing === 1 ? act.left : act.right;
        if (!away && !act.down) this.setState('idle');
        break;
      }
      case 'punch':
      case 'kick':
      case 'special': {
        const total = this.move.startup + this.move.active + this.move.recovery;
        if (this.stateT >= total) {
          this.move = null;
          this.moveName = null;
          this.setState(this.onGround ? 'idle' : 'jump');
        }
        break;
      }
      case 'hitstun': {
        if (this.stateT >= 12) this.setState(this.onGround ? 'idle' : 'jump');
        break;
      }
      case 'blockstun': {
        if (this.stateT >= 10) this.setState('idle');
        break;
      }
      case 'ko':
      case 'win':
        break;
      default:
        break;
    }

    // Blocking is a stance: holding away from the foe while standing.
    if (!this.busy && this.state !== 'ko' && this.state !== 'win') {
      const away = this.facing === 1 ? act.left : act.right;
      if ((away || act.down) && this.onGround && (this.state === 'idle' || this.state === 'walk' || this.state === 'crouch')) {
        this.setState('block');
        this.vx = 0;
      } else if (this.state === 'block' && !away && !act.down) {
        this.setState('idle');
      }
    }

    // physics
    if (!this.onGround) this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    if (this.y >= STAGE.floor) {
      this.y = STAGE.floor;
      this.vy = 0;
      this.onGround = true;
    }
    if (this.x < STAGE.left) this.x = STAGE.left;
    if (this.x > STAGE.right) this.x = STAGE.right;
    // body push: fighters never overlap; 64 px keeps both silhouettes readable
    const gap = 64;
    if (Math.abs(this.x - foe.x) < gap && Math.abs(this.y - foe.y) < 120) {
      const push = (gap - Math.abs(this.x - foe.x)) / 2;
      const dir = this.x < foe.x ? -1 : 1;
      this.x += dir * push;
      foe.x -= dir * push;
    }
  }
}
