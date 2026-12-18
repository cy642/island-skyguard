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
    this.nextEngine=0;
    window.addEventListener('pagehide',event=>{
      this.quietFlight();
      if(!event.persisted && this.ctx){
        this.engine?.stop();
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
        this.output=c.createDynamicsCompressor();
        this.output.threshold.value=-8;
        this.output.knee.value=7;
        this.output.ratio.value=4;
        this.output.attack.value=.003;
        this.output.release.value=.14;
        this.master.connect(this.output).connect(c.destination);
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
        this.engine.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
        this.engine.start();
      }catch{
        this.ctx?.close().catch(()=>{});this.ctx=null;this.samples.clear();return;
      }
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
  }

  toggle() {
    this.muted=!this.muted;this.unlock();
    if(this.muted){this.quietRadio();for(const v of this.voices)this.stop(v,.012);}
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
    this.quietRadio();
    for(const voice of this.voices)if(voice.flight)this.stop(voice,.025);
    this.cycleTail=null;this.contact=null;this.last=Object.create(null);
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
    this.nextEngine=now+.09;
    const p=state.player,burn=!!p.boost;
    this.engine.playbackRate.setTargetAtTime(.79+Math.min(220,p.speed)*.0022+(burn?.10:0),now,.18);
    const pressure=Math.min(1,Math.abs(p.turnRate)*.45+Math.max(0,88-p.y)/195);
    this.engineFilter.frequency.setTargetAtTime((inside?(burn?1450:930):(burn?6900:3750))*(1+.21*pressure),now,.12);
    this.engineGain.gain.setTargetAtTime((inside?(burn?.16:.105):(burn?.24:.145))*(1+.26*pressure),now,.12);
  }

  // Both scheduled sources and sounding sources can be cancelled on pause.
  track(source,amp,nodes,start,flight=true) {
    const voice={source,amp,nodes,start,flight,stopping:false};
    this.voices.add(voice);
    source.onended=()=>{
      for(const node of nodes)node.disconnect();
      this.voices.delete(voice);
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
  sample(name,level,{delay=0,rate=1,pan=0,endPan=pan,cutoff=14500,endCutoff=cutoff,sweep=.5,flight=true}={}) {
    const c=this.ctx,buffer=this.samples.get(name);
    if(!buffer)return null;
    const start=c.currentTime+Math.max(0,delay),src=c.createBufferSource(),amp=c.createGain();
    const filter=c.createBiquadFilter(),stereo=c.createStereoPanner();
    src.buffer=buffer;src.playbackRate.value=rate;
    filter.type='lowpass';filter.Q.value=.65;
    filter.frequency.setValueAtTime(cutoff,start);
    if(endCutoff!==cutoff)filter.frequency.exponentialRampToValueAtTime(endCutoff,start+sweep);
    stereo.pan.setValueAtTime(pan,start);
    if(endPan!==pan)stereo.pan.linearRampToValueAtTime(endPan,start+sweep);
    amp.gain.value=level;
    src.connect(filter).connect(stereo).connect(amp).connect(this.master);
    const voice=this.track(src,amp,[src,filter,stereo,amp],start,flight);
    src.start(start);return voice;
  }

  // These short instrument cues are deliberately separate from outside sounds.
  cue(hz,len,level,delay=0,flight=false) {
    const c=this.ctx,start=c.currentTime+delay,src=c.createOscillator(),amp=c.createGain();
    src.type='sine';src.frequency.value=hz;
    amp.gain.setValueAtTime(.0001,start);amp.gain.exponentialRampToValueAtTime(level,start+.009);
    amp.gain.exponentialRampToValueAtTime(.0001,start+len);
    src.connect(amp).connect(this.master);
    this.track(src,amp,[src,amp],start,flight);src.start(start);src.stop(start+len+.006);
  }
  launch(ev) {
    const side=ev.side<0?-1:ev.side>0?1:this.nextRail;
    this.nextRail=-side;
    const inside=this.inside;
    this.sample('latch',inside?.70:.49,{rate:.97+Math.random()*.07,pan:side*(inside?.58:.43),cutoff:inside?4400:8100});
    if(ev.projectileId!=null){
      this.rails.set(ev.projectileId,side);
      if(this.rails.size>12)this.rails.delete(this.rails.keys().next().value);
      return;
    }
    const delay=Number.isFinite(ev.igniteAt)?Math.max(0,Math.min(.6,ev.igniteAt)):.15;
    this.exhaust(side,delay);
  }
  exhaust(side,delay=0) {
    const inside=this.inside;
    this.sample('exhaust',inside?.65:1.10,{delay,rate:.975+Math.random()*.055,
      pan:side*(inside?.48:.78),endPan:side*.06,sweep:.8,
      cutoff:inside?2900:13600,endCutoff:inside?570:1450});
  }
  cannon(ev) {
    const inside=this.inside,side=ev.side>0?1:-1;
    const index=this.gunIndex++%4,rate=.97+Math.random()*.08;
    this.stop(this.cycleTail,.012);
    this.sample('gun'+index,inside?.74:.81,{rate,pan:side*(inside?.27:.39),cutoff:inside?4100:12600});
    this.cycleTail=this.sample('cycle',inside?.31:.17,{delay:.145,rate:rate*.96,
      pan:side*(inside?.39:.28),cutoff:inside?3700:5900});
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
    const voice=this.sample(strong?'impact':'strike',level,{delay:kind==='impact'?.012:.045,
      rate:(strong?.85:1)+Math.random()*.19,pan:side*(this.inside?.65:.90),
      cutoff:Math.max(700,cutoff),endCutoff:Math.max(390,cutoff*.45),sweep:strong?.6:.12});
    this.contact={kind,distance,side,time:now,voice};
  }

  event(kind,ev={}) {
    if(!this.ctx||this.muted)return;
    const now=this.ctx.currentTime;
    const combat=['gun','missile','ignition','impact','hit','kill','hurt','hostile','evade','lock','radio'].includes(kind);
    if(combat&&!this.active)return;
    const minGap=kind==='gun'?.045:kind==='hit'?.036:kind==='impact'?.015:.09;
    if(this.last[kind]!==undefined&&now-this.last[kind]<minGap)return;
    this.last[kind]=now;
    switch(kind){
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
        this.rails.delete(ev.projectileId);this.exhaust(side);break;
      }
      case 'gun':this.cannon(ev);break;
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
