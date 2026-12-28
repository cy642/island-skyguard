'use strict';
const hudClamp=(v,a,b)=>Math.max(a,Math.min(b,v));
class FlightHUD {
  constructor(canvas,radar) {
    this.canvas=canvas;this.ctx=canvas.getContext('2d');this.radar=radar;this.r=radar.getContext('2d');
    this.cockpit=new CockpitPanel(document.getElementById('cockpitArt'));
    this.coast=new Path2D();
    for(let i=0;i<=120;i++){
      const a=i*Math.PI/60,pt=SkyIsland.shorePoint(a);
      if(i===0)this.coast.moveTo(pt.x,pt.z);else this.coast.lineTo(pt.x,pt.z);
    }
    this.coast.closePath();
    SkyIsland.traceIslands(this.coast);
    this.damage=0;this.hit=0;this.nextText=0;
    this.ids={};
    for(const id of ['phaseCode','missionName','missionText','missionExtra','missionFill','radarCount','hpBar','hpVal','enBar','enVal','heatBar','heatVal','missileText','evadeText','islandVal','radio','speaker','radioText','hudHelp'])this.ids[id]=document.getElementById(id);
  }
  refresh(s) {
    const p=s.player,d=this.ids;
    d.phaseCode.textContent=s.freeFlight?'训练空域 · 自由巡航':'联战 '+(s.tour.length+1)+'/3　·　'+s.operationName+'　/　'+String(s.phase).padStart(2,'0');
    if(s.survey)d.phaseCode.textContent='群岛航拍　/　'+s.score+' 分';
    d.missionName.textContent=s.phaseName;
    d.missionText.textContent=s.objective;
    d.missionExtra.textContent=[s.secondaryStatus,s.phaseGoal?'目标 '+s.phaseProgress+' / '+s.phaseGoal:''].filter(Boolean).join('　·　');
    d.missionFill.style.width=(s.phaseGoal?hudClamp(s.phaseProgress/s.phaseGoal*100,0,100):0)+'%';
    const ship=s.allies.find(a=>a.type==='convoy');
    const escort=document.getElementById('escortNote');
    escort.hidden=!ship||ship.arrived;
    if(!escort.hidden){
      escort.textContent=ship.guiding?'伴飞 '+Math.floor(ship.guidedTime)+' 秒　·　再飞 '+(5-Math.floor(ship.guidedTime)%5)+' 秒抢修':'飞进船边青圈　·　高度低于 185 m';
    }
    d.radarCount.textContent=String(s.enemies.length).padStart(2,'0');
    for(const [key,val] of [['hp',p.hp],['en',p.energy],['heat',p.heat]]){
      const n=Math.round(hudClamp(val,0,100));
      d[key+'Val'].textContent=n;d[key+'Bar'].style.width=n+'%';
      d[key+'Bar'].style.background=(key==='heat'?n>80:key==='hp'&&n<32)?'#ffa165':'#a8f1db';
    }
    d.missileText.textContent='导弹 '+p.missiles+' / '+p.maxMissiles;
    d.evadeText.textContent=p.evadeCooldown>.1?'闪避 '+p.evadeCooldown.toFixed(0)+'s':'闪避就绪';
    d.islandVal.textContent=Math.round(s.islandHP)+'%';
    d.radio.hidden=!s.radio;
    if(s.radio){d.speaker.textContent=s.radio.speaker;d.radioText.textContent=s.radio.text;}
    d.hudHelp.hidden=s.elapsed>10;
    if(s.front)this.refreshFront(s);
    else if(this.frontUI){
      this.frontUI.hud.classList.remove('front-sortie');
      this.frontUI.status.remove();this.frontUI.contacts.remove();this.frontUI=null;
    }
  }
  buildFront(){
    const hud=document.getElementById('hud'),mission=hud.querySelector('.mission');
    hud.classList.add('front-sortie');
    const make=(tag,parent,className,text)=>{
      const el=document.createElement(tag);el.className=className;
      if(text)el.textContent=text;
      parent.appendChild(el);return el;
    };
    const status=make('div',mission,'front-status');
    const lane=make('div',status,'front-sectors');
    const sectors=Array.from({length:3},()=>{
      const cell=make('div',lane,'front-sector');
      return {cell,label:make('span',cell,''),value:make('b',cell,''),fill:make('i',make('div',cell,''),'')};
    });
    const alert=make('div',status,'front-alert'),threat=make('span',alert,''),next=make('span',alert,'');
    const contacts=make('div',hud,'front-contacts');
    const summary=make('div',contacts,'front-summary');
    const forces=make('span',summary,''),filter=make('button',summary,'front-filter');
    filter.type='button';filter.dataset.action='focus';filter.title='切换目标类型 Z';
    filter.setAttribute('aria-label','切换目标类型');
    make('kbd',filter,'','Z');
    const focus=make('span',filter,'');
    const flags=make('div',contacts,'front-groups');
    const groups=Array.from({length:7},()=>make('span',flags,''));
    const chain=make('div',contacts,'front-chain');
    const tally=make('span',chain,''),streak=make('i',chain,'');
    return {hud,status,contacts,sectors,alert,threat,next,forces,focus,groups,chain,tally,streak,
      panels:hud.querySelectorAll('.mission,.front-contacts,.hud-actions,.hud-help,.radio,.instruments,.radar-box,#quickDispatch,.touch-pilot,.touch-buttons')};
  }
  refreshFront(s){
    const ui=this.frontUI||(this.frontUI=this.buildFront()),f=s.front,d=this.ids;
    const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
    const sectors={north:'北岬',east:'东湾',south:'南港'};
    d.phaseCode.textContent='七国联合攻势　·　第 '+f.wave+' / 7 波';
    d.missionExtra.textContent='击退　本人 '+f.pilots+'　友军 '+f.defenders+'　／　积分 '+s.score;
    const forces={air:0,sea:0,land:0},pressure={},present=new Set();
    for(const e of s.enemies){
      if(e.dead)continue;
      const type=e.type==='squad'?'land':e.type==='fighter'||e.type==='bomber'?'air':'sea';
      forces[type]++;
      present.add(e.coalition);
      if(e.withdrawing)continue;
      const line=pressure[e.sectorId]??={air:0,sea:0,land:0};
      line[type]++;
    }
    let weak=null,urgency=0;
    for(const [i,sec] of s.sectors.entries()){
      const el=ui.sectors[i],hp=Math.round(sec.hp),counts=pressure[sec.id];
      text(el.label,sectors[sec.id]);text(el.value,sec.lost?'失守':hp+'%');
      el.fill.style.width=hp+'%';
      el.cell.dataset.state=sec.lost?'lost':hp<35?'danger':hp<65?'warn':'';
      if(sec.lost||!counts)continue;
      const score=counts.land*5+counts.sea*2+counts.air+(100-hp)*.18;
      if(score>urgency){urgency=score;weak=sec;}
    }
    const next=f.next>0&&sectors[f.nextSector]?'下波 '+sectors[f.nextSector]+' '+Math.ceil(f.next)+'s':'末波';
    const threat=weak&&pressure[weak.id];
    const danger=weak&&(weak.hp<40||threat.land);
    const call=weak?sectors[weak.id]+(threat.land?' 登陆 ×'+threat.land:threat.sea*2>threat.air?' 舰艇 ×'+threat.sea:' 敌机 ×'+threat.air):'防线稳定';
    ui.alert.classList.toggle('critical',!!danger||f.lastStand>0);
    text(ui.threat,f.lastStand>0?'收复一处阵地':call);
    text(ui.next,f.lastStand>0?'剩 '+Math.ceil(f.lastStand)+'s':next);
    text(ui.forces,'空 '+forces.air+'　海 '+forces.sea+'　陆 '+forces.land);
    text(ui.focus,({air:'对空',sea:'海陆',priority:'重点',auto:'智能'})[f.focus]||'智能');
    for(const [i,unit] of f.groups.entries()){
      const bar=ui.groups[i],active=present.has(i);
      bar.style.borderColor=active?unit.color:'';
      bar.classList.toggle('active',active);
      text(bar,unit.name);
    }
    ui.chain.hidden=f.chain<2||f.comboTime<=0;
    if(!ui.chain.hidden){
      text(ui.tally,'连续击破  × '+f.chain);
      ui.streak.style.transform='scaleX('+hudClamp(f.comboTime/8,0,1)+')';
    }
    // Cache exclusion zones at the readout rate, outside the frame-by-frame contact pass.
    ui.bounds=Array.from(ui.panels,n=>n.getBoundingClientRect()).filter(b=>b.width&&b.height);
  }
  drawRadar(s){
    const r=this.r,p=s.player,c=94,rad=82;
    r.clearRect(0,0,188,188);r.save();r.translate(c,c);r.beginPath();r.arc(0,0,rad,0,Math.PI*2);r.fillStyle='#0b222b';r.fill();r.clip();
    const pin=s.waypoint;
    const scale=rad/Math.max(s.survey?2200:s.front?1850:1200,Math.hypot(p.x,p.z)+130,pin?Math.hypot(pin.x,pin.z)+145:0);
    r.save();r.scale(scale,scale);r.strokeStyle='#6d968b';r.fillStyle='#345b52';r.lineWidth=1/scale;r.fill(this.coast,'evenodd');r.stroke(this.coast);
    r.fillStyle='#c9b88a';r.fillRect(-1390,-395,40,790);r.restore();
    for(const v of [rad*.33,rad*.66,rad-1]){r.beginPath();r.arc(0,0,v,0,Math.PI*2);r.strokeStyle='#8abfb330';r.stroke();}
    r.beginPath();r.moveTo(-rad,0);r.lineTo(rad,0);r.moveTo(0,-rad);r.lineTo(0,rad);r.stroke();
    if(pin){
      r.save();r.strokeStyle='#ffd07e';r.setLineDash([3,3]);r.beginPath();r.moveTo(p.x*scale,p.z*scale);
      r.lineTo(pin.x*scale,pin.z*scale);r.stroke();r.setLineDash([]);r.lineWidth=2;
      r.beginPath();r.arc(pin.x*scale,pin.z*scale,4,0,Math.PI*2);r.stroke();r.restore();
    }
    const angle=s.elapsed*.9;r.beginPath();r.moveTo(0,0);r.arc(0,0,rad,angle-.15,angle);r.closePath();r.fillStyle='#83d3b81b';r.fill();
    for(const sec of s.sectors){r.fillStyle=sec.lost?'#a67469':sec.threat>0?'#f6c273':'#9cccbf';r.fillRect(sec.x*scale-2,sec.z*scale-2,4,4);}
    if(s.rescue?.active){
      r.strokeStyle='#ffc581';r.lineWidth=1.5;r.beginPath();
      r.arc(s.rescue.x*scale,s.rescue.z*scale,4,0,Math.PI*2);r.stroke();r.lineWidth=1;
    }
    if(s.wingman){const f=s.wingman;r.save();r.translate(f.x*scale,f.z*scale);r.rotate(f.yaw);r.strokeStyle='#a9f3de';r.beginPath();r.moveTo(-3,3);r.lineTo(0,-4);r.lineTo(3,3);r.stroke();r.restore();}
    if(s.front)for(const jet of s.front.patrols){
      if(jet.hp<=0)continue;
      r.fillStyle='#85f7e3';r.fillRect(jet.x*scale-2,jet.z*scale-2,4,4);
    }
    for(const e of [...(s.allies||[]),...s.enemies]){
      const x=e.x*scale,y=e.z*scale,selected=e.id===s.targetId,isAlly=e.type==='convoy';
      r.fillStyle=isAlly?'#96ffdf':selected?'#ffe4a4':'#fa896c';r.beginPath();r.arc(x,y,selected?4:2.4,0,7);r.fill();
      if(s.front&&e.leader&&!selected){r.strokeStyle='#ffc47d';r.beginPath();r.arc(x,y,4,0,7);r.stroke();}
      if(selected){r.strokeStyle='#f9c98a';r.strokeRect(x-6.5,y-6.5,13,13);}
    }
    r.translate(p.x*scale,p.z*scale);r.rotate(p.yaw);r.beginPath();r.moveTo(0,-8);r.lineTo(5,5);r.lineTo(0,2);r.lineTo(-5,5);r.closePath();r.fillStyle='#c8fff2';r.fill();r.restore();
    r.fillStyle='#b1d6c8';r.font='bold 12px Consolas';r.textAlign='center';r.fillText('N',c,11);
  }
  cornerBox(c,x,y,size) {
    const L=size*.43;
    for(const [dx,dy] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
      c.beginPath();c.moveTo(x+dx*(size-L),y+dy*size);c.lineTo(x+dx*size,y+dy*size);c.lineTo(x+dx*size,y+dy*(size-L));c.stroke();
    }
  }
  drawFormation(s,scene,c,w,h,cx,cy,target){
    const p=s.player,compact=w<700||h<510,ceiling=s.cameraMode==='cockpit'?.69*h:h-20;
    const occupied=(this.frontUI?.bounds||[]).slice();
    const free=(x,y,rx,ry)=>x>rx+6&&x<w-rx-6&&y>ry+8&&y<ceiling-ry&&
      !occupied.some(b=>x+rx>b.left&&x-rx<b.right&&y+ry>b.top&&y-ry<b.bottom);
    const reserve=(x,y,rx,ry)=>occupied.push({left:x-rx,right:x+rx,top:y-ry,bottom:y+ry});
    if(w>660)reserve(w/2,27,147,25);
    const spread=Math.min(w*.18,175);
    if(w>550&&h>380)for(const side of [-1,1])reserve(w/2+spread*side,h/2,32,30);
    const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
    const gold='#ffda8f',hostile='#ffa487',ally='#95f1de';
    c.save();c.lineWidth=1.6;
    const tag=(label,x,y,color)=>{
      const width=c.measureText(label).width/2+6;
      c.fillStyle='#051b29c9';c.fillRect(x-width,y-9,width*2,18);
      c.fillStyle=color;c.fillText(label,x,y);reserve(x,y,width+4,12);
    };
    // One tracked contact receives a complete label; all others get symbols only.
    if(target&&!target.dead){
      const a=scene.project(target.x,target.y+2,target.z),dist=Math.round(near(p,target));
      const tint=s.lock>=.99?gold:hostile;
      const size=hudClamp(10+1780/Math.max(dist,50),14,compact?24:37);
      const group=s.front.groups[target.coalition];
      const kind=target.role==='raider'?'巡逻艇':({fighter:'截击机',bomber:'突击机',transport:'登陆艇',squad:'登陆队',flagship:'指挥舰'})[target.type]||target.name;
      const identity=(target.leader?'◆ ':'')+(group?.name||'联军')+' '+kind;
      c.font='bold '+(compact?11:12)+'px Consolas, Microsoft YaHei';
      if(a.visible&&free(a.x,a.y,size,size)){
        c.strokeStyle=tint;this.cornerBox(c,a.x,a.y,size);
        c.fillStyle='#0a202a';c.fillRect(a.x-size,a.y+size+3,size*2,3);
        c.fillStyle=tint;c.fillRect(a.x-size,a.y+size+3,size*2*hudClamp(target.hp/target.maxHp,0,1),3);
        if(s.lock>.01){
          c.beginPath();c.arc(a.x,a.y,size+1,-Math.PI/2,Math.PI*2*s.lock-Math.PI/2);c.stroke();
        }
        reserve(a.x,a.y,size+4,size+6);
        reserve(cx,cy,27,15);reserve(w/2,h/2+55,63,20);
        const lock=s.lock>=.99?'已锁定':s.lock>.01?'捕获 '+Math.floor(100*s.lock)+'%':'';
        const label=identity+'  '+dist+' m'+(lock?'  '+lock:'');
        const rx=c.measureText(label).width*.5+7,tx=hudClamp(a.x,rx+8,w-rx-8);
        for(const [x,y] of [[tx,a.y-size-18],[tx,a.y+size+20],[a.x+size+rx+9,a.y],[a.x-size-rx-9,a.y]]){
          if(free(x,y,rx,10)){tag(label,x,y,tint);break;}
        }
      }else{
        const dx=target.x-p.x,dz=target.z-p.z,dy=target.y-p.y;
        const yaw=Math.atan2(dx,-dz)-p.yaw;
        const el=Math.atan2(dy,Math.max(1,Math.hypot(dx,dz)))-p.pitch;
        const side=Math.sin(yaw),ahead=Math.cos(yaw);
        const dir=Math.atan2(-Math.sin(el),ahead<0?(Math.sign(side)||1)*Math.max(.35,Math.abs(side)):side);
        const label=(target.leader?'◆ ':'')+kind+'  '+dist+' m';
        const rx=c.measureText(label).width*.5+7;
        for(const step of [1,.81,.65,.51]){
          const x=hudClamp(w*.5+Math.cos(dir)*Math.min(w*.36,304)*step,rx+9,w-rx-9);
          const y=h*.48+Math.sin(dir)*Math.min(h*.22,138)*step;
          if(!free(x,y,rx,12))continue;
          c.save();c.translate(x,y);c.rotate(dir);c.fillStyle=gold;
          c.beginPath();c.moveTo(9,0);c.lineTo(-6,-6);c.lineTo(-3,0);c.lineTo(-6,6);c.fill();c.restore();
          if(free(x,y+21,rx,10))tag(label,x,y+21,gold);
          reserve(x,y,16,12);break;
        }
      }
    }
    reserve(cx,cy,27,16);
    const candidates=[];
    const mark=(e,friendly)=>{
      if(!e||e===target||e.dead||e.hp<=0)return;
      const a=scene.project(e.x,e.y+3,e.z);
      if(!a.visible||!free(a.x,a.y,9,9))return;
      const dist=near(p,e);
      if((friendly&&dist<35)||dist>1800)return;
      const score=(e.leader?2:0)+(friendly?.35:0)-dist/1700-Math.abs(a.x-cx)/w;
      candidates.push({a,e,friendly,score,dist});
    };
    mark(s.wingman,true);
    for(const e of s.front.patrols)mark(e,true);
    for(const e of s.allies)mark(e,true);
    for(const e of s.enemies)mark(e,false);
    candidates.sort((a,b)=>b.score-a.score);
    let remaining=compact?7:14;
    for(const {a,e,friendly,dist} of candidates){
      const x=a.x,y=a.y-hudClamp(4+1800/dist,5,23);
      if(!free(x,y,11,10))continue;
      c.globalAlpha=e.leader||friendly||dist<550?1:.8;
      c.lineWidth=e.leader?1.8:1.4;
      c.strokeStyle=friendly?ally:e.leader?gold:hostile;
      c.beginPath();
      if(friendly){c.moveTo(x-5,y+1);c.lineTo(x,y-3);c.lineTo(x+5,y+1);}
      else{
        c.moveTo(x,y-4);c.lineTo(x+4,y);c.lineTo(x,y+4);c.lineTo(x-4,y);c.closePath();
        if(e.leader){c.moveTo(x-5,y-5);c.lineTo(x,y-9);c.lineTo(x+5,y-5);}
      }
      c.stroke();reserve(x,y,11,10);
      if(!--remaining)break;
    }
    c.restore();
  }
  draw(s,scene,dt,input) {
    const canvas=this.canvas,c=this.ctx,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,1.65);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}
    c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);
    this.nextText-=dt;if(this.nextText<=0){this.refresh(s);this.drawRadar(s);this.nextText=.10;}
    if(s.cameraMode==='cockpit')this.cockpit.draw(c,w,h,s,this.radar);
    this.damage=Math.max(0,this.damage-dt);this.hit=Math.max(0,this.hit-dt);
    const comfort=s.comfortMode!==false;
    if(this.damage&&!comfort){const g=c.createRadialGradient(w/2,h/2,h*.17,w/2,h/2,w*.63);g.addColorStop(0,'transparent');g.addColorStop(1,'rgba(210,57,37,'+Math.min(.6,this.damage)+')');c.fillStyle=g;c.fillRect(0,0,w,h);}
    const p=s.player,f=scene.aimPoint?.(380),cx=f?.visible?f.x:w*.5,cy=f?.visible?f.y:h*.48, pad=w<670?25:42;
    const instrumentX=comfort?w*.5:cx,instrumentY=comfort?h*.5:cy;
    c.save();c.textAlign='center';c.textBaseline='middle';c.shadowColor='#071b26';c.shadowBlur=3;c.lineWidth=1.45;
    const line=(x,y,a,b)=>{c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();};
    const mint='#b5ffda', amber='#ffce7b', coral='#ff9b83';
    c.strokeStyle=mint;c.fillStyle=mint;c.font='bold 12px Consolas, Microsoft YaHei';
    if(w>660) {
      const compassW=Math.min(142,w*.14),heading=(p.yaw*180/Math.PI%360+360)%360,top=31;
      for(let i=Math.floor(heading/5)*5-40;i<=heading+40;i+=5){
        const x=w/2+(i-heading)*3.9;if(Math.abs(x-w/2)>compassW)continue;
        line(x,top+3,x,top+(i%10===0?11:7));
        if(i%10===0)c.fillText(String((i+720)%360).padStart(3,'0'),x,top-6);
      }
      c.beginPath();c.moveTo(w/2,top+11);c.lineTo(w/2-4,top+17);c.lineTo(w/2+4,top+17);c.closePath();c.fill();
    }
    const spread=Math.min(w*.18,175);
    if(w>550 && h>380){
      for(const side of [-1,1]){
        const sx=instrumentX+side*spread,sy=instrumentY,val=side<0?p.speed*3.6:p.y;
        c.fillStyle='#0b262b91';c.fillRect(sx-24,sy-9,48,18);c.fillStyle=mint;c.strokeStyle=mint;c.strokeRect(sx-24,sy-9,48,18);
        c.fillText(String(Math.round(val)),sx,sy);c.font='10px Consolas';c.fillText(side<0?'KM/H':'ALT M',sx,sy+22);c.font='bold 12px Consolas';
        const dx=side>0?-23:23;for(const n of [-3,-2,-1,1,2,3])line(sx+dx,sy+n*17,sx+dx-side*(n%2?4:9),sy+n*17);
      }
    }
    c.strokeStyle=mint;line(cx-23,cy,cx-8,cy);line(cx+8,cy,cx+23,cy);line(cx,cy-14,cx,cy-7);c.beginPath();c.arc(cx,cy,5.5,0,Math.PI*2);c.stroke();c.fillStyle=mint;c.fillRect(cx-1,cy-1,2,2);
    if(comfort){
      c.strokeStyle='rgba(221,248,239,.62)';c.lineWidth=1;
      line(w*.5-46,h*.5,w*.5-36,h*.5);line(w*.5+36,h*.5,w*.5+46,h*.5);
    }
    const target=s.enemies.find(e=>e.id===s.targetId);
    if(s.front)this.drawFormation(s,scene,c,w,h,cx,cy,target);
    else if(s.wingman){
      const f=s.wingman,a=scene.project(f.x,f.y+4,f.z),dist=Math.hypot(f.x-p.x,f.y-p.y,f.z-p.z);
      if(a?.visible&&dist>38&&a.y>45&&a.y<h-46){
        c.strokeStyle='#a0dbc9';c.fillStyle='#baf6df';c.beginPath();c.moveTo(a.x-5,a.y-7);c.lineTo(a.x,a.y-11);c.lineTo(a.x+5,a.y-7);c.stroke();c.font='11px Consolas, Microsoft YaHei';c.fillText('云隼二号',a.x,a.y-21);
      }
    }
    if(!s.front)for(const e of [...(s.allies||[]),...s.enemies]){
      if(e.dead)continue;
      const a=scene.project(e.x,e.y+2,e.z),selected=e===target,ally=e.type==='convoy';
      if(!a?.visible||a.x<pad||a.x>w-pad||a.y<50||a.y>h-48)continue;
      const d=Math.hypot(e.x-p.x,e.y-p.y,e.z-p.z);
      c.strokeStyle=ally?mint:selected?(s.lock>=.99?amber:coral):'#fba48bd9';c.fillStyle=c.strokeStyle;
      const size=selected?hudClamp(12+1700/Math.max(d,50),14,33):7;
      if(selected||ally)this.cornerBox(c,a.x,a.y,size);
      else{c.beginPath();c.moveTo(a.x,a.y-5);c.lineTo(a.x+4,a.y);c.lineTo(a.x,a.y+5);c.lineTo(a.x-4,a.y);c.closePath();c.stroke();}
      if(selected||ally){
        c.font='bold 12px Consolas, Microsoft YaHei';c.fillText((ally?'友军 · ':'')+e.name+'  '+Math.round(d)+' m',a.x,a.y-size-12);
        const health=hudClamp(e.hp/e.maxHp,0,1);c.fillStyle='#142632b3';c.fillRect(a.x-size,a.y+size+4,size*2,3);c.fillStyle=c.strokeStyle;c.fillRect(a.x-size,a.y+size+4,size*2*health,3);
        if(selected && s.lock>.02){c.font='bold 11px Consolas, Microsoft YaHei';c.fillText(s.lock>=.99?'已锁定':'捕获 '+Math.ceil(s.lock*100)+'%',a.x,a.y+size+18);}
      }
    }
    if(target&&!s.front) {
      const a=scene.project(target.x,target.y,target.z);
      if(!a?.visible||a.x<pad||a.x>w-pad||a.y<50||a.y>h-48){
        const dx=target.x-p.x,dz=target.z-p.z,dy=target.y-p.y;
        const rel=Math.atan2(Math.sin(Math.atan2(dx,-dz)-p.yaw),Math.cos(Math.atan2(dx,-dz)-p.yaw));
        const elev=Math.atan2(dy,Math.max(1,Math.hypot(dx,dz)))-p.pitch;
        const ax=Math.abs(rel)>.13?Math.sign(rel)*Math.max(.3,Math.abs(Math.sin(rel))):Math.sin(rel),ay=-Math.sin(elev);
        const dir=Math.atan2(ay,ax),sx=w*.5+Math.cos(dir)*Math.min(w*.34,280),sy=h*.48+Math.sin(dir)*Math.min(h*.23,130);
        c.save();c.translate(sx,sy);c.rotate(dir);c.fillStyle=amber;c.beginPath();c.moveTo(10,0);c.lineTo(-7,-6);c.lineTo(-4,0);c.lineTo(-7,6);c.fill();c.restore();
        c.font='bold 11px Consolas, Microsoft YaHei';c.fillStyle=amber;c.fillText('目标 '+Math.round(Math.hypot(dx,dy,dz))+' m',sx,sy+17);
      }
    }
    if(this.hit){c.strokeStyle=amber;for(const [a,b] of [[1,1],[-1,1],[1,-1],[-1,-1]])line(cx+a*11,cy+b*11,cx+a*17,cy+b*17);}
    if(input.mouseSteering && (input.turn||input.pitch)){
      const ox=w/2,oy=h/2,dx=input.turn*Math.min(107,w*.14),dy=-input.pitch*Math.min(78,h*.10);
      c.strokeStyle='rgba(222,250,242,.62)';c.lineWidth=1;
      c.setLineDash([3,4]);line(ox,oy,ox+dx,oy+dy);c.setLineDash([]);
      c.strokeStyle=input.mouseEdge?amber:mint;
      c.beginPath();c.arc(ox+dx,oy+dy,6,0,Math.PI*2);c.stroke();
    }
    if(s.rescue?.active){
      const b=s.rescue,pt=scene.project(b.x,52,b.z);
      const dx=b.x-p.x,dz=b.z-p.z,dist=Math.round(Math.hypot(dx,dz));
      const angle=Math.atan2(dx,-dz)-p.yaw,side=Math.sign(Math.sin(angle))||1;
      const visible=pt.visible&&pt.x>85&&pt.x<w-85&&pt.y>100&&pt.y<h*.79;
      const x=visible?pt.x:w*.5+side*Math.max(15,w*.5-88);
      const y=visible?pt.y:h*.46;
      const cue=visible?'':side<0?'◀ ':'▶ ';
      c.fillStyle='#16272cdb';c.fillRect(x-75,y-15,150,30);
      c.fillStyle='#ffcf8a';c.font='bold 12px Microsoft YaHei';
      c.fillText(cue+'救援 '+dist+' m　'+Math.ceil(b.life)+' s',x,y-3);
      c.fillRect(x-73,y+12,146*b.life/32,2);
      if(dist<235&&p.y>136)c.fillText('降至 136 m 以下',x,y+29);
    }
    const assist=Number.isFinite(input.uTurnRemaining)?'辅助掉头 · 剩余 '+Math.ceil(input.uTurnRemaining)+'°':
      input.levelAssist?'平飞辅助':input.assist?'目标追踪':input.mouseEdge?'边缘持续转向':'';
    const damaged=comfort&&this.damage>.06;
    const note=damaged?'机体受损':p.overheated?'机炮过热':p.repairing?'守区维修中':p.braking?'减速板展开':p.boost?'加力燃烧':input.throttle?'油门 '+Math.round(p.throttle*100)+'%':'';
    c.font='bold 12px Consolas, Microsoft YaHei';
    const statusY=instrumentY+48;
    if(assist){c.fillStyle=mint;c.fillText(assist,instrumentX,statusY);}
    if(note){c.fillStyle=p.overheated||damaged?coral:mint;c.fillText(note,instrumentX,statusY+(assist?17:0));}
    c.restore();
    if(s.race)SkySortie.raceHUD(s,scene,c,w,h);
    if(s.waypoint||s.survey)SkyAtlas.paint(s,scene,c,w,h);
  }
}
