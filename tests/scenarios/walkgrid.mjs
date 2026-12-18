// Map edits stay where they were meant to. tests/walkgrid/<level>.txt holds the stored grid, a row per line, a character per cell:
// . open, # blocked and opaque, o blocked but see-through, ? open but opaque. A git diff of the file is a picture of what moved.
// An item that edits a map lists the rects it may change in tests/walkgrid/allowed.json, { "M3": { "airfield": [[x0, z0, x1, z1]] } },
// and any other changed cell fails this scenario. A zone edge that cuts a chunk of filler lots refills that chunk too, and a prop in a thin lot can stand a cell over its edge, so list those: the failure names them.
// WALKGRID=write node tests/run.mjs walkgrid   after review: store the grids and empty the list, refused if a cell is outside the rects.
// WALKGRID=rebase node tests/run.mjs walkgrid  the same with no check, for a re-roll meant to touch everything.
// WALKGRID_SWEEP=n tries the zone checks on n lots of each level instead of one.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'walkgrid'), allowedFile = join(dir, 'allowed.json');
const LEVELS = ['compound', 'downtown', 'docks', 'campus', 'warrens', 'airfield'];
const inRect = (x, z, r) => x >= r[0] && z >= r[1] && x < r[2] && z < r[3];
const box = (cells) => [Math.min(...cells.map((c) => c[0])), Math.min(...cells.map((c) => c[1])), Math.max(...cells.map((c) => c[0])) + 1, Math.max(...cells.map((c) => c[1])) + 1];
// Cells that differ between two grids, as [x, z], and those of them outside every rect.
function diff(a, b, rects) {
  const changed = [];
  for (let z = 0; z < a.length; z++) if (a[z] !== b[z]) for (let x = 0; x < a[z].length; x++) if (a[z][x] !== b[z][x]) changed.push([x, z]);
  return { changed, outside: changed.filter(([x, z]) => !rects.some((r) => inRect(x, z, r))) };
}
const sections = (gen, cells) => [...new Set(cells.flatMap(([x, z]) => gen.filter((g) => g.rect && inRect(x, z, g.rect)).map((g) => g.kind + ' ' + g.key + (g.chunk ? ' in chunk ' + g.chunk : ''))))];

export default async ({ ev, expect, log }) => {
  await ev(() => {
    const w = window.__wetwire;
    const mixer = () => { let h = 0x811c9dc5; const f = (v) => { h = Math.imul(h ^ (v | 0), 16777619); }; f.val = () => h >>> 0; return f; };
    const num = (f, arr, a, b, k) => { for (let i = a; i < b; i++) f(arr[i] * k); };
    const str = (f, s) => { for (let i = 0; i < s.length; i++) f(s.charCodeAt(i)); };
    // Everything a piece of the level added: vertices with normals, colours and attributes, then its lights, cameras, boards, barrels and solids.
    const sectionHash = (g) => {
      const f = mixer(), G = w.G, W = w.WORLD, [p0, ...from] = g.from, [p1, ...to] = g.to;
      for (const arr of [G.p, G.n, G.c]) num(f, arr, p0, p1, 4096);
      num(f, G.a, p0 / 3 * 4, p1 / 3 * 4, 4096);
      [W.lights, W.cams, W.boards, w.barrels, W.solids].forEach((list, k) => str(f, JSON.stringify(list.slice(from[k], to[k]))));
      return f.val();
    };
    window.__wg = {
      snap(id) {
        w.loadWorld(id, 'clear');
        const rows = [];
        const b = w.LEVEL.bounds;
        for (let z = b[1]; z < b[3]; z++) { let s = ''; for (let x = b[0]; x < b[2]; x++) { const i = z * w.GW + x; s += '#o?.'[w.walk[i] * 2 + (w.opq[i] ? 0 : 1)]; } rows.push(s); }
        return { rows, gen: w.WORLD.gen.map((g) => ({ kind: g.kind, key: g.key, rect: g.rect, chunk: g.chunk, hash: sectionHash(g) })) };
      },
      // A burn of one rng() inside one zone, lot or feature, picked by section key.
      burnSnap(id, kind, key) {
        const L = w.LEVELS[id], table = kind === 'zone' ? w.ZONES : kind === 'lot' ? w.FILLERS : w.FEATURES, name = kind === 'lot' ? L.fill : kind === 'zone' ? key.split(' ')[0] : JSON.parse(key).type, orig = table[name];
        table[name] = (...a) => {
          const here = kind === 'zone' ? a.slice(0, 4).join() === key.split(' ')[1] : kind === 'lot' ? a.slice(0, 4).join() === key : JSON.stringify(a[0]) === key;
          if (here) w.rng();
          return orig(...a);
        };
        try { return this.snap(id); } finally { table[name] = orig; }
      },
      zoneSnap(id, rect, type) {
        const L = w.LEVELS[id], n = L.zones.push({ type, rect });
        try { return this.snap(id); } finally { L.zones.splice(n - 1, 1); }
      },
    };
  });
  const snap = (id) => ev((id) => window.__wg.snap(id), id);

  // The grids against what is stored.
  const mode = process.env.WALKGRID, allowed = existsSync(allowedFile) ? JSON.parse(readFileSync(allowedFile, 'utf8')) : {};
  const fresh = {}, bad = [];
  for (const id of LEVELS) {
    const s = fresh[id] = await snap(id), file = join(dir, id + '.txt');
    if (!existsSync(file)) { bad.push(id + ': no stored grid'); continue; }
    const rects = Object.values(allowed).flatMap((it) => it[id] || []);
    const { changed, outside } = diff(readFileSync(file, 'utf8').trimEnd().split('\n'), s.rows, rects);
    if (changed.length) log(id + ': ' + changed.length + ' cells changed, bounding box ' + box(changed));
    if (outside.length) bad.push(id + ': ' + outside.length + ' cells changed outside the allowed rects, bounding box ' + box(outside) + ', first ' + outside.slice(0, 6).map((c) => '[' + c + ']').join(' ') + ', in ' + (sections(s.gen, outside).slice(0, 8).join(' / ') || 'no lot or zone'));
  }
  if (mode === 'rebase' || (mode === 'write' && !bad.length)) {
    for (const id of LEVELS) writeFileSync(join(dir, id + '.txt'), fresh[id].rows.join('\n') + '\n');
    writeFileSync(allowedFile, '{}\n');
    log('stored ' + LEVELS.length + ' grids, emptied allowed.json');
  } else expect(!bad.length, 'walk grid matches:\n    ' + bad.join('\n    '));

  // The check itself sees one flipped cell.
  const flipped = fresh.downtown.rows.slice(); flipped[5] = (flipped[5][0] === '#' ? '.' : '#') + flipped[5].slice(1);
  expect(diff(fresh.downtown.rows, flipped, []).outside.length === 1 && !diff(fresh.downtown.rows, flipped, [[0, 0, 10, 10]]).outside.length, 'a flipped cell is caught, and excused by a rect holding it');

  // Generation is stable: the same world after loading other levels first, a new zone stays home, and rng() inside a piece stays inside it.
  const name = (g) => g.kind + ' ' + g.key;
  const same = (base, next, free, what) => {
    const now = new Map(next.gen.map((g) => [name(g), g.hash])), skip = new Set(free.map(name));
    const moved = base.gen.filter((g) => !skip.has(name(g)) && now.get(name(g)) !== g.hash);
    expect(!moved.length, what + ': other pieces of the level changed: ' + moved.slice(0, 6).map(name).join(' / '));
  };
  let checks = 0;
  for (const id of LEVELS.slice(1)) {
    const base = await snap(id), lots = base.gen.filter((g) => g.kind === 'lot');
    same(fresh[id], base, [], id + ' reloaded');
    expect(base.rows.join() === fresh[id].rows.join(), id + ': the grid does not depend on what loaded before');
    // A zone laid exactly over a lot: nothing outside it moves, with a zone that may add cameras too. Any lot in the play area big enough for trees.
    const fit = lots.filter((g) => g.rect[0] > 8 && g.rect[1] > 8 && g.rect[2] < 218 && g.rect[3] < 218 && g.rect[2] - g.rect[0] >= 8 && g.rect[3] - g.rect[1] >= 8).sort((a, b) => a.key < b.key ? -1 : 1);
    const lot = fit[0];
    let tried = '';
    for (const t of fit.slice(0, +process.env.WALKGRID_SWEEP || 1)) {
      for (const type of t.rect[2] - t.rect[0] >= 14 && t.rect[3] - t.rect[1] >= 14 ? ['green', 'dorm'] : ['green']) {
        const aligned = await ev(([id, r, type]) => window.__wg.zoneSnap(id, r, type), [id, t.rect, type]);
        const a = diff(base.rows, aligned.rows, [t.rect]);
        expect(!a.outside.length, id + ': ' + type + ' on lot ' + t.key + ' changed cells outside it, ' + box(a.outside));
        same(base, aligned, [t], id + ': ' + type + ' on lot ' + t.key);
        expect(!aligned.gen.some((g) => name(g) === name(t)), id + ': the zone replaced the lot');
        tried = type + ' on lot ' + t.key + ' changed ' + a.changed.length + ' cells';
      }
      // A zone on a corner of that lot, cutting whatever it touches: changes stay in the rect and the chunks it cut, and other lots keep their hash.
      const r = [t.rect[2] - 5, t.rect[3] - 5, t.rect[2] + 5, t.rect[3] + 5], cut = lots.filter((g) => g.chunk[0] < r[2] && g.chunk[2] > r[0] && g.chunk[1] < r[3] && g.chunk[3] > r[1]);
      const rough = await ev(([id, r]) => window.__wg.zoneSnap(id, r, 'green'), [id, r]);
      const b = diff(base.rows, rough.rows, [r, ...cut.map((g) => [g.chunk[0] - 2, g.chunk[1] - 2, g.chunk[2] + 2, g.chunk[3] + 2])]);
      expect(!b.outside.length, id + ': zone ' + r + ' changed cells beyond the chunks it cut, ' + box(b.outside));
      same(base, rough, cut, id + ': zone ' + r);
      tried += ', zone ' + r + ' changed ' + b.changed.length + ' cells and touched ' + cut.length + ' lots';
    }
    // One extra rng() in each zone and feature, and in one lot.
    for (const g of [...base.gen.filter((g) => g.kind === 'zone' || g.kind === 'feature'), lot]) {
      const next = await ev(([id, kind, key]) => window.__wg.burnSnap(id, kind, key), [id, g.kind, g.key]);
      const c = diff(base.rows, next.rows, g.rect ? [g.rect] : []);
      expect(!g.rect || !c.outside.length, id + ': rng() in ' + name(g) + ' changed cells outside it, ' + (c.outside.length && box(c.outside)));
      same(base, next, [g], id + ': rng() in ' + name(g));
      checks++;
    }
    log(id + ': ' + lots.length + ' lots, ' + fit.length + ' fit, last tried ' + tried);
  }
  log(checks + ' rng() burns moved nothing outside their piece');
};
