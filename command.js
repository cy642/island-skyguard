(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const letters = ['A', 'B', 'C'];
  const types = ['infantry', 'guard', 'repair'];
  const fallbackNames = { infantry: '岛防步兵班', guard: '防空警戒组', repair: '工程抢修队' };
  const signalColour = '#95ebda';
  const threatColour = '#ffa971';

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  class SkyCommand {
    constructor(host, game, handlers = {}) {
      this.host = host;
      this.game = game;
      this.handlers = handlers;
      this.cache = document.createElement('canvas');
      this.geometry = '';
      this.signature = '';
      this.lastFrame = -Infinity;
      this.zoomIndex=0;this.zoomLevels=[1,1.45,2.05,2.85];this.pan={x:0,z:0};
      this.mapDrag=null;this.mapFrame=0;
      this.selected = null;
      this.nodes = new Map();
      this.actionNodes = new Map();
      this.build();
    }

    build() {
      const host = this.host;
      host.setAttribute('aria-label', '岛防指挥');
      host.setAttribute('role', 'dialog');
      host.setAttribute('aria-modal', 'true');
      host.innerHTML = `
        <div class="cmd-shell">
          <header class="cmd-header">
            <div class="cmd-heading"><span class="cmd-system">ISLAND COMMAND</span><h2>岛防指挥</h2></div>
            <div class="cmd-top-actions"><div class="cmd-budget"><span>增援点数</span><strong data-cmd="credits"></strong></div>
              <button type="button" class="cmd-back" data-cmd="back">返回飞行</button></div>
          </header>
          <div class="cmd-layout">
            <section class="cmd-chart" aria-label="战区地图">
              <div class="cmd-chart-head"><div><span class="cmd-live"></span><b>岬湾岛态势</b></div><span data-cmd="phase"></span></div>
              <div class="cmd-mapstage">
                <canvas aria-hidden="true"></canvas><div class="cmd-markers"></div>
                <div class="cmd-zoom" aria-label="地图缩放">
                  <button type="button" data-cmd="zoomout" aria-label="缩小地图">−</button>
                  <button type="button" data-cmd="fit" aria-label="恢复全图">全图</button>
                  <button type="button" data-cmd="zoomin" aria-label="放大所选防区">+</button>
                </div>
                <div class="cmd-compass" aria-label="上方为北"><b>N</b><i></i></div>
                <div class="cmd-maplegend"><span><i class="cmd-key-friendly"></i>守军</span><span><i class="cmd-key-hostile"></i>来袭单位</span><span data-cmd="shipkey" hidden><i class="cmd-key-ship"></i>补给船</span></div>
              </div>
              <div class="cmd-roster" aria-label="选择防区"></div>
              <div class="cmd-mission-info" data-cmd="secondary" hidden></div>
              <div class="cmd-march" data-cmd="march" hidden></div>
            </section>
            <aside class="cmd-inspector" aria-label="防区部署">
              <div class="cmd-inspector-heading"><span class="cmd-sector-code" data-cmd="letter"></span><div><h3 data-cmd="sector"></h3><span class="cmd-threat" data-cmd="threat"></span></div></div>
              <div class="cmd-hp"><div><span>设施完整度</span><b data-cmd="hp"></b></div><div class="cmd-hp-track"><i data-cmd="hpfill"></i></div></div>
              <div class="cmd-tabs" aria-label="增援方式"><button type="button" data-cmd="buytab" aria-pressed="true">派遣增援</button><button type="button" data-cmd="movetab" aria-pressed="false">调动驻军</button></div>
              <div class="cmd-unit-list" data-cmd="buy"></div>
              <div class="cmd-transfer" data-cmd="move" hidden>
                <label>调出单位<select data-cmd="type" aria-label="调出单位"></select></label>
                <label>目的阵地<select data-cmd="to" aria-label="目的阵地"></select></label>
                <button type="button" data-cmd="send">调动一组</button><small data-cmd="hint"></small>
              </div>
              <div class="cmd-report" role="status" aria-live="polite" data-cmd="report"></div>
            </aside>
          </div>
        </div>`;
      this.parts = Object.fromEntries(Array.from(host.querySelectorAll('[data-cmd]'), n => [n.dataset.cmd, n]));
      this.parts.back.addEventListener('click', () => this.handlers.close?.());
      this.parts.buytab.addEventListener('click',()=>this.switchOrder(false));
      this.parts.movetab.addEventListener('click',()=>this.switchOrder(true));
      this.parts.type.addEventListener('change',()=>this.refreshNow());
      this.parts.to.addEventListener('change',()=>this.refreshNow());
      this.parts.send.addEventListener('click',()=>{
        if (!this.parts.send.disabled) this.ack(this.game.transfer(this.selected,this.parts.to.value,this.parts.type.value));
      });
      this.stage = host.querySelector('.cmd-mapstage');
      this.canvas = this.stage.querySelector('canvas');
      this.markerLayer = host.querySelector('.cmd-markers');
      this.parts.zoomin.addEventListener('click',()=>this.mapZoom(1));
      this.parts.zoomout.addEventListener('click',()=>this.mapZoom(-1));
      this.parts.fit.addEventListener('click',()=>{this.zoomIndex=0;this.pan={x:0,z:0};this.requestMap();});
      this.stage.addEventListener('pointerdown',e=>{
        if(!this.zoomIndex||e.button!==0||e.target.closest('button'))return;
        e.preventDefault();this.stage.setPointerCapture(e.pointerId);
        this.mapDrag={id:e.pointerId,x:e.clientX,y:e.clientY,center:{...this.pan}};
      });
      this.stage.addEventListener('pointermove',e=>{
        const d=this.mapDrag;if(!d||d.id!==e.pointerId||!this.mapScale)return;
        this.pan.x=Math.max(-2600,Math.min(2600,d.center.x-(e.clientX-d.x)/this.mapScale));
        this.pan.z=Math.max(-2600,Math.min(2600,d.center.z-(e.clientY-d.y)/this.mapScale));
        this.requestMap();
      });
      this.stage.addEventListener('lostpointercapture',()=>{this.mapDrag=null;});
      this.roster = host.querySelector('.cmd-roster');
      const unitList = host.querySelector('.cmd-unit-list');
      types.forEach(type => {
        const button = element('button', 'cmd-unit');
        button.type = 'button';
        const icon = element('span', 'cmd-unit-icon cmd-icon-' + type);
        icon.setAttribute('aria-hidden', 'true');
        icon.appendChild(element('i'));
        const text = element('span', 'cmd-unit-label');
        const name = element('strong');
        const description = element('small');
        text.append(name, description);
        const meta = element('span', 'cmd-unit-meta');
        const cost = element('b');
        const count = element('small');
        meta.append(cost, count);
        button.append(icon, text, meta);
        button.addEventListener('click', () => this.deploy(type));
        unitList.appendChild(button);
        this.actionNodes.set(type, {button, name, description, cost, count});
      });
      host.addEventListener('keydown', e => {
        if(e.key !== 'Tab') return;
        const focusable = Array.from(host.querySelectorAll('button:not([disabled]),select:not([disabled])')).filter(n=>n.offsetWidth);
        if(!focusable.length) return;
        if(e.shiftKey && document.activeElement === focusable[0]){
          e.preventDefault(); focusable.at(-1).focus();
        } else if(!e.shiftKey && document.activeElement === focusable.at(-1)){
          e.preventDefault(); focusable[0].focus();
        }
      });
    }

    show() {
      this.previousFocus = document.activeElement;
      this.host.hidden = false;
      this.signature = '';
      this.lastFrame = -Infinity;
      this.parts.report.textContent = '';
      this.moving = false;
      this.zoomIndex=0;this.pan={x:0,z:0};this.mapDrag=null;
      this.update();
      this.parts.back.focus({preventScroll:true});
    }

    hide() {
      this.host.hidden = true;
      if(this.mapFrame){cancelAnimationFrame(this.mapFrame);this.mapFrame=0;}
      this.mapDrag=null;
      if (this.previousFocus?.isConnected && !this.host.contains(this.previousFocus)) {
        this.previousFocus.focus?.({preventScroll:true});
      }
    }

    choose(id) {
      this.selected = id;
      if(this.zoomIndex)this.focusSector();
      this.parts.report.textContent = '';
      this.refreshNow();
    }

    focusSector(){
      const s=this.game.state,active=s.sectors.find(t=>t.id===this.selected);
      if(!active)return;
      const escort=s.allies?.some(a=>a.type==='convoy');
      this.pan={x:active.x-(escort?270:0),z:active.z-(escort?280:0)};
    }
    mapZoom(direction){
      const last=this.zoomIndex;
      this.zoomIndex=Math.max(0,Math.min(this.zoomLevels.length-1,last+direction));
      if(!this.zoomIndex)this.pan={x:0,z:0};
      else if(!last)this.focusSector();
      this.requestMap();
    }
    requestMap(){
      if(this.mapFrame)return;
      this.mapFrame=requestAnimationFrame(()=>{this.mapFrame=0;this.lastFrame=-Infinity;this.update();});
    }

    deploy(type) {
      this.ack(this.game.deploy(this.selected, type));
    }

    ack(response) {
      if (!response) return;
      this.parts.report.textContent = response.message;
      this.parts.report.dataset.ok = String(response.ok);
      this.handlers.feedback?.(response.message, response.ok);
      this.refreshNow();
    }

    switchOrder(moving) {
      this.moving = moving;
      this.parts.report.textContent = '';
      this.refreshNow();
    }

    setOptions(select, items) {
      const previous = select.value;
      select.replaceChildren(...items.map(item=>{
        const option = element('option','',item.text); option.value=item.id;option.disabled=item.disabled;return option;
      }));
      const valid=items.filter(item=>!item.disabled);
      select.value=valid.some(item=>item.id===previous)?previous:valid[0]?.id||'';
      select.disabled=!valid.length;
    }

    updateTransfer(s,active,catalog,orders) {
      const p=this.parts;
      p.buytab.setAttribute('aria-pressed',String(!this.moving));
      p.movetab.setAttribute('aria-pressed',String(!!this.moving));
      p.buy.hidden=!!this.moving;p.move.hidden=!this.moving;
      p.secondary.textContent=s.secondaryStatus||'';p.secondary.hidden=!s.secondaryStatus;
      p.shipkey.hidden=!(s.allies||[]).some(a=>a.type==='convoy');
      const sectorName=id=>s.sectors.find(v=>v.id===id)?.name.slice(0,2)||id;
      p.march.hidden=!orders.length;
      if(orders.length){
        const title=element('strong','','在途调动');
        p.march.replaceChildren(title,...orders.map(o=>element('span','',
          sectorName(o.fromId)+' 至 '+sectorName(o.toId)+' · '+(catalog[o.unitType]?.name||'驻军')+' · '+Math.ceil(o.eta)+'秒')));
      }
      if (!this.moving) return;
      const inbound=(sec,t)=>orders.filter(o=>o.toId===sec.id && o.unitType===t).length;
      this.setOptions(p.type,types.map(t=>({id:t,text:(catalog[t]?.name||fallbackNames[t])+' · '+active.units[t]+'组',
        disabled:active.lost||!active.units[t]})));
      const t=p.type.value;
      this.setOptions(p.to,s.sectors.filter(sec=>sec.id!==active.id).map(sec=>{
        const cap=catalog[t]?.cap||0,used=t?(sec.units[t]||0)+inbound(sec,t):0;
        return {id:sec.id,text:sec.name+(sec.lost?' · 已失守':t?' · '+used+'/'+cap+'组':''),
          disabled:sec.lost||!t||used>=cap};
      }));
      const dest=s.sectors.find(sec=>sec.id===p.to.value);
      p.send.disabled=!t||!dest||active.lost||typeof this.game.transfer!=='function';
      const travel=dest&&this.game.travelTime?Math.ceil(this.game.travelTime(active,dest)):null;
      p.hint.textContent=active.lost?'阵地已失守':!t?'本区没有可调出的驻军。':!dest?'其余阵地已失守或没有空位。':
        '调防消耗 0 点，返回飞行后'+(travel?'约 '+travel+' 秒抵达。':'开始行进。');
    }

    refreshNow() {
      this.lastFrame = -Infinity;
      this.signature = '';
      this.update();
    }

    sectorNodes(sector, index) {
      let pair = this.nodes.get(sector.id);
      if (pair) return pair;
      const code = letters[index] || String(index + 1);
      const marker = element('button', 'cmd-marker');
      marker.type = 'button';
      marker.append(element('span', 'cmd-marker-symbol', code));
      marker.addEventListener('click', () => this.choose(sector.id));
      const row = element('button', 'cmd-roster-item');
      row.type = 'button';
      const label = element('b', '', code);
      const data = element('span');
      const name = element('strong'), units = element('small');
      data.append(name, units);
      row.append(label, data);
      row.addEventListener('click', () => this.choose(sector.id));
      this.roster.appendChild(row);
      this.markerLayer.appendChild(marker);
      pair = {marker, row, name, units, code};
      this.nodes.set(sector.id, pair);
      return pair;
    }

    update() {
      if (this.host.hidden) return;
      const now = performance.now();
      if (now - this.lastFrame < 90) return;
      this.lastFrame = now;
      const s = this.game.state;
      const sectors = s.sectors || [];
      if (!sectors.length) return;
      const active = sectors.find(v => v.id === this.selected) || sectors.find(v => !v.lost) || sectors[0];
      this.selected = active.id;
      const credits = Math.floor(s.resources ?? s.credits ?? 0);
      const orders=s.transfers||[];
      const signature = [this.selected, credits, s.phaseName,s.secondaryStatus,this.moving,
        ...orders.map(o=>[o.id,o.fromId,o.toId,o.unitType,Math.ceil(o.eta)].join('-')), ...sectors.map(v =>
        [v.id,v.name,Math.ceil(v.hp),v.threat,v.lost,...types.map(t => v.units[t] || 0)].join('-'))].join('|');
      if (signature !== this.signature) {
        this.signature = signature;
        this.parts.credits.textContent = credits;
        this.parts.phase.textContent = s.phaseName || '岬湾岛防卫战';
        const present = new Set(sectors.map(v => v.id));
        for (const [id, node] of this.nodes) {
          if (present.has(id)) continue;
          node.marker.remove(); node.row.remove(); this.nodes.delete(id);
        }
        sectors.forEach((v, i) => {
          const n = this.sectorNodes(v, i);
          n.name.textContent = v.name;
          n.units.textContent = v.lost ? '设施失守' : '驻防 ' + types.reduce((sum,t) => sum + (v.units[t] || 0), 0) + ' 组';
          const title = v.name + '，' + n.units.textContent;
          [n.marker,n.row].forEach(button => {
            button.dataset.selected = String(v.id === this.selected);
            button.dataset.danger = String(!!v.threat || !!v.lost);
            button.setAttribute('aria-pressed', String(v.id === this.selected));
            button.setAttribute('aria-label', title);
          });
          n.marker.title = title;
        });
        const hp = Math.max(0, Math.min(100, Math.ceil(active.hp / (active.maxHp || 100) * 100)));
        this.parts.letter.textContent = this.nodes.get(active.id).code;
        this.parts.sector.textContent = active.name;
        this.parts.threat.textContent = active.lost ? '设施失守' : active.threat ? active.threat + ' 个来袭单位' : '防区稳定';
        this.parts.threat.dataset.danger = String(!!active.threat || !!active.lost);
        this.parts.hp.textContent = hp + '%';
        this.parts.hpfill.style.width = hp + '%';
        this.parts.hpfill.dataset.low = String(hp < 40);
        const catalog = window.SkyUnitTypes || {};
        this.updateTransfer(s,active,catalog,orders);
        types.forEach(t => {
          const n = this.actionNodes.get(t);
          const unit = catalog[t];
          n.name.textContent = unit?.name || fallbackNames[t];
          n.description.textContent = unit?.description || '';
          const count = active.units[t] || 0;
          const incoming=orders.filter(o=>o.toId===active.id&&o.unitType===t).length;
          const occupied=count+incoming;
          const shortfall = unit && !active.lost && occupied < unit.cap && credits < unit.cost ? unit.cost - credits : 0;
          n.count.textContent = unit ? '已驻 ' + count + '/' + unit.cap : '已驻 ' + count;
          if (incoming) n.count.textContent += ' · 在途'+incoming;
          n.cost.textContent = active.lost ? '失守' : unit && occupied >= unit.cap ? '满编' : unit ? unit.cost + ' 点' : '—';
          if (shortfall) n.count.textContent += ' · 差' + shortfall + '点';
          n.button.disabled = !unit || active.lost || occupied >= unit.cap || credits < unit.cost;
          n.button.title = active.lost ? '该设施已失守' : unit && credits < unit.cost ? '增援点数不足' : n.name.textContent;
        });
      }
      this.drawMap(s, sectors, now);
    }

    drawMap(state, sectors, now) {
      const w = this.stage.clientWidth, h = this.stage.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const convoy=(state.allies||[]).find(a=>a.type==='convoy');
      const scale = (convoy?Math.min(w/1970,h/1500):Math.min(w/1170,h/825))*this.zoomLevels[this.zoomIndex];
      this.mapScale=scale;
      const ox=w*.5-((convoy?270:0)+this.pan.x)*scale,oy=h*.51-((convoy?280:0)+this.pan.z)*scale;
      const convert = (x,z)=>({x:ox+x*scale,y:oy+z*scale});
      const geometry = [w,h,dpr,scale,ox,oy].join(',');
      if (this.geometry !== geometry) {
        this.geometry = geometry;
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
        window.SkyChartTerrain.draw(this.cache,{w,h,dpr,scale,ox,oy,mode:'command',sectors});
        this.parts.zoomout.disabled=this.zoomIndex===0;
        this.parts.zoomin.disabled=this.zoomIndex===this.zoomLevels.length-1;
        this.stage.dataset.zoomed=String(this.zoomIndex>0);
      }
      const ctx = this.canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(this.cache, 0, 0, w, h);
      for(const order of state.transfers||[]){
        const origin=sectors.find(v=>v.id===order.fromId),dest=sectors.find(v=>v.id===order.toId);
        if (!origin||!dest) continue;
        const from=convert(order.legX??origin.x,order.legZ??origin.z),to=convert(dest.x,dest.z),here=convert(order.x??origin.x,order.z??origin.z);
        ctx.save();ctx.strokeStyle='#a9d4ad';ctx.lineWidth=1.2;ctx.setLineDash([4,5]);ctx.beginPath();
        ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();ctx.restore();
        ctx.fillStyle='#d6edb6';ctx.fillRect(here.x-2,here.y-2,4,4);
      }
      if (convoy){
        const p=convert(convoy.x,convoy.z);
        ctx.save();ctx.strokeStyle='#8cc8f0';ctx.lineWidth=1.2;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(p.x,p.y);
        [[900,650],[717,370],[560,190],[437,100]].slice(convoy.leg||0).forEach(([x,z])=>{const t=convert(x,z);ctx.lineTo(t.x,t.y);});
        ctx.stroke();ctx.restore();ctx.save();ctx.translate(p.x,p.y);ctx.rotate(convoy.yaw||0);
        ctx.fillStyle='#a2dafa';ctx.strokeStyle='#15394d';ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(4,-3);
        ctx.lineTo(4,6);ctx.lineTo(-4,6);ctx.lineTo(-4,-3);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
        ctx.fillStyle='#c5eaff';ctx.font='600 12px "Microsoft YaHei",sans-serif';
        ctx.fillText('青潮号',p.x+8,p.y-5);
      }
      sectors.forEach(v => {
        const p = convert(v.x,v.z), n = this.nodes.get(v.id);
        if (!n) return;
        const selected = v.id === this.selected;
        n.marker.style.left = p.x + 'px';
        n.marker.style.top = p.y + 'px';
        n.marker.hidden=p.x<0||p.x>w||p.y<0||p.y>h;
        if (selected) {
          const wave = (now / 2800) % 1;
          ctx.strokeStyle = 'rgba(129,235,215,' + (.4 * (1-wave)) + ')';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 20 + wave * 24, 0, TAU);
          ctx.stroke();
        }
        let index = 0;
        for (const t of types) {
          for (let u = 0; u < (v.units[t] || 0); u++) {
            const angle = Math.PI * .1 + index++ * .35;
            const ux = p.x + Math.cos(angle) * 28, uy = p.y + Math.sin(angle) * 28;
            ctx.fillStyle = signalColour;
            ctx.strokeStyle = signalColour;
            ctx.lineWidth = 1.2;
            if (t === 'guard') {
              ctx.beginPath(); ctx.arc(ux,uy,2.1,0,TAU); ctx.stroke();
            } else if (t === 'repair') {
              ctx.fillRect(ux - 2.5,uy - .7,5,1.4); ctx.fillRect(ux - .7,uy - 2.5,1.4,5);
            } else {
              ctx.fillRect(ux - 1.5, uy - 1.5, 3, 3);
            }
          }
        }
      });
      ctx.lineWidth = 1.4;
      (state.enemies || []).forEach(e => {
        if (e.hp <= 0) return;
        const p = convert(e.x,e.z);
        if (p.x < 12 || p.y < 12 || p.x > w - 12 || p.y > h - 12) return;
        ctx.strokeStyle = threatColour;
        ctx.fillStyle = '#754e41';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y-4); ctx.lineTo(p.x+4,p.y); ctx.lineTo(p.x,p.y+4); ctx.lineTo(p.x-4,p.y); ctx.closePath();
        ctx.fill(); ctx.stroke();
      });
      if (state.wingman) {
        const wing=state.wingman, p=convert(wing.x,wing.z);
        const x=Math.max(11,Math.min(w-13,p.x)),y=Math.max(12,Math.min(h-19,p.y));
        ctx.save();ctx.translate(x,y);ctx.rotate(wing.yaw||0);ctx.strokeStyle='#82dcca';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(-4,4);ctx.lineTo(0,-5);ctx.lineTo(4,4);ctx.stroke();ctx.restore();
        ctx.fillStyle='#aaf0da';ctx.font='11px "Microsoft YaHei",sans-serif';ctx.textAlign=x>w*.75?'right':'left';
        ctx.fillText(x===p.x&&y===p.y?'二号':'二号 · 图外',x+(x>w*.75?-6:6),y+9);ctx.textAlign='left';
      }
      if (state.player) {
        const p = convert(state.player.x,state.player.z);
        if(p.x >= 8 && p.y >= 8 && p.x <= w-8 && p.y <= h-8) {
          ctx.save();
          ctx.translate(p.x,p.y); ctx.rotate(state.player.yaw || 0);
          ctx.beginPath(); ctx.moveTo(0,-8); ctx.lineTo(5,5); ctx.lineTo(0,2); ctx.lineTo(-5,5); ctx.closePath();
          ctx.fillStyle='#f1f3d5'; ctx.fill(); ctx.strokeStyle='#162e37';ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  window.SkyCommand = SkyCommand;
})();
