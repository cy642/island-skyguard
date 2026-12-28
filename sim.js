/* Shared arcade rules. Distances are local game units. */
(() => {
  "use strict";

  const root = globalThis;
  const TAU = Math.PI * 2;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const approach = (value, goal, amount) => value + clamp(goal - value, -amount, amount);
  const horizontal = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
  const elevation = (a, b) => Math.atan2(b.y - a.y, Math.max(1, horizontal(a, b)));
  const unitVector = (yaw, pitch) => ({
    x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch)
  });
  // Transform a local art attachment with the same YXZ rotation as the player mesh.
  function mountPosition(p, x, y, z) {
    const cr=Math.cos(p.roll), sr=Math.sin(p.roll), cp=Math.cos(p.pitch), sp=Math.sin(p.pitch);
    const cy=Math.cos(p.yaw), sy=Math.sin(p.yaw);
    const rx=cr*x-sr*y, ry=sr*x+cr*y, rz=sp*ry+cp*z;
    return {x:p.x+cy*rx-sy*rz, y:p.y+cp*ry-sp*z, z:p.z+sy*rx+cy*rz};
  }
  const ground = (x,z) => root.SkyCollision?.ground(x,z) ?? root.SkyIsland?.worldHeight?.(x,z) ?? root.SkyScene?.groundHeight?.(x,z)
    ?? 17*Math.max(0,1-(x/530)**2-(z/360)**2);
  const surface=(x,z,r=0,ceiling=Infinity)=>root.SkyCollision?.surface(x,z,r,ceiling)??ground(x,z);
  const pose=a=>({x:a.x,y:a.y,z:a.z,yaw:a.yaw||0,pitch:a.pitch||0,roll:a.roll||0});
  const lerp=(a,b,t)=>a+(b-a)*t;
  function pointAt(a,b,t){return {x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t),z:lerp(a.z,b.z,t)};}
  function worldSweep(a,b,r=0){
    if(root.SkyCollision)return root.SkyCollision.sweep(a,b,r);
    const gap=t=>surface(lerp(a.x,b.x,t),lerp(a.z,b.z,t),r)+r-lerp(a.y,b.y,t);
    if(gap(0)>=0)return 0;
    const n=Math.max(1,Math.ceil(distance(a,b)/3));
    for(let i=1;i<=n;i++)if(gap(i/n)>=0){
      let low=(i-1)/n,high=i/n;
      for(let j=0;j<10;j++){const t=(low+high)/2;if(gap(t)>=0)high=t;else low=t;}
      return high;
    }
    return null;
  }
  // Overlapping cross-sections of the model in local space. The wings are
  // thin along their lower surface; banking rotates those tips towards land.
  const airProfile=[
    [0,-.12,-10.4,.34],[0,-.12,-7.3,.72],[0,-.18,-4,1.05],[0,-.05,-.8,1.35],[0,.10,2.6,1.6],[0,.05,6.5,1.38],[0,.10,8,.72]
  ];
  for(const side of [-1,1])for(const [x,y,z,r] of [[1.8,-.05,-2.1,1.35],[2.9,-.09,.3,1.40],[4.4,-.11,1.8,1.32],
    [5.7,-.11,2.6,1.2],[7.25,-.08,3.45,.70],[2.6,.13,6.3,1.09],[3.7,.16,7.3,.75],[2.2,2.37,6.25,.6]]){
    airProfile.push([side*x,y,z,r]);
  }
  const profileScale={fighter:[.86,.95,.83],bomber:[1.72,1.3,1.12],wingman:[.94,.94,.94]};
  function supports(a){
    const k=profileScale[a.type]||[1,1,1];
    return airProfile.map(([x,y,z,r])=>({...mountPosition(a,x*k[0],y*k[1],z*k[2]),r:r*k[1]}));
  }
  function shipTop(ship,x,z,r){
    const k=ship.type==="flagship"?1.7:ship.type==="convoy"?1.55:1;
    const dx=x-ship.x,dz=z-ship.z,cs=Math.cos(ship.yaw),sn=Math.sin(ship.yaw);
    const u=(dx*cs+dz*sn)/k,v=(-dx*sn+dz*cs)/k,pad=r/k;
    if(Math.abs(u)>4.6+pad||v< -13.25-pad||v>10.65+pad)return -Infinity;
    const width=v<-5?Math.max(0,(v+13.25)*.56):4.55;
    if(Math.abs(u)>width+pad)return -Infinity;
    let top=1.84;
    if(Math.abs(u)<2.85+pad&&v>-.2-pad&&v<6.6+pad)top=4.70;
    if(Math.abs(u)<1.55+pad&&v>1.6-pad&&v<5.3+pad)top=5.52;
    if(Math.abs(u)<.32+pad&&Math.abs(v-3.8)<.34+pad)top=8.23;
    return .43+top*(ship.type==="convoy"?1.2:k);
  }
  function airClearance(a,old,ships=[]){
    const span=a.type==="bomber"?15.6:12,travel=horizontal(old,a);
    const broad=surface((a.x+old.x)/2,(a.z+old.z)/2,span+travel*.5)+(root.SkyCollision?0:15);
    const nearby=ships.filter(ship=>!ship.dead&&Math.hypot(ship.x-a.x,ship.z-a.z)<span+travel+28);
    const floor=ground(a.x,a.z)+(a.type?5:15);
    if(a.y<floor)a.y=floor;
    if(Math.min(a.y,old.y)>Math.max(broad,nearby.length?16:0)+span+1)return false;
    const previous=supports({...old,type:a.type});
    const next=supports(a);let first=1,lift=0;
    for(let i=0;i<next.length;i++){
      const p=next[i],q=previous[i],r=p.r;
      const t=worldSweep(q,p,r);
      if(t!==null){first=Math.min(first,t);const hit=pointAt(q,p,t);
        lift=Math.max(lift,surface(hit.x,hit.z,r,hit.y+r+.01)+r+.28-hit.y);}
      lift=Math.max(lift,surface(p.x,p.z,r,p.y+r)+r+.28-p.y);
      for(const ship of nearby){
        for(const fraction of [0,.5,1]){
          const sample=pointAt(q,p,fraction),top=shipTop(ship,sample.x,sample.z,r);
          if(sample.y-r<top){first=Math.min(first,fraction);lift=Math.max(lift,top+r+.3-sample.y);}
        }
      }
    }
    if(first>=1&&lift<=0)return false;
    if(first<1&&travel>.01){
      const t=Math.max(0,first-.12/travel);
      a.x=lerp(old.x,a.x,t);a.z=lerp(old.z,a.z,t);
    }
    a.y+=Math.max(0,lift);
    if(!a.type){a.pitch=Math.max(a.pitch,.16);a.pitchRate=Math.max(0,a.pitchRate||0);}
    // On a roll the wing can be the first part to contact even when the
    // center remains still. Resolve the actual final attitude as well.
    let remaining=0;
    for(const p of supports(a)){
      let top=surface(p.x,p.z,p.r,p.y+p.r);
      for(const ship of nearby)top=Math.max(top,shipTop(ship,p.x,p.z,p.r));
      remaining=Math.max(remaining,top+p.r+.28-p.y);
    }
    a.y+=remaining;return true;
  }
  function clearWater(x,z,yaw,scale=1){
    const si=Math.sin(yaw),co=Math.cos(yaw);
    for(const [u,v] of [[0,-13.25],[-3.7,-6],[3.7,-6],[-4.35,5],[4.35,5],[-3.9,10.6],[3.9,10.6],[0,0]]){
      const px=x+(u*co-v*si)*scale,pz=z+(u*si+v*co)*scale;
      if((root.SkyIsland&&root.SkyIsland.tide(px,pz)<=1.001)||surface(px,pz,.38)>.65)return false;
    }
    return true;
  }
  function steerBoat(e,goal,dt){
    const want=bearing(e,goal),scale=e.type==="flagship"?1.7:1,travel=e.speed*dt;
    const side=angleDiff(e.yaw,want)<0?-1:1;
    for(const offset of [0,.32,-.32,.70,-.70,1.1,-1.1,1.52,-1.52,2.05,-2.05,Math.PI]){
      const yaw=want+side*offset,sin=Math.sin(yaw),cos=Math.cos(yaw);
      if(!clearWater(e.x+sin*travel,e.z-cos*travel,yaw,scale)||!clearWater(e.x+sin*(travel+3),e.z-cos*(travel+3),yaw,scale))continue;
      e.yaw=yaw;e.x+=sin*travel;e.z-=cos*travel;
      return true;
    }
    return false;
  }
  function moorOffshore(ship){
    if(!root.SkyIsland)return;
    const scale=ship.type==="flagship"?1.7:ship.type==="convoy"?1.55:1;
    if(clearWater(ship.x,ship.z,ship.yaw,scale))return;
    const angle=Math.atan2(ship.z/344,ship.x/515),ratio=Math.max(1.035,root.SkyIsland.tide(ship.x,ship.z));
    for(let n=0;n<20;n++){
      const wet=root.SkyIsland.shorePoint(angle,ratio+n*.018);
      if(clearWater(wet.x,wet.z,ship.yaw,scale)){ship.x=wet.x;ship.z=wet.z;return;}
    }
  }
  function walkable(x,z){
    if(root.SkyIsland&&root.SkyIsland.tide(x,z)>.997)return false;
    for(const [dx,dz] of [[0,0],[-1.3,0],[1.3,0],[0,-1.3],[0,1.3]]){
      if(surface(x+dx,z+dz)>ground(x+dx,z+dz)+.49)return false;
    }
    return true;
  }
  function placeSquad(e,sector){
    if(root.SkyIsland&&root.SkyIsland.tide(e.x,e.z)>.997){
      const beach=root.SkyIsland.shorePoint(Math.atan2(e.z/344,e.x/515),.97);e.x=beach.x;e.z=beach.z;
    }
    if(!walkable(e.x,e.z)){
      const dir=bearing(e,sector),cx=e.x,cz=e.z;
      search:for(const r of [2.5,5,8,12,18,25,35,48]){
        for(let k=0;k<16;k++){
          const a=dir+(k%2?1:-1)*Math.ceil(k/2)*TAU/16;
          const x=cx+Math.sin(a)*r,z=cz-Math.cos(a)*r;
          if(walkable(x,z)){e.x=x;e.z=z;break search;}
        }
      }
    }
    e.y=ground(e.x,e.z)+3;
  }
  function walkSquad(e,sector,dt){
    const dir=bearing(e,sector),travel=e.speed*dt;
    const side=e.seed>Math.PI?1:-1;
    for(const offset of [0,.45,-.45,.86,-.86,1.3,-1.3,1.72,-1.72,2.12,-2.12]){
      const a=dir+side*offset,dx=Math.sin(a),dz=-Math.cos(a);
      const x=e.x+dx*travel,z=e.z+dz*travel;
      if(!walkable(x,z)||!walkable(x+dx*2.8,z+dz*2.8))continue;
      e.x=x;e.z=z;e.yaw=a;break;
    }
    e.y=ground(e.x,e.z)+3;
  }
  function separateAircraft(a,old,p,oldPlayer,dt){
    const dx=a.x-p.x,dz=a.z-p.z;
    if(dx*dx+dz*dz>92*92||Math.abs(a.y-p.y)>35)return false;
    const vx=(a.x-old.x)-(p.x-oldPlayer.x),vz=(a.z-old.z)-(p.z-oldPlayer.z);
    const ahead=clamp(-(dx*vx+dz*vz)/(vx*vx+vz*vz||1),0,.35/dt);
    if(Math.hypot(dx+vx*ahead,dz+vz*ahead)<18&&Math.abs(a.y-p.y)<13)a.y+=dt*24;
    if(Math.hypot(dx,dz)>29||Math.abs(a.y-p.y)>21)return false;
    const ours=supports(p),other=supports(a),oldOurs=supports(oldPlayer),oldOther=supports({...old,type:a.type});
    let touching=false;
    for(let i=0;i<other.length&&!touching;i++)for(let j=0;j<ours.length;j++){
      const n=other[i],m=ours[j],prev=oldOther[i],q=oldOurs[j],r=n.r+m.r+.18;
      const x=prev.x-q.x,y=prev.y-q.y,z=prev.z-q.z;
      const dx=n.x-m.x-x,dy=n.y-m.y-y,dz=n.z-m.z-z;
      const t=clamp(-(x*dx+y*dy+z*dz)/(dx*dx+dy*dy+dz*dz||1),0,1);
      if((x+t*dx)**2+(y+t*dy)**2+(z+t*dz)**2<r*r){touching=true;break;}
    }
    if(!touching)return false;
    // Stay on a distinct vertical flight path for the remainder of this pass.
    a.y+=Math.max(0,Math.max(...ours.map(n=>n.y+n.r))-Math.min(...other.map(n=>n.y-n.r))+.25);
    return true;
  }

  const catalog = Object.freeze({
    infantry: {name:"岛防步兵班",cost:24,cap:3,description:"自动迎击本区登陆小队。"},
    guard: {name:"防空警戒组",cost:40,cap:2,description:"自动攻击本区附近的敌机和舰艇。"},
    repair: {name:"工程抢修队",cost:32,cap:2,description:"持续修复本区设施，近距离飞越时为战机维修。"}
  });
  const difficultyTable = {
    rookie: {fire:0.62,structure:0.65,health:0.83,earn:1.22},
    standard: {fire:1,structure:1,health:1,earn:1},
    ace: {fire:1.38,structure:1.40,health:1.18,earn:0.9}
  };
  const types = {
    fighter: {name:"联军截击机",hp:42,radius:13,reward:11},
    bomber: {name:"联军突击机",hp:69,radius:19,reward:16},
    transport: {name:"登陆运输艇",hp:83,radius:23,reward:20},
    squad: {name:"登陆分队",hp:87,radius:19,reward:14},
    flagship: {name:"联军指挥舰",hp:530,radius:48,reward:78}
  };
  const phaseInfo = [
    null,
    {name:"近海拦截",objective:"击退三批来袭机群，守住岛上设施。",goal:7},
    {name:"抢滩防御",objective:"截停六支登陆分队。运输艇靠岸后可派步兵接战。",goal:6},
    {name:"旗舰反击",objective:"击破联军指挥舰。消灭护航机可削弱舰队防护。",goal:1}
  ];
  const operations = {
    main:"岬湾岛防卫战",relief:"归港护航",storm:"风暴守夜"
  };
  const reliefInfo = [
    null,
    {name:"接应补给船",objective:"护住青潮号，清除盯上货轮的首批突击机。",goal:3},
    {name:"突破封锁线",objective:"清除航道上的三艘武装巡逻艇，保障货轮通行。",goal:3},
    {name:"东湾卸载",objective:"消灭三支登陆分队，守住东湾直到货轮靠港。",goal:3}
  ];
  const stormInfo = [
    null,
    {name:"南港前哨",objective:"守住南港。优先阻止正在接近守军的登陆队。",goal:4},
    {name:"双线告急",objective:"增援北岬与东湾，结束两处阵地的同时交战。",goal:6},
    {name:"全岛坚守",objective:"击退三线总攻，至少保住两处阵地直至天明。",goal:8}
  ];
  const points = [
    ["north","北岬阵地",-220,-155],["east","东湾阵地",320,40],["south","南港阵地",-105,235]
  ];
  const saveKey = "island-skyguard:checkpoint:v1";
  const tourKey = "island-skyguard:tour:v1";
  const tourBestKey = "island-skyguard:tour-best:v1";

  function initialState(difficulty,operationId="main") {
    const sectors=points.map(([id,name,x,z])=>({
      id,name,x,z,hp:100,maxHp:100,lost:false,threat:0,
      units:{infantry:0,guard:0,repair:0},guardClock:0,infantryClock:0
    }));
    return {
      mode:"menu",cameraMode:"chase",difficulty,operationId,operationName:operations[operationId],allies:[],
      secondaryStatus:"",transfers:[],wingman:null,freeFlight:false,elapsed:0,phase:0,phaseName:"待命",objective:"",
      phaseGoal:0,phaseProgress:0,phaseTime:0,phaseDelay:0,scheduled:[],resources:72,credits:72,islandHP:100,
      score:0,kills:0,airKills:0,groundKills:0,deployed:0,missilesFired:0,gunHits:0,sortieKills:0,
      player:{x:-55,y:122,z:690,yaw:0,pitch:0,roll:0,speed:99,throttle:0.58,braking:false,boost:false,hp:100,maxHp:100,
        energy:100,heat:0,overheated:false,missiles:6,maxMissiles:6,missileReload:0,missileCooldown:0,nextMissileSide:-1,
        evadeCooldown:0,evadeTime:0,evadeDir:1,invulnerable:0,gunTimer:0,turnRate:0,pitchRate:0,
        contactClock:0,lowEnergy:false,repairing:false},
      sectors,enemies:[],projectiles:[],effects:[],targetId:null,lock:0,notice:null,radio:null,
      rescue:null,rescued:0,missedRescues:0,rescuePoints:0,tour:[],
      resultReason:"",economyClock:0,seed:59831,nextId:1,manualTarget:0,cycleHeld:false,missileHeld:false,
      warningClock:0,clockSinceDamage:7
    };
  }

  class SkyGame {
    constructor() {
      this.state=initialState("standard");
      this.unitCatalog=catalog;
      this.events=[];
      this.lastCheckpoint=null;
    }
    get tuning() {return difficultyTable[this.state.difficulty] || difficultyTable.standard;}
    random() {
      const s=this.state;
      s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;
      return s.seed/4294967296;
    }
    event(kind,text="",details) {
      if(this.events.length>100)this.events.shift();
      this.events.push({kind,text,...details});
    }
    drainEvents() {const events=this.events; this.events=[]; return events;}
    tell(text,kind="info",time=3.5) {
      const s=this.state;
      s.notice={id:s.nextId++,text,kind,time};
    }
    transmit(speaker,text,time=7) {
      const s=this.state;
      s.radio={id:s.nextId++,speaker,text,time};
    }
    pendingTour(){
      let save=this.tourSave;
      if(save===undefined){
        try{save=JSON.parse(root.localStorage?.getItem(tourKey)||"null");}catch{return null;}
      }
      if(!save||!Object.hasOwn(difficultyTable,save.difficulty)||!Array.isArray(save.legs)||
        save.legs.length<1||save.legs.length>2||!save.legs.every(l=>l&&Object.hasOwn(operations,l.id)&&
        [l.score,l.time,l.rescued,l.island].every(Number.isFinite)))return null;
      if(!Array.isArray(save.bases)||save.bases.length!==3||!save.bases.every(base=>base&&Number.isFinite(base.hp)&&
        (!base.unit||Object.hasOwn(catalog,base.unit))))return null;
      return save;
    }
    saveTour(save){
      this.tourSave=save;
      try{
        if(save)root.localStorage?.setItem(tourKey,JSON.stringify(save));
        else root.localStorage?.removeItem(tourKey);
      }catch{}
    }
    finishLeg(){
      const s=this.state;
      s.tour.push({id:s.operationId,score:s.score,time:s.elapsed,rescued:s.rescued,island:s.islandHP});
      if(s.tour.length===3){
        const total=s.tour.reduce((sum,l)=>sum+l.score,0);
        try{
          const key=tourBestKey+":"+s.difficulty;
          s.tourBest=Math.max(total,Number(root.localStorage?.getItem(key))||0);
          root.localStorage?.setItem(key,String(s.tourBest));
        }catch{}
        this.saveTour(null);return;
      }
      const bases=s.sectors.map(v=>({
        hp:v.hp,unit:v.lost?null:Object.keys(catalog).filter(k=>v.units[k]>0).sort((a,b)=>catalog[b].cost-catalog[a].cost)[0]||null
      }));
      this.saveTour({difficulty:s.difficulty,legs:s.tour,bases});
    }
    continueTour(operationId){
      const save=this.pendingTour();
      if(!save||!Object.hasOwn(operations,operationId)||save.legs.some(l=>l.id===operationId))return false;
      this.start(save.difficulty,operationId,save);
      return true;
    }
    start(difficulty="standard",operationId="main",tour=null) {
      if(difficulty==="free"||difficulty==="training")return this.startFreeFlight();
      const valid=difficultyTable[difficulty]?difficulty:"standard";
      this.state=initialState(valid,operations[operationId]?operationId:"main");
      this.state.mode="playing";
      this.events=[];
      if(valid==="rookie")this.state.resources=92;
      if(valid==="ace") this.state.resources=64;
      if(operationId==="storm"){
        this.state.resources=valid==="rookie"?64:valid==="ace"?45:52;
        this.state.player.missiles=4;
      }
      this.state.credits=this.state.resources;
      if(tour){
        const s=this.state;
        s.tour=tour.legs.slice();
        const bonus=10*s.tour.at(-1).rescued;
        this.earn(bonus);
        for(const [i,base] of tour.bases.entries()){
          const sector=s.sectors[i];
          sector.hp=clamp(base.hp+34,55,100);
          if(base.unit)sector.units[base.unit]=1;
        }
        s.islandHP=Math.round(s.sectors.reduce((sum,sec)=>sum+sec.hp,0)/3);
        this.tell("联战第 "+(s.tour.length+1)+" 场　"+(bonus?"救援奖励 +"+bonus+" 指挥点":"守区已完成休整"),"success",3);
      }
      this.beginPhase(1);
      this.saveTour(null);
      return this.state;
    }
    startFront(difficulty="standard",resume=false){
      const saved=resume?root.SkyFront.read():null;
      if(resume&&!saved)return false;
      this.events=[];
      this.state=saved||initialState(Object.hasOwn(difficultyTable,difficulty)?difficulty:"standard","front");
      if(!saved)root.SkyFront.begin(this);
      else{this.tell("已返回第 "+saved.front.wave+" 波","success");this.event("phase");}
      this.oldPlayer=pose(this.state.player);
      return this.state;
    }
    frontOrder(id,kind){return root.SkyFront.order(this,id,kind);}
    startCourse(index) {
      this.events=[];
      this.state=root.SkyRush.create(initialState("rookie"),index);
      return this.state;
    }
    startSurvey(index){
      this.events=[];
      this.state=root.SkyAtlas.start(initialState("rookie"),index);
      return this.state;
    }
    startFreeFlight() {
      this.state=initialState("rookie");
      const s=this.state;
      this.events=[];
      Object.assign(s,{mode:"playing",freeFlight:true,phase:0,phaseName:"自由巡航",
        operationId:"free",operationName:"自由巡航",objective:"练习飞行、锁定与部署。训练机群会持续补充。",resources:240,credits:240});
      this.spawn("fighter","south",-60,135,310,0,false);
      this.spawn("bomber","east",260,145,-120,-0.3,false);
      this.transmit("塔台","训练空域开放。前方标靶已就位，可切换至指挥地图练习部署。");
      this.formWingman();
      this.acquire(0.01,{});
      return s;
    }
    setMode(mode) {
      const s=this.state;
      if(mode==="menu"){s.mode="menu";return true;}
      if(!["playing","paused","command"].includes(s.mode)||!["playing","paused","command"].includes(mode))return false;
      s.mode=mode;
      return true;
    }
    checkpointData() {
      if(this.lastCheckpoint)return this.lastCheckpoint;
      try {return root.localStorage?.getItem(saveKey) || null;}catch{return null;}
    }
    hasCheckpoint() {
      try {
        const rec=JSON.parse(this.checkpointData()||"null");
        return !!(rec?.version===1 && rec.state?.mode==="playing" && phaseInfo[rec.state.phase] &&
          difficultyTable[rec.state.difficulty] && rec.state.sectors?.length===3 && rec.state.player);
      }catch{return false;}
    }
    saveCheckpoint() {
      const s=this.state;
      if(s.front||s.freeFlight||s.mode!=="playing")return;
      this.lastCheckpoint=JSON.stringify({version:1,state:s});
      try {root.localStorage?.setItem(saveKey,this.lastCheckpoint);}catch{}
    }
    clearCheckpoint() {
      this.lastCheckpoint=null;
      try {root.localStorage?.removeItem(saveKey);}catch{}
    }
    restoreCheckpoint() {
      if(!this.hasCheckpoint())return false;
      const saved=JSON.parse(this.checkpointData()).state;
      this.state=Object.assign(initialState(saved.difficulty,saved.operationId||"main"),saved);
      this.state.player.throttle=clamp(this.state.player.throttle??0.58,0,1);
      this.state.player.braking=false;
      this.state.player.nextMissileSide=this.state.player.nextMissileSide??(this.state.missilesFired%2?1:-1);
      if(!this.state.wingman)this.formWingman();
      const s=this.state;
      const ships=[...s.allies,...s.enemies.filter(e=>e.type==="transport"||e.type==="flagship")];
      for(const ship of ships)moorOffshore(ship);
      airClearance(s.player,pose(s.player),ships);
      for(const a of [s.wingman,...s.enemies.filter(e=>e.type==="fighter"||e.type==="bomber")])airClearance(a,pose(a));
      for(const e of s.enemies)if(e.type==="squad")placeSquad(e,this.sector(e.sectorId));
      this.oldPlayer=pose(s.player);
      this.events=[];
      this.tell("已返回本阶段起点","success");
      this.event("phase");
      return true;
    }
    beginPhase(n) {
      const s=this.state, p=s.player, storm=s.operationId==="storm";
      const info=(s.operationId==="relief"?reliefInfo:storm?stormInfo:phaseInfo)[n];
      // Stages share the flight path, control state and active relief calls.
      Object.assign(s,{phase:n,phaseName:info.name,objective:info.objective,phaseGoal:info.goal,
        phaseProgress:0,phaseTime:0,phaseDelay:0,scheduled:[],enemies:[],projectiles:[],effects:[],
        targetId:null,lock:0,manualTarget:0,cycleHeld:false});
      if(n>1&&!storm){
        p.hp=Math.min(100,p.hp+22); p.energy=100; p.missiles=Math.max(4,p.missiles);
        Object.assign(p,{heat:0,overheated:false,invulnerable:2,missileCooldown:0,evadeCooldown:0});
        this.earn(24);
      }
      if(s.operationId==="relief"){
        this.reliefPhase(n);
      }else if(storm){
        this.stormPhase(n);
      }else if(n===1){
        this.spawn("fighter","south",-50,132,315,0,true);
        this.spawn("fighter","east",105,154,180,-0.15,true);
        this.spawn("bomber","north",-190,136,-90,0.28,true);
        s.scheduled.push([13,"fighter","north",-600,155,-460,2.1,true],
          [16,"bomber","east",710,138,-190,-1.8,true],
          [29,"fighter","south",-495,88,610,0.75,true],[29,"bomber","south",-390,130,690,0.82,true]);
        this.transmit("岛防指挥部","七国舰队已越过演习区。云隼一号，拦截前方机群，守住岬湾岛。");
      } else if(n===2){
        this.spawn("transport","east",620,4,935,-0.35,true);
        this.spawn("transport","south",-200,4,409,0.5,true);
        this.spawn("fighter","south",450,135,820,-1.2,false);
        s.scheduled.push([14,"transport","north",-755,4,-540,1.8,true],
          [25,"transport","east",980,4,-480,-1.9,true],
          [39,"transport","south",-425,4,555,1.8,true],[39,"transport","north",-360,4,-355,2.2,true]);
        this.transmit("守岛营","南港发现近岸登陆艇！飞行编队已完成补给，请拦截海面目标，或打开指挥地图增派步兵。",9);
      } else {
        this.spawn("flagship","east",905,5,-100,-1.4,true);
        this.spawn("fighter","east",770,159,-280,-2,false);
        this.spawn("fighter","north",590,105,110,-1.8,false);
        this.transmit("岛防指挥部","两架护航机正为指挥舰提供防护。先击落护航机，再对付舰体。",8);
      }
      if(!s.wingman)this.formWingman();
      else if(s.wingman.order==="engage")this.recallWingman("本段任务完成，回到编队。");
      airClearance(p,pose(p),s.allies);
      this.oldPlayer=pose(p);
      this.acquire(0.01,{});
      this.event("phase",info.name);
      this.saveCheckpoint();
    }
    reliefPhase(n) {
      const s=this.state,p=s.player;
      if(n===1){
        const ship={id:s.nextId++,name:"青潮号补给船",type:"convoy",x:1120,y:4,z:845,
          yaw:-0.65,hp:155,maxHp:155,leg:0,arrived:false,underFire:false};
        s.allies.push(ship);
        Object.assign(p,{x:900,y:116,z:1090,yaw:0});
        const lead=this.spawn("bomber","east",905,125,740,-1,true,"raiderAir");
        lead.structureClock=0.8;
        this.spawn("fighter","south",1035,144,585,-1,true,"raiderAir");
        this.spawn("bomber","east",630,126,465,2.2,true,"raiderAir");
        this.transmit("青潮号","云隼一号，进入我们周围的青色圈伴飞，可以引导补给船加速进港。",7);
      }else if(n===2){
        const ship=s.allies[0];
        const front=this.spawn("transport","east",ship.x-150,4,ship.z-80,0,true,"raider");
        front.structureClock=1.4;
        this.spawn("transport","east",ship.x+95,4,ship.z-260,0,true,"raider");
        this.spawn("transport","east",510,4,130,0,true,"raider");
        this.transmit("青潮号","前方有三艘武装巡逻艇拦住航道。我们只能减速，直到封锁解除。",8);
      }else{
        this.spawn("squad","east",410,ground(410,95)+3,95,0,true);
        this.spawn("transport","east",630,4,-60,0,true);
        this.spawn("transport","north",-455,4,-310,0,true);
        this.spawn("fighter","east",635,128,20,-1,false,"raiderAir");
        s.convoyRaidClock=9;
        this.transmit("东湾守军","货轮即将进港。登陆队在码头附近集结，东湾阵地不能丢。部署步兵保护码头。",8);
      }
      this.updateConvoy(0);
    }
    stormPhase(n) {
      const s=this.state,p=s.player;
      if(n>1){
        const active=s.sectors.filter(t=>!t.lost).length;
        this.earn(active*7);
        p.hp=Math.min(p.maxHp,p.hp+6);p.missiles=Math.min(p.maxMissiles,p.missiles+1);
      }
      if(n===1){
        Object.assign(p,{x:-160,y:115,z:720,yaw:0});
        this.spawn("squad","south",-156,ground(-156,319)+3,319,0,true);
        this.spawn("transport","south",105,4,525,0,true);
        this.spawn("bomber","south",-135,100,380,0,true);
        this.spawn("fighter","south",-325,145,230,0,true);
        this.transmit("南港守军","风暴切断了常规补给。南港已与先头分队交战，需要你保住至少两处阵地。",8);
      }else if(n===2){
        this.spawn("squad","north",-283,ground(-283,-222)+3,-222,1,true);
        this.spawn("transport","north",-380,4,-460,1,true);
        this.spawn("bomber","north",-487,128,-405,1,true);
        this.spawn("squad","east",392,ground(392,89)+3,89,-1,true);
        this.spawn("transport","east",660,4,170,-1,true,"raider");
        this.spawn("fighter","east",543,135,-125,-1,true);
        this.transmit("岛防指挥部","北岬和东湾同时告急。守住的每处阵地都送来了补给，请立即分配增援。",8);
      }else{
        for(const t of s.sectors){
          const dx=t.x<0?-1:1,dz=t.z<0?-1:1;
          const x=t.x+dx*62,z=t.z+dz*80;
          this.spawn("squad",t.id,x,ground(x,z)+3,z,0,true);
          this.spawn("bomber",t.id,t.x+dx*260,120,t.z+dz*176,0,true);
        }
        this.spawn("transport","east",675,4,-120,0,true,"raider");
        this.spawn("transport","south",-320,4,610,0,true,"raider");
        this.transmit("岛防指挥部","三处阵地同时出现敌情。这是最后一轮，守住两处就能等到援军接防。",9);
      }
      this.updateStormStatus();
    }
    updateStormStatus() {
      const s=this.state,active=s.sectors.filter(t=>!t.lost).length;
      s.secondaryStatus="守住阵地 "+active+" / 3  ·  最低 2 处";
    }
    wingStation() {
      const s=this.state,p=s.player,sin=Math.sin(p.yaw),cos=Math.cos(p.yaw);
      const x=p.x+cos*21+sin*24,z=p.z+sin*21-cos*24;
      return {x,y:Math.max(p.y+4+Math.sin(s.elapsed*1.4)*.8,surface(x,z,8)+10),z};
    }
    formWingman() {
      const s=this.state,w=s.wingman||{};
      s.wingman=Object.assign(w,{id:"wing-two",type:"wingman",name:"云隼二号",...this.wingStation(),
        yaw:s.player.yaw,pitch:s.player.pitch,roll:s.player.roll,order:"form",sectorId:null,targetId:null,
        orderCooldown:0,orderTime:0,fireClock:0,shots:w.shots||0,kills:w.kills||0});
      airClearance(w,pose(w));this.oldPlayer=pose(s.player);
    }
    wingReport(text) {
      this.event("wingman",text);this.transmit("云隼二号",text,4.4);
    }
    recallWingman(message) {
      const w=this.state.wingman;
      Object.assign(w,{order:"form",sectorId:null,targetId:null,orderTime:0});
      if(message)this.wingReport(message);
    }
    orderWingman(order,sectorId) {
      const s=this.state,w=s.wingman;
      if(!w||!["command","playing"].includes(s.mode))return {ok:false,message:"僚机尚未进入任务空域。"};
      if(!["form","engage","cover"].includes(order))return {ok:false,message:"请选择编队、协攻或掩护。"};
      if(order==="form"){
        if(w.order==="form")return {ok:true,message:"云隼二号正在编队。"};
        this.recallWingman("收到，返回长机右翼。");return {ok:true,message:"已召回僚机"};
      }
      if(w.orderCooldown>0)return {ok:false,message:"二号正在执行转向，"+Math.ceil(w.orderCooldown)+" 秒后可重新派遣。"};
      let message;
      if(order==="engage"){
        const target=s.enemies.find(e=>!e.dead&&e.id===s.targetId);
        if(!target)return {ok:false,message:"请先选择一个敌方目标。"};
        Object.assign(w,{order,targetId:target.id,sectorId:null,orderTime:12,orderCooldown:6,fireClock:0.4});
        message="收到，协攻"+target.name+"，稍后归队。";
      }else{
        const sector=sectorId?s.sectors.find(t=>t.id===sectorId):
          s.sectors.filter(t=>!t.lost).sort((a,b)=>horizontal(s.player,a)-horizontal(s.player,b))[0];
        if(!sector||sector.lost)return {ok:false,message:"请选择仍由我方控制的阵地。"};
        if(w.order==="cover"&&w.sectorId===sector.id)return {ok:true,message:"云隼二号已在掩护"+sector.name+"。"};
        Object.assign(w,{order,targetId:null,sectorId:sector.id,orderTime:0,orderCooldown:5,fireClock:0.8});
        message="收到，前往"+sector.name+"上空掩护守军。";
      }
      this.wingReport(message);return {ok:true,message};
    }
    flyWingman(dt) {
      const s=this.state,w=s.wingman,p=s.player;
      if(!w)return;
      const old=pose(w);
      w.fireClock=Math.max(0,w.fireClock-dt);w.orderCooldown=Math.max(0,w.orderCooldown-dt);
      let target=null,waypoint;
      if(w.order==="engage"){
        w.orderTime=Math.max(0,w.orderTime-dt);
        target=s.enemies.find(e=>!e.dead&&e.id===w.targetId);
        if(!target||!w.orderTime){
          this.recallWingman(target?"协攻窗口结束，返回编队。":"目标已清除，我回到你右侧。");target=null;
        }else{
          waypoint={x:target.x+Math.cos(target.yaw)*50,y:Math.max(60,target.y+19),z:target.z+Math.sin(target.yaw)*50};
        }
      }else if(w.order==="cover"){
        const post=this.sector(w.sectorId);
        if(post.lost){
          this.recallWingman("阵地已经失守，二号返回编队。");
        }else{
          const t=s.elapsed*0.53;
          waypoint={x:post.x+Math.cos(t)*130,y:113+Math.sin(t)*11,z:post.z+Math.sin(t)*130};
          target=s.enemies.filter(e=>!e.dead&&e.sectorId===post.id&&horizontal(post,e)<415)
            .sort((a,b)=>distance(w,a)-distance(w,b))[0];
          w.targetId=target?.id??null;
        }
      }
      if(w.order==="form"){
        waypoint=this.wingStation();
        // The formation moves with the leader while its local error closes smoothly.
        const v=unitVector(p.yaw,p.pitch);
        w.x+=v.x*p.speed*dt;w.y+=v.y*p.speed*dt;w.z+=v.z*p.speed*dt;
      }
      const dx=waypoint.x-w.x,dy=waypoint.y-w.y,dz=waypoint.z-w.z;
      const len=Math.max(0.01,Math.hypot(dx,dy,dz));
      const step=Math.min(1-Math.exp(-dt*(w.order==="form"?3.8:1.85)),dt*(w.order==="form"?245:199)/len);
      w.x+=dx*step;w.y+=dy*step;w.z+=dz*step;
      const wanted=w.order==="form"?p.yaw:Math.atan2(dx,-dz);
      const delta=angleDiff(wanted,w.yaw);
      w.yaw=angleDiff(w.yaw+clamp(delta,-2.8*dt,2.8*dt),0);
      w.pitch=approach(w.pitch,w.order==="form"?p.pitch:clamp(Math.atan2(dy,Math.hypot(dx,dz)),-0.44,0.44),dt*1.7);
      w.roll=approach(w.roll,w.order==="form"?p.roll:clamp(-delta*0.68,-0.75,0.75),dt*3);
      separateAircraft(w,old,p,this.oldPlayer||p,dt);
      airClearance(w,old);
      if(target&&w.fireClock<=0&&distance(w,target)<430){
        const attack=w.order==="engage";
        this.projectile("friendly",w.x,w.y-1,w.z,bearing(w,target),elevation(w,target),345,2.1,
          {damage:attack?10:6,targetId:target.id,source:"wingman"});
        w.fireClock=attack?1.75:3.7;w.shots++;
      }
    }
    updateConvoy(dt) {
      const s=this.state,ship=s.allies[0];
      if(!ship)return;
      const pier=this.sector("east");
      const path=[{x:900,z:650},{x:717,z:370},{x:560,z:190},{x:437,z:100}];
      const span={rookie:315,standard:245,ace:190}[s.difficulty]||245;
      ship.guideRadius=span;
      ship.guiding=!ship.arrived&&horizontal(s.player,ship)<=span&&s.player.y<185;
      ship.guidedTime??=0;
      if(ship.guiding){
        const previous=Math.floor(ship.guidedTime/5);
        ship.guidedTime+=dt;
        if(Math.floor(ship.guidedTime/5)>previous){
          s.score+=180;
          ship.hp=Math.min(ship.maxHp,ship.hp+8);
          this.event("point");
          this.tell("伴飞引航　+180 分　青潮号已抢修","success",2);
        }
      }
      const block=s.enemies.some(e=>!e.dead&&e.role==="raider"&&horizontal(ship,e)<370);
      if(!ship.arrived){
        const target=path[ship.leg];
        const d=horizontal(ship,target),travel=Math.min(d,dt*(block?6:21)*(ship.guiding?1.5:1));
        if(d>0.01){ship.yaw=bearing(ship,target);ship.x+=(target.x-ship.x)*travel/d;ship.z+=(target.z-ship.z)*travel/d;}
        if(d<=travel+0.5){
          ship.leg++;
          if(ship.leg>=path.length){ship.arrived=true;this.transmit("青潮号","我们已抵达东湾，正在卸载，请继续保护岸上阵地。",5);}
        }
        if(s.phase===3){
          s.convoyRaidClock=(s.convoyRaidClock??9)-dt;
          if(s.convoyRaidClock<=0){
            s.convoyRaidClock=12;
            const x=ship.x+200*(this.random()>0.5?1:-1),z=ship.z-210;
            const raid=this.spawn("bomber","east",x,115,z,bearing({x,z},ship),false,"raiderAir");
            raid.structureClock=1.2;
            this.transmit("青潮号","进港航线上空又发现敌机，请保护我们走完最后一段。",5);
          }
        }
      }
      if(pier.units.repair&&!pier.lost&&horizontal(ship,pier)<480){
        ship.hp=Math.min(ship.maxHp,ship.hp+dt*1.1*pier.units.repair);
      }
      const pct=Math.round(ship.hp/ship.maxHp*100);
      const status=ship.arrived?"已靠港":ship.guiding?"引航加速 ×1.5":block?"航道受阻":"驶向东湾";
      s.secondaryStatus="青潮号 "+pct+"%  ·  "+status;
      if(ship.hp<=0)this.finish(false,"青潮号失去航行能力，护航任务失败。");
      else if(pier.lost)this.finish(false,"东湾码头失守，补给船无法卸载。");
    }
    spawn(type,sectorId,x,y,z,yaw,primary,role="") {
      const s=this.state,id=s.nextId++,def=types[type],sector=this.sector(sectorId);
      const maxHp=Math.round(def.hp*this.tuning.health);
      const e={id,type,name:role==="raider"?"武装巡逻艇":def.name,role,x,y,z,yaw,pitch:0,roll:0,hp:maxHp,maxHp,sectorId:sector.id,
        primary,age:0,seed:this.random()*TAU,fireClock:2+this.random()*2.5,structureClock:6+this.random()*2,
        dead:false,speed:0,vx:0,vy:0,vz:0};
      s.enemies.push(e);
      if(type==="transport"||type==="flagship")moorOffshore(e);
      if(type==="fighter"||type==="bomber")airClearance(e,pose(e));
      if(type==="squad")placeSquad(e,sector);
      return e;
    }
    sector(id) {
      return this.state.sectors.find(t=>t.id===id)||this.state.sectors[0];
    }
    earn(value) {
      const s=this.state;
      s.resources=Math.min(999,Math.round(s.resources+value));
      s.credits=s.resources;
    }
    availableSlots(sector,unitType,excludeId=0) {
      const inbound=this.state.transfers.filter(order=>!order.complete&&order.id!==excludeId&&order.toId===sector.id&&order.unitType===unitType).length;
      return catalog[unitType].cap-sector.units[unitType]-inbound;
    }
    deploy(id,unitType) {
      const s=this.state,sector=s.sectors.find(t=>t.id===id),unit=catalog[unitType];
      if(!["command","playing"].includes(s.mode))return {ok:false,message:"请先进入战役。"};
      if(!sector||!unit)return {ok:false,message:"请选择有效的阵地和增援单位。"};
      if(sector.lost)return {ok:false,message:"该阵地已失守，无法继续部署。"};
      if(this.availableSlots(sector,unitType)<=0)return {ok:false,message:"该阵地的同类名额已满，在途增援也会预留名额。"};
      if(s.resources<unit.cost)return {ok:false,message:"指挥点不足，击退敌军可获得补给。"};
      this.earn(-unit.cost);sector.units[unitType]++;s.deployed++;
      const message=sector.name+"已部署"+unit.name;
      this.event("deploy",message);this.tell(message,"success");
      return {ok:true,message};
    }
    transfer(fromId,toId,unitType) {
      const s=this.state,unit=catalog[unitType];
      const from=s.sectors.find(t=>t.id===fromId),to=s.sectors.find(t=>t.id===toId);
      if(!["command","playing"].includes(s.mode))return {ok:false,message:"请先进入战役。"};
      if(!unit||!from||!to||from===to)return {ok:false,message:"请选择不同的起点和接收阵地。"};
      if(from.lost||to.lost)return {ok:false,message:"调拨线路必须连接两处友方阵地。"};
      if(from.units[unitType]<1)return {ok:false,message:"起点没有可调拨的同类单位。"};
      if(this.availableSlots(to,unitType)<=0)return {ok:false,message:"接收阵地的同类名额已满。"};
      const duration=this.travelTime(from,to);
      const id=s.nextId++;
      from.units[unitType]--;
      s.transfers.push({id,homeId:from.id,fromId:from.id,toId:to.id,unitType,
        legX:from.x,legZ:from.z,x:from.x,z:from.z,eta:duration,duration});
      const message=unit.name+"从"+from.name+"出发，增援"+to.name;
      this.event("transfer",message);this.tell(message,"success",3.2);
      return {ok:true,message};
    }
    travelTime(from,to) {
      return clamp(4.8+horizontal(from,to)/88,5,13);
    }
    advanceTransfers(dt) {
      const s=this.state;
      for(const order of s.transfers){
        if(order.complete)continue;
        let to=this.sector(order.toId);
        const type=order.unitType;
        if(to.lost){
          const viable=s.sectors.filter(t=>!t.lost&&this.availableSlots(t,type,order.id)>0);
          const diverted=viable.find(t=>t.id===order.homeId)||viable.sort((a,b)=>horizontal(order,a)-horizontal(order,b))[0];
          if(!diverted){
            const message=catalog[type].name+"未找到可接收的阵地，已撤离战区。";
            this.event("transfer",message);this.transmit("守岛营",message,5);
            order.complete=true;continue;
          }
          order.fromId=to.id;order.toId=diverted.id;order.legX=order.x;order.legZ=order.z;
          order.duration=this.travelTime(order,diverted);order.eta=order.duration;
          const message=to.name+"失守，在途"+catalog[type].name+"已改道"+diverted.name+"。";
          this.event("transfer",message);this.transmit("守岛营",message,5);
          to=diverted;
        }
        order.eta=Math.max(0,order.eta-dt);
        const progress=1-order.eta/order.duration;
        order.x=order.legX+(to.x-order.legX)*progress;
        order.z=order.legZ+(to.z-order.legZ)*progress;
        if(order.eta<=0){
          to.units[type]++;
          order.complete=true;
          const message=catalog[type].name+"已抵达"+to.name;
          this.event("transfer",message);this.tell(message,"success",3);
        }
      }
      if(s.transfers.some(order=>order.complete))s.transfers=s.transfers.filter(order=>!order.complete);
    }
    burst(x,y,z,kind,size=1) {
      const s=this.state,maxLife=(kind==="explosion"?1.18:kind==="evade"?0.7:0.34)*size;
      s.effects.push({id:s.nextId++,x,y,z,kind,life:maxLife,maxLife,size});
    }
    soundPosition(point) {
      const p=this.state.player, dist=distance(p,point);
      const right=(point.x-p.x)*Math.cos(p.yaw)+(point.z-p.z)*Math.sin(p.yaw);
      return {distance:dist,side:clamp(right/Math.max(1,dist),-1,1)};
    }
    hurtEnemy(e,damage,source) {
      if(!e||e.dead)return;
      const s=this.state;
      if(source==="gun")s.gunHits++;
      if(e.type==="flagship"&&s.front){
        const escorted=s.enemies.some(v=>v.escort&&v.leader&&!v.dead);
        if(escorted)damage*=.65;
      }else if(e.type==="flagship"){
        const escorts=s.enemies.filter(other=>other.type==="fighter"&&!other.dead).length;
        damage*=escorts>=2?0.34:escorts===1?0.63:1;
        if(e.hp>e.maxHp*0.56&&e.hp-damage<=e.maxHp*0.56){
          const sector=s.sectors.find(t=>!t.lost&&t.id==="east")||s.sectors.find(t=>!t.lost);
          if(sector){
            this.spawn("transport",sector.id,sector.x+240,4,sector.z+100,-1.9,false);
            this.transmit("守岛营",sector.name+"发现指挥舰增派的最后一艘登陆艇，岸防单位准备接战。",6);
          }
        }
      }
      e.hp=clamp(e.hp-damage,0,e.maxHp);
      const audioPosition={...this.soundPosition(e),source};
      if(e.hp>0){
        if(source!=="missile")this.burst(e.x,e.y,e.z,"hit",0.65);
        if(source!=="defense")this.event("hit","",audioPosition);
        return;
      }
      e.dead=true;
      this.burst(e.x,e.y,e.z,"explosion",e.type==="flagship"?2.8:1);
      if(!s.front&&e.primary)s.phaseProgress=Math.min(s.phaseGoal,s.phaseProgress+1);
      s.kills++;
      if(e.type==="fighter"||e.type==="bomber")s.airKills++;
      else s.groundKills++;
      if(source!=="defense")s.sortieKills++;
      const reward=types[e.type].reward;
      const points=Math.round(reward*this.tuning.earn*(s.front ? .44 : s.operationId==="storm"?0.48:1));
      this.earn(points);
      s.score+=reward*(source==="defense"?8:12);
      if(source==="wingman")s.wingman.kills++;
      this.event("kill",e.name,audioPosition); this.tell((source==="defense"?"守军击退":source==="wingman"?"僚机击破":"击破")+" · "+e.name+"  +"+points,"success",2.3);
      if(s.targetId===e.id){s.targetId=null;s.lock=0;s.manualTarget=0;}
      if(s.operationId==="main"&&s.phase===3&&e.type==="fighter"&&s.enemies.every(other=>other.dead||other.type!=="fighter")){
        this.transmit("预警台","护航编队已清除，敌指挥舰失去防护。",6);
      }
      if(s.front)root.SkyFront.down(this,e,source);
      else if(e.type==="flagship")this.finish(true,"敌指挥舰退出战斗，七国舰队撤离岬湾岛。");
    }
    hurtPlayer(damage) {
      const s=this.state,p=s.player;
      if(p.invulnerable>0||s.freeFlight||s.mode!=="playing")return;
      p.hp=Math.max(0,p.hp-damage);
      s.clockSinceDamage=0;
      this.event("hurt");
      if(p.hp<=0)this.finish(false,"云隼一号脱离战斗，空中防线失守。");
      else if(p.hp<=30&&s.warningClock<=0){
        s.warningClock=9;
        this.transmit("塔台","机体损伤严重。飞向友方工程队上空可进行抢修。");
      }
    }
    hurtSector(sector,damage) {
      if(!sector||sector.lost||this.state.freeFlight)return;
      const s=this.state;
      const previous=sector.hp;
      sector.hp=Math.max(0,sector.hp-damage*this.tuning.structure);
      if(sector.hp<=0){
        sector.lost=true;
        this.transmit("守岛营",sector.name+"失守，余部转移。",6);
        this.tell(sector.name+"失守","danger",4);
        this.burst(sector.x,ground(sector.x,sector.z)+8,sector.z,"explosion",1.4);
        if(s.operationId==="storm"&&s.sectors.filter(t=>!t.lost).length<2)this.finish(false,"两处阵地失守，守军被迫撤离。");
        else if(s.sectors.every(t=>t.lost))this.finish(false,"岛上三处阵地均已失守。");
      } else if(previous>=45&&sector.hp<45)this.transmit("守岛营",sector.name+"结构受损，申请工程队支援。",5);
    }
    finish(won,reason) {
      const s=this.state;
      if(s.mode!=="playing")return;
      s.mode=won?"won":"lost";s.resultReason=reason;s.player.boost=false;
      if(won){
        s.islandHP=Math.round(s.sectors.reduce((total,v)=>total+v.hp,0)/3);
        s.score+=Math.round(s.sectors.reduce((v,t)=>v+t.hp,0)*4+s.player.hp*3);
        if(s.front)root.SkyFront.save(null);
        else{if(!s.freeFlight)this.finishLeg();this.clearCheckpoint();}
      }
      this.event(won?"victory":"defeat",reason);
    }
    update(dt,input={}) {
      const s=this.state;
      if(s.mode!=="playing"||!Number.isFinite(dt)||dt<=0)return s;
      let left=Math.min(dt,0.24);
      while(left>1e-6&&s.mode==="playing"){
        const step=Math.min(left,1/45);
        this.step(step,input);left-=step;
      }
      return s;
    }
    updateRescue(dt){
      const s=this.state,p=s.player;
      if(s.freeFlight||s.mode!=="playing")return;
      if(!s.rescue&&s.lastRescuePhase!==s.phase&&s.phaseTime>(s.front?7:s.phase===1?.42:3)){
        const spots=[
          [-190,388,"南湾"],[589,235,"东礁"],[-345,-438,"北岬"],
          [717,653,"外港"],[-318,401,"西滩"],[193,-550,"北湾"]
        ];
        const offset=s.operationId==="relief"?3:s.operationId==="storm"?4:0;
        const [x,z,name]=spots[(offset+s.phase-1)%spots.length];
        s.lastRescuePhase=s.phase;
        s.rescue={x,z,name,life:32,active:true};
        if(!s.notice)this.tell(name+"求救　飞越橙色烟柱可呼叫救援","info",3.8);
        this.event("beacon",name);
      }
      const call=s.rescue;
      if(!call)return;
      call.life-=dt;
      if(call.life<=0){
        if(call.active)s.missedRescues++;
        s.rescue=null;return;
      }
      if(!call.active||p.y>136||horizontal(call,p)>108)return;
      call.active=false;call.life=5;
      s.rescued++;s.rescuePoints+=28;s.score+=450;this.earn(28);
      const ship=s.allies.find(a=>a.type==="convoy"&&a.hp>0);
      const damaged=s.sectors.filter(v=>!v.lost).sort((a,b)=>a.hp-b.hp)[0];
      if(ship)ship.hp=Math.min(ship.maxHp,ship.hp+25);
      else if(damaged)damaged.hp=Math.min(100,damaged.hp+20);
      this.transmit("海上救援队",call.name+"坐标已收到，救援艇正在接人。获得 28 指挥点。",4.2);
      this.event("rescue",call.name);
    }
    step(dt,input) {
      const s=this.state;
      if(s.race){root.SkyRush.step(this,dt,input);return;}
      s.elapsed+=dt;s.phaseTime+=dt;s.warningClock=Math.max(0,s.warningClock-dt);s.clockSinceDamage+=dt;
      if(s.notice&&(s.notice.time-=dt)<=0)s.notice=null;
      if(s.radio&&(s.radio.time-=dt)<=0)s.radio=null;
      if(s.survey){
        this.fly(dt,input);
        s.effects=s.effects.filter(e=>(e.life-=dt)>0);
        return;
      }
      if(s.front)root.SkyFront.before(this,dt,input,(a,old)=>{
        separateAircraft(a,old,s.player,this.oldPlayer||s.player,dt);airClearance(a,old);
      });
      while(s.scheduled.length&&s.scheduled[0][0]<=s.phaseTime){
        const next=s.scheduled.shift();
        this.spawn(...next.slice(1));
        const destination=this.sector(next[2]).name;
        this.transmit("预警台",next[1]==="transport"?destination+"外海发现新一批登陆艇。":"发现新增航迹，正在逼近"+destination+"。",4);
      }
      this.fly(dt,input);
      if(s.mode!=="playing")return;
      this.updateRescue(dt);
      this.advanceTransfers(dt);
      if(s.operationId==="relief")this.updateConvoy(dt);
      if(s.operationId==="storm")this.updateStormStatus();
      this.moveEnemies(dt);
      this.acquire(dt,input);
      this.weapons(dt,input);
      this.flyWingman(dt);
      this.defense(dt);
      this.moveShots(dt);
      s.enemies=s.enemies.filter(e=>!e.dead);
      s.effects=s.effects.filter(e=>(e.life-=dt)>0);
      s.islandHP=Math.round(s.sectors.reduce((total,t)=>total+t.hp,0)/3);
      s.economyClock+=dt;
      if(s.economyClock>=6){
        s.economyClock-=6;
        const income=s.operationId==="storm"?1:Math.round(s.sectors.filter(t=>!t.lost).length*this.tuning.earn);
        this.earn(Math.max(1,income));
      }
      if(s.front)root.SkyFront.after(this,dt);
      else if(s.freeFlight){
        if(s.enemies.length<2){
          const p=s.player,u=unitVector(p.yaw,0);
          this.spawn("fighter","south",p.x+u.x*430,clamp(p.y+20,80,250),p.z+u.z*430,p.yaw,false);
        }
      }else if(s.phase<3&&s.phaseProgress>=s.phaseGoal&&s.mode==="playing"){
        s.phaseDelay+=dt;
        if(s.phaseDelay>3.6)this.beginPhase(s.phase+1);
      }else if(s.phase===3&&s.phaseProgress>=s.phaseGoal&&s.mode==="playing"){
        if(s.operationId==="storm")this.finish(true,"增援编队抵达。岛上防线坚持到了天明。");
        if(s.operationId==="relief"&&s.allies[0]?.arrived)this.finish(true,"青潮号靠港，补给物资已安全交接。");
      }
    }
    fly(dt,input) {
      const s=this.state,p=s.player;
      const old=this.oldPlayer=pose(p);
      const turn=clamp(Number(input.turn)||0,-1,1),pitch=clamp(Number(input.pitch)||0,-1,1);
      p.invulnerable=Math.max(0,p.invulnerable-dt);p.evadeCooldown=Math.max(0,p.evadeCooldown-dt);
      if(input.evade&&p.evadeCooldown<=0&&p.energy>=20){
        p.evadeTime=0.72;p.evadeCooldown=4.8;p.evadeDir=turn<0?-1:1;
        p.invulnerable=1.25;p.energy-=20;
        this.event("evade");this.burst(p.x,p.y,p.z,"evade");
      }
      if(p.energy<1)p.lowEnergy=true;
      if(!input.boost||p.energy>35)p.lowEnergy=false;
      const throttleAxis=clamp(Number(input.throttle)||0,-1,1);
      p.throttle=clamp(p.throttle+throttleAxis*dt*0.31,0,1);
      p.braking=!!input.brake;
      p.boost=!!input.boost&&!p.braking&&!p.lowEnergy&&p.energy>0;
      p.energy=clamp(p.energy+dt*(p.boost?-24:14),0,100);
      const cruise=p.throttle<=0.58?70+p.throttle*50:99+(p.throttle-0.58)*39/0.42;
      const desiredSpeed=p.boost?190:p.braking?Math.min(65,cruise*0.66):cruise;
      p.speed=approach(p.speed,desiredSpeed,dt*(p.boost?88:p.braking?77:47));
      const handling=clamp(1.58-(p.speed-99)*0.0063,0.98,1.88);
      p.turnRate=approach(p.turnRate,turn*handling,dt*5.9);
      p.pitchRate=approach(p.pitchRate,pitch*0.85,dt*4.9);
      p.yaw+=p.turnRate*dt;p.pitch=clamp(p.pitch+p.pitchRate*dt,-0.93,0.95);
      if(!pitch)p.pitch*=Math.exp(-dt*0.48);
      const radius=Math.hypot(p.x,p.z);
      const boundary=s.freeFlight?2700:2230;
      if(radius>boundary){
        const returnYaw=Math.atan2(-p.x,p.z);
        p.yaw+=clamp(angleDiff(returnYaw,p.yaw),-2.5*dt,2.5*dt)*clamp((radius-boundary)/320,0,1);
        if(!s.notice&&radius>boundary+80)this.tell("接近空域边缘 · 正在引导返航","info",3);
      }
      // Bank follows the turn the aircraft is actually making through a reversal.
      const normalBank=-clamp(p.turnRate/handling,-1,1)*(p.boost?0.94:0.78);
      if(p.evadeTime>0){
        p.evadeTime=Math.max(0,p.evadeTime-dt);
        p.roll=normalBank - p.evadeDir*TAU*(1-p.evadeTime/0.72);
        if(!p.evadeTime)p.roll=normalBank;
      }else p.roll+=(normalBank-p.roll)*(-Math.expm1(-dt*8.5));
      p.yaw=angleDiff(p.yaw,0);
      const u=unitVector(p.yaw,p.pitch);
      p.x+=p.speed*u.x*dt;p.z+=p.speed*u.z*dt;p.y+=p.speed*u.y*dt;
      p.contactClock=Math.max(0,p.contactClock-dt);
      const floor=ground(p.x,p.z)+15;
      if(p.y<floor){
        if(p.pitch<-0.43&&!p.contactClock){
          this.hurtPlayer(9);p.contactClock=3;this.tell("高度过低 · 辅助拉起","danger",2);
        }
        p.y=floor;p.pitch=approach(p.pitch,0.11,dt*3.6);p.pitchRate=Math.max(0,p.pitchRate);
      }
      const ships=[...s.allies,...s.enemies.filter(e=>e.type==="transport"||e.type==="flagship")];
      if(airClearance(p,old,ships)){
        if(!p.contactClock){this.hurtPlayer(8);p.contactClock=2.8;this.tell("机体近地接触 · 辅助避障","danger",2);}
      }
      if(p.y>480){p.y=480;p.pitch=Math.min(0,p.pitch);}
    }
    chooseLiveSector(e) {
      let sector=this.sector(e.sectorId);
      if(!sector.lost)return sector;
      sector=this.state.sectors.filter(t=>!t.lost).sort((a,b)=>horizontal(a,e)-horizontal(b,e))[0]||sector;
      e.sectorId=sector.id;return sector;
    }
    moveEnemies(dt) {
      const s=this.state,p=s.player;
      // Snapshot because a transport may turn into its landing squad during this pass.
      for(const e of s.enemies.slice()){
        if(e.dead)continue;
        e.age+=dt;e.fireClock-=dt;e.structureClock-=dt;
        const ox=e.x,oy=e.y,oz=e.z;
        const sector=this.chooseLiveSector(e);
        if(e.type==="fighter"||e.type==="bomber"){
          const old=pose(e);
          const fighter=e.type==="fighter", orbit=fighter?240:310;
          const focus=e.role==="raiderAir"&&s.allies[0]?s.allies[0]:sector;
          const ox=focus.x+Math.cos(e.seed)*85, oz=focus.z+Math.sin(e.seed)*80;
          let aimX=ox+Math.sin(e.age*(fighter?0.21:0.12)+e.seed)*orbit;
          let aimZ=oz+Math.cos(e.age*(fighter?0.21:0.12)+e.seed)*orbit;
          const firstPass=s.phase===1&&e.age<4.2&&e.z>90;
          if(firstPass){aimX=e.x+Math.sin(e.yaw)*80;aimZ=e.z-Math.cos(e.yaw)*80;}
          const front=s.front?root.SkyFront.airOrders(e,sector,p,s):null;
          if(e.dead)continue;
          const yawGoal=front?.heading??Math.atan2(aimX-e.x,e.z-aimZ);
          const change=clamp(angleDiff(yawGoal,e.yaw),-(fighter?1.05:0.75)*dt,(fighter?1.05:0.75)*dt);
          e.yaw+=change;e.roll=approach(e.roll,clamp(-change/dt*0.58,-0.78,0.78),dt*2.5);
          e.speed=front?.speed??(fighter?65:49);
          e.x+=Math.sin(e.yaw)*e.speed*dt;e.z-=Math.cos(e.yaw)*e.speed*dt;
          const groundAhead=surface(e.x+Math.sin(e.yaw)*e.speed*.42,e.z-Math.cos(e.yaw)*e.speed*.42,fighter?7:12);
          const desired=Math.max(front?.height??((fighter?141:112)+Math.sin(e.age*.25+e.seed)*(fighter?22:13)),groundAhead+15);
          e.y=approach(e.y,desired,dt*(e.y<groundAhead+12?40:10));
          const met=separateAircraft(e,old,p,this.oldPlayer||p,dt);
          if(met&&!p.contactClock){this.hurtPlayer(6);p.contactClock=2;}
          airClearance(e,old);
          if(!s.freeFlight&&!e.withdrawing&&!s.front?.nextShot&&e.fireClock<=0&&distance(e,p)<(fighter?465:315)){
            this.hostileShot(e,clamp(p.speed*0.009,0,1));e.fireClock=(fighter?5.0:7.0)+this.random()*2;
            if(s.front)s.front.nextShot=1.9;
          }
          if(e.role==="raiderAir"&&e.structureClock<=0&&horizontal(e,focus)<475){
            this.convoyShot(e,focus,fighter?4:9);e.structureClock=fighter?8:5.7;
          }else if(!e.withdrawing&&e.role!=="raiderAir"&&e.structureClock<=0&&horizontal(e,sector)<380&&!s.freeFlight){
            this.sectorShot(e,sector,(fighter?2.4:6.0)*(s.front ? .72 : 1));
            e.structureClock=fighter?8:6.2;
          }
        } else if(e.role==="raider"){
          const ship=s.allies[0],focus=ship||sector;
          const angle=e.age*0.042+e.seed,orbit=ship?140:231;
          const waypoint={x:focus.x+Math.cos(angle)*orbit,z:focus.z+Math.sin(angle)*orbit};
          if(!ship){waypoint.x=sector.x*1.62;waypoint.z=sector.z*1.75;}
          e.speed=12;
          if(horizontal(e,waypoint)>3)steerBoat(e,waypoint,dt);
          if(e.structureClock<=0&&horizontal(e,focus)<550){
            if(ship)this.convoyShot(e,ship,8);else this.sectorShot(e,sector,8.4);
            e.structureClock=5.4;
          }
        } else if(e.type==="transport"){
          e.yaw=bearing(e,sector);e.speed=14.5;
          const island=root.SkyIsland;
          const nx=e.x+Math.sin(e.yaw)*e.speed*dt,nz=e.z-Math.cos(e.yaw)*e.speed*dt;
          const reachedBeach=island?!clearWater(nx,nz,e.yaw):horizontal(e,sector)<=91;
          if(reachedBeach){
            e.dead=true;
            const land=island?island.shorePoint(Math.atan2(e.z/344,e.x/515),.985):e;
            const squad=this.spawn("squad",sector.id,land.x,ground(land.x,land.z)+3,land.z,e.yaw,e.primary);
            if(s.front)Object.assign(squad,{coalition:e.coalition,leader:e.leader,frontWave:e.frontWave,
              name:s.front.groups[e.coalition].name+'·登陆分队'});
            this.transmit("守岛营",sector.name+"发现敌方登陆分队，步兵开始接战。",5);
          } else{e.x=nx;e.z=nz;}
        } else if(e.type==="squad"){
          e.yaw=bearing(e,sector);e.speed=3.5;
          const range=horizontal(e,sector);
          if(range>24||(e.obscured&&range>10))walkSquad(e,sector,dt);
          if(e.structureClock<=0){
            const from={x:e.x,y:e.y+4,z:e.z},aim={x:sector.x,y:ground(sector.x,sector.z)+5,z:sector.z};
            const wall=worldSweep(from,aim,.05);
            e.obscured=wall!==null&&horizontal(pointAt(from,aim,wall),sector)>10;
            this.sectorShot(e,sector,8.3);e.structureClock=3.4;
          }
        } else {
          const t=e.age*0.025;
          const tx=720+Math.cos(t)*158,tz=-140-Math.sin(t)*325;
          e.speed=8;steerBoat(e,{x:tx,z:tz},dt);
          if(e.structureClock<=0){
            const live=s.sectors.filter(t=>!t.lost);
            const targeted=live[Math.floor(e.age/5.8)%Math.max(1,live.length)]||sector;
            this.sectorShot(e,targeted,10);e.structureClock=5.8;
          }
          if(e.fireClock<=0&&distance(e,p)<730){this.hostileShot(e,0.85);e.fireClock=4.4;}
        }
        e.vx=(e.x-ox)/dt;e.vy=(e.y-oy)/dt;e.vz=(e.z-oz)/dt;
      }
    }
    projectile(kind,x,y,z,yaw,pitch,speed,life,extra={}) {
      const s=this.state;
      const shot={id:s.nextId++,kind,x,y,z,yaw,pitch,speed,life,...extra};
      s.projectiles.push(shot);return shot;
    }
    playerShot(kind,yaw,pitch,speed,life,data) {
      const s=this.state,p=s.player,missile=kind==="missile",side=missile?p.nextMissileSide:-1;
      const origin=missile?mountPosition(p,side*4.22,-0.77,-0.5):mountPosition(p,-1.45,0.05,-5.50);
      const shot=this.projectile(kind,origin.x,origin.y,origin.z,yaw,pitch,speed,life,{
        ...data,age:0,launchSide:side,originX:origin.x,originY:origin.y,originZ:origin.z,
        weaponOwner:"player",roll:p.roll
      });
      const duration=missile?.52:.075;
      s.effects.push({id:s.nextId++,kind:missile?"launch":"muzzle",...origin,yaw:p.yaw,pitch:p.pitch,
        roll:p.roll,side,life:duration,maxLife:duration,size:1,projectileId:shot.id,igniteAt:shot.igniteAt});
      this.event(kind,"",{side,projectileId:shot.id,igniteAt:shot.igniteAt});
      return shot;
    }
    hostileShot(e,lead) {
      const p=this.state.player;
      const u=unitVector(p.yaw,p.pitch),t=clamp(distance(e,p)/280,0,1.45)*lead;
      const aim={x:p.x+u.x*p.speed*t,y:p.y+u.y*p.speed*t,z:p.z+u.z*p.speed*t};
      this.projectile("hostile",e.x,e.y+5,e.z,bearing(e,aim),elevation(e,aim),245,3.2,
        {damage:(e.type==="flagship"?11:8)*this.tuning.fire});
      this.event("hostile");
    }
    sectorShot(e,sector,damage) {
      const point={x:sector.x,y:ground(sector.x,sector.z)+5,z:sector.z};
      this.projectile("hostile",e.x,e.y+4,e.z,bearing(e,point),elevation(e,point),190,8,
        {sectorId:sector.id,damage});
      if(this.state.front)this.event("frontVolley","",{...this.soundPosition(e),heavy:e.type==="flagship"||e.type==="transport"});
    }
    convoyShot(e,ship,damage) {
      const dist=horizontal(e,ship),lead=ship.arrived?0:Math.min(28,dist/265*15);
      const aim={x:ship.x+Math.sin(ship.yaw)*lead,y:ship.y+3,z:ship.z-Math.cos(ship.yaw)*lead};
      this.projectile("hostile",e.x,e.y+4,e.z,bearing(e,aim),elevation(e,aim),265,4.1,
        {allyId:ship.id,damage:damage*this.tuning.structure});
    }
    acquire(dt,input) {
      const s=this.state,p=s.player,alive=s.enemies.filter(e=>!e.dead);
      const items=s.front?root.SkyFront.filter(s,alive):alive;
      const metric=e=>{
        const dy=Math.abs(angleDiff(bearing(p,e),p.yaw)),dp=Math.abs(elevation(p,e)-p.pitch);
        return dy+dp*0.64+distance(p,e)/1900+(e.primary?-0.20:0)+(s.front&&e.type==="flagship"?-.4:0);
      };
      items.sort((a,b)=>metric(a)-metric(b));
      let selected=items.find(e=>e.id===s.targetId),old=s.targetId;
      s.manualTarget=Math.max(0,s.manualTarget-dt);
      if(input.cycle&&!s.cycleHeld&&items.length){
        const order=s.front?items:items.slice().sort((a,b)=>a.id-b.id);
        selected=order[(order.findIndex(e=>e.id===s.targetId)+1)%order.length];s.manualTarget=5.5;
      }else if(!selected||(!s.manualTarget&&items[0]&&metric(selected)-metric(items[0])>0.53)){
        selected=items[0];
      }
      s.cycleHeld=!!input.cycle;s.targetId=selected?.id??null;
      if(old!==s.targetId)s.lock=0;
      if(!selected){s.lock=0;return;}
      const dy=angleDiff(bearing(p,selected),p.yaw),dp=elevation(p,selected)-p.pitch;
      const angle=Math.hypot(dy,dp);
      const inCone=distance(p,selected)<1120&&angle<(s.difficulty==="rookie"?0.72:0.60);
      const prev=s.lock;
      s.lock=clamp(s.lock+(inCone?1.55:-1.25)*dt,0,1);
      if(s.lock>=1&&prev<1)this.event("lock");
    }
    weapons(dt,input) {
      const s=this.state,p=s.player,target=s.enemies.find(e=>e.id===s.targetId&&!e.dead);
      p.gunTimer=Math.max(0,p.gunTimer-dt);p.missileCooldown=Math.max(0,p.missileCooldown-dt);
      if(p.missiles<6){
        if(p.missileReload<=0)p.missileReload=9.5;
        p.missileReload-=dt;
        if(p.missileReload<=0){p.missiles++;p.missileReload=p.missiles<6?9.5:0;}
      }
      p.heat=Math.max(0,p.heat-dt*(input.gun&&!p.overheated?5:28));
      if(p.overheated&&p.heat<32)p.overheated=false;
      if(input.gun&&!p.overheated&&!p.gunTimer){
        let yaw=p.yaw,pitch=p.pitch;
        if(target){
          const dy=angleDiff(bearing(p,target),p.yaw),dp=elevation(p,target)-p.pitch;
          if(Math.hypot(dy,dp)<(s.difficulty==="rookie"?0.30:0.23)&&distance(p,target)<690){
            const lead=distance(p,target)/720;
            const aim={x:target.x+target.vx*lead,y:target.y+target.vy*lead,z:target.z+target.vz*lead};
            yaw=bearing(p,aim);pitch=elevation(p,aim);
          }
        }
        this.playerShot("gun",yaw,pitch,720,0.91,{damage:7});
        p.gunTimer=0.092;p.heat=Math.min(100,p.heat+4.1);
        if(p.heat>=99.5){p.overheated=true;this.tell("机炮过热 · 冷却中","danger",2);}
      }
      if(input.missile&&target&&s.lock>=0.99&&p.missiles>0&&!p.missileCooldown){
        const releaseSpeed=p.speed+8;
        this.playerShot("missile",p.yaw,p.pitch,releaseSpeed,5.8,{
          damage:target.type==="flagship"?62:55,targetId:target.id,igniteAt:.15,
          releaseSpeed,releasePitch:p.pitch,releaseYaw:p.yaw
        });
        p.nextMissileSide=-p.nextMissileSide;
        p.missiles--;p.missileCooldown=1.1;s.missilesFired++;
        if(!p.missileReload)p.missileReload=9.5;
      }else if(input.missile&&!s.missileHeld){
        if(!p.missiles)this.tell("导弹正在补充 · 可使用机炮","info",1.8);
        else if(!target||s.lock<0.99)this.tell("将目标保持在机头前方，锁定后发射","info",1.8);
      }
      s.missileHeld=!!input.missile;
    }
    defense(dt) {
      const s=this.state,p=s.player;
      p.repairing=false;
      for(const t of s.sectors){
        const foes=s.enemies.filter(e=>!e.dead);
        t.threat=foes.filter(e=>e.sectorId===t.id).length;
        if(t.lost)continue;
        const units=t.units;
        t.hp=Math.min(t.maxHp,t.hp+dt*0.82*units.repair);
        if(units.repair&&horizontal(p,t)<325&&p.y<245&&p.hp<100){
          p.repairing=true;p.hp=Math.min(100,p.hp+dt*2.7*units.repair);
        }
        t.guardClock-=dt*(t.stance==='air'?1.65:t.stance==='shore'?.65:1);
        t.infantryClock-=dt*(t.stance==='shore'?1.85:t.stance==='air'?.60:1);
        if(s.front&&t.stance==='shore'&&units.infantry&&t.infantryClock<=0){
          const boat=foes.find(e=>e.type==='transport'&&e.sectorId===t.id&&horizontal(t,e)<350);
          if(boat&&this.defenseShot(t,boat,10*units.infantry))t.infantryClock=1.85;
        }
        if(units.infantry&&t.infantryClock<=0){
          const fired=foes.some(e=>e.type==="squad"&&e.sectorId===t.id&&horizontal(e,t)<220&&this.defenseShot(t,e,8*units.infantry));
          t.infantryClock=fired?1.05:.24;
        }
        if(units.guard&&t.guardClock<=0){
          const enemies=foes.filter(e=>e.type!=="squad"&&horizontal(e,t)<510)
            .sort((a,b)=>distance({x:t.x,y:20,z:t.z},a)-distance({x:t.x,y:20,z:t.z},b));
          if(s.front&&t.stance!=='balanced'){
            const sign=t.stance==='air'?1:-1;
            enemies.sort((a,b)=>sign*(Number(root.SkyFront.air(b))-Number(root.SkyFront.air(a))));
          }
          t.guardClock=enemies.some(e=>this.defenseShot(t,e,8*units.guard))?2.05:.24;
        }
      }
    }
    defenseShot(t,e,damage) {
      // A deployed team can use the clear side of its own emplacement.
      for(const [dx,dz] of [[0,0],[-7,-5],[7,-5],[-5,7],[6,7]]){
        const x=t.x+dx,z=t.z+dz,from={x,y:ground(x,z)+8,z};
        if(worldSweep(from,e,.06)!==null)continue;
        this.projectile("friendly",x,from.y,z,bearing(from,e),elevation(from,e),315,2.8,{damage,targetId:e.id});
        if(this.state.front)this.event("frontVolley","",this.soundPosition(from));
        return true;
      }
      return false;
    }
    impactEffect(shot,kind,point,surface,size) {
      const s=this.state,life=kind==="missileImpact"?.55:kind==="splash"?.75:.46;
      s.effects.push({id:s.nextId++,kind,x:point.x,y:point.y,z:point.z,size,life,maxLife:life,
        projectileId:shot.id,surface,weapon:shot.kind});
      if(shot.kind==="missile"){
        this.event("impact","",{...this.soundPosition(point),source:"missile",surface,projectileId:shot.id});
      }
    }
    moveShots(dt) {
      const s=this.state,p=s.player;
      for(const b of s.projectiles){
        if(b.life<=0)continue;
        const previousAge=b.age||0;
        b.life-=dt;b.age=previousAge+dt;
        const target=b.targetId?s.enemies.find(e=>e.id===b.targetId&&!e.dead):null;
        let turnBlend=1;
        if(b.kind==="missile"&&b.igniteAt!=null){
          if(previousAge<b.igniteAt&&b.age>=b.igniteAt){
            this.event("ignition","",{projectileId:b.id,side:b.launchSide});
          }
          const progress=clamp((b.age-b.igniteAt)/.42,0,1);
          turnBlend=progress*progress*(3-2*progress);
          b.speed=b.releaseSpeed+(305-b.releaseSpeed)*turnBlend;
          if(b.age<=b.igniteAt){
            const fall=b.age/b.igniteAt;
            b.pitch=b.releasePitch-.068*Math.cos(b.roll)*fall;
            b.yaw=b.releaseYaw+.044*Math.sin(b.roll)*fall;
          }
        }
        if(target&&(b.kind==="missile"||b.kind==="friendly")){
          const rate=b.kind==="missile"?5.8*turnBlend:9;
          b.yaw+=clamp(angleDiff(bearing(b,target),b.yaw),-rate*dt,rate*dt);
          b.pitch=approach(b.pitch,elevation(b,target),rate*dt);
        }
        const u=unitVector(b.yaw,b.pitch),stride=b.speed*dt;
        const ox=b.x,oy=b.y,oz=b.z;
        b.x+=u.x*stride;b.y+=u.y*stride;b.z+=u.z*stride;
        const start={x:ox,y:oy,z:oz},wall=worldSweep(start,b,b.kind==="missile"?.18:.045);
        const entry=(obj,r)=>{
          const dx=obj.x-ox,dy=obj.y-oy,dz=obj.z-oz,along=dx*u.x+dy*u.y+dz*u.z;
          const halfChord2=r*r-(dx*dx+dy*dy+dz*dz-along*along);
          if(halfChord2<0)return Infinity;
          const half=Math.sqrt(halfChord2);
          if(along+half<0)return Infinity;
          const t=Math.max(0,along-half)/Math.max(.001,stride);
          return t<=1?t:Infinity;
        };
        const exposed=(obj,r)=>{
          const t=entry(obj,r);
          return t<(wall??Infinity)&&worldSweep(pointAt(start,b,t),obj)===null;
        };
        if(b.kind==="hostile"){
          if(b.allyId){
            const a=s.allies.find(t=>t.id===b.allyId);
            if(a&&exposed(a,25)){
              const previous=a.hp/a.maxHp;
              a.hp=Math.max(0,a.hp-b.damage);this.burst(a.x,a.y+5,a.z,"hit");b.life=0;
              if(previous>=0.55&&a.hp/a.maxHp<0.55)this.transmit("青潮号","船体受损！请清除正在攻击我们的单位。东湾工程队可以协助维修。",6);
              if(a.hp<=0)this.finish(false,"青潮号遭到重创，补给未能送达。");
            }
          }else if(b.sectorId){
            const t=this.sector(b.sectorId),point={x:t.x,y:ground(t.x,t.z)+5,z:t.z};
            const impact=wall===null?null:pointAt(start,b,wall);
            // A hit on the designated installation's own facade counts.
            const struckBase=impact&&horizontal(impact,t)<10&&impact.y>ground(impact.x,impact.z)+.7;
            if(entry(point,15)<(wall??Infinity)||struckBase){
              this.hurtSector(t,b.damage);this.burst(point.x,point.y,point.z,"hit");b.life=0;
            }
          }else if(exposed(p,15)){this.hurtPlayer(b.damage);b.life=0;}
        }else{
          let first=wall??Infinity,enemy=null;
          const candidates=b.kind==="friendly"?(target?[target]:[]):s.enemies;
          for(const e of candidates){
            if(e.dead)continue;
            const radius=types[e.type].radius+(b.kind==="missile"?7:0);
            const t=entry(e,radius);
            if(t>=first)continue;
            // Generous arcade hit volumes must not reach through a ridge or a wall.
            if(worldSweep(pointAt(start,b,t),e)!==null)continue;
            first=t;enemy=e;
          }
          if(enemy){
            if(b.kind==="missile"){
              const kind=enemy.type==="transport"||enemy.type==="flagship"?"ship":enemy.type==="squad"?"land":"air";
              this.impactEffect(b,"missileImpact",pointAt(start,b,first),kind,1);
            }
            this.hurtEnemy(enemy,b.damage,b.source||(b.kind==="friendly"?"defense":b.kind));
            b.life=0;
          }
        }
        if(b.life>0&&wall!==null){
          const contact=pointAt(start,b,wall);
          if(b.kind==="gun"||b.kind==="missile"){
            const water=contact.y<.45&&surface(contact.x,contact.z,.05)<.40;
            this.impactEffect(b,water?"splash":"dust",contact,water?"sea":"land",b.kind==="missile"?1.4:.36);
          }else this.burst(contact.x,contact.y,contact.z,"hit",.5);
          b.life=0;
        }
      }
      s.projectiles=s.projectiles.filter(b=>b.life>0);
    }
  }
  root.SkyUnitTypes=catalog;
  root.SkyGame=SkyGame;
})();
