(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const letters = ['A', 'B', 'C'];
  const types = ['infantry', 'guard', 'repair'];
  const fallbackNames = { infantry: '岛防步兵班', guard: '防空警戒组', repair: '工程抢修队' };
  const signalColour = '#95ebda';
  const threatColour = '#ffa971';
  const airborne = e => e.type==='fighter'||e.type==='bomber';
  const surface = e => e.type==='transport'||e.type==='flagship';
  const stanceNames = {balanced:'均衡',air:'对空',shore:'岸防'};
  const orders = {
    patrol:{label:'双机驰援',cost:35,cd:'patrolCd',info:'两架友机支援本区 25 秒'},
    restore:{label:'紧急抢修',cost:30,cd:'restoreCd',info:'立即恢复 32 点设施耐久'},
    reserve:{label:'预备队反攻',cost:55,info:'夺回本区，恢复 45 点耐久'}
  };
  const contacts = s => (s.enemies||[]).filter(e=>!e.dead&&!e.withdrawing&&e.hp>0);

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
            <div class="cmd-overview" data-cmd="overview" hidden></div>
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
              <div class="cmd-factions" data-cmd="groups" aria-label="七国来袭兵力，点击筛选编队" hidden></div>
              <div class="cmd-roster" aria-label="选择防区"></div>
              <div class="cmd-mission-info" data-cmd="secondary" hidden></div>
              <div class="cmd-march" data-cmd="march" hidden></div>
            </section>
            <aside class="cmd-inspector" aria-label="防区部署">
              <div class="cmd-inspector-heading"><span class="cmd-sector-code" data-cmd="letter"></span><div><h3 data-cmd="sector"></h3><span class="cmd-threat" data-cmd="threat"></span></div></div>
              <div class="cmd-hp"><div><span>设施完整度</span><b data-cmd="hp"></b></div><div class="cmd-hp-track"><i data-cmd="hpfill"></i></div></div>
              <div class="cmd-focus" data-cmd="focus" hidden>
                <div class="cmd-garrison" data-cmd="garrison"></div>
                <div class="cmd-stances" aria-label="本区防守重点">
                  <button type="button" data-order="balanced">均衡防守</button>
                  <button type="button" data-order="air">对空优先</button>
                  <button type="button" data-order="shore">岸防优先</button>
                </div>
                <small data-cmd="stanceInfo"></small>
              </div>
              <div class="cmd-tabs" aria-label="防区指令"><button type="button" data-cmd="ordertab" hidden>战术支援</button><button type="button" data-cmd="buytab" aria-pressed="true">派遣增援</button><button type="button" data-cmd="movetab" aria-pressed="false">调动驻军</button></div>
              <div class="cmd-operations" data-cmd="operations" hidden></div>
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
      this.parts.ordertab.addEventListener('click',()=>this.switchOrder(false,true));
      for(const [kind,order] of Object.entries(orders)){
        const btn=element('button','cmd-op');
        btn.dataset.order=kind;btn.type='button';
        const text=element('span');
        text.append(element('strong','',order.label),element('small','',order.info));
        btn.append(text,element('b'));
        this.parts.operations.appendChild(btn);
      }
      this.orderButtons=Object.fromEntries(Array.from(host.querySelectorAll('[data-order]'),b=>{
        b.addEventListener('click',()=>{
          if(!this.game.state.front||b.disabled)return;
          this.ack(this.game.frontOrder(this.selected,b.dataset.order));
        });
        return [b.dataset.order,b];
      }));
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
      const front=this.game.state.front;
      this.host.classList.toggle('cmd-front',!!front);
      this.host.querySelector('.cmd-system').textContent=front?'JOINT ASSAULT':'ISLAND COMMAND';
      this.host.querySelector('.cmd-chart-head b').textContent=front?'七国联合攻势':'岬湾岛态势';
      this.parts.overview.hidden=this.parts.groups.hidden=this.parts.ordertab.hidden=!front;
      this.operations=!!front;
      this.faction=null;
      if(front){
        this.setupGroups(front.groups);
        const s=this.game.state,foes=contacts(s);
        const pressure=v=>foes.filter(e=>e.sectorId===v.id).length+(100-v.hp)*.05;
        const emergency=front.lastStand>0&&s.sectors.find(t=>t.lost);
        this.selected=(emergency||[...s.sectors].sort((a,b)=>pressure(b)-pressure(a))[0]).id;
      }
      this.zoomLevels=front?[1,1.6,2.4,3.6,5.4]:[1,1.45,2.05,2.85];
      this.host.scrollTop=0;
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
      if(this.game.state.front&&this.game.sector(id).lost){this.operations=true;this.moving=false;}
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

    switchOrder(moving,operations=false) {
      this.moving = moving;
      this.operations = operations;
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
      p.ordertab.setAttribute('aria-pressed',String(this.operations));
      p.buytab.setAttribute('aria-pressed',String(!this.moving&&!this.operations));
      p.movetab.setAttribute('aria-pressed',String(!!this.moving));
      p.buy.hidden=this.operations||!!this.moving;p.move.hidden=!this.moving;
      p.operations.hidden=!this.operations;p.focus.hidden=!s.front;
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

    setupGroups(groups){
      this.groupButtons=groups.map((g,i)=>{
        const button=element('button','cmd-group');
        button.type='button';button.dataset.coalition=i;
        button.style.setProperty('--team',g.color||threatColour);
        button.append(element('strong','',g.name),element('small'));
        button.addEventListener('click',()=>{
          this.faction=this.faction===i?null:i;
          this.zoomIndex=0;this.pan={x:0,z:0};
          this.refreshNow();
        });
        return button;
      });
      this.parts.groups.replaceChildren(...this.groupButtons);
    }

    updateFront(s,active,credits){
      const p=this.parts,front=s.front,foes=contacts(s);
      const countA=foes.filter(airborne).length,countB=foes.filter(surface).length;
      const next=s.sectors.find(v=>v.id===front.nextSector);
      const tally=(name,value)=>{
        const el=element('span','',name);
        el.appendChild(element('b','',value));
        return el;
      };
      p.overview.replaceChildren(tally('敌机',countA),tally('舰艇',countB),tally('登陆队',foes.length-countA-countB));
      p.phase.textContent=front.lastStand>0?'收复一处阵地 · 还剩 '+Math.ceil(front.lastStand)+' 秒':
        '第 '+front.wave+' / 7 波　'+(front.next>0&&next?Math.ceil(front.next)+' 秒后 · '+next.name.slice(0,2):'最终攻势');
      front.groups.forEach((g,i)=>{
        const btn=this.groupButtons[i],live=foes.filter(e=>e.coalition===i).length;
        btn.setAttribute('aria-pressed',String(this.faction===i));
        btn.dataset.live=String(!!live);
        btn.title=g.name+'　来袭 '+live+'　已击退 '+g.kills+'　累计 '+g.total;
        btn.lastChild.textContent=live?live+' 来袭':!g.total?'待命':g.kills>=g.total?'已击退':'已撤离';
      });
      const sectorFoes=foes.filter(e=>e.sectorId===active.id);
      const planes=sectorFoes.filter(airborne).length;
      const boats=sectorFoes.filter(surface).length;
      p.threat.textContent=active.lost?'已失守 · 可派预备队反攻':sectorFoes.length?
        '敌机 '+planes+'　舰艇 '+boats+'　登陆队 '+(sectorFoes.length-planes-boats):'暂无来袭单位';
      p.threat.dataset.danger=String(!!sectorFoes.length||active.lost);
      const friends=front.patrols.filter(a=>a.sectorId===active.id&&a.hp>0);
      p.garrison.hidden=active.lost;
      p.garrison.replaceChildren(tally('步兵',active.units.infantry),tally('防空',active.units.guard),
        tally('工程',active.units.repair),tally('友机',friends.length));
      for(const kind of Object.keys(stanceNames)){
        const btn=this.orderButtons[kind];
        btn.setAttribute('aria-pressed',String((active.stance||'balanced')===kind));btn.disabled=!!active.lost;
      }
      p.stanceInfo.textContent=active.lost?'夺回后可重新安排防守。':active.stance==='shore'?
        active.units.infantry?'步兵加快开火并拦截登陆艇，防空组减速。':'本区缺少步兵，请先派遣增援。':
        active.stance==='air'?active.units.guard?'防空组加快开火，步兵减速。':'本区缺少防空组，请先派遣增援。':
        '各兵种正常开火。切换防守重点不消耗点数。';
      for(const [kind,order] of Object.entries(orders)){
        const btn=this.orderButtons[kind];
        const cd=Math.ceil(active[order.cd]||0);
        const unavailable=kind==='reserve'?!active.lost:active.lost;
        btn.dataset.held=String(unavailable);
        const full=kind==='restore'&&active.hp>=active.maxHp;
        btn.disabled=!!(unavailable||full||cd>0||credits<order.cost);
        btn.lastChild.textContent=unavailable?(active.lost?'已失守':'未失守'):cd>0?'冷却 '+cd+' 秒':full?'已完好':
          credits<order.cost?'差 '+(order.cost-credits)+' 点':order.cost+' 点';
        btn.title=order.info+' · 消耗 '+order.cost+' 点';
      }
      const group=front.groups[this.faction];
      p.secondary.hidden=false;
      p.secondary.textContent=group?group.trait+' · 出动 '+group.total+'　击退 '+group.kills:
        '点选国名可标记并呼叫协攻。箭头指向受袭防区，圆环标出重点目标。';
      if(group){
        const index=this.faction,target=SkyFront.leadContact(s,index);
        const marked=target&&front.markTime>0&&front.markId===target.id;
        const mark=element('button','cmd-assist',!target?'暂无目标':marked?'已标记':target.type==='flagship'?'协攻指挥舰':'标记并协攻');
        mark.type='button';mark.disabled=!target||marked;
        mark.addEventListener('click',()=>this.ack(SkyFront.designate(this.game,index)));
        p.secondary.appendChild(mark);
      }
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
      const signature = [this.selected, credits, s.phaseName,s.secondaryStatus,this.moving,this.operations,this.faction,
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
          const inbound=s.front?contacts(s).filter(e=>e.sectorId===v.id).length:v.threat;
          if(s.front){
            n.name.textContent=v.name.slice(0,2)+' '+Math.ceil(v.hp)+'%';
            n.units.textContent=v.lost?'已失守':(stanceNames[v.stance]||'均衡')+' · '+inbound+' 来袭';
          }
          const title = v.name + '，' + n.units.textContent;
          [n.marker,n.row].forEach(button => {
            button.dataset.selected = String(v.id === this.selected);
            button.dataset.danger = String(!!inbound || !!v.lost);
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
        if(s.front)this.updateFront(s,active,credits);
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

    drawFront(ctx,state,convert,w,h,now){
      const f=state.front,targets=contacts(state),small=w<535||h<260;
      const routes=new Map(),selected=this.faction;
      const focused=e=>selected===null||e.coalition===selected;
      const color=e=>f.groups[e.coalition]?.color||threatColour;
      ctx.save();
      for(const e of targets){
        if(!focused(e))continue;
        const key=e.coalition+'-'+e.sectorId;
        const old=routes.get(key),dest=state.sectors.find(v=>v.id===e.sectorId);
        if(!dest)continue;
        const length=Math.hypot(e.x-dest.x,e.z-dest.z);
        if(!old||length>old.length)routes.set(key,{e,dest,length});
      }
      for(const {e,dest,length} of routes.values()){
        if(length*this.mapScale<49)continue;
        const a=convert(e.x,e.z),b=convert(dest.x,dest.z),angle=Math.atan2(b.y-a.y,b.x-a.x);
        const d=Math.hypot(a.x-b.x,a.y-b.y)-16;
        ctx.save();ctx.translate(a.x,a.y);ctx.rotate(angle);
        ctx.strokeStyle=ctx.fillStyle=color(e);ctx.lineWidth=1.3;
        ctx.globalAlpha=selected===null?.54:.9;ctx.setLineDash([6,5]);
        ctx.lineDashOffset=-now*.009;
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(d,0);ctx.stroke();
        ctx.translate(d*.6,0);
        ctx.beginPath();ctx.moveTo(6,0);ctx.lineTo(-4,-4);ctx.lineTo(-2,0);ctx.lineTo(-4,4);ctx.closePath();ctx.fill();
        ctx.restore();
      }
      for(const e of targets){
        const p=convert(e.x,e.z);
        if(p.x<3||p.y<3||p.x>w-3||p.y>h-3)continue;
        ctx.save();ctx.translate(p.x,p.y);
        if(!focused(e))ctx.globalAlpha=.16;
        ctx.strokeStyle='#101e27';ctx.fillStyle=color(e);ctx.lineWidth=1.2;
        if(airborne(e)){
          ctx.rotate(e.yaw||0);ctx.beginPath();ctx.moveTo(0,-6);ctx.lineTo(4.7,4);ctx.lineTo(0,2);ctx.lineTo(-4.7,4);ctx.closePath();
        }else if(surface(e)){
          ctx.rotate(e.yaw||0);ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(4,-2);ctx.lineTo(4,5);ctx.lineTo(-4,5);ctx.lineTo(-4,-2);ctx.closePath();
        }else{ctx.beginPath();ctx.rect(-3,-3,6,6);}
        ctx.fill();ctx.stroke();
        if(e.leader||e.type==='flagship'){
          ctx.strokeStyle=color(e);ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(0,0,8,0,TAU);ctx.stroke();
        }
        ctx.restore();
      }
      for(const e of f.patrols||[]){
        if(e.hp<=0)continue;
        const p=convert(e.x,e.z);
        ctx.save();ctx.translate(p.x,p.y);ctx.rotate(e.yaw||0);
        ctx.strokeStyle=signalColour;ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(-4,4);ctx.lineTo(0,-5);ctx.lineTo(4,4);ctx.stroke();
        ctx.restore();
      }
      const taken=[{x:0,y:0,r:110,t:44},{x:w-48,y:0,r:48,t:56},{x:0,y:h-36,r:165,t:36},{x:w-85,y:h-26,r:85,t:26}];
      for(const t of targets){
        const p=convert(t.x,t.z);taken.push({x:p.x-7,y:p.y-7,r:14,t:14});
      }
      for(const v of [...state.sectors,state.player]){
        const p=convert(v.x,v.z);taken.push({x:p.x-15,y:p.y-15,r:30,t:30});
      }
      ctx.font='600 '+(small?10:12)+'px "Microsoft YaHei",sans-serif';
      const used=new Set();
      for(const {e} of routes.values()){
        const group=f.groups[e.coalition];
        if(!group||used.has(group))continue;
        const p=convert(e.x,e.z),name=group.name;
        const width=ctx.measureText(name).width+10;
        for(const [dx,dy] of [[10,-17],[-width-10,-17],[10,3],[-width-10,3],[-width*.5,-29],[-width*.5,11],[13,-32],[-width-13,-32],[13,16],[-width-13,16]]){
          const x=p.x+dx,y=p.y+dy;
          if(x<2||y<2||x+width>w-2||y+18>h-2||taken.some(r=>x<r.x+r.r&&x+width>r.x&&y<r.y+r.t&&y+18>r.y))continue;
          taken.push({x,y,r:width,t:18});used.add(group);
          ctx.fillStyle='#0a1d2ade';ctx.fillRect(x,y,width,18);ctx.fillStyle=color(e);ctx.fillText(name,x+5,y+13);
          break;
        }
      }
      ctx.restore();
    }

    drawMap(state, sectors, now) {
      const w = this.stage.clientWidth, h = this.stage.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const convoy=(state.allies||[]).find(a=>a.type==='convoy');
      let baseScale=convoy?Math.min(w/1970,h/1500):Math.min(w/1170,h/825);
      if(state.front){
        const units=contacts(state);
        const rx=Math.max(1100,...units.map(e=>Math.abs(e.x)+140));
        const rz=Math.max(850,...units.map(e=>Math.abs(e.z)+165));
        baseScale=Math.min(w/(2*rx),h/(2*rz));
      }
      const scale = baseScale*this.zoomLevels[this.zoomIndex];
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
      if(state.front)this.drawFront(ctx,state,convert,w,h,now);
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
        if(state.front&&scale<.19)return;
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
      if(!state.front)(state.enemies || []).forEach(e => {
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
        if(!state.front||w>530&&h>270)ctx.fillText(x===p.x&&y===p.y?'二号':'二号 · 图外',x+(x>w*.75?-6:6),y+9);
        ctx.textAlign='left';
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
