/* Civilian shoreline landmarks for the fictional island. */
(() => {
  'use strict';
  const lots=[];
  const roadCells=new Map();
  const cellKey=(x,z)=>Math.floor(x/24)+','+Math.floor(z/24);
  const tau=Math.PI*2;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const palette={
    chalk:0xd6cbb9,putty:0xb8aa91,cream:0xcfc2a4,white:0xd8d6c9,ink:0x3e4b4b,
    window:0x476268,groove:0x5b5146,wood:0x8b7559,piling:0x6c6555,timber:0xaa9675,
    dock:0xa8a394,kerb:0xc2bbaa,pavement:0x777c74,road:0x787a70,shoulder:0x9d9882,
    tile:0x995e47,tile2:0xb47858,tile3:0x806151,slate:0x647071,roof:0x76847f,
    iron:0x697979,rust:0x876153,sea:0x497c7b,blue:0x456f82,mustard:0xbc9257,
    brick:0xa95c43,stone:0x8f8e7d,boulder:0x89897f,concrete:0xa29f91
  };
  function storeRoad(a,b,width){
    const span=width+2;
    for(let ix=Math.floor((Math.min(a[0],b[0])-span)/24);ix<=Math.floor((Math.max(a[0],b[0])+span)/24);ix++){
      for(let iz=Math.floor((Math.min(a[1],b[1])-span)/24);iz<=Math.floor((Math.max(a[1],b[1])+span)/24);iz++){
        const key=ix+','+iz;
        if(!roadCells.has(key))roadCells.set(key,[]);
        roadCells.get(key).push({a,b,r:span});
      }
    }
  }
  function isClear(x,z){
    for(const lot of lots){
      const dx=x-lot.x,dz=z-lot.z;
      if(Math.abs(dx*lot.cos-dz*lot.sin)<lot.w&&Math.abs(dx*lot.sin+dz*lot.cos)<lot.d)return true;
    }
    const segments=roadCells.get(cellKey(x,z));
    if(segments)for(const {a,b,r} of segments){
      const dx=b[0]-a[0],dz=b[1]-a[1],u=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
      if((x-a[0]-dx*u)**2+(z-a[1]-dz*u)**2<r*r)return true;
    }
    return false;
  }
  function build(scene,T,height){
    const island=window.SkyIsland;
    if(!island||!Array.isArray(island.landmarks)||!island.roads)return;
    if(scene.getObjectByName('civilian-coast'))return;
    lots.length=0;roadCells.clear();
    let seed=294871;
    function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
    const group=new T.Group();group.name='civilian-coast';
    const tint=new T.Color(),dummy=new T.Object3D(),batches=new Map();
    const solid=new T.MeshStandardMaterial({color:0xffffff,metalness:0.03,roughness:0.88,flatShading:true});
    const textured={};
    // Fine material detail is shared by every roof or facade; no per-house textures.
    function surfaceTexture(kind){
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
      const c=canvas.getContext('2d'),pixels=c.createImageData(256,256);
      let n=kind==='tile'?7931:19251;
      for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        n=(Math.imul(1664525,n)+1013904223)>>>0;
        let light=226+(n/4294967296-.5)*15;
        if(kind==='tile'){
          const row=Math.floor(x/15),seam=(y+(row%2)*5)%11;
          light-=seam===0?45:seam===1?22:0;
          light+=3*Math.sin(seam*.55)+(x%15<2?-28:0);
        }else if(kind==='sheet'){
          light+=9*Math.sin(y/5.8)+4*Math.sin(y/2.9);
          if((x+22)%70<2)light-=27;
        }else{
          light-=Math.max(0,(y-190)*.34)*(1+.35*Math.sin(x*.07));
          light+=3*Math.sin(x*.05+.25*Math.cos(y*.042)) + 2*Math.sin(y*.11+x*.02);
        }
        const k=(y*256+x)*4;pixels.data[k]=light;pixels.data[k+1]=light;pixels.data[k+2]=light-1;pixels.data[k+3]=255;
      }
      c.putImageData(pixels,0,0);const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      return new T.MeshStandardMaterial({color:0xffffff,map,roughness:kind==='sheet'?.68:.94,metalness:kind==='sheet'?.14:0});
    }
    if(typeof document!=='undefined'){
      textured.roof=surfaceTexture('tile');textured.metalRoof=surfaceTexture('sheet');textured.wall=surfaceTexture('wall');
    }
    function shape(vertices,indices){
      const pos=[];for(const i of indices)pos.push(...vertices[i]);
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;
    }
    const roof=shape([[-.5,0,-.5],[.5,0,-.5],[0,1,-.5],[-.5,0,.5],[.5,0,.5],[0,1,.5]],
      [0,2,1,3,4,5,0,3,5,0,5,2,1,2,5,1,5,4,0,1,4,0,4,3]);
    const roofUV=[],rpos=roof.getAttribute('position');
    for(let i=0;i<rpos.count;i++)roofUV.push(rpos.getX(i)+.5,rpos.getZ(i)+.5);
    roof.setAttribute('uv',new T.Float32BufferAttribute(roofUV,2));
    const hullSections=[[-.5,.02],[-.37,.34],[-.13,.49],[.22,.50],[.49,.40]];
    function hullShape(){
      const v=[],ix=[];
      for(const [z,w] of hullSections)v.push([-w,1,z],[w,1,z],[w*.56,.05,z],[-w*.56,.05,z]);
      for(let i=0;i<hullSections.length-1;i++)for(let j=0;j<4;j++){
        const a=i*4+j,b=i*4+(j+1)%4,c=b+4,d=a+4;ix.push(a,c,b,a,d,c);
      }
      ix.push(0,1,2,0,2,3,16,18,17,16,19,18);return shape(v,ix);
    }
    const geos={
      box:new T.BoxGeometry(1,1,1),wall:new T.BoxGeometry(1,1,1),roof,metalRoof:roof,hull:hullShape(),post:new T.CylinderGeometry(.5,.5,1,8),
      lighthouse:new T.CylinderGeometry(.37,.5,1,18),lamp:new T.CylinderGeometry(.5,.5,1,12),
      cap:new T.ConeGeometry(.5,1,12),rock:new T.IcosahedronGeometry(1,0)
    };
    const collision=window.SkyCollision;
    const rockVertex=new T.Vector3();
    function registerShape(type,x,y,z,w,h,d,yaw){
      if(!collision)return;
      if(type==='box'||type==='wall'){
        collision.addBox(x,z,w/2,d/2,y+h/2,yaw,y-h/2);return;
      }
      if(type==='roof'||type==='metalRoof'){
        // The roof model starts at its eaves and narrows symmetrically to the ridge.
        const steps=Math.max(3,Math.ceil(h/.32));
        for(let i=0;i<steps;i++){
          collision.addBox(x,z,w*.5*(1-i/steps),d/2,y+h*(i+1)/steps,yaw,y+h*i/steps);
        }
        return;
      }
      if(type==='hull'){
        // The bow tip is narrow. Match the five cross sections of hullShape().
        const sin=Math.sin(yaw),cos=Math.cos(yaw);
        for(let i=1;i<hullSections.length;i++){
          const [a,wa]=hullSections[i-1],[b,wb]=hullSections[i];
          const n=Math.max(1,Math.ceil(Math.abs(wb-wa)*w/.32));
          for(let j=0;j<n;j++){
            const center=(a+(b-a)*(j+.5)/n)*d;
            const radius=(wa+(wb-wa)*(wb>wa?j+1:j)/n)*w;
            collision.addBox(x+sin*center,z+cos*center,radius,(b-a)*d/(2*n),y+h,yaw,y+h*.05);
          }
        }
        return;
      }
      if(type==='rock'){
        const pos=geos.rock.attributes.position;
        let high=-Infinity,low=Infinity,r2=0;
        for(let i=0;i<pos.count;i++){
          rockVertex.fromBufferAttribute(pos,i).applyMatrix4(dummy.matrix);
          high=Math.max(high,rockVertex.y);low=Math.min(low,rockVertex.y);
          r2=Math.max(r2,(rockVertex.x-x)**2+(rockVertex.z-z)**2);
        }
        collision.addColumn(x,z,Math.sqrt(r2),high,low);return;
      }
      // Three's lighthouse and cap are tapered cylinders about their centers.
      const base=Math.max(w,d)*.5,bottom=y-h*.5,topRatio=type==='cap'?0:type==='lighthouse'?.74:1;
      const steps=Math.max(1,Math.ceil(base*(1-topRatio)/.30));
      for(let i=0;i<steps;i++){
        collision.addColumn(x,z,base*(1-(1-topRatio)*i/steps),bottom+h*(i+1)/steps,bottom+h*i/steps);
      }
    }
    function add(type,x,y,z,w,h,d,yaw,col,rx=0,rz=0){
      if(!batches.has(type))batches.set(type,[]);
      dummy.position.set(x,y,z);dummy.rotation.set(rx,yaw,rz,'YXZ');dummy.scale.set(w,h,d);dummy.updateMatrix();
      batches.get(type).push([dummy.matrix.clone(),col]);
      registerShape(type,x,y,z,w,h,d,yaw);
    }
    function frame(x,z,yaw){
      const sin=Math.sin(yaw),cos=Math.cos(yaw);
      return {x,z,yaw,to:(u,v)=>({x:x+u*cos+v*sin,z:z-u*sin+v*cos})};
    }
    function coastFrame(land){
      const p=island.shorePoint(land.angle??Math.atan2(land.z/344,land.x/515));
      const dx=island.tide(p.x+1,p.z)-island.tide(p.x-1,p.z);
      const dz=island.tide(p.x,p.z+1)-island.tide(p.x,p.z-1);
      return frame(p.x,p.z,Math.atan2(dx,dz));
    }
    const mark=(f,u,v,w,d,yaw=f.yaw)=>{
      const p=f.to(u,v);lots.push({...p,w:w/2+2,d:d/2+2,cos:Math.cos(yaw),sin:Math.sin(yaw)});
    };
    function object(f,type,u,y,v,w,h,d,col,turn=0,rx=0,rz=0){
      const p=f.to(u,v);add(type,p.x,y,p.z,w,h,d,f.yaw+turn,col,rx,rz);
    }
    function block(f,u,y,v,w,h,d,col,turn=0){object(f,'box',u,y,v,w,h,d,col,turn);}
    function rod(f,a,b,r,color){
      const pa=f.to(a[0],a[2]),pb=f.to(b[0],b[2]);
      const mid=new T.Vector3((pa.x+pb.x)/2,(a[1]+b[1])/2,(pa.z+pb.z)/2);
      const dir=new T.Vector3(pb.x-pa.x,b[1]-a[1],pb.z-pa.z),len=dir.length();
      if(!len)return;
      dummy.position.copy(mid);dummy.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());dummy.scale.set(r*2,len,r*2);
      dummy.updateMatrix();if(!batches.has('post'))batches.set('post',[]);batches.get('post').push([dummy.matrix.clone(),color]);
      if(collision){
        const dx=pb.x-pa.x,dz=pb.z-pa.z,dy=b[1]-a[1],span=Math.hypot(dx,dz);
        if(span<.001){
          collision.addColumn(pa.x,pa.z,r,Math.max(a[1],b[1]),Math.min(a[1],b[1]));
        }else{
          // Small, oriented sections leave the space below an elevated boom open.
          const n=Math.max(1,Math.ceil(Math.abs(dy)/.45),Math.ceil(span/3));
          const yaw=Math.atan2(dx,dz),yPad=r*span/len,endPad=r*Math.abs(dy)/len;
          for(let i=0;i<n;i++){
            const t=(i+.5)/n,y1=a[1]+dy*i/n,y2=a[1]+dy*(i+1)/n;
            collision.addBox(pa.x+dx*t,pa.z+dz*t,r,span/(2*n)+endPad,
              Math.max(y1,y2)+yPad,yaw,Math.min(y1,y2)-yPad);
          }
        }
      }
    }
    function levelGround(f,w,d){
      let high=-Infinity,low=Infinity;
      for(const u of [-w/2,0,w/2])for(const v of [-d/2,0,d/2]){
        const p=f.to(u,v),y=height(p.x,p.z);high=Math.max(high,y);low=Math.min(low,y);
      }
      return {high,low};
    }
    function building(f,w,d,h,roofColor,wall,workshop=false){
      const {low,high}=levelGround(f,w,d),base=high+.16,eave=base+h;
      roofColor=tint.setHex(roofColor).offsetHSL((rand()-.5)*.015,(rand()-.5)*.085,(rand()-.5)*.053).getHex();
      wall=tint.setHex(wall).offsetHSL((rand()-.5)*.009,(rand()-.5)*.035,(rand()-.5)*.030).getHex();
      mark(f,0,0,w+1.5,d+1.5);
      block(f,0,(low+base)/2-.18,0,w+.6,base-low+.6,d+.6,palette.stone);
      object(f,'wall',0,base+h/2,0,w,h,d,wall);
      const rise=workshop?w*.18:w*.30;
      object(f,workshop?'metalRoof':'roof',0,eave,0,w+1.1,rise,d+1.3,roofColor);
      block(f,0,eave+rise-.03,0,.36,.29,d+1.55,roofColor);
      if(workshop){
        block(f,0,base+h*.39,-d/2-.03,w*.70,h*.78,.15,palette.ink);
        for(let i=0;i<4;i++)block(f,0,base+h*(.15+i*.15),-d/2-.13,w*.63,.12,.09,palette.iron);
        for(const side of [-1,1])for(let i=0;i<3;i++)block(f,side*(w/2+.02),base+h*.69,d*(i-1)*.25,.16,h*.24,d*.14,palette.window);
        block(f,0,base+h*.51,d*.5+.09,w*.49,h*.40,.18,palette.groove);
        block(f,0,base+h*.77,d*.53,w*.61,.19,1.20,palette.iron);
      }else{
        for(const u of [-w*.26,w*.26])block(f,u,base+h*.58,-d/2-.04,w*.18,h*.32,.17,palette.window);
        for(const side of [-1,1])for(const v of [-d*.23,d*.23])block(f,side*(w/2+.06),base+h*.58,v,.16,h*.32,d*.17,palette.window);
        block(f,0,base+h*.58,d/2+.06,w*.31,h*.31,.15,palette.window);
        block(f,0,base+h*.38,d/2+.16,w*.34,.16,.37,palette.chalk);
        block(f,w*.02,base+h*.30,-d/2-.06,w*.13,h*.6,.17,palette.groove);
        if(w>6.6){block(f,0,base+h*.72,-d*.53,w*.40,.21,1.36,palette.roof);block(f,0,base+.14,-d*.58,w*.42,.28,1.75,palette.stone);}
        if(rand()>.40)block(f,-w*.22,eave+rise*.72,d*.21,.76,1.6,.84,palette.putty);
      }
      return base;
    }
    function localFrame(f,u,v,turn=0){const p=f.to(u,v);return frame(p.x,p.z,f.yaw+turn);}
    function seaSpan(f,a,b,width,top,thickness,color){
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const f2=localFrame(f,(a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(dx,dz));
      block(f2,0,top-thickness/2,0,width,thickness,len,color);
      return {f:f2,len};
    }
    function jetty(f,a,b,width,top){
      const span=seaSpan(f,a,b,width,top,.70,palette.timber),s=span.f;
      for(let v=-span.len/2+1;v<span.len/2;v+=5.6){
        for(const side of [-1,1])object(s,'post',side*width*.39,top*.36-.2,v,.52,top*1.56+.4,.52,palette.piling);
        block(s,0,top+.028,v,width*.98,.075,.10,palette.groove);
      }
      for(const v of [-span.len*.47,span.len*.47])for(const side of [-1,1]){
        object(s,'post',side*(width*.40),top+.26,v,.42,.54,.42,palette.ink);
      }
      return span;
    }
    function breakwater(f,a,b,width){
      const {f:s,len}=seaSpan(f,a,b,width,1.45,2.8,palette.stone);
      for(let v=-len/2;v<len/2;v+=2.7){
        for(const side of [-1,1]){
          const k=1.25+rand()*1.1;
          object(s,'rock',side*(width*.48+rand()*1.2),.48+rand()*.42,v+rand()*1.5,k*1.5,k*.85,k*1.25,
            [0x8b887b,0xa19a83,0x777b76,0x9c998b][Math.floor(rand()*4)],rand()*tau,rand(),rand()*.65);
        }
      }
      block(s,0,1.49,0,width*.54,.21,len,palette.concrete);
    }
    function boat(f,length,beam,main,large=false){
      const hullHeight=large?2.3:1.4,top=hullHeight-.10;
      object(f,'hull',0,-.1,0,beam,hullHeight,length,main);
      object(f,'hull',0,top-.12,0,beam*.95,.18,length*.95,palette.timber);
      const cabinWidth=beam*(large?.79:.64),cabinLen=length*(large?.59:.28),cabinHeight=large?2.75:1.9;
      block(f,0,top+cabinHeight/2,length*.04,cabinWidth,cabinHeight,cabinLen,palette.cream);
      block(f,0,top+cabinHeight+.09,length*.04,cabinWidth+.36,.3,cabinLen+.44,large?palette.roof:main);
      block(f,0,top+cabinHeight*.68,length*.04-cabinLen/2-.05,cabinWidth*.72,.47,.11,palette.window);
      for(const sign of [-1,1]){
        const count=large?5:2;
        for(let i=0;i<count;i++)block(f,sign*(cabinWidth*.50+.05),top+cabinHeight*.62,(i/(count-1)-.5)*cabinLen*.77+length*.04,.10,.62,cabinLen*.64/count,palette.window);
      }
      if(large){
        block(f,0,top+cabinHeight+1.1,length*.10,cabinWidth*.65,1.8,cabinLen*.32,palette.white);
        block(f,0,top+cabinHeight+1.76,length*.10-cabinLen*.16-.02,cabinWidth*.46,.38,.11,palette.window);
      }else{
        rod(f,[0,top,-length*.18],[0,top+4.1,-length*.18],.12,palette.iron);
        rod(f,[0,top+3.7,-length*.18],[beam*.61,top+3.2,-length*.05],.10,palette.iron);
        for(let i=0;i<2;i++)block(f,(i-.5)*.95,top+.31,length*.31,.80,.54,1.04,i?palette.mustard:palette.sea);
      }
    }
    function dockfront(f,length){
      block(f,0,.72,-1,length,2.65,9,palette.dock);mark(f,0,-3,length+5,14);
      block(f,0,2.11,3.36,length,.28,.75,palette.kerb);
      for(let u=-length/2+3;u<length/2;u+=6.2){
        block(f,u,1.27,3.68,.87,1.68,.52,palette.piling);
        if(Math.floor(u)%2===0)object(f,'post',u,2.38,2.65,.51,.62,.51,palette.ink);
      }
    }
    function quayEquipment(f){
      const d=localFrame(f,10,1.4,-.14),p=d.to(0,0),base=Math.max(2.05,height(p.x,p.z)+.20);
      block(d,0,base+.32,0,4.3,.63,3.8,palette.iron);
      for(const side of [-1,1]){
        rod(d,[side*1.45,base+.5,-1.1],[side*.55,base+5.0,0],.20,palette.mustard);
        rod(d,[side*1.45,base+.5,1.1],[side*.55,base+5.0,0],.20,palette.mustard);
      }
      block(d,0,base+5,0,2.2,1.7,2,palette.mustard);
      block(d,-.02,base+5.24,1.03,1.47,.67,.12,palette.window);
      rod(d,[0,base+4.9,.3],[1.05,base+9.7,5.9],.32,palette.mustard);
      rod(d,[0,base+6.25,-.8],[1.05,base+9.7,5.9],.091,palette.iron);
      rod(d,[1.05,base+9.6,5.9],[1.05,base+4.1,5.9],.048,palette.ink);
      block(d,1.05,base+4.01,5.9,.44,.46,.42,palette.rust);
      for(const [u,v,turn] of [[-43,-5,.2],[-36,-6,.3],[34,-5,-.17],[41,-4,-.13]]){
        const rack=localFrame(f,u,v,turn),p=rack.to(0,0),level=Math.max(1.99,height(p.x,p.z));
        block(rack,0,level+.19,0,3.45,.38,2.50,palette.piling);
        block(rack,0,level+.82,0,3.2,1.1,2.25,rand()>.4?palette.sea:palette.mustard);
        for(const side of [-1,1])block(rack,side*.75,level+1.39,0,.12,.14,2.28,palette.timber);
      }
      for(const u of [-30,-5,24]){
        const k=localFrame(f,u+1.5,5.1);
        block(k,0,1.98,0,1.82,.48,1.58,palette.groove);
        object(k,'post',0,2.53,0,1.02,.72,1.02,palette.iron);
        object(k,'post',0,2.92,0,1.37,.18,1.37,palette.rust);
      }
    }
    function harbor(site){
      const f=coastFrame(site);
      mark(f,0,16,128,95);
      dockfront(f,100);
      for(const u of [-31,-4,24]){
        jetty(f,[u,3],[u,32],3.15,1.54);
        jetty(f,[u,30],[u+7.5,30],2.3,1.54);
        boat(localFrame(f,u-4.45,18,-.05+rand()*.10),13+rand()*2,3.7,rand()>.5?palette.blue:palette.sea);
        if(u!==24)boat(localFrame(f,u+4.7,14,Math.PI+.03),10.2,3.08,palette.rust);
      }
      breakwater(f,[-54,-4],[-59,41],7.6);breakwater(f,[-59,41],[-21,56],7.2);
      breakwater(f,[49,-2],[49,33],6.4);breakwater(f,[49,33],[28,46],5.9);
      for(const [u,v,turn] of [[-40,-14,.09],[-18,-15,-.08],[12,-18,.06],[33,-15,.05]]){
        building(localFrame(f,u,v,turn),11+rand()*3,13.5+rand()*3,4.1+rand(),turn<0?palette.tile:palette.roof,palette.putty,true);
      }
      for(let n=0;n<16;n++){
        const u=rand()*33-7,v=-5.5-rand()*3,p=f.to(u,v),y=Math.max(2.1,height(p.x,p.z));
        block(f,u,y+.48,v,1+rand()*1.5,.95,1+rand(),n%3?palette.timber:palette.blue,rand()*.4);
      }
      quayEquipment(f);
      const keeper=localFrame(f,-21,55.9);object(keeper,'post',0,2.8,0,1.2,3.3,1.2,palette.brick);
      object(keeper,'lamp',0,4.8,0,.70,.8,.70,palette.cream);
    }
    function ferry(site){
      const f=coastFrame(site);
      mark(f,-5,14,83,70);
      dockfront(f,70);
      jetty(f,[-21,1],[-21,33],5.8,1.8);
      jetty(f,[-21,33],[-4,33],3.7,1.8);
      boat(localFrame(f,-27.8,22.7,-.05),24.6,6.7,palette.blue,true);
      const hall=localFrame(f,-17,-12,Math.PI*.5+.03),floor=building(hall,12.5,25,5.4,palette.tile3,palette.cream,true);
      block(hall,-6.38,floor+2.46,0,.25,2.9,19.3,palette.window);
      for(let k=-3;k<=3;k++)block(hall,-6.57,floor+2.45,k*3.09,.22,3.04,.24,palette.putty);
      block(hall,-7.23,floor+4.11,0,2.14,.22,21.1,palette.roof);
      const rise=Math.max(0,floor-2.06),steps=Math.max(2,Math.ceil(rise/.44));
      for(let k=0;k<steps;k++){
        const upper=floor-rise*(k+1)/steps;
        block(hall,-6.63-k*.56,(upper+1.84)/2,-1.8,.63,Math.max(.22,upper-1.84),5.1,palette.kerb);
      }
      mark(f,21,-12,18,13);
      for(const u of [16,26])for(const v of [-14,-9]){
        const p=f.to(u,v);object(f,'post',u,height(p.x,p.z)+2,v,.4,4,.4,palette.iron);
      }
      const p=f.to(20,-11);block(f,21,height(p.x,p.z)+4.1,-11,13.7,.5,8.5,palette.roof);
      for(let i=0;i<3;i++){
        const u=16.3+i*4.5,pt=f.to(u,-10.3);
        block(f,u,height(pt.x,pt.z)+.84,-10.3,3.0,.39,1.05,palette.timber);
      }
      for(let i=0;i<3;i++){
        const u=9+i*7,p=f.to(u,-3);
        block(f,u,Math.max(2.12,height(p.x,p.z))+.04,-3,.23,.10,3.4,palette.chalk);
      }
    }
    function beacon(site){
      const f=frame(site.x,site.z,.3),ground=height(site.x,site.z);
      mark(f,0,0,20,20);
      object(f,'lamp',0,ground+.35,0,10.5,1.7,10.5,palette.stone);
      object(f,'lighthouse',0,ground+7.95,0,6.3,14.0,6.3,palette.chalk);
      object(f,'lighthouse',0,ground+9.4,0,5.55,2.7,5.55,palette.brick);
      block(f,0,ground+2.4,-3.05,1.22,2.5,.25,palette.ink);
      object(f,'lamp',0,ground+15.15,0,6.48,.9,6.48,palette.iron);
      object(f,'lamp',0,ground+16.68,0,4.44,2.4,4.44,palette.window);
      for(let n=0;n<8;n++)object(f,'post',Math.cos(n*tau/8)*2.25,ground+16.67,Math.sin(n*tau/8)*2.25,.21,2.42,.21,palette.chalk);
      object(f,'cap',0,ground+18.85,0,6.15,2.16,6.15,palette.brick);
      object(f,'post',0,ground+20.31,0,.24,1.15,.24,palette.ink);
      const cottage=localFrame(f,10,-8,.32);building(cottage,6.8,9.4,3.8,palette.tile,palette.chalk);
    }
    function village(site){
      const base=frame(site.x,site.z,-.65);
      const homes=[[-33,-6],[-23,-11],[-10,-9],[3,-7],[17,-8],[30,-9],
        [-29,9],[-16,9],[-3,8],[10,9],[23,10],[36,6],[-15,19],[1,21],[16,22]];
      for(let i=0;i<homes.length;i++){
        const [u,v]=homes[i],w=5.6+rand()*2.4,d=6.3+rand()*2.8;
        let f;
        for(const [du,dv] of [[0,0],[0,-7],[0,7],[-5,-11],[6,11],[-7,-16],[7,17]]){
          const proposed=localFrame(base,u+du,v+dv,(rand()-.5)*.36+(v>0?Math.PI:0));
          if(island.tide(proposed.x,proposed.z)>.92||island.roadDistance(proposed.x,proposed.z)<Math.hypot(w,d)*.43+2.5)continue;
          if(lots.some(q=>Math.hypot(q.x-proposed.x,q.z-proposed.z)<(w+d)/4.1+(q.w+q.d)*.39))continue;
          f=proposed;break;
        }
        if(!f)continue;
        building(f,w,d,3+rand()*2.3,
          [palette.tile,palette.slate,palette.tile2,palette.tile3][i%4],
          [palette.cream,palette.chalk,palette.putty][i%3]);
      }
      const lane=[];
      for(let i=-4;i<5;i++){const p=base.to(i*9,Math.sin(i*.58)*1.8);lane.push([p.x,p.z]);}
      road(lane,2.65,false);
    }
    const roadPositions=[],roadColors=[];
    function road(line,width=4.7,paint=true){
      if(line.length<2)return;
      const path=[];
      for(let i=0;i<line.length;i++){
        const [x,z]=line[i],prev=line[i-1];
        if(prev){const steps=Math.ceil(Math.hypot(x-prev[0],z-prev[1])/4.0);
          for(let j=1;j<steps;j++)path.push([prev[0]+(x-prev[0])*j/steps,prev[1]+(z-prev[1])*j/steps]);}
        path.push([x,z]);
      }
      let distance=0,previous=null;
      for(let i=0;i<path.length;i++){
        const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)],p=path[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1;
        const side=[dz/len,-dx/len],point=offset=>{
          const x=p[0]+side[0]*offset,z=p[1]+side[1]*offset;
          return [x,height(x,z)+.36,z];
        };
        const cross=[point(-width*.61),point(-width*.5),point(-.10),point(.10),point(width*.5),point(width*.61)];
        if(previous&&island.tide(p[0],p[1])<.996){
          const gap=Math.hypot(p[0]-path[i-1][0],p[1]-path[i-1][1]);distance+=gap;
          storeRoad(path[i-1],p,width*.5);
          for(let j=0;j<5;j++){
            const col=j===0||j===4?palette.shoulder:(j===2&&paint&&distance%15<6)?palette.kerb:palette.road;
            tint.setHex(col);
            for(const pt of [previous[j],cross[j+1],previous[j+1],previous[j],cross[j],cross[j+1]]){
              roadPositions.push(...pt);roadColors.push(tint.r,tint.g,tint.b);
            }
          }
        }
        previous=cross;
      }
    }
    for(const line of island.roads)road(line,4.6,true);
    for(const land of island.landmarks){
      if(land.id==='southHarbor')harbor(land);
      else if(land.id==='eastQuay')ferry(land);
      else if(land.id==='beacon')beacon(land);
      else if(land.id==='village')village(land);
    }
    if(roadPositions.length){
      const roadGeo=new T.BufferGeometry();roadGeo.setAttribute('position',new T.Float32BufferAttribute(roadPositions,3));
      roadGeo.setAttribute('color',new T.Float32BufferAttribute(roadColors,3));roadGeo.computeVertexNormals();
      const roadMat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
      const roads=new T.Mesh(roadGeo,roadMat);roads.name='island-roads';group.add(roads);
    }
    for(const [type,items] of batches){
      const mesh=new T.InstancedMesh(geos[type],textured[type]||solid,items.length);mesh.name='island-'+type;
      for(let i=0;i<items.length;i++){mesh.setMatrixAt(i,items[i][0]);mesh.setColorAt(i,tint.setHex(items[i][1]));}
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();group.add(mesh);
    }
    scene.add(group);
  }
  window.SkyIslandSites={build,isClear};
})();
