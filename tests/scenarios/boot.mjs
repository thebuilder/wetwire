// The page loads, the debug hook is there and the terminal draws every page.
export default async ({ page, ev, shot, expect }) => {
  const n = await ev(() => window.__wetwire.MISSIONS.length);
  expect(n >= 6, 'at least 6 missions, got ' + n);
  await ev(() => window.__wetwire.showTerminal('contracts'));
  await page.keyboard.press('3');
  expect(await ev(() => window.__wetwire.termUI.page === 'system'), 'fresh companies skip the locked research tab');
  await ev(() => { window.__wetwire.SAVE.done.compound = true; });
  for (const k of ['1', '2', '3', '4']) {
    await page.keyboard.press(k); await page.waitForTimeout(250);
    const p = await ev(() => window.__wetwire.termUI.page);
    expect(p === ['contracts', 'squad', 'research', 'system'][+k - 1], 'key ' + k + ' opens its page, got ' + p);
    await shot(p);
  }
  await page.keyboard.press('1'); await page.waitForTimeout(300); await shot('terminal');
  // the theme loads and is set to loop inside the track, after its intro
  const theme = await page.evaluate(async () => {
    const w = window.__wetwire; w.setSound(true);
    for (let i = 0; i < 100 && !w.AU.buf.theme; i++) await new Promise((r) => setTimeout(r, 100));
    w.playMusic('theme', 0.05); await new Promise((r) => setTimeout(r, 200));
    const b = w.AU.buf.theme, s = w.AU.src;
    return b && s ? { dur: b.duration, cur: w.AU.cur, loop: s.loop, ls: s.loopStart, le: s.loopEnd } : null;
  });
  expect(theme && theme.cur === 'theme' && theme.loop, 'theme plays and loops, got ' + JSON.stringify(theme));
  expect(theme.le <= theme.dur && theme.ls < theme.le, 'loop points inside the track, got ' + JSON.stringify(theme));
  // every take of every effect loads, and a play picks one
  const fx = await page.evaluate(async () => {
    const w = window.__wetwire, want = Object.entries(w.SFX_SET).flatMap(([n, v]) => Array.from({ length: v[0] }, (_, i) => n + '_' + (i + 1)));
    for (let i = 0; i < 100 && !w.AU.loaded; i++) await new Promise((r) => setTimeout(r, 100));
    return { missing: want.filter((n) => !w.AU.buf[n]), count: want.length };
  });
  expect(fx.count > 40 && !fx.missing.length, 'effect takes load, missing ' + fx.missing.join(' '));
  // mission music: the layers start together and only their volumes follow the level
  const set = await page.evaluate(async () => {
    const w = window.__wetwire;
    for (let i = 0; i < 150 && !w.playSet('sneak', 0); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 2300));
    const vols = () => w.AU.set.parts.map((p) => +p.g.gain.value.toFixed(2));
    const quiet = vols(); w.playSet('sneak', 2); await new Promise((r) => setTimeout(r, 1400));
    const combat = vols(), song = w.AU.set.combat && +w.AU.set.combat.g.gain.value.toFixed(2);
    w.playSet('sneak', 1); await new Promise((r) => setTimeout(r, 4600));
    const alert = vols(), left = w.AU.set.combat, stopped = (w.playMusic('theme', 0.05), w.AU.set);
    return { quiet, combat, song, alert, left, stopped };
  });
  expect(set.quiet[0] > 0.5 && set.quiet[1] === 0, 'quiet is the sneak song alone, got ' + JSON.stringify(set));
  expect(set.song > 0.5 && set.combat.every((v) => v === 0), 'combat cuts to its own song within a beat and a half, got ' + JSON.stringify(set));
  expect(set.alert.every((v) => v > 0.5) && !set.left, 'alert brings both layers back and drops the combat song, got ' + JSON.stringify(set));
  expect(set.stopped === null, 'a song stops the layers');
};
