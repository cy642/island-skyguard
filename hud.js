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
  }
  drawRadar(s){
    const r=this.r,p=s.player,c=94,rad=82;
    r.clearRect(0,0,188,188);r.save();r.translate(c,c);r.beginPath();r.arc(0,0,rad,0,Math.PI*2);r.fillStyle='#0b222b';r.fill();r.clip();
    const pin=s.waypoint;
    const scale=rad/Math.max(s.survey?2200:1200,Math.hypot(p.x,p.z)+130,pin?Math.hypot(pin.x,pin.z)+145:0);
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
    for(const e of [...(s.allies||[]),...s.enemies]){
      const x=e.x*scale,y=e.z*scale,selected=e.id===s.targetId,isAlly=e.type==='convoy';
      r.fillStyle=isAlly?'#96ffdf':selected?'#ffe4a4':'#fa896c';r.beginPath();r.arc(x,y,selected?4:2.4,0,7);r.fill();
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
    if(s.wingman){
      const f=s.wingman,a=scene.project(f.x,f.y+4,f.z),dist=Math.hypot(f.x-p.x,f.y-p.y,f.z-p.z);
      if(a?.visible&&dist>38&&a.y>45&&a.y<h-46){
        c.strokeStyle='#a0dbc9';c.fillStyle='#baf6df';c.beginPath();c.moveTo(a.x-5,a.y-7);c.lineTo(a.x,a.y-11);c.lineTo(a.x+5,a.y-7);c.stroke();c.font='11px Consolas, Microsoft YaHei';c.fillText('云隼二号',a.x,a.y-21);
      }
    }
    for(const e of [...(s.allies||[]),...s.enemies]){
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
    if(target) {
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
