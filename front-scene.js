/* Visual layer for the joint offensive. All contacts inside the theatre come from the simulation. */
(() => {
  'use strict';
  const tau=Math.PI*2;
  const clamp=x=>Math.max(0,Math.min(x,1));
  const mix=(a,b,t)=>a+t*(b-a);
  const hash=(i)=>{const n=Math.sin(i*46.317+7.3)*43872;return n-Math.floor(n);};

  // A single irregular, side-lit puff shared by smoke, spray and flak.
  function plumeMap(T){
    const n=128, pixels=new Uint8Array(n*n*4);
    function noise(x,y){
      const a=Math.floor(x),b=Math.floor(y)*197;
      const u=x-a,v=y-Math.floor(y),t=u*u*(3-2*u),r=v*v*(3-2*v);
      return mix(mix(hash(a+b),hash(a+b+1),t),mix(hash(a+b+197),hash(a+b+198),t),r);
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const u=x/n-.5,v=y/n-.5,k=(x+n*y)*4;
      let h=0;
      for(let i=0;i<5;i++){
        const f=5*(1<<i);
        h+=(noise(u*f,v*f)-.5)/Math.pow(1.66,i);
      }
      const grain=clamp(.58+.63*h+.50*u+.68*v);
      pixels[k]=pixels[k+1]=pixels[k+2]=78+177*grain;
      pixels[k+3]=255*clamp((.44-Math.hypot(u,v)+h*.18)*4.9)*clamp(.74+.35*h);
    }
    const map=new T.DataTexture(pixels,n,n);
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.generateMipmaps=true;map.needsUpdate=true;return map;
  }

  // Flatten the already baked finishes, preserving each mesh's vertex colours.
  function flatten(T,base,friend=false){
    const data={position:[],normal:[],color:[]};
    base.traverse(m=>{
      if(!m.isMesh||friend&&!m.geometry.attributes.sweptEdge)return;
      const {position,normal}=m.geometry.attributes;
      let c=m.material.color;
      if(friend)c=c.clone().multiplyScalar(.82);
      for(let i=0;i<position.count;i++){
        data.position.push(position.getX(i),position.getY(i),position.getZ(i));
        data.normal.push(normal.getX(i),normal.getY(i),normal.getZ(i));
        data.color.push(c.r,c.g,c.b);
      }
    });
    const geometry=new T.BufferGeometry();
    for(const k in data)geometry.setAttribute(k,new T.Float32BufferAttribute(data[k],3));
    return geometry;
  }

  // Camera-facing strips use a bounded history of actual positions so a turn leaves a curved wake.
  function makeTrails(T,group,low){
    const steps=low?16:23,capacity=48*steps*6;
    const geometry=new T.BufferGeometry(),history=new Map();
    const pos=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    const tint=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position',pos);geometry.setAttribute('color',tint);
    const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false});
    const mesh=new T.Mesh(geometry,mat);mesh.frustumCulled=false;mesh.name='flight-vapour-ribbons';group.add(mesh);
    const eye=new T.Vector3(),span=new T.Vector3(),velocity=new T.Vector3(),tail=new T.Vector3();
    const edgeA=new T.Vector3(),edgeB=new T.Vector3(),oldA=new T.Vector3(),oldB=new T.Vector3();
    let count=0;
    function vertex(v,a){
      pos.setXYZ(count,v.x,v.y,v.z);tint.setXYZW(count,.77,.81,.8,a);count++;
    }
    function add(e,now,camera,friendly){
      if(count+steps*6>capacity)return;
      const dx=Math.sin(e.yaw),dz=-Math.cos(e.yaw),len=e.type==='bomber'?9:7.5;
      tail.set(e.x-len*dx,e.y-len*Math.sin(e.pitch||0),e.z-len*dz);
      let h=history.get(e.id);
      if(!h||h.newest.distanceToSquared(tail)>90*90||now<h.at){
        h={at:now,head:0,newest:tail.clone(),path:Array.from({length:steps},()=>new T.Vector3())};
        const stride=(friendly?84:e.type==='bomber'?49:65)*.105;
        for(let i=0;i<steps;i++)h.path[i].set(tail.x-i*dx*stride,tail.y,tail.z-i*dz*stride);
        history.set(e.id,h);
      }
      h.seen=true;
      if(now-h.at>=.105){h.head=(h.head+steps-1)%steps;h.path[h.head].copy(tail);h.at=now;h.newest.copy(tail);}
      const d=camera.position.distanceTo(tail),fade=clamp((d-50)/125);
      if(!fade||d>2250)return;
      const strength=fade*(friendly?.23:.32)*clamp((2250-d)/500);
      let oldOpacity=0;
      for(let j=0;j<steps;j++){
        const p=j===0?tail:h.path[(h.head+j)%steps],next=h.path[(h.head+Math.min(j+1,steps-1))%steps];
        const age=j/(steps-1),width=(.30+age*1.48)*Math.max(1,d*.00156);
        if(j<steps-1){
          velocity.subVectors(p,next);eye.subVectors(camera.position,p);
          span.crossVectors(velocity,eye).normalize();
        }
        edgeA.copy(p).addScaledVector(span,width);edgeB.copy(p).addScaledVector(span,-width);
        const opacity=strength*Math.sin(Math.PI*Math.pow(age,.68))*(1-age*.66);
        if(j){
          vertex(oldA,oldOpacity);vertex(oldB,oldOpacity);vertex(edgeA,opacity);
          vertex(edgeA,opacity);vertex(edgeB,opacity);vertex(oldB,oldOpacity);
        }
        oldOpacity=opacity;oldA.copy(edgeA);oldB.copy(edgeB);
      }
    }
    return {
      add, clear:()=>history.clear(),
      reset(){count=0;for(const item of history.values())item.seen=false;},
      finish(){
        for(const [id,h] of history)if(!h.seen)history.delete(id);
        geometry.setDrawRange(0,count);
        for(const attr of [pos,tint]){attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;}
      }
    };
  }
  window.SkyBattleScene=function(T,scene,camera,{fxBatch,fxMaterial,glow,wakeTex,bases,software}){
    const group=new T.Group();group.name='joint-offensive';scene.add(group);
    const batches=[],objects={},tracks=makeTrails(T,group,software),puffs=plumeMap(T);
    const obj=new T.Object3D(),q=new T.Quaternion(),zAxis=new T.Vector3(0,0,1);
    const v=new T.Vector3(),direction=new T.Vector3();
    function batch(name,geo,mat,cap,alpha=false){
      const b=fxBatch(group,'offensive-'+name,geo,mat,cap,alpha);batches.push(b);return b;
    }
    const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.28});
    for(const key of ['fighter','bomber','transport','flagship','wingman']){
      const geometry=flatten(T,bases[key],key==='wingman');
      objects[key]=batch(key,geometry,paint,key==='flagship'?32:48);
    }
    const wake=batch('wake',new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:wakeTex,transparent:true,opacity:.91,depthWrite:false}),72);
    const smoke=batch('smoke',new T.PlaneGeometry(1,1),fxMaterial(puffs),software?200:390,true);
    const sparks=batch('flash',new T.PlaneGeometry(1,1),fxMaterial(glow,true),192,true);
    const solid=batch('tracers',new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({toneMapped:false}),150);
    const trim=batch('markings',new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.57}),200);
    smoke.mesh.renderOrder=2;sparks.mesh.renderOrder=4;
    const air=[],boats=[];
    let s=null,time=0,low=software;
    function billboard(batch,x,y,z,w,h,color,alpha,spin=0){
      const d=Math.hypot(camera.position.x-x,camera.position.y-y,camera.position.z-z);
      if(d<=3||d>3600)return;
      const visibility=clamp((d-3)/Math.max(2,w*1.2))*clamp((3600-d)/1500);
      if(visibility<.01)return;
      obj.position.set(x,y,z);obj.quaternion.copy(camera.quaternion);
      if(spin)obj.quaternion.multiply(q.setFromAxisAngle(zAxis,spin));
      obj.scale.set(w,h,1);batch.add(obj,color,alpha*visibility);
    }
    function flash(x,y,z,size,color,power){
      if(s.comfortMode!==false){
        power*=.72;
        size=Math.min(size,Math.hypot(camera.position.x-x,camera.position.y-y,camera.position.z-z)*.095);
      }
      billboard(sparks,x,y,z,size,size,color,power);
    }
    function tracer(ax,ay,az,bx,by,bz,t,tint){
      direction.set(bx-ax,by-ay,bz-az);
      const length=direction.length();
      if(length<40)return;
      obj.position.set(ax,ay,az).addScaledVector(direction,t);
      const d=camera.position.distanceTo(obj.position);
      if(d<40||d>2300)return;
      obj.quaternion.setFromUnitVectors(zAxis,direction.normalize());
      const size=Math.min(1.65,.14+d*.001);
      obj.scale.set(size,size,Math.min(15,length*.048));solid.add(obj,tint);
    }
    function wash(x,z,yaw,k){
      obj.position.set(x-Math.sin(yaw)*29*k,.22,z+Math.cos(yaw)*29*k);
      obj.rotation.set(-Math.PI/2,-yaw,0,'YXZ');obj.scale.set(23*k,48*k,1);
      wake.add(obj,0xecfffa);
    }
    function begin(state,clock){
      if(state!==s)tracks.clear();
      s=state;time=Number.isFinite(s.elapsed)?s.elapsed:clock;
      group.visible=true;low=software||state.renderQuality==='economy';
      tracks.reset();for(const b of batches)b.reset();air.length=0;boats.length=0;
    }
    // Retain full contact hulls around the player. Only distant units are instanced.
    function batchContact(e){
      if(!s||!objects[e.type])return false;
      const boat=e.type==='transport'||e.type==='flagship',friend=e.type==='wingman';
      const d=Math.hypot(s.player.x-e.x,s.player.z-e.z,s.player.y-e.y);
      if(boat)boats.push(e);else air.push(e);
      const limit=friend?(low?70:112):boat?175:185;
      if(d<limit)return false;
      const k=e.type==='flagship'?1.7:friend?.94:1;
      obj.position.set(e.x,boat?.42:e.y,e.z);obj.scale.setScalar(k);
      obj.rotation.set(boat?Math.sin(e.x+time)*.015:e.pitch||0,-(e.yaw||0),boat?Math.sin(e.z+time)*.02:e.roll||0,'YXZ');
      objects[e.type].add(obj,e.leader?0xffd8bc:0xffffff);
      if(boat)wash(e.x,e.z,e.yaw,k);
      return true;
    }

    function engines(e){
      const friendly=e.type==='wingman',bomb=e.type==='bomber';
      const d=Math.hypot(e.x-camera.position.x,e.y-camera.position.y,e.z-camera.position.z);
      q.setFromEuler(obj.rotation.set(e.pitch||0,-(e.yaw||0),e.roll||0,'YXZ'));
      const yaw=e.yaw||0;
      const aft=((camera.position.z-e.z)*Math.cos(yaw)-(camera.position.x-e.x)*Math.sin(yaw))/Math.max(1,d);
      const tail=friendly?7.9:bomb?8.7:7.2;
      const phase=Math.sin(time*4.5+(e.x+e.z)*.002);
      const tint=friendly?0x61f0da:0xff9054;
      for(const side of [-1,1]){
        if(side>0||friendly||bomb){
          v.set(side*(friendly?.81:bomb?2.17:0),0,tail).applyQuaternion(q);
          const size=(friendly?1.22:1.76)+Math.min(3.8,d*.004);
          if(aft>0)flash(e.x+v.x,e.y+v.y,e.z+v.z,size,0xffa663,.41+aft*.42);
        }
        const span=friendly?6.8:bomb?12.6:6.3;
        v.set(side*span,.13,bomb?5.9:3).applyQuaternion(q);
        const size=(friendly?1.98:e.leader?4.8:1.45)+Math.min(4.2,d*.0045);
        flash(e.x+v.x,e.y+v.y,e.z+v.z,size,tint,(friendly?.72:e.leader?.76:.42)+.22*phase);
      }
      tracks.add(e,time,camera,friendly);
    }

    function column(x,y,z,level,seed){
      const n=low?8:14;
      const scale=.91+level*.63;
      for(let j=0;j<n;j++){
        const t=(j/n+time*.087+seed*.273)%1,a=j*7.96+seed,t2=t*t;
        const radius=(19+t*56)*scale*(.83+hash(j+seed)*.47);
        const wx=x+(Math.sin(a)*(.13+t)*13+t2*77)*scale,wy=y+t*156*scale;
        const wz=z+t*29+Math.cos(a)*t*14;
        const color=t<.16?0x282b30:t<.4?0x424448:t<.67?0x575c60:0x7b8184;
        billboard(smoke,wx,wy,wz,radius,radius*1.25,color,.99*clamp((1-t)*1.8),a*.29+time*.12);
      }
      flash(x,y+4,z,24*scale,0xff7624,.76+.18*Math.sin(time*15+seed));
      for(let j=0;j<3;j++){
        const t=(time*1.13+j*.368)%1;
        billboard(sparks,x+4*Math.cos(j+seed)+3*t,y+2+t*11,z+4*Math.sin(j+seed),9,16,0xff9234,(1-t)*.87,t*.47);
      }
    }
    function burst(e){
      const t=clamp(1-e.life/Math.max(.01,e.maxLife)),x=e.x,y=e.y,z=e.z;
      if(!(t<1))return;
      const water=e.kind==='splash',soot=e.kind==='smoke';
      const size=water?18:soot?35:23,seed=x*.35+z*.26;
      if(!soot&&t<.32)flash(x,y,z,size*2,water?0xffdeab:0xffaa52,.91*(1-t/.32));
      const n=water?7:4;
      for(let j=0;j<n;j++){
        const a=seed+2.4*j,r=hash(seed+j),w=size*(.26+r*.25+t);
        const rx=Math.cos(a)*size*t*.67,rz=Math.sin(a)*size*t*.67;
        const rise=water?(20+42*r)*(t*3.2-t*t*3.1):soot?t*45:t*(3+r*9);
        billboard(smoke,x+rx+(soot?t*t*26:0),y+rise,z+rz,w,w*(water?1.93:1.05),water?0xe7f7fa:soot?0x4f5357:0x414449,
          (water?.82:.69)*clamp((1-t)*1.67),water?Math.cos(a)*.26:a+.38*t);
        if(!water&&!soot&&t<.27){
          tracer(x,y,z,x+Math.cos(a)*48,y+49*(r-.4),z+Math.sin(a)*48,t*2.3,0xffb677);
        }
      }
    }
    function horizonFleet(){
      // The support line stays outside the flight boundary. Ships inside it are live contacts only.
      const headings=[-1.90,-1.34,-.91,-.39,.13,.84,1.47];
      for(let i=0;i<headings.length;i++){
        const a=headings[i],dirX=Math.sin(a),dirZ=-Math.cos(a),ca=Math.cos(a),sa=Math.sin(a);
        for(let j=0;j<4;j++){
          const offset=(j-1.5)*165+74*Math.sin(i)-240*Math.tanh(time/122);
          const radius=2800+82*(j%2)+50*Math.cos(i*4);
          const x=dirX*radius+ca*offset,z=dirZ*radius+sa*offset;
          if(window.SkyIsland.worldHeight(x,z)>0||window.SkyIsland.worldHeight(x+ca*62,z+sa*62)>0)continue;
          const yaw=a-Math.PI/2,k=j===1?4.43:2.67+.47*(j%2);
          obj.position.set(x,.6,z);obj.rotation.set(0,-yaw,0);
          obj.scale.set(k,k,k*1.34);objects.flagship.add(obj,0xc1c7cf);
          wash(x,z,yaw,k*1.24);
          if(j===1){
            const deck=(u,y,w,h,l,tint)=>{
              obj.position.set(x+u*dirX,y,z+u*dirZ);obj.scale.set(w,h,l);obj.rotation.set(0,-yaw,0);trim.add(obj,tint);
            };
            deck(0,11,53,4,140,0x626a6e);
            deck(-9,13.16,1.4,.25,126,0xe9dfcd);deck(19,13.16,1.4,.25,126,0xe9dfcd);
          }
        }
      }
    }

    // Cosmetic short tracer runs between animated groups. Keep them away from the cockpit.
    function crossfire(){
      for(const e of air){
        const ally=e.type==='wingman';
        if(!ally&&e.type!=='fighter')continue;
        const seed=.281*e.x+.5*e.z;
        const stamp=(typeof e.id==='number'?e.id:seed);
        const period=ally?2.4:4.9;
        const t=(time+hash(stamp)*period)%period;
        if(t>.84)continue;
        let near=null,range=780;
        for(const target of air){
          if((target.type==='wingman')===ally)continue;
          const d=Math.hypot(e.x-target.x,e.z-target.z,e.y-target.y);
          if(d>range||d<72)continue;
          const heading=((target.x-e.x)*Math.sin(e.yaw)-(target.z-e.z)*Math.cos(e.yaw))/d;
          if(heading>.66){range=d;near=target;}
        }
        if(!near)continue;
        const tint=ally?0xb7fff6:0xffb579;
        const x=e.x+Math.sin(e.yaw)*9,z=e.z-Math.cos(e.yaw)*9;
        if(t<.31)flash(x,e.y,z,6.8,tint,.52+.31*Math.cos(t*48));
        for(let i=0;i<4;i++){
          const progress=(t-i*.064)/.64;
          if(progress>0&&progress<1)tracer(x,e.y,z,near.x+6*Math.sin(i*5+stamp),near.y+5,near.z,progress,tint);
        }
      }
      for(let i=0;i<boats.length;i++){
        const boat=boats[i],sector=s.sectors.find(t=>t.id===boat.sectorId);
        if(!sector||sector.lost)continue;
        const seed=hash(i*11),t=(time+4*seed)%4.2;
        const height=window.SkyIsland.worldHeight(sector.x,sector.z)+8;
        if(t<.28)flash(boat.x,7,boat.z,18,0xffb66f,.86*(1-t/.28));
        if(t<1.24){
          for(let j=0;j<3;j++){
            const u=(t-j*.105);
            if(u>0&&u<1)tracer(boat.x,7,boat.z,sector.x+12*Math.sin(i),height,sector.z,u,0xffbc79);
          }
        }
        const water=(t-2.12)/1.55;
        if(water>=0&&water<1&&window.SkyIsland.worldHeight(boat.x-20-18*seed,boat.z+15)<.01)burst({x:boat.x-20-18*seed,y:1,z:boat.z+15,kind:'splash',life:1-water,maxLife:1});
      }
    }
    function draw(){
      if(!s)return;
      for(const contact of air)engines(contact);
      horizonFleet();crossfire();
      for(const [i,base] of s.sectors.entries()){
        if(base.hp<75||base.lost){
          column(base.x,window.SkyIsland.worldHeight(base.x,base.z)+4,base.z,1-base.hp/100,i);
        }
      }
      for(const e of boats)if(e.hp/e.maxHp<.5)column(e.x,4,e.z,.43,e.id);
      for(const e of s.front.bursts||[])burst(e);
      for(const e of s.effects||[]){
        if(e.kind==='explosion'||e.kind==='missileImpact')burst({...e,kind:'smoke'});
      }
      tracks.finish();for(const batch of batches)batch.flush();
    }
    function hide(){
      if(!s)return;
      s=null;group.visible=false;tracks.clear();
      air.length=0;boats.length=0;
    }
    function dispose(){
      scene.remove(group);puffs.dispose();
      group.traverse(item=>{if(item.isMesh){item.geometry.dispose();item.material.dispose();item.dispose?.();}});
    }
    return {begin,hide,batchContact,draw,dispose};
  };
})();
