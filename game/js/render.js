// render.js — everything the eye sees, drawn with canvas paths only.
// The stage is a lantern rooftop at dusk; the fighters are vector-drawn with
// distinct silhouettes (Kira: slim fox, orange; Bram: broad ox, slate blue).
// Limbs are thick round-capped lines posed from the fighter's state, so the
// same drawing code shows idle, walk, attacks, block, hit and KO. The HUD
// (health, timer, round pips, meter, names) is drawn in-canvas so screenshots
// of the game show the whole match at a glance.
import { STAGE } from './fighters.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawStage(ctx, t, W, H) {
  // dusk sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1c2340');
  sky.addColorStop(0.45, '#4a3560');
  sky.addColorStop(0.75, '#b45a3c');
  sky.addColorStop(1, '#e08a4e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // low sun
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(1050, 330, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 160, 0.25)';
  ctx.beginPath();
  ctx.arc(1050, 330, 90, 0, Math.PI * 2);
  ctx.fill();
  // far skyline
  ctx.fillStyle = '#2c2a4a';
  const far = [[0, 430, 90, 170], [80, 470, 70, 130], [150, 420, 110, 180], [260, 480, 60, 120], [330, 440, 120, 160], [470, 490, 80, 110], [560, 450, 100, 150], [680, 480, 90, 120], [790, 430, 120, 170], [920, 480, 80, 120], [1010, 450, 110, 150], [1130, 480, 150, 120]];
  for (const [x, y, w, h] of far) ctx.fillRect(x, y, w, h);
  // near skyline with lit windows
  ctx.fillStyle = '#1a1830';
  const near = [[40, 500, 120, 100], [200, 520, 90, 80], [330, 490, 140, 110], [520, 520, 110, 80], [680, 500, 130, 100], [850, 525, 100, 75], [1000, 495, 150, 105], [1180, 520, 100, 80]];
  for (const [x, y, w, h] of near) {
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255, 210, 110, 0.85)';
    for (let wy = y + 14; wy < y + h - 12; wy += 24) {
      for (let wx = x + 12; wx < x + w - 12; wx += 26) {
        if (((wx * 7 + wy * 13) % 5) < 2) ctx.fillRect(wx, wy, 8, 10);
      }
    }
    ctx.fillStyle = '#1a1830';
  }
  // rooftop floor
  ctx.fillStyle = '#5a3d28';
  ctx.fillRect(0, STAGE.floor, W, H - STAGE.floor);
  ctx.fillStyle = '#6d4a30';
  for (let x = 0; x < W; x += 90) ctx.fillRect(x, STAGE.floor, 3, H - STAGE.floor);
  ctx.fillStyle = '#3d2817';
  ctx.fillRect(0, STAGE.floor, W, 6);
  // hanging paper lanterns, swaying gently
  drawLantern(ctx, 210, 120, 34, t, '#ff9d5c');
  drawLantern(ctx, 640, 90, 42, t + 1.3, '#ffb46b');
  drawLantern(ctx, 1090, 130, 30, t + 2.6, '#ff8a4d');
  // drifting embers
  ctx.fillStyle = 'rgba(255, 180, 90, 0.7)';
  for (let i = 0; i < 26; i++) {
    const ex = (i * 173 + t * 12) % 1300;
    const ey = 120 + ((i * 97 + t * 22) % 430);
    ctx.beginPath();
    ctx.arc(ex, ey, 1.6 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLantern(ctx, x, y, r, t, color) {
  const sway = Math.sin(t * 0.9) * 6;
  ctx.strokeStyle = '#2a1c10';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x + sway, y - r - 6);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x + sway, y, r * 0.78, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 240, 200, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x + sway, y, r * 0.45, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1c10';
  ctx.fillRect(x + sway - 8, y - r - 8, 16, 7);
  ctx.fillRect(x + sway - 8, y + r + 1, 16, 7);
}

// Draw one fighter from its state. All limbs are thick lines posed procedurally.
export function drawFighter(ctx, f, t) {
  const def = f.def;
  const dir = f.facing;
  const hipY = f.y;
  const hipX = f.x;
  const h = f.height;
  const flash = f.flashT > 0;

  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(hipX, STAGE.floor + 8, 42, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(hipX, hipY);
  ctx.scale(dir, 1); // face the opponent
  const body = flash ? '#ffffff' : def.body;
  const dark = flash ? '#dddddd' : def.dark;
  const skin = flash ? '#ffffff' : def.skin;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // pose angles from state
  let lean = 0; // torso lean, degrees, + = forward
  let legA = 0; let legB = 0; // leg swings
  let armA = 20; let armB = -30; // guard arms
  let crouch = 0;
  let koFall = 0;
  const mv = f.move;
  const mt = f.stateT;
  switch (f.state) {
    case 'idle':
      lean = 4 + Math.sin(t * 2 + f.x) * 1.5;
      armA = 25 + Math.sin(t * 2) * 4;
      break;
    case 'walk': {
      const ph = f.walkPhase;
      legA = Math.sin(ph) * 28;
      legB = -Math.sin(ph) * 28;
      armA = -Math.sin(ph) * 18 + 10;
      armB = Math.sin(ph) * 18 - 10;
      lean = 8;
      break;
    }
    case 'jump':
      legA = -32; legB = 24; armA = -70; armB = -110; lean = 6;
      break;
    case 'crouch':
    case 'block':
      crouch = 1;
      armA = 70; armB = 55;
      lean = 12;
      break;
    case 'punch': {
      const ext = mt < mv.startup ? (mt / mv.startup) * 0.4 : mt < mv.startup + mv.active ? 1 : 1 - ((mt - mv.startup - mv.active) / mv.recovery) * 0.7;
      armA = 90 * ext; // punching arm straight out
      armB = -20;
      lean = 14 * ext;
      break;
    }
    case 'kick': {
      const ext = mt < mv.startup ? (mt / mv.startup) * 0.3 : mt < mv.startup + mv.active ? 1 : 1 - ((mt - mv.startup - mv.active) / mv.recovery) * 0.7;
      legA = 88 * ext; // kicking leg straight out
      legB = -14;
      armA = -50; armB = 40;
      lean = -8 * ext + 6;
      break;
    }
    case 'special': {
      const ext = mt < mv.startup ? (mt / mv.startup) * 0.5 : 1;
      armA = 80 * ext; armB = 80 * ext;
      lean = 10;
      break;
    }
    case 'hitstun':
      lean = -16; armA = -60; armB = -80;
      break;
    case 'blockstun':
      lean = -10; armA = 80; armB = 65;
      break;
    case 'ko':
      koFall = 1;
      break;
    case 'win':
      armA = -150; armB = -150; lean = -6;
      break;
    default:
      break;
  }

  const torsoLen = h * 0.52 * (1 - crouch * 0.3);
  const legLen = h * 0.48 * (1 - crouch * 0.25);
  const hipDy = -crouch * 26;

  if (koFall === 1) {
    // lying flat on the floor
    ctx.rotate(-Math.PI / 2);
    drawLimb(ctx, 0, 0, 0, legLen, 9, dark);
    drawLimb(ctx, 0, 0, 8, legLen, 9, dark);
    drawLimb(ctx, 0, -torsoLen * 0.4, 0, torsoLen, 13, body);
    drawHead(ctx, 0, -torsoLen - 16, def, 'x', t);
    ctx.restore();
    return;
  }

  // legs (from hip): thigh then shin, chained at the knee
  const kneeA = drawLimb(ctx, 0, hipDy, legA, legLen / 2, 12, dark);
  drawLimb(ctx, kneeA[0], kneeA[1], legA + 18, legLen / 2, 11, dark);
  const kneeB = drawLimb(ctx, 0, hipDy, legB, legLen / 2, 12, dark);
  drawLimb(ctx, kneeB[0], kneeB[1], legB - 18, legLen / 2, 11, dark);
  // torso (leaning)
  const shX = Math.sin((lean * Math.PI) / 180) * torsoLen;
  const shY = hipDy - Math.cos((lean * Math.PI) / 180) * torsoLen;
  ctx.strokeStyle = body;
  ctx.lineWidth = def.bulk;
  ctx.beginPath();
  ctx.moveTo(0, hipDy);
  ctx.lineTo(shX, shY);
  ctx.stroke();
  // sash / belt
  ctx.strokeStyle = def.accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-8, hipDy - 4);
  ctx.lineTo(8, hipDy - 4);
  ctx.stroke();
  // arms (from shoulder): sleeves in the body colour, fists in skin
  const fistA = drawLimb(ctx, shX, shY, armA, 34, 9, body);
  const fistB = drawLimb(ctx, shX, shY, armB, 34, 9, body);
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(fistA[0], fistA[1], 6, 0, Math.PI * 2);
  ctx.arc(fistB[0], fistB[1], 6, 0, Math.PI * 2);
  ctx.fill();
  // head
  const mouth = f.state === 'hitstun' || f.state === 'ko' ? 'o' : f.state === 'win' ? 'grin' : 'flat';
  const eyes = f.state === 'ko' ? 'x' : f.state === 'win' ? 'happy' : 'dot';
  drawHead(ctx, shX + Math.sin((lean * Math.PI) / 180) * 22, shY - 26, def, eyes, t, mouth);
  ctx.restore();
}

function drawLimb(ctx, x, y, angleDeg, len, width, color) {
  const a = (angleDeg * Math.PI) / 180;
  const x2 = x + Math.sin(a) * len;
  const y2 = y + Math.cos(a) * len;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  return [x2, y2];
}

function drawHead(ctx, cx, cy, def, eyes, t, mouth = 'flat') {
  const r = 20;
  // fighter-specific silhouette: Kira's fox ears, Bram's ox horns
  ctx.fillStyle = def.body;
  if (def.id === 'kira') {
    ctx.beginPath();
    ctx.moveTo(cx - 16, cy - 12);
    ctx.lineTo(cx - 20, cy - 34);
    ctx.lineTo(cx - 4, cy - 20);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 16, cy - 12);
    ctx.lineTo(cx + 20, cy - 34);
    ctx.lineTo(cx + 4, cy - 20);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = '#e8dcc8';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 14);
    ctx.quadraticCurveTo(cx - 30, cy - 30, cx - 26, cy - 42);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 14, cy - 14);
    ctx.quadraticCurveTo(cx + 30, cy - 30, cx + 26, cy - 42);
    ctx.stroke();
  }
  // face
  ctx.fillStyle = def.skin;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1c1c1c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // eyes
  ctx.fillStyle = '#1c1c1c';
  if (eyes === 'x') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 12 - 4, cy - 6);
      ctx.lineTo(cx + s * 12 + 4, cy + 2);
      ctx.moveTo(cx + s * 12 + 4, cy - 6);
      ctx.lineTo(cx + s * 12 - 4, cy + 2);
      ctx.stroke();
    }
  } else if (eyes === 'happy') {
    ctx.lineWidth = 2.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 9, cy - 2, 5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(cx - 8, cy - 3, 2.6, 0, Math.PI * 2);
    ctx.arc(cx + 8, cy - 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // mouth
  ctx.strokeStyle = '#1c1c1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (mouth === 'grin') {
    ctx.arc(cx, cy + 2, 9, 0.15 * Math.PI, 0.85 * Math.PI);
  } else if (mouth === 'o') {
    ctx.arc(cx, cy + 7, 4, 0, Math.PI * 2);
  } else {
    ctx.moveTo(cx - 6, cy + 8);
    ctx.lineTo(cx + 6, cy + 8);
  }
  ctx.stroke();
  // Kira's tail (behind the body, sways)
  if (def.id === 'kira') {
    ctx.strokeStyle = def.body;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-14, -30);
    ctx.quadraticCurveTo(-44, -44 + Math.sin(t * 3) * 6, -52, -14 + Math.sin(t * 3) * 6);
    ctx.stroke();
    ctx.strokeStyle = def.accent;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-46, -26 + Math.sin(t * 3) * 6);
    ctx.quadraticCurveTo(-52, -18 + Math.sin(t * 3) * 6, -52, -14 + Math.sin(t * 3) * 6);
    ctx.stroke();
  }
}

export function drawProjectiles(ctx, projectiles) {
  for (const p of projectiles) {
    if (p.kind === 'bolt') {
      ctx.fillStyle = '#ff7a2f';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 122, 47, 0.4)';
      ctx.beginPath();
      ctx.arc(p.x - p.vx * 2, p.y, p.radius * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // quake: a rolling shockwave hugging the floor
      ctx.fillStyle = 'rgba(159, 216, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 26, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 6, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    if (p.kind === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * 0.7;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 2, p.y - p.vy * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawHUD(ctx, match, W) {
  const f1 = match.f1;
  const f2 = match.f2;
  // health bars
  drawHealthBar(ctx, 40, 26, 480, 26, f1.hp, '#ff7a2f', false);
  drawHealthBar(ctx, W - 520, 26, 480, 26, f2.hp, '#4a7fb5', true);
  // names + round pips
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${f1.def.name} — ${f1.def.title}`, 40, 78);
  ctx.textAlign = 'right';
  ctx.fillText(`${f2.def.title} — ${f2.def.name}`, W - 40, 78);
  drawPips(ctx, 40, 88, f1.wins, '#ffd23e');
  drawPips(ctx, W - 40, 88, f2.wins, '#ffd23e');
  // timer
  const secs = Math.max(0, Math.ceil(match.timer / 60));
  ctx.fillStyle = '#1c2340';
  ctx.beginPath();
  ctx.arc(W / 2, 44, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W / 2, 44, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = secs <= 10 ? '#ff5a4e' : '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(secs), W / 2, 53);
  // meters
  drawMeter(ctx, 40, 660, 300, f1.meter, '#ff7a2f', 'P1 METER');
  drawMeter(ctx, W - 340, 660, 300, f2.meter, '#4a7fb5', 'P2 METER');
  // combo counters
  ctx.font = 'bold 22px sans-serif';
  if (f1.combo >= 2) {
    ctx.fillStyle = '#ffd23e';
    ctx.textAlign = 'left';
    ctx.fillText(`${f1.combo} HITS!`, 40, 140);
  }
  if (f2.combo >= 2) {
    ctx.fillStyle = '#ffd23e';
    ctx.textAlign = 'right';
    ctx.fillText(`${f2.combo} HITS!`, W - 40, 140);
  }
  // banner
  if (match.banner) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20, 16, 40, 0.55)';
    ctx.fillRect(0, 250, W, match.bannerSub ? 120 : 90);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(match.banner, W / 2, 312);
    if (match.bannerSub) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '20px sans-serif';
      ctx.fillText(match.bannerSub, W / 2, 348);
    }
  }
}

function drawHealthBar(ctx, x, y, w, h, hp, color, flip) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  rr(ctx, x - 3, y - 3, w + 6, h + 6, 5);
  ctx.fill();
  ctx.fillStyle = '#3a0d0d';
  rr(ctx, x, y, w, h, 4);
  ctx.fill();
  const fw = (w * Math.max(0, hp)) / 100;
  ctx.fillStyle = hp <= 25 ? '#ff5a4e' : color;
  if (flip) {
    rr(ctx, x + w - fw, y, fw, h, 4);
  } else {
    rr(ctx, x, y, fw, h, 4);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  rr(ctx, x, y, w, h / 2.4, 4);
  ctx.fill();
}

function drawPips(ctx, x, y, wins, color) {
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 26, y, 9, 0, Math.PI * 2);
    if (i < wins) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawMeter(ctx, x, y, w, meter, color, label) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  rr(ctx, x - 3, y - 3, w + 6, 16, 4);
  ctx.fill();
  ctx.fillStyle = '#222';
  rr(ctx, x, y, w, 10, 3);
  ctx.fill();
  ctx.fillStyle = meter >= 25 ? color : '#666';
  rr(ctx, x, y, (w * meter) / 100, 10, 3);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 26);
  if (meter >= 25) {
    ctx.fillStyle = '#ffd23e';
    ctx.fillText('SPECIAL READY', x + 110, y + 26);
  }
}
