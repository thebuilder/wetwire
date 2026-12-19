// Send real multi-touch input through Chromium's hit testing and pointer capture.
export default async ({ page, expect, log }) => {
  const context = await page.context().browser().newContext({
    viewport: {width:390,height:760}, isMobile:true, hasTouch:true, deviceScaleFactor:2,
  });
  try {
    const p = await context.newPage(), session = await context.newCDPSession(p);
    await p.goto(page.url()+'?practice=courier');
    await p.tap('#bPause:not(.on)');
    const scale = () => p.evaluate(()=>window.__wetwire.pixelScale()*window.__wetwire.pixelsPerMetre());
    const settled = target => p.waitForFunction(t=>{
      const w=window.__wetwire;
      return Math.abs(w.pixelScale()*w.pixelsPerMetre()-t)<.01;
    },target,{timeout:3500}).catch(async ()=>{
      throw new Error('wanted scale '+target+', got '+await scale()+' at zoom '+await p.evaluate(()=>window.__wetwire.CFG.zoom));
    });
    const touch = (type,...points) => session.send('Input.dispatchTouchEvent',{
      type, touchPoints:points.map(([x,y,finger],id)=>({x,y,id:finger ?? id})),
    });
    await settled(20);
    const base=await scale();
    for (const [button,ratio] of [['bZin',1.2],['bZin',1.6],['bZout',1.2],['bZout',1],['bZout',.8],['bZout',.6],['bZin',.8],['bZin',1]]) {
      await p.tap('#'+button);
      await settled(base*ratio);
      expect(await p.isDisabled('#'+button)===(ratio===1.6 || ratio===.6),'only disable zoom at the limit');
    }
    const origin=await p.evaluate(()=>window.__wetwire.camT.toArray());
    const marker=()=>p.evaluate(([x,y,z])=>{
      const point=window.__wetwire.toScreen(x,y,z,[]);
      return [point[0]/2,point[1]/2];
    },origin);
    await touch('touchStart',[145,380],[245,380]);
    await touch('touchMove',[155,360],[295,360]);
    await settled(base*1.4);
    const [x,y]=await marker();
    log('pinch midpoint',x,y);
    expect(Math.hypot(x-225,y-360)<2,'ground follows the pinch midpoint');
    await touch('touchMove',[155,380],[235,380]);
    await settled(base*.8);
    await touch('touchEnd',[155,380]);
    await touch('touchMove',[255,380,1]);
    await touch('touchEnd');
    await p.waitForTimeout(200);
    const [panX]=await marker();
    expect(Math.abs(panX-215)<2,'lifting one finger continues panning, got '+panX);
    expect(await p.evaluate(()=>visualViewport.scale===1 && window.__wetwire.agents.every(a=>!a.orders?.length)),
      'pinching neither magnifies the page nor issues a squad order');
    await touch('touchStart',[140,340],[240,340]);
    await touch('touchCancel');
    await p.touchscreen.tap(185,270);
    expect(await p.evaluate(()=>window.__wetwire.agents.some(a=>a.orders?.length)), 'a fresh tap works after cancellation');
  } finally { await context.close(); }
};
