// Visual tour: every landmark of every level from four yaws, in the light a player sees. Builds nothing: run `npm run build` first.
// Usage: node tests/tour.mjs [levels ...] [--near x,z] [--geometry] [--lint]
//   Default: every level, its own weather, exposure 1, zoom 2, plus a stitched zoom 0 overview.
//   --near x,z   shoots that one spot instead of the landmark list, with no overview, and keeps earlier shots.
//   --geometry   adds a pass at exposure 1.6, clear weather, no rain, zooms 1 and 3. For checking connections, never for a look verdict.
//   --lint       only the floater lint, no shots. The default run prints it too, see tests/floaters.mjs. Advisory, findings never fail the run.
// Output in tests/shots/tour/<level>/: <landmark>-y<deg>-z<n>.png, sheet-<landmark>.png, overview.png, and
// with --geometry <landmark>-y<deg>-z<n>-geometry.png and sheet-<landmark>-geometry.png.
// The lint's full list goes to tests/out/lint/<level>.json. Landmarks come from level data, see landmarksOf. Exits 1 on a page error or if anything but the world shows in a shot.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { installLint, lintLevel, lintLines } from './floaters.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist'), outDir = join(root, 'tests', 'shots', 'tour'), lintDir = join(root, 'tests', 'out', 'lint');
const die = (msg) => { console.error(msg); process.exit(1); };
if (!existsSync(join(dist, 'index.html'))) die('dist/index.html missing: run npm run build');

const asked = [];
let near = null, geometry = false, lintOnly = false;
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  if (a[i] === '--near') near = (a[++i] || '').split(',').map(Number);
  else if (a[i] === '--geometry') geometry = true;
  else if (a[i] === '--lint') lintOnly = true;
  else if (a[i].startsWith('--')) die('unknown flag ' + a[i]);
  else asked.push(...a[i].split(','));
}
if (near && (near.length !== 2 || near.some(Number.isNaN))) die('--near takes x,z');

const W = 1280, H = 720, TAU = Math.PI * 2;
const YAWS = [TAU / 8, 3 * TAU / 8, 5 * TAU / 8, 7 * TAU / 8];
const deg = (yaw) => Math.round(yaw * 360 / TAU);

const TYPES = { '.html': 'text/html', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!p.startsWith(dist) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }), sheetPage = await browser.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.goto('http://localhost:' + server.address().port + '/');
await page.waitForFunction(() => window.__wetwire, null, { timeout: 30000 });
await page.evaluate(() => { const w = window.__wetwire; if (w.endIntro) w.endIntro(); });
// A style rather than the hidden attribute, which startMission and the field tips set back.
await page.addStyleTag({ content: '#hud, #tip, #ov { display: none !important; }' });
await page.evaluate(installLint);

// Runs in the page. A level with no contract yet still gets a tour, through a bare mission.
function startLevel([id, geo]) {
  const w = window.__wetwire, L = w.LEVELS[id];
  const m = w.MISSIONS.find((c) => c.level === id) || { id: 'tour-' + id, code: '0000', title: L.name, region: L.name, world: L.kind === 'compound' ? 'compound' : 'city', level: id, weather: 'smog', max: 4 };
  w.seed(1); w.SAVE.agents.forEach((a) => a.deploy = a.alive);
  Object.assign(w.CFG, { cut: false, zoom: 2, exposure: geo ? 1.6 : 1, rain: geo ? 0 : 1 });
  w.startMission(geo ? { ...m, weather: 'clear' } : m);
  if (!w.MS.objs.length) w.MS.objs = [{ id: 'tour', text: '', st: 'open' }]; // sim and HUD read the first objective
  for (let i = 0; i < 30 * 3; i++) w.step(1 / 30); // traffic spreads out, searchlights start
  w.setPause(true);
  const covering = [...document.querySelectorAll('body > *, #app > *')].filter((e) => { const r = e.getBoundingClientRect(); return e.id !== 'app' && e.id !== 'gl' && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }).map((e) => e.id || e.tagName);
  return { weather: geo ? 'clear' : m.weather, covering };
}

// Runs in the page, after startLevel. Hand-named L.landmarks all stay. A generated one within 16 m of an earlier one
// shares its frame (64 by 72 m at zoom 2), so it is dropped.
function landmarksOf(id) {
  const w = window.__wetwire, L = w.LEVELS[id], W = w.WORLD, b = L.bounds, list = [], noPosition = [];
  const add = (name, x, z, always) => {
    x = Math.max(b[0] - 6, Math.min(b[2] + 6, x)); z = Math.max(b[1] - 6, Math.min(b[3] + 6, z)); // where the frame loop clamps the camera
    if (!always && list.some((l) => Math.hypot(l.x - x, l.z - z) < 16)) return;
    const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    let n = base; for (let i = 2; list.some((l) => l.name === n); i++) n = base + '-' + i;
    list.push({ name: n, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
  };
  for (const [n, p] of Object.entries(L.landmarks || {})) add(n, p[0], p[1], true);
  if (W.pad) add('pad', W.pad[0], W.pad[1]);
  for (const zn of L.zones || []) add(zn.type, (zn.rect[0] + zn.rect[2]) / 2, (zn.rect[1] + zn.rect[3]) / 2);
  for (const f of L.features || []) {
    const pts = f.at || f.pts;
    if (f.rect) add(f.type, (f.rect[0] + f.rect[2]) / 2, (f.rect[1] + f.rect[3]) / 2);
    else if (pts) for (const p of pts) add(f.type, p[0], p.length > 2 ? (p[1] + p[2]) / 2 : p[1]); // bridges are [x, z0, z1]
    else if (f.x != null || f.z != null) add(f.type, f.x ?? (b[0] + b[2]) / 2, f.z ?? (b[1] + b[3]) / 2);
    else noPosition.push(f.type);
  }
  for (const [n, p] of Object.entries(L.spots || {})) add(n, p[0], p[1]);
  if (W.door) add('door', W.door.x, W.door.z);
  for (const t of W.towers) add('watchtower', t.x, t.z);
  for (const [x, z] of W.turretSpots) add('turret', x, z);
  return { list, noPosition };
}

async function shoot(path, x, z, yaw, zoom) {
  await page.evaluate(([x, z, yaw, zoom]) => {
    const w = window.__wetwire;
    w.camT.set(x, 0, z); w.camYaw = yaw; w.CFG.zoom = zoom; w.resize();
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, [x, z, yaw, zoom]);
  await page.screenshot({ path, timeout: 150000 });
}

// tiles: [{ path, cap }]. Drawn by a blank page, since the project has no image library. A low fraction shows only that much of each tile, from the bottom.
async function sheet(path, title, cols, scale, tiles, gap = 4, low = 1) {
  const tw = Math.round(W * scale), th = Math.round(H * scale), width = cols * tw + (cols - 1) * gap, shown = Math.round(th * low);
  const html = '<!doctype html><body style="margin:0;background:#000;font:bold 15px monospace;color:#7f7"><div style="padding:6px 8px;white-space:pre">' + title + '</div>'
    + '<div style="display:grid;grid-template-columns:repeat(' + cols + ',' + tw + 'px);gap:' + gap + 'px">'
    + tiles.map((t) => '<div style="position:relative;overflow:hidden;height:' + shown + 'px"><img style="display:block;margin-top:' + (shown - th) + 'px" width="' + tw + '" height="' + th + '" src="data:image/png;base64,' + readFileSync(t.path).toString('base64') + '">'
      + '<span style="position:absolute;left:0;top:0;padding:1px 6px;background:#000">' + t.cap + '</span></div>').join('') + '</div>';
  await sheetPage.setViewportSize({ width, height: 200 });
  await sheetPage.setContent(html, { waitUntil: 'load' });
  writeFileSync(path, await sheetPage.screenshot({ fullPage: true, timeout: 150000 }));
}

// A lattice of camera positions along the view's own axes, so the tiles of this orthographic view line up into one map.
// Fog grows with depth from about the middle of the screen up, so a row spans only the lower half of its shots.
async function overview(level, dir, label) {
  const g = await page.evaluate((yaw) => {
    const w = window.__wetwire, b = w.LEVEL.bounds, keep = [...b];
    w.CFG.zoom = 0; w.resize();
    const mPerPx = 1 / (w.pixelScale() * w.pixelsPerMetre()), across = innerWidth * mPerPx, along = innerHeight * mPerPx / Math.sin(Math.PI / 6);
    const r = [Math.cos(yaw), -Math.sin(yaw)], f = [-Math.sin(yaw), -Math.cos(yaw)], cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2;
    const reach = (u) => Math.max(...[[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map((p) => Math.abs((p[0] - cx) * u[0] + (p[1] - cz) * u[1])));
    const cols = Math.ceil(2 * reach(r) / across), rows = Math.ceil(4 * reach(f) / along), cams = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = (i - (cols - 1) / 2) * across, u = reach(f) - j * along / 2;
      cams.push({ r: j, c: i, x: cx + a * r[0] + u * f[0], z: cz + a * r[1] + u * f[1] });
    }
    // The corners of the lattice lie past the bounds, where the frame loop would clamp the camera. Nothing else reads them while paused.
    b[0] -= 500; b[1] -= 500; b[2] += 500; b[3] += 500;
    return { cols, cams, keep };
  }, YAWS[0]);
  const tiles = [];
  for (const c of g.cams) {
    const path = join(dir, 'overview-r' + c.r + 'c' + c.c + '-y' + deg(YAWS[0]) + '-z0.png');
    await shoot(path, c.x, c.z, YAWS[0], 0);
    tiles.push({ path, cap: Math.round(c.x) + ',' + Math.round(c.z) });
  }
  await page.evaluate((keep) => { const b = window.__wetwire.LEVEL.bounds; keep.forEach((v, i) => b[i] = v); }, g.keep);
  await sheet(join(dir, 'overview.png'), level + ' // overview // ' + label + ' // zoom 0, y' + deg(YAWS[0]), g.cols, 0.5, tiles, 0, 0.5);
  return tiles.length;
}

async function lint(level) {
  const r = await page.evaluate(lintLevel);
  mkdirSync(lintDir, { recursive: true });
  writeFileSync(join(lintDir, level + '.json'), JSON.stringify(r, null, 1));
  console.log(lintLines(level, r).join('\n'));
}

async function tourPass(level, dir, geo) {
  const { weather, covering } = await page.evaluate(startLevel, [level, geo]);
  if (covering.length) throw new Error('showing over the world: ' + covering.join(' '));
  const label = geo ? 'GEOMETRY, connections only // clear, no rain, exposure 1.6' : 'true light // ' + weather + ', exposure 1';
  const { list, noPosition } = near ? { list: [{ name: 'near-' + near.join('-'), x: near[0], z: near[1] }], noPosition: [] } : await page.evaluate(landmarksOf, level);
  const zooms = geo ? [1, 3] : [2], tag = geo ? '-geometry' : '';
  let shots = 0;
  for (const l of list) {
    const tiles = [];
    for (const zoom of zooms) for (const yaw of YAWS) {
      const path = join(dir, l.name + '-y' + deg(yaw) + '-z' + zoom + tag + '.png');
      await shoot(path, l.x, l.z, yaw, zoom);
      tiles.push({ path, cap: 'y' + deg(yaw) + ' z' + zoom }); shots++;
    }
    const title = level + ' // ' + l.name + ' [' + l.x + ',' + l.z + '] // ' + label;
    if (geo) await sheet(join(dir, 'sheet-' + l.name + tag + '.png'), title, 4, 0.5, tiles);
    else await sheet(join(dir, 'sheet-' + l.name + '.png'), title, 2, 1, tiles);
  }
  const tilesO = geo || near ? 0 : await overview(level, dir, label);
  return { list, noPosition, shots, overview: tilesO };
}

let failed = 0;
try {
  const known = await page.evaluate(() => { const w = window.__wetwire; return Object.keys(w.LEVELS).filter((id) => w.LEVELS[id].kind !== 'arena'); });
  for (const id of asked) if (!known.includes(id)) throw new Error('no level ' + id + ', have ' + known.join(' '));
  const levels = asked.length ? asked : known, t0 = Date.now();
  for (const level of levels) {
    if (lintOnly) {
      pageErrors.length = 0;
      await page.evaluate(startLevel, [level, false]);
      await lint(level);
      if (pageErrors.length) { failed++; console.log('FAIL ' + level + ': ' + pageErrors.slice(0, 3).join(' | ')); }
      continue;
    }
    const t1 = Date.now(), dir = join(outDir, level);
    if (!near) rmSync(dir, { recursive: true, force: true }); // a landmark that went away must not leave a sheet behind
    mkdirSync(dir, { recursive: true });
    pageErrors.length = 0;
    const r = await tourPass(level, dir, false), g = geometry ? await tourPass(level, dir, true) : null;
    if (pageErrors.length) { failed++; console.log('FAIL ' + level + ': ' + pageErrors.slice(0, 3).join(' | ')); }
    console.log(level.padEnd(10) + String(r.list.length).padStart(3) + ' landmarks  ' + String(r.shots + (g ? g.shots : 0)).padStart(3) + ' shots  ' + String(r.overview).padStart(2) + ' overview  ' + ((Date.now() - t1) / 1000).toFixed(0).padStart(4) + 's');
    console.log('          ' + r.list.map((l) => l.name).join(' ') + (r.noPosition.length ? '  (no position: ' + r.noPosition.join(' ') + ')' : ''));
    if (!near) await lint(level);
  }
  console.log('total ' + ((Date.now() - t0) / 1000).toFixed(0) + 's' + (lintOnly ? '' : ', sheets in tests/shots/tour/'));
} catch (e) {
  failed++; console.log('FAIL ' + e.message);
}
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
