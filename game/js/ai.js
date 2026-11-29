// ai.js — the CPU opponent as a small finite state machine.
// Layers, per game-ai: perceive on a timer (distance, foe state, meter, health)
// writes facts; decide picks one intent; the fighter executes it. Reaction is
// delayed ~0.22s after a perception change and every state holds at least 0.3s,
// so the CPU reads as a thinking opponent, not a frame-perfect wall.
// Difficulty: fair — it blocks often when the foe attacks, punishes whiffs
// sometimes, and never reads the player's live inputs.
export class CPUController {
  constructor(seed = 1) {
    this.rngState = seed >>> 0;
    this.state = 'approach';
    this.stateT = 0;
    this.perceiveT = 0;
    this.facts = { dist: 400, foeAttacking: false, foeRecovering: false, meter: 0, hp: 100, foeHp: 100 };
    this.reactionT = 0;
  }

  _rnd() {
    // mulberry32 — deterministic per seed, so demo matches are reproducible.
    this.rngState = (this.rngState + 0x6d2b79f5) >>> 0;
    let t = this.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  _pick(weighted) {
    let total = 0;
    for (const [, w] of weighted) total += w;
    let roll = this._rnd() * total;
    for (const [name, w] of weighted) {
      roll -= w;
      if (roll <= 0) return name;
    }
    return weighted[weighted.length - 1][0];
  }

  // Returns {left, right, jump, down, punch, kick, special} held actions and
  // {punch, kick, special, jump} edges for this tick.
  update(self, foe, dt) {
    this.stateT += dt;
    this.perceiveT -= dt;
    if (this.perceiveT <= 0) {
      // Perceive less often than the reaction delay lasts, so the reaction
      // timer can actually expire and a new decision can be taken.
      this.perceiveT = 0.35;
      this.facts = {
        dist: Math.abs(foe.x - self.x),
        foeAttacking: foe.state === 'punch' || foe.state === 'kick' || foe.state === 'special',
        foeRecovering:
          (foe.state === 'punch' || foe.state === 'kick' || foe.state === 'special') &&
          foe.move !== null &&
          foe.stateT > foe.move.startup + foe.move.active,
        meter: self.meter,
        hp: self.hp,
        foeHp: foe.hp,
      };
      this.reactionT = 0.22; // think before acting on the new facts
    }
    if (this.reactionT > 0) this.reactionT -= dt;

    const act = { left: false, right: false, jump: false, down: false, punch: false, kick: false, special: false };
    const edges = { punch: false, kick: false, special: false, jump: false };
    const dir = foe.x >= self.x ? 1 : -1; // toward the foe
    const f = this.facts;

    // Decide a new intent only after the reaction delay and the minimum hold.
    if (this.reactionT <= 0 && this.stateT >= 0.3 && !self.busy) {
      if (f.foeAttacking && f.dist < 150 && this._rnd() < 0.55) {
        this.state = 'block';
      } else if (f.foeRecovering && f.dist < 130 && this._rnd() < 0.5) {
        this.state = 'attack'; // punish the whiff
      } else if (f.dist > 260) {
        this.state = this._rnd() < 0.75 ? 'approach' : 'jumpIn';
      } else if (f.dist > 120) {
        this.state = this._pick([['approach', 4], ['attack', 2], ['jumpIn', 1.5], ['retreat', 1]]);
      } else if (f.dist > 70) {
        this.state = this._pick([['attack', 5], ['approach', 2], ['block', 1.5], ['retreat', 1]]);
      } else {
        this.state = this._pick([['attack', 5], ['retreat', 2], ['block', 2], ['jumpIn', 0.5]]);
      }
      this.stateT = 0;
    }

    // Execute the intent.
    switch (this.state) {
      case 'approach':
        if (dir === 1) act.right = true; else act.left = true;
        break;
      case 'retreat':
        if (dir === 1) act.left = true; else act.right = true;
        break;
      case 'jumpIn':
        if (dir === 1) act.right = true; else act.left = true;
        if (self.onGround && this.stateT < 0.1) edges.jump = true;
        if (!self.onGround && f.dist < 110) edges.kick = true;
        break;
      case 'block':
        act.down = true;
        if (this.stateT > 0.6) this.state = 'approach';
        break;
      case 'attack': {
        if (f.dist > 95) {
          if (dir === 1) act.right = true; else act.left = true;
        } else if (!self.busy && this.stateT < 0.12) {
          if (self.meter >= 25 && f.dist > 150 && this._rnd() < 0.4) {
            edges.special = true;
          } else if (f.dist > 78 || this._rnd() < 0.45) {
            edges.kick = true;
          } else {
            edges.punch = true;
          }
          this.state = 'approach';
          this.stateT = 0;
        }
        break;
      }
      default:
        break;
    }
    // Special from range when the meter is full and the foe is far.
    if (self.meter >= 25 && f.dist > 200 && !self.busy && this._rnd() < 0.01) {
      edges.special = true;
    }
    return { act, edges };
  }
}
