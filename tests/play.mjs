// Mission harness from the shell: plays contracts through __wetwire.bot. Builds nothing: run `npm run build` first.
// Usage: node tests/play.mjs [ids ...] [--seeds 5] [--plans win,vandal] [--squad act1] [--film id[:plan]] [--heat 60] [--from 6]
//   Default: every contract, every plan it has plus the generic vandal, one seed each. --heat is the company heat, --from the first seed.
// A record per run goes to tests/out/play-<id>-<plan>.jsonl, frames of a filmed run to tests/shots/film/<id>/.
// Ends with one line per contract, also in tests/out/contracts.json. Only seed 1 of a plan films, of the win plan unless
// --film names another. Exits 1 if a plan misses its gate, known gap or not: win takes 4 of 5 seeds, ignore loses 4 of 5, truck loses half and 2.5 agents a run, ignore also passes if it
// scores worse than win on a measure it names, anything else takes every seed, and a timeout or an error fails whatever the count says.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist'), outDir = join(root, 'tests', 'out'), filmDir = join(root, 'tests', 'shots', 'film');
if (!existsSync(join(dist, 'index.html'))) { console.error('dist/index.html missing: run npm run build'); process.exit(1); }

const ids = [], flags = {};
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) { if (a[i].startsWith('--')) flags[a[i].slice(2)] = a[++i]; else ids.push(...a[i].split(',')); }
const seeds = +(flags.seeds || 1), from = +(flags.from || 1), onlyPlans = flags.plans ? flags.plans.split(',') : null, [filmId, filmPlan] = (flags.film || '').split(':');
mkdirSync(outDir, { recursive: true });

const TYPES = { '.html': 'text/html', '.ogg': 'audio/ogg' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
  if (!p.startsWith(dist) || !existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) }, deviceScaleFactor: 1 });
// a throw inside a run comes back in its record, but the frame loop between runs only reaches here
let pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.goto('http://localhost:' + server.address().port + '/');
await page.waitForFunction(() => window.__wetwire, null, { timeout: 30000 });
await page.evaluate(() => { const w = window.__wetwire; if (w.endIntro) w.endIntro(); });

const pad = (s, n) => String(s).padEnd(n);
const objLine = (r) => r.objectives.filter((o) => o.st !== 'open').map((o) => o.id + ':' + o.st + '@' + Math.round(o.t)).join(' ') || '-';
const row = (r) => [pad(r.id, 9), pad(r.plan, 8), 's' + pad(r.seed, 2), pad(r.squad, 7), pad(r.result, 7), pad(r.pass ? 'ok' : 'FAIL', 4), pad(Math.round(r.t) + 's', 5), pad(objLine(r), 24),
  'alert ' + pad(r.firstAlert === null ? '-' : Math.round(r.firstAlert), 3), 'heat ' + pad(r.peakHeat, 3), 'lost ' + r.agentsLost, 'shots ' + pad(r.stats.shots, 4), 'kills ' + pad(r.stats.hostiles, 3), 'civ ' + pad(r.stats.civ, 3), 'hack ' + r.stats.hacks,
  'gap ' + pad(Math.round(r.longestGap.s), 3), 'idle ' + pad(Math.round(r.longestHostileIdle.s), 3), pad(r.ms.perSimS + 'ms/s', 10), r.hash.toString(16).padStart(8, '0'),
  r.stuckPhase ? 'stuck: ' + r.stuckPhase.phase : '', r.error ? 'error: ' + r.error.split('\n')[0] : '', r.warn.join(' ')].join(' ').trimEnd();

async function saveFrames(id, plan) {
  const dir = join(filmDir, id); mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.startsWith(plan + '-')) rmSync(join(dir, f));
  const n = await page.evaluate(() => window.__wetwire.bot.frameCount());
  for (let i = 0; i < n; i += 16) { // a slice at a time: a long film is too big for one message
    const part = await page.evaluate(([i]) => window.__wetwire.bot.takeFrames(i, 16), [i]);
    part.forEach((f, k) => writeFileSync(join(dir, plan + '-' + String(i + k).padStart(3, '0') + '-' + String(Math.round(f.t)).padStart(4, '0') + 's-' + f.label.replace(/[^\w+-]/g, '_') + '.png'), Buffer.from(f.url.split(',')[1], 'base64')));
  }
  return n;
}

const mean = (recs, f) => recs.reduce((n, r) => n + f(r), 0) / (recs.length || 1);
const MEASURE = {
  asset: (a,b) => mean(a,r=>Number(!!r.stats.asset)) < mean(b,r=>Number(!!r.stats.asset)),
  rescued: (a,b) => mean(a,r=>r.stats.rescued || 0) < mean(b,r=>r.stats.rescued || 0),
  wins: (a, b) => a.filter((r) => r.result === 'win').length < b.filter((r) => r.result === 'win').length,
  lost: (a, b) => mean(a, (r) => r.agentsLost) > mean(b, (r) => r.agentsLost),
  followers: (a, b) => mean(a, (r) => r.followersLost) > mean(b, (r) => r.followersLost),
  time: (a, b) => { const won = (l) => l.filter((r) => r.result === 'win'); return mean(won(a), (r) => r.t) > mean(won(b), (r) => r.t); },
};
function gateOf(plan, recs, win) {
  if (recs.some((r) => r.result === 'timeout' || r.result === 'error')) return false;
  const passed = recs.filter((r) => r.pass).length, most = Math.ceil(recs.length * 0.8);
  if (plan === 'ignore' && recs[0].worse) return !!win && recs[0].worse.some((m) => MEASURE[m](recs, win));
  if (plan === 'truck') return passed >= recs.length / 2 && mean(recs, (r) => r.agentsLost) >= 2.5;   // a gamble, never the good way in
  return plan === 'win' || plan === 'ignore' ? passed >= most : passed === recs.length;
}
const summary = {}, COLS = ['win', 'lose', 'ignore', 'truck', 'vandal', 'softlock'], GAPS = await page.evaluate(() => window.__wetwire.bot.GAPS);
function cell(c) {
  if (!c) return '-';
  return Object.entries(c.results).map(([k, n]) => k + ' ' + n).join(' ') + ' ' + c.t + 's' + (c.lost ? ' lost ' + c.lost : '') + (c.gate ? ' ok' : ' FAIL') + (c.known ? '*' : '');
}
function printTable() {
  const rows = [['', ...COLS], ...Object.entries(summary).map(([id, s]) => [id, ...COLS.map((p) => cell(s[p]))])], w = COLS.map((_, i) => Math.max(...rows.map((r) => r[i + 1].length)));
  for (const r of rows) console.log(pad(r[0], 9) + r.slice(1).map((v, i) => pad(v, w[i] + 2)).join('').trimEnd());
  for (const [k, why] of Object.entries(GAPS)) if (summary[k.split(' ')[0]]?.[k.split(' ')[1]]) console.log('* ' + k + ': ' + why);
}

let bad = 0;
const all = ids.length ? ids : await page.evaluate(() => window.__wetwire.MISSIONS.map((m) => m.id));
for (const id of all) {
  const named = await page.evaluate((id) => window.__wetwire.bot.planNames(id), id), needsWin = onlyPlans?.includes('ignore') && named.includes('win'); // ignore may be scored against win
  const plans = named.filter((p) => !onlyPlans || onlyPlans.includes(p) || (p === 'win' && needsWin));
  for (const m of onlyPlans || []) if (!plans.includes(m)) { console.log(pad(id, 9) + pad(m, 8) + 'no such plan'); bad++; }
  const filmed = id === filmId ? (filmPlan || (plans.includes('win') ? 'win' : plans[0])) : null;
  for (const plan of plans) {
    const file = join(outDir, 'play-' + id + '-' + plan + '.jsonl'), recs = [];
    writeFileSync(file, '');
    for (let seed = from; seed < from + seeds; seed++) {
      const film = plan === filmed && seed === from;
      pageErrors = [];
      const rec = await page.evaluate(([id, plan, seed, film, squad, heat]) => window.__wetwire.bot.run(id, plan, { seed, film, squad, heat }), [id, plan, seed, film, flags.squad || undefined, +(flags.heat || 0)]);
      const framesSaved = film ? await saveFrames(id, plan) : 0;
      if (pageErrors.length) { rec.pageErrors = pageErrors.slice(0, 5); rec.pass = false; rec.result = 'error'; rec.error = rec.error || pageErrors[0]; }
      appendFileSync(file, JSON.stringify(rec) + '\n');
      recs.push(rec);
      console.log(row(rec) + (film ? ' film ' + framesSaved : ''));
    }
    const wins = recs.filter((r) => r.pass).length, broke = recs.some((r) => r.result === 'timeout' || r.result === 'error');
    const gate = gateOf(plan, recs, summary[id]?.win?.recs);
    const results = {}; for (const r of recs) results[r.result] = (results[r.result] || 0) + 1;
    (summary[id] = summary[id] || {})[plan] = { recs, results, gate, known: !!GAPS[id + ' ' + plan], t: Math.round(mean(recs, (r) => r.t)), lost: +mean(recs, (r) => r.agentsLost).toFixed(1) };
    const count = (res) => { const n = recs.filter((r) => r.result === res).length; return n ? n + ' ' + res : ''; };
    if (seeds > 1) console.log(pad(id, 9) + pad(plan, 8) + wins + '/' + recs.length + (gate ? ' ok' : ' FAIL') + (broke ? ' (' + [count('timeout'), count('error')].filter(Boolean).join(', ') + ')' : ''));
    if (!gate) bad++;
  }
}
printTable();
writeFileSync(join(outDir, 'contracts.json'), JSON.stringify({ gaps: GAPS, seeds, contracts: summary }, (k, v) => (k === 'recs' ? undefined : v), 1));
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
