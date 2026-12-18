// Exercise screen picking as well as the final positions after routing and separation.
export default async ({ev,page,expect,shot})=>{
  const cases = [
    {name:'sandbags', x:104.5, z:152.5, y:.9},
    {name:'blocked', x:104.5, z:154, queued:true},
    {name:'split', x:104.5, z:152.5, y:.9, queued:true},
    {name:'fenced', x:104.5, z:152.5, y:.9},
    {name:'checkpoint', x:104.5, z:134.5, y:1},
    {name:'guardhouse', x:123.5, z:118.5, y:1},
    {name:'breach', x:68.5, z:101.5, y:.9},
    {name:'hqWest', x:103.5, z:88.5, y:.9},
    {name:'hqEast', x:122.5, z:83.5, y:.9},
    {name:'hedge', x:116.5, z:120.5, y:1.12},
    {name:'car', x:105, z:172},
  ];
  for (const test of cases) {
    const click = await ev(({name,x,z,y,queued})=>{
      const w=window.__wetwire;
      w.SAVE.tipsOn=false;
      w.SAVE.agents.forEach(a=>a.deploy=true);
      w.seed(1);
      w.startMission(w.MISSIONS.find(m=>m.id===(name==='hedge'?'halden':'compound')));
      w.setPause(true);
      w.camT.set(x,0,z);
      w.CFG.zoom=4;
      w.resize();
      w.hudTick();
      for (const p of w.people) if (p.fac==='corp') p.stun=40;
      const east = name==='hedge' || name==='car';
      w.agents.forEach((a,i)=>{
        const offset=(i-1.5)*1.6;
        if (name==='breach') Object.assign(a,{x:x-6,z:z+offset,hold:true});
        // Approach from the parade road, clear of the cargo container at (104,98).
        else if (name==='hqWest') Object.assign(a,{x:111+offset,z:97,hold:true});
        else Object.assign(a,{x:x+(east?8:0)+offset,z:z+(east?0:8),hold:true});
      });
      if (name==='blocked') w.walk[153*w.GW+103]=0;
      if (name==='split' || name==='fenced') {
        // Leave two usable cells on the approach side of the sandbags.
        for (let i=102;i<107;i++) {
          w.walk[153*w.GW+i]=0;
          if (i%2===0) w.walk[154*w.GW+i]=0;
        }
        w.mkCarAt('van',99,154.5,Math.PI/2,{});
        if (name==='fenced') for (let j=147;j<169;j++) w.walk[j*w.GW+101]=0;
      }
      if (queued) w.cmdMove(x,159,true);
      if (name==='car') {
        w.mkCarAt('sedan',x,z,-.38,{});
        x+=2; z+=.7;
      }
      w.renderFrame();
      return w.toScreen(x,y||0,z,[]).slice(0,2);
    },test);
    if (test.name==='breach') {
      const open=await ev(()=>{
        const w=window.__wetwire;
        return [[89,173],[73,185],[42,158],[54,127],[44,110],[93,159],[135,172]].every(([x,z])=>
          w.walk[z*w.GW+x] && !w.WORLD.cover.some(b=>x>=b.x0 && x<=b.x1 && z>=b.z0 && z<=b.z1));
      });
      expect(open,'the old woodland cover no longer blocks movement or attracts orders');
    }
    if (test.queued) await page.keyboard.down('Shift');
    await page.mouse.move(...click);
    // Read the actual projected poses from the color pass before clicking.
    const preview=await ev(()=>{
      const gl=document.querySelector('#gl').getContext('webgl2');
      const points=[], draw=gl.drawArrays;
      gl.drawArrays=function(...args) {
        const program=gl.getParameter(gl.CURRENT_PROGRAM);
        const pose=gl.getUniformLocation(program,'iMisc');
        if (pose && gl.getParameter(gl.COLOR_WRITEMASK)[0]) {
          const matrix=gl.getUniform(program,gl.getUniformLocation(program,'modelMatrix'));
          const rig=gl.getUniform(program,pose);
          points.push({x:matrix[12],z:matrix[14],outfit:rig[2]-5,kneeling:rig[3]<0});
        }
        return draw.apply(this,args);
      };
      try { window.__wetwire.renderFrame(); } finally { gl.drawArrays=draw; }
      return points;
    });
    if (test.name==='split') await shot('preview');
    await page.mouse.click(...click);
    if (test.queued) await page.keyboard.up('Shift');
    const result = await ev(preview=>{
      const w=window.__wetwire;
      const orders=w.agents.map(a=>a.orders);
      const grouped=orders.every(q=>q?.length && q.at(-1).point===orders[0].at(-1).point);
      const count=orders.map(q=>q?.length);
      const matched=preview.length===orders.length && orders.every((q,i)=>{
        const p=q.at(-1);
        return p && preview.some(s=>s.outfit===w.agents[i].fieldLook.outfit &&
          s.kneeling===p.cover && Math.hypot(s.x-p.x,s.z-p.z)<.001);
      });
      const marker=orders[0].at(-1)?.point;
      const assigned=orders.filter(q=>q.at(-1)?.cover).length;
      for(let i=0;i<240;i++) w.step(1/30);
      w.renderFrame();
      return {grouped,count,marker,assigned,matched,agents:w.agents.map(a=>({x:a.x,z:a.z,low:a.crouch>.9 && !a.path?.length}))};
    },preview);
    const {agents}=result, context=test.name+' '+JSON.stringify(result);
    expect(result.matched,'preview matches cover status and assigned positions '+JSON.stringify(preview)+' '+context);
    expect(result.grouped && result.count.every(n=>n===(test.queued?2:1)), 'one shared destination '+context);
    if (test.name==='split' || test.name==='fenced') {
      const row=agents.filter(a=>a.z<154.65);
      const rest=agents.filter(a=>a.z>=154.65);
      expect(row.length===2 && row.every(a=>a.low && a.z>153 && a.x>102 && a.x<107),'keep both sandbag slots '+context);
      expect(result.marker.x>102 && result.marker.x<107,'marker stays at the sandbags '+context);
      if (test.name==='split') {
        expect(result.assigned===4 && rest.length===2 && rest.every(a=>a.low && a.x<101.5 && a.z>155.55),'remaining two take cover behind the van '+context);
        await shot('split');
      } else {
        // The van can still trigger a crouch from this side of the fence.
        // Check the assigned slots and where everyone actually stopped.
        expect(result.assigned===2 && rest.length===2 && rest.every(a=>a.x>102 && a.z<159),
          'regroup behind the line without taking a long detour '+context);
      }
      continue;
    }
    expect(agents.length===4 && agents.every(a=>a.low),'all four crouch '+context);
    const along=agents.map(({x,z})=>test.name==='hedge' || test.name==='breach'?z:test.name==='car'?
      (x-test.x)*Math.sin(-.38)+(z-test.z)*Math.cos(-.38):x).sort((a,b)=>a-b);
    expect(along.every((v,i)=>!i || v-along[i-1]>.65),'separate slots along the edge '+context);
    if (test.name==='breach') expect(agents.every(a=>a.x<68),'shelter on the fence side '+context);
    if (test.name==='sandbags' || test.queued) {
      expect(agents.every(a=>a.z>153 && a.z<154.65 && a.x>102 && a.x<107),'shelter on the approach side '+context);
    }
    if (test.name==='sandbags') await shot('line');
    if (test.name==='car') {
      // Rotate clear of the agents standing between the camera and the car.
      const door=await ev(()=>{
        const w=window.__wetwire;
        w.camYaw=-Math.PI/2;
        w.renderFrame();
        return w.toScreen(105,.8,172,[]).slice(0,2);
      });
      await page.mouse.click(...door);
      expect(await ev(()=>window.__wetwire.agents.some(a=>a.inCar)),'click the car itself to board');
    }
  }
};
