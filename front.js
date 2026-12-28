/* A continuous, stand-alone arcade campaign. Every contact is a normal game entity. */
(() => {
  'use strict';
  const saveKey='skyguard:seven:checkpoint:1';
  const flags=[
    ['米国','#ffb066'],['苍岛国','#86beff'],['赤叶国','#ff8084'],['雾港国','#c0a1fa'],
    ['金砂国','#e6ce75'],['白礁国','#81dccb'],['南星国','#eca1c7']
  ];
  const traits=['联合指挥','突击机群','高速截击','北线突袭','海空夹击','近岸登陆','护航舰群'];
  const waves=[
    ['海空压境','south','拦截领队，打乱七国编队。'],
    ['云隙追击','north','北岬告急，击退高空突击群。'],
    ['抢滩潮','east','拦截登陆艇，部署步兵守住岸线。'],
    ['双线夹击','south','南港告急，按 M 派双机支援。'],
    ['破浪突围','north','保住两处阵地，收复失地。'],
    ['舰队前锋','east','打散护航群，为最后反击争取时间。'],
    ['旗舰决战','east','击破东湾外海的指挥舰，守住两区。']
  ];
  const modes={auto:'智能选择',air:'空中目标',sea:'海陆目标',priority:'重点目标'};
  const air=e=>e.type==='fighter'||e.type==='bomber';
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const yaw=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z);
  const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  const coast={north:[-330,-850],east:[1030,16],south:[-168,880]};
  const names={balanced:'均衡防守',air:'对空优先',shore:'岸防优先'};
  let memory;
  function read(){
    try{
      const s=JSON.parse(memory===undefined?globalThis.localStorage?.getItem(saveKey)||'null':memory);
      return s?.operationId==='front'&&s.front?.groups?.length===7&&s.sectors?.length===3&&s.player&&
        [1,3,5,7].includes(s.front.wave)&&['rookie','standard','ace'].includes(s.difficulty)&&
        s.mode==='playing'&&Array.isArray(s.enemies)&&Array.isArray(s.front.patrols)?s:null;
    }catch{return null;}
  }
  function save(s){
    memory=s?JSON.stringify(s):null;
    try{if(memory)globalThis.localStorage?.setItem(saveKey,memory);else globalThis.localStorage?.removeItem(saveKey);}catch{}
  }
  function begin(game){
    const s=game.state;
    const groups=flags.map(([name,color],i)=>({name,color,trait:traits[i],code:'0'+(i+1),total:0,kills:0}));
    s.front={groups,wave:0,next:0,nextSector:'south',focus:'auto',comboTime:0,chain:0,bestChain:0,
      patrols:[],bursts:[],nextShot:2.7,nextSplash:.22,warning:0,lastStand:0,flagDown:false,
      officers:0,pilots:0,defenders:0,orders:0,retaken:0,perfect:0,reliefClock:38,markTime:0,markId:null};
    s.operationName='七国联合攻势';s.mode='playing';
    s.resources=s.credits={rookie:145,standard:110,ace:90}[s.difficulty];
    Object.assign(s.player,{x:-55,y:148,z:835,yaw:0,invulnerable:3});
    for(const t of s.sectors){
      Object.assign(t,{stance:'balanced',restoreCd:0,patrolCd:0});
      t.units.infantry=t.id==='north'?0:1;
      t.units.guard=t.id==='south'?0:1;
    }
    game.formWingman();
    patrol(game,s.sectors[0],true);
    patrol(game,s.sectors[1],true);
    wave(game);
    game.acquire(.01,{});
    return s;
  }
  function tag(game,e,c,leader=false){
    const group=game.state.front.groups[c];
    e.coalition=c;e.leader=leader;group.total++;
    e.name=group.name+'·'+(leader&&air(e)?'编队长机':e.name.replace('联军',''));
    e.frontWave=game.state.front.wave;
    e.primary=leader;
    if(e.type==='flagship')e.maxHp=e.hp=Math.round(358*game.tuning.health);
    return e;
  }
  function wing(game,c,sector,x,z,y,count,heading,heavy=1){
    const f=game.state.front;
    for(let i=0;i<count;i++){
      const lane=Math.ceil(i/2),cross=(i%2===0?-1:1)*lane*63;
      const behind=lane*48+(i%2)*13;
      const px=x+cross*Math.cos(heading)-behind*Math.sin(heading);
      const pz=z+cross*Math.sin(heading)+behind*Math.cos(heading);
      const e=tag(game,game.spawn(i<heavy?'bomber':'fighter',sector,px,y+lane*18,pz,heading,false),c,i===0);
      e.runIn=f.wave===1?(z>100?4.15:6.1):6.8;
      e.band=y+lane*17;e.ace=(i===1&&f.wave>1)||(c===2&&e.type==='fighter');
      e.structureClock=5.5+game.random()*4;
      e.fireClock=2+game.random()*5;
      e.breakOff=38+game.random()*12;
    }
  }
  function flotilla(game,c,sector,count,escort=false){
    const [x,z]=coast[sector];
    for(let i=0;i<count;i++){
      const spacing=(i-(count-1)*.5)*98;
      const e=game.spawn('transport',sector,x+(sector==='east'?i*44:spacing),4,
        z+(sector==='east'?spacing:i*(z>0?37:-37)),0,false,escort&&i===0?'raider':'');
      e.yaw=yaw(e,game.sector(sector));tag(game,e,c,i===0);
      e.structureClock+=i*1.3;
    }
  }
  function wave(game){
    const s=game.state,f=s.front,n=++f.wave,rec=waves[n-1];
    s.phase=n<3?1:n<6?2:3;s.phaseTime=0;s.phaseName=rec[0];s.objective=rec[2];
    s.phaseGoal=n<7?7:1;s.phaseProgress=n<7?n:0;
    f.next=n===7?0:{rookie:28,standard:25,ace:22}[s.difficulty];
    f.nextSector=waves[n]?.[1]||'';
    if(n===1){
      wing(game,0,'south',-56,310,153,4,Math.PI,0);
      wing(game,1,'north',-181,-104,175,3,Math.PI-.18,1);
      wing(game,2,'east',107,-252,215,3,Math.PI+.24,1);
      wing(game,3,'north',-725,-420,157,3,2.02,1);
      wing(game,4,'east',842,205,182,3,-1.34,1);
      flotilla(game,5,'south',3,true);flotilla(game,6,'east',3,true);flotilla(game,0,'north',3,true);
    }else if(n===2){
      wing(game,3,'north',-430,-960,188,4,2.88,2);
      wing(game,2,'north',655,-861,205,3,-2.51,0);
    }else if(n===3){
      wing(game,1,'east',942,-556,177,4,-2.24,2);
      flotilla(game,4,'east',4);flotilla(game,5,'south',2);
    }else if(n===4){
      wing(game,6,'south',-820,710,148,4,1.05);
      wing(game,0,'east',909,722,235,4,-.75,2);
      flotilla(game,2,'south',2);
    }else if(n===5){
      flotilla(game,3,'north',3);flotilla(game,6,'east',2);
      wing(game,4,'north',-773,-860,215,4,2.47,2);
    }else if(n===6){
      wing(game,5,'east',1100,-225,192,4,-1.9,1);
      wing(game,1,'south',603,907,158,4,-.76,1);
      flotilla(game,0,'south',2);
    }else{
      const ship=tag(game,game.spawn('flagship','east',957,5,-175,-1.57,true),0,true);
      f.flagId=ship.id;
      wing(game,0,'east',930,-378,147,4,-1.95,0);
      wing(game,2,'east',921,206,184,3,-1.34,0);
      for(const e of s.enemies)if(e.frontWave===7&&e.type==='fighter')e.escort=true;
      f.focus='priority';s.targetId=ship.id;s.manualTarget=5;s.lock=0;
    }
    if(n>1){
      game.earn(18);
      s.player.missiles=Math.min(6,s.player.missiles+2);s.player.hp=Math.min(100,s.player.hp+10);
    }
    for(const t of s.sectors)t.threat=s.enemies.filter(e=>!e.dead&&e.sectorId===t.id).length;
    if(n===1)game.transmit('指挥部','七国舰队已越界。云隼一号，拦截前方机群。按 M 调兵，至少守住两处阵地。',6);
    else game.transmit('预警台','第'+n+'波，'+rec[0]+'。'+(n===7?'旗舰已出现！击落护航长机可削弱防护。':rec[2]),5);
    game.event('phase',rec[0]);
    if([1,3,5,7].includes(n)&&!f.lastStand)save(s);
  }
  function patrol(game,t,opening=false){
    const s=game.state,f=s.front;
    for(const side of [-1,1]){
      const first=t.id==='north';
      const x=opening?-55+side*(first?62:141):t.x+side*52;
      const z=opening?(first?757:690):t.z+465;
      f.patrols.push({type:'wingman',id:s.nextId++,sectorId:t.id,hp:100,x,z,y:opening?(first?145:165):200,
        yaw:0,pitch:0,roll:0,life:opening?28:25,age:0,fire:1.8+side*.55,side,opening});
    }
  }
  function order(game,id,kind){
    const s=game.state,t=s.sectors.find(a=>a.id===id),f=s.front;
    const no=message=>({ok:false,message});
    if(!f||!t||!['playing','command'].includes(s.mode))return no('当前无法下达指令。');
    if(t.lost!== (kind==='reserve'))return no(t.lost?'先派预备队收复阵地。':'阵地仍在我方控制中。');
    const cost={restore:30,patrol:35,reserve:55}[kind];
    if(!cost&&!Object.hasOwn(names,kind))return no('指令无效。');
    if(s.resources<cost)return no('指挥点不足。');
    let msg;
    if(kind==='patrol'){
      if(t.patrolCd>0)return no('支援机群尚未返航。');
      t.patrolCd=35;patrol(game,t);
      msg='双机驰援，留空 25 秒';
    }else if(kind==='restore'){
      if(t.restoreCd>0||t.hp>=100)return no('暂时无需抢修，或工程队正在整备。');
      const n=Math.min(32,100-t.hp);t.hp+=n;t.restoreCd=25;
      msg='已抢修，耐久 +'+Math.round(n);
    }else if(kind==='reserve'){
      t.lost=false;t.hp=45;t.units.infantry=Math.max(1,t.units.infantry);
      f.retaken++;f.lastStand=0;
      msg='已收复，步兵归建';
    }else{
      t.stance=kind;msg='转为'+names[kind];
    }
    if(cost)game.earn(-cost);
    f.orders++;s.islandHP=Math.round(s.sectors.reduce((v,t)=>v+t.hp,0)/3);
    const message=t.name+' · '+msg;game.event('deploy',message);game.tell(message,'success',2);
    return {ok:true,message};
  }
  function cycle(game){
    const s=game.state,f=s.front;if(!f)return;
    const keys=Object.keys(modes);
    f.focus=keys[(keys.indexOf(f.focus)+1)%keys.length];
    s.manualTarget=0;s.targetId=null;s.lock=0;
    game.acquire(.01,{});game.tell('锁定偏好 · '+modes[f.focus],'info',1.8);
  }
  function leadContact(s,index){
    const score=e=>(e.type==='flagship'?10000:0)+(e.leader?3000:0)-dist(s.player,e);
    return s.enemies.filter(e=>e.coalition===index&&!e.dead&&!e.withdrawing).sort((a,b)=>score(b)-score(a))[0];
  }
  function designate(game,index){
    const s=game.state,f=s.front,unit=f&&leadContact(s,index);
    if(!unit||s.mode!=='command')return {ok:false,message:'这支编队已撤出当前战区。'};
    const old=s.targetId;
    s.targetId=f.markId=unit.id;s.manualTarget=f.markTime=15;f.focus='auto';f.orders++;
    if(old!==unit.id)s.lock=0;
    const wing=game.orderWingman('engage').ok;
    const message='已标记'+unit.name+'。'+(wing?'二号协攻，':'')+'按 F 跟随。';
    game.tell(message,'info',3);
    return {ok:true,message};
  }
  function filter(s,items){
    const focus=s.front.focus;
    if(focus==='auto')return items;
    const chosen=items.filter(e=>focus==='air'?air(e):focus==='sea'?!air(e):e.leader);
    return chosen.length?chosen:items;
  }
  function burst(f,p,kind,life){
    if(f.bursts.length<38)f.bursts.push({x:p.x,y:p.y,z:p.z,kind,life,maxLife:life});
  }
  function down(game,e,source){
    const s=game.state,f=s.front;
    if(f.groups[e.coalition])f.groups[e.coalition].kills++;
    if(source==='gun'||source==='missile'){
      f.pilots++;f.chain++;f.comboTime=8;f.bestChain=Math.max(f.bestChain,f.chain);
      if(f.chain>1)s.score+=Math.min(5,f.chain)*45;
      if(f.chain%3===0){s.player.missiles=Math.min(6,s.player.missiles+1);game.earn(8);game.tell(f.chain+' 连击 · 补充导弹与 8 指挥点','success',2);}
    }else f.defenders++;
    if(e.leader){
      f.officers++;
      for(const a of s.enemies)if(!a.dead&&a.coalition===e.coalition&&a.frontWave===e.frontWave){
        a.structureClock+=6;a.fireClock+=4;
      }
      game.earn(6);s.score+=90;
    }
    if(f.markId===e.id){f.markTime=0;f.markId=null;}
    if(e.type==='flagship'){f.flagDown=true;s.phaseProgress=1;}
    burst(f,e,e.type==='transport'||e.type==='flagship'?'splash':'smoke',e.type==='flagship'?7:2.4);
  }
  function airOrders(e,sector,p,s){
    if(e.age<e.runIn)return {heading:e.yaw,height:e.band,speed:68};
    if(!e.escort&&e.age>e.breakOff){
      if(dist(e,sector)>1320){e.dead=true;return {heading:e.yaw,height:242,speed:100};}
      e.withdrawing=true;
      return {heading:yaw(sector,e),height:242,speed:98};
    }
    if(e.ace&&dist(e,p)<700&&e.age%12<7)return {heading:yaw(e,p),height:p.y+33,speed:86};
    if(e.escort){
      const ship=s.enemies.find(a=>a.id===s.front.flagId);
      if(ship){const t=e.seed+e.age*.35;return {heading:yaw(e,{x:ship.x+Math.sin(t)*245,z:ship.z+Math.cos(t)*245}),height:e.band,speed:74};}
    }
    return {height:e.band+Math.sin(e.age*.36+e.seed)*30};
  }
  function updatePatrols(game,dt,clearance){
    const s=game.state,f=s.front;
    const marked=f.markTime>0&&s.enemies.find(e=>!e.dead&&e.id===f.markId);
    for(const a of f.patrols){
      const t=game.sector(a.sectorId),old={...a};
      a.life-=dt;a.age+=dt;a.fire-=dt;
      const angle=a.age*.49+a.side*1.1+(t.id==='north'?1:0);
      const goal={x:t.x+Math.sin(angle)*198,z:t.z+Math.cos(angle)*183};
      const support=marked&&marked.sectorId===a.sectorId;
      const desired=a.life<3?Math.PI*.70:support?yaw(a,marked):a.opening&&a.age<2.65?0:yaw(a,goal);
      const change=clamp(delta(desired,a.yaw),-1.4*dt,1.4*dt);
      a.yaw+=change;a.roll+=(-change*.48/dt-a.roll)*Math.min(1,dt*4);
      a.x+=Math.sin(a.yaw)*98*dt;a.z-=Math.cos(a.yaw)*98*dt;
      a.y+=clamp(164+22*Math.sin(angle)+a.side*13-a.y,-12*dt,12*dt);
      clearance(a,old);
      if(a.fire>0||a.life<2)continue;
      const foe=support&&dist(marked,a)<510?marked:s.enemies.filter(e=>!e.dead&&air(e)&&dist(e,a)<510)
        .sort((u,v)=>(u.sectorId===t.id?0:1)-(v.sectorId===t.id?0:1)||dist(a,u)-dist(a,v))[0];
      if(foe){
        game.projectile('friendly',a.x,a.y,a.z,yaw(a,foe),Math.atan2(foe.y-a.y,Math.max(1,dist(a,foe))),340,2.25,
          {targetId:foe.id,damage:13,source:'defense'});
        a.fire=1.9;
      }else a.fire=.35;
    }
    f.patrols=f.patrols.filter(a=>a.life>0);
  }
  function before(game,dt,input,clearance){
    const s=game.state,f=s.front,p=s.player;
    f.nextShot=Math.max(0,f.nextShot-dt);f.comboTime=Math.max(0,f.comboTime-dt);
    f.markTime=Math.max(0,f.markTime-dt);
    if(f.wave===7&&!f.flagDown&&(f.reliefClock-=dt)<=0){
      f.reliefClock=38;
      if(s.enemies.length<26){
        wing(game,6,'east',1070,473,183,3,-1.17,1);
        flotilla(game,5,'south',2);
        game.transmit('预警台','外围舰队正增派援军。按 M 选择米国编队，可标记指挥舰并呼叫协攻。',5);
      }
    }
    if(!f.comboTime)f.chain=0;
    for(const t of s.sectors){
      t.patrolCd=Math.max(0,t.patrolCd-dt);t.restoreCd=Math.max(0,t.restoreCd-dt);
    }
    f.bursts=f.bursts.filter(b=>(b.life-=dt)>0);
    if(f.wave<7&&(f.next-=dt)<=0)wave(game);
    updatePatrols(game,dt,clearance);
    if((f.nextSplash-=dt)<0){
      f.nextSplash=.44;
      const e=s.enemies[Math.floor(game.random()*s.enemies.length)];
      if(e&&air(e))burst(f,{x:e.x+game.random()*32-16,y:e.y+8,z:e.z+14},'flak',1.4);
      else if(e&&e.type!=='squad')burst(f,{x:e.x+31,y:0,z:e.z-23},'splash',1.2);
    }
    f.warning=Math.max(0,f.warning-dt);
    const near=s.projectiles.find(b=>b.kind==='hostile'&&!b.sectorId&&!b.allyId&&Math.hypot(b.x-p.x,b.y-p.y,b.z-p.z)<165);
    if(near&&p.evadeCooldown<=0&&p.energy>=20){
      if(!f.warning){game.tell('来袭！按 E 闪避','danger',.8);f.warning=1.6;}
      if(input.evade){
        f.perfect++;game.earn(6);s.score+=120;
        game.tell('精准闪避 · +6 指挥点','success',1.8);
      }
    }
  }
  function after(game,dt){
    const s=game.state,f=s.front;
    if(s.mode!=='playing')return;
    const alive=s.sectors.filter(t=>!t.lost).length;
    if(alive<2){
      if(f.lastStand===0){
        f.lastStand=25;game.transmit('指挥部','只剩一处阵地！按 M 选择失守防区，派预备队反攻。',6);
      }
      f.lastStand-=dt;
      s.objective='还剩 '+Math.ceil(Math.max(0,f.lastStand))+' 秒，按 M 收复一处阵地！';
      if(f.lastStand<=0)game.finish(false,'未能在最后时限内收复第二处阵地。');
    }else{
      f.lastStand=0;s.objective=waves[f.wave-1][2];
      if(f.flagDown)game.finish(true,'指挥舰退出战斗，七国联军撤离。岬湾岛守住了。');
    }
  }
  globalThis.SkyFront={begin,read,save,cycle,filter,order,airOrders,down,before,after,air,leadContact,designate};
})();
