// The terminal stores alert (pink) in G and accent (gold) in B.
export default async ({ page, ev, expect, shot }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await ev(() => {
    const w = window.__wetwire;
    w.openFile(0);
    w.showTerminal('contracts');
  });
  await page.waitForFunction(() => {
    const w = window.__wetwire, src = w.term.blits[0]?.src;
    return src && w.termUI.conSel && src === w.briefBitmap(w.termUI.conSel, src.width, src.height);
  });
  await shot('compound');
  const results = await ev(() => {
    const w = window.__wetwire, t = w.term, now = performance.now();
    function ink(c) {
      const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let gold = 0, target = 0, northGold = 0, outlines = 0;
      for (let i=0; i<data.length; i+=4) {
        if (data[i+3] < 128) continue;
        if (data[i] > 60) outlines++;
        if (data[i+1] > 170) target++;
        if (data[i+2] > 170) {
          gold++;
          if (i < data.length * .75) northGold++;
        }
      }
      return { gold, target, northGold, outlines };
    }
    const frame = ms => { t.tick(now+ms); return t.blits[0].src; };
    w.openPage('contracts');
    frame(0);
    const partial = ink(frame(140)), structures = ink(frame(330)), van = ink(frame(385));
    const full = frame(510), settled = frame(600) === full;
    const compound = ink(full);
    w.SAVE.done.compound = true;
    const courier = w.MISSIONS.find(m => m.id === 'courier');
    w.termUI.conSel = courier;
    const changed = ink(frame(610)), scouted = ink(frame(1150));
    const free = !t.where('intel');
    const halden = w.MISSIONS.find(m => m.id === 'halden');
    const hidden = ink(w.briefBitmap(halden,320,260));
    w.SAVE.intel = { halden: true };
    const revealed = ink(w.briefBitmap(halden,320,260));
    const missing = w.MISSIONS.filter(m => {
      w.SAVE.done[m.id] = true;
      const map = ink(w.briefBitmap(m,320,180));
      return !map.gold || !map.target;
    }).map(m => m.id);
    return { partial, structures, van, compound, settled, changed, free, scouted, hidden, revealed, missing };
  });
  const { partial, structures, van, compound, settled, changed, free, scouted, hidden, revealed, missing } = results;
  expect(partial.outlines && structures.outlines > partial.outlines, 'the fence and buildings draw progressively');
  expect(!structures.gold && !structures.target, 'the plan appears before its markers');
  expect(van.gold && !van.target, 'the van appears first');
  expect(compound.gold && compound.target && !compound.northGold, 'only the squad start uses gold at the compound');
  expect(settled && !changed.gold, 'the plot settles and restarts on contract change');
  expect(free && scouted.gold && scouted.target, 'the tracked van is visible without buying intel');
  expect(hidden.gold && !hidden.target && revealed.target, 'intel reveals Halden without hiding the start');
  expect(!missing.length, 'all scouted contracts show start and objective ' + missing);
};
