// combat.js — authoritative contact and the match itself.
// Hits resolve from one place: an attack's active frames build a hitbox in front
// of the attacker, and each swing can land once (moveHitDone). Block is checked
// from the defender's stance and facing, never from the visuals. The Match owns
// rounds, the timer, projectiles and the feedback bundle (hit-stop, trauma shake,
// particles) so the game loop stays thin.
import { STAGE } from './fighters.js';

export class Fx {
  constructor() {
    this.particles = [];
    this.trauma = 0;
    this.hitstop = 0; // frames of frozen simulation left
    this.slowmo = 1; // time scale (KO slow motion)
  }

  addTrauma(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  freeze(frames) {
    this.hitstop = Math.max(this.hitstop, frames);
  }

  sparks(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 6;
      this.particles.push({
        kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1,
        life: 14 + Math.random() * 10, max: 24, color, size: 2 + Math.random() * 3,
      });
    }
  }

  dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        kind: 'dust', x: x + (Math.random() - 0.5) * 30, y: y - Math.random() * 6,
        vx: (Math.random() - 0.5) * 2, vy: -0.5 - Math.random(),
        life: 20 + Math.random() * 12, max: 32, color: '#cbb98f', size: 3 + Math.random() * 4,
      });
    }
  }

  burst(x, y) {
    this.sparks(x, y, 42, '#ffd23e');
    this.sparks(x, y, 24, '#ff7a2f');
    this.sparks(x, y, 16, '#ffffff');
  }

  update() {
    this.trauma = Math.max(0, this.trauma - 0.028);
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.15;
      p.life--;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  shakeOffset(t) {
    const s = this.trauma * this.trauma;
    return {
      x: 14 * s * Math.sin(t * 1.7) + 6 * s * Math.sin(t * 3.1),
      y: 10 * s * Math.sin(t * 2.3),
    };
  }
}

export class Match {
  constructor(f1, f2, audio) {
    this.f1 = f1;
    this.f2 = f2;
    this.audio = audio;
    this.round = 1;
    this.timer = 60 * 60; // frames
    this.phase = 'intro'; // intro | fight | roundEnd | matchEnd
    this.phaseT = 0;
    this.banner = '';
    this.bannerSub = '';
    this.winner = null;
    this.projectiles = [];
    this.roundStartHp = [100, 100];
  }

  resetRound() {
    const f1 = this.f1;
    const f2 = this.f2;
    f1.x = 420; f1.y = STAGE.floor; f1.vx = 0; f1.vy = 0; f1.hp = 100; f1.meter = Math.min(f1.meter, 50);
    f2.x = 860; f2.y = STAGE.floor; f2.vx = 0; f2.vy = 0; f2.hp = 100; f2.meter = Math.min(f2.meter, 50);
    f1.setState('idle'); f2.setState('idle');
    f1.onGround = true; f2.onGround = true;
    f1.move = null; f2.move = null;
    this.timer = 60 * 60;
    this.projectiles = [];
    this.phase = 'intro';
    this.phaseT = 0;
    this.banner = `ROUND ${this.round}`;
    this.bannerSub = this.round === 1 ? 'First to 2 rounds takes the rooftop' : '';
    this.winner = null;
  }

  startMatch() {
    this.f1.wins = 0;
    this.f2.wins = 0;
    this.round = 1;
    this.resetRound();
  }

  // One tick of the fight. Returns events for the game loop (sounds, banners).
  update(fx) {
    this.phaseT++;
    if (this.phase === 'intro') {
      if (this.phaseT === 1) this.audio.bell();
      if (this.phaseT === 50) {
        this.banner = 'FIGHT!';
        this.bannerSub = '';
      }
      if (this.phaseT > 75) {
        this.phase = 'fight';
        this.phaseT = 0;
        this.banner = '';
      }
      return;
    }
    if (this.phase === 'fight') {
      if (this.timer > 0) this.timer--;
      this.updateProjectiles(fx);
      // round end by KO
      for (const [me, foe] of [[this.f1, this.f2], [this.f2, this.f1]]) {
        if (foe.hp <= 0 && foe.state === 'ko') {
          this.endRound(me, 'K.O.!', fx);
          return;
        }
      }
      if (this.timer <= 0) {
        if (this.f1.hp === this.f2.hp) {
          this.endRound(null, 'DRAW', fx);
        } else {
          this.endRound(this.f1.hp > this.f2.hp ? this.f1 : this.f2, 'TIME UP', fx);
        }
        return;
      }
      return;
    }
    if (this.phase === 'roundEnd') {
      if (this.phaseT > 110) {
        if (this.winner && this.winner.wins >= 2) {
          this.phase = 'matchEnd';
          this.phaseT = 0;
          this.banner = `${this.winner.def.name} WINS`;
          this.bannerSub = 'Press Enter for a rematch';
          this.winner.setState('win');
        } else {
          this.round++;
          this.resetRound();
        }
      }
      return;
    }
  }

  endRound(winner, text, fx) {
    this.phase = 'roundEnd';
    this.phaseT = 0;
    this.banner = text;
    this.winner = winner;
    if (winner) {
      winner.wins++;
      winner.combo = 0;
      this.bannerSub = `${winner.def.name} takes round ${this.round}`;
      fx.burst(winner.x, winner.y - 90);
      fx.addTrauma(0.8);
      fx.freeze(8);
      this.audio.ko();
      fx.slowmo = 0.35;
      setTimeout(() => { fx.slowmo = 1; }, 900);
    } else {
      this.bannerSub = 'No one takes the round — fight it again';
    }
  }

  // Resolve one attack swing against the defender. Called every tick while active.
  resolveAttack(att, def, fx) {
    if (!att.attackActive || att.moveHitDone) return;
    const mv = att.move;
    // The fist (or foot) is a point `reach` px in front of the attacker; it lands
    // when it comes within the defender's body half-width.
    const fistX = att.x + att.facing * mv.reach;
    const dx = Math.abs(fistX - def.x);
    const vertical = Math.abs((att.y - att.height / 2) - (def.y - def.height / 2));
    if (dx > 34 || vertical > 110) return; // whiffed: out of range
    att.moveHitDone = true;
    att.registerHit(mv);
    const blocking = def.state === 'block' || def.state === 'blockstun';
    const blocked = blocking && ((def.facing === 1 && att.x > def.x) || (def.facing === -1 && att.x < def.x));
    const hx = def.x - def.facing * 24;
    const hy = def.y - def.height * 0.6;
    if (blocked) {
      def.takeHit(mv, true);
      fx.sparks(hx, hy, 6, '#9fd8ff');
      fx.addTrauma(0.15);
      fx.freeze(2);
      this.audio.block();
    } else {
      def.takeHit(mv, false);
      fx.sparks(hx, hy, mv.damage >= 9 ? 16 : 10, '#ffd23e');
      fx.addTrauma(mv.damage >= 9 ? 0.5 : 0.32);
      fx.freeze(mv.hitstop);
      if (mv.damage >= 9) this.audio.kick(); else this.audio.punch();
    }
  }

  fireSpecial(att, foe, fx) {
    const kind = att.move.kind;
    if (kind === 'bolt') {
      this.projectiles.push({
        kind: 'bolt', x: att.x + att.facing * 50, y: att.y - 95, vx: att.facing * 9,
        damage: 8, owner: att, radius: 18, color: '#ff7a2f', life: 90,
      });
    } else if (kind === 'quake') {
      this.projectiles.push({
        kind: 'quake', x: att.x + att.facing * 60, y: STAGE.floor - 12, vx: att.facing * 5.5,
        damage: 10, owner: att, radius: 22, color: '#9fd8ff', life: 110,
      });
    }
    fx.sparks(att.x + att.facing * 50, att.y - 95, 8, '#ffd23e');
    this.audio.special();
  }

  updateProjectiles(fx) {
    for (const p of this.projectiles) {
      p.x += p.vx;
      p.life--;
      if (p.kind === 'quake' && Math.random() < 0.5) {
        fx.dust(p.x, STAGE.floor, 1);
      }
      const def = p.owner === this.f1 ? this.f2 : this.f1;
      const dx = Math.abs(p.x - def.x);
      const dy = p.kind === 'quake'
        ? Math.abs(p.y - def.y)
        : Math.abs(p.y - (def.y - def.height / 2));
      const hitR = p.kind === 'quake' ? 34 : 30;
      if (dx < hitR + 20 && dy < (p.kind === 'quake' ? 60 : 70) && def.state !== 'ko') {
        const blocking = def.state === 'block' || def.state === 'blockstun';
        const blocked = blocking && ((def.facing === 1 && p.x > def.x) || (def.facing === -1 && p.x < def.x));
        if (blocked) {
          def.takeHit({ damage: p.damage, knockback: 2 }, true);
          fx.sparks(def.x, def.y - 80, 6, '#9fd8ff');
          this.audio.block();
        } else {
          def.takeHit({ damage: p.damage, knockback: 7 }, false);
          fx.sparks(def.x, def.y - 80, 14, '#ffd23e');
          fx.addTrauma(0.45);
          fx.freeze(5);
          this.audio.punch();
          p.owner.registerHit({ meter: 8 });
        }
        p.life = 0;
      }
      if (p.x < 20 || p.x > 1260) p.life = 0;
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);
  }
}
