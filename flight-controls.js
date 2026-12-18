/* Arcade flight director. Pointer positions are fractions of the half-screen. */
(() => {
  'use strict';
  const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
  const angle=(n)=>Math.atan2(Math.sin(n),Math.cos(n));
  function smooth(low,high,n){
    const t=clamp((n-low)/(high-low),0,1);
    return t*t*(3-2*t);
  }
  function settle(axis,target,dt,rate){
    // Exact critically damped response keeps the same turn-in time at different frame rates.
    const offset=axis.value-target,b=axis.velocity+rate*offset,decay=Math.exp(-rate*dt);
    axis.value=target+(offset+b*dt)*decay;
    axis.velocity=(axis.velocity-rate*b*dt)*decay;
    if(Math.abs(axis.value-target)<.0004&&Math.abs(axis.velocity)<.008){axis.value=target;axis.velocity=0;}
    return clamp(axis.value,-1,1);
  }
  class SkyFlightControls {
    constructor(){
      this.lastSide=1;this.turn={value:0,velocity:0};this.pitch={value:0,velocity:0};this.reset();
    }
    reset(){
      this.x=0;this.y=0;this.pointerX=0;this.pointerY=0;this.age=0;this.active=false;
      this.turn.value=this.turn.velocity=this.pitch.value=this.pitch.velocity=0;
      this.maneuver=null;this.quietX=0;this.quietY=0;
    }
    pointer(x,y){
      x=clamp(x,-1,1);y=clamp(y,-1,1);
      this.pointerX=x;this.pointerY=y;
      if(this.maneuver){
        // Tiny sensor jitter after a middle click leaves the maneuver engaged.
        if(Math.hypot(x-this.quietX,y-this.quietY)<.023)return;
        this.maneuver=null;
      }
      this.x=x;this.y=y;this.age=0;this.active=true;
      if(Math.abs(x)>.07)this.lastSide=Math.sign(x);
    }
    releasePointer(){
      this.x=0;this.y=0;this.active=false;
    }
    reverse(player,x=this.pointerX,y=this.pointerY){
      if(this.maneuver?.kind==='reverse'){this.reset();return;}
      const side=Math.abs(x)>.07?Math.sign(x):this.lastSide;
      this.quietX=this.pointerX=x;this.quietY=this.pointerY=y;this.releasePointer();
      this.maneuver={kind:'reverse',side,lastYaw:player.yaw,remaining:Math.PI,time:0};
    }
    level(){
      this.quietX=this.pointerX;this.quietY=this.pointerY;this.releasePointer();this.maneuver={kind:'level'};
    }
    sample(player,dt,sensitivity,comfort){
      const m=this.maneuver,x=Math.abs(this.x),y=Math.abs(this.y),gain=sensitivity/100;
      this.age+=dt;
      const fine=n=>clamp(Math.pow(clamp((n-.033)/.65,0,1),1.38)*gain,0,1);
      const edge=smooth(.40,.60,x),pitchHold=smooth(.43,.68,y);
      const fineHold=1-smooth(.32,.92,this.age);
      const edgeRate=Math.max(fine(x),.76+.24*smooth(.58,.88,x));
      let turn=this.active?Math.sign(this.x)*(fine(x)*fineHold*(1-edge)+edgeRate*edge):0;
      let pitch=this.active?Math.sign(this.y)*fine(y)*(fineHold*(1-pitchHold)+pitchHold):0;
      let remaining=null,levelAssist=false;
      if(m){
        pitch=clamp(-player.pitch*2.8-(player.pitchRate||0)*.22,-.68,.68);
        if(m.kind==='reverse'){
          m.time+=dt;m.remaining-=m.side*angle(player.yaw-m.lastYaw);m.lastYaw=player.yaw;
          const rate=clamp(1.58-(player.speed-99)*.0063,.98,1.88);
          turn=clamp((m.side*m.remaining*3.05-(player.turnRate||0)*.32)/rate,-(comfort?.87:1),comfort?.87:1);
          remaining=Math.max(0,Math.round(m.remaining*180/Math.PI));
          if((Math.abs(m.remaining)<.012&&Math.abs(player.turnRate||0)<.045)||m.time>8){
            this.maneuver=null;turn=pitch=0;remaining=null;
          }
        }else{
          levelAssist=true;
          if(Math.abs(player.pitch)<.01&&Math.abs(player.roll)<.018&&Math.abs(player.pitchRate||0)<.04){
            this.maneuver=null;pitch=0;levelAssist=false;
          }
        }
      }
      return {
        turn:settle(this.turn,turn,dt,comfort?19:23),pitch:settle(this.pitch,pitch,dt,comfort?18:22),
        mouseSteering:this.active,mouseX:this.x,mouseY:this.y,mouseEdge:!m&&edge>.72?Math.sign(this.x):0,
        uTurnRemaining:remaining,levelAssist
      };
    }
  }
  globalThis.SkyFlightControls=SkyFlightControls;
})();
