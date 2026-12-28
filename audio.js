'use strict';

class SkyAudio {
  constructor() {
    this.muted=false;
    this.voiceEnabled=true;
    try {
      this.muted=localStorage.getItem('skyguard-muted')==='yes';
      this.voiceEnabled=localStorage.getItem('skyguard-radio')!=='off';
    } catch {}
    this.active=false;
    this.inside=false;
    this.voices=new Set();
    this.samples=new Map();
    this.last=Object.create(null);
    this.gunIndex=0;
    this.nextRail=-1;
    this.rails=new Map();
    this.motors=new Map();
    this.previewTimers=[];
    this.previewVoices=new Set();
    this.lastRound=-Infinity;
    this.nextEngine=0;
    this.layers=new Map();
    this.approaches=new Map();
    this.levels={flight:85,effects:85,weapons:85};
    try{
      const saved=JSON.parse(localStorage.getItem('skyguard-mix'));
      if(saved&&saved.weapons===undefined)saved.weapons=saved.effects;
      for(const key of Object.keys(this.levels)){
        if(Number.isFinite(saved?.[key]))this.levels[key]=Math.min(100,Math.max(0,saved[key]));
      }
    }catch{}
    window.addEventListener('pagehide',event=>{
      this.quietFlight();
      if(!event.persisted && this.ctx){
        this.engine?.stop();
        for(const layer of this.layers.values())layer.src.stop();
        this.ctx.close().catch(()=>{});
      }
    });
  }

  unlock() {
    if(!this.ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio||!window.SkyAudioBank)return;
      try{
        const c=this.ctx=new Audio();
        this.master=c.createGain();
        this.master.gain.value=this.muted?0:.82;
        const compressor=c.createDynamicsCompressor();
        compressor.threshold.value=-8;
        compressor.knee.value=7;
        compressor.ratio.value=4;
        compressor.attack.value=.003;
        compressor.release.value=.14;
        // Leave low levels unchanged. Catch coincident ignition, impacts and gun peaks.
        this.output=c.createWaveShaper();
        this.output.curve=Float32Array.from({length:4097},(_,i)=>{
          const v=i/2048-1,x=Math.abs(v);
          return x<.70?v:Math.sign(v)*(.70+.20*Math.tanh((x-.70)/.20));
        });
        this.master.connect(compressor).connect(this.output).connect(c.destination);
        this.flightBus=c.createGain();this.effectsBus=c.createGain();this.weaponBus=c.createGain();
        this.flightBus.gain.value=this.levels.flight/85;
        this.effectsBus.gain.value=this.levels.effects/85;
        this.weaponBus.gain.value=this.levels.weapons/85;
        this.flightBus.connect(this.master);this.effectsBus.connect(this.master);this.weaponBus.connect(this.master);
        // One early reflection from the underside of the deck. No feedback into the dry mix.
        const echo=c.createDelay(.25),muffle=c.createBiquadFilter();
        this.reflection=c.createGain();this.reflection.gain.value=0;
        echo.delayTime.value=.115;muffle.type='lowpass';muffle.frequency.value=1750;
        this.flightBus.connect(echo).connect(muffle).connect(this.reflection).connect(this.master);
        const bank=window.SkyAudioBank;
        for(const [name,encoded] of Object.entries(bank.samples)){
          const pcm=atob(encoded);
          const buffer=c.createBuffer(1,pcm.length/2,bank.rate),channel=buffer.getChannelData(0);
          for(let i=0;i<channel.length;i++){
            const value=pcm.charCodeAt(i*2)|(pcm.charCodeAt(i*2+1)<<8);
            channel[i]=(value>=32768?value-65536:value)/32768;
          }
          this.samples.set(name,buffer);
        }
        this.engine=c.createBufferSource();this.engine.buffer=this.samples.get('engine');
        this.engine.loop=true;
        this.engineFilter=c.createBiquadFilter();this.engineFilter.type='lowpass';this.engineFilter.Q.value=.6;
        this.engineGain=c.createGain();this.engineGain.gain.value=0;
        this.engine.connect(this.engineFilter).connect(this.engineGain).connect(this.flightBus);
        this.engine.start();
        for(const [name,data] of Object.entries(window.SkyFlightBank||{})){
          this.loadRecording(name,data).catch(()=>{}); // Original PCM engine remains available if decoding fails.
        }
      }catch{
        this.ctx?.close().catch(()=>{});this.ctx=null;this.samples.clear();return;
      }
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
  }

  setLevel(name,value){
    if(!Object.hasOwn(this.levels,name)||!Number.isFinite(value))return;
    this.levels[name]=Math.min(100,Math.max(0,value));
    const bus=name==='flight'?this.flightBus:name==='weapons'?this.weaponBus:this.effectsBus;
    if(bus)bus.gain.setTargetAtTime(this.levels[name]/85,this.ctx.currentTime,.028);
    try{localStorage.setItem('skyguard-mix',JSON.stringify(this.levels));}catch{}
  }
  async loadRecording(name,encoded){
    const c=this.ctx;
    const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
    const buffer=await c.decodeAudioData(bytes.buffer);
    if(c.state==='closed')return;
    this.samples.set(name,buffer);
    if(name==='flypast'||name==='shutter')return;
    // Crossfade the decoded ends, including any padding introduced by the audio codec.
    const edge=Math.round(c.sampleRate*.19);
    for(let n=0;n<buffer.numberOfChannels;n++){
      const channel=buffer.getChannelData(n),end=channel.length-edge;
      for(let i=0;i<edge;i++){
        const a=i/edge*Math.PI*.5;
        channel[end+i]=channel[end+i]*Math.cos(a)+channel[i]*Math.sin(a);
      }
    }
    const src=c.createBufferSource(),filter=c.createBiquadFilter(),pan=c.createStereoPanner(),gain=c.createGain();
    src.buffer=buffer;src.loop=true;src.loopStart=edge/c.sampleRate;
    filter.type='lowpass';filter.Q.value=.58;gain.gain.value=0;
    src.connect(filter).connect(pan).connect(gain).connect(this.flightBus);
    src.start(0,src.loopStart);
    this.layers.set(name,{src,filter,pan,gain});
    this.nextEngine=0;
  }
  mixLayer(name,level,rate,cutoff,pan,now){
    const layer=this.layers.get(name);
    if(!layer)return;
    layer.src.playbackRate.setTargetAtTime(rate,now,name==='core'?.41:.20);
    layer.filter.frequency.setTargetAtTime(cutoff,now,.13);
    layer.pan.pan.setTargetAtTime(pan,now,.11);
    layer.gain.gain.setTargetAtTime(level,now,name==='hot'?.16:.105);
  }
  flypasts(state,now){
    if(!this.samples.has('flypast'))return;
    const p=state.player,nearby=new Set();
    for(const obj of [state.wingman,...(state.front?.patrols||[]),...(state.enemies||[])]){
      if(!obj||obj.dead||!['fighter','bomber','wingman'].includes(obj.type))continue;
      const x=obj.x-p.x,z=obj.z-p.z,d=Math.hypot(x,z,obj.y-p.y);
      if(d>500)continue;
      nearby.add(obj.id);
      const last=this.approaches.get(obj.id);
      this.approaches.set(obj.id,{d,t:now});
      if(!last||now-last.t<.015||now-last.t>.35||d>162||now<(this.nextPass||0))continue;
      const closing=(last.d-d)/(now-last.t);
      if(closing<74||closing>440||d/closing>.85)continue;
      const side=(x*Math.cos(p.yaw)+z*Math.sin(p.yaw))<0?-1:1;
      const pan=side*(this.inside?.43:.78);
      this.sample('flypast',(this.inside?.095:.20)*Math.min(1,closing/160),{
        rate:1.52,pan,endPan:-pan*.35,sweep:1.35,cutoff:this.inside?1760:8400,endCutoff:820});
      this.nextPass=now+2.7;
    }
    for(const id of this.approaches.keys())if(!nearby.has(id))this.approaches.delete(id);
  }
  toggle() {
    this.muted=!this.muted;this.unlock();
    if(this.muted){this.quietFlight();for(const v of this.voices)this.stop(v,.012);}
    if(this.ctx)this.master.gain.setTargetAtTime(this.muted?0:.82,this.ctx.currentTime,.013);
    try{localStorage.setItem('skyguard-muted',this.muted?'yes':'no');}catch{}
  }
  toggleRadio() {
    this.voiceEnabled=!this.voiceEnabled;
    if(!this.voiceEnabled)this.quietRadio();
    try{localStorage.setItem('skyguard-radio',this.voiceEnabled?'on':'off');}catch{}
  }
  quietRadio() {
    if(this.talking && 'speechSynthesis' in window){speechSynthesis.cancel();this.talking=false;}
  }
  speak(text) {
    if(!this.voiceEnabled||this.muted||!this.active||!('speechSynthesis' in window)||!text)return;
    const voice=speechSynthesis.getVoices().find(v=>v.localService && /^zh[-_](CN|Hans)/i.test(v.lang));
    if(!voice)return;
    this.quietRadio();
    const speech=new SpeechSynthesisUtterance(text);
    speech.voice=voice;speech.lang=voice.lang;speech.rate=1.12;speech.pitch=.9;speech.volume=.64;
    this.talking=true;speech.onend=()=>{this.talking=false;};speechSynthesis.speak(speech);
  }

  quietFlight() {
    this.stopPreview();
    this.quietRadio();
    for(const voice of this.voices)if(voice.flight)this.stop(voice,.025);
    this.cycleTail=null;this.contact=null;this.last=Object.create(null);
    this.approaches.clear();this.burning=false;
    this.motors.clear();this.lastRound=-Infinity;this.salvo=null;
    if(this.reflection)this.reflection.gain.setTargetAtTime(0,this.ctx.currentTime,.008);
    for(const layer of this.layers.values())layer.gain.gain.setTargetAtTime(0,this.ctx.currentTime,.011);
    if(this.ctx&&this.engineGain)this.engineGain.gain.setTargetAtTime(0,this.ctx.currentTime,.012);
  }
  update(state) {
    if(!this.ctx)return;
    const flying=state.mode==='playing',inside=state.cameraMode==='cockpit';
    const changed=flying!==this.active||inside!==this.inside;
    if(!flying&&this.active)this.quietFlight();
    this.active=flying;this.inside=inside;
    const now=this.ctx.currentTime;
    if(!flying||(!changed&&now<this.nextEngine))return;
    this.nextEngine=now+.05;
    this.trackMotors(state,now);
    const p=state.player,burn=!!p.boost;
    this.engine.playbackRate.setTargetAtTime(.79+Math.min(220,p.speed)*.0022+(burn?.10:0),now,.18);
    const speed=Math.min(1,Math.max(0,(p.speed-50)/140)),turn=p.turnRate||0;
    const surface=window.SkyIsland?.worldHeight(p.x||0,p.z||0)||0;
    const proximity=Math.max(0,1-Math.max(0,(p.y??120)-surface)/110);
    const pressure=Math.min(1,Math.abs(turn)*.45+proximity*.56);
    const bridge=window.SkyIsland?.bridge;
    let bounce=0;
    if(bridge&&Math.abs(p.z)<400&&p.y<bridge.deck(p.z)){
      const offset=(p.x-bridge.x)/29,clearance=(bridge.deck(p.z)-p.y)/43;
      bounce=(inside?.36:.74)/(1+offset*offset+clearance*clearance);
    }
    this.reflection.gain.setTargetAtTime(bounce,now,bounce>.15?.042:.15);
    this.engineFilter.frequency.setTargetAtTime((inside?(burn?1450:930):(burn?6900:3750))*(1+.21*pressure),now,.12);
    const real=this.layers.has('core');
    this.engineGain.gain.setTargetAtTime((real?.032:inside?.105:.15)*(1+.26*pressure),now,.12);
    const rpm=.72+.34*(p.throttle??.58)+.10*speed+(burn?.14:0);
    this.mixLayer('core',(inside?.137:.218)*(.74+.38*speed),rpm,inside?1220:4600,-turn*.035,now);
    this.mixLayer('wind',(.036+speed*speed*.115+pressure*.044+(p.braking?.049:0))*(inside?.72:1),
      .82+.27*speed,inside?3100:9800,Math.max(-.38,Math.min(.38,-turn*.19)),now);
    this.mixLayer('hot',(burn?1:.07)*(inside?.145:.264),.90+.18*speed,inside?1720:9600,turn*.034,now);
    this.mixLayer('rain',state.operationId==='storm'?(inside?.11:.082):0,.83+speed*.31,inside?4900:8300,.06,now);
    if(burn&&!this.burning&&!this.muted){
      this.sample('air',inside?.105:.17,{rate:.75,cutoff:inside?1150:4600,endCutoff:650});
    }
    this.burning=burn;
    if(!this.muted)this.flypasts(state,now);
  }

  // Both scheduled sources and sounding sources can be cancelled on pause.
  track(source,amp,nodes,start,flight=true) {
    const voice={source,amp,nodes,start,flight,stopping:false};
    this.voices.add(voice);
    source.onended=()=>{
      for(const node of nodes)node.disconnect();
      this.voices.delete(voice);
      this.previewVoices.delete(voice);
      if(this.salvo===voice)this.salvo=null;
      if(this.cycleTail===voice)this.cycleTail=null;
      if(this.contact?.voice===voice)this.contact=null;
    };
    if(this.voices.size>36){
      const oldest=[...this.voices].find(v=>!v.stopping && v!==voice);
      if(oldest)this.stop(oldest,.004);
    }
    return voice;
  }
  stop(v,fade=.012) {
    if(!v || v.stopping)return;
    v.stopping=true;
    const now=this.ctx.currentTime;
    if(v.start<=now){
      v.amp.gain.cancelScheduledValues(now);
      v.amp.gain.setTargetAtTime(0,now,Math.max(.001,fade/4));
    }
    try{v.source.stop(v.start>now?now:now+fade);}catch{}
  }
  sample(name,level,{delay=0,rate=1,pan=0,endPan=pan,cutoff=14500,endCutoff=cutoff,sweep=.5,flight=true,weapon=false,loop=false}={}) {
    const c=this.ctx,buffer=this.samples.get(name);
    if(!buffer)return null;
    const start=c.currentTime+Math.max(0,delay),src=c.createBufferSource(),amp=c.createGain();
    const filter=c.createBiquadFilter(),stereo=c.createStereoPanner();
    src.buffer=buffer;src.playbackRate.value=rate;src.loop=loop;
    filter.type='lowpass';filter.Q.value=.65;
    filter.frequency.setValueAtTime(cutoff,start);
    if(endCutoff!==cutoff)filter.frequency.exponentialRampToValueAtTime(endCutoff,start+sweep);
    stereo.pan.setValueAtTime(pan,start);
    if(endPan!==pan)stereo.pan.linearRampToValueAtTime(endPan,start+sweep);
    amp.gain.value=level;
    const bus=weapon?this.weaponBus:name==='air'||name==='flypast'?this.flightBus:this.effectsBus;
    src.connect(filter).connect(stereo).connect(amp).connect(bus);
    const voice=this.track(src,amp,[src,filter,stereo,amp],start,flight);
    voice.pan=stereo.pan;voice.cutoff=filter.frequency;
    if(weapon&&!this.active)this.previewVoices.add(voice);
    src.start(start);return voice;
  }

  // These short instrument cues are deliberately separate from outside sounds.
  cue(hz,len,level,delay=0,flight=false) {
    const c=this.ctx,start=c.currentTime+delay,src=c.createOscillator(),amp=c.createGain();
    src.type='sine';src.frequency.value=hz;
    amp.gain.setValueAtTime(.0001,start);amp.gain.exponentialRampToValueAtTime(level,start+.009);
    amp.gain.exponentialRampToValueAtTime(.0001,start+len);
    src.connect(amp).connect(this.effectsBus);
    this.track(src,amp,[src,amp],start,flight);src.start(start);src.stop(start+len+.006);
  }
  launch(ev,inside=this.inside) {
    const side=ev.side<0?-1:ev.side>0?1:this.nextRail;
    if(this.active)this.nextRail=-side;
    const rate=.96+Math.random()*.08;
    this.sample('latch',inside?.52:.49,{weapon:true,rate:rate*.91,pan:side*(inside?.48:.68),cutoff:inside?3800:8400});
    this.sample('rack',inside?.52:.32,{weapon:true,delay:.006,rate:rate*.87,pan:side*.22,cutoff:inside?1350:3200});
    if(ev.projectileId!=null){
      this.rails.set(ev.projectileId,side);
      if(this.rails.size>12)this.rails.delete(this.rails.keys().next().value);
      return;
    }
    const delay=Number.isFinite(ev.igniteAt)?Math.max(0,Math.min(.6,ev.igniteAt)):.15;
    this.exhaust(side,delay,null,inside);
  }
  exhaust(side,delay=0,id=null,inside=this.inside) {
    const rate=.98+Math.random()*.055,pan=side*(inside?.43:.73);
    const body=this.sample('exhaust',inside?.80:.96,{weapon:true,delay,rate,pan,
      endPan:side*.06,sweep:.49,cutoff:inside?2500:11400,endCutoff:inside?850:2270});
    const jet=this.sample('rush',inside?.46:.76,{weapon:true,delay:delay+.016,rate:rate*1.08,
      pan:side*(inside?.56:.86),endPan:side*.04,sweep:.63,cutoff:inside?2750:12200,endCutoff:inside?1100:4650});
    if(jet)jet.source.playbackRate.setValueAtTime(rate*1.08,jet.start).exponentialRampToValueAtTime(.84*rate,jet.start+.68);
    if(!body)return;
    body.source.playbackRate.setValueAtTime(rate,body.start).exponentialRampToValueAtTime(.83*rate,body.start+.85);
    if(id!=null)this.motors.set(id,{body,jet,side});
  }
  trackMotors(state,now){
    if(!this.motors.size||!state.projectiles)return;
    const p=state.player;
    for(const [id,{body,jet,side}] of this.motors){
      const shot=state.projectiles.find(v=>v.id===id);
      if(!shot||!this.voices.has(body)){
        this.stop(body,.085);this.stop(jet,.065);this.motors.delete(id);continue;
      }
      const dx=shot.x-p.x,dz=shot.z-p.z,d=Math.hypot(dx,dz,shot.y-p.y);
      const bearing=(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/Math.max(d,1);
      const pan=Math.max(-.94,Math.min(.94,bearing+side*.41*Math.exp(-d/20)));
      if(now-body.start>.12){
        body.pan.cancelScheduledValues(now);
        body.pan.setTargetAtTime(pan*(this.inside?.52:.92),now,.065);
      }
      body.amp.gain.setTargetAtTime((this.inside?.80:.96)/(1+d/265),now,.074);
      body.cutoff.cancelScheduledValues(now);
      body.cutoff.setTargetAtTime((this.inside?2500:11400)/(1+d/70),now,.11);
    }
  }
  cannon(ev,inside=this.inside){
    const now=this.ctx.currentTime,side=ev.side>0?1:-1;
    const first=now-this.lastRound>.17;
    this.lastRound=now;
    if(first)this.gunIndex=0;
    const rate=.965+Math.random()*.074,index=this.gunIndex++%4;
    this.stop(this.cycleTail,.009);
    this.sample('gun'+index,(first?1:.64)*(inside?.87:1),{weapon:true,rate,pan:side*(inside?.13:.28),cutoff:inside?3640:11900});
    // Only confirmed rounds sustain the recording. The stop time is extended on each shot.
    if(!first){
      if(!this.salvo||this.salvo.stopping){
        this.salvo=this.sample('salvo',0,{weapon:true,loop:true,rate,pan:side*.14,cutoff:inside?2800:10500});
      }
      const v=this.salvo;
      if(v){
        const g=v.amp.gain;
        g.cancelScheduledValues(now);
        g.setTargetAtTime(inside?.57:.70,now,.01);
        g.setTargetAtTime(0,now+.091,.013);
        v.source.stop(now+.17);
      }
    }
    this.cycleTail=this.sample('cycle',inside?.175:.11,{weapon:true,delay:.121,rate:rate*.86,
      pan:side*(inside?.29:.18),cutoff:inside?3300:6200});
  }
  stopPreview(){
    for(const timer of this.previewTimers)clearTimeout(timer);
    this.previewTimers.length=0;
    if(!this.previewVoices.size)return;
    for(const v of this.previewVoices)this.stop(v,.014);
    this.previewVoices.clear();this.lastRound=-Infinity;this.salvo=null;
  }
  preview(kind,inside){
    this.unlock();
    if(!this.ctx||this.muted||this.active)return;
    this.stopPreview();
    if(kind==='missile'){this.launch({side:-1,igniteAt:.15},inside);return;}
    this.cannon({side:-1},inside);
    for(let i=1;i<7;i++)this.previewTimers.push(setTimeout(()=>{
      if(!this.muted&&!this.active)this.cannon({side:-1},inside);
    },i*101));
  }

  frontVolley(ev){
    if(!this.active||ev.distance>1150)return;
    const d=ev.distance,delay=Math.min(.54,d*.00067),pan=ev.side*(this.inside?.58:.92);
    const level=(this.inside?.115:.22)/(1+d/410);
    const cutoff=(this.inside?1570:5100)/(1+d/480);
    if(ev.heavy){
      this.sample('impact',level*1.19,{pan,delay,rate:.78,cutoff});
    }else{
      for(let i=0;i<3;i++)this.sample('gun'+i,level*(1-i*.14),{
        pan,delay:delay+i*.074,rate:1.09-i*.054,cutoff,weapon:true});
    }
  }
  contactSound(kind,ev,now) {
    const side=Number.isFinite(ev.side)?Math.min(.94,Math.max(-.94,ev.side)):0;
    const distance=Number.isFinite(ev.distance)?Math.max(0,ev.distance):240;
    const previous=this.contact;
    // Missile contact and the associated hit/kill are emitted in the same frame.
    // Hold the smaller report briefly so that either event order yields one impact.
    if(previous&&now-previous.time<.045&&Math.abs(distance-previous.distance)<65&&Math.abs(side-previous.side)<.25){
      const importance={hit:0,kill:1,impact:2};
      if(importance[kind]<=importance[previous.kind])return;
      this.stop(previous.voice,.01);
    }
    const attenuation=1/(1+distance/550),strong=kind!=='hit';
    const level=(kind==='impact'?.90:kind==='kill'?.74:.32)*attenuation*(this.inside?.76:1);
    const cutoff=(this.inside?2350:9000)/(1+distance/1150);
    const propagation=Math.min(.40,distance*.00064);
    const voice=this.sample(strong?'impact':'strike',level,{delay:propagation+(kind==='impact'?.012:.045),
      rate:(strong?.85:1)+Math.random()*.19,pan:side*(this.inside?.65:.90),
      cutoff:Math.max(700,cutoff),endCutoff:Math.max(390,cutoff*.45),sweep:strong?.6:.12});
    this.contact={kind,distance,side,time:now,voice};
  }

  event(kind,ev={}) {
    if(!this.ctx||this.muted)return;
    const now=this.ctx.currentTime;
    const combat=['gun','missile','ignition','impact','hit','kill','hurt','hostile','evade','lock','radio'].includes(kind);
    if(combat&&!this.active)return;
    const minGap=kind==='frontVolley'?.38:kind==='gun'?.045:kind==='hit'?.036:kind==='impact'?.015:.09;
    if(this.last[kind]!==undefined&&now-this.last[kind]<minGap)return;
    this.last[kind]=now;
    switch(kind){
      case 'shutter':this.sample('shutter',.38,{cutoff:7600});break;
      case 'countdown':this.cue(440,.14,.09,0,true);break;
      case 'launchRace':this.cue(880,.38,.1,0,true);break;
      case 'returnGate':this.cue(196,.21,.08,0,true);break;
      case 'gate':{
        const pitch=[392,440,523,587,659,784][Math.min(5,ev.chain||0)];
        this.sample('air',this.inside?.14:.24,{rate:1.42,cutoff:4500});
        this.cue(pitch,.22,.075,0,true);
        if(ev.perfect)this.cue(pitch*1.5,.24,.072,.08,true);
        break;
      }
      case 'rescue':this.cue(523,.19,.08);this.cue(659,.24,.08,.10);this.cue(784,.32,.08,.22);break;
      case 'beacon':this.cue(392,.19,.06,0,true);this.cue(392,.23,.05,.24,true);break;
      case 'missile':this.launch(ev);break;
      case 'ignition':{
        const side=ev.side<0?-1:ev.side>0?1:this.rails.get(ev.projectileId)||1;
        this.rails.delete(ev.projectileId);this.exhaust(side,0,ev.projectileId);break;
      }
      case 'gun':this.cannon(ev);break;
      case 'frontVolley':this.frontVolley(ev);break;
      case 'hit':case 'kill':case 'impact':this.contactSound(kind,ev,now);break;
      case 'evade':this.sample('air',this.inside?.29:.50,{pan:-.36,endPan:.44,sweep:.32,cutoff:this.inside?1850:7300});break;
      case 'hurt':this.sample('strike',.65,{rate:.78,cutoff:this.inside?3900:6200});break;
      case 'hostile':this.sample('air',.22,{rate:1.5,pan:-.42,endPan:.42,sweep:.21,cutoff:3300});break;
      case 'lock':this.cue(845,.095,.105,0,true);this.cue(1010,.12,.092,.115,true);break;
      case 'radio':this.sample('strike',.075,{rate:2.2,cutoff:2100});break;
      case 'deploy':case 'point':this.cue(510,.105,.085);this.cue(690,.11,.061,.085);break;
      case 'phase':case 'victory':this.cue(349,.23,.10);this.cue(523,.32,.11,.15);break;
      case 'defeat':this.cue(166,.42,.12);break;
      case 'tap':this.sample('strike',.095,{rate:1.7,cutoff:2600,flight:false});break;
    }
  }
}
