// game.js — the loop and the screens: title, intro, fight, round end, match end.
// Fixed 60 Hz timestep; hit-stop freezes simulation (real-time countdown) while
// shake keeps decaying, per game-feel. Input is read as named actions, buffered
// presses fire attacks, and a CPU controller can drive either fighter (VS CPU
// mode, demo mode, and the ?shot= presets the screenshots use).
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Fighter, FIGHTER_DEFS, STAGE } from './fighters.js';
import { Fx, Match } from './combat.js';
import { CPUController } from './ai.js';
import { drawStage, drawFighter, drawProjectiles, drawParticles, drawHUD } from './render.js';

const W = 1280;
const H = 720;
const STEP = 1 / 60;

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = new Input(canvas);
    this.audio = new AudioEngine();
    this.fx = new Fx();
    this.mode = 'title'; // title | fight
    this.vsCPU = false;
    this.demo = false;
    this.paused = false;
    this.time = 0;
    this.menuIndex = 0;
    this.menuItems = ['2 PLAYERS', 'VS CPU', 'HOW TO PLAY'];
    this.showHelp = false;

    const params = new URLSearchParams(window.location.search);
    this.shot = params.get('shot');
    this.seed = Number(params.get('seed') || 7);
    this.rng = seededRandom(this.seed);

    this.f1 = new Fighter(FIGHTER_DEFS.kira, 420, 1);
    this.f2 = new Fighter(FIGHTER_DEFS.bram, 860, -1);
    this.match = new Match(this.f1, this.f2, this.audio);
    this.cpu1 = new CPUController(this.seed + 11);
    this.cpu2 = new CPUController(this.seed + 23);
    this.last = performance.now();
    this.acc = 0;

    // test/automation hook: screenshots wait on window.__EMBER
    window.__EMBER = {
      get mode() { return this._game.mode; },
      get phase() { return this._game.match.phase; },
      get banner() { return this._game.match.banner; },
      get f1() { return { hp: this._game.f1.hp, x: this._game.f1.x, state: this._game.f1.state, wins: this._game.f1.wins }; },
      get f2() { return { hp: this._game.f2.hp, x: this._game.f2.x, state: this._game.f2.state, wins: this._game.f2.wins }; },
      _game: this,
    };

    // shot presets: real matches, staged so the screenshot shows the moment.
    if (this.shot === 'play' || this.shot === 'special' || this.shot === 'end') {
      this.startFight(true, true);
      if (this.shot === 'play') {
        this.f1.hp = 78; this.f2.hp = 62;
        this.f1.x = 520; this.f2.x = 700;
        this.match.phase = 'fight';
        this.match.banner = '';
        this.match.timer = 47 * 60;
      } else if (this.shot === 'special') {
        this.f1.x = 380; this.f2.x = 900; // far apart, so the bolt is mid-flight at capture
        this.f1.meter = 100; this.f2.meter = 40;
        this.match.phase = 'fight';
        this.match.banner = '';
        this.match.timer = 52 * 60;
        this._shotSpecialAt = 0.7; // seconds in: Kira fires her Ember Bolt
      } else if (this.shot === 'end') {
        this.f1.wins = 1; this.f2.wins = 0;
        this.f2.hp = 6;
        this.f1.x = 560; this.f2.x = 720;
        this.match.phase = 'fight';
        this.match.banner = '';
        this.match.timer = 33 * 60;
      }
    }
    if (params.get('demo') === '1') this.startFight(true, true);

    requestAnimationFrame((t) => this.frame(t));
  }

  startFight(vsCPU, demo = false) {
    this.audio.ensure();
    this.vsCPU = vsCPU;
    this.demo = demo;
    this.mode = 'fight';
    this.match.startMatch();
    this.audio.startMusic();
    this.input.clearBuffer();
    this.input.registerButtons([]);
  }

  backToTitle() {
    this.mode = 'title';
    this.showHelp = false;
    this.match.phase = 'intro';
    this.match.banner = '';
    this.audio.stopMusic();
    this.f1 = new Fighter(FIGHTER_DEFS.kira, 420, 1);
    this.f2 = new Fighter(FIGHTER_DEFS.bram, 860, -1);
    this.match = new Match(this.f1, this.f2, this.audio);
    this.input.registerButtons(this.menuButtons());
  }

  menuButtons() {
    return [
      { x: 440, y: 400, w: 400, h: 52, action: '2p' },
      { x: 440, y: 464, w: 400, h: 52, action: 'cpu' },
      { x: 440, y: 528, w: 400, h: 52, action: 'help' },
    ];
  }

  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(STEP);
    }
    this.render();
  }

  readPlayer(player, cpu) {
    if (cpu) return cpu.update(player === 0 ? this.f1 : this.f2, player === 0 ? this.f2 : this.f1, STEP);
    const act = {
      left: this.input.held(player, 'left'),
      right: this.input.held(player, 'right'),
      jump: this.input.held(player, 'jump'),
      down: this.input.held(player, 'down'),
      punch: this.input.held(player, 'punch'),
      kick: this.input.held(player, 'kick'),
      special: this.input.held(player, 'special'),
    };
    const edges = {
      punch: this.input.consume(player, 'punch'),
      kick: this.input.consume(player, 'kick'),
      special: this.input.consume(player, 'special'),
      jump: this.input.consume(player, 'jump'),
    };
    return { act, edges };
  }

  tick(dt) {
    this.time += dt;
    this.input.beginTick(dt);
    this.fx.update();

    // global keys (edges, so a quick tap is never missed between ticks)
    if (this.input.edge('KeyM')) {
      this.audio.setMuted(!this.audio.muted);
    }
    if (this.input.edge('KeyP') && this.mode === 'fight') {
      this.paused = !this.paused;
    }
    if (this.paused) return;

    if (this.mode === 'title') {
      this.tickTitle();
      return;
    }

    // hit-stop freezes the simulation (but not the fx decay above)
    if (this.fx.hitstop > 0) {
      this.fx.hitstop--;
      return;
    }
    const scaled = dt * this.fx.slowmo;

    // shot script: Kira fires her special once for the special screenshot
    if (this._shotSpecialAt !== undefined) {
      this._shotSpecialAt -= scaled;
      if (this._shotSpecialAt <= 0) {
        this._shotSpecialAt = undefined;
        this.f1.startMove('special');
      }
    }

    const p1 = this.readPlayer(0, this.demo ? this.cpu1 : null);
    const p2 = this.readPlayer(1, this.vsCPU || this.demo ? this.cpu2 : null);

    // dash on double-tap
    for (const [player, f] of [[0, this.f1], [1, this.f2]]) {
      const d = this.input.takeDash(player);
      if (d && f.onGround && !f.busy) {
        f.dashDir = d === 'left' ? -1 : 1;
        f.dashT = 11;
        this.fx.dust(f.x, STAGE.floor, 4);
      }
    }

    // whiff whoosh on a fresh swing
    for (const f of [this.f1, this.f2]) {
      if ((f.state === 'punch' || f.state === 'kick') && f.stateT === 1) this.audio.whiff();
      if (f.state === 'jump' && f.stateT === 1) this.audio.jump();
    }

    if (this.match.phase === 'fight') {
      this.f1.update(p1.act, p1.edges, this.f2);
      this.f2.update(p2.act, p2.edges, this.f1);
      // special projectiles spawn at the move's active frame
      for (const [att] of [[this.f1], [this.f2]]) {
        if (att.state === 'special' && att.move && att.stateT === att.move.startup && !att.moveFired) {
          att.moveFired = true;
          this.match.fireSpecial(att, att === this.f1 ? this.f2 : this.f1, this.fx);
        }
      }
      this.match.resolveAttack(this.f1, this.f2, this.fx);
      this.match.resolveAttack(this.f2, this.f1, this.fx);
    } else {
      // fighters idle through intro / round end / match end
      this.f1.update({ left: false, right: false, jump: false, down: false, punch: false, kick: false, special: false },
        { punch: false, kick: false, special: false, jump: false }, this.f2);
      this.f2.update({ left: false, right: false, jump: false, down: false, punch: false, kick: false, special: false },
        { punch: false, kick: false, special: false, jump: false }, this.f1);
    }
    this.match.update(this.fx);

    // rematch / back to title on match end
    if (this.match.phase === 'matchEnd') {
      if (this.input.consume(0, 'punch') || this.input.consume(0, 'jump') || this.input.takeClick() === 'rematch') {
        this.audio.click();
        this.startFight(this.vsCPU, this.demo);
      }
      if (this.input.edge('Escape')) this.backToTitle();
    }
  }

  tickTitle() {
    // idle animation fighters behind the logo
    this.f1.update({ left: false, right: false, jump: false, down: false, punch: false, kick: false, special: false },
      { punch: false, kick: false, special: false, jump: false }, this.f2);
    this.f2.update({ left: false, right: false, jump: false, down: false, punch: false, kick: false, special: false },
      { punch: false, kick: false, special: false, jump: false }, this.f1);
    this.f1.x = 420; this.f2.x = 860;
    this.f1.facing = 1; this.f2.facing = -1;

    const click = this.input.takeClick();
    if (click === '2p') { this.audio.ensure(); this.audio.click(); this.startFight(false); return; }
    if (click === 'cpu') { this.audio.ensure(); this.audio.click(); this.startFight(true); return; }
    if (click === 'help') { this.audio.ensure(); this.audio.click(); this.showHelp = !this.showHelp; return; }

    if (this.input.consume(0, 'jump') || this.input.consume(0, 'punch')) {
      this.audio.ensure();
      this.audio.click();
      if (this.menuIndex === 1) { this.startFight(true); return; }
      if (this.menuIndex === 2) { this.showHelp = !this.showHelp; return; }
      this.startFight(false);
      return;
    }
    // menu navigation with the arrow keys
    if (this.input.edge('ArrowUp')) {
      this.menuIndex = (this.menuIndex + 2) % this.menuItems.length;
    }
    if (this.input.edge('ArrowDown')) {
      this.menuIndex = (this.menuIndex + 1) % this.menuItems.length;
    }
    if (this.input.edge('KeyC')) {
      this.audio.ensure();
      this.audio.click();
      this.startFight(true);
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    const shake = this.fx.shakeOffset(this.time);
    ctx.translate(shake.x, shake.y);
    drawStage(ctx, this.time, W, H);
    if (this.mode === 'title') {
      drawFighter(ctx, this.f1, this.time);
      drawFighter(ctx, this.f2, this.time);
      this.drawTitle(ctx);
    } else {
      drawProjectiles(ctx, this.match.projectiles);
      drawFighter(ctx, this.f1, this.time);
      drawFighter(ctx, this.f2, this.time);
      drawParticles(ctx, this.fx.particles);
      drawHUD(ctx, this.match, W);
      if (this.paused) {
        ctx.fillStyle = 'rgba(10, 10, 30, 0.6)';
        ctx.fillRect(-20, -20, W + 40, H + 40);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 48px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('PAUSED', W / 2, H / 2);
        ctx.font = '20px sans-serif';
        ctx.fillText('P to resume · Esc for the title screen', W / 2, H / 2 + 40);
      }
      if (this.match.phase === 'matchEnd') {
        ctx.fillStyle = '#ffd23e';
        ctx.font = 'bold 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Press Enter for a rematch · Esc for the title screen', W / 2, 420);
      }
    }
    ctx.restore();
  }

  drawTitle(ctx) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12, 10, 28, 0.55)';
    ctx.fillRect(0, 130, W, 210);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 92px sans-serif';
    ctx.fillText('EMBER CLASH', W / 2, 218);
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px sans-serif';
    ctx.fillText('A two-player fighting game on a lantern rooftop', W / 2, 258);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillStyle = '#ff9d5c';
    ctx.fillText('KIRA the Ember Fox  vs  BRAM the Stone Ox', W / 2, 296);

    // menu buttons
    const items = this.menuItems;
    items.forEach((label, i) => {
      const y = 400 + i * 64;
      ctx.fillStyle = this.menuIndex === i ? '#ffd23e' : 'rgba(255, 255, 255, 0.12)';
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(440, y, 400, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = this.menuIndex === i ? '#1c2340' : '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(label, W / 2, y + 34);
    });
    this.input.registerButtons(this.menuButtons());

    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = '16px sans-serif';
    ctx.fillText('P1: A/D move · W jump · S block · F punch · G kick · H special', W / 2, 620);
    ctx.fillText('P2: Arrows move · K punch · L kick · ; special · Enter: 2 players · C: vs CPU · M: mute', W / 2, 646);
    if (this.showHelp) {
      ctx.fillStyle = 'rgba(12, 10, 28, 0.88)';
      ctx.fillRect(240, 90, 800, 540);
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2;
      ctx.strokeRect(240, 90, 800, 540);
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('HOW TO PLAY', W / 2, 140);
      ctx.fillStyle = '#ffffff';
      ctx.font = '19px sans-serif';
      const lines = [
        'First to 2 rounds wins. 60 seconds a round.',
        '',
        'P1 Kira (fast): A/D move, W jump, S block,',
        'F punch, G kick, H Ember Bolt. Double-tap A/D to dash.',
        '',
        'P2 Bram (heavy): Arrows move, Up jump, Down block,',
        'K punch, L kick, ; Quake Slam.',
        '',
        'Landing hits builds meter. At 25+ meter, your',
        'special fires a projectile (Kira) or a ground wave (Bram).',
        'Blocking holds chip damage only — never a KO.',
        '',
        'P pauses · M mutes · Esc returns to this screen.',
      ];
      lines.forEach((line, i) => ctx.fillText(line, W / 2, 180 + i * 28));
      ctx.fillStyle = '#ffd23e';
      ctx.fillText('Click anywhere to close', W / 2, 600);
    }
  }
}
