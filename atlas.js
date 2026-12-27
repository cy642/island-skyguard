/* The flight chart, navigation cue and local collection all share the same four sites. */
(() => {
  'use strict';
  const sites=SkyIsland.sights;
  const $=id=>document.getElementById(id);
  const shots=new Map();
  const key=site=>'skyguard-postcard-v1:'+site.id;
  for(const site of sites){
    try{
      const saved=JSON.parse(localStorage.getItem(key(site)));
      if([1,2,3].includes(saved?.stars)&&Number.isFinite(saved.distance)&&Number.isFinite(saved.altitude)&&
        typeof saved.src==='string'&&/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(saved.src))shots.set(site.id,saved);
    }catch{}
  }
  function start(s,index){
    const site=sites[index];
    Object.assign(s,{mode:'playing',freeFlight:true,operationId:'survey',operationName:'群岛航拍',
      phaseName:site.name,phaseGoal:sites.length,phaseProgress:0,objective:site.hint,waypoint:site,
      survey:{ratings:{},latest:null,recent:0,requested:false}});
    const [x,y,z]=site.spawn;
    const yaw=Math.atan2(site.x-x,z-site.z);
    const pitch=Math.atan2(site.y-y,Math.hypot(site.x-x,site.z-z));
    Object.assign(s.player,{x,y,z,yaw,pitch,speed:84,throttle:.28,missiles:0});
    s.survey.readyAt=0;
    return s;
  }
  function total(){let n=0;for(const entry of shots.values())n+=entry.stars;return n;}
  function markup(s){
    const menu=s.mode==='menu';
    const help=menu?'选择起飞点，取景框变绿后按左键或 F 拍照。图鉴保存在当前浏览器。':'选一个地标，或点海图设置自定航点。';
    const cards=sites.map((site,i)=>{
      const record=shots.get(site.id);
      const action=(menu?'flyout-':'navigate-')+i;
      const dist=menu?'':Math.round(Math.hypot(site.x-s.player.x,site.z-s.player.z))+' m　';
      return '<div class="atlas-row"><button data-action="'+action+'"><b>'+site.name+'</b><small>'+dist+
        (menu?'从这里起飞 ↗':'设为航点 ↗')+'</small></button>'+
        (record?'<button class="photo-link" data-action="postcard-'+i+'"><img alt="'+site.name+'的照片" src="'+record.src+'"><span>'+('★'.repeat(record.stars))+'</span></button>':'<span class="empty-photo">未拍摄</span>')+'</div>';
    }).join('');
    const pins=sites.map((site,i)=>'<button class="chart-pin" data-action="'+(menu?'flyout-':'navigate-')+i+'">'+site.short+'</button>').join('');
    return '<div class="atlas-grid"><div id="atlasMap"><canvas id="atlasSea" aria-label="群岛地形图"></canvas>'+pins+'</div>'+
      '<section class="atlas-actions"><div class="atlas-count">航拍图鉴　'+shots.size+' / 4 <b>★ '+total()+' / 12</b></div>'+
      cards+'<p>'+help+'</p>'+(menu?'':'<div class="atlas-buttons"><button data-action="resume">继续飞行</button>'+
      (s.waypoint?'<button data-action="unpin">清除航点</button>':'')+'</div>')+'</section></div>';
  }
  function drawChart(s,onPin){
    const box=$('atlasMap'),canvas=$('atlasSea');
    const w=box.clientWidth,h=box.clientHeight;
    if(!w||!h)return;
    const menu=s.mode==='menu',p=s.player;
    const fitX=menu?2300:Math.max(2300,Math.abs(p.x)+145,Math.abs(s.waypoint?.x||0)+145);
    const fitZ=menu?2060:Math.max(2060,Math.abs(p.z)+145,Math.abs(s.waypoint?.z||0)+145);
    const scale=Math.min(w/fitX,h/fitZ)*.49,ox=w*.5,oy=h*.5;
    const dpr=Math.min(devicePixelRatio,2);
    SkyChartTerrain.draw(canvas,{w,h,ox,oy,scale,dpr,mode:'atlas'});
    const ctx=canvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const pt=v=>[ox+v.x*scale,oy+v.z*scale];
    const circle=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();};
    box.querySelectorAll('.chart-pin').forEach((pin,i)=>{
      const [x,y]=pt(sites[i]);
      pin.style.left=Math.max(45,Math.min(w-45,x))+'px';
      pin.style.top=Math.max(20,Math.min(h-18,y-24))+'px';
      pin.classList.toggle('current',!menu&&s.waypoint?.id===sites[i].id);
      circle(x,y,5,'#0c2836');circle(x,y,3.4,'#ffce82');
    });
    if(menu){ctx.fillStyle='#ecf1db';ctx.font='bold 12px Microsoft YaHei';ctx.fillText('岬湾岛',ox-17,oy+4);return;}
    const [x,y]=pt(p);
    if(s.waypoint){
      const [tx,ty]=pt(s.waypoint);
      ctx.strokeStyle='#ffdb94';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([]);
      circle(tx,ty,5,'#ffcd79');
    }
    if(s.rescue?.active){
      const [bx,by]=pt(s.rescue);
      circle(bx,by,4,'#ff9351');ctx.fillStyle='#ffe2ae';ctx.font='12px Microsoft YaHei';ctx.fillText('救援',bx+6,by+3);
    }
    ctx.save();ctx.translate(x,y);ctx.rotate(p.yaw);
    ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath();
    ctx.strokeStyle='#103738';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#c2ffeb';ctx.fill();ctx.restore();
    canvas.onclick=e=>{
      const b=canvas.getBoundingClientRect(),x=(e.clientX-b.left-ox)/scale,z=(e.clientY-b.top-oy)/scale;
      if(Math.hypot(x,z)>(s.freeFlight?2700:2230)){onPin(null);return;}
      const nearest=sites.find(site=>Math.hypot(x-site.x,z-site.z)*scale<18);
      onPin(nearest||{x,z,y:SkyIsland.worldHeight(x,z)+26,name:'自定航点'});
    };
  }
  function postcard(index){
    const site=sites[index],photo=shots.get(site.id);
    if(!photo)return '';
    return '<img class="postcard" alt="'+site.name+'实机照片" src="'+photo.src+'">'+
      '<div class="photo-info"><b>'+('★'.repeat(photo.stars))+'</b><span>'+photo.distance+' m　·　高度 '+photo.altitude+' m</span>'+
      '<a download="远海防线-'+site.name+'.'+photo.src.slice(11,photo.src.indexOf(';'))+'" href="'+photo.src+'">保存照片</a><button data-action="atlas">返回航图</button></div>';
  }
  function frame(s,scene,w,h){
    const site=s.waypoint,p=s.player;
    const point=scene.project(site.x,site.y,site.z);
    const dx=site.x-p.x,dz=site.z-p.z,distance=Math.hypot(dx,dz);
    const delta=Math.atan2(dx,-dz)-p.yaw;
    const screenError=Math.hypot((point.x-w*.5)/w,(point.y-h*.43)/h);
    let stars=0,label='';
    if(s.survey&&site.id){
      if(distance>site.range)label='继续接近';
      else if(distance<site.near)label='拉开距离';
      else if(!point.visible||screenError>.31)label='对准地标';
      else if(obstructed(p,site,distance))label='视线受阻';
      else{
        const scale=distance/site.range;
        stars=screenError<.125&&scale>.42&&scale<.84?3:screenError<.22?2:1;
        label='★'.repeat(stars)+'　可拍摄';
      }
    }
    return {site,point,distance,angle:Math.atan2(Math.sin(delta),Math.cos(delta)),stars,label};
  }
  function obstructed(player,site,distance){
    const hit=SkyCollision.sweep(player,site,.05);
    // The nearest rotor or roof is part of the photographed landmark.
    const subjectDepth=site.id==='wind'?54:site.id==='summit'?27:5;
    return hit!==null&&(1-hit)*distance>subjectDepth;
  }
  function capture(game,scene,canvas,audio){
    const s=game.state,flight=s.survey;
    flight.requested=false;
    const target=frame(s,scene,canvas.clientWidth,canvas.clientHeight);
    const {site,stars,distance}=target;
    if(!stars){game.tell(target.label||'在航图上选择拍摄地标','info',1.25);return;}
    const buffer=document.createElement('canvas');
    const ratio=Math.min(1,1440/Math.max(canvas.width,canvas.height));
    buffer.width=Math.round(canvas.width*ratio);buffer.height=Math.round(canvas.height*ratio);
    const ctx=buffer.getContext('2d');ctx.drawImage(canvas,0,0,buffer.width,buffer.height);
    const photo={src:buffer.toDataURL('image/webp',.91),stars,altitude:Math.round(s.player.y),distance:Math.round(distance)};
    let saved=true;
    const prior=shots.get(site.id)?.stars||0;
    if(stars>=prior){
      shots.set(site.id,photo);
      try{localStorage.setItem(key(site),JSON.stringify(photo));}catch{saved=false;}
    }
    const old=flight.ratings[site.id]||0;
    s.score+=Math.max(0,stars-old)*250;
    flight.ratings[site.id]=Math.max(stars,old);
    s.phaseProgress=Object.keys(flight.ratings).length;
    flight.recent=s.elapsed+2.8;
    flight.latest=photo;
    flight.caption=!saved?'空间不足，本次可查看':stars<prior?'已保留更高星级照片':site.short+'　'+'★'.repeat(stars);
    audio.event('shutter');
    if(s.phaseProgress===sites.length&&!old){
      flight.completedAt=s.elapsed;
      game.transmit('塔台','四处航拍完成。可继续飞行，打开航图查看和保存照片。',5);
      audio.event('victory');
    }else if(!old){
      const tip=matchMedia('(pointer:coarse)').matches?'点「换景」切换地标':'按 Q 切换地标，或打开航图选点';
      game.tell('本次航拍 '+s.phaseProgress+' / '+sites.length+'　'+tip,'info',3);
    }
  }
  function cycle(s){
    const i=sites.findIndex(site=>site.id===s.waypoint?.id);
    const next=sites.slice(i+1).concat(sites.slice(0,Math.max(0,i)));
    navigate(s,next.find(site=>!s.survey.ratings[site.id])||next[0]);
  }
  function navigate(s,site){
    s.waypoint=site;
    if(s.survey){
      s.phaseName=site?.name||'群岛自由巡飞';
      s.objective=site?.hint||'打开航图，选择下一处拍摄地点。';
    }
  }
  function paint(s,scene,ctx,w,h){
    if(s.survey){
      const recent=s.survey.latest&&s.elapsed<s.survey.recent,element=$('photoPreview');
      element.hidden=!recent;
      if(recent&&element.dataset.last!==String(s.survey.recent)){
        element.dataset.last=String(s.survey.recent);
        element.querySelector('img').src=s.survey.latest.src;
        element.querySelector('span').textContent=s.survey.caption;
      }
    }
    if(!s.waypoint)return;
    const t=frame(s,scene,w,h),point=t.point;
    const visible=point.visible&&point.x>82&&point.x<w-82&&point.y>95&&point.y<h-90;
    const x=visible?point.x:w*.5+Math.sign(t.angle||1)*(w*.5-89);
    const y=visible?point.y:h*.58;
    const hasLens=s.survey&&t.site.id;
    const name=(visible?'':t.angle<0?'◀ ':'▶ ')+(t.site.short||t.site.name)+'  '+Math.round(t.distance)+' m';
    ctx.save();ctx.translate(x,y);ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#071e2bd9';ctx.fillRect(-77,-48,154,21);
    ctx.fillStyle=ctx.strokeStyle=t.stars?'#a6ffcd':'#ffd287';ctx.lineWidth=1.65;
    ctx.font='600 12px Microsoft YaHei';ctx.fillText(name,0,-38);
    if(visible){
      ctx.shadowBlur=2;ctx.shadowColor='#06151e';
      const r=hasLens?20:11;
      for(const a of [-1,1])for(const b of [-1,1]){
        ctx.beginPath();ctx.moveTo(a*r,b*r*.54);ctx.lineTo(a*r,b*r);ctx.lineTo(a*r*.54,b*r);ctx.stroke();
      }
    }
    if(hasLens&&visible){ctx.font='bold 13px Microsoft YaHei';ctx.fillText(t.label,0,32);}
    ctx.restore();
  }
  window.SkyAtlas={start,markup,drawChart,postcard,navigate,cycle,paint,capture};
})();
