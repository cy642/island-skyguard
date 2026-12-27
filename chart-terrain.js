/* World-space cartography shared by the command chart and the sortie recorder. */
(() => {
  'use strict';
  const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
  const scales=[10,20,25,50,100,200,250,500,1000,2000];
  const baseSea='#173746';
  const fields=new Map();

  function traceRing(point,ratio){
    const path=new Path2D();
    for(let i=0;i<=480;i++){
      const p=point(i/480*TAU,ratio);
      if(i)path.lineTo(p.x,p.z);else path.moveTo(p.x,p.z);
    }
    path.closePath();return path;
  }

  function description(geo,remote){
    if(!remote){
      return {id:'main',step:3,point:(a,k)=>geo.shorePoint(a,k),
        tide:(x,z)=>geo.tide(x,z),height:(x,z)=>geo.height(x,z),forest:(x,z)=>geo.forest(x,z)};
    }
    const {x:cx,z:cz,rx,rz,h,seed}=remote;
    const radial=a=>geo.offshoreRadius(a,seed);
    return {id:'offshore-'+seed,step:Math.max(9,Math.max(rx,rz)/48),
      point:(a,k)=>({x:cx+Math.cos(a)*rx*radial(a)*k,z:cz+Math.sin(a)*rz*radial(a)*k}),
      tide:(x,z)=>{
        const dx=(x-cx)/rx,dz=(z-cz)/rz,r=Math.hypot(dx,dz)/radial(Math.atan2(dz,dx));
        if(seed!==417||r>=1)return r;
        return geo.offshoreHeight(dx,dz,h,seed)<0?1.08:r;
      },
      height:(x,z)=>geo.offshoreHeight((x-cx)/rx,(z-cz)/rz,h,seed),forest:()=>0};
  }

  function boundsOf(desc){
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(let i=0;i<240;i++){
      const p=desc.point(i/240*TAU,1.44);
      left=Math.min(left,p.x);right=Math.max(right,p.x);top=Math.min(top,p.z);bottom=Math.max(bottom,p.z);
    }
    const s=desc.step;
    return {left:Math.floor(left/s)*s-s,top:Math.floor(top/s)*s-s,
      right:Math.ceil(right/s)*s+s,bottom:Math.ceil(bottom/s)*s+s};
  }

  // The same four samples drive both tonal relief and interpolated isolines.
  // Saddle cells connect along the side containing the bilinear midpoint.
  function contours(gx,gz,step,nx,nz,height,maxH,interval){
    const paths=[];
    for(let level=interval;level<maxH;level+=interval){
      const path=new Path2D();
      for(let j=0;j<nz-1;j++){
        const z=gz+j*step,row=j*nx;
        for(let i=0;i<nx-1;i++){
          const k=row+i,a=height[k],b=height[k+1],c=height[k+nx+1],d=height[k+nx];
          const mask=(a>=level?1:0)|(b>=level?2:0)|(c>=level?4:0)|(d>=level?8:0);
          if(!mask||mask===15)continue;
          const x=gx+i*step;
          const t=(v,w)=>(level-v)/(w-v);
          const pt=edge=>{
            if(edge===0)return [x+step*t(a,b),z];
            if(edge===1)return [x+step,z+step*t(b,c)];
            if(edge===2)return [x+step*t(d,c),z+step];
            return [x,z+step*t(a,d)];
          };
          const line=(p,q)=>{path.moveTo(...pt(p));path.lineTo(...pt(q));};
          switch(mask){
            case 1:case 14:line(3,0);break;case 2:case 13:line(0,1);break;
            case 3:case 12:line(3,1);break;case 4:case 11:line(1,2);break;
            case 6:case 9:line(0,2);break;case 7:case 8:line(2,3);break;
            default:{
              const center=(a+b+c+d)*.25>=level;
              if((mask===5)===center){line(0,1);line(2,3);}else{line(3,0);line(1,2);}
            }
          }
        }
      }
      paths.push({level,path});
    }
    return paths;
  }

  function makeField(desc,box){
    const s=desc.step,nx=Math.round((box.right-box.left)/s)+1,nz=Math.round((box.bottom-box.top)/s)+1;
    const height=new Float32Array(nx*nz),tide=new Float32Array(nx*nz),forest=new Float32Array(nx*nz);
    let maxH=0;
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const x=box.left+i*s,z=box.top+j*s,k=i+j*nx,shore=desc.tide(x,z);tide[k]=shore;
      if(shore<=1){height[k]=Math.max(0,desc.height(x,z));forest[k]=clamp(desc.forest(x,z),0,1);maxH=Math.max(maxH,height[k]);}
    }
    const canvas=document.createElement('canvas');canvas.width=nx;canvas.height=nz;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(nx,nz),rgba=pixels.data;
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const k=i+j*nx,p=k*4,shore=tide[k],h=height[k];
      if(shore>1.42)continue;
      let hash=Math.imul(i+193,374761393)+Math.imul(j+37,668265263);
      hash=Math.imul(hash^(hash>>>13),1274126177);
      const grain=((hash^(hash>>>16))>>>0)/4294967296-.5;
      let r,g,b,alpha=255;
      if(shore>1){
        // Nearshore tint conveys the shallow shelf. No measured depths are claimed.
        const depth=smooth(1.004,1.23,shore),crest=Math.exp(-Math.pow((shore-1.007)/.009,2));
        r=lerp(72,25,depth)+crest*12;g=lerp(126,66,depth)+crest*12;b=lerp(124,77,depth)+crest*9;
        alpha=255*(1-smooth(1.2,1.42,shore));
      }else{
        const left=height[Math.max(0,i-1)+j*nx],right=height[Math.min(nx-1,i+1)+j*nx];
        const up=height[i+Math.max(0,j-1)*nx],down=height[i+Math.min(nz-1,j+1)*nx];
        const dx=(right-left)/(2*s),dz=(down-up)/(2*s);
        const light=(.52*dx+.55*dz+.65)/Math.sqrt(1+dx*dx+dz*dz);
        const relief=clamp(.59+.64*light,.42,1.29),trees=forest[k],stone=smooth(43,110,h)*(1-trees*.7);
        const cliff=smooth(.13,.68,Math.hypot(dx,dz))*smooth(.90,.995,shore);
        const beach=clamp(smooth(.945,.998,shore)*.77+(1-smooth(.2,3.5,h))*.39,0,1)*(1-cliff*.90);
        r=lerp(lerp(125,62,trees),151,stone);g=lerp(lerp(139,102,trees),151,stone);b=lerp(lerp(105,77,trees),130,stone);
        r=lerp(lerp(r,150,cliff),193,beach)*relief;g=lerp(lerp(g,153,cliff),180,beach)*relief;b=lerp(lerp(b,135,cliff),140,beach)*relief;
        const texture=grain*(5+trees*24);
        r+=texture;g+=texture;b+=texture*.6;
      }
      rgba[p]=r+grain;rgba[p+1]=g+grain;rgba[p+2]=b;rgba[p+3]=alpha;
    }
    ctx.putImageData(pixels,0,0);
    return {canvas,box,step:s,lines:contours(box.left,box.top,s,nx,nz,height,maxH,desc.id==='main'?5:20),
      shore:traceRing(desc.point,1),reefs:[traceRing(desc.point,1.055),traceRing(desc.point,1.16)]};
  }

  function scaleBar(ctx,v){
    const {w,h,scale}=v,goal=clamp(w*.16,42,87);
    const unit=scales.reduce((best,n)=>Math.abs(n*scale-goal)<Math.abs(best*scale-goal)?n:best,scales[0]);
    const length=unit*scale,x=w-12-length,y=h-12;
    ctx.save();ctx.fillStyle='rgba(11,32,40,.79)';ctx.fillRect(x-6,y-22,length+12,28);
    ctx.textAlign='right';ctx.font='600 10px Consolas,monospace';ctx.fillStyle='#d5e6dd';
    ctx.fillText(unit>=1000?(unit/1000)+' km':unit+' m',x+length,y-7);
    ctx.fillStyle='#c2d8ca';ctx.fillRect(x,y-3,length/2,3);
    ctx.strokeStyle='#c2d8ca';ctx.lineWidth=1;ctx.strokeRect(x,y-3,length,3);
    if(w>500&&v.mode==='command'){
      ctx.font='10px "Microsoft YaHei",sans-serif';ctx.fillStyle='#bbd2c9';
      ctx.fillText('等高距 '+(scale<.23?'20':'5')+' m',x-10,y);
    }
    ctx.restore();
  }

  function graticule(ctx,v){
    const {w,h,scale,ox,oy}=v;
    const step=[50,100,200,250,500,1000,2000].find(s=>s*scale>55)||2000,pix=step*scale;
    ctx.strokeStyle='rgba(174,211,206,.115)';ctx.lineWidth=.65;ctx.beginPath();
    for(let x=((ox%pix)+pix)%pix;x<w;x+=pix){ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for(let y=((oy%pix)+pix)%pix;y<h;y+=pix){ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    ctx.strokeStyle='rgba(195,219,207,.32)';ctx.beginPath();
    for(let x=((ox%pix)+pix)%pix;x<w;x+=pix){ctx.moveTo(x,0);ctx.lineTo(x,4);ctx.moveTo(x,h-4);ctx.lineTo(x,h);}
    for(let y=((oy%pix)+pix)%pix;y<h;y+=pix){ctx.moveTo(0,y);ctx.lineTo(4,y);ctx.moveTo(w-4,y);ctx.lineTo(w,y);}
    ctx.stroke();
  }

  function route(ctx,points){
    if(!points.length)return;
    ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);ctx.stroke();
  }
  function surfaceFeatures(ctx,geo,scale){
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    ctx.strokeStyle='#e0c698';ctx.lineWidth=Math.max(12,2/scale);route(ctx,[[-1370,-400],[-1370,400]]);
    ctx.fillStyle='#d2eceb';
    for(const [x,z] of geo.windFarm){
      ctx.beginPath();ctx.arc(x,z,Math.max(6,1.5/scale),0,Math.PI*2);ctx.fill();
    }
    for(const road of geo.roads){
      ctx.strokeStyle='#475848';ctx.lineWidth=Math.max(3.3,1.8/scale);route(ctx,road);
      ctx.strokeStyle='#c9bd96';ctx.lineWidth=Math.max(1.8,1/scale);route(ctx,road);
    }
    const runway=geo.runway;
    const [ax,az]=runway.a,[bx,bz]=runway.b,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    ctx.save();ctx.translate((ax+bx)/2,(az+bz)/2);ctx.rotate(Math.atan2(-dx,dz));
    ctx.fillStyle='#a6a58b';ctx.fillRect(-runway.width/2-2,-len/2-3,runway.width+4,len+6);
    ctx.fillStyle='#445055';ctx.fillRect(-runway.width/2,-len/2,runway.width,len);
    ctx.strokeStyle='#ece7c8';ctx.lineWidth=Math.max(.9,.6/scale);ctx.setLineDash([9,9]);route(ctx,[[0,-len*.46],[0,len*.46]]);
    ctx.setLineDash([]);ctx.fillStyle='#dfdfc2';
    if(scale>.25)for(const sign of [-1,1])for(let i=-2;i<=2;i++)ctx.fillRect(i*4-1,sign*len*.445-3,2,7);
    ctx.restore();
    // These four hangars and their apron have the same footprints as the airfield model.
    ctx.fillStyle='#8a9384';ctx.fillRect(28,-63,29,89);ctx.fillStyle='#536767';
    for(const z of [-62,-35,-8,19])ctx.fillRect(44,z-9,16,18);
    for(const site of geo.landmarks){
      if(site.kind==='harbor'||site.kind==='quay'){
        // The survey plan is oriented across the same local shore normal as the docks.
        const p=geo.shorePoint(site.angle);
        const nx=geo.tide(p.x+1,p.z)-geo.tide(p.x-1,p.z),nz=geo.tide(p.x,p.z+1)-geo.tide(p.x,p.z-1);
        ctx.save();ctx.translate(p.x,p.z);ctx.rotate(-Math.atan2(nx,nz));
        const harbor=site.kind==='harbor',len=harbor?100:70;
        ctx.fillStyle='#a8a58e';ctx.fillRect(-len/2,-5.5,len,9);
        ctx.lineCap='butt';ctx.strokeStyle='#b9b29a';
        if(harbor){
          for(const x of [-31,-4,24]){ctx.lineWidth=3.15;route(ctx,[[x,3],[x,32]]);ctx.lineWidth=2.3;route(ctx,[[x,30],[x+7.5,30]]);}
          ctx.strokeStyle='#8d9584';ctx.lineWidth=7;route(ctx,[[-54,-4],[-59,41],[-21,56]]);
          ctx.lineWidth=6;route(ctx,[[49,-2],[49,33],[28,46]]);
          ctx.fillStyle='#8f816d';for(const [x,z] of [[-40,-14],[-18,-15],[12,-18],[33,-15]])ctx.fillRect(x-5.5,z-6.5,11,13);
        }else{
          ctx.lineWidth=5.8;route(ctx,[[-21,1],[-21,33]]);ctx.lineWidth=3.7;route(ctx,[[-21,33],[-4,33]]);
          ctx.fillStyle='#97816c';ctx.fillRect(-7,-30,14.5,27);ctx.fillStyle='#829088';ctx.fillRect(14,-15,13.7,8.5);
        }
        ctx.restore();
      } else if(site.kind==='village'){
        ctx.save();ctx.translate(site.x,site.z);ctx.rotate(.65);ctx.fillStyle='#8b7b69';
        for(const [x,z] of [[-33,-6],[-23,-11],[-10,-9],[3,-7],[17,-8],[30,-9],[-29,9],[-16,9],[-3,8],[10,9],[23,10],[36,6],[-15,19],[1,21],[16,22]])
          ctx.fillRect(x-3.2,z-3.7,6.4,7.4);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function labels(ctx,geo,v){
    const {w,h,scale,ox,oy,mode,sectors=[]}=v;
    const extent=scale*1030,drawNames=mode==='command' ? extent>210 : extent>260;
    const blocks=sectors.map(s=>({x:ox+s.x*scale-13,y:oy+s.z*scale-13,w:26,h:26}));
    blocks.push({x:0,y:0,w:95,h:32},{x:w-40,y:0,w:40,h:55},{x:0,y:h-32,w:140,h:32},{x:w-100,y:h-29,w:100,h:29});
    const collision=a=>blocks.some(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y);
    ctx.save();ctx.font='600 11px "Microsoft YaHei",sans-serif';ctx.textAlign='left';
    for(const site of geo.landmarks){
      const x=ox+site.x*scale,y=oy+site.z*scale;
      if(x<3||y<3||x>w-3||y>h-3)continue;
      const port=site.id==='southHarbor'||site.id==='eastQuay',ridge=site.id==='ridge';
      if(port&&extent<330){
        ctx.save();ctx.translate(x,y);ctx.fillStyle='#d6c9a0';ctx.strokeStyle='#3e514c';ctx.lineWidth=1;
        ctx.fillRect(-3.5,-3.5,7,7);ctx.strokeRect(-3.5,-3.5,7,7);ctx.fillStyle='#425a53';ctx.fillRect(-2,-1,4,2);ctx.restore();
      }else if(ridge||site.id==='beacon'){
        ctx.beginPath();ctx.moveTo(x,y-3.5);ctx.lineTo(x+3.3,y+2.5);ctx.lineTo(x-3.3,y+2.5);ctx.closePath();
        ctx.fillStyle=ridge?'#4d5b4b':'#e0d1a6';ctx.fill();
      }else if(site.id==='village'){
        ctx.fillStyle='#889183';for(const [dx,dz] of [[-3,-1],[1,-3],[2,1],[-2,3]])ctx.fillRect(x+dx,y+dz,2.3,2.3);
      }
      if(!drawNames||(!port&&!ridge&&extent<340))continue;
      const label=site.name+(ridge&&extent>335?' '+Math.round(geo.height(site.x,site.z))+' m':'');
      const width=ctx.measureText(label).width;
      for(const [dx,dy] of [[6,-6],[6,16],[-width-6,-6],[-width-6,16],[5,-16]]){
        const r={x:x+dx-2,y:y+dy-11,w:width+4,h:14};
        if(r.x<4||r.y<4||r.x+r.w>w-4||r.y+r.h>h-3||collision(r))continue;
        blocks.push(r);ctx.lineWidth=2.4;ctx.strokeStyle='rgba(25,48,44,.88)';ctx.strokeText(label,x+dx,y+dy);
        ctx.fillStyle='#e1e6cf';ctx.fillText(label,x+dx,y+dy);break;
      }
    }
    ctx.restore();
  }

  function draw(canvas,v){
    const {w,h,dpr,scale,ox,oy}=v;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle=baseSea;ctx.fillRect(0,0,w,h);
    const geo=window.SkyIsland;
    if(!geo){graticule(ctx,v);scaleBar(ctx,v);return;}
    const descriptions=[description(geo,null),...(geo.offshore||[]).map(s=>description(geo,s))];
    ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);
    for(const desc of descriptions){
      let entry=fields.get(desc.id);
      if(!entry){entry={box:boundsOf(desc)};fields.set(desc.id,entry);}
      const b=entry.box;
      if(b.right*scale+ox<0||b.left*scale+ox>w||b.bottom*scale+oy<0||b.top*scale+oy>h)continue;
      if(!entry.field)entry.field=makeField(desc,b);
      const f=entry.field,half=f.step/2;
      ctx.drawImage(f.canvas,b.left-half,b.top-half,b.right-b.left+f.step,b.bottom-b.top+f.step);
      ctx.lineJoin='round';ctx.lineCap='round';
      for(const line of f.lines){
        const major=line.level%20===0;
        if(!major&&scale<.23)continue;
        ctx.strokeStyle=major?'rgba(53,67,49,.50)':'rgba(57,72,53,.32)';
        ctx.lineWidth=(major?.78:.47)/scale;ctx.stroke(line.path);
      }
      ctx.strokeStyle='rgba(142,192,180,.25)';ctx.lineWidth=.65/scale;
      f.reefs.forEach(p=>ctx.stroke(p));
      ctx.strokeStyle='#d6cfa6';ctx.lineWidth=.92/scale;ctx.stroke(f.shore);
    }
    surfaceFeatures(ctx,geo,scale);ctx.restore();
    graticule(ctx,v);labels(ctx,geo,v);scaleBar(ctx,v);
  }
  window.SkyChartTerrain=Object.freeze({draw});
})();
