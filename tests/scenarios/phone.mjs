// Check the native phone layout, including orientation changes on the same page.
export default async ({ page, log, expect }) => {
  const base = page.url(), browser = page.context().browser();
  for (const [name, width, height] of [['portrait', 390, 760], ['landscape', 844, 340]]) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await ctx.newPage();
    await p.goto(base); await p.waitForFunction(() => window.__wetwire);
    const ev = (f, a) => p.evaluate(f, a), shot = (s) => p.screenshot({ path: 'tests/shots/phone-' + name + '-' + s + '.png' });
    await p.waitForTimeout(600);
    await ev(() => { const w = window.__wetwire; w.openFile(0); w.showTerminal('contracts'); }); await p.waitForTimeout(500); await shot('contracts');
    const tap = async (id) => {
      const at = await ev((q) => window.__wetwire.term.where(q), id), size = p.viewportSize();
      expect(at, name + ': ' + id + ' is on screen');
      expect(at[0] >= 0 && at[1] >= 0 && at[0] <= size.width && at[1] <= size.height, name + ': ' + id + ' fits, at ' + at);
      await p.touchscreen.tap(...at);
      await p.waitForTimeout(250);
    };
    const rotate = async (x,y,canvas) => {
      await p.setViewportSize({width:x, height:y});
      await p.waitForFunction(([x,y,canvas])=>{
        const app=document.querySelector('#app').getBoundingClientRect();
        const c=document.querySelector(canvas), r=c.getBoundingClientRect();
        return app.width===x && app.height===y && visualViewport.scale===1 &&
          r.left>=0 && r.top>=0 && r.right<=x && r.bottom<=y &&
          (canvas==='#crt' ? window.__wetwire.term.compact===(y>x) : c.width===x*2 && c.height===y*2);
      }, [x,y,canvas],{timeout:4000});
    };
    if (name==='portrait') {
      await rotate(812,300,'#crt');
      await p.waitForTimeout(250);
      await tap('page-system');
      expect(await ev(() => window.__wetwire.termUI.page) === 'system', 'tabs respond after rotation on short screens');
      await tap('page-contracts');
      await rotate(844,340,'#crt');
      await shot('turned');
      await rotate(width,height,'#crt');
      await p.waitForTimeout(250);
    }
    await tap('pick');
    expect(await ev(() => window.__wetwire.termUI.page) === 'squad', name + ': tapping select contract opens the squad');
    await p.waitForTimeout(300); await shot('squad');
    await ev(() => window.__wetwire.openPage('system')); await p.waitForTimeout(200);
    await tap('page-contracts');
    expect(await ev(() => window.__wetwire.termUI.page) === 'contracts', name + ': tapping a tab opens it');
    await tap('page-squad');
    expect(!await ev(() => window.__wetwire.term.where('suggest-research')), name + ': no first-mission research prompt');
    await ev(() => { const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.seed(1); w.startMission(w.MISSIONS[0]); }); await p.waitForTimeout(1200);
    await p.evaluate(() => document.querySelector('#tipX') && document.querySelector('#tipX').click()); await p.waitForTimeout(200); await shot('mission');
    expect(await p.innerText('#bPause') === 'PAUSE', name + ': pause has a short label');
    await p.tap('#bPause:not(.on)');
    expect(await p.innerText('#bPause') === 'RESUME', name + ': pause changes to resume');
    const frozen = await ev(()=>window.__wetwire.missionT);
    await p.waitForTimeout(250);
    expect(frozen>0 && frozen===await ev(()=>window.__wetwire.missionT), name + ': tap freezes a live mission');
    await p.tap('#bPause.on');
    await p.waitForFunction(t=>window.__wetwire.missionT>t,frozen);
    const fit = await ev(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), W = innerWidth, H = innerHeight;
      const on = ['#squadP', '#contractP', '#actions', '#scanW', '#missionControls'], out = {}, clash = [];
      for (const s of on) { const b = r(s); out[s] = [b.left, b.top, b.right, b.bottom].map(Math.round); if (b.left < 0 || b.top < 0 || b.right > W || b.bottom > H) clash.push(s + ' leaves the screen'); }
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = r(on[i]), b = r(on[j]); if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) clash.push(on[i] + ' overlaps ' + on[j]); }
      const small = [...document.querySelectorAll('#actions button, #weps button, #touchZoom button, #missionControls button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < (b.closest('#weps') ? 30 : 44)).map((b) => b.id);
      const map=r('#scanW'), zoom=r('#touchZoom'), menu=r('#bMenu'), hack=r('#bHack'), pause=r('#bPause');
      if (map.top!==zoom.top || map.bottom!==hack.bottom || pause.height!==hack.height ||
          pause.top!==hack.top || pause.right>=hack.left) clash.push('misaligned bottom controls');
      if (W<H && (zoom.left!==pause.left || menu.left!==hack.left || menu.right!==hack.right)) clash.push('utility row misaligned');
      for (const id of ['#bZin','#bZout']) if (r(id).width!==r(id).height) clash.push(id+' is not square');
      return { out, clash, small, term: window.__wetwire.term.cols + 'x' + window.__wetwire.term.rows + ' font ' + window.__wetwire.term.font }; });
    log(name + ' ' + JSON.stringify(fit));
    expect(!fit.clash.length, name + ': ' + fit.clash.join(', '));
    expect(!fit.small.length, name + ': too small to press: ' + fit.small);
    const before = await ev(() => { const w = window.__wetwire; return w.selected.size; });
    const t = await ev(() => { const b = document.querySelector('#squad .agent:nth-child(2)').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await p.touchscreen.tap(t[0], t[1]); await p.waitForTimeout(150);
    expect(await ev(() => { const w = window.__wetwire; return w.selected.size === 1 && w.selected.has(w.agents[1]); }), name + ': tapping a tile selects the agent, was ' + before);
    await ev(() => { const w = window.__wetwire; w.agents[0].reloadT = 9; w.agents[2].hp = w.agents[2].maxHp * 0.2; });
    await p.waitForTimeout(400); await shot('selected');
    const chip = await ev(() => ({ view: document.querySelector('.view').getBoundingClientRect().width, h: document.querySelector('.agent').offsetHeight, em: document.querySelector('.agent em').textContent }));
    expect(chip.view === 0 && chip.h >= 30 && chip.h <= 36, name + ': agents are a slim strip with no live view, ' + JSON.stringify(chip));
    expect(chip.em === 'RELOADING', name + ': a chip still shows status, ' + JSON.stringify(chip));
    const checkStrip = async () => {
      const aligned = await ev(() => {
        const a = document.querySelector('#squad').getBoundingClientRect(), b = document.querySelector('#weps').getBoundingClientRect();
        return a.left === b.left && a.right === b.right;
      });
      expect(aligned, 'the portrait weapon strip fits the squad panel');
    };
    if (name === 'portrait') await checkStrip();
    else {
      const beside = await ev(() => {
        const a = document.querySelector('#squad').getBoundingClientRect(), b = document.querySelector('#weps').getBoundingClientRect();
        return document.elementFromPoint(a.right - 8, b.top + 8).id;
      });
      expect(beside === 'gl', name + ': a tap beside the slots reaches the world, hit ' + beside);
      await rotate(320,568,'#gl');
      await checkStrip();
      expect(await ev(() => {
        const pause = document.querySelector('#bPause'), wire = document.querySelector('#bHack');
        return pause.offsetTop === wire.offsetTop && pause.scrollWidth <= pause.clientWidth && pause.innerText === 'PAUSE';
      }), 'small phone keeps pause and Wetwire side by side');
      await shot('small');
      await rotate(390,760,'#gl');
      await rotate(width,height,'#gl');
    }
    // A tap on the world lands where it looks after rotating.
    const spot = await ev(() => { const w = window.__wetwire, a = w.agents[3], o = [0, 0, 0]; a.x += 7; a.path = null; w.camT.x = a.x; w.camT.z = a.z; w.renderFrame(); w.toScreen(a.x, w.groundY(a.x, a.z) + 0.9, a.z, o); const k = window.__wetwire.pixelDPR ? w.pixelDPR() : Math.min(devicePixelRatio, 2), x = o[0] / k, y = o[1] / k; return [x, y]; });
    await p.touchscreen.tap(spot[0], spot[1]); await p.waitForTimeout(150);
    expect(await ev(() => { const w = window.__wetwire; return w.selected.has(w.agents[3]); }), name + ': tapping an agent in the world selects them, at ' + spot);
    await ev(() => window.__wetwire.endMission('win'));
    await p.waitForFunction(() => window.__wetwire.term.where('continue'));
    await tap('continue');
    await tap('con-courier');
    await tap('pick');
    await shot('research-prompt');
    await tap('suggest-research');
    expect(await ev(() => window.__wetwire.termUI.page === 'research' && window.__wetwire.term.where('deploy')), name + ': tap opens research with deploy still available');
    await ev(() => window.__wetwire.seed(1));
    await tap('deploy');
    expect(await p.isVisible('#bHack') && !await p.isVisible('#missionMenu'), name + ': deployment tap stops at the terminal');
    await ev(() => { const w = window.__wetwire; w.setPause(true); w.hudTick(); });
    expect(await ev(() => window.__wetwire.MS.def.id === 'courier' && !window.__wetwire.SAVE.res.active), name + ': deploy without funding preserves the contract');
    await p.tap('#bHack'); await p.tap('#wireLink');
    await ev(()=>{ const w=window.__wetwire; for(let i=0;i<1050;i++) w.step(1/30); w.hudTick(); });
    await p.tap('[data-wire="crane"]');
    await p.waitForTimeout(300);
    expect(await p.textContent('#wireRisk')==='Alerts security' && await ev(()=>{
      const box=s=>document.querySelector(s).getBoundingClientRect();
      const card=box('#wireCard'), button=box('#wireExecute');
      return card.left>=0 && card.right<=innerWidth && card.top>=0 && card.bottom<=innerHeight &&
        document.elementFromPoint(button.x+button.width/2,button.y+button.height/2).id==='wireExecute';
    }),name + ': crane warning and action are in reach');
    await shot('risk');
    await p.tap('#wireBack');
    await p.tap('[data-wire="grid"]');
    await p.waitForTimeout(500); await shot('wetwire');
    await p.tap('#wireExecute');
    expect(await ev(()=>window.__wetwire.hackJob?.n.type==='grid'),name + ': touch can start a grid cut');
    await ctx.close();
  }
};
