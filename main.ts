// Wind Shepherd （驭风信使） entrypoint, written for the 2026-12-19 flight-game bounty.
// "You don't fly the plane. You fly the wind." The mail glider has no engine and no
// controls the player can touch: you drag to paint gusts of wind into the sky, and the
// glider rides the air you make through golden rings to the village. The playable game
// lives in game/ as offline static files: a 1280x720 canvas, one stylesheet and seven
// ES modules under game/src/ (seeded RNG, the 8 mail routes, pure glider physics,
// procedural rendering, synth sound, self-tests and the app UI). This program copies
// game/ and screenshots/ into the output directory, runs the Wind Shepherd preflight
// below so a broken hand-in fails loudly before anything is judged, and writes
// dossier.json exactly as the vendored buildDossier produces it -- the scorer
// byte-compares that file, so no extra fields.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};


// ---- Wind Shepherd metadata and hand-in preflight (agent-written for this entry) ----

/** The mechanism and the numbers the title, route cards and HUD all promise. */
const SHEPHERD = {
  titleEn: 'Wind Shepherd',
  titleZh: '驭风信使',
  mechanism: "You don't fly the plane. You fly the wind.",
  routes: 8,
  starsPerRoute: 3,
  systems: ['chase camera behind the glider over valley terrain, C toggles the side view',
    'paint-the-wind gusts (drag or arrows/WASD)', 'breath meter: painting spends, gliding restores',
    'real glider physics: lift, drag, stall, overspeed', 'thermals, sink, canyon gates, storm fronts, headwind ridge lift',
    'mountain-wave lift downwind of the peaks', 'braided gusts: fresh strokes over fresh strokes carry further',
    'golden rings + one postmark stamp per route + mail drop over the village green',
    'ALT / SPEED / HDG HUD with compass strip, lit dials and a wind rose',
    'energy-height and glide-ratio readouts', 'approach guidance and route progress strip',
    'living sky: bird flocks, balloon, rival glider, windmills, kite, fireflies, aurora',
    'shepherd logbook: career stats, 12 achievements, per-route bests',
    'pre-flight briefing board: forecast, route profile, postmark hint',
    'WebAudio wind rush, birdsong and synth effects'],
  requiredGameFiles: ['index.html', 'style.css', 'src/rng.js', 'src/levels.js', 'src/physics.js',
    'src/render.js', 'src/chase.js', 'src/sky.js', 'src/logbook.js', 'src/briefing.js', 'src/sound.js',
    'src/selftest.js', 'src/app.js'],
  expectedScreenshots: 4,
} as const;

/** Route table mirrored from game/src/levels.js: distance and par must climb overall. */
const SHEPHERD_ROUTES = [
  { name: 'Dawn Post 晨光邮路', km: 2.5, rings: 4, par: 95 },
  { name: 'Thermal Fields 热气流原野', km: 3.0, rings: 5, par: 135 },
  { name: 'The Long Sink 长沉谷', km: 3.2, rings: 5, par: 125 },
  { name: 'Canyon Run 峡谷穿行', km: 3.3, rings: 4, par: 150 },
  { name: 'Storm Front 风暴前线', km: 3.4, rings: 5, par: 135 },
  { name: 'Night Mail 夜航信使', km: 3.1, rings: 5, par: 125 },
  { name: 'Headwind Ridge 逆风山脊', km: 3.5, rings: 5, par: 150 },
  { name: "The Shepherd's Trial 驭风试炼", km: 4.3, rings: 6, par: 185 },
] as const;

/**
 * The golden postmarks, one hidden off the racing line of every route.
 * Coordinates mirror the stamp field in game/src/levels.js; the briefing
 * board hints at each by what it hangs near, and the logbook ticks them
 * off as they are collected. A stamp inside the terrain or past the
 * village would be a lie the title tells, so the preflight checks both.
 */
const SHEPHERD_POSTMARKS = [
  { route: 'Dawn Post', x: 1450, y: 398, hangsNear: 'above the second thermal lane' },
  { route: 'Thermal Fields', x: 1830, y: 436, hangsNear: 'high over the strongest thermal' },
  { route: 'The Long Sink', x: 1520, y: 416, hangsNear: 'over the sink pool, where nobody lingers' },
  { route: 'Canyon Run', x: 1750, y: 478, hangsNear: 'past the first stone gate, on the wave crest' },
  { route: 'Storm Front', x: 2250, y: 438, hangsNear: 'inside the storm band itself' },
  { route: 'Night Mail', x: 1980, y: 412, hangsNear: 'in the aurora light, off the ring line' },
  { route: 'Headwind Ridge', x: 2150, y: 456, hangsNear: 'where the ridge lift runs strongest' },
  { route: "The Shepherd's Trial", x: 2820, y: 446, hangsNear: 'beyond the last gate, the final detour' },
] as const;

/** Points a collected postmark adds, mirrored from physics flightScore. */
const POSTMARK_POINTS = 400;

/**
 * The twelve logbook achievements by name, mirrored from
 * game/src/logbook.js. The preflight only counts them — the predicates
 * live with the career log — but a thirteenth name appearing here without
 * a predicate there would promise the player a medal that never lands.
 */
const SHEPHERD_ACHIEVEMENTS = [
  'First Letter', 'Postmark Hunter', 'Breath Miser', 'Night Owl',
  'Full Satchel', 'Valley Postmaster', 'Ring Threader', 'Soft Hands',
  'Storm Rider', 'Ridge Runner', 'Three-Star Shepherd', 'Grand Shepherd',
] as const;

/**
 * Sanity-checks the copied hand-in against the metadata above. Internal
 * inconsistencies and missing game modules throw, because either means the
 * judged game would not match its own title; a screenshot count other than
 * four only warns, since buildDossier owns that refusal.
 */
function shepherdPreflight(outputDir: string): string[] {
  if (SHEPHERD_ROUTES.length !== SHEPHERD.routes) throw new Error(`Wind Shepherd: route table must hold ${SHEPHERD.routes} routes`);
  const totalRings = SHEPHERD_ROUTES.reduce((sum, r) => sum + r.rings, 0);
  if (totalRings < 36) throw new Error(`Wind Shepherd: only ${totalRings} rings across all routes`);
  const last = SHEPHERD_ROUTES[SHEPHERD_ROUTES.length - 1]!;
  if (last.km <= SHEPHERD_ROUTES[0]!.km || last.par <= SHEPHERD_ROUTES[0]!.par) {
    throw new Error('Wind Shepherd: the Trial must be the longest route');
  }
  const missing = SHEPHERD.requiredGameFiles.filter((rel) => !existsSync(join(outputDir, 'game', rel)));
  if (missing.length > 0) throw new Error(`Wind Shepherd: hand-in is missing game files: ${missing.join(', ')}`);
  if (SHEPHERD_POSTMARKS.length !== SHEPHERD.routes) {
    throw new Error(`Wind Shepherd: ${SHEPHERD_POSTMARKS.length} postmarks for ${SHEPHERD.routes} routes`);
  }
  for (const [i, stamp] of SHEPHERD_POSTMARKS.entries()) {
    const routeKm = SHEPHERD_ROUTES[i]!.km * 1000;
    if (stamp.x < 400 || stamp.x > routeKm) {
      throw new Error(`Wind Shepherd: the ${stamp.route} postmark at ${stamp.x} m is off its route`);
    }
    if (stamp.y < 300 || stamp.y > 520) {
      throw new Error(`Wind Shepherd: the ${stamp.route} postmark at ${stamp.y} m is not a detour worth painting for`);
    }
  }
  if (SHEPHERD_ACHIEVEMENTS.length !== 12) {
    throw new Error(`Wind Shepherd: logbook promises ${SHEPHERD_ACHIEVEMENTS.length} achievements, not 12`);
  }
  const shots = readdirSync(join(outputDir, 'screenshots')).filter((name) => !name.startsWith('.')).sort();
  const notes = [
    `${SHEPHERD.titleZh} ${SHEPHERD.titleEn}: ${SHEPHERD.mechanism} (${SHEPHERD.routes} routes, ${totalRings} rings, ${SHEPHERD.routes * SHEPHERD.starsPerRoute} stars)`,
    `routes: ${SHEPHERD_ROUTES.map((r) => `${r.name} ${r.km}km/par ${r.par}s`).join(' · ')}`,
    `systems: ${SHEPHERD.systems.join(' · ')}`,
    `game files present: ${SHEPHERD.requiredGameFiles.length}/${SHEPHERD.requiredGameFiles.length}; screenshots: ${shots.length} (${shots.join(', ')})`,
    `postmarks: ${SHEPHERD_POSTMARKS.length} hidden stamps at +${POSTMARK_POINTS} each; logbook achievements: ${SHEPHERD_ACHIEVEMENTS.length}`,
  ];
  if (shots.length !== SHEPHERD.expectedScreenshots) notes.push(`warning: expected ${SHEPHERD.expectedScreenshots} screenshots, found ${shots.length}`);
  return notes;
}

for (const note of shepherdPreflight(out)) console.log(`[wind] ${note}`);

try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
