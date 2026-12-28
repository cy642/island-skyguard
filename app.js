(() => {
  'use strict';
  const $=id=>document.getElementById(id), main=$('game'), menu=$('menu'), hud=$('hud'), world=$('world'), overlay=$('overlay'), dialog=$('dialog');
  const icons={
    camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
    course:'<ellipse cx="12" cy="12" rx="7" ry="10" transform="rotate(28 12 12)"/><path d="M2 18 22 6m-6-1 6 1-2 6"/>',
    tune:'<path d="M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    audio:'<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M15 8q5 4 0 8m3-11q8 7 0 14"/>',
    mute:'<path d="M3 9h4l5-4v14l-5-4H3z"/><path d="m16 9 6 6m0-6-6 6"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    full:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
    wing:'<path d="m12 2 2 7 7 5v2l-7-2-.5 5 2 2-3.5-1-3.5 1 2-2-.5-5-7 2v-2l7-5z"/>',
    book:'<path d="M3 5q5-2 9 1 4-3 9-1v13q-5-1-9 2-4-3-9-2zM12 6v13"/>',
    layers:'<path d="m2 9 10-6 10 6-10 6zM3 13l9 5 9-5M5 17l7 4 7-4"/>',
    pause:'<path d="M8 4v16M16 4v16" stroke-width="3"/>',
    missile:'<path d="m6 16 1-5 6-6q3-3 7-3 0 4-3 7l-6 6zM7 17l-3 3m8-6 3 1-4 4m-2-9-1-3-4 4"/>',
    radio:'<path d="M12 15v6M8 21h8M9 8q-4 3 0 6m6-6q4 3 0 6M6 5q-7 6 0 12M18 5q7 6 0 12"/><circle cx="12" cy="11" r="1"/>',
    close:'<path d="m5 5 14 14M19 5 5 19"/>'
  };
  const icon=name=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(icons[name]||'')+'</svg>';
  document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
  const ops=[
    {id:'main',name:'岬湾岛防卫战',tag:'ISLAND DEFENSE',intro:'七国军演突然转为攻岛行动。驾驶歼-35A升空，调动岛上守军，守住岬湾岛的最后一道防线。',brief:'米国领衔的七国联合舰队在熊猫国近海集结。演习结束后，机群越过警戒区，登陆艇开始向岬湾岛靠近。你是云隼一号，拥有本次空中出击和岛防增援的指挥权。',steps:['近海拦截','抢滩防御','旗舰反击']},
    {id:'relief',name:'归港护航',tag:'CONVOY ESCORT',intro:'补给船「青潮号」正在驶向岬湾岛。沿航线护飞、拦截威胁，把船和它运载的物资一起送进港湾。',brief:'「青潮号」正在穿越交战海域。船在你的雷达上以青色显示。除了顾及自身和岛防，还要留意船体耐久与航程。东湾是最终卸货港，工程队能为附近的船只抢修。',steps:['接应补给船','突破封锁线','东湾卸载']},
    {id:'storm',name:'风暴守夜',tag:'LAST WATCH',intro:'七国联军轮番压向岸线。有限的增援由你调度，驾驶战机填补防守缺口，让岛上阵地撑过最后一波。',brief:'守区将连续承受空中和海面的袭扰，损失与部署会延续至后续波次。留意来袭方向和营区耐久，在最后一轮进攻结束时至少守住两处阵地。',steps:['南港前哨','双线告急','全岛坚守']}
  ];
  const game=new SkyGame(),audio=new SkyAudio(),flightHUD=new FlightHUD($('sights'),$('radar'));
  const recorder=typeof SkyRecorder==='function'?new SkyRecorder($('recorderPanel')):null;
  const command=new SkyCommand($('commandPanel'),game,{close:()=>action('command'),feedback:(msg)=>toast(msg)});
  let scene,selected=0,panel='',returnPanel='',lastMode='',returnFocus,noticeId,radioId,toastTimer,replayOpen=false;
  let frame=performance.now(),commandClock=0,cyclePulse=false,view='cockpit',stickPointer=null;
  let lastRenderedState=null,lastRenderedView='',lastRenderedWidth=0,lastRenderedHeight=0;
  const pressed=new Set(),touchHeld=new Set(),buttons={};
  const stick={x:0,y:0},clamp=v=>Math.max(-1,Math.min(1,v));
  const mouse={gunHeld:false,gunTap:false,missileTap:false};
  const director=new SkyFlightControls(),previewDirector=new SkyFlightControls();
  const flightOptions={comfort:true,sensitivity:90};
  let renderQuality='auto';
  try{
    const savedQuality=localStorage.getItem('skyguard-render-quality');
    if(['auto','high','economy'].includes(savedQuality))renderQuality=savedQuality;
  }catch{}
  const optionKey='skyguard-flight-options-v1';
  try{
    const stored=JSON.parse(localStorage.getItem(optionKey)||'null');
    if(typeof stored?.comfort==='boolean')flightOptions.comfort=stored.comfort;
    if(Number.isFinite(stored?.sensitivity))flightOptions.sensitivity=Math.max(50,Math.min(150,stored.sensitivity));
  }catch{}
  let lastRenderedComfort=null;
  let turnPractice=null;
  try { if(localStorage.getItem('skyguard-view')==='chase')view='chase'; } catch {}
  function toast(msg,time=2200){
    if(!msg)return;
    clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=false;
    toastTimer=setTimeout(()=>{$('toast').hidden=true;},time);
  }
  function soundUI(){
    for(const b of document.querySelectorAll('[data-action=sound]')){
      b.setAttribute('aria-label',audio.muted?'开启声音':'静音');b.title=audio.muted?'开启声音':'静音';
      b.innerHTML=icon(audio.muted?'mute':'audio');
    }
  }
  function choose(i){
    selected=i;const op=ops[i];$('sortieName').textContent=op.name;
    document.querySelector('.premise').textContent=op.intro;
    document.querySelectorAll('.episode').forEach((e,n)=>e.setAttribute('aria-pressed',String(n===i)));
  }
  function resetMouseSteering(){
    director.reset();
  }
  function resetMouse(){
    resetMouseSteering();
    mouse.gunHeld=false;mouse.gunTap=false;mouse.missileTap=false;
  }
  function resetInput(){
    pressed.clear();touchHeld.clear();stick.x=stick.y=0;stickPointer=null;cyclePulse=false;resetMouse();
    $('stick').firstElementChild.style.transform='';document.querySelectorAll('.touch-buttons .active').forEach(e=>e.classList.remove('active'));
  }
  function camera(){
    if(game.state.race||game.state.survey||game.state.front){
      game.state.cameraMode=game.state.cameraMode==='chase'?'cockpit':'chase';
      return;
    }
    view=view==='chase'?'cockpit':'chase';game.state.cameraMode=view;
    try{localStorage.setItem('skyguard-view',view);}catch{}
    toast(view==='chase'?'追尾视角':'座舱视角');
  }
  function ensureScene(){
    if(scene)return true;
    try {
      scene=new SkyScene(world);
      if(scene.available===false)throw new Error('WebGL unavailable');
      return true;
    } catch(err) {
      console.error('3D initialization',err);scene=null;
      openDialog('graphics','图形设备','无法启动 3D 画面','<p class="dialog-text">此设备未能创建 WebGL 画面。请在 Edge 或 Chrome 中启用图形加速，然后重新打开游戏。</p>'+row(btn('close','返回')));return false;
    }
  }
  function start(kind,index=0){
    if(!ensureScene())return;
    const difficulty=$('difficulty').value;
    if(kind==='front'||kind==='front-deploy')game.startFront(difficulty);
    else if(kind==='front-resume'){
      if(!game.startFront(difficulty,true)){toast('暂时没有会战存档。');return;}
      $('difficulty').value=game.state.difficulty;
    }
    else if(kind==='race')game.startCourse(index);
    else if(kind==='survey')game.startSurvey(index);
    else if(kind==='next'){
      if(!game.continueTour(ops[index].id)){toast('这场行动已完成，请选择其他行动。');return;}
      choose(index);$('difficulty').value=game.state.difficulty;
    }
    else if(kind==='checkpoint'){if(!game.restoreCheckpoint()){toast('没有可用的检查点');return;}}
    else if(kind==='training'||kind==='practice')game.startFreeFlight();
    else game.start(difficulty,ops[selected].id);
    recorder?.reset();noticeId=null;radioId=null;flightHUD.nextText=0;flightHUD.damage=0;flightHUD.hit=0;
    closeDialog(false);resetInput();game.state.cameraMode=kind==='race'||kind==='survey'||game.state.front?'chase':view;game.state.comfortMode=flightOptions.comfort;
    flightHUD.nextText=0;lastRenderedState=null;
    hud.classList.toggle('rush',kind==='race');$('courseHud').hidden=kind!=='race';
    hud.classList.toggle('survey',kind==='survey');
    $('photoPreview').hidden=true;delete $('photoPreview').dataset.last;
    $('quickDispatch').hidden=kind==='race'||kind==='survey';
    $('hudHelp').textContent='鼠标转向　空格加速　中键掉头　V 切视角　T 增援';
    if(kind==='survey')$('hudHelp').textContent='左键或 F 拍照　Q 换地标　N 航图　V 切视角';
    if(game.state.front)$('hudHelp').textContent='F 跟随　Z 筛选　E 闪避　M 指挥';
    $('touchControls').querySelector('[data-action=cycle]').textContent=kind==='survey'?'换景':'换敌';
    turnPractice=null;
    if(kind==='practice'){
      const s=game.state;s.phaseName='转弯试飞';s.phaseProgress=0;s.phaseGoal=3;
      s.objective='移到任一侧外圈，持续转弯 45°。';
      game.transmit('塔台','试飞空域已开放。先把鼠标移向左侧或右侧，保持一个方向转过四十五度。',5);
      turnPractice={phase:0,lastYaw:s.player.yaw,arc:0,stable:0,turnSeen:false};
    }
    if(kind==='predeploy'||kind==='front-deploy')game.setMode('command');
    frame=performance.now();updateMode();audio.event('phase');
  }
  function openDialog(id,kicker,title,content){
    if(panel==='settings')audio.stopPreview();
    if(overlay.hidden)returnFocus=document.activeElement;
    panel=id;overlay.hidden=false;overlay.dataset.panel=id;
    dialog.innerHTML='<div class="modal-top"><span class="modal-kicker">'+kicker+'</span><button data-action="close" aria-label="关闭">'+icon('close')+'</button></div><h2 id="dialogTitle">'+title+'</h2>'+content;
    dialog.focus({preventScroll:true});
  }
  function closeDialog(refocus=true){
    if(panel==='settings')audio.stopPreview();
    panel='';overlay.hidden=true;dialog.innerHTML='';
    if(refocus&&returnFocus?.isConnected&&!returnFocus.closest('[hidden]'))returnFocus.focus({preventScroll:true});
  }
  function btn(act,title,primary=false){return '<button class="btn '+(primary?'main-btn':'alt-btn')+'" data-action="'+act+'">'+title+'</button>';}
  function row(...items){return '<div class="button-row">'+items.join('')+'</div>';}
  function flightSettings(){
    if(game.state.mode==='playing'){game.setMode('paused');updateMode();}
    const paused=game.state.mode==='paused';
    previewDirector.reset();
    openDialog('settings','FLIGHT CONTROL　/　歼-35A','飞行设置',
      '<label class="comfort-option"><span><strong>防眩晕 · 平稳视角</strong><small>保持地平线水平，加速时固定视野，减弱近处闪光。</small></span><input type="checkbox" id="comfortToggle" '+(flightOptions.comfort?'checked':'')+'></label>'+
      '<div class="mix-row">'+['flight','effects'].map((id,i)=>'<label>'+(i?'动作与提示音':'引擎与环境声')+'<output>'+audio.levels[id]+'%</output><input type="range" data-mix="'+id+'" min="0" max="100" step="5" value="'+audio.levels[id]+'"></label>').join('')+'</div>'+
      '<div class="mix-row fire-mix"><label>武器发射声<output>'+audio.levels.weapons+'%</output><input type="range" data-mix="weapons" min="0" max="100" step="5" value="'+audio.levels.weapons+'"></label>'+
      '<div class="audition"><button data-listen="gun">试听机炮</button><button data-listen="missile">试听导弹</button></div></div>'+
      '<div class="quality-row"><label for="renderQuality">实机画质</label><select id="renderQuality"><option value="auto">自适应</option><option value="high">高清优先</option><option value="economy">流畅优先</option></select></div>'+
      '<div class="sensitivity"><label for="mouseSensitivity">鼠标灵敏度</label><output id="gainValue" for="mouseSensitivity">'+flightOptions.sensitivity+'%</output>'+
      '<input id="mouseSensitivity" type="range" min="50" max="150" step="5" value="'+flightOptions.sensitivity+'"></div>'+
      '<div class="practice" id="steerPractice" aria-label="鼠标转向预览"><span>左转</span><i class="practice-guide"></i><i id="practiceCue"></i><span>右转</span></div>'+
      '<p class="settings-note">在试调区左右移动鼠标。中心用于细调，移到外侧可持续转弯，移回中心会平顺收住。</p>'+
      '<div class="key-grid"><div><span>辅助掉头 180°</span><kbd>中键 / X</kbd></div><div><span>恢复平飞</span><kbd>C</kbd></div></div>'+
      row(btn('reset-flight-options','恢复默认'),...(!paused?[btn('practice','转弯试飞',true)]:[]),btn(paused?'resume':'close',paused?'继续飞行':'返回机库',paused)));
    $('comfortToggle').addEventListener('change',e=>{flightOptions.comfort=e.target.checked;saveFlightOptions();});
    for(const range of dialog.querySelectorAll('[data-mix]'))range.addEventListener('input',()=>{
      audio.setLevel(range.dataset.mix,Number(range.value));
      range.previousElementSibling.textContent=range.value+'%';
    });
    for(const button of dialog.querySelectorAll('[data-listen]'))button.addEventListener('click',()=>{
      if(audio.muted||!audio.levels.weapons){toast(audio.muted?'当前已静音，请先开启声音':'请调高武器发射声');return;}
      audio.preview(button.dataset.listen,(paused?game.state.cameraMode:view)==='cockpit');
    });
    $('renderQuality').value=renderQuality;
    $('renderQuality').addEventListener('change',e=>setRenderQuality(e.target.value));
    $('mouseSensitivity').addEventListener('input',e=>{
      flightOptions.sensitivity=Number(e.target.value);$('gainValue').value=flightOptions.sensitivity+'%';saveFlightOptions();
    });
    const pad=$('steerPractice');
    pad.addEventListener('pointermove',e=>{const r=pad.getBoundingClientRect();previewDirector.pointer((e.clientX-r.left)*2/r.width-1,0);});
    pad.addEventListener('pointerleave',()=>previewDirector.releasePointer());
    pad.addEventListener('pointercancel',()=>previewDirector.releasePointer());
  }
  function saveFlightOptions(){
    game.state.comfortMode=flightOptions.comfort;
    try{localStorage.setItem(optionKey,JSON.stringify(flightOptions));}catch{}
  }
  function setRenderQuality(value){
    renderQuality=value;lastRenderedState=null;
    try{localStorage.setItem('skyguard-render-quality',value);}catch{}
  }
  function practiceStep(s,input,dt){
    const t=turnPractice;if(!t||!s.freeFlight)return;
    const p=s.player,delta=Math.atan2(Math.sin(p.yaw-t.lastYaw),Math.cos(p.yaw-t.lastYaw));
    t.lastYaw=p.yaw;
    if(t.phase===0){
      t.arc+=delta;
      if(Math.abs(t.arc)<Math.PI/4)return;
      s.objective='鼠标移回中央，或按 C，保持平飞一秒。';
      game.transmit('塔台','转弯完成。把鼠标移回屏幕中央，让机翼收平。',4);
    }else if(t.phase===1){
      t.stable=Math.abs(p.roll)<.07&&Math.abs(p.pitch)<.08&&Math.abs(p.turnRate)<.07?t.stable+dt:0;
      if(t.stable<1)return;
      s.objective='单击鼠标中键或按 X，完成一次辅助掉头。';
      game.transmit('塔台','机身已平稳。现在点一下中键，观察航向转过一百八十度。',4);
    }else{
      if(Number.isFinite(input.uTurnRemaining)){
        if(!t.turnSeen){t.arc=0;t.turnSeen=true;}
        t.arc+=delta;return;
      }
      if(!t.turnSeen||Math.abs(t.arc)<Math.PI-.06){t.turnSeen=false;return;}
      s.objective='试飞完成。可继续自由飞行，按 Esc 调整手感。';
      game.transmit('塔台','掉头完成。空域继续开放，你可以按自己的节奏飞。',5);
      turnPractice=null;
    }
    t.phase++;s.phaseProgress=t.phase;flightHUD.nextText=0;
  }
  function manual(){
    const fromGame=game.state.mode!=='menu';
    const keys=[['移动鼠标','转向与俯仰'],['左键 / J','机炮连射'],['右键 / R','锁定后发射导弹'],['空格 / Shift','按住喷气加速'],['A / D','左转 / 右转'],['W / S','抬头 / 压低'],['F 按住','跟随当前目标'],['Q','切换目标'],['中键 / X','辅助掉头 180°'],['C','恢复平飞'],['E','闪避'],['1 / 2','收油 / 推油'],['B 按住','减速板'],['V','座舱 / 追尾'],['M','岛防指挥'],['G','僚机指令'],['Esc','暂停']];
    openDialog('manual','PILOT HANDBOOK','飞行手册','<p class="dialog-text">云隼一号，先让目标进入机头瞄准圈。金色锁定框亮起后可以发射导弹。离开视野的目标会以箭头标出。</p><div class="key-grid">'+keys.map(([k,v])=>'<div><span>'+v+'</span><kbd>'+k+'</kbd></div>').join('')+'</div><p class="tip">鼠标在中央细调，移到左右外侧即可持续转弯，移回中心平顺收舵。点中键沿鼠标所在一侧掉头 180°，移动鼠标或使用方向键可随时接管。C 辅助恢复平飞。按住左键连续开炮，锁定后单击右键发射一枚导弹。触屏使用摇杆和右侧按钮。打开指挥地图可派兵或跨区调动。调动中的部队将在到达后参战。G 可呼叫僚机协同当前目标，也可让它留守指定防区。</p><details class="pad-guide"><summary>手柄操作</summary>标准手柄左摇杆转向与俯仰，RT 机炮，A 导弹，LT 跟随，Y 换敌，B 闪避，RB 加力，LB 减速，十字键上下调油门，X 切视角，按下右摇杆联系僚机。菜单可用十字键选择、A 确认。</details><details class="pad-guide"><summary>声音素材署名</summary>机炮声取样自 Vincent Sevedge（Tabasco）于 2009 年录制的《Gunshot Sounds》，经剪辑、滤波和混音用于本游戏。 <a href="https://opengameart.org/content/gunshot-sounds" target="_blank" rel="noopener noreferrer">原始录音</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">原包署名许可 CC BY 3.0</a></details>'+row(btn('close',fromGame?'返回暂停菜单':'返回机库'),...(!fromGame?[btn('training','进入训练空域',true)]:[])));
  }
  function frontBrief(){
    const saved=SkyFront.read();
    openDialog('front','SEVEN FLEETS　/　'+levels[$('difficulty').value],'七国联合攻势',
      '<div class="front-lead"><b>七波连续进攻</b><span>守住至少两区，击破最后的指挥舰。</span></div>'+
      '<div class="front-plan"><div><b>01　拦截机群</b><p>按 Z 筛选空中、海陆或重点目标。Q 换敌，按住 F 跟随，击破长机可暂缓同队攻势。</p></div>'+
      '<div><b>02　守住海岸</b><p>按 M 切换阵地战术，派双机支援或抢修。登陆艇靠岸后由步兵接战，失守后可派预备队收复。</p></div>'+
      '<div><b>03　旗舰决战</b><p>点选指挥图上的国名，可标记敌军并呼叫协攻。第七波在东湾击破米国指挥舰，阻止继续增援。</p></div></div>'+
      '<p class="tip">8 秒内连续击破可提高得分，每三连击补一枚导弹。来袭时按 E 精准闪避可赚取指挥点。</p>'+
      (saved?'<p class="front-continue">上次进度　'+levels[saved.difficulty]+' · 第 '+saved.front.wave+' 波。新开会战会替换此进度。</p>':'')+
      personalBest('front')+row(...(saved?[btn('front-resume','继续会战',true)]:[]),btn('front',saved?'重新迎战':'立即迎战',!saved),btn('front-deploy','战前部署')));
  }
  function brief(){
    const op=ops[selected];
    openDialog('brief',op.tag+'　/　行动简报',op.name,'<p class="dialog-text">'+op.brief+'</p><div class="brief-path">'+op.steps.map((t,i)=>'<span><small>0'+(i+1)+'</small>'+t+'</span>').join('')+'</div>'+
      '<p class="tip">三场联战可自由选择顺序，每场结束后各守区可保留一支驻军。飞行时按 T 直接派遣增援，按 M 打开全岛地图。</p>'+
      '<p class="dialog-text">支线救援　发现橙色烟柱后，在 32 秒内降到 136 米以下飞越求救点。每次救援可获得 28 指挥点，并为下一场带来 10 点补给。</p>'+
      personalBest(op.id)+row(btn('predeploy','战前部署'),btn('launch','立即出击',true)));
  }
  function wingMenu(){
    const s=game.state,w=s.wingman;
    if(!w || !game.orderWingman){toast('僚机尚未加入编队');return;}
    if(s.mode==='playing'){game.setMode('paused');updateMode();}
    const t=s.enemies.find(e=>e.id===s.targetId);
    const location=s.sectors.find(sec=>sec.id===w.sectorId)?.name||'阵地';
    const status=w.order==='engage'?'正在协同攻击':w.order==='cover'?'正在支援'+location:'正在编队飞行';
    const sectorButtons=s.sectors.filter(sec=>!sec.lost).map(sec=>btn('wing-cover-'+sec.id,sec.name));
    openDialog('wing','FLIGHT COMMAND　/　编队电台','呼叫云隼二号','<p class="dialog-text">二号机'+status+'。'+(t?'当前选中「'+t.name+'」。':'当前没有选中目标。')+'</p><div class="wing-group"><b>编队指令</b>'+row(btn('wing-form','返回编队'),btn('wing-engage','协同当前目标',true))+'</div><div class="wing-group"><b>留守指定防区</b>'+row(...sectorButtons)+'</div>'+row(btn('resume','返回飞行')));
  }
  function pauseMenu(){
    if(game.state.survey){
      const state=game.state;
      openDialog('pause','ISLAND FLIGHT','航拍暂停','<p class="dialog-text">本次飞行已拍摄 '+state.phaseProgress+' / 4 处地标，获得 '+state.score+' 分。</p>'+
        row(btn('resume','继续飞行',true),btn('atlas','航图与相册'),btn('settings','飞行设置'))+
        row(btn('inspect','观察座机'),btn('toggle-audio',audio.muted?'开启声音':'静音'),btn('hangar','返回机库')));
      return;
    }
    const r=game.state.race;
    if(r){
      openDialog('pause','TIME TRIAL',r.course.name,'<p class="dialog-text">已过 '+r.index+' / '+r.gates.length+' 门　·　'+SkyRush.clock(r.elapsed)+'</p>'+
        '<p class="tip">穿过金色航门，沿青色光点进入下一弯。按 R 回到上一门，每次加时 3 秒。蓝色虚影是个人最快航迹。</p>'+
        row(btn('resume','继续飞行',true),btn('race-'+SkyRush.routes.indexOf(r.course),'重新起飞'),btn('courses','更换航线'))+
        row(btn('settings','飞行设置'),btn('inspect','观察座机'),btn('hangar','返回机库')));
      return;
    }
    const s=game.state;openDialog('pause','FLIGHT PAUSED',s.freeFlight?'训练暂停':'行动暂停','<p class="dialog-text">'+s.phaseName+'　·　'+timeString(s.elapsed)+'　·　全岛完整度 '+Math.round(s.islandHP)+'%</p>'+row(btn('resume','继续飞行',true),btn('command','岛防指挥'),btn('settings','飞行设置'),btn('manual','飞行手册'))+row(btn('level','恢复平飞'),btn('camera','切换视角'),btn('inspect','观察座机'),btn('replay','当前航迹'),btn('radio',audio.voiceEnabled?'关闭无线电语音':'开启无线电语音'),btn('toggle-audio',audio.muted?'开启声音':'静音'),btn('leave','返回机库')));
  }
  function timeString(v){return Math.floor(v/60)+':'+String(Math.floor(v%60)).padStart(2,'0');}
  let records={};
  try{records=JSON.parse(localStorage.getItem('skyguard-flight-records')||'{}')||{};}catch{}
  const levels={rookie:'新兵',standard:'标准',ace:'王牌'};
  function personalBest(id){
    const r=records[id+':'+$('difficulty').value];
    return r?'<p class="tip">个人纪录　'+Number(r.score)+' 分　/　最佳守岛完整度 '+Number(r.island)+'%</p>':'';
  }
  function recordWin(s){
    const key=s.operationId+':'+s.difficulty,old=records[key]||{};
    records[key]={score:Math.max(old.score||0,s.score),island:Math.max(old.island||0,Math.round(s.islandHP))};
    try{localStorage.setItem('skyguard-flight-records',JSON.stringify(records));}catch{}
  }
  function refreshBadges(){
    for(const [i,op] of ops.entries()){
      const item=document.querySelector('[data-stage="'+i+'"]');
      item.querySelector('.op-record')?.remove();
      const best=Object.keys(levels).reverse().find(l=>records[op.id+':'+l]);
      if(best){const small=document.createElement('small');small.className='op-record';small.textContent=levels[best]+'通关';item.append(small);}
    }
  }
  function tourSummary(legs){
    const total=legs.reduce((value,l)=>value+l.score,0);
    return '<div class="tour-title"><b>海岛联战　'+legs.length+' / 3</b><span>累计 '+total+' 分</span></div>';
  }
  function tourMenu(){
    const tour=game.pendingTour();if(!tour)return;
    const available=ops.map((op,index)=>({op,index})).filter(({op})=>!tour.legs.some(l=>l.id===op.id));
    const last=tour.legs.at(-1),units=tour.bases.filter(b=>b.unit).length;
    const list=available.map(({op,index})=>'<button class="tour-choice" data-action="next-'+index+'"><b>'+op.name+'　→</b><span>'+op.intro+'</span></button>').join('');
    openDialog('tour','CAMPAIGN　/　'+levels[tour.difficulty],'下一场行动',tourSummary(tour.legs)+
      '<p class="dialog-text">休整后，各守区恢复 34 点耐久，最低恢复至 55%。每处保留一支驻军，共 '+units+' 支。上场救援带来 '+last.rescued*10+' 额外指挥点。</p>'+list);
  }
  function debrief(){
    const s=game.state,won=s.mode==='won';
    if(s.front){
      const f=s.front;
      const totals=[['抵御波次',f.wave+' / 7'],['战场得分',s.score],['亲自击破',f.pilots],['友军击破',f.defenders],
        ['最高连击',f.bestChain],['精准闪避',f.perfect],['战术指令',f.orders],['收复阵地',f.retaken]];
      openDialog('debrief','SEVEN FLEETS　/　'+timeString(s.elapsed),won?'七国联军撤离':'会战失利',
        '<p class="dialog-text">'+s.resultReason+'</p><div class="debrief-grid">'+totals.map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
        '<div class="front-results">'+f.groups.map(g=>'<span><small>'+g.name+'</small><b>'+g.kills+' / '+g.total+'</b></span>').join('')+'</div>'+
        '<p class="tip">各编队战果按击破数 / 入场数统计。撤离的敌机不计入击破。</p>'+
        row(...(!won&&SkyFront.read()?[btn('front-resume','从检查点重试',true)]:[]),btn('front-brief','会战简报',won),btn('replay','航迹回放'),btn('hangar','返回机库')));return;
    }
    if(s.race){
      openDialog('debrief','TIME TRIAL　/　飞行成绩',s.race.course.name,SkySortie.raceResult(s,btn,row));
      return;
    }
    const stats=[['出击时间',timeString(s.elapsed)],['总得分',s.score],['击退空中单位',s.airKills],['击退地面与舰艇单位',s.groundKills],['增援次数',s.deployed],['全岛完整度',Math.round(s.islandHP)+'%']];
    stats.push(['海上救援',s.rescued+' 次'],['救援指挥点','+'+s.rescuePoints]);
    if(s.operationId==='relief'){
      const ship=s.allies[0];
      stats.push(['伴飞时长',Math.floor(ship.guidedTime||0)+' 秒'],['货轮耐久',Math.max(0,Math.round(100*ship.hp/ship.maxHp))+'%']);
    }
    const condition=s.sectors.map(t=>t.name.slice(0,2)+' '+(t.lost?'失守':Math.round(t.hp)+'%')).join('　');
    const complete=won&&s.tour.length===3;
    const primary=complete?[]:[won?btn('tour','选择下一场',true):btn('checkpoint','重试本阶段',true)];
    openDialog('debrief',won?'MISSION COMPLETE':'MISSION ENDED',complete?'三场联战完成':won?'行动完成':'行动失利',
      '<p class="dialog-text">'+s.resultReason+'</p>'+tourSummary(s.tour)+
      (complete&&s.tourBest?'<p>本难度联战最高分　'+s.tourBest+'</p>':'')+
      '<p class="tip">'+condition+'</p><div class="debrief-grid">'+stats.map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
      row(...primary,btn('replay','查看航迹',complete),btn('hangar','返回机库')));
  }
  function hangar(){audio.quietRadio();game.setMode('menu');resetInput();closeDialog(false);updateMode();}
  function updateMode(){
    const s=game.state,m=s.mode;if(lastMode===m)return;
    // A hidden tab can suspend the next animation frame before it silences the mix.
    if(m!=='playing'&&audio.active)audio.update(s);
    lastMode=m;menu.hidden=m!=='menu';hud.hidden=m!=='playing';world.hidden=m==='menu';
    if(m==='command')command.show();else if(!$('commandPanel').hidden)command.hide();
    if(m==='menu'){
      $('resumeSave').hidden=!game.hasCheckpoint()&&!game.pendingTour();
      $('resumeSave').textContent=game.hasCheckpoint()?'继续检查点 →':'继续联战 →';
      $('historyBtn').hidden=!recorder?.hasRecording();refreshBadges();audio.quietRadio();
    } else if(m==='lost'||m==='won'){if(m==='won'&&!s.race)recordWin(s);debrief();}
    if(m!=='playing'){resetInput();if(m!=='command')$('toast').hidden=true;}
    else{flightHUD.nextText=0;frame=performance.now();}
  }
  function closeCurrent(){
    if(panel==='front'&&['won','lost'].includes(game.state.mode)){debrief();return;}
    if(panel==='postcard'){showAtlas();return;}
    if(panel==='atlas'&&game.state.mode==='paused'){action('resume');return;}
    if(panel==='tour'&&game.state.mode==='won'){debrief();return;}
    if(panel==='dispatch'){action('resume');return;}
    if(panel==='courses'&&game.state.mode==='paused'){pauseMenu();return;}
    if(panel==='debrief'){hangar();return;}
    if(panel==='pause'){action('resume');return;}
    if(panel==='wing'){action('resume');return;}
    if((panel==='manual'||panel==='settings')&&game.state.mode==='paused'){pauseMenu();return;}
    if(panel==='confirm-leave'){pauseMenu();return;}
    if(panel==='replace'){if(returnPanel==='brief')brief();else closeDialog();return;}
    closeDialog();
  }
  let pendingStart='';
  const orbitPanel=$('aircraftViewer'),orbitSurface=$('orbitSurface'),orbitFingers=new Map(),inspectKeys=new Set();
  const views={front:[-2.46,.145],rear:[-.65,.27],top:[-Math.PI/2,1.49]};
  let inspection=null;
  function setInspectionView(name){
    if(!inspection||!views[name])return;
    const orbit=inspection.orbit;[orbit.azimuth,orbit.elevation]=views[name];orbit.zoom=1;orbit.revision++;
    inspection.dirty=true;for(const b of orbitPanel.querySelectorAll('[data-orbit]'))b.setAttribute('aria-pressed',String(b.dataset.orbit===name));
  }
  function orbitZoom(factor){
    if(!inspection)return;
    inspection.orbit.zoom=Math.max(.74,Math.min(1.52,inspection.orbit.zoom*factor));inspection.dirty=true;
  }
  function orbitRotate(dx,dy){
    if(!inspection)return;
    const o=inspection.orbit;o.azimuth=Math.atan2(Math.sin(o.azimuth-dx),Math.cos(o.azimuth-dx));
    o.elevation=Math.max(-.78,Math.min(1.50,o.elevation+dy));inspection.dirty=true;
    for(const b of orbitPanel.querySelectorAll('[data-orbit]'))b.setAttribute('aria-pressed','false');
  }
  function openInspection(){
    const s=game.state;if(inspection||!['menu','paused'].includes(s.mode)||!ensureScene())return;
    const origin=s.mode,orbit={azimuth:0,elevation:0,zoom:1,revision:0};
    const source=origin==='menu'?{...s,inspectCamera:orbit,enemies:[],allies:[],wingman:null,effects:[],projectiles:[],operationId:'main'}:s;
    if(origin!=='menu')source.inspectCamera=orbit;
    inspection={origin,source,orbit,dirty:true,lastDraw:-Infinity,w:0,h:0};
    resetInput();audio.quietRadio();audio.update(s);closeDialog(false);
    menu.hidden=true;hud.hidden=true;world.hidden=false;orbitPanel.hidden=false;$('toast').hidden=true;
    $('inspectBack').innerHTML=(origin==='menu'?'返回机库':'返回暂停菜单')+' <kbd>Esc</kbd>';
    $('orbitHint').textContent=matchMedia('(pointer:coarse)').matches?'拖动旋转 · 双指缩放':'拖动旋转 · 滚轮缩放';
    setInspectionView('front');orbitSurface.focus({preventScroll:true});
  }
  function closeInspection(){
    if(!inspection)return;
    const {origin,source}=inspection;delete source.inspectCamera;inspection=null;
    for(const id of orbitFingers.keys())if(orbitSurface.hasPointerCapture(id))orbitSurface.releasePointerCapture(id);
    orbitFingers.clear();orbitPanel.hidden=true;resetInput();frame=performance.now();lastMode='';lastRenderedState=null;
    updateMode();if(origin==='paused'){pauseMenu();dialog.querySelector('[data-action="inspect"]')?.focus({preventScroll:true});}
    else $('inspectAircraft').focus({preventScroll:true});
  }
  orbitPanel.addEventListener('click',e=>{const b=e.target.closest('[data-orbit]');if(b)setInspectionView(b.dataset.orbit);});
  orbitSurface.addEventListener('pointerdown',e=>{
    if(!inspection||e.button!==0)return;e.preventDefault();orbitSurface.focus({preventScroll:true});
    orbitFingers.set(e.pointerId,{x:e.clientX,y:e.clientY});orbitSurface.setPointerCapture(e.pointerId);
  });
  orbitSurface.addEventListener('pointermove',e=>{
    const p=orbitFingers.get(e.pointerId);if(!inspection||!p)return;
    const x=e.clientX,y=e.clientY;
    if(orbitFingers.size===1){
      const sensitivity=3.75/Math.max(270,Math.min(orbitSurface.clientWidth,orbitSurface.clientHeight));
      orbitRotate((x-p.x)*sensitivity,(y-p.y)*sensitivity);
    }else if(orbitFingers.size===2){
      const other=[...orbitFingers.values()].find(pt=>pt!==p);
      const oldGap=Math.hypot(p.x-other.x,p.y-other.y),gap=Math.hypot(x-other.x,y-other.y);
      if(oldGap>8&&gap>8)orbitZoom(oldGap/gap);
    }
    p.x=x;p.y=y;
  });
  function releaseOrbit(e){orbitFingers.delete(e.pointerId);}
  orbitSurface.addEventListener('pointerup',releaseOrbit);orbitSurface.addEventListener('pointercancel',releaseOrbit);
  orbitSurface.addEventListener('lostpointercapture',releaseOrbit);
  orbitSurface.addEventListener('wheel',e=>{if(inspection){e.preventDefault();orbitZoom(Math.exp(Math.max(-.24,Math.min(.24,e.deltaY*.0014))));}},{passive:false});
  orbitSurface.addEventListener('contextmenu',e=>e.preventDefault());

  function requestStart(kind){
    if(kind==='checkpoint'&&!game.hasCheckpoint()&&game.pendingTour()){tourMenu();return;}
    if(kind!=='training'&&kind!=='checkpoint'&&game.state.mode==='menu'&&game.pendingTour()){
      returnPanel=panel;pendingStart=kind;
      openDialog('replace','CAMPAIGN','重新开始联战？','<p class="dialog-text">新战役会替换当前的联战进度。</p>'+row(btn('tour','继续联战'),btn('replace-save','开始新行动',true)));return;
    }
    if(kind!=='training'&&kind!=='checkpoint'&&game.state.mode==='menu'&&game.hasCheckpoint()&&panel!=='replace'){
      returnPanel=panel;pendingStart=kind;
      openDialog('replace','SORTIE CHECKPOINT','开始新的行动？','<p class="dialog-text">当前检查点将由新行动替换。也可以直接继续上一次的阶段。</p>'+row(btn('checkpoint','继续原行动'),btn('replace-save','开始新行动',true)));return;
    }
    start(kind);
  }
  function navigate(site){
    if(!site){toast('此处超出飞行范围，请在群岛附近选点。');return;}
    SkyAtlas.navigate(game.state,site);action('resume');
  }
  function showAtlas(){
    const s=game.state;
    if(s.race&&s.mode!=='menu')return;
    if(s.mode==='playing'){game.setMode('paused');updateMode();}
    openDialog('atlas','ARCHIPELAGO　/　岬湾群岛',s.mode==='menu'?'群岛航拍':'群岛航图',SkyAtlas.markup(s));
    SkyAtlas.drawChart(s,navigate);
  }
  window.addEventListener('resize',()=>{if(panel==='atlas')SkyAtlas.drawChart(game.state,navigate);});
  function takePhoto(){
    const s=game.state;
    if(s.survey&&s.mode==='playing'&&s.elapsed>=s.survey.readyAt){
      s.survey.requested=true;s.survey.readyAt=s.elapsed+.33;
    }
  }
  function action(a) {
    audio.unlock();audio.event('tap');
    const s=game.state;
    if(a.startsWith('flyout-')){start('survey',Number(a.slice(7)));return;}
    if(a.startsWith('navigate-')){navigate(SkyIsland.sights[Number(a.slice(9))]);return;}
    if(a.startsWith('postcard-')){
      const index=Number(a.slice(9));
      openDialog('postcard','PHOTO LOG　/　航拍图鉴',SkyIsland.sights[index].name,SkyAtlas.postcard(index));return;
    }
    if(s.survey&&s.mode==='playing'){
      if(a==='command'){showAtlas();return;}
      if(a==='cycle'){SkyAtlas.cycle(s);toast('飞往'+s.waypoint.name,1800);return;}
      if(['wing','dispatch','manual'].includes(a))return;
    }
    if(a.startsWith('race-')){start('race',Number(a.slice(5)));return;}
    if(a.startsWith('next-')){start('next',Number(a.slice(5)));return;}
    if(s.race&&s.mode==='playing'&&['command','wing','cycle','manual','dispatch'].includes(a))return;
    if(a.startsWith('send-')&&panel==='dispatch'){
      const [,id,kind]=a.split('-');
      game.setMode('playing');
      const report=game.deploy(id,kind);
      action('resume');toast(report.message,2400);return;
    }
    if(a.startsWith('wing-')){
      const [,order,id]=a.split('-');
      game.setMode('playing');
      const report=game.orderWingman(order,id);
      if(report.ok){action('resume');toast(report.message,2600);}
      else{game.setMode('paused');toast(report.message,2600);}
      return;
    }
    switch(a){
      case 'front-brief':frontBrief();break;
      case 'front':case 'front-deploy':case 'front-resume':start(a);break;
      case 'focus':if(s.mode==='playing'&&s.front)SkyFront.cycle(game);break;
      case 'atlas':showAtlas();break;
      case 'shutter':takePhoto();break;
      case 'unpin':SkyAtlas.navigate(s,null);action('resume');break;
      case 'courses':
        openDialog('courses','FLIGHT CIRCUIT','穿门竞速',SkySortie.coursePicker());
        dialog.querySelectorAll('.route-option canvas').forEach((canvas,i)=>SkySortie.drawMap(canvas,SkyRush.routes[i]));
        break;
      case 'tour':tourMenu();break;
      case 'recover':
        if(s.race&&s.mode==='playing'&&!s.race.lead){resetInput();SkyRush.recover(game);}
        break;
      case 'dispatch':
        if(s.mode!=='playing')break;
        game.setMode('paused');updateMode();
        openDialog('dispatch','AIR COMMAND','快速增援',SkySortie.quickPanel(game)+row(btn('resume','返回飞行',true),btn('command','完整地图')));
        break;
      case 'inspect':openInspection();break;
      case 'inspect-back':closeInspection();break;
      case 'inspect-far':orbitZoom(1.14);break;
      case 'inspect-near':orbitZoom(1/1.14);break;
      case 'practice':start('practice');break;
      case 'launch':case 'predeploy':case 'training':case 'checkpoint':requestStart(a);break;
      case 'replace-save':start(pendingStart);break;
      case 'settings':flightSettings();break;
      case 'reset-flight-options':flightOptions.comfort=true;flightOptions.sensitivity=90;for(const name of Object.keys(audio.levels))audio.setLevel(name,85);setRenderQuality('auto');saveFlightOptions();flightSettings();break;
      case 'reverse':if(s.mode==='playing')director.reverse(s.player);break;
      case 'level':if(s.mode==='paused')action('resume');if(s.mode==='playing')director.level();break;
      case 'brief':brief();break;
      case 'sound':case 'toggle-audio':audio.toggle();soundUI();if(panel==='pause')pauseMenu();break;
      case 'radio':audio.toggleRadio();pauseMenu();break;
      case 'full':if(document.fullscreenElement){document.exitFullscreen?.().catch(()=>{});}else{main.requestFullscreen?.().catch(()=>toast('可使用浏览器全屏键 F11'));}break;
      case 'manual':if(s.mode==='playing'){game.setMode('paused');updateMode();}manual();break;
      case 'pause':if(s.mode==='playing'){game.setMode('paused');updateMode();pauseMenu();}else if(s.mode==='paused')action('resume');break;
      case 'resume':closeDialog(false);game.setMode('playing');frame=performance.now();updateMode();break;
      case 'command':if(s.mode==='playing'||s.mode==='paused'){closeDialog(false);game.setMode('command');}else if(s.mode==='command')game.setMode('playing');updateMode();break;
      case 'wing':wingMenu();break;
      case 'camera':camera();break;
      case 'cycle':cyclePulse=true;break;
      case 'replay':
        if(!recorder?.hasRecording()){toast('当前还没有可回看的航迹');break;}
        {const prev=panel;closeDialog(false);replayOpen=true;
          recorder.open(()=>{replayOpen=false;if(prev==='debrief')debrief();else if(prev==='pause')pauseMenu();else $('historyBtn').focus();});}break;
      case 'leave':openDialog('confirm-leave','RETURN TO BASE','结束本次出击？','<p class="dialog-text">'+(s.front?'会战单独保存。打开「七国联合攻势」可从最近一处检查点继续。':s.freeFlight?'将退出训练空域。':'当前阶段开始时的检查点已保留，可以从机库继续。')+'</p>'+row(btn('close','继续行动'),btn('hangar','返回机库',true)));break;
      case 'hangar':hangar();break;
      case 'close':closeCurrent();break;
    }
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.stage!==undefined){choose(Number(b.dataset.stage));audio.unlock();audio.event('tap');}
    else if(b.dataset.action)action(b.dataset.action);
  });
  document.addEventListener('keydown',e=>{
    if(inspection){
      if(e.code==='Escape'){e.preventDefault();closeInspection();return;}
      if(e.code==='Tab'){
        const items=[orbitSurface,...orbitPanel.querySelectorAll('button')],i=items.indexOf(document.activeElement);
        if((e.shiftKey&&i<=0)||(!e.shiftKey&&i===items.length-1)){e.preventDefault();items[e.shiftKey?items.length-1:0]?.focus();}
        return;
      }
      inspectKeys.add(e.code);
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)){
        e.preventDefault();orbitRotate(e.code==='ArrowLeft'?.10:e.code==='ArrowRight'?-.10:0,e.code==='ArrowUp'?.08:e.code==='ArrowDown'?-.08:0);
      }else if(e.code==='Equal'||e.code==='Minus'){e.preventDefault();orbitZoom(e.code==='Equal'?1/1.1:1.1);}
      else if(e.code==='Home'){e.preventDefault();setInspectionView('front');}
      return;
    }
    if(inspectKeys.has(e.code))return;
    if(replayOpen)return;
    if(!overlay.hidden&&e.code==='Tab'){
      const focusable=[...dialog.querySelectorAll('button:not(:disabled),select,input:not(:disabled),summary,a[href]')],i=focusable.indexOf(document.activeElement);
      if((i<=0&&e.shiftKey)||(i===focusable.length-1&&!e.shiftKey)){e.preventDefault();focusable[e.shiftKey?focusable.length-1:0]?.focus();}return;
    }
    if(e.code==='Escape'){if(!overlay.hidden){e.preventDefault();closeCurrent();}else if(game.state.mode==='command')action('command');else if(game.state.mode==='playing')action('pause');return;}
    if(!overlay.hidden){
      if(panel==='atlas'&&e.code==='KeyN'&&!e.repeat)closeCurrent();
      if(panel==='dispatch'&&e.code==='KeyT'&&!e.repeat)action('resume');
      return;
    }
    if(game.state.mode==='command'){if(e.code==='KeyM'&&!e.repeat){e.preventDefault();action('command');}return;}
    if(game.state.mode!=='playing')return;
    e.preventDefault();audio.unlock();
    if(e.code==='KeyN'){if(!e.repeat)showAtlas();return;}
    if(game.state.front&&e.code==='KeyZ'){if(!e.repeat)action('focus');return;}
    if(game.state.survey&&e.code==='KeyF'){if(!e.repeat)takePhoto();return;}
    if(e.code==='KeyT'||(e.code==='KeyR'&&game.state.race)){
      if(!e.repeat)action(e.code==='KeyT'?'dispatch':'recover');
      return;
    }
    if(!e.repeat){
      const map={KeyM:'command',KeyG:'wing',KeyH:'manual',KeyP:'pause',KeyV:'camera',KeyQ:'cycle',KeyX:'reverse',KeyC:'level',Tab:'cycle'};
      if(map[e.code]){action(map[e.code]);return;}
    }
    pressed.add(e.code);
  });
  document.addEventListener('keyup',e=>{pressed.delete(e.code);inspectKeys.delete(e.code);});
  function autoPause(){
    audio.stopPreview();
    inspectKeys.clear();orbitFingers.clear();
    if(game.state.mode==='playing'){game.setMode('paused');updateMode();pauseMenu();}
    resetInput();
  }
  window.addEventListener('blur',autoPause);document.addEventListener('visibilitychange',()=>{if(document.hidden)autoPause();frame=performance.now();});
  window.addEventListener('pagehide',()=>audio.quietRadio());
  function pointerAxes(e){
    const r=world.getBoundingClientRect();
    return {x:(e.clientX-r.left)*2/r.width-1,y:1-(e.clientY-r.top)*2/r.height};
  }
  world.addEventListener('pointermove',e=>{
    if(game.state.mode!=='playing'||e.pointerType==='touch'||!(e.movementX||e.movementY))return;
    const {x,y}=pointerAxes(e);director.pointer(x,y);
  });
  // Mouse button events report each button change, including chords.
  let flightPointerType='';
  world.addEventListener('pointerdown',e=>{flightPointerType=e.pointerType;});
  world.addEventListener('mousedown',e=>{
    if(game.state.mode!=='playing'||flightPointerType!=='mouse')return;
    if(e.button===0&&game.state.survey){e.preventDefault();takePhoto();return;}
    if(e.button===0){mouse.gunHeld=true;mouse.gunTap=true;}
    else if(e.button===2)mouse.missileTap=true;
    else if(e.button===1){const {x,y}=pointerAxes(e);director.reverse(game.state.player,x,y);}
    else return;
    e.preventDefault();audio.unlock();
  });
  window.addEventListener('mouseup',e=>{if(e.button===0)mouse.gunHeld=false;});
  world.addEventListener('auxclick',e=>{if(game.state.mode==='playing'&&e.button===1)e.preventDefault();});
  world.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch'){director.releasePointer();mouse.gunHeld=mouse.gunTap=mouse.missileTap=false;}});
  world.addEventListener('pointercancel',resetMouse);
  window.addEventListener('resize',resetMouseSteering);
  world.addEventListener('contextmenu',e=>{if(game.state.mode==='playing')e.preventDefault();});
  const stickEl=$('stick');
  function moveStick(e){
    if(stickPointer!==e.pointerId)return;
    const r=stickEl.getBoundingClientRect();let xx=(e.clientX-r.left-r.width/2)/(r.width*.4),yy=(r.top+r.height/2-e.clientY)/(r.width*.4);
    const len=Math.max(1,Math.hypot(xx,yy));stick.x=xx/len;stick.y=yy/len;
    stickEl.firstElementChild.style.transform='translate('+stick.x*27+'px,'+(-stick.y*27)+'px)';
  }
  stickEl.addEventListener('pointerdown',e=>{e.preventDefault();stickEl.setPointerCapture(e.pointerId);stickPointer=e.pointerId;moveStick(e);});
  stickEl.addEventListener('pointermove',moveStick);
  stickEl.addEventListener('lostpointercapture',()=>{stickPointer=null;stick.x=stick.y=0;stickEl.firstElementChild.style.transform='';});
  document.querySelectorAll('[data-held]').forEach(b=>{
    b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touchHeld.add(b.dataset.held);b.classList.add('active');});
    b.addEventListener('lostpointercapture',()=>{touchHeld.delete(b.dataset.held);b.classList.remove('active');});
  });
  function readPad(){
    try{return [...(navigator.getGamepads?.()||[])].find(v=>v?.mapping==='standard');}catch{return null;}
  }
  function handlePad(s,pad){
    if(!pad)return;
    const pb=i=>!!pad.buttons[i]?.pressed;
    const edge=(key,pressed)=>{const first=pressed&&!buttons[key];buttons[key]=pressed;return first;};
    const accept=edge('accept',pb(0)),back=edge('back',pb(1)),cycle=edge('cycle',pb(3)),cam=edge('camera',pb(2)),map=edge('map',pb(8)),wing=edge('wing',pb(11)),level=edge('level',pb(10)),pause=edge('pause',pb(9));
    const up=edge('up',pb(12)),down=edge('down',pb(13)),left=edge('left',pb(14)),right=edge('right',pb(15));
    if(inspection){
      if(back||pause){closeInspection();return;}
      if(left||right||up||down){const keys=Object.keys(views),active=orbitPanel.querySelector('[data-orbit][aria-pressed=true]')?.dataset.orbit;
        setInspectionView(keys[(Math.max(0,keys.indexOf(active))+(right||down?1:-1)+keys.length)%keys.length]);}
      const dx=Number(pad.axes[0])||0,dy=Number(pad.axes[1])||0;if(Math.abs(dx)+Math.abs(dy)>.20)orbitRotate(dx*.026,-dy*.026);
      if(accept&&orbitPanel.contains(document.activeElement)&&document.activeElement.tagName==='BUTTON')document.activeElement.click();
      return;
    }
    if(replayOpen){if(back)recorder.close();return;}
    if(s.mode==='playing'){
      if(s.race&&accept)action('recover');
      if(s.survey&&accept)takePhoto();
      if(cycle)action('cycle');
      if(cam)action('camera');
      if(level)action('level');
      if(map)action('command');else if(wing)action('wing');else if(pause)action('pause');
      return;
    }
    if(s.mode==='command'&&(map||back)){action('command');return;}
    if(!overlay.hidden&&(back||pause)){closeCurrent();return;}
    const container=!overlay.hidden?dialog:s.mode==='command'?$('commandPanel'):menu;
    const focused=document.activeElement;
    if(panel==='settings'&&focused?.type==='range'&&(left||right)){
      if(right)focused.stepUp();else focused.stepDown();
      focused.dispatchEvent(new Event('input'));return;
    }
    const prev=up||left,next=down||right;
    const options=[...container.querySelectorAll('button:not([disabled]),select:not([disabled]),input:not([disabled])')].filter(el=>el.getClientRects().length>0);
    if(prev||next){
      const idx=options.indexOf(document.activeElement);
      options[(idx+(next?1:-1)+options.length)%options.length]?.focus({preventScroll:false});
    }else if(accept){
      const el=options.includes(document.activeElement)?document.activeElement:options.find(e=>e.dataset.action==='launch')||options[0];
      if(el?.tagName==='SELECT'){el.selectedIndex=(el.selectedIndex+1)%el.options.length;el.dispatchEvent(new Event('change'));}else el?.click();
    }
  }
  function controls(s,pad,dt){
    const k=key=>pressed.has(key)?1:0;
    const pb=i=>!!pad?.buttons[i]?.pressed,axis=n=>Math.abs(n||0)>.13?n:0;
    const turn=clamp(k('KeyD')+k('ArrowRight')-k('KeyA')-k('ArrowLeft')+stick.x+axis(pad?.axes[0]));
    const pitch=clamp(k('KeyW')+k('ArrowUp')-k('KeyS')-k('ArrowDown')+stick.y-axis(pad?.axes[1]));
    const assist=!s.race&&!!(k('KeyF')||touchHeld.has('assist')||pb(6));
    if(turn||pitch||assist)resetMouseSteering();
    const steering=director.sample(s.player,dt,flightOptions.sensitivity,flightOptions.comfort);
    const input={...steering,turn:turn||steering.turn,pitch:pitch||steering.pitch,
      throttle:clamp(k('Digit2')+k('NumpadAdd')+Number(pb(12))+Number(touchHeld.has('throttleUp'))-k('Digit1')-k('NumpadSubtract')-Number(pb(13))-Number(touchHeld.has('throttleDown'))),
      brake:!!(k('KeyB')||touchHeld.has('brake')||pb(4)),boost:!!(k('Space')||k('ShiftLeft')||k('ShiftRight')||touchHeld.has('boost')||pb(5)),
      gun:!!(mouse.gunHeld||mouse.gunTap||k('KeyJ')||touchHeld.has('gun')||pb(7)),
      missile:!!(mouse.missileTap||k('KeyR')||touchHeld.has('missile')||pb(0)),evade:!!(k('KeyE')||touchHeld.has('evade')||pb(1)),cycle:cyclePulse,assist};
    cyclePulse=false;mouse.gunTap=false;mouse.missileTap=false;
    const t=input.assist?s.enemies.find(e=>e.id===s.targetId):null;
    if(t){const p=s.player,dx=t.x-p.x,dz=t.z-p.z,lead=Math.min(1,Math.hypot(dx,dz)/790);
      const tx=dx+(t.vx||0)*lead,tz=dz+(t.vz||0)*lead,ty=t.y-p.y+(t.vy||0)*lead;
      const yaw=Math.atan2(tx,-tz)-p.yaw,pitch=Math.atan2(ty,Math.max(1,Math.hypot(tx,tz)))-p.pitch;
      if(Math.abs(input.turn)<.08)input.turn=clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw))*2.6);
      if(Math.abs(input.pitch)<.08)input.pitch=clamp(pitch*3.2);
    }
    return input;
  }
  function loop(now){
    const dt=Math.min(.09,Math.max(0,(now-frame)/1000));frame=now;
    const pad=readPad();handlePad(game.state,pad);
    if(inspection){
      const v=inspection;
      if(v.dirty||now-v.lastDraw>400||v.w!==world.clientWidth||v.h!==world.clientHeight){
        v.dirty=false;v.lastDraw=now;v.w=world.clientWidth;v.h=world.clientHeight;
        v.source.renderQuality=renderQuality;scene.render(v.source,0);
      }
      requestAnimationFrame(loop);return;
    }
    const s=game.state,playing=s.mode==='playing',input=playing?controls(s,pad,dt):{};
    s.comfortMode=flightOptions.comfort;
    s.renderQuality=renderQuality;
    if(playing&&s.mode==='playing'){
      const phase=s.phase;
      game.update(dt,input);
      if(s.phase!==phase)director.reset();
      practiceStep(s,input,dt);
    }
    const events=game.drainEvents();
    s.cockpitOverlayReady=flightHUD.cockpit.ready;
    hud.classList.toggle('cockpit-view',s.cameraMode==='cockpit'&&s.cockpitOverlayReady);
    if(s.mode!=='menu'&&!s.race&&!s.survey)recorder?.record(s,events,dt);
    if(scene&&!['menu','command'].includes(s.mode)&&(playing||lastRenderedState!==s||lastRenderedView!==s.cameraMode||lastRenderedComfort!==s.comfortMode||lastRenderedWidth!==world.clientWidth||lastRenderedHeight!==world.clientHeight)){
      scene.render(s,dt);lastRenderedState=s;lastRenderedView=s.cameraMode;lastRenderedWidth=world.clientWidth;lastRenderedHeight=world.clientHeight;
      if(s.survey?.requested&&s.mode==='playing')SkyAtlas.capture(game,scene,world,audio);
      lastRenderedComfort=s.comfortMode;
    }
    audio.update(s);
    for(const ev of events){
      audio.event(ev.kind,ev);
      if(ev.kind==='hurt')flightHUD.damage=.65;
      if(ev.kind==='hit'||ev.kind==='kill')flightHUD.hit=.21;
      if(!s.comfortMode&&(ev.kind==='hurt'||ev.kind==='missile'||ev.kind==='evade')&&pad?.vibrationActuator?.playEffect){
        pad.vibrationActuator.playEffect('dual-rumble',{duration:ev.kind==='hurt'?220:100,weakMagnitude:.32,strongMagnitude:ev.kind==='hurt'?.55:.16}).catch(()=>{});
      }
    }
    updateMode();
    if(s.mode==='playing'){
      flightHUD.draw(s,scene,dt,input);
      if(!s.race&&$('supplyCount').textContent!==String(s.resources))$('supplyCount').textContent=s.resources;
      if(s.notice&&s.notice.id!==noticeId){noticeId=s.notice.id;toast(s.notice.text,Math.min(3000,s.notice.time*1000));}
      if(s.radio&&s.radio.id!==radioId){radioId=s.radio.id;audio.event('radio');audio.speak(s.radio.text);}
    }else if(s.mode==='command'){commandClock+=dt;if(commandClock>=.16){commandClock=0;command.update();}}
    if(panel==='settings'){
      const sample=previewDirector.sample(s.player,dt,flightOptions.sensitivity,flightOptions.comfort);
      $('practiceCue').style.left=(50+sample.turn*46)+'%';
    }
    requestAnimationFrame(loop);
  }
  soundUI();choose(0);updateMode();requestAnimationFrame(loop);
})();
