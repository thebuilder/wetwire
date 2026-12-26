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
    await ev(() => window.__wetwire.openPage('system')); await p.waitForTimeout(200); await shot('system');
    const manual = await ev(() => window.__wetwire.term.screenText().join('\n'));
    expect(/DOUBLE TAP/.test(manual) && /TOWERS +Tap/.test(manual) && !/LMB|WASD|Click/.test(manual), name + ': the field manual teaches touch, to its last line');
    await tap('page-contracts');
    expect(await ev(() => window.__wetwire.termUI.page) === 'contracts', name + ': tapping a tab opens it');
    await tap('page-squad');
    expect(!await ev(() => window.__wetwire.term.where('suggest-research')), name + ': no first-mission research prompt');
    await ev(() => { const w = window.__wetwire; w.SAVE.agents.forEach((a) => a.deploy = a.alive); w.seed(1); });
    await tap('deploy');
    expect(await ev(()=>!!window.__wetwire.MS.arrival), name + ': deployment starts the drop');
    await p.touchscreen.tap(width/2,height/2);
    await p.waitForTimeout(800);
    expect(await ev(()=>{
      const w=window.__wetwire;
      return !w.MS.arrival && w.missionT>0 && w.agents.every(a=>!a.inCar && !a.orders?.length);
    }), name + ': skipping the drop issues no orders');
    const checkMoveHint = async () => {
      await p.waitForSelector('#lesson.untargeted:visible');
      expect(await ev(() => {
        const box=s=>document.querySelector(s).getBoundingClientRect();
        const hint=box('#lesson');
        const edge=Math.max(box('#contractP').bottom,box(innerHeight>innerWidth?'#scanW':'#squadP').bottom);
        return Math.abs(hint.left+hint.width/2-innerWidth/2)<1 && Math.abs(hint.top-edge-12)<1 &&
          hint.bottom<innerHeight/2 && !document.querySelector('[data-guide]') && !box('#lessonLead').width;
      }), name + ': movement hint clears the top HUD without pointing to the roster');
    };
    await checkMoveHint();
    await shot('move-hint');
    if (name==='portrait') {
      await rotate(320,568,'#gl');
      await checkMoveHint();
      await shot('move-hint-small');
      await rotate(width,height,'#gl');
      await p.tap('#squad .agent:first-child');
      await p.waitForSelector('#bAll[data-guide]');
      await p.tap('#bAll');
      await checkMoveHint();
    }
    await p.tap('#skipLesson');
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
      const on = ['#squadP', '#contractP', '#actions', '#scanW', '#touchZoom', '#bMenu', '#bCar'], out = {}, clash = [];
      for (const s of on) { const b = r(s); out[s] = [b.left, b.top, b.right, b.bottom].map(Math.round); if (b.left < 0 || b.top < 0 || b.right > W || b.bottom > H) clash.push(s + ' leaves the screen'); }
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) { const a = r(on[i]), b = r(on[j]); if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) clash.push(on[i] + ' overlaps ' + on[j]); }
      const small = [...document.querySelectorAll('#actions button, #weps button, #missionControls button, #bCar, .agent')].filter((b) => {
        const min = W>H && b.matches('.agent, .wep') ? 30 : 44;
        return b.offsetParent && b.getBoundingClientRect().height < min;
      }).map((b) => b.id || b.className);
      const map=r('#scanW'), zoom=r('#bZout svg'), menu=r('#bMenu svg'), hack=r('#bHack'), pause=r('#bPause'), car=r('#bCar'), squad=r('#squadP');
      if (pause.height!==hack.height || pause.top!==hack.top || pause.right>=hack.left) clash.push('misaligned controls');
      for (const id of ['#bZin','#bZout','#bMenu']) {
        const tap=r(id), face=r(id+' svg');
        if (tap.width!==44 || tap.height!==44 || face.width!==face.height || face.width!==menu.width ||
            face.left+face.right!==tap.left+tap.right || face.top+face.bottom!==tap.top+tap.bottom)
          clash.push(id+' needs a centered square inside its tap target');
      }
      if (zoom.top!==r('#bZin svg').top || menu.right!==hack.right || (W>H && menu.top!==squad.top)) clash.push('utility icons misaligned');
      if (W<H) {
        if (map.top!==zoom.top || menu.top!==map.top || map.top>H/4 || zoom.left!==r('#contractP').left) clash.push('utility row misaligned');
        if (squad.top<H*2/3 || pause.left!==squad.left) clash.push('squad and modes misaligned');
        const w=window.__wetwire, van=w.MS.van, [x,y]=w.toScreen(van.x,.8,van.z,[]);
        if (Math.abs(car.left+car.width/2-x/2)>2 || Math.abs(car.top-y/2)>30 || car.height<44) clash.push('vehicle prompt detached');
      } else if (map.bottom!==hack.bottom || zoom.bottom!==map.bottom || menu.top!==r('#contractP').top) clash.push('landscape scanner misaligned');
      const heat=r('.bar.heat'), tier=r('#tierName');
      if (heat.height>4 || heat.top<tier.top || heat.bottom>tier.bottom) clash.push('heat should fit beside the alert level');
      return { out, clash, small, term: window.__wetwire.term.cols + 'x' + window.__wetwire.term.rows + ' font ' + window.__wetwire.term.font }; });
    log(name + ' ' + JSON.stringify(fit));
    expect(!fit.clash.length, name + ': ' + fit.clash.join(', '));
    expect(!fit.small.length, name + ': too small to press: ' + fit.small);
    await p.getByRole('button',{name:'Mission menu'}).tap();
    await p.tap('#closeMenu');
    const before = await ev(() => { const w = window.__wetwire; return w.selected.size; });
    const t = await ev(() => { const b = document.querySelector('#squad .agent:nth-child(2)').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await p.touchscreen.tap(t[0], t[1]); await p.waitForTimeout(150);
    expect(await ev(() => { const w = window.__wetwire; return w.selected.size === 1 && w.selected.has(w.agents[1]); }), name + ': tapping a tile selects the agent, was ' + before);
    await ev(() => { const w = window.__wetwire; w.agents[0].reloadT = 9; w.agents[2].hp = w.agents[2].maxHp * 0.2; });
    await p.waitForTimeout(400); await shot('selected');
    const chip = await ev(() => ({ view: document.querySelector('.view').getBoundingClientRect().width, h: document.querySelector('.agent').offsetHeight, em: document.querySelector('.agent em').textContent }));
    expect(chip.view === 0 && (width<height ? chip.h===52 : chip.h>=30 && chip.h<=36), name + ': agent strip has no live view, ' + JSON.stringify(chip));
    expect(chip.em === (width<height ? 'RELOAD' : 'RELOADING'), name + ': a chip still shows status, ' + JSON.stringify(chip));
    const checkStrip = async () => {
      const aligned = await ev(() => {
        const box=s=>document.querySelector(s).getBoundingClientRect();
        const row=box('#weps'), roster=[box('#bAll'), ...Array.from(document.querySelectorAll('.agent'), a=>a.getBoundingClientRect())];
        const even = roster.every((r,i)=>r.top===roster[0].top && r.height===roster[0].height &&
          Math.abs(r.width-roster[0].width)<1 && (!i || Math.abs(r.left-roster[i-1].right-4)<1));
        return even && roster[0].left===row.left && roster.at(-1).right===row.right &&
          row.top-roster[0].bottom===4 && box('#actions').top-row.bottom===4 &&
          box('#ws1 img').width>0 && box('#ws1 .wa').width>0 && box('#wRel svg').width>0 && box('#bFire svg').width>0;
      });
      expect(aligned, 'portrait controls share equal columns and consistent gaps');
      expect(await ev(() => {
        const faces = [...document.querySelectorAll('#squad .portrait')];
        const callsigns = [...document.querySelectorAll('#squad .tag')];
        return faces.length===4 && faces.every(c=>c.offsetHeight===26 && c.offsetWidth===34) && new Set(faces.map(c=>c.toDataURL())).size===4 &&
          callsigns.every((tag,i)=>tag.textContent.includes(window.__wetwire.agents[i].name) && tag.scrollWidth<=tag.clientWidth) &&
          document.querySelector('#bAll').getAttribute('aria-pressed')==='false';
      }), 'each starter has a distinct portrait and a readable callsign');
    };
    if (name === 'portrait') {
      await checkStrip();
      await ev(() => { window.__wetwire.agents[1].ammo.pistol.mag = 5; });
      await p.tap('#wRel svg');
      expect(await ev(() => window.__wetwire.agents[1].reloadT>0), 'tapping the magazine reloads the selected agent');
    } else {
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
      const original = await ev(() => {
        const w = window.__wetwire, agent = w.agents[1];
        const previous = {slots:agent.slots, gear:agent.gear};
        agent.slots = ['silenced', 'rifle'];
        agent.gear = 'medikit';
        w.hudTick();
        return previous;
      });
      expect(await ev(() => {
        const buttons = [...document.querySelectorAll('#weps button:not(#bAll)')];
        return buttons.length===5 && buttons.every(b=>b.offsetWidth>=44 && b.offsetHeight===44 && b.offsetTop===buttons[0].offsetTop &&
          b.scrollWidth<=b.clientWidth && [...b.querySelectorAll('span')].every(s=>s.scrollWidth<=s.clientWidth));
      }), 'full loadout fits in one row on a small phone');
      await shot('small');
      await p.tap('#ws2');
      expect(await ev(()=>window.__wetwire.agents[1].cur===1 && window.__wetwire.agents[2].cur===0), 'weapon tap switches the selected agent only');
      await p.tap('#ws1');
      await p.tap('#bFire');
      await p.waitForSelector('#bFire.on');
      expect(!await p.isVisible('#bCar'), 'targeting mode clears the vehicle prompt');
      await p.tap('#bFire');
      await p.waitForSelector('#bFire:not(.on)');
      await ev(previous => { Object.assign(window.__wetwire.agents[1], previous); }, original);
      await rotate(390,760,'#gl');
      await rotate(width,height,'#gl');
    }
    // A tap on the world lands where it looks after rotating.
    const spot = await ev(() => { const w = window.__wetwire, a = w.agents[3], o = [0, 0, 0]; a.x += 7; a.path = null; w.camT.x = a.x; w.camT.z = a.z; w.renderFrame(); w.toScreen(a.x, w.groundY(a.x, a.z) + 0.9, a.z, o); const k = window.__wetwire.pixelDPR ? w.pixelDPR() : Math.min(devicePixelRatio, 2), x = o[0] / k, y = o[1] / k; return [x, y]; });
    await p.touchscreen.tap(spot[0], spot[1]); await p.waitForTimeout(150);
    expect(await ev(() => { const w = window.__wetwire; return w.selected.has(w.agents[3]); }), name + ': tapping an agent in the world selects them, at ' + spot);
    await p.tap('#bAll');
    expect(await ev(()=>document.querySelector('#bAll').getAttribute('aria-pressed')==='true'), 'Squad shows when everyone is selected');
    if (name==='portrait') {
      const session = await ctx.newCDPSession(p);
      const before = await p.locator('#bCar').boundingBox();
      const point = {x:before.x+before.width/2, y:before.y+before.height/2};
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+40,y:point.y}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await p.waitForTimeout(250);
      const after = await p.locator('#bCar').boundingBox();
      expect(Math.abs(after.x-before.x-40)<2 && await ev(()=>window.__wetwire.agents.every(a=>!a.inCar)), 'dragging the prompt pans without boarding');
      await session.detach();
    }
    await p.tap('#bCar');
    expect(await ev(() => {
      const {agents,MS} = window.__wetwire;
      return MS.van.occ.length===4 && agents.every(a=>a.inCar===MS.van);
    }) && await p.innerText('#bCar')==='EXIT VAN', name + ': tap boards all four agents');
    if (name==='portrait') {
      // Reproduce a fast WebKit release on the label before canvas capture.
      await ev(()=>document.querySelector('#bCar').addEventListener('pointerdown', e=>{
        document.querySelector('#gl').releasePointerCapture(e.pointerId);
      },{once:true}));
    }
    await p.tap('#bCar');
    expect(await ev(() => {
      const {agents,MS} = window.__wetwire;
      return !MS.van.occ.length && agents.every(a=>!a.inCar) && new Set(agents.map(a=>[a.x,a.z].join(','))).size===4;
    }) && await p.innerText('#bCar')==='ENTER VAN', name + ': all four exit to separate positions');
    // A directed attack stays ordered, but the next tap is a normal move.
    await p.tap('#bPause');
    const guard = await ev(() => {
      const w=window.__wetwire, g=w.people.find(a=>a.kind==='militia' && !a.elev);
      w.camT.x=g.x; w.camT.z=g.z; w.renderFrame();
      const [x,y]=w.toScreen(g.x,w.groundY(g.x,g.z)+1,g.z,[]);
      return {x:x/2,y:y/2,id:g.id};
    });
    await p.touchscreen.tap(guard.x,guard.y);
    await p.waitForSelector('#bFire[aria-pressed=false]:not(.on)');
    expect(await ev(id=>window.__wetwire.agents.every(a=>a.ftarget?.kind==='militia' && a.ftarget.id===id),guard.id), name + ': tapping a guard attacks directly');
    await p.touchscreen.tap(width/2,height/2+55);
    expect(await ev(()=>window.__wetwire.agents.every(a=>!a.ftarget && a.orders[0]?.kind==='move')), name + ': next tap moves the squad');
    await ev(()=>{ const w=window.__wetwire; w.agents[0].slots[1]='jack'; w.setSlot(1); });
    await p.touchscreen.tap(guard.x,guard.y);
    expect(await ev(()=>{
      const w=window.__wetwire;
      return w.agents.every(a=>!a.ftarget) && w.sayLog.at(-1).msg.includes('0/6 FOLLOWERS');
    }), name + ': a locked jack explains the requirement without opening fire');
    await ev(id => { Object.assign(window.__wetwire.people.find(g=>g.id===id),{fac:'civ',kind:'civ'}); },guard.id);
    await p.touchscreen.tap(guard.x,guard.y);
    expect(await ev(id=>{
      const [operator,...others]=window.__wetwire.agents;
      return operator.ftarget?.id===id && others.every(a=>!a.ftarget);
    },guard.id), name + ': a civilian tap orders only the jack carrier');
    await ev(()=>window.__wetwire.setSlot(0));
    await p.touchscreen.tap(guard.x,guard.y);
    expect(await ev(()=>window.__wetwire.agents.every(a=>!a.ftarget)), name + ': tapping a civilian never attacks');
    await p.tap('#bFire');
    await p.touchscreen.tap(guard.x,guard.y);
    await p.waitForSelector('#bFire[aria-pressed=false]:not(.on)');
    expect(await ev(id=>window.__wetwire.agents.every(a=>a.ftarget?.id===id),guard.id), name + ': Fire still targets a neutral once');
    await p.touchscreen.tap(width/2,height/2+55);
    expect(await ev(()=>window.__wetwire.agents.every(a=>!a.ftarget && a.orders[0]?.kind==='move')), name + ': Fire releases after one shot order');
    if (name==='portrait') {
      // At walking zoom every device here is off screen, but the wires still lead to them.
      const wires = await ev(async () => {
        const w=window.__wetwire, a=w.agents[0], u=w.WORLD.uplinks.find(u=>u.label==='POWER POLE 7');
        w.CFG.timeScale=0; a.x=u.x+.8; a.z=u.z+.8; a.path=null; a.orders=[]; a.link=u; u.agent=a;
        w.camT.set(u.x,0,u.z); w.setHack(true);
        const c=document.querySelector('#ov');
        const mint=x=>{ let n=0; const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; for (let y=230;y<c.height-400;y++) { const i=(y*c.width+x)*4; if (d[i+3]>200 && Math.abs(d[i]-133)<12 && d[i+1]>240 && Math.abs(d[i+2]-225)<12) n++; } return n; };
        // The view fades in over drawn frames, which are few on a busy machine.
        let edge=0;
        for (let i=0;i<60 && edge<5;i++) { await new Promise(done=>setTimeout(done,500)); w.renderFrame(); edge=mint(6)+mint(c.width-7); }
        return {pins:document.querySelectorAll('#wirePins .connected:not(.source)').length,edge};
      });
      await shot('wires');
      await ev(()=>{ const w=window.__wetwire, a=w.agents[0]; w.setHack(false); a.link.agent=null; a.link=null; w.CFG.timeScale=1; });
      expect(!wires.pins && wires.edge>4, 'wires run off the edge to devices out of view, '+JSON.stringify(wires));
    }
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
    const menu = await p.locator('#bMenu').boundingBox();
    await p.tap('#bHack');
    const wiredMenu = await p.locator('#bMenu').boundingBox();
    const objective = await p.locator('#contractP').boundingBox();
    expect(wiredMenu.x===menu.x && wiredMenu.y===menu.y && objective.x+objective.width<wiredMenu.x, 'Wetwire keeps Menu clear of the objective');
    await p.tap('#bMenu');
    await p.tap('#closeMenu');
    await p.tap('#wireLink');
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
    expect(await p.isVisible('#wireStop') && await p.innerText('#wireStop')==='STOP HERE' &&
      await ev(()=>!window.__wetwire.hackJob),name + ': tap previews the stop before committing a charge');
    await p.tap('#wireExecute');
    expect(await ev(()=>window.__wetwire.hackJob?.n.type==='grid'),name + ': touch can start a grid cut');
    await ctx.close();
  }
};
