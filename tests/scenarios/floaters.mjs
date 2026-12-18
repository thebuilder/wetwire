// The floater lint itself, on parts it is handed. What it says about the maps is advisory and read by people, see tests/floaters.mjs.
import { installLint, lintLevel, lintLines } from '../floaters.mjs';

export default async ({ ev, expect, log }) => {
  await ev(installLint);
  const load = (id) => ev((id) => { const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.startMission(w.MISSIONS.find((m) => m.level === id)); }, id);

  await load('downtown');
  const before = await ev(lintLevel);
  await ev(() => {
    const G = window.__wetwire.G, C = [1, 1, 1], A = [0, 0, 0, 0];
    G.tag = 'hung'; G.box(300, 5, 300, 301, 6, 301, C, A);
    G.tag = 'round'; G.prism(310, 300, 5, 6, 2, 2, 2, 2, 8, C, A);
    G.tag = 'planted'; G.box(320, 0, 300, 321, 6, 301, C, A); G.tag = 'bolted'; G.box(321.1, 5, 300, 323, 5.5, 301, C, A);
    G.tag = 'rail'; G.box(330, 0, 300, 331, 3, 301, C, A); G.box(331, 2, 300.4, 340, 2.2, 300.6, C, A);
    G.tag = 'wire';
    const rib = (a, b) => G.poly([a, b, [b[0], b[1] + 0.09, b[2]], [a[0], a[1] + 0.09, a[2]]], C, A, [a[0] + 0.01, a[1] - 3, a[2] + 0.01]);
    rib([330.5, 2.5, 300.5], [350, 4, 300.5]); rib([350, 4, 300.5], [360, 5, 310]); // one end in the post, the far end free
  });
  const r = await ev(lintLevel), added = r.floaters.filter((f) => !before.floaters.some((b) => b.bb.join() === f.bb.join()));
  log(lintLines('downtown', r).join('\n'));
  const got = (tag) => added.find((f) => f.tag === tag);
  expect(got('hung') && got('hung').bb.join() === '300,5,300,301,6,301', 'a hanging box is flagged with its tag and coordinates');
  expect(got('round'), 'a hanging prism is flagged');
  expect(!got('bolted'), 'a part within the gap of a standing one is not');
  expect(added.length === 2, 'nothing else is, ' + added.map((f) => f.tag));
  expect(r.free.filter((f) => f.tag === 'rail').length === 1, 'a rail with one end on a post has one free end');
  expect(r.wires.parts === 2 && r.wires.ends === 2 && r.wires.free === 1, 'two ribbons sharing a sag make one wire, its end in the post attached, ' + JSON.stringify(r.wires));
  expect(r.wires.sample[0].join() === '360,5,310', 'the free wire end has its coordinates');

  const worst = lintLines('worst', { bounds: [0, 0, 226, 226], prims: 1, comps: 1,
    floaters: Array.from({ length: 300 }, (_, i) => ({ tag: 't' + (i % 40), bb: [i, 1, i, i + 1, 2, i + 1] })), free: Array.from({ length: 300 }, (_, i) => ({ tag: 'f' + (i % 40), bb: [i, 1, i, i + 9, 2, i + 1] })),
    wires: { parts: 900, ends: 900, free: 900, thin: 0.09, sample: [[1, 2, 3]] }, lanterns: { lamps: 300, unhung: 300, sample: [[1, 2, 3]] } });
  expect(worst.length <= 21, 'a bad map is still one screen, ' + worst.length + ' lines');

  // A level's parts carry the generator's name, and wires never reach the lists.
  await load('warrens');
  const tags = await ev(() => { const t = {}; for (const p of window.__wetwire.G.rec) t[p.tag] = (t[p.tag] || 0) + 1; return t; }), wr = await ev(lintLevel);
  log(JSON.stringify(tags));
  expect(tags.den && tags.wire && tags.lantern && tags.water, 'zones and features are tagged, wires and lanterns apart');
  expect(![...wr.floaters, ...wr.free].some((f) => f.tag === 'wire' || f.tag === 'lantern'), 'wires are summarised, not listed');
};
