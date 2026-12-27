/* Fixed structures and moving scenery in the navigable outer islands. */
(() => {
  'use strict';
  function build(T,scene,lowCost){
    const geo=window.SkyIsland,collision=window.SkyCollision;
    const ground=(x,z)=>collision?.ground(x,z)??geo.worldHeight(x,z);
    const stone=0xb9b9ae,navy=0x394f5a,steel=0x6e7f83,white=0xf2eee3,red=0xd05b36;
    const paint=new T.MeshStandardMaterial({roughness:.74,metalness:.09});
    const lamp=new T.MeshBasicMaterial({color:0xffbc56,toneMapped:false});
    const unit=new T.BoxGeometry(),shaft=new T.CylinderGeometry(1,1,1,10);
    const pipes=new T.CylinderGeometry(1,1,1,5);
    const object=new T.Object3D(),up=new T.Vector3(0,1,0),along=new T.Vector3();
    const groups=new Map();
    function instance(shape,color){
      object.updateMatrix();
      if(!groups.has(shape))groups.set(shape,[]);
      groups.get(shape).push({matrix:object.matrix.clone(),color});
    }
    function block(x,y,z,w,h,d,color,solid=false){
      object.position.set(x,y,z);object.quaternion.identity();object.scale.set(w,h,d);
      instance(unit,color);
      if(solid)collision.addBox(x,z,w/2,d/2,y+h/2,0,y-h/2);
    }
    function column(x,z,bottom,top,r,color,solid=false){
      object.position.set(x,(top+bottom)/2,z);object.quaternion.identity();object.scale.set(r,top-bottom,r);
      instance(shaft,color);
      if(solid)collision.addColumn(x,z,r,top,bottom);
    }
    function rod(a,b,r,color){
      object.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
      along.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      object.scale.set(r,along.length(),r);object.quaternion.setFromUnitVectors(up,along.normalize());
      instance(pipes,color);
    }
    function flush(name){
      const group=new T.Group();group.name=name;
      for(const [geometry,items] of groups){
        const mesh=new T.InstancedMesh(geometry,paint,items.length);
        items.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));});
        mesh.computeBoundingSphere();group.add(mesh);
      }
      groups.clear();scene.add(group);return group;
    }
    function town(cx,cz,side){
      const walls=[0xe6d7b6,0xbec7be,0xdbddd3,0xe3dfd3,0xc5bbab];
      const roofs=[0x82514a,0x6c7881,0xb75a3d,0x977a65];
      for(let j=0;j<6;j++)for(let i=0;i<7;i++){
        const x=cx+side*(22+16*i+Math.sin(i*23+j)*2),z=cz+(j-2.5)*19;
        const y=ground(x,z),w=9+Math.sin(i*9+j),h=5+((i*7+j*3)%4)*2.4;
        if(y<4||Math.abs(ground(x+6,z+4)-y)>4.2||Math.abs(ground(x-6,z-4)-y)>4.2)continue;
        block(x,y+h/2-3,z,w,h+6,10,walls[(i*3+j)%walls.length],true);
        block(x,y+h+.28,z,w+1,.7,11,roofs[(i+j*5)%roofs.length],true);
        if(!lowCost){
          for(let a=2;a<h;a+=3)for(const sign of [-1,1]){
            block(x+sign*(w*.5+.1),y+a,z,.25,1.15,7.3,navy);
            block(x,y+a,z+sign*5.1,w*.62,1.15,.25,navy);
          }
          block(x+2,y+h+.86,z-2,2,.7,3,steel);
        }
      }
    }
    const {x:bridgeX,deck}=geo.bridge;
    function girder(x,z,len,w,dy,depth,finish){
      const y1=deck(z),y2=deck(z+len);
      object.position.set(x,(y1+y2)/2+dy,z+len*.5);
      object.rotation.set(-Math.atan2(y2-y1,len),0,0);
      object.scale.set(w,depth,Math.hypot(len,y2-y1)+.08);
      instance(unit,finish);
    }
    for(let z=-400;z<400;z+=10){
      girder(bridgeX,z,10,23,0,3.3,steel);
      girder(bridgeX,z,10,21.6,1.8,.42,0x373f46);
      girder(bridgeX,z,10,.46,2.34,.8,stone);
      const y=deck(z+5);
      collision.addBox(bridgeX,z+5,11.6,5.06,Math.max(deck(z),deck(z+10))+4.7,0,Math.min(deck(z),deck(z+10))-2);
      for(const sign of [-1,1]){
        girder(bridgeX+sign*11,z,10,.84,2.8,1.9,stone);
        girder(bridgeX+sign*5.5,z,5,.27,2.08,.08,white);
        if(z%40===0){
          const x=bridgeX+sign*10;
          column(x,z,deck(z)+2,deck(z)+9,.16,steel,true);
          block(x-sign*.7,deck(z)+9,z,1.65,.28,.39,white);
        }
      }
      if(Math.abs(z)>=255&&z%40===0)block(bridgeX,y/2-1,z,13,y-1,5,stone,true);
    }
    const lights=[];
    for(const dir of [-1,1]){
      const z=dir*142;
      block(bridgeX,3,z,46,9,23,0x686963,true);
      block(bridgeX,7.5,z,42,2.1,18,stone,true);
      for(const sign of [-1,1]){
        const x=bridgeX+sign*14;
        block(x,82,z,5.2,155,8,white,true);
        block(x,157,z,5.6,7,8.3,red,true);
        block(x+sign*2.65,104,z,.26,82,4.6,steel);
        const bulb=new T.Mesh(new T.SphereGeometry(.93,7,5),lamp);
        bulb.position.set(x,161,z);scene.add(bulb);lights.push(bulb);
        for(const side of [-1,1])for(let i=1;i<=11;i++){
          const end=z+side*i*12,startY=100+i*4.9,endY=deck(end)+2;
          rod([x,startY,z],[bridgeX+sign*11,endY,end],.34,i%3?stone:red);
        }
        // The diagonal stay envelope is kept above the navigable space below the deck.
        for(let j=-132;j<132;j+=6){
          const h=deck(z+j);
          collision.addBox(bridgeX+sign*12.5,z+j+3,2,3,h+3+(1-Math.max(0,Math.abs(j)-6)/132)*(157-h),0,h+1.6);
        }
      }
      for(const h of [39,104,148])block(bridgeX,h,z,28,4.1,6,white,true);
      town(bridgeX,dir*419,dir);
      for(let i=0;i<10;i++){
        const zz=dir*(400+i*10);
        block(bridgeX,ground(bridgeX,zz)+.2,zz,18,.50,10.1,navy);
      }
    }
    flush('twin-cape-bridge');
    const traffic=new T.InstancedMesh(unit,paint,18),colors=[white,red,0x4b706e,0xf0aa40,steel];
    for(let i=0;i<traffic.count;i++)traffic.setColorAt(i,new T.Color(colors[i%colors.length]));
    traffic.frustumCulled=false;scene.add(traffic);
    const rotors=[];
    const blade=new T.BufferGeometry();
    const corners=[-1,2,0, -1.75,11,0, .6,39,0, 1.55,39,0, 1.86,10,0, 1,2,0];
    blade.setAttribute('position',new T.Float32BufferAttribute(corners,3));
    blade.setIndex([0,1,4,0,4,5,1,2,3,1,3,4]);blade.computeVertexNormals();
    const enamel=new T.MeshStandardMaterial({color:0xf8f8eb,side:T.DoubleSide});
    const rotorGroup=new T.Group();rotorGroup.name='east-reef-rotors';scene.add(rotorGroup);
    for(const [i,[x,z]] of geo.windFarm.entries()){
      column(x,z,-1,6,5.2,steel,true);
      column(x,z,6,15,3.9,0xd89831,true);
      column(x,z,15,76,2.15,white,true);
      column(x,z,13,15,5.3,0xebba55,true);
      block(x,77,z+1,6,5.1,13,white,true);
      const rotor=new T.Group();
      rotor.position.set(x,77,z+9.5);
      for(let n=0;n<3;n++){
        const leaf=new T.Mesh(blade,enamel);
        leaf.rotation.z=n*2*Math.PI/3;rotor.add(leaf);
      }
      rotor.add(new T.Mesh(new T.SphereGeometry(2.45,10,7),enamel));
      rotorGroup.add(rotor);rotors.push(rotor);
      // Approximate the swept disc with short strips, leaving its corners clear.
      for(let k=-39;k<39;k+=6){
        const half=Math.sqrt(40*40-Math.max(0,Math.abs(k+3)-3)**2);
        collision.addBox(x+k+3,z+9.5,3,2.48,77+half,0,77-half);
      }
    }
    town(1478,-417,-1);
    flush('east-reef-windfarm');
    const domeGeo=new T.SphereGeometry(1,32,14,0,Math.PI*2,0,Math.PI*.5);
    for(const [i,[x,z,r]] of [[-112,-1610,24],[-44,-1636,12],[-184,-1583,10]].entries()){
      const y=ground(x,z);
      column(x,z,y-15,y+3,r+5,steel,true);
      column(x,z,y+3,y+14,r,white,true);
      column(x,z,y+9,y+11,r+.3,navy);
      object.position.set(x,y+14,z);object.scale.setScalar(r);object.quaternion.identity();instance(domeGeo,0xe5e9e8);
      for(let j=0;j<6;j++){
        const h=(j+1)*r/6;
        collision.addColumn(x,z,Math.sqrt(r*r-(h-r/6)**2),y+14+h,y+14+h-r/6);
      }
      for(let j=0;j<18;j++){
        const angle=Math.PI*(j+.5)/18;
        object.position.set(x+Math.cos(angle)*r,y+14+Math.sin(angle)*r,z);
        object.rotation.set(0,0,angle);object.scale.set(.85,r*.178,r*.22);instance(unit,navy);
      }
      if(!i){
        block(x,y+6,z+35,61,16,17,stone,true);
        block(x,y+14.5,z+35,63,1.2,19,white,true);
        block(x,y+9,z+43.6,55,3,.24,navy);
      }
    }
    for(let i=0;i<20;i++){
      const x=-240+(i%10)*13,z=-1660+Math.floor(i/10)*10,y=ground(x,z);
      block(x,y+1,z,12,2.1,8,0x314f68,true);
      block(x,y+2.15,z,12,.24,.21,steel);
    }
    flush('summit-observatory');
    const cliff=new T.IcosahedronGeometry(1,1);
    const verts=cliff.attributes.position;
    for(let i=0;i<verts.count;i++){
      const x=verts.getX(i),y=verts.getY(i),z=verts.getZ(i);
      const k=.81+.16*Math.sin(7*x-5*z+3*y)+.06*Math.cos(19*x+11*z);
      verts.setXYZ(i,x*k+.19*y,Math.min(.78,y*k+.16*Math.sin(4*x)),z*k);
    }
    cliff.computeVertexNormals();
    for(const isle of geo.offshore.filter(s=>s.seed>=412)){
      const count=lowCost?24:62;
      for(let i=0;i<count;i++){
        const cluster=Math.floor(i/6),angle=cluster*2.4+isle.seed+Math.cos(i*44)*.073;
        const random=(Math.sin(i*418+isle.seed)*.5+.5);
        if(isle.seed===417&&Math.sin(angle)<-.54)continue;
        const factor=geo.offshoreRadius(angle,isle.seed)*(.983+.059*random);
        const x=isle.x+isle.rx*Math.cos(angle)*factor,z=isle.z+isle.rz*Math.sin(angle)*factor;
        const size=2+Math.pow(.5+.5*Math.sin(17*i+isle.seed),1.5)*6.5;
        object.position.set(x,.15,z);object.rotation.set(.15*random,angle+random,.35*random);object.scale.set(size*1.15,size*(.49+.47*random),size);
        instance(cliff,random<.5?0x827c72:0x515458);
        collision.addColumn(x,z,size*1.2,size+.16);
      }
    }
    flush('reef-rocks');
    return {
      update(time){
        for(const [i,rotor] of rotors.entries())rotor.rotation.z=i*1.77+time*(.90+(i%3)*.041);
        for(const light of lights)light.visible=Math.sin(time*3.4)>.47;
        for(let i=0;i<traffic.count;i++){
          const side=i%2?1:-1;
          const z=side*((i*173+time*(18+i%6))%766-383);
          object.position.set(bridgeX+side*4,deck(z)+3.27,z);
          object.rotation.set(-Math.atan2(deck(z+2)-deck(z-2),4),0,0);
          object.scale.set(2.5,2.4,i%3===0?9:5);object.updateMatrix();traffic.setMatrixAt(i,object.matrix);
        }
        traffic.instanceMatrix.needsUpdate=true;
      }
    };
  }
  // Distance to the waterline, in metres. Work only on tiles intersecting a new island.
  function shelfTexture(T){
    const size=1280,step=4,depth=new Uint8Array(size*size);depth.fill(255);
    for(const isle of window.SkyIsland.offshore.filter(s=>s.seed>=412)){
      const halfX=Math.ceil((1.3*isle.rx+136)/step),halfZ=Math.ceil((1.3*isle.rz+136)/step);
      const w=2*halfX+1,h=2*halfZ+1,field=new Float32Array(w*h);
      const x0=Math.round(isle.x/step)-halfX,z0=Math.round(isle.z/step)-halfZ;
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        field[j*w+i]=window.SkyIsland.worldHeight((x0+i)*step,(z0+j)*step)>.04?0:200;
      }
      for(const direction of [1,-1]){
        for(let j=direction>0?1:h-2;j>0&&j<h-1;j+=direction){
          for(let i=direction>0?1:w-2;i>0&&i<w-1;i+=direction){
            const k=j*w+i,prev=k-w*direction;
            field[k]=Math.min(field[k],field[k-direction]+step,field[prev]+step,field[prev-1]+5.657,field[prev+1]+5.657);
          }
        }
      }
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const n=(z0+j+size/2)*size+x0+i+size/2;
        depth[n]=Math.min(depth[n],Math.round(field[j*w+i]*2));
      }
    }
    const map=new T.DataTexture(depth,size,size,T.RedFormat);
    map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;return map;
  }
  window.SkyLandmarks={build,shelfTexture};
})();
