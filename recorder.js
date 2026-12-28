(() => {
  'use strict';
  const archiveKey = 'island-skyguard:sortie:v1';
  const maxFrames = 900, maxEvents = 320, maxArchive = 500000;
  const typeCode = {fighter:0,bomber:1,transport:2,squad:3,flagship:4};
  const groups = {phase:'阶段',radio:'通信',kill:'战斗',deploy:'部署',wingman:'编队',alert:'警报',result:'结局'};
  const eventColour = {phase:'#f2d6a1',radio:'#9abecf',kill:'#ffaa73',deploy:'#8bdfc6',wingman:'#9debd2',alert:'#fa927b',result:'#efd497'};
  const limit = (x,a,b) => Math.min(b,Math.max(a,x));
  const stamp = t => Math.floor(t / 60).toString().padStart(2,'0') + ':' + Math.floor(t % 60).toString().padStart(2,'0');
  const distance = (a,b,f) => a + (b - a) * f;
  const safeText = v => String(v || '').slice(0,125);
  const cleanNumber = n => Math.round(Number.isFinite(n) ? n : 0);

  function readArchive() {
    try {
      const raw = localStorage.getItem(archiveKey);
      if (!raw || raw.length > maxArchive) return null;
      const data = JSON.parse(raw), finite = Number.isFinite;
      if (data.version !== 1 || !data.frames?.length || data.frames.length > maxFrames ||
          !Array.isArray(data.sectors) || data.sectors.length > 8 || !Array.isArray(data.events) ||
          data.events.length > maxEvents || !Array.isArray(data.chapters) || !['lost','won'].includes(data.result)) return null;
      if (!data.frames.every(f => f && [f.t,f.x,f.z,f.y,f.yaw,f.hull,f.kills].every(finite) &&
        Array.isArray(f.hostiles) && f.hostiles.length <= 64 &&
        (!f.patrols||Array.isArray(f.patrols)&&f.patrols.length<=12&&f.patrols.every(v=>Array.isArray(v)&&v.length===4&&v.every(finite)))&&
        f.hostiles.every(e=>Array.isArray(e) && e.length === 4 && e.every(finite)) &&
        (!f.convoy || Array.isArray(f.convoy) && f.convoy.length===4 && f.convoy.every(finite)) &&
        (!f.wing || Array.isArray(f.wing) && f.wing.length===3 && f.wing.every(finite)) &&
        Array.isArray(f.sectors) && f.sectors.length <= 8 && f.sectors.every(v=>Array.isArray(v) && v.length===4 && v.every(finite)))) return null;
      if (!data.sectors.every(v=>v && finite(v.x) && finite(v.z) && typeof v.name==='string') ||
          !data.events.every(v=>v && finite(v.t) && typeof v.message==='string' && Object.hasOwn(groups,v.kind)) ||
          !data.chapters.every(v=>v && finite(v.t) && typeof v.name==='string')) return null;
      return data;
    } catch { return null; }
  }

  // Keep both ends of the sortie when a very long practice session fills its sample budget.
  function thin(frames) {
    return frames.filter((_, i) => i === frames.length - 1 || i % 2 === 0);
  }

  function pack(state, time) {
    const p = state.player;
    const ship=(state.allies||[]).find(a=>a.type==='convoy');
    return {
      t:time, x:cleanNumber(p.x), z:cleanNumber(p.z), y:cleanNumber(p.y), yaw:Math.round(p.yaw*1000)/1000,
      hull:cleanNumber(p.hp), kills:state.kills || 0, phase:state.phase,
      hostiles:state.enemies.filter(e => !e.dead && e.hp > 0).slice(0,64)
        .map(e => [e.id,cleanNumber(e.x),cleanNumber(e.z),typeCode[e.type] ?? 0]),
      ...(state.front?{patrols:state.front.patrols.map(a=>[a.id,cleanNumber(a.x),cleanNumber(a.z),Math.round(a.yaw*100)/100])}:{}),
      ...(ship?{convoy:[cleanNumber(ship.x),cleanNumber(ship.z),cleanNumber(ship.hp/ship.maxHp*100),Math.round(ship.yaw*100)/100]}:{}),
      ...(state.wingman?{wing:[cleanNumber(state.wingman.x),cleanNumber(state.wingman.z),Math.round(state.wingman.yaw*100)/100]}:{}),
      ...(state.secondaryStatus?{secondary:safeText(state.secondaryStatus)}:{}),
      sectors:state.sectors.map(v => [cleanNumber(v.hp),v.units.infantry || 0,v.units.guard || 0,v.units.repair || 0])
    };
  }

  class SkyRecorder {
    constructor(host) {
      this.host = host;
      host.classList.add('sky-recorder');
      host.hidden = true;
      this.archive = readArchive();
      this.touch = 0;
      this.reset();
      this.build();
    }

    reset() {
      this.active = null;
      this.source = null;
      this.radioId = null;
      this.noticeId = null;
      this.phaseId = null;
      this.interval = 1;
      this.lastSample = -Infinity;
    }

    hasRecording() { return !!(this.active?.frames.length || this.archive?.frames.length); }

    record(state, events = [], dt = 0) {
      if (!state?.player || !['playing','paused','command','won','lost'].includes(state.mode)) return;
      if (this.source !== state) {
        this.reset();
        this.source = state;
        this.active = { version:1, frames:[],events:[],chapters:[],sectors:state.sectors.map(v=>({x:v.x,z:v.z,name:v.name})),
          flight:state.operationName||(state.freeFlight?'自由巡航':'岬湾岛防卫战'), difficulty:state.difficulty,result:'',date:new Date().toISOString() };
      }
      const data = this.active;
      if (data.result) return;
      // Simulation time also stays still in the command panel, where deployments can still occur.
      const t = Math.round((state.elapsed || 0) * 100) / 100;
      let important = false;
      const push = (kind,message) => {
        if (!message) return;
        data.events.push({t,kind,message:safeText(message)});
        if (data.events.length > maxEvents) {
          const idx = data.events.findIndex(e => ['radio','alert','kill'].includes(e.kind));
          data.events.splice(idx < 0 ? 0 : idx, 1);
        }
        important = true;
      };
      const chapter=state.front?.wave??state.phase;
      if (this.phaseId !== chapter) {
        this.phaseId = chapter;
        data.chapters.push({t,name:safeText(state.phaseName)});
        push('phase',state.phaseName);
      }
      if (state.radio && this.radioId !== state.radio.id) {
        this.radioId = state.radio.id;
        if (!(events||[]).some(e=>e.kind==='wingman' && e.text===state.radio.text)) push('radio',state.radio.speaker + ' · ' + state.radio.text);
      }
      if (state.notice && this.noticeId !== state.notice.id) {
        this.noticeId = state.notice.id;
        if (state.notice.kind === 'danger') push('alert',state.notice.text);
      }
      for (const e of events || []) {
        if(e.kind==='rescue')push('radio',e.text+' · 已引导救援艇接人');
        if(e.kind==='beacon')push('alert',e.text+' · 发现海上求救信号');
        if (e.kind === 'kill') push('kill','击退 ' + e.text);
        if (e.kind === 'deploy' || e.kind === 'transfer') push('deploy',e.text);
        if (e.kind === 'wingman') push('wingman','云隼二号 · '+e.text);
      }
      const end = state.mode === 'won' || state.mode === 'lost';
      if (end) push('result',state.resultReason || (state.mode === 'won'?'守岛成功':'任务终止'));
      if (important || !data.frames.length || t - this.lastSample >= this.interval) {
        const frame = pack(state,t), last = data.frames.at(-1);
        if (last && last.t === t) data.frames[data.frames.length - 1] = frame;
        else data.frames.push(frame);
        this.lastSample = t;
        if (data.frames.length > maxFrames) {data.frames = thin(data.frames); this.interval = Math.min(60,this.interval * 2);}
      }
      if (end) {
        data.result = state.mode;
        this.archive = data;
        try {
          const saved = {...data};
          let payload = JSON.stringify(saved);
          while (payload.length > maxArchive && saved.frames.length > 2) {
            saved.frames = thin(saved.frames);
            payload = JSON.stringify(saved);
          }
          if (payload.length <= maxArchive) localStorage.setItem(archiveKey,payload);
        } catch { /* Browsers with storage disabled can still replay the in-memory sortie. */ }
      }
    }

    build() {
      const h=this.host;
      h.setAttribute('role','dialog'); h.setAttribute('aria-modal','true'); h.setAttribute('aria-label','架次回放');
      h.innerHTML=`
        <div class="rec-content">
          <header class="rec-header"><div><small>SORTIE RECORDER</small><h2>架次回放</h2></div>
            <button type="button" data-r="close" class="rec-return">返回</button></header>
          <div class="rec-layout">
            <section class="rec-view">
              <div class="rec-plot-title"><h3 data-r="title"></h3><span data-r="outcome"></span></div>
              <div class="rec-map"><canvas aria-label="本架次航迹与战区回放"></canvas>
                <span class="rec-north">N <i></i></span>
                <div class="rec-legend"><span><i></i>本机航迹</span><span><i></i>敌方单位</span><span data-r="shipkey" class="rec-ally-key" hidden><i></i>补给船</span></div>
              </div>
              <div class="rec-telemetry"><div><small>航高</small><strong data-r="alt"></strong></div><div><small>机体</small><strong data-r="hp"></strong></div><div><small>累计击退</small><strong data-r="kills"></strong></div><div><small>当前阶段</small><strong data-r="phase"></strong></div></div>
              <div class="rec-sector-strip" data-r="sectors" aria-label="防区耐久与驻守组数"></div>
              <div class="rec-secondary" data-r="secondary" hidden></div>
              <div class="rec-transport"><div class="rec-play-row"><button data-r="play" type="button">播放</button>
                <output data-r="clock"></output><label>速度 <select data-r="speed" aria-label="回放速度"><option value="1">1×</option><option value="2" selected>2×</option><option value="4">4×</option><option value="8">8×</option></select></label></div>
                <div class="rec-line"><div class="rec-chapters" data-r="chapters"></div><input type="range" data-r="range" step=".05" aria-label="拖动回放时间"></div>
              </div>
            </section>
            <aside class="rec-events"><div class="rec-events-head"><h3>事件记录</h3>
              <select data-r="filter" aria-label="筛选事件"><option value="all">全部事件</option><option value="phase">阶段</option><option value="radio">通信</option><option value="kill">战斗</option><option value="deploy">部署</option><option value="wingman">编队</option><option value="alert">警报</option><option value="result">结局</option></select></div>
              <div class="rec-log" data-r="log"></div>
            </aside>
          </div>
        </div>`;
      const el=this.el=Object.fromEntries(Array.from(h.querySelectorAll('[data-r]'),n=>[n.dataset.r,n]));
      this.canvas=h.querySelector('canvas'); this.map=this.canvas.parentElement;
      el.close.addEventListener('click',()=>this.close());
      el.play.addEventListener('click',()=>{
        if (this.end <= this.start) return;
        if (this.at >= this.end) this.at=this.start;
        this.running=!this.running; this.lastTick=performance.now();this.paint();
      });
      el.range.addEventListener('input',()=>this.seek(+el.range.value));
      el.filter.addEventListener('change',()=>this.buildLog());
      h.addEventListener('keydown',e=>{
        if (e.key==='Escape') {e.preventDefault();e.stopPropagation();this.close();}
        if (e.key==='Tab') {
          const items=Array.from(h.querySelectorAll('button:not(:disabled),select,input:not(:disabled)'));
          if (!items.length) return;
          if (e.shiftKey && document.activeElement===items[0]) {e.preventDefault();items.at(-1).focus();}
          else if (!e.shiftKey && document.activeElement===items.at(-1)) {e.preventDefault();items[0].focus();}
        }
      });
    }

    open(onClose) {
      const view=this.active?.frames.length ? this.active : this.archive;
      if (!view?.frames.length) return false;
      this.hide();
      this.onClose=onClose;this.previousFocus=document.activeElement;
      this.view=view; this.start=view.frames[0].t; this.end=view.frames.at(-1).t;
      this.at=this.start;this.running=false;this.lastTick=performance.now();
      this.bounds = Math.min(4500,Math.max(1020,...view.frames.map(f=>Math.max(Math.abs(f.x),Math.abs(f.z),Math.abs(f.convoy?.[0]||0),Math.abs(f.convoy?.[1]||0),
        ...f.hostiles.map(e=>Math.max(Math.abs(e[1]),Math.abs(e[2]))))))) * 1.08;
      this.el.title.textContent=view.flight;
      this.el.outcome.textContent=view.result==='won'?'守岛成功':view.result==='lost'?'任务终止':'本次出击';
      this.el.filter.value='all';
      this.el.sectors.replaceChildren();
      this.sectorReadouts=view.sectors.map(sector=>{
        const label=document.createElement('span');const value=document.createElement('b');
        label.append(document.createTextNode(sector.name.slice(0,2)+' '),value);this.el.sectors.appendChild(label);
        return value;
      });
      this.el.range.min=String(this.start);this.el.range.max=String(Math.max(this.start+.01,this.end));
      this.el.range.disabled=this.end<=this.start; this.el.play.disabled=this.end<=this.start;
      this.el.chapters.replaceChildren();
      for (const chapter of view.chapters) {
        const mark=document.createElement('i');
        mark.style.left=(100*(chapter.t-this.start)/Math.max(.01,this.end-this.start))+'%';
        mark.title=chapter.name+' · '+stamp(chapter.t);this.el.chapters.appendChild(mark);
      }
      this.host.hidden=false;this.buildLog();this.paint(); this.el.close.focus({preventScroll:true});
      this.frameId=requestAnimationFrame(t=>this.tick(t));
      return true;
    }
    hide() {
      if (this.frameId) cancelAnimationFrame(this.frameId);
      this.frameId=0;this.running=false;this.host.hidden=true;
    }
    close() {
      this.hide();
      if (this.previousFocus?.isConnected && !this.host.contains(this.previousFocus)) this.previousFocus.focus?.({preventScroll:true});
      const callback=this.onClose; this.onClose=null;callback?.();
    }
    seek(time) {this.at=limit(time,this.start,this.end);this.running=false;this.paint();}
    tick(now) {
      if(this.host.hidden)return;
      if(this.running) {
        this.at=Math.min(this.end,this.at+Math.min(.25,(now-this.lastTick)/1000)*(+this.el.speed.value||1));
        if(this.at>=this.end)this.running=false;
      }
      this.lastTick=now;
      const resized=this.map.clientWidth!==this.w || this.map.clientHeight!==this.h;
      if ((this.running || resized || this.lastTime!==this.at) && now-this.touch>45) {this.paint();this.touch=now;}
      this.frameId=requestAnimationFrame(t=>this.tick(t));
    }
    buildLog() {
      this.el.log.replaceChildren(); this.rows=[];
      for (const event of this.view.events) {
        if (this.el.filter.value!=='all' && this.el.filter.value!==event.kind)continue;
        const b=document.createElement('button');b.type='button';b.className='rec-event';
        const time=document.createElement('time');time.textContent=stamp(event.t);
        const name=document.createElement('b');name.textContent=groups[event.kind];name.style.color=eventColour[event.kind];
        const msg=document.createElement('span');msg.textContent=event.message;
        b.append(time,name,msg);b.addEventListener('click',()=>this.seek(event.t));this.el.log.appendChild(b);
        this.rows.push({t:event.t,node:b});
      }
      if (!this.rows.length) {const empty=document.createElement('p');empty.textContent='本架次暂无此类记录';this.el.log.appendChild(empty);}
      this.activeRow=null;this.highlight();
    }
    highlight() {
      let latest=null;
      for (const r of this.rows) {if(r.t>this.at)break;latest=r;}
      if (latest === this.activeRow) return;
      this.activeRow?.node.removeAttribute('aria-current'); latest?.node.setAttribute('aria-current','true');this.activeRow=latest;
    }
    paint() {
      const list=this.view.frames;
      let lo=0,hi=list.length-1;
      while(lo<hi) {const m=Math.ceil((lo+hi)/2);if(list[m].t<=this.at)lo=m;else hi=m-1;}
      const a=list[lo],b=list[Math.min(list.length-1,lo+1)];
      const f=a.phase===b.phase?limit((this.at-a.t)/Math.max(.01,b.t-a.t),0,1):0;
      this.lastTime=this.at;this.el.range.value=String(this.at);this.el.range.setAttribute('aria-valuetext',stamp(this.at));
      this.el.clock.textContent=stamp(this.at)+' / '+stamp(this.end);
      this.el.play.textContent=this.running?'暂停':this.at>=this.end&&this.end>this.start?'重播':'播放';
      this.el.alt.textContent=Math.round(distance(a.y,b.y,f))+' m';
      this.el.hp.textContent=a.hull+'%';this.el.kills.textContent=String(a.kills);
      this.el.shipkey.hidden=!a.convoy;this.el.secondary.hidden=!a.secondary;this.el.secondary.textContent=a.secondary||'';
      a.sectors.forEach(([hp,infantry,guard,repair],i)=>{
        const out=this.sectorReadouts[i];
        if (out) {out.textContent=hp+'% · '+(infantry+guard+repair)+'组';out.dataset.lost=String(hp<=0);}
      });
      this.el.phase.textContent=this.view.chapters.filter(c=>c.t<=this.at).at(-1)?.name || '—';
      this.highlight();this.draw(a,b,f,lo);
    }
    draw(a,b,mix,index) {
      const ctx=this.canvas.getContext('2d'), w=this.map.clientWidth,h=this.map.clientHeight;
      if (!w||!h)return;
      const dpr=Math.min(2,devicePixelRatio||1);
      if (this.w!==w||this.h!==h||this.dpr!==dpr) {
        this.w=w;this.h=h;this.dpr=dpr;this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const sc=Math.min(w,h)/(this.bounds*2),xy=(x,z)=>[w/2+x*sc,h/2+z*sc];
      const key=[w,h,dpr,sc].join(',');
      if(this.chartKey!==key){
        this.chartKey=key;this.chartCache ||= document.createElement('canvas');
        window.SkyChartTerrain.draw(this.chartCache,{w,h,dpr,scale:sc,ox:w/2,oy:h/2,mode:'replay',sectors:this.view.sectors});
      }
      ctx.drawImage(this.chartCache,0,0,w,h);
      // Stage transitions regroup the aircraft, so each stage starts a fresh track.
      ctx.strokeStyle='#95e6d4';ctx.lineWidth=1.6;ctx.beginPath();
      const frames=this.view.frames;
      for (let i=0;i<=index;i++) {
        const frame=frames[i],p=xy(frame.x,frame.z);
        if (i===0||frames[i-1].phase!==frame.phase)ctx.moveTo(...p);else ctx.lineTo(...p);
      }
      const pos=xy(distance(a.x,b.x,mix),distance(a.z,b.z,mix));ctx.lineTo(...pos);ctx.stroke();
      if(a.convoy){
        const [x,z,pct,heading]=a.convoy, nextShip=b.convoy||a.convoy;
        const ship=xy(distance(x,nextShip[0],mix),distance(z,nextShip[1],mix));
        ctx.save();ctx.strokeStyle='#8ecbf4';ctx.lineWidth=1.4;ctx.setLineDash([3,3]);ctx.beginPath();
        let pen=false;
        for(let i=0;i<=index;i++){
          const c=frames[i].convoy;
          if(!c){pen=false;continue;}
          const point=xy(c[0],c[1]);if(pen)ctx.lineTo(...point);else ctx.moveTo(...point);pen=true;
        }
        ctx.lineTo(...ship);ctx.stroke();ctx.restore();ctx.save();ctx.translate(...ship);ctx.rotate(heading);
        ctx.fillStyle='#a8dafa';ctx.strokeStyle='#104263';ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(4,-3);
        ctx.lineTo(4,6);ctx.lineTo(-4,6);ctx.lineTo(-4,-3);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
        ctx.fillStyle='#bbddf4';ctx.font='11px "Microsoft YaHei",sans-serif';ctx.fillText('青潮号 '+pct+'%',ship[0]+6,ship[1]-4);
      }
      this.view.sectors.forEach((sec,i)=>{
        const p=xy(sec.x,sec.z),hp=a.sectors[i]?.[0]||0;
        ctx.fillStyle=hp<=0?'#dc8c76':'#b3d1ba';ctx.fillRect(p[0]-2.2,p[1]-2.2,4.4,4.4);
        ctx.fillStyle='#cfdfd5';ctx.font='10px "Microsoft YaHei",sans-serif';
        ctx.fillText(sec.name.slice(0,2),p[0]+4,p[1]-4);
      });
      const next=new Map(b.hostiles.map(v=>[v[0],v]));
      for(const v of a.hostiles) {
        const nv=next.get(v[0])||v,p=xy(distance(v[1],nv[1],mix),distance(v[2],nv[2],mix));
        ctx.save();ctx.translate(...p);ctx.fillStyle='#f6aa7d';ctx.strokeStyle='#f6aa7d';ctx.lineWidth=1.3;
        if(v[3]<2){ctx.beginPath();ctx.moveTo(0,-4);ctx.lineTo(4,3);ctx.lineTo(-4,3);ctx.closePath();ctx.stroke();}
        else if(v[3]===3)ctx.fillRect(-2.5,-2.5,5,5);
        else{ctx.rotate(Math.PI/4);const size=v[3]===4?7:5;ctx.strokeRect(-size/2,-size/2,size,size);}
        ctx.restore();
      }
      const yaw=a.yaw+Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw))*mix;
      for(const v of a.patrols||[]){
        const nv=b.patrols?.find(t=>t[0]===v[0])||v;
        ctx.save();ctx.translate(...xy(distance(v[1],nv[1],mix),distance(v[2],nv[2],mix)));
        ctx.rotate(v[3]);ctx.strokeStyle='#89deeb';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(-3,3);ctx.lineTo(0,-4);ctx.lineTo(3,3);ctx.stroke();ctx.restore();
      }
      if(a.wing){
        const nw=b.wing||a.wing, wp=xy(distance(a.wing[0],nw[0],mix),distance(a.wing[1],nw[1],mix));
        ctx.save();ctx.translate(...wp);ctx.rotate(a.wing[2]);ctx.strokeStyle='#86e0c9';ctx.lineWidth=1.4;
        ctx.beginPath();ctx.moveTo(-4,4);ctx.lineTo(0,-5);ctx.lineTo(4,4);ctx.stroke();ctx.restore();
        ctx.fillStyle='#a0dfca';ctx.font='10px "Microsoft YaHei",sans-serif';ctx.fillText('二号',wp[0]+4,wp[1]+11);
      }
      ctx.save();ctx.translate(...pos);ctx.rotate(yaw);ctx.beginPath();
      ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);ctx.closePath();
      ctx.fillStyle='#f3efcc';ctx.fill();ctx.strokeStyle='#183235';ctx.stroke();ctx.restore();
    }
  }
  window.SkyRecorder=SkyRecorder;
})();
