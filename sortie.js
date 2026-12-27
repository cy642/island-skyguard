/* In-flight navigation and time trials. The map uses the playable coastline. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const {clock,record,routes}=SkyRush;
  const coast=new Path2D();
  for(let i=0;i<=144;i++){
    const point=SkyIsland.shorePoint(Math.PI*i/72);
    if(i===0)coast.moveTo(point.x,point.z);else coast.lineTo(point.x,point.z);
  }
  coast.closePath();
  const outer=new Path2D();
  SkyIsland.traceIslands(outer);
  function drawMap(canvas,course,index=0,player=null){
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    c.save();c.clearRect(0,0,w,h);
    c.fillStyle='#091d28db';c.fillRect(0,0,w,h);
    c.strokeStyle='#93bbc218';c.lineWidth=1;c.beginPath();
    for(let x=0;x<w;x+=32){c.moveTo(x,0);c.lineTo(x,h);}
    for(let y=0;y<h;y+=32){c.moveTo(0,y);c.lineTo(w,y);}
    c.stroke();
    const pts=course.points,xs=pts.map(p=>p[0]),zs=pts.map(p=>p[2]);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
    const k=Math.min((w-38)/(right-left),(h-38)/(bottom-top));
    c.translate(w/2-(right+left)*.5*k,h/2-(bottom+top)*.5*k);c.scale(k,k);
    c.fillStyle='#34554e';c.strokeStyle='#85b4a5';c.lineWidth=1.6/k;c.fill(coast);c.stroke(coast);
    c.fill(outer,'evenodd');c.stroke(outer);
    c.fillStyle='#d9d0ad';c.fillRect(-1381,-391,22,782);
    for(const [x,z] of SkyIsland.windFarm)c.fillRect(x-10,z-10,20,20);
    for(const scale of [.79,.56,.33]){
      c.save();c.scale(scale,scale);c.strokeStyle='#83b2a63b';c.stroke(coast);c.restore();
    }
    const dot=(x,z,r,color)=>{
      c.beginPath();c.fillStyle=color;c.arc(x,z,r/k,0,Math.PI*2);c.fill();
    };
    c.lineWidth=2.75/k;
    for(let i=1;i<pts.length;i++){
      const [x,,z]=pts[i],[a,,b]=pts[i-1];
      c.beginPath();c.moveTo(a,b);c.lineTo(x,z);
      c.strokeStyle=i<=index?'#73908c':i===index+1?'#ffbc56':'#92ded9';c.stroke();
      dot(x,z,i===index+1?7:3.8,i===index+1?'#ffb650':'#aff7e7');
    }
    dot(pts[0][0],pts[0][2],5,'white');
    if(player){
      c.translate(player.x,player.z);c.rotate(player.yaw);c.scale(1/k,1/k);
      c.beginPath();c.moveTo(0,-14);c.lineTo(10,11);c.lineTo(0,6);c.lineTo(-10,11);c.closePath();
      c.fillStyle='#fff';c.strokeStyle='#0e2d37';c.lineWidth=2;c.stroke();c.fill();
    }
    c.restore();
  }
  function coursePicker(){
    const cards=routes.map((route,i)=>{
      const best=record(route);
      return '<button class="route-option" data-action="race-'+i+'"><canvas width="400" height="230" aria-hidden="true"></canvas><span>'+
        '<small>'+route.type+'　·　'+(route.points.length-1)+' 道航门</small><b>'+route.name+'</b>'+
        '<span>'+route.intro+'</span><em>'+(best?'个人最佳　'+clock(best.time):'金牌　'+clock(route.gold))+'</em></span></button>';
    }).join('');
    return '<div class="route-picker">'+cards+'</div><p class="route-help">选择航线即起飞。左右转向穿过金色航门，松开俯仰可辅助调高。精准穿心补充储能，下一次可追赶自己的最佳航迹。</p>';
  }
  function raceResult(s,button,row){
    const r=s.race,done=s.mode==='won',course=r.course;
    const rank=!done?'试飞超时':r.elapsed<=course.gold?'金牌':r.elapsed<=course.silver?'银牌':'铜牌';
    const lead=r.best?r.best.time-r.elapsed:0;
    const sub=!done?'本次通过 '+r.index+' 道航门':r.unsaved?'本机存储不可用':r.newBest?(r.best?'刷新纪录　快了 '+lead.toFixed(2)+' 秒':'首次完成，已记录飞行航迹'):'比个人最佳慢 '+(-lead).toFixed(2)+' 秒';
    const splits=r.results.map((s,i)=>'<i class="'+(s.perfect?'perfect':'')+'" title="第 '+(i+1)+' 门，偏心 '+Math.round(s.miss)+' 米"></i>').join('');
    const next=(routes.indexOf(course)+1)%routes.length;
    return '<div class="finish-time"><b>'+clock(r.elapsed)+'</b><span>'+rank+'</span></div><p class="dialog-text">'+sub+'</p>'+
      '<div class="course-track finish-track">'+splits+'</div><div class="debrief-grid">'+
      [['精准穿越',r.perfect+' / '+r.gates.length],['最长连击',r.bestChain],['回退罚时',r.penalty+' 秒'],['技术得分',s.score]].map(([a,b])=>'<div><span>'+a+'</span><strong>'+b+'</strong></div>').join('')+
      '</div>'+row(button('race-'+routes.indexOf(course),'再飞一次',true),button('race-'+next,'下一条航线'),button('hangar','返回机库'));
  }
  function quickPanel(game){
    const s=game.state;
    const lines=s.sectors.map(sec=>{
      const label=sec.lost?'失守':sec.threat>0?'告急':'驻守';
      const buttons=Object.entries(game.unitCatalog).map(([kind,unit])=>{
        const full=game.availableSlots(sec,kind)<=0;
        const disabled=full||sec.lost||s.resources<unit.cost;
        const title=kind==='repair'?'抢修':kind==='guard'?'警戒':'步兵';
        return '<button data-action="send-'+sec.id+'-'+kind+'" '+(disabled?'disabled':'')+'>'+title+
          '<small>'+(full?'已满':unit.cost+' 点')+'</small></button>';
      }).join('');
      return '<div class="dispatch-row"><span><b>'+sec.name+'</b><small>'+label+'　'+Math.round(sec.hp)+'%</small>'+
        '<i><i style="width:'+Math.max(0,Math.round(sec.hp))+'%"></i></i></span>'+buttons+'</div>';
    }).join('');
    return '<p class="dialog-text">可用 '+s.resources+' 指挥点。选定增援后立即返回飞行。</p>'+lines;
  }
  let lastRace=null,lastIndex=-1,mapTick=-1;
  function raceHUD(s,scene,c,w,h){
    const r=s.race,g=r.gates[r.index],p=s.player;
    if(!g)return;
    if(lastRace!==r){
      lastRace=r;mapTick=-1;lastIndex=-1;
      $('courseTrack').innerHTML=r.gates.map(()=>'<i></i>').join('');
      $('courseRecord').textContent=r.best?'个人最佳　'+clock(r.best.time):'金牌　'+clock(r.course.gold);
    }
    if(lastIndex!==r.index){
      lastIndex=r.index;
      $('courseName').textContent=r.course.name+'　'+(r.index+1)+' / '+r.gates.length;
      for(const [i,seg] of [...$('courseTrack').children].entries()){
        seg.className=i===r.index?'current':i<r.index?(r.results[i].perfect?'perfect':'pass'):'';
      }
    }
    if(mapTick<0||s.elapsed-mapTick>.07){
      drawMap($('routeMap'),r.course,r.index,p);mapTick=s.elapsed;
    }
    $('raceTime').textContent=clock(r.elapsed);
    const dx=g.x-p.x,dz=g.z-p.z,dist=Math.hypot(dx,dz),angle=Math.atan2(dx,-dz)-p.yaw;
    const rel=Math.atan2(Math.sin(angle),Math.cos(angle));
    const projection=scene.project(g.x,g.y,g.z);
    const behind=r.missed||r.wrongWay>.42;
    const message=$('raceTip');
    if(r.lead>0)message.textContent='准备起飞　'+Math.ceil(r.lead);
    else if(behind)message.textContent='偏离航线　按 R 回到上一门';
    else if(r.feedback?.end>s.elapsed){
      const delta=r.feedback.delta;
      message.textContent=r.feedback.text+(delta==null?'':'　'+(delta>0?'+':'')+delta.toFixed(2)+' s');
    }else if(r.index<2)message.textContent=matchMedia('(pointer:coarse)').matches?'摇杆转向　按住加力提速':'鼠标转向　空格加速　B 减速';
    else message.textContent='';
    message.hidden=!message.textContent;
    const center=projection.visible&&projection.x>55&&projection.x<w-55&&projection.y>74&&projection.y<h-80;
    const x=center?projection.x:w/2+Math.sign(rel||1)*Math.min(w*.33,340);
    const y=center?Math.max(65,projection.y-Math.min(140,h*g.r/(dist+30)) - 20):h*.42;
    const distance=Math.round(dist)+' m';
    c.save();c.textAlign='center';c.textBaseline='middle';c.font='700 13px Consolas, Microsoft YaHei';
    c.fillStyle='#11252dd9';c.fillRect(x-44,y-11,88,22);c.fillStyle='#ffdb96';
    c.fillText(center?distance:rel<0?'◀ '+distance:distance+' ▶',x,y);
    const n=r.gates[r.index+1];
    if(n&&dist<220){
      const a=Math.atan2(n.x-g.x,g.z-n.z)-p.yaw,turn=Math.atan2(Math.sin(a),Math.cos(a));
      if(Math.abs(turn)>.24){
        c.fillStyle='#fff6dc';c.fillText(turn<0?'‹ 下门左转':'下门右转 ›',x,y-21);
      }
    }
    c.restore();
  }
  window.SkySortie={coursePicker,drawMap,raceResult,quickPanel,raceHUD};
})();
