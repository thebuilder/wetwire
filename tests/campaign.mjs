// Plays whole campaigns on one carried save and prints one line per contract. Builds nothing: run `npm run build` first.
// Usage: node tests/campaign.mjs [typical,heavy,thrifty] [--seeds 4] [--from 1] [--out file.json] [--verbose 1]
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.html'));
const flags = {}; let styles = ['typical'];
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) { if (a[i].startsWith('--')) flags[a[i].slice(2)] = a[++i]; else styles = a[i].split(','); }
const server = createServer((req, res) => { if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } else { res.writeHead(404); res.end(); } }).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await page.goto('http://localhost:' + server.address().port + '/');
await page.waitForFunction(() => window.__wetwire, null, { timeout: 30000 });
await page.evaluate(() => window.__wetwire.endIntro?.());

const all = [], from = +(flags.from || 1);
for (const how of styles) for (let seed = from; seed < from + +(flags.seeds || 4); seed++) all.push({ how, seed, rows: await page.evaluate(([how, seed]) => window.__wetwire.bot.campaign(how, seed), [how, seed]) });
await browser.close(); server.close();
if (flags.out) writeFileSync(flags.out, JSON.stringify(all));

const mean = (l, f) => l.reduce((n, x) => n + f(x), 0) / (l.length || 1), n0 = (v) => Math.round(v).toLocaleString('en-US');
for (const how of styles) {
  const runs = all.filter((r) => r.how === how), ids = [...new Set(runs.flatMap((r) => r.rows.map((q) => q.id)))];
  console.log(how + ', ' + runs.length + ' campaigns, ' + runs.filter((r) => r.rows.at(-1).id === 'severance' && r.rows.at(-1).result === 'win').length + ' finished');
  console.log(['contract', 'purse', 'spent', 'left', 'kit', 'heat', 'first try', 'losses', 'time', 'dead', 'hurt', 'kills', 'bonus', 'restock', 'fines', 'rebuild', 'blunt', 'dead', 'hurt'].map((h) => h.padStart(9)).join(''));
  for (const id of ids) {
    const l = runs.map((r) => r.rows.find((q) => q.id === id)).filter(Boolean), m = (k) => mean(l, (q) => q[k]);
    console.log([id, n0(m('purse')), n0(m('spent')), n0(m('left')), n0(m('worth')), n0(m('heat')), l.filter((q) => q.tries[0] === 'win').length + '/' + l.length, mean(l, (q) => q.tries.filter((t) => t !== 'win').length).toFixed(1),
      n0(m('t')) + 's', m('lost').toFixed(1), m('hurt').toFixed(1), n0(m('kills')), n0(m('bonus')), n0(m('restock')), n0(m('fines')), n0(m('rebuilt')),
      ...(l[0].blunt ? [l.filter((q) => q.blunt.win).length + '/' + l.length, mean(l, (q) => q.blunt.lost).toFixed(1), mean(l, (q) => q.blunt.hurt).toFixed(1)] : ['-', '-', '-'])].map((v) => String(v).padStart(9)).join(''));
  }
  if (flags.verbose) for (const r of runs) for (const q of r.rows) console.log(r.seed, q.id, q.tries.join(', '), '|', q.bought.join(', '));
}
