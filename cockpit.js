'use strict';
class CockpitPanel {
  constructor(image){this.art=image;this.sillMasks=null;this.sunMasks=null;}
  get ready(){return this.art.complete&&this.art.naturalWidth>0;}
  draw(ctx,w,h,s,radar){
    if(!this.ready)return false;
    const p=s.player, width=Math.max(w,Math.min(h*1.48,w*2.32)), scale=width/this.art.naturalWidth;
    const left=(w-width)/2,top=h-this.art.naturalHeight*scale;
    ctx.save();ctx.translate(left,top);ctx.scale(scale,scale);
    ctx.drawImage(this.art,0,0);this.sunlitRim(ctx,s);this.reflectWeapons(ctx,s.effects,s.comfortMode!==false);this.navigation(ctx,radar,s);
    this.attitude(ctx,p);this.dial(ctx,1042,852,p.speed*3.6,760,'速度','KM/H');this.dial(ctx,1185,852,p.y,520,'高度','ALT M');
    ctx.save();ctx.shadowColor='#f4a34e';ctx.shadowBlur=p.braking?8:0;ctx.fillStyle=p.braking?'#ffd17e':'#78847a';
    ctx.font='bold 9px Consolas';ctx.fillText(p.braking?'BRK ON':'BRK',1280,896);
    ctx.fillStyle='#c1dec4';ctx.fillText('THR '+Math.round((p.throttle??.58)*100)+'%',1324,896);ctx.restore();
    ctx.restore();return true;
  }
  sunlitRim(ctx,state){
    const sun=window.SkyLighting?.sun;if(!sun)return;
    const w=this.art.naturalWidth,h=this.art.naturalHeight,top=Math.floor(h*.54),strip=Math.ceil(h*.30);
    if(!this.sunMasks){
      this.sunMasks=[-1,1].map(side=>{
        const layer=document.createElement('canvas');layer.width=Math.ceil(w*.5);layer.height=Math.ceil(strip*.5);
        const c=layer.getContext('2d'),lw=layer.width,lh=layer.height;
        c.filter='grayscale(1) contrast(1.45)';c.drawImage(this.art,0,top,w,strip,0,0,lw,lh);c.filter='none';
        c.globalCompositeOperation='multiply';c.fillStyle='#ffb05a';c.fillRect(0,0,lw,lh);
        c.globalCompositeOperation='destination-in';c.drawImage(this.art,0,top,w,strip,0,0,lw,lh);
        const across=side<0?c.createLinearGradient(0,0,lw,0):c.createLinearGradient(lw,0,0,0);
        across.addColorStop(0,'white');across.addColorStop(1,'transparent');c.fillStyle=across;c.fillRect(0,0,lw,lh);
        const down=c.createLinearGradient(0,0,0,lh);down.addColorStop(0,'white');down.addColorStop(1,'transparent');
        c.fillStyle=down;c.fillRect(0,0,lw,lh);return layer;
      });
    }
    const p=state.player,sx=sun[0]*Math.cos(p.yaw)+sun[2]*Math.sin(p.yaw);
    const ahead=sun[0]*Math.sin(p.yaw)-sun[2]*Math.cos(p.yaw);
    const strength=(state.operationId==='storm'?.38:1)*(.18+.40*Math.max(0,ahead));
    ctx.save();ctx.globalCompositeOperation='screen';
    for(let i=0;i<2;i++){
      ctx.globalAlpha=strength*(.48+(i===1?.43:-.43)*sx);
      ctx.drawImage(this.sunMasks[i],0,top,w,strip);
    }
    ctx.restore();
  }
  reflectWeapons(ctx,effects,comfort){
    let left=0,right=0;
    for(const cue of effects){
      const age=cue.maxLife-cue.life;
      let light=0;
      if(cue.kind==='launch'){
        const t=age-(cue.igniteAt??.15);
        if(t>=0)light=.17*Math.min(1,t/.032)*Math.exp(-t/.11);
      }else if(cue.kind==='muzzle'){
        light=.045*Math.exp(-age/.027);
      }
      if(comfort)light*=.2;
      if(cue.side<0)left=Math.max(left,light);
      else right=Math.max(right,light);
    }
    if(left+right<.001)return;
    const w=this.art.naturalWidth,h=this.art.naturalHeight,top=Math.floor(h*.57);
    if(!this.sillMasks){
      this.sillMasks=[.13,.87].map(side=>{
        const layer=document.createElement('canvas');
        layer.width=Math.ceil(w/2);layer.height=Math.ceil((h-top)/2);
        const c=layer.getContext('2d'),x=layer.width*side,y=layer.height*.42;
        c.drawImage(this.art,0,top,w,h-top,0,0,layer.width,layer.height);
        c.globalCompositeOperation='source-in';
        const spill=c.createRadialGradient(x,y,0,x,y,layer.width*.49);
        spill.addColorStop(0,'#ffe9b6');spill.addColorStop(.42,'rgba(255,172,96,.51)');spill.addColorStop(1,'rgba(240,137,72,0)');
        c.fillStyle=spill;c.fillRect(0,0,layer.width,layer.height);
        return layer;
      });
    }
    ctx.save();ctx.globalCompositeOperation='screen';
    if(left>.001){ctx.globalAlpha=left;ctx.drawImage(this.sillMasks[0],0,top,w,h-top);}
    if(right>.001){ctx.globalAlpha=right;ctx.drawImage(this.sillMasks[1],0,top,w,h-top);}
    ctx.restore();
  }
  navigation(c,radar,s){
    c.save();c.beginPath();c.moveTo(487,798);c.lineTo(649,796);c.lineTo(646,904);c.lineTo(477,904);c.closePath();c.clip();
    c.fillStyle='#031b21';c.fillRect(474,790,182,120);c.drawImage(radar,8,10,172,167,504,797,119,108);
    c.font='bold 8px Consolas';c.fillStyle='#94d3ca';c.fillText('NAV',487,810);c.fillText('N',627,810);
    c.fillStyle='#87b1a8';c.fillText(String(s.enemies.length).padStart(2,'0'),487,897);c.fillText('TRK',625,897);
    c.globalAlpha=.14;c.fillStyle='#9ae1d6';for(let y=799;y<905;y+=4)c.fillRect(476,y,176,.55);
    c.restore();
  }
  attitude(c,p){
    c.save();c.translate(836,832);c.beginPath();c.roundRect(-68,-63,138,120,32);c.clip();
    c.save();c.rotate(-p.roll);const k=25*Math.tan(p.pitch);c.translate(0,k);
    const sky=c.createLinearGradient(0,-105,0,0);sky.addColorStop(0,'#104c72');sky.addColorStop(1,'#497c91');c.fillStyle=sky;c.fillRect(-180,-220,360,220);
    const ground=c.createLinearGradient(0,0,0,110);ground.addColorStop(0,'#856b48');ground.addColorStop(1,'#4e4334');c.fillStyle=ground;c.fillRect(-180,0,360,220);
    c.strokeStyle='#d4d4bb';c.lineWidth=1.1;c.beginPath();c.moveTo(-150,0);c.lineTo(150,0);c.stroke();
    for(let j=-3;j<=3;j++){if(!j)continue;const a=j%2===0?20:10;c.beginPath();c.moveTo(-a,j*15);c.lineTo(a,j*15);c.stroke();}
    c.restore();c.strokeStyle='#f7c474';c.lineWidth=3;c.beginPath();c.moveTo(-40,0);c.lineTo(-13,0);c.lineTo(-9,4);c.moveTo(40,0);c.lineTo(13,0);c.lineTo(9,4);c.stroke();c.fillStyle='#ffeaa8';c.fillRect(-2,-2,4,4);
    const vignette=c.createRadialGradient(0,0,19,0,0,82);vignette.addColorStop(0,'transparent');vignette.addColorStop(1,'rgba(0,9,15,.46)');c.fillStyle=vignette;c.fillRect(-70,-67,144,132);c.restore();
  }
  dial(c,x,y,value,max,label,unit){
    c.save();c.translate(x,y);c.beginPath();c.arc(0,0,49,0,Math.PI*2);c.clip();
    const bg=c.createLinearGradient(-45,-42,38,50);bg.addColorStop(0,'#2b3537');bg.addColorStop(.55,'#192122');bg.addColorStop(1,'#101818');c.fillStyle=bg;c.fillRect(-50,-50,100,100);
    const origin=2.36,range=4.68;
    for(let i=0;i<=32;i++){const a=origin+range*i/32,rr=i%4===0?36:41;
      c.strokeStyle=i>=29?'#c47751':'#c3c5ae';c.lineWidth=i%4===0?2:1;c.beginPath();c.moveTo(Math.cos(a)*rr,Math.sin(a)*rr);c.lineTo(Math.cos(a)*45,Math.sin(a)*45);c.stroke();}
    c.fillStyle='#acb8a9';c.textAlign='center';c.font='9px Consolas';c.fillText(unit,0,-13);c.font='bold 12px Consolas';c.fillText(String(Math.round(value)),0,26);
    const a=origin+range*Math.max(0,Math.min(1,value/max));c.rotate(a);c.fillStyle='#d7d8c7';c.beginPath();c.moveTo(39,0);c.lineTo(-7,-2.8);c.lineTo(-7,2.8);c.closePath();c.fill();c.beginPath();c.arc(0,0,3.8,0,Math.PI*2);c.fillStyle='#8c978e';c.fill();c.restore();
  }
}
