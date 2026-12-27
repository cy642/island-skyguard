/* Timed flying courses. Coordinates follow the island's local world axes. */
(() => {
  'use strict';
  const routes = [
    {
      id:'cape', name:'南湾逐浪', type:'入门', gold:36, silver:47, radius:68,
      intro:'沿海湾走一个大弯，贴近海面后拉起，越过中央跑道。',
      points:[
        [-1180,115,540],[-875,115,540],[-565,111,540],[-255,99,555],[85,78,600],
        [430,69,565],[730,65,405],[900,85,90],[845,103,-255],[595,129,-525],
        [220,145,-593],[-36,134,-408],[-4,114,-85],[16,95,245],[50,108,584]
      ]
    },
    {
      id:'ridge', name:'云脊回旋', type:'进阶', gold:43, silver:58, radius:53,
      intro:'从云层下俯冲穿过山口，连续换向，最后越过北岬。',
      points:[
        [-284,184,1280],[-284,184,970],[-229,153,665],[-38,120,365],[20,90,66],
        [-62,105,-200],[-305,138,-389],[-651,160,-414],[-899,141,-173],[-864,90,169],
        [-639,71,410],[-318,116,404],[-47,165,248],[229,184,31],[512,145,-83],
        [765,88,-295],[720,88,-635],[406,102,-802],[99,128,-686],[-202,160,-361]
      ]
    },
    {
      id:'channel', name:'潮汐折返', type:'挑战', gold:50, silver:67, radius:44,
      intro:'高速弯接低空折返。用减速收紧弧线，留好加速储能冲过终点。',
      points:[
        [1330,81,556],[1035,81,556],[745,76,540],[485,65,422],[327,80,164],
        [43,116,59],[-238,143,178],[-400,105,434],[-690,68,506],[-930,54,312],
        [-957,71,-14],[-744,111,-280],[-439,165,-320],[-139,180,-213],[148,156,-300],
        [372,91,-563],[293,61,-867],[-32,80,-994],[-345,114,-820],[-515,161,-482],
        [-396,193,-171],[-112,152,52],[40,117,418],[27,81,803]
      ]
    },
    {
      id:'strait', name:'双岬穿桥', type:'群岛长线', gold:54, silver:73, radius:53,
      intro:'从双岬大桥下穿过，翻越中央山脊，掠过风机后冲向月牙环礁。',
      points:[
        [-2160,35,0],[-1760,35,0,27],[-1370,35,0,18],[-1040,45,0,34],
        [-709,91,-104],[-420,153,-205],[-130,162,-213],[176,141,-119],
        [467,115,93],[706,96,285],[1000,111,344],[1270,164,230],[1510,174,35],
        [1820,155,-17],[2078,118,158],[2123,96,484],[1902,77,739],
        [1590,70,803],[1237,86,827],[943,116,1002],[674,150,1216],
        [378,159,1426],[35,111,1560]
      ]
    }
  ];
  const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  function gates(course){
    return course.points.slice(1).map(([x,y,z],i)=>{
      const a=course.points[i], b=course.points[Math.min(i+2,course.points.length-1)];
      const yaw=Math.atan2(b[0]-a[0],a[2]-b[2]);
      return {x,y,z,yaw,nx:Math.sin(yaw),nz:-Math.cos(yaw),r:course.points[i+1][3]??course.radius};
    });
  }
  function clock(seconds){
    const n=Math.max(0,Math.round(seconds*100));
    return Math.floor(n/6000)+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0');
  }
  const storage=course=>'skyguard-time-v1:'+course.id;
  function record(course){
    try{
      const saved=JSON.parse(localStorage.getItem(storage(course)));
      if(!Number.isFinite(saved?.time)||saved.time<=0||!Array.isArray(saved.splits)||saved.splits.length!==course.points.length-1||!saved.splits.every(Number.isFinite))return null;
      if(!Array.isArray(saved.path)||saved.path.length>2700||!saved.path.every(f=>Array.isArray(f)&&f.length===7&&f.every(Number.isFinite)))saved.path=[];
      return saved;
    }catch{return null;}
  }
  function reposition(s){
    const r=s.race, g=r.gates[r.index], a=r.course.points[r.index];
    Object.assign(s.player,{x:a[0],y:a[1],z:a[2],yaw:Math.atan2(g.x-a[0],a[2]-g.z),pitch:0,roll:0,
      speed:99,turnRate:0,pitchRate:0,boost:false,evadeTime:0,energy:100,contactClock:0});
    r.wrongWay=0;r.missed=false;r.resetCount++;
  }
  function create(s,index){
    const course=routes[index]||routes[0];
    Object.assign(s,{mode:'playing',freeFlight:true,operationId:'rush',operationName:course.name,
      phaseName:course.name,objective:course.intro,phase:1,phaseGoal:course.points.length-1});
    s.race={course,gates:gates(course),index:0,lead:2.6,chain:0,bestChain:0,perfect:0,penalty:0,resetCount:0,
      elapsed:0,results:[],path:[],splits:[],best:record(course),feedback:null,ghostIndex:0};
    reposition(s);
    return s;
  }
  function recover(game){
    const s=game.state,r=s.race;
    if(!r||s.mode!=='playing'||r.lead>0)return;
    r.chain=0;r.penalty+=3;r.elapsed=s.elapsed+r.penalty;reposition(s);
    r.feedback={text:'已回到上一门　+3.00 秒',end:s.elapsed+1.8};
    game.event('returnGate');
  }
  function capture(s,force=false){
    const p=s.player,r=s.race,path=r.path;
    if(path.length>=2600||(!force&&path.length&&r.elapsed-path.at(-1)[0]<.095))return;
    path.push([r.elapsed,p.x,p.y,p.z,p.yaw,p.pitch,p.roll].map(v=>Math.round(v*1000)/1000));
  }
  function finish(game){
    const s=game.state,r=s.race;
    s.player.boost=false;
    s.mode='won';s.resultReason='穿过全部航门';
    capture(s,true);
    r.newBest=!r.best||r.elapsed<r.best.time;
    if(r.newBest){
      try{localStorage.setItem(storage(r.course),JSON.stringify({time:r.elapsed,path:r.path,splits:r.splits}));}
      catch{r.unsaved=true;}
    }
    game.event('victory');
  }
  function step(game,dt,input){
    const s=game.state,r=s.race,p=s.player,g=r.gates[r.index];
    if(r.lead>0){
      const tick=Math.ceil(r.lead);
      r.lead=Math.max(0,r.lead-dt);
      if(Math.ceil(r.lead)!==tick)game.event(r.lead?'countdown':'launchRace');
      return;
    }
    s.elapsed+=dt;r.elapsed=s.elapsed+r.penalty;
    if(s.elapsed>=240){s.mode='lost';s.resultReason='本次试飞超时';game.event('defeat');return;}
    const dx=g.x-p.x,dz=g.z-p.z,range=Math.hypot(dx,dz);
    const offset=wrap(Math.atan2(dx,-dz)-p.yaw);
    const before=dx*g.nx+dz*g.nz;
    const oldX=p.x,oldY=p.y,oldZ=p.z;
    // Automatic pitch guidance releases when the player moves the pitch control.
    let pitch=input.pitch||0;
    if(Math.abs(pitch)<.025&&!input.levelAssist&&!Number.isFinite(input.uTurnRemaining)){
      const angle=Math.atan2(g.y-p.y,Math.max(85,range));
      pitch=clamp((angle-p.pitch)*3.1-p.pitchRate*.58,-.57,.57);
    }
    let turn=input.turn||0;
    if(r.course===routes[0]&&Math.abs(offset)<.23&&Math.abs(turn)<.12&&!Number.isFinite(input.uTurnRemaining)){
      turn+=clamp(offset*.83-p.turnRate*.16,-.08,.08)*(1-Math.abs(turn)/.12);
    }
    game.fly(dt,{...input,turn,pitch});
    s.effects=s.effects.filter(e=>(e.life-=dt)>0);
    if(s.notice&&(s.notice.time-=dt)<=0)s.notice=null;
    capture(s);
    const after=(g.x-p.x)*g.nx+(g.z-p.z)*g.nz;
    r.wrongWay=Math.abs(offset)>1.72?r.wrongWay+dt:0;
    if(before<=0||after>0)return;
    // Test the exact segment-plane crossing so an accelerated pass still counts.
    const t=before/(before-after);
    const miss=Math.hypot(oldX+(p.x-oldX)*t-g.x,oldY+(p.y-oldY)*t-g.y,oldZ+(p.z-oldZ)*t-g.z);
    if(miss>g.r){
      r.missed=true;r.chain=0;game.event('returnGate');return;
    }
    r.index++;s.phaseProgress=r.index;r.missed=false;r.wrongWay=0;
    const perfect=miss<g.r*.40;
    r.chain=perfect?r.chain+1:0;r.bestChain=Math.max(r.chain,r.bestChain);
    if(perfect){r.perfect++;p.energy=Math.min(100,p.energy+30);}
    const gain=perfect?200+Math.min(5,r.chain)*50:100;
    s.score+=gain;
    r.splits.push(r.elapsed);
    const delta=r.best?r.elapsed-r.best.splits[r.index-1]:null;
    r.results.push({perfect,miss,gain,delta});
    const label=perfect?'精准穿越'+(r.chain>1?' ×'+r.chain:''):'通过';
    r.feedback={text:label+'　+'+gain,end:s.elapsed+1.25,delta};
    game.event('gate','',{perfect,chain:r.chain});
    if(r.index===r.gates.length)finish(game);
  }
  function ghost(s){
    const r=s.race,path=r.best?.path;
    if(!path?.length||r.elapsed<.45||r.elapsed>path.at(-1)[0])return null;
    while(r.ghostIndex+1<path.length&&path[r.ghostIndex+1][0]<=r.elapsed)r.ghostIndex++;
    const a=path[r.ghostIndex],b=path[r.ghostIndex+1];
    if(!b||b[0]-a[0]>.5||Math.hypot(a[1]-b[1],a[3]-b[3])>50)return null;
    const t=clamp((r.elapsed-a[0])/(b[0]-a[0]||1),0,1);
    return a.map((n,i)=>n+t*(i<4?b[i]-n:wrap(b[i]-n)));
  }
  globalThis.SkyRush={routes,clock,record,create,recover,step,ghost};
})();
