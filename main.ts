// main.ts — Ember Clash hand-in (Node 22, standard library only).
// Copies this repo's game/ and screenshots/ into the output directory and
// writes /output/dossier.json with the vendored make.fun library, which is
// what the gate compares byte for byte. Outside the grader, set
// MAKEFUN_OUTPUT_DIR to a local folder instead of /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The game itself is plain static files (game/index.html + ES modules, no
// network), so the dossier is the only thing this program computes.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fresh output: game/ first, then screenshots/ (skipped if absent so a
// local dry run still shows the game-side errors clearly).
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps mirror the gate's own limits for this bounty: dossier text 160 KiB,
// at most 4 screenshots of 256 KiB each, game/ at most 993 entries / 48 MiB,
// no path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    console.error(summarizeRefusals(out));
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// A short pre-flight summary for a local run: counts the game tree and the
// screenshots against the same caps buildDossier enforces, so the reason for
// a refusal is visible without re-running the grader.
function summarizeRefusals(outDir: string): string {
  const lines: string[] = [];
  const gameDir = join(outDir, 'game');
  let entries = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      entries++;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) bytes += lstatSync(p).size;
      else lines.push(`dossier: game/${e.name} is not a plain file`);
    }
  };
  try {
    walk(gameDir);
  } catch {
    lines.push('dossier: game/ is missing or unreadable');
  }
  if (entries > caps.game_max_files) lines.push(`dossier cap: game/ has ${entries} entries (max ${caps.game_max_files})`);
  if (bytes > caps.game_max_bytes) lines.push(`dossier cap: game/ totals ${bytes} bytes (max ${caps.game_max_bytes})`);
  const shotsDir = join(outDir, 'screenshots');
  try {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length === 0) lines.push('dossier: screenshots/ holds no image');
    if (shots.length > 4) lines.push(`dossier cap: screenshots/ has ${shots.length} files (max 4)`);
    for (const name of shots) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > 262144) lines.push(`dossier cap: screenshots/${name} is ${size} bytes (max 262144)`);
    }
  } catch {
    lines.push('dossier: screenshots/ is missing or unreadable');
  }
  return lines.length > 0 ? lines.join('\n') : 'no local pre-flight issue found';
}
