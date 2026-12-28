/* Skyguard · rendering engine. Local Three.js r160. */
(function () {
'use strict';
const T = window.THREE;
if (!T) return;
const TAU = Math.PI * 2;
const clamp = (x,a,b) => Math.max(a, Math.min(b,x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = (a,b,x) => {const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t);};
function randomStream(seed) {return () => {seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296;};}
const island=window.SkyIsland;
const shoreShape = a => island?island.radius(a):1+.068*Math.sin(3*a+.34)+.047*Math.sin(5*a-.7)+.022*Math.sin(12*a)+.016*Math.cos(19*a);
const tide = (x,z) => island?island.tide(x,z):Math.hypot(x/515,z/344)/shoreShape(Math.atan2(z/344,x/515));
function groundHeight(x,z) {
  if(island)return island.height(x,z);
  const edge=tide(x,z);
  if (edge>1) return 0;
  const coastal=smooth(.008,.115,1-edge);
  const ridgeNoise=Math.abs(Math.sin(x*.041+Math.sin(z*.029)*1.2))*.55+Math.abs(Math.sin(z*.073+x*.039))*.24;
  const ridges=12+(39+ridgeNoise*13)*Math.exp(-((x+200)**2/19000+(z+55)**2/8200))+(52+ridgeNoise*14)*Math.exp(-((x-210)**2/15000+(z+100)**2/9000))+15*Math.exp(-((x-55)**2/19000+(z-182)**2/6300));
  const undulation=2.9*Math.sin(x*.032+z*.021)+1.8*Math.sin(x*.065-z*.039)+1.25*Math.cos(z*.077);
  const runFlat=(1-smooth(38,85,Math.abs(x-15)))*(1-smooth(125,180,Math.abs(z+3)));
  return mix(.3, mix(ridges+undulation,8.7,runFlat),coastal);
}
const mat=(hex,rough=.64,metal=.02)=>new T.MeshStandardMaterial({color:hex,roughness:rough,metalness:metal});
const flat=(hex)=>new T.MeshBasicMaterial({color:hex});
const M={
  skin:mat(0x71848b,.48,.43), pale:mat(0xa1aeae,.46,.44), edge:mat(0xc1c9c3,.4,.44),
  panel:mat(0x4b5e66,.54,.4), trim:mat(0x283c47,.58,.33), black:mat(0x111c24,.49,.38),
  ink:mat(0x263137,.71), white:mat(0xe5eadd,.58), amber:mat(0xe9a438,.6),
  cyan:mat(0x72d7d0,.42,.2), steel:mat(0x525961,.39,.73),
  glass:mat(0x1d5263,.16,.66), glass2:mat(0x51808c,.17,.54), sand:mat(0xbba773),
  red:mat(0xaa5644), urban:mat(0x90998b), rooftop:mat(0x617571),
  rock:mat(0x546461), olive:mat(0x4a6150), vest:mat(0x7b886c), rubber:mat(0x303b40),
  blue:flat(0x6deeed), hot:flat(0xffd58d), fire:flat(0xff8440)
};
const geomBox=new T.BoxGeometry(1,1,1), unitBall=new T.IcosahedronGeometry(1,1);
function obj(g,geo,m,x=0,y=0,z=0) {let o=new T.Mesh(geo,m); o.position.set(x,y,z);g.add(o);return o;}
function box(g,m,x,y,z,w,h,d) {const o=obj(g,geomBox,m,x,y,z);o.scale.set(w,h,d);return o;}
function cyl(g,m,x,y,z,r1,r2,height,n=10) {return obj(g,new T.CylinderGeometry(r1,r2,height,n),m,x,y,z);}
function tube(g,m,a,b,r,n=6) {
  const va=new T.Vector3(...a),vb=new T.Vector3(...b),v=vb.clone().sub(va),o=cyl(g,m,0,0,0,r,r,v.length(),n);
  o.position.copy(va).lerp(vb,.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());return o;
}
function triangles(g,m,vertices,index) {
  const geo=new T.BufferGeometry();
  const p=[];for(const i of index)p.push(...vertices[i]);
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.computeVertexNormals();
  const o=obj(g,geo,m);return o;
}
// Closed, shallow airfoil. The polygon is specified in plan view.
function foil(g,m,pts,h=.10) {
  const verts=pts.concat(pts.map(v=>[v[0],v[1]-h,v[2]]));
  const n=pts.length,ind=[];
  let signed=0;for(let i=0;i<n;i++){const a=pts[i],b=pts[(i+1)%n];signed+=a[0]*b[2]-b[0]*a[2];}
  for(let i=1;i<n-1;i++){ind.push(0,i,i+1,n,n+i+1,n+i);}
  for(let i=0;i<n;i++){let j=(i+1)%n;ind.push(i,n+i,n+j,i,n+j,j);}
  if(signed>0)for(let i=0;i<ind.length;i+=3){let t=ind[i+1];ind[i+1]=ind[i+2];ind[i+2]=t;}
  return triangles(g,m,verts,ind);
}
// Stations define longitudinal section, half-width, center, and half-height.
function body(g,m,stations,xoff=0,n=10,phase=0) {
  const verts=[],idx=[];
  stations.forEach(([z,w,y,h])=>{for(let i=0;i<n;i++){let a=TAU*i/n+phase;verts.push([xoff+w*Math.sin(a),y+h*Math.cos(a),z]);}});
  for(let k=0;k<stations.length-1;k++)for(let i=0;i<n;i++){
    let a=k*n+i,b=k*n+(i+1)%n;idx.push(a,b+n,b,a,a+n,b+n);
  }
  for(let i=1;i<n-1;i++)idx.push(0,i,i+1,(stations.length-1)*n,(stations.length-1)*n+i+1,(stations.length-1)*n+i);
  return triangles(g,m,verts,idx);
}
// Batch fixed meshes into one draw call per paint finish.
function bake(root) {
  root.updateMatrixWorld(true);
  const buckets=new Map();
  const mn=new T.Matrix3(),v=new T.Vector3(),normal=new T.Vector3();
  root.traverse(o=>{
    if(!o.isMesh)return;
    const geo=o.geometry, pos=geo.getAttribute('position'),norm=geo.getAttribute('normal');if(!pos||!norm)return;
    const key=o.material;
    if (!buckets.has(key))buckets.set(key,{p:[],n:[]});
    const b=buckets.get(key),ind=geo.index, len=ind?ind.count:pos.count;
    mn.getNormalMatrix(o.matrixWorld);
    for(let j=0;j<len;j++) {
      const i=ind?ind.getX(j):j;v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);normal.fromBufferAttribute(norm,i).applyMatrix3(mn).normalize();
      b.p.push(v.x,v.y,v.z);b.n.push(normal.x,normal.y,normal.z);
    }
  });
  const out=new T.Group();
  for(const [material,b] of buckets) {
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.p,3));geo.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));
    geo.computeBoundingSphere();obj(out,geo,material);
  }
  return out;
}
function fins(g,m,s,point) {
  const p=point.map(([x,y,z])=>[x*s,y,z]),q=p.map(v=>[v[0]+.13*s,v[1],v[2]]);
  const ix=[0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0];
  if(s===-1)ix.reverse();
  const o=triangles(g,m,p.concat(q),ix);return o;
}
// Separate colour, surface slope and finish maps let panel joints catch the
// light at a grazing angle without drawing heavy outlines across the airframe.
function airframeSurfaceMaps(dorsal, fin) {
 const width=1536,topHeight=1536,height=2048,sideHeight=320,finStart=1856;
 const color=canvasMap(width,height),heightMap=canvasMap(width,height),packed=canvasMap(width,height);
 const paint=color.ctx,relief=heightMap.ctx,rough=packed.ctx;
 paint.drawImage(dorsal.canvas,0,0);paint.fillStyle='#dde1e0';paint.fillRect(0,topHeight,width,sideHeight);
 paint.drawImage(fin.canvas,0,finStart,width,height-finStart);
 relief.fillStyle='#808080';relief.fillRect(0,0,width,height);
 rough.fillStyle='rgb(249,173,160)';rough.fillRect(0,0,width,height);
 const rand=randomStream(35075);
 const top=(x,z)=>[(x+8)*width/16,(z+11)*topHeight/20];
 const side=(z,y)=>[(z+11)*width/20,topHeight+(1.66-y)*sideHeight/3.05];
 const tail=(z,y)=>[(z-2.5)*width/4.9,finStart+(3.75-y)*(height-finStart)/3.45];
 function path(ctx,points,close){
  ctx.beginPath();for(let i=0;i<points.length;i++){const [x,y]=points[i];if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);}
  if(close)ctx.closePath();
 }
 function seam(points,{closed=true,fill=true,rivets=true,strength=1}={}){
  const value=132+Math.floor(rand()*67);
  if(closed&&fill){
   path(rough,points,true);rough.fillStyle='rgb(245,'+value+','+(135+Math.floor(rand()*57))+')';rough.fill();
   const tone=rand();path(paint,points,true);paint.fillStyle=tone>.47?'rgba(46,60,68,.034)':'rgba(252,244,228,.084)';paint.fill();
  }
  path(paint,points,closed);paint.lineWidth=2.4*strength;paint.strokeStyle='rgba(64,74,82,.23)';paint.stroke();
  path(relief,points,closed);relief.strokeStyle='#6c6c6c';relief.lineWidth=4.6*strength;relief.stroke();
  path(relief,points,closed);relief.strokeStyle='#353535';relief.lineWidth=1.55*strength;relief.stroke();
  path(rough,points,closed);rough.lineWidth=1.65*strength;rough.strokeStyle='rgb(221,186,121)';rough.stroke();
  if(!rivets)return;
  for(let i=0;i<points.length-(closed?0:1);i++){
   const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dy=b[1]-a[1],dist=Math.hypot(dx,dy);
   if(dist<18)continue;
   for(let step=7.5;step<dist-5;step+=16.5){
    const t=step/dist,x=a[0]+dx*t-dy/dist*3.2,y=a[1]+dy*t+dx/dist*3.2;
    paint.fillStyle='rgba(74,74,70,.38)';paint.fillRect(x-.80,y-.82,1.72,1.84);
    paint.fillStyle='rgba(242,238,218,.85)';paint.fillRect(x-.63,y+.50,1.32,.74);
    relief.fillStyle='#a1a1a1';relief.fillRect(x-1.1,y-1.1,2.2,2.2);
    rough.fillStyle='rgb(243,99,195)';rough.fillRect(x-1.1,y-1.1,2.2,2.2);
   }
  }
 }
 const tops=[
  [[.16,-2.24],[.53,-2.26],[.83,-1.84],[.82,-1.25],[.31,-1.07],[.16,-1.27]],
  [[.24,-.83],[.79,-1.00],[1.07,-.60],[1.02,-.12],[.71,.06],[.27,-.03]],
  [[.28,.99],[.65,.83],[1.09,.79],[1.24,1.18],[1.10,1.43],[.43,1.55]],
  [[.31,1.80],[.80,1.61],[1.31,1.68],[1.38,2.26],[1.11,2.56],[.53,2.51]],
  [[.48,2.89],[.72,2.71],[1.30,2.75],[1.42,3.16],[1.25,3.53],[.64,3.52]]
 ];
 for(const sign of [-1,1]){
  for(const poly of tops)seam(poly.map(([x,z])=>top(sign*x,z)),{strength:.65});
  const rows=[[1.72,-2.91,4.95],[2.62,-2.33,4.65],[3.84,-1.06,4.34],[5.11,.16,4.12],[6.28,1.35,3.83],[7.22,2.31,3.62]];
  const at=(r,f)=>top(sign*r[0],mix(r[1],r[2],f));
  for(let i=1;i<rows.length;i++)for(const [lo,hi] of [[.08,.54],[.54,.80],[.80,.98]]){
   path(rough,[at(rows[i-1],lo),at(rows[i],lo),at(rows[i],hi),at(rows[i-1],hi)],true);
   rough.fillStyle='rgb(247,'+(149+Math.floor(rand()*39))+','+(144+Math.floor(rand()*26))+')';rough.fill();
  }
  for(const t of [.08,.54,.80])seam(rows.map(r=>at(r,t)),{closed:false,fill:false,strength:t===.8?1:.66});
  for(let j=1;j<rows.length-1;j++){const r=rows[j];
   seam(j%2?[at(r,.08),at(r,.40),at(rows[j-1],.54)]:[at(r,.54),at(r,.80),at(r,.98)],{closed:false,fill:false,strength:.69});}
  for(let i=0;i<4;i++){
   const z=3.75+i*.63;
   seam([[.31,z],[.58,z-.13],[.78,z-.07],[.92,z-.13],[1.07,z-.05],[1.36,z-.09]].map(([x,d])=>top(x*sign,d)),{closed:false,strength:.91});
  }
  const dark=paint.createLinearGradient(0,top(0,3.4)[1],0,top(0,7.36)[1]);dark.addColorStop(0,'rgba(58,58,53,0)');dark.addColorStop(.55,'rgba(58,58,53,.085)');dark.addColorStop(1,'rgba(45,37,32,.24)');
  path(paint,[[.35,3.4],[1.48,3.4],[1.54,5.0],[1.48,6.85],[.47,6.85]].map(([x,z])=>top(x*sign,z)),true);
  paint.fillStyle=dark;paint.fill();
 }
 // The side atlas preserves the painted access covers and fasteners as the nose rolls into profile.
 const sidePanels=[
  [[-8.10,.04],[-7.90,.38],[-7.43,.48],[-7.37,.04]], [[-7.31,.07],[-7.34,.50],[-6.77,.57],[-6.67,.08]],
  [[-6.61,.08],[-6.65,.56],[-6.12,.62],[-5.98,.13]], [[-5.89,.12],[-6.00,.60],[-5.56,.62],[-5.38,.22],[-5.49,.12]],
  [[-7.39,-.08],[-6.89,-.09],[-6.72,-.33],[-6.97,-.44],[-7.40,-.34]],
  [[-6.75,-.11],[-6.13,-.08],[-6.00,-.39],[-6.38,-.48],[-6.62,-.41]],
  [[-5.74,-.16],[-5.30,-.08],[-4.94,-.23],[-5.06,-.48],[-5.60,-.49]],
  [[-4.55,-.35],[-4.14,.17],[-3.88,.18],[-4.09,-.39]], [[-3.70,.19],[-2.72,.21],[-2.58,-.31],[-3.90,-.41]],
  [[-2.44,.19],[-1.46,.28],[-1.18,-.33],[-2.37,-.36]], [[-.96,.31],[.11,.31],[.47,-.18],[.31,-.44],[-.91,-.45]],
  [[.31,.41],[1.25,.43],[1.32,-.03],[.76,-.17]], [[1.50,.30],[2.63,.26],[2.83,-.33],[1.47,-.40]],
  [[2.92,.3],[3.90,.30],[4.02,-.29],[2.92,-.31]], [[4.20,.28],[5.34,.30],[5.50,-.21],[4.17,-.30]],
  [[5.67,.30],[6.58,.32],[6.56,-.17],[5.68,-.24]]
 ];
 for(const poly of sidePanels)seam(poly.map(([z,y])=>side(z,y)),{strength:.82});
 seam([[-6.81,.62],[-5.92,.72],[-4.95,.78],[-3.93,.78],[-3.49,.68]].map(([z,y])=>side(z,y)),{closed:false,strength:1.23});
 for(const [z,y] of [[-4.65,.43],[-3.52,.42],[-1.90,-.16],[1.14,.19],[4.6,-.16]]){
  const [x,h]=side(z,y);paint.fillStyle='rgba(212,215,209,.9)';paint.fillRect(x,h,16,4);
  for(let k=0;k<3;k++){paint.fillStyle='rgba(68,73,73,.72)';paint.fillRect(x,h+7+k*2.6,15-k*2,.78);}
 }
 for(const p of [[[3.15,.76],[3.65,.81],[4.06,1.14],[5.91,1.15],[6.25,1.31],[7.05,1.31]],[[4.08,1.62],[5.24,1.63],[5.48,1.89],[6.03,1.91]],[[5.62,3.42],[5.91,3.06],[6.85,3.06]]])seam(p.map(([z,y])=>tail(z,y)),{closed:false,fill:false,strength:.66});
 // Thin directional scuffs and broad roughness changes read as coated metal under a moving reflection.
 for(let i=0;i<1800;i++){
  const x=rand()*width,y=rand()*height,extent=3+rand()*14;
  paint.strokeStyle=i%3?'rgba(218,222,221,.23)':'rgba(90,91,82,.18)';paint.lineWidth=.56;paint.beginPath();paint.moveTo(x,y);paint.lineTo(x+extent*(rand()-.5),y+extent);paint.stroke();
  rough.fillStyle='rgb(248,'+(110+Math.floor(rand()*65))+',169)';rough.fillRect(x,y,.85,extent);
 }
 const heightData=relief.getImageData(0,0,width,height).data,normalData=new Uint8Array(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4,l=x?i-4:i,r=x<width-1?i+4:i,t=y?i-width*4:i,b=y<height-1?i+width*4:i;
  const depth=y<topHeight?.008:.0045;
  const nx=(heightData[l]-heightData[r])*depth,ny=(heightData[b]-heightData[t])*depth,inv=1/Math.sqrt(1+nx*nx+ny*ny);
  normalData[i]=Math.round(127.5+127.5*nx*inv);normalData[i+1]=Math.round(127.5+127.5*ny*inv);normalData[i+2]=Math.round(127.5+127.5*inv);normalData[i+3]=255;
 }
 const normal=new T.DataTexture(normalData,width,height);normal.flipY=true;normal.generateMipmaps=true;normal.minFilter=T.LinearMipmapLinearFilter;normal.magFilter=T.LinearFilter;normal.anisotropy=4;normal.needsUpdate=true;
 packed.texture.colorSpace=T.NoColorSpace;color.texture.anisotropy=packed.texture.anisotropy=4;
 return {color:color.texture,packed:packed.texture,normal};
}
function airframeGrain() {
 const fallback=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1);fallback.needsUpdate=true;
 const uniforms={paintGrain:{value:fallback},paintMean:{value:.502}};
 if(window.SkyAirframePaint){const texture=new T.TextureLoader().load(window.SkyAirframePaint,tx=>{
  const sample=document.createElement('canvas');sample.width=sample.height=16;const c=sample.getContext('2d');c.drawImage(tx.image,0,0,16,16);const px=c.getImageData(0,0,16,16).data;
  let avg=0;for(let i=0;i<px.length;i+=4)avg+=.26*px[i]+.56*px[i+1]+.18*px[i+2];uniforms.paintMean.value=avg/(256*255);uniforms.paintGrain.value=tx;
 });texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;}
 return uniforms;
}
function coatAirframe(material,maps,grain) {
 const m=new T.MeshPhysicalMaterial({color:material.color,roughness:.72,metalness:.50,clearcoat:.19,clearcoatRoughness:.24,
  envMapIntensity:.71,specularIntensity:.73,map:maps.color,roughnessMap:maps.packed,metalnessMap:maps.packed,aoMap:maps.packed,aoMapIntensity:.63,normalMap:maps.normal,normalScale:new T.Vector2(.49,.49),vertexColors:true});
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,grain);
  shader.vertexShader='attribute float sweptEdge;varying float edgeSheen;varying vec3 paintedPosition;varying vec3 paintedNormal;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npaintedPosition=position;paintedNormal=normal;edgeSheen=sweptEdge;');
  shader.fragmentShader='uniform sampler2D paintGrain;uniform float paintMean;varying float edgeSheen;varying vec3 paintedPosition;varying vec3 paintedNormal;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec3 paintMix=pow(abs(normalize(paintedNormal)),vec3(3.));paintMix/=max(.001,paintMix.x+paintMix.y+paintMix.z);
   vec3 pos=paintedPosition*.185;
   vec3 grain=texture2D(paintGrain,pos.zy).rgb*paintMix.x+texture2D(paintGrain,pos.xz).rgb*paintMix.y+texture2D(paintGrain,pos.xy).rgb*paintMix.z;
   vec3 broadGrain=texture2D(paintGrain,(paintedPosition.xz+paintedPosition.y*vec2(.42,.71))*.079+vec2(.33,.17)).rgb;
   float grainValue=3.55*(dot(grain,vec3(.26,.56,.18))-paintMean)+1.25*(dot(broadGrain,vec3(.26,.56,.18))-paintMean);
   diffuseColor.rgb*=clamp(1.+grainValue*1.38+edgeSheen*.052,.77,1.22);
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor+grainValue*.67-edgeSheen*.105,.21,.69);`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 dxp=dFdx(-vViewPosition),dyp=dFdy(-vViewPosition),rx=cross(dyp,normal),ry=cross(normal,dxp);float det=dot(dxp,rx);
   if(abs(det)>.000001)normal=normalize(normal-clamp((dFdx(grainValue)*rx+dFdy(grainValue)*ry)*.006/det,vec3(-.12),vec3(.12)));
  `).replace('#include <opaque_fragment>',`float coatLuma=dot(outgoingLight,vec3(.25,.56,.19));
   float shoulder=mix(.36,.80,edgeSheen);
   if(coatLuma>shoulder){float rolled=shoulder+.28*(1.-exp(-(coatLuma-shoulder)/.28));outgoingLight*=rolled/max(.001,coatLuma);}
   #include <opaque_fragment>`);
 };return m;
}

// Exterior game artwork for the J-35A, drawn from public airshow views.
// All stations are proportions inside the game's existing flight envelope.
function fighter() {
 const g=new T.Group(),markings=new T.Group(),pylons=new T.Group();
 const finish={
  skin:mat(0x748595,.49,.32),wing:mat(0x788898,.50,.32),chine:mat(0x697984,.57,.28),
  lower:mat(0x5e6e7b,.54,.32),radome:mat(0x87929c,.54,.15),fin:mat(0x697988,.50,.32),
  lips:mat(0x77858f,.47,.36),joint:mat(0x404d57,.60,.24),dark:mat(0x1d2930,.62,.24),
  glass: new T.MeshPhysicalMaterial({color:0x363b39,metalness:.15,roughness:.095,clearcoat:1,clearcoatRoughness:.062,ior:1.52,specularIntensity:1,envMapIntensity:1.72,transparent:true,opacity:.54,depthWrite:false,side:T.DoubleSide}),
  frame:mat(0x323a3c,.33,.55),helmet:mat(0x746e60,.52,.12),seat:mat(0x202623,.89,.03),
  titanium:mat(0x757977,.45,.59),darkMetal:mat(0x565958,.49,.62),hotMetal:mat(0x87847a,.49,.59),
  nozzle:mat(0x282529,.63,.42),lining:mat(0x554643,.59,.46)
 };
 finish.nozzle.side=T.DoubleSide;finish.titanium.side=T.DoubleSide;finish.hotMetal.side=T.DoubleSide;
 finish.glass.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`float dielectricRim=pow(1.-clamp(abs(dot(normalize(normal),normalize(vViewPosition))),0.,1.),2.6);
   diffuseColor.a=mix(.34,.91,dielectricRim);
   outgoingLight*=mix(vec3(.79,.75,.65),vec3(1.05,1.04,1.00),dielectricRim);
   outgoingLight+=vec3(.056,.032,.009)*dielectricRim;
   #if NUM_DIR_LIGHTS > 0
    float sunEdge=pow(max(0.,dot(reflect(-directionalLights[0].direction,normal),normalize(vViewPosition))),146.);
    outgoingLight+=directionalLights[0].color*vec3(.93,.66,.37)*sunEdge*1.25;
   #endif
   #include <opaque_fragment>`);
 };
 const Z=[
  [-10.59,.023,-.06,.04,.04],[-10.22,.23,-.04,.13,.12],[-9.57,.46,-.02,.24,.22],[-8.60,.68,.015,.40,.35],
  [-7.49,.91,.05,.57,.46],[-6.54,1.10,.09,.69,.52],[-5.35,1.30,.11,.83,.60],[-4.26,1.52,.10,.92,.67],
  [-3.83,1.61,.097,.95,.70],[-3.13,1.76,.09,.98,.77],[-1.88,1.99,.08,1.01,.83],[-.2,2.15,.07,.99,.87],[1.65,2.20,.075,.90,.84],
  [3.62,1.98,.085,.61,.71],[5.18,1.71,.09,.53,.53],[6.24,1.41,.085,.44,.34],
  [7.01,.47,.09,.29,.24],[7.56,.21,.08,.17,.12],[7.79,.055,.08,.055,.056]
 ];
 function indexed(parent,m,points,indices) {
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.setIndex(indices);geo.computeVertexNormals();return obj(parent,geo,m);
 }
 function ringPoint(s,a,offset=0,faceting=.84) {
  const sn=Math.sin(a),co=Math.cos(a),side=Math.sign(sn)*Math.pow(Math.abs(sn),faceting);
  const y=s[2]+Math.sign(co)*Math.pow(Math.abs(co),co>=0?1.24:.79)*(co>=0?s[4]:s[3]);
  return [offset+s[1]*side,y,s[0]];
 }
 function sheathing(parent,m,sections,offset=0,n=32,curve=.84,openRear=false,belly=null,spine=false) {
  const spineHeight=[[-5.35,.81],[-4.26,1.01],[-3.83,1.35],[-3.13,1.29],[-1.88,1.12],[-.2,.96],[1.65,.91]];
  const pts=[],ix=[],underside=[];
  for(const s of sections)for(let i=0;i<n;i++){
   const angle=TAU*i/n,p=ringPoint(s,angle,offset,curve);
   if(spine&&Math.cos(angle)>0){
    const h=spineHeight.find(row=>row[0]===s[0]);if(h){const ridge=Math.max(0,h[1]-s[2]-s[4]);p[1]+=ridge*Math.exp(-2.20*p[0]*p[0]);}
    const well=smooth(-7.04,-6.44,s[0])*(1-smooth(-4.21,-3.82,s[0]))*Math.exp(-4.25*p[0]*p[0]);p[1]-=.25*well;
   }
   pts.push(...p);
  }
  for(let j=0;j<sections.length-1;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;
   const faces=belly&&Math.cos((i+.5)*TAU/n)<0?underside:ix;faces.push(a,b+n,b,a,a+n,b+n);}
  for(let i=1;i<n-1;i++){ix.push(0,i,i+1);const back=(sections.length-1)*n;if(!openRear)ix.push(back,back+i+1,back+i);}
  if(underside.length)indexed(parent,belly,pts,underside);return indexed(parent,m,pts,ix);
 }
 function patch(parent,m,pts) {const ix=[];for(let i=1;i<pts.length-1;i++)ix.push(0,i,i+1);return triangles(parent,m,pts,ix);}
 function wingShape(s,sections,m) {
  const pts=[],ix=[],path=[[0,0],[.085,.59],[.25,1],[.53,.83],[.80,.43],[1,0],[.80,-.37],[.53,-.61],[.25,-.70],[.085,-.41]],n=path.length;
  for(const [x,front,aft,y,thick] of sections)for(const [f,h] of path)pts.push(x*s,y+thick*h,mix(front,aft,f));
  for(let j=0;j<sections.length-1;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;ix.push(a,b+n,b,a,a+n,b+n);}
  const last=(sections.length-1)*n;for(let i=1;i<n-1;i++)ix.push(0,i+1,i,last,last+i,last+i+1);
  if(s>0)ix.reverse();
  return indexed(g,m,pts,ix);
 }
 const glassSections=[[-7.03,.08,.57,.04],[-6.74,.43,.64,.26],[-6.28,.60,.69,.50],[-5.80,.71,.72,.65],
  [-5.25,.76,.76,.70],[-4.68,.76,.80,.68],[-4.13,.73,.82,.61],[-3.83,.66,.83,.53]];
 function glassPoint(s,a) {return [-Math.cos(a)*s[1],s[2]+Math.sin(a)*s[3],s[0]];}
 sheathing(g,finish.skin,Z,0,48,.84,false,finish.lower,true);
 sheathing(g,finish.radome,Z.slice(0,5).map(row=>[row[0]-.007,row[1]*1.011,row[2],row[3]*1.012,row[4]*1.012]));
 // A pilot silhouette sits behind the tinted, reflective external canopy.
 sheathing(g,finish.frame,glassSections.map(s=>[s[0],s[1]*1.035,s[2]-.007,.060,.055]),0,24);
 const cabin=mat(0x252e32,.87,.04),seatFabric=mat(0x4b4e42,.86,.035),visorRim=mat(0x665b4a,.43,.45);
 for(const sign of [-1,1]){
  for(let i=1;i<glassSections.length;i++){
   const a=glassSections[i-1],b=glassSections[i],rim=s=>[sign*s[1]*.89,s[2]+.017,s[0]],lower=s=>[sign*s[1]*.63,s[2]-.225,s[0]];
   const wall=[rim(a),rim(b),lower(b),lower(a)];patch(g,cabin,sign>0?wall:wall.reverse());tube(g,visorRim,rim(a),rim(b),.026,6);
  }
 }
 sheathing(g,cabin,[[-6.97,.15,.62,.11,.06],[-6.62,.42,.68,.1,.13],[-6.12,.51,.66,.11,.11],[-5.73,.46,.64,.10,.065]],0,18);
 const seat=obj(g,unitBall,seatFabric,0,.89,-4.85);seat.scale.set(.36,.33,.42);
 const pilot=obj(g,new T.SphereGeometry(1,14,10),finish.helmet,0,1.12,-5.06);pilot.scale.set(.19,.21,.20);
 const headrest=box(g,finish.seat,0,1.09,-4.48,.39,.42,.22);headrest.rotation.x=.16;
 const shoulders=obj(g,unitBall,seatFabric,0,.96,-4.97);shoulders.scale.set(.33,.17,.24);
 const face=obj(g,unitBall,mat(0x8d7662,.71,.04),0,1.057,-5.185);face.scale.set(.142,.103,.113);
 const visorFinish=new T.MeshPhysicalMaterial({color:0x171d1c,metalness:.26,roughness:.17,clearcoat:.89});
 const visor=obj(g,new T.SphereGeometry(1,12,8),visorFinish,0,1.12,-5.21);visor.scale.set(.18,.094,.093);
 for(const s of [-1,1]){tube(g,visorRim,[s*.24,1.04,-4.62],[s*.12,.90,-5.03],.029,6);tube(g,seatFabric,[s*.28,.98,-4.98],[s*.23,.85,-5.38],.067,8);}
 const gp=[],gi=[],gn=20;
 for(const s of glassSections)for(let i=0;i<=gn;i++)gp.push(...glassPoint(s,Math.PI*i/gn));
 for(let j=0;j<glassSections.length-1;j++)for(let i=0;i<gn;i++){const a=j*(gn+1)+i;gi.push(a,a+gn+1,a+1,a+gn+1,a+gn+2,a+1);}
 indexed(g,finish.glass,gp,gi);
 for(const s of [[-6.28,.605,.69,.507],[-3.83,.667,.83,.537]]){
  for(let j=0;j<16;j++)tube(g,finish.frame,glassPoint(s,Math.PI*j/16),glassPoint(s,Math.PI*(j+1)/16),.018,5);
 }
 const dorsalMap=canvasMap(1536,1536),ctx=dorsalMap.ctx,unit=1536;
 ctx.fillStyle='#e4e6e6';ctx.fillRect(0,0,unit,unit);
 const u=x=>(x+8)*unit/16,v=z=>(z+11)*unit/20,rand=randomStream(355);
 function panel(pts,fill,stroke,width=1.35) {
  ctx.beginPath();pts.forEach(([x,z],i)=>i?ctx.lineTo(u(x),v(z)):ctx.moveTo(u(x),v(z)));
  if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.globalAlpha=.58;ctx.fill();ctx.globalAlpha=1;}if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
 }
 function star(context,cx,cy,size,color) {
  context.fillStyle=color;context.beginPath();
  for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?size*.42:size;const x=cx+r*Math.cos(a),y=cy+r*Math.sin(a);i?context.lineTo(x,y):context.moveTo(x,y);}
  context.closePath();context.strokeStyle=color;context.lineWidth=Math.max(1.25,size*.105);context.stroke();
  for(const k of [-1,1]){context.strokeRect(cx+(k<0?-2.6:.85)*size,cy-size*.20,size*1.75,size*.28);context.fillRect(cx+(k<0?-2.31:.89)*size,cy+size*.23,size*1.42,size*.11);}
 }
 for(const s of [-1,1]){
  const line=(p,c='#9da8ac',w=1.25)=>panel(p.map(([x,z])=>[x*s,z]),null,c,w*1.75);
  const panelFill=(p,c)=>panel(p.map(([x,z])=>[x*s,z]),c,'#aab4b9',1.55);
  panelFill([[1.74,-2.72],[2.44,-2.23],[3.64,-1.11],[3.10,-.99],[2.25,-1.74]],'#d4dadd');
  panelFill([[2.45,-2.1],[3.4,-1.24],[5.8,.78],[5.55,.99],[3.66,-.50]],'#e7e9e8');
  panelFill([[2.0,.84],[3.07,.83],[4.12,1.98],[3.42,2.36],[2.06,2.33]],'#dce1e1');
  panelFill([[3.25,.89],[4.46,1.01],[5.35,1.81],[4.37,2.0]],'#d6ddde');
  // Warm gray control surfaces are broad enough to read from the standard chase camera.
  panelFill([[2.06,3.19],[3.11,3.17],[3.78,3.28],[4.07,4.17],[3.39,4.34],[2.30,4.55]],'#c0c8cc');
  panelFill([[4.04,3.27],[5.45,3.09],[5.59,3.27],[5.86,3.86],[4.40,4.12]],'#cdd4d6');
  panelFill([[5.74,3.28],[7.18,3.03],[7.19,3.50],[6.04,3.82]],'#b9c3c8');
  panelFill([[2.13,-2.67],[2.53,-2.37],[6.95,2.10],[7.17,2.40],[6.86,2.28],[3.20,-1.36]],'#f1f1ed');
  panelFill([[1.40,6.52],[1.90,6.60],[2.44,7.17],[3.53,7.45],[4.31,7.64],[4.38,7.96],[2.47,7.67]],'#c6cdd0');
  panelFill([[.55,.81],[.98,.54],[1.23,.86],[1.38,2.07],[1.22,2.68],[.85,2.45],[.62,1.80]],'#c9d0d3');
  panelFill([[.48,3.24],[.74,2.99],[1.20,3.11],[1.31,3.62],[1.25,4.61],[.77,4.53],[.51,3.98]],'#c3cbd0');
  panelFill([[.39,4.70],[.57,4.45],[.96,4.63],[1.35,4.64],[1.44,5.15],[1.31,5.91],[.70,5.97],[.45,5.74]],'#cbd1d4');
  line([[1.93,2.95],[3.11,2.98],[4.04,3.21],[5.44,3.00],[5.51,3.23],[7.25,3.03]],'#939ea2',2.25);
  line([[2.24,3.08],[3.27,4.36]],'#a1abb0');line([[3.93,3.24],[4.32,4.13]],'#9ba7ab');
  line([[5.62,3.26],[5.88,3.87]],'#919ca2');line([[2.10,-2.68],[3.02,-1.83],[5.30,.73],[6.68,1.95]],'#a8b3b7');
  line([[.98,-1.94],[1.18,-1.70],[1.42,-1.36],[1.42,-.68],[1.28,-.53],[1.30,.26]],'#9ba6aa');
  line([[.22,1.06],[.46,1.06],[.57,.87],[.89,.86],[1.05,.69],[1.55,.78]],'#9ca8ab');
  for(let j=0;j<6;j++){
   const z=.28+j*.61;line([[.23,z],[.39,z-.14],[.64,z-.14],[.77,z-.22],[.91,z-.22]],'#a2abad',1.15);
  }
  for(let j=0;j<5;j++){const z=2.12+j*.19;line([[.34,z],[.53,z-.043],[.67,z-.043]],'#839094',1.55);}
  line([[1.18,5.13],[1.86,5.00],[2.80,6.02],[3.75,6.53]],'#a4afb2');
  line([[1.42,6.38],[1.87,6.41],[2.43,7.04],[3.42,7.40],[4.40,7.59]],'#a0acb0',1.9);
  ctx.save();ctx.translate(u(s*4.78),v(2.01));ctx.rotate(s*-.08);star(ctx,0,0,15.7,'#9da9ae');ctx.restore();
  for(let i=0;i<43;i++){let z=-2.3+i*.18;ctx.fillStyle='rgba(70,85,91,.36)';ctx.fillRect(u(s*(1.43+.15*Math.cos(z*.45))),v(z),1.5,1.6);}
  for(let i=0;i<18;i++){let x=2.13+i*.25;ctx.fillStyle='rgba(82,90,91,.40)';ctx.fillRect(u(s*x),v(3.16+.095*Math.sin(x*2)),1.4,1.35);}
  ctx.save();ctx.translate(u(s*.74),v(-2.03));ctx.rotate(s*Math.PI*.47);ctx.fillStyle='#707d81';ctx.font='bold 8px Arial';ctx.fillText('RESCUE',0,0);ctx.restore();
 }
 for(let i=0;i<22000;i++){ctx.fillStyle=i%3?'rgba(69,80,87,.037)':'rgba(255,255,255,.19)';ctx.fillRect(rand()*unit,rand()*unit,1+rand()*3,1+rand()*2);}
 dorsalMap.texture.anisotropy=4;
 const finMap=canvasMap(512,384),paintFin=finMap.ctx;
 paintFin.fillStyle='#e0e4e4';paintFin.fillRect(0,0,512,384);
 function tailPanel(points,fill,stroke) {
  paintFin.beginPath();points.forEach(([z,y],i)=>{const x=(z-2.5)*512/4.9,v=(3.75-y)*384/3.45;i?paintFin.lineTo(x,v):paintFin.moveTo(x,v);});
  paintFin.closePath();paintFin.fillStyle=fill;paintFin.fill();paintFin.strokeStyle=stroke;paintFin.lineWidth=1.6;paintFin.stroke();
 }
 tailPanel([[5.80,3.14],[6.98,3.14],[7.14,.71],[6.76,.69],[6.47,1.03],[6.27,1.02]],'#bdc7cc','#9da8ae');
 tailPanel([[4.88,3.69],[6.86,3.69],[6.93,3.42],[5.01,3.42]],'#eef0eb','#aab6ba');
 tailPanel([[2.71,.56],[3.24,.56],[5.40,3.26],[5.07,3.27]],'#d0d7d9','#bcc5c9');
 const heatFace=canvasMap(160,160),hc=heatFace.ctx,heatGrad=hc.createRadialGradient(79,87,0,80,80,78);
 heatGrad.addColorStop(0,'#dfa86c');heatGrad.addColorStop(.16,'#a96b48');heatGrad.addColorStop(.34,'#514044');heatGrad.addColorStop(.50,'#6e4b3c');heatGrad.addColorStop(.72,'#493b39');heatGrad.addColorStop(.87,'#29282c');heatGrad.addColorStop(1,'#191e21');
 hc.fillStyle=heatGrad;hc.fillRect(0,0,160,160);
 for(let i=0;i<16;i++){const a=i*TAU/16;hc.beginPath();hc.arc(80,80,48,a+.03,a+.30);hc.strokeStyle=i%3?'#89705a':'#715c50';hc.lineWidth=2;hc.stroke();
  hc.beginPath();hc.moveTo(80+65*Math.cos(a),80+65*Math.sin(a));hc.lineTo(80+28*Math.cos(a+.18),80+28*Math.sin(a+.18));hc.strokeStyle='rgba(29,27,28,.72)';hc.lineWidth=2.2;hc.stroke();}
 const innerGlow=new T.MeshBasicMaterial({map:heatFace.texture,toneMapped:false});
 const exhaustSkin=canvasMap(512,256),mc=exhaustSkin.ctx,warmMetal=mc.createLinearGradient(0,0,0,256);
 warmMetal.addColorStop(0,'#8c8278');warmMetal.addColorStop(.16,'#a29889');warmMetal.addColorStop(.39,'#aca9a8');warmMetal.addColorStop(.63,'#bbb6ab');warmMetal.addColorStop(.88,'#cfccc1');warmMetal.addColorStop(1,'#a7a69e');
 mc.fillStyle=warmMetal;mc.fillRect(0,0,512,256);
 for(let i=0;i<20;i++){const x=i*512/20;mc.fillStyle='rgba(48,49,49,.42)';mc.fillRect(x+1,5,1.5,248);mc.fillStyle='rgba(236,229,212,.48)';mc.fillRect(x+2.7,9,1.1,239);}
 for(let i=0;i<2600;i++){const x=rand()*512,y=rand()*256;mc.fillStyle=rand()>.45?'rgba(50,42,41,.055)':'rgba(246,229,200,.07)';mc.fillRect(x,y,.6+rand(),3+rand()*11);}
 exhaustSkin.texture.wrapS=T.RepeatWrapping;exhaustSkin.texture.anisotropy=4;
 const finBadge=canvasMap(300,192),fc=finBadge.ctx;
 fc.fillStyle='rgba(204,211,210,.69)';fc.font='italic bold 91px Arial';fc.textAlign='center';fc.fillText('75',152,113);
 fc.fillStyle='rgba(199,208,208,.54)';fc.beginPath();fc.moveTo(22,132);fc.lineTo(275,118);fc.lineTo(277,127);fc.lineTo(37,138);fc.closePath();fc.fill();
 const cheekBadge=canvasMap(320,112);star(cheekBadge.ctx,160,52,39,'rgba(203,209,211,.73)');
 function graphic(texture) {return new T.MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,alphaTest:.04,roughness:.64,metalness:.2,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});}
 const finPaint=graphic(finBadge.texture),cheekPaint=graphic(cheekBadge.texture);
 function decal(material,columns,rows,point){
  const xyz=[],uv=[],indices=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){const u=i/columns,v=j/rows;xyz.push(...point(u,v));uv.push(u,v);
   if(i&&j){const a=j*(columns+1)+i;indices.push(a-1,a-columns-2,a-columns-1,a-1,a-columns-1,a);}}
  const o=indexed(markings,material,xyz,indices);o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 }
 for(const s of [-1,1]){
  const mirror=p=>p.map(([x,y,z])=>[s*x,y,z]);
  const mainWing=[[.93,-3.40,5.31,.09,.68],[1.67,-2.97,4.97,.13,.52],[2.39,-2.56,4.67,.12,.35],[3.68,-1.22,4.40,.11,.23],[5.90,.95,3.95,.11,.13],[7.19,2.23,3.68,.10,.075],[7.48,2.71,3.35,.10,.036]];
  wingShape(s,mainWing,finish.wing);
  wingShape(s,[[.86,3.86,7.56,.26,.24],[1.72,4.28,7.57,.29,.19],[2.70,5.31,7.78,.32,.13],[4.28,6.95,8.12,.35,.072],[4.60,7.31,7.97,.36,.035]],finish.wing);
  // The dark cheek opening is tucked behind the raised shoulder rather than painted onto a cylinder.
  const mouth=[[1.17,.45,-5.15],[1.99,.34,-4.74],[1.93,-.43,-4.11],[1.21,-.62,-4.54]];
  const rear=[[1.28,.52,-2.12],[2.34,.28,-1.79],[2.27,-.58,-1.52],[1.34,-.77,-1.84]];
  const back=[[1.43,.49,1.55],[2.32,.23,1.58],[2.14,-.56,1.70],[1.42,-.75,1.36]];
  const cx=1.48,cy=-.025;const aperture=mouth.map(([x,y,z])=>[cx+(x-cx)*.82,cy+(y-cy)*.81,z+.052]);
  const cavity=aperture.map(([x,y,z])=>[x*.992,y,z+.23]);
  for(let j=0;j<4;j++){const k=(j+1)%4;
   const face=(m,pts)=>patch(g,m,s>0?mirror(pts).reverse():mirror(pts));
   face(j===0?finish.skin:j===1?finish.chine:finish.lower,[mouth[j],mouth[k],rear[k],rear[j]]);
   face(j===0?finish.skin:j===1?finish.chine:finish.lower,[rear[j],rear[k],back[k],back[j]]);
   face(finish.lips,[mouth[k],mouth[j],aperture[j],aperture[k]]);
   face(finish.dark,[aperture[k],aperture[j],cavity[j],cavity[k]]);
  }
  patch(g,finish.dark,s>0?mirror(cavity):mirror(cavity).reverse());
  // Dorsal engine fairing resolves into the two exposed round metal exhaust rims.
  const nacelle=[[.05,.36,.30,.31,.39],[1.39,.62,.24,.47,.58],[3.15,.77,.17,.60,.72],[4.55,.81,.12,.65,.69],[5.56,.77,.08,.64,.66],[6.25,.72,.045,.61,.63],[6.77,.69,.025,.60,.61],[6.91,.665,.025,.59,.59]];
  sheathing(g,finish.skin,nacelle,.86*s,30,.93);
  const nc=.86*s;
  sheathing(g,finish.darkMetal,[[6.87,.675,.025,.603,.605],[6.96,.676,.025,.62,.62],[7.08,.62,.022,.59,.59],[7.62,.58,.022,.55,.55],[8.17,.55,.022,.53,.53]],nc,32,1,true);
  // Thin, overlapping petal faces and a recessed liner keep the exhaust circular in chase view.
  for(let k=0;k<20;k++){
   const a=k*TAU/20,b=(k+.91)*TAU/20;
   function aft(ang,yRadius,xRadius,z){return [nc+Math.sin(ang)*xRadius,.02+Math.cos(ang)*yRadius,z];}
   const frontA=aft(a,.651,.697,6.94+(k%2)*.055),frontB=aft(b,.651,.697,6.94+(k%2)*.055);
   const tailA=aft(a+.045,.594,.616,8.20),tailB=aft(b-.045,.594,.616,8.20);
   patch(g,k%3===1?finish.hotMetal:finish.titanium,[frontA,tailA,tailB,frontB]);
  }
  const rim=obj(g,new T.RingGeometry(.515,.614,40),finish.titanium,nc,.02,8.211);rim.scale.y=.967;
  const liner=obj(g,new T.CylinderGeometry(.519,.35,.52,32,1,true),finish.nozzle,nc,.02,7.954);liner.rotation.x=Math.PI/2;
  const plug=cyl(g,finish.nozzle,nc,.02,7.69,.36,.36,.025,24);plug.rotation.x=Math.PI/2;
  const flare=cyl(g,finish.lining,nc,.02,7.715,.185,.185,.022,20);flare.rotation.x=Math.PI/2;
  obj(markings,new T.CircleGeometry(.44,40),innerGlow,nc,.02,7.989);
  const finOutline=[[1.48,.40,2.75],[2.62,3.46,5.30],[2.69,3.65,5.55],[2.69,3.65,6.72],[2.55,3.27,7.10],[1.50,.44,7.04]];
  const f=mirror(finOutline),outer=f.map(([x,y,z])=>[x+s*.045,y,z]),inner=f.map(([x,y,z])=>[x-s*.045,y,z]);
  patch(g,finish.fin,outer);patch(g,finish.fin,outer.slice().reverse());patch(g,finish.fin,inner);patch(g,finish.fin,inner.slice().reverse());
  for(let i=0;i<f.length;i++){const j=(i+1)%f.length;patch(g,finish.lips,[outer[i],inner[i],inner[j],outer[j]]);}
  decal(finPaint,4,3,(u,v)=>{const y=1.37+v*1.53,z=4.70+(s>0?1-u:u)*2.17;return [s*(1.48+(y-.40)*.372+.058),y,z];});
  // Conform the low-visibility cheek insignia to the changing nose section.
  decal(cheekPaint,12,5,(u,v)=>{const z=-7.58+u*2.05;let j=0;while(j+1<Z.length-1&&Z[j+1][0]<z)j++;
   const a=Z[j],b=Z[j+1],t=(z-a[0])/(b[0]-a[0]),row=a.map((n,i)=>mix(n,b[i],t));const pt=ringPoint(row,s*(Math.PI/2+(.50-v)*.58));pt[0]+=s*.010;return pt;});
  const leading=obj(g,unitBall,s<0?M.red:M.blue,7.43*s,.1,2.88);leading.scale.set(.065,.043,.115);
  sheathing(pylons,finish.lower,[[-1.13,.04,-.42,.052,.06],[-.70,.125,-.42,.14,.19],[2.12,.145,-.42,.14,.17],[2.73,.05,-.42,.055,.07]],4.22*s,12);
 }
 const out=bake(g),paint=[finish.skin,finish.wing,finish.chine,finish.lower,finish.fin,finish.radome,finish.lips],maps=airframeSurfaceMaps(dorsalMap,finMap),grain=airframeGrain();
 for(const o of out.children){
  if(o.material===finish.titanium||o.material===finish.hotMetal||o.material===finish.darkMetal){
   const pos=o.geometry.getAttribute('position'),uv=[];
   for(let i=0;i<pos.count;i++){const x=pos.getX(i),dx=x-Math.sign(x)*.86;uv.push(.5+Math.atan2(dx,pos.getY(i)-.02)/TAU,clamp((pos.getZ(i)-6.77)/1.45,0,1));}
   o.geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));o.material=o.material.clone();o.material.map=exhaustSkin.texture;o.material.envMapIntensity=1.37;
  }
  if(!paint.includes(o.material))continue;
  const geo=o.geometry,pos=geo.getAttribute('position'),norm=geo.getAttribute('normal'),uv=[],shades=[],edges=[];
  const onFin=o.material===finish.fin,onWing=o.material===finish.wing,onRadome=o.material===finish.radome;
  for(let i=0;i<pos.count;i+=3){
   const ny=(norm.getY(i)+norm.getY(i+1)+norm.getY(i+2))/3;
   const sideProjection=o.material===finish.chine||o.material===finish.lower||o.material===finish.lips;
   for(let j=i;j<i+3;j++){
    const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
    const xx=Math.abs(x),leading=z>3.8?.98*xx+2.72:xx<2.4?-.53*(2.4-xx)-2.56:1.02*(xx-2.39)-2.56;
    edges.push(onWing?Math.exp(-((z-leading)**2)/.060):0);
    if(onRadome)uv.push(.044+x*.012,.964+z*.0025);
    else if(onFin)uv.push((z-2.5)/4.9,1-(1856+(3.75-y)*192/3.45)/2048);
    else if(sideProjection)uv.push((z+11)/20,1-(1536+clamp((1.66-y)/3.05,.002,.998)*320)/2048);
    else uv.push((x+8)/16,1-(z+11)/20*.75);
    const root= Math.exp(-((Math.abs(x)-1.57)**2)/.25)*smooth(2.69,3.78,z)*(1-smooth(6.58,7.10,z));
    const valley=Math.exp(-(x*x)/.21)*smooth(3.69,5.45,z)*(1-smooth(7.09,7.61,z));
    const intakeContact=Math.exp(-((Math.abs(x)-1.46)**2)/.14)*smooth(-5.05,-4.38,z)*(1-smooth(-1.75,-.73,z));
    const canopySill=Math.exp(-((Math.abs(x)-.70)**2)/.050)*smooth(-6.8,-6.0,z)*(1-smooth(-4.32,-3.67,z));
    const shade=clamp(.99-root*.18-valley*.23-intakeContact*.17-canopySill*.14-Math.max(0,-ny)*.11,.62,1);
    shades.push(shade,shade,shade);
   }
  }
  const uvAttribute=new T.Float32BufferAttribute(uv,2);geo.setAttribute('uv',uvAttribute);geo.setAttribute('uv1',uvAttribute);
  geo.setAttribute('color',new T.Float32BufferAttribute(shades,3));geo.setAttribute('sweptEdge',new T.Float32BufferAttribute(edges,1));
  o.material=coatAirframe(o.material,maps,grain);
  if(onFin){o.material.roughness=.91;o.material.metalness=.24;o.material.envMapIntensity=.39;o.material.clearcoat=.045;o.material.specularIntensity=.54;}
  if(onRadome){o.material.metalness=.28;o.material.roughness=.77;o.material.clearcoat=.22;}
 }
 const mounts=bake(pylons);mounts.name='sortie-pylons';out.add(markings,mounts);out.name='j35a-player';out.userData.aircraft='J-35A';return out;
}

function bomber() {
  const g=new T.Group();
  body(g,M.trim,[[-13,.12,0,.12],[-8,1.25,.00,.83],[-3.45,1.86,.1,1.13],[5,2.08,.08,.89],[9,1.56,0,.48]],0,10);
  body(g,M.glass,[[-9,.24,.49,.16],[-6.7,.88,.65,.49],[-4,.83,.76,.35]],0,10);
  for(const s of [-1,1]){
    foil(g,M.panel,[[s*.75,0,-7.2],[s*3.0,.12,-5.40],[s*13,.09,5.14],[s*12,.1,6.5],[s*7.1,.15,6.25],[s*5.4,.11,7.85],[s*1.01,.05,6.85]],.35);
    foil(g,M.red,[[s*9.2,.16,1.36],[s*10.2,.16,2.4],[s*10,.16,3.10],[s*9,.16,2.15]],.03);
    body(g,M.steel,[[2,.70,.02,.58],[6.77,.81,.03,.6],[8.67,.62,0,.51]],s*2.18);
    fins(g,M.trim,s,[[1.78,.13,3.60],[2.56,2.33,6.46],[2.61,2.45,7.35],[1.97,.10,8.15]]);
  }return bake(g);
}
function airContact() {
  const g=new T.Group();body(g,M.panel,[[-8.70,.06,0,.07],[-5.78,.70,0,.53],[-2.53,1.08,.04,.74],[2.39,1.38,.09,.79],[6.99,.73,.08,.56]],0,10);
  body(g,M.glass,[[-5.19,.15,.43,.10],[-3.55,.59,.57,.60],[-1.55,.63,.61,.35],[-.45,.26,.52,.12]],0,10);
  for(const s of [-1,1]){
    foil(g,M.panel,[[s*.82,.08,-3.5],[s*1.5,.11,-3.21],[s*6.55,.09,1.75],[s*6.31,.09,3.91],[s*1.03,.12,3.84]],.17);
    foil(g,M.red,[[s*4.75,.14,.10],[s*5.15,.14,.49],[s*4.49,.14,3.43],[s*4.15,.14,3.43]],.02);
    foil(g,M.trim,[[s*.55,.21,3.65],[s*1.29,.20,3.43],[s*3.03,.22,5.48],[s*2.91,.22,6.66],[s*.64,.21,6.07]],.12);
  }
  fins(g,M.red,1,[[-.03,.4,2.3],[.02,2.67,4.79],[.01,2.81,5.66],[0,.44,6.2]]);
  return bake(g);
}
function vessel(flag) {
  const g=new T.Group(), k=flag?1.7:1;
  const points=[[-3.85,10.6],[-4.53,6.45],[-4.42,-5.10],[-3.19,-9.4],[0,-13.24],[3.19,-9.4],[4.42,-5.10],[4.53,6.45],[3.85,10.6]];
  foil(g,M.trim,points.map(([x,z])=>[x,1.70,z]),2.85);
  foil(g,M.rooftop,points.map(([x,z])=>[x*.97,1.8,z*.98]),.16);
  for(let j=0;j<4;j++)box(g,M.trim,0,1.94,-5.75+j*2.67,6,.25,.13);
  box(g,M.urban,0,2.91,3.51,5.25,2.27,5.8);box(g,M.trim,0,4.00,2.68,4.9,.75,4.66);
  box(g,M.rooftop,0,4.53,2.84,5.36,.33,4.95);box(g,M.urban,-.65,4.90,3.24,2.12,1.05,2.64);
  tube(g,M.trim,[0,4.44,3.8],[0,8.21,3.8],.12);
  box(g,M.ink,0,7.67,3.8,2.67,.13,.17);box(g,M.red,1.65,3.76,5.43,.77,.72,1.12);
  if(flag){cyl(g,M.steel,0,2.29,-6.62,1.4,1.53,.93,8);box(g,M.ink,0,2.87,-8.1,.17,.20,3.0);}
  const b=bake(g);b.scale.set(k,k,k);return b;
}
function squadModel() {
  const g=new T.Group();
  for(const [x,z] of [[-1,0],[1.1,.6],[.2,-1.5]]){
    box(g,M.ink,x,.50,z,.59,1,.43);box(g,M.vest,x,1.05,z,.76,.72,.53);
    const head=obj(g,unitBall,M.olive,x,1.64,z);head.scale.set(.32,.35,.32);
    box(g,M.trim,x+.3,1.01,z-.37,.18,.17,.78);
  }return bake(g);
}


let groundPhoto;
const surfTimeUniform={value:0};
function coastSun(){
 const v=window.SkyLighting?.sun||[.76,.23,-.60];
 return new T.Vector3(v[0],v[1],v[2]).normalize();
}
const scanned={};
function coastScan(kind) {
 const url=window.SkyCoastArt?.[kind];
 if(!url)return groundPhoto;
 if(!scanned[kind]){
  const tx=new T.TextureLoader().load(url);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.anisotropy=4;scanned[kind]=tx;
 }
 return scanned[kind];
}
function woodlandRelief(){
 const size=256,cells=22,rand=randomStream(98357),grid=[],heights=new Float32Array(size*size),data=new Uint8Array(size*size*4);
 for(let i=0;i<cells*cells;i++)grid.push([rand()*.73+.13,rand()*.73+.13,.57+.40*rand(),.71+.49*rand()]);
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){
  const u=x*cells/size,v=z*cells/size,ix=Math.floor(u),iz=Math.floor(v);let crown=.04;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
   const g=grid[((iz+j+cells)%cells)*cells+(ix+i+cells)%cells];
   const dx=u-ix-i-g[0],dz=v-iz-j-g[1],r2=(dx*dx+dz*dz)/(g[2]*g[2]);
   if(r2<1)crown=Math.max(crown,g[3]*Math.sqrt(1-r2));
  }
  heights[z*size+x]=crown;
 }
 for(let z=0;z<size;z++)for(let x=0;x<size;x++){
  const k=z*size+x,dx=(heights[z*size+(x+1)%size]-heights[z*size+(x+size-1)%size])*3.8;
  const dz=(heights[((z+1)%size)*size+x]-heights[((z+size-1)%size)*size+x])*3.8;
  const magnitude=Math.hypot(1,dx,dz);
  data[4*k]=Math.round((.5-.5*dx/magnitude)*255);data[4*k+1]=Math.round((.5-.5*dz/magnitude)*255);
  data[4*k+2]=Math.min(255,Math.round(heights[k]*206));data[4*k+3]=255;
 }
 const tex=new T.DataTexture(data,size,size);tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
 return tex;
}
function groundMaterial() {
 const m=new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0});
 if(!window.SkyArt?.ground)return m;
 if(!groundPhoto){groundPhoto=new T.TextureLoader().load(window.SkyArt.ground);groundPhoto.wrapS=groundPhoto.wrapT=T.RepeatWrapping;groundPhoto.anisotropy=4;}
 const large=window.SKY_GROUND_ALBEDO?(groundMaterial.macro||(groundMaterial.macro=new T.TextureLoader().load(window.SKY_GROUND_ALBEDO))):groundPhoto;
 large.wrapS=large.wrapT=T.RepeatWrapping;large.anisotropy=4;
 m.onBeforeCompile=shader=>{
  shader.uniforms.landPhoto={value:groundPhoto};shader.uniforms.macroLand={value:large};shader.uniforms.cliffScan={value:coastScan('cliff')};shader.uniforms.beachScan={value:coastScan('sand')};
  shader.uniforms.crowns={value:groundMaterial.crownMap||(groundMaterial.crownMap=woodlandRelief())};shader.uniforms.landSun={value:coastSun()};
  shader.vertexShader='attribute vec3 landType;varying vec3 landPosition;varying vec3 surface;varying vec3 landNormal;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlandPosition=position;landNormal=normal;surface=landType;');
  shader.fragmentShader=`varying vec3 landPosition;varying vec3 landNormal;varying vec3 surface;uniform sampler2D landPhoto;uniform sampler2D macroLand;uniform sampler2D cliffScan;uniform sampler2D beachScan;uniform sampler2D crowns;uniform vec3 landSun;
    vec3 stoneSample(vec2 p,vec2 cell){
      vec2 offset=fract(sin(vec2(dot(cell,vec2(37.1,81.7)),dot(cell,vec2(52.7,13.3))))*18327.7);
      float angle=(offset.x-.5)*1.12,cs=cos(angle),sn=sin(angle);
      vec2 uv=mat2(cs,-sn,sn,cs)*p+offset*6.17;
      return texture2D(cliffScan,1.-abs(fract(uv*.5)*2.-1.)).rgb;
    }
    vec3 brokenStone(vec2 uv){
      vec2 bary=vec2(uv.x-uv.y*.57,uv.y*1.15)*1.27,cell=floor(bary),f=fract(bary);
      vec2 a=cell,b=cell+vec2(1.,0.),c=cell+vec2(0.,1.);
      vec3 w=vec3(1.-f.x-f.y,f.x,f.y);
      if(w.x<0.){a=cell+1.;w=vec3(f.x+f.y-1.,1.-f.y,1.-f.x);}
      w=w*w*(3.-2.*w);w/=dot(w,vec3(1.));
      return w.x*stoneSample(uv,a)+w.y*stoneSample(uv,b)+w.z*stoneSample(uv,c);
    }
  `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 lp=landPosition.xz;float height=landPosition.y;
    vec2 swivel=vec2(lp.x*.839+lp.y*.544,-lp.x*.544+lp.y*.839);
    vec3 canopy=texture2D(macroLand,swivel*.0031+vec2(sin(lp.y*.0044),cos(lp.x*.0034))*.18).rgb;
    vec3 soil=texture2D(landPhoto,lp*.0087+canopy.rg*.18).rgb;
    vec3 fines=texture2D(landPhoto,swivel*.036+soil.rg*.24).rgb;
    vec3 rockchip=texture2D(landPhoto,vec2(lp.x*.016+lp.y*.024,height*.061)+soil.gb*.24).rgb;
    float a=dot(canopy,vec3(.25,.56,.19)),b=dot(soil,vec3(.32,.48,.20)),d=dot(fines,vec3(.30,.49,.21));
    float thicket=surface.x,vegetation=clamp(.90+(a-.32)*1.86+(b-.32)*.71+(d-.34)*.67,.34,1.58);
    vec3 leafColour=clamp((canopy+.038)/(a+.038),vec3(.58),vec3(1.49));
    vec3 grassy=vec3(vegetation)*mix(vec3(.73,.85,.73),vec3(1.20,1.08,.79),smoothstep(.20,.54,a));
    grassy*=mix(vec3(1.),leafColour,thicket*.57);
    vec3 crown=texture2D(crowns,lp*.0061+soil.rg*.042).rgb;
    vec2 facets=crown.rg*2.-1.;
    float canopySun=max(0.,dot(vec3(facets.x,sqrt(max(.02,1.-dot(facets,facets))),facets.y),landSun));
    vec3 crownLight=mix(vec3(.39,.56,.48),vec3(1.35,1.31,.93),smoothstep(.05,.82,canopySun))*(.67+.55*crown.b);
    grassy*=mix(vec3(1.),crownLight,smoothstep(.14,.80,thicket)*(1.-surface.y*.75));
    float grain=dot(rockchip,vec3(.38,.46,.16));
    float fractures=smoothstep(.13,.39,abs(soil.g-rockchip.r)*2.3+abs(a-d)*.86);
    vec3 stone=mix(vec3(.64,.70,.69),vec3(1.15,1.06,.89),clamp(.34+(a-b)*1.92+fractures*.32,0.,1.))*
      (.48+grain*1.47+(d-.34)*.70+fractures*.19);
    float microRelief=0.;
    if(surface.y>.025){
      vec2 cliffUV=vec2(lp.x*.021+lp.y*.012+height*.007, height*.030-lp.x*.007+lp.y*.015);
      cliffUV+=vec2(soil.g-.31,canopy.r-.34)*.29+vec2(sin(lp.y*.022+height*.016),cos(lp.x*.017))*.11;
      vec3 textureColor=brokenStone(cliffUV);
      float mineral=dot(textureColor,vec3(.29,.55,.16));
      stone*=clamp(.94+(mineral-.34)*2.65,.43,1.61)*vec3(1.04,1.,.95);
      microRelief+=mineral*surface.y*6.4;
    }
    vec3 grains=texture2D(beachScan,swivel*.073+vec2(a,b)*.064).rgb;
    float fine=dot(grains,vec3(.27,.54,.19)),wet=(1.-smoothstep(.40,3.3,height))*surface.z;
    vec3 sandy=vec3(.90,.92,.87)*(.82+b*.46+(d-.31)*.39)*clamp(.95+(fine-.45)*3.1,.47,1.44)*mix(vec3(1.),vec3(.64,.72,.72),wet);
    microRelief+=fine*surface.z*.35+crown.b*thicket*(1.-surface.y)*1.85;
    diffuseColor.rgb*=mix(mix(grassy,stone,surface.y),sandy,surface.z*(1.-surface.y*.77));
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    vec3 ss=dFdx(-vViewPosition),tt=dFdy(-vViewPosition),rx=cross(tt,normal),ry=cross(normal,ss);
    float divisor=dot(ss,rx);
    if(abs(divisor)>.00001)normal=normalize(normalize(normal)-clamp((dFdx(microRelief)*rx+dFdy(microRelief)*ry)/divisor,vec3(-.47),vec3(.47)));
  `);
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.19,.27,.28);
  `);
 };
 return m;
}

function terrainMesh(scene,cx,cz,rx,rz,remote,seed,lowCost) {
  const detailed=seed>=412&&seed<=417;
  const rng=randomStream(seed), rings=remote?(lowCost?15:detailed?38:26):(lowCost?37:77), segments=remote?(lowCost?52:detailed?116:86):(lowCost?98:214);
  const positions=[], colors=[],indices=[],types=[];
  const beach=new T.Color(0xb2a380), grass=new T.Color(0x738052), forest=new T.Color(0x2c4839), stone=new T.Color(0x918b78);
  const wetStone=new T.Color(0x646e6f), c=new T.Color();
  const radius=a=>remote&&island?.offshoreRadius?island.offshoreRadius(a,seed):shoreShape(a);
  const hfn=(x,z)=>{
    if(!remote)return groundHeight(x,z);
    const px=(x-cx)/rx,pz=(z-cz)/rz;
    if(island?.offshoreHeight)return island.offshoreHeight(px,pz,remote,seed);
    const a=Math.atan2(pz,px),r=Math.hypot(px,pz)/radius(a);
    const crest=1-Math.abs(Math.sin(px*6.2+pz*3.9+.8*Math.sin(pz*7.1)));
    return 1+smooth(1,.16,r)*remote*(.57+.25*Math.sin(px*5+pz*2)+.18*crest+.09*Math.cos(px*12-pz*4));
  };
  const sunlight=coastSun(),horizontal=Math.hypot(sunlight.x,sunlight.z)||1;
  const sx=sunlight.x/horizontal,sz=sunlight.z/horizontal,elevation=sunlight.y/horizontal;
  const shadowSamples=remote?[18,58,136]:[9,23,48,88,147,220];
  for(let j=0;j<=rings;j++){
    for(let i=0;i<segments;i++){
      const a=i/segments*TAU, e=j/rings, f=radius(a)*e;
      const x=cx+rx*Math.cos(a)*f,z=cz+rz*Math.sin(a)*f,h=hfn(x,z);
      positions.push(x,h,z);
      const patch=clamp(Math.sin(x*.018+Math.cos(z*.024)*1.23)*.24+Math.cos(z*.031+x*.016)*.31+.48,0,1);
      const canopy=!remote&&island?.forest?clamp(island.forest(x,z),0,1):seed===417?.43+.55*patch:patch;
      const step=remote?10:5,dx=(hfn(x+step,z)-hfn(x-step,z))/(2*step),dz=(hfn(x,z+step)-hfn(x,z-step))/(2*step);
      const slope=Math.hypot(dx,dz),coast=smooth(.78,.99,e);
      const rock=seed===417?smooth(.57,1.42,slope)*(.96-.35*canopy):
        clamp(smooth(.31,1.02,slope)*(1-canopy*.30)+coast*smooth(.18,.68,slope)*.68,0,1);
      const shore=(seed===417?1:smooth(.91,.999,e))*(1-smooth(2.1,9,h))*(1-smooth(.16,.7,slope)*.82);
      let obstruction=-1;
      for(const d of shadowSamples)obstruction=Math.max(obstruction,(hfn(x+sx*d,z+sz*d)-h)/d-elevation);
      const shadow=smooth(-.16,.22,obstruction);
      const facing=(-dx*sunlight.x-dz*sunlight.z+sunlight.y)/Math.sqrt(1+slope*slope);
      c.copy(grass).lerp(forest,canopy*.90).lerp(stone,rock*.97).lerp(beach,shore).lerp(wetStone,rock*coast*.26);
      c.multiplyScalar((1-.13*canopy)*(.91+.12*rng())*(.80+.37*smooth(-.24,.65,facing)));
      c.r*=1-shadow*.36;c.g*=1-shadow*.28;c.b*=1-shadow*.17;
      colors.push(c.r,c.g,c.b);types.push(canopy,rock,shore);
    }
  }
  for(let j=0;j<rings;j++){for(let i=0;i<segments;i++){
    const a=j*segments+i,b=j*segments+(i+1)%segments;indices.push(a,b,a+segments,b,b+segments,a+segments);
  }}
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));geom.setAttribute('landType',new T.Float32BufferAttribute(types,3));geom.setIndex(indices);geom.computeVertexNormals();
  window.SkyCollision?.addTerrainMesh(geom);
  obj(scene,geom,groundMaterial());
  if(!remote||seed>=412)return;
  // The lagoon changes from pale sand to deep blue before merging into open water.
  const reefP=[], reefC=[], reefA=[], reefI=[];
  const reefColors=[0x8da697,0x72aa9c,0x357f80,0x255e6b,0x1b4655].map(n=>new T.Color(n));
  [0.995,1.009,1.037,1.095,1.16].forEach((r,j)=>{
    for(let i=0;i<segments;i++){
      const a=TAU*i/segments,reefWidth=.75+.31*Math.sin(a*5.1+seed*.92)+.18*Math.cos(a*13+seed*.13);
      const k=radius(a)*(1+(r-1)*reefWidth)+(j/4)*.011*Math.sin(11*a+seed*.82);
      reefP.push(cx+rx*Math.cos(a)*k,.08,cz+rz*Math.sin(a)*k);let co=reefColors[j];reefC.push(co.r,co.g,co.b);
      reefA.push([.99,.89,.72,.35,0][j]);
      if(j>0){let id=j*segments+i,next=j*segments+(i+1)%segments;reefI.push(id-segments,next-segments,id,next-segments,next,id);}
    }
  });
  let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(reefP,3));geo.setAttribute('color',new T.Float32BufferAttribute(reefC,3));geo.setAttribute('aOpacity',new T.Float32BufferAttribute(reefA,1));geo.setIndex(reefI);
  const reefMat=new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{surfTime:surfTimeUniform},
    vertexShader:`attribute vec3 color;attribute float aOpacity;varying vec3 col;varying float alpha;varying vec2 wp;varying float range;void main(){col=color;alpha=aOpacity;wp=position.xz;vec4 eye=modelViewMatrix*vec4(position,1.0);range=-eye.z;gl_Position=projectionMatrix*eye;}`,
    fragmentShader:`uniform float surfTime;varying vec3 col;varying float alpha;varying vec2 wp;varying float range;
      void main(){
        float corr=sin(wp.x*.17+sin(wp.y*.143)+surfTime*.62)*.035+sin(wp.y*.33+wp.x*.11)*.015;
        float line=1.-smoothstep(.014,.067,abs(alpha-.87-corr-.017*sin(surfTime*1.37)));
        float lace=sin(wp.x*.45+sin(wp.y*.49)*1.8)*.22+.63;
        line*=lace;
        vec3 tint=mix(col,vec3(.83,.87,.77),line*.73);
        gl_FragColor=vec4(tint,alpha*(.80+line*.16)*(1.-.83*smoothstep(750.,3900.,range)));
        #include <colorspace_fragment>
      }`});

  const reef=obj(scene,geo,reefMat);reef.renderOrder=1;
}
function groveTexture() {
 const {ctx,texture}=canvasMap(192,192),rand=randomStream(331),cx=96,cy=91;
 // Silhouette and internal foliage masses have independent clusters of leaves.
 const blobs=[];
 for(let j=0;j<130;j++){
  const a=rand()*TAU,r=Math.sqrt(rand()),bx=cx+Math.cos(a)*r*69,by=cy+Math.sin(a)*r*55;
  blobs.push({bx,by,sz:6+rand()*13,z:rand()*(1-r*.7)+r*.12});
 }
 blobs.sort((a,b)=>a.z-b.z);
 for(const b of blobs){
  const shade=clamp(.26+b.z*.5+(b.bx-95)/330-(b.by-88)/240,0,1);
  const edge=ctx.createRadialGradient(b.bx-b.sz*.24,b.by-b.sz*.43,b.sz*.1,b.bx,b.by,b.sz);
  const R=Math.floor(58+shade*88),G=Math.floor(77+shade*90),B=Math.floor(52+shade*53);
  edge.addColorStop(0,'rgb('+R+','+G+','+B+')');edge.addColorStop(.72,'rgb('+Math.floor(R*.78)+','+Math.floor(G*.78)+','+Math.floor(B*.77)+')');edge.addColorStop(1,'rgba(28,40,28,0)');
  ctx.fillStyle=edge;ctx.beginPath();ctx.ellipse(b.bx,b.by,b.sz,b.sz,0,0,TAU);ctx.fill();
  for(let k=0;k<38;k++){let a=rand()*TAU,r=Math.sqrt(rand())*b.sz*.89,xx=b.bx+Math.cos(a)*r,yy=b.by+Math.sin(a)*r,l=rand();
   let light=clamp(.70+.57*l-(yy-b.by)/58,0,1.27);
   ctx.fillStyle='rgba('+Math.floor(R*light)+','+Math.floor(G*light)+','+Math.floor(B*light)+','+(.3+rand()*.46)+')';
   ctx.fillRect(xx,yy,.8+rand()*3.2,.75+rand()*2.1);
  }
 }
 texture.anisotropy=2;
 return texture;
}
function treeMaterial() {
 const fallback=groveTexture(),uniforms={foliage:{value:fallback},atlas:{value:0},leafSun:{value:coastSun()},aerial:{value:new T.Color(window.SkyLighting?.horizon||'#94acba')}};
 if(window.SkyTreeArt){
  const treeTexture=new T.TextureLoader().load(window.SkyTreeArt,tx=>{uniforms.foliage.value=tx;uniforms.atlas.value=1;});
  treeTexture.colorSpace=T.SRGBColorSpace;treeTexture.anisotropy=3;
 }
 return new T.ShaderMaterial({uniforms,vertexShader:`
 uniform float atlas;uniform vec3 leafSun;varying vec2 vuv;varying vec3 shade;varying float dist;
 void main(){
  vec4 center=instanceMatrix*vec4(0.,0.,0.,1.);
  vec4 town=instanceMatrix*vec4(position,1.);
  // A slight tilt keeps the crown readable in steep downward views.
  float lookDown=abs(viewMatrix[1].z);vec4 mv=modelViewMatrix*town;
  mv.y+=lookDown*lookDown*position.y*length(instanceMatrix[1].xyz)*.24;
  gl_Position=projectionMatrix*mv;dist=-mv.z;
  vec3 crown=normalize(vec3(town.x-center.x,1.1+max(.0,position.y)*6.0,town.z-center.z));
  float light=smoothstep(-.55,.83,dot(crown,leafSun));
  shade=instanceColor*mix(vec3(.56,.70,.60),vec3(1.22,1.13,.86),light);
  float t=mod(floor(abs(center.x*12.7+center.z*8.9)),4.);
  vec2 cell=vec2(mod(t,2.),floor(t*.5)),p=clamp(uv,.012,.988);
  vuv=mix(p,(cell+p)*.5,atlas);
 }`,fragmentShader:`
 uniform sampler2D foliage;uniform float atlas;uniform vec3 aerial;varying vec2 vuv;varying vec3 shade;varying float dist;
 void main(){
  vec4 leaf=texture2D(foliage,vuv);if(leaf.a<mix(.36,.22,smoothstep(120.,1100.,dist)))discard;
  vec3 c=leaf.rgb*shade*mix(vec3(1.17),vec3(1.26,1.34,1.27),atlas);
  c=mix(c,aerial,1.-exp(-dist*dist*.000000050));gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
 }`,side:T.DoubleSide});
}
function treeCards(lowCost) {
 const geo=new T.BufferGeometry(),p=[],u=[],ind=[],n=lowCost?2:3;
 for(let j=0;j<n;j++){
  const a=j*Math.PI/n,x=Math.cos(a)*.50,z=Math.sin(a)*.50,k=j*4;
  p.push(-x,-.5,-z,x,-.5,z,x,.5,z,-x,.5,-z);u.push(0,0,1,0,1,1,0,1);ind.push(k,k+1,k+2,k,k+2,k+3);
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('uv',new T.Float32BufferAttribute(u,2));geo.setIndex(ind);return geo;
}

function registerAirfield(group) {
 const collision=window.SkyCollision;
 if(!collision)return;
 group.updateMatrixWorld(true);
 const at=new T.Vector3(),scale=new T.Vector3(),rotation=new T.Quaternion(),angles=new T.Euler(0,0,0,'YXZ');
 group.traverse(mesh=>{
  if(!mesh.isMesh)return;
  const geometry=mesh.geometry;mesh.matrixWorld.decompose(at,rotation,scale);
  if(geometry===geomBox){
   if(scale.y<.10)return;
   const yaw=angles.setFromQuaternion(rotation,'YXZ').y;
   collision.addBox(at.x,at.z,scale.x*.5,scale.z*.5,at.y+scale.y*.5,yaw,at.y-scale.y*.5);
  }else if(geometry.type==='CylinderGeometry'){
   const p=geometry.parameters,r=Math.max(p.radiusTop,p.radiusBottom)*Math.max(scale.x,scale.z),half=p.height*scale.y*.5;
   collision.addColumn(at.x,at.z,r,at.y+half,at.y-half);
  }else if(geometry===unitBall){
   // The radar dome sits above an overhanging roof. Keep its lower bound and curved shoulders.
   for(let j=0;j<5;j++){
    const low=-1+j*.4,high=low+.4,r=Math.sqrt(1-Math.min(Math.abs(low),Math.abs(high))**2);
    collision.addColumn(at.x,at.z,r*Math.max(scale.x,scale.z),at.y+scale.y*high,at.y+scale.y*low);
   }
  }
 });
}
function registerShoreRocks(stones) {
 const collision=window.SkyCollision;if(!collision||!stones.count)return;
 const pos=stones.geometry.getAttribute('position'),out=new Float32Array(stones.count*pos.count*3);
 const matrix=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();let n=0;
 for(let j=0;j<stones.count;j++){
  stones.getMatrixAt(j,matrix);
  for(let i=0;i<pos.count;i+=3){
   a.fromBufferAttribute(pos,i).applyMatrix4(matrix);b.fromBufferAttribute(pos,i+1).applyMatrix4(matrix);c.fromBufferAttribute(pos,i+2).applyMatrix4(matrix);
   const normalY=(b.z-a.z)*(c.x-a.x)-(b.x-a.x)*(c.z-a.z);
   if(normalY<=.00001||Math.max(a.y,b.y,c.y)<-.14)continue;
   a.toArray(out,n);b.toArray(out,n+3);c.toArray(out,n+6);n+=9;
  }
 }
 if(n){const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(out.subarray(0,n),3));collision.addTerrainMesh(geo);}
}
// Distant mountain chains beyond the flight boundary. All navigable land still
// comes from SkyIsland, including the meshes registered for camera clearance.
function horizonRelief(scene,lowCost){
 const direction=coastSun();
 const material=new T.ShaderMaterial({uniforms:{sunDir:{value:direction},airTint:{value:new T.Color(window.SkyLighting?.horizon||'#94acba')},
  skyPano:{value:scene.userData.coastSky},cloudiness:{value:0},detail:{value:groundPhoto}},vertexShader:`
  attribute vec3 color;varying vec3 worldPt,worldN,albedo;
  void main(){worldPt=position;worldN=normal;albedo=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
 `,fragmentShader:`
  uniform vec3 sunDir,airTint;uniform float cloudiness;uniform sampler2D skyPano,detail;varying vec3 worldPt,worldN,albedo;
  void main(){
   vec3 toPt=worldPt-cameraPosition,look=normalize(toPt),N=normalize(worldN);
   float range=length(toPt),orientation=dot(N,sunDir),aspect=max(orientation,0.);
   vec2 uv=vec2(worldPt.x*.0019+worldPt.z*.0013,worldPt.z*.0021+worldPt.y*.0032);
   float drainage=texture2D(detail,uv).g*.68+texture2D(detail,uv*2.71+vec2(.32,.63)).r*.32;
   float fill=.46+.63*smoothstep(-.72,.38,orientation)+.18*max(0.,dot(N,normalize(vec3(-.64,.58,.49))));
   vec3 diffuse=albedo*(vec3(.40,.59,.68)*fill+vec3(1.83,1.33,.85)*aspect)*(.61+1.24*drainage);
   vec2 env=vec2(atan(look.z,look.x)*.15915494+.5,.505);
   vec3 air=mix(airTint,texture2D(skyPano,env).rgb,.48);
   float extinction=clamp(.23+.41*smoothstep(3700.,8600.,range)+.11*exp(-max(worldPt.y,0.)/108.),.18,.80);
   vec3 col=mix(diffuse,air,extinction);
   vec3 wet=mix(diffuse*vec3(.47,.59,.74),vec3(.095,.135,.177),extinction);
   col=mix(col,wet,cloudiness);
   gl_FragColor=vec4(col,1.);
   #include <colorspace_fragment>
  }`});
 scene.userData.horizonUniforms=material.uniforms;
 const specs=[
  [2700,-5360,2160,1050,470,-.20,31],
  [3750,-7350,3150,1080,690,.13,72],
  [-3670,-6650,1710,790,390,.18,47]
 ];
 for(const [cx,cz,rx,rz,peak,rotation,seed] of specs){
  const cols=lowCost?121:185,rings=lowCost?24:37,co=Math.cos(rotation),si=Math.sin(rotation);
  const shape=a=>1+.12*Math.sin(3*a+seed)+.07*Math.cos(5*a-seed*.31)+.035*Math.sin(9*a+seed);
  const noise=(x,z)=>{
   const ix=Math.floor(x),iz=Math.floor(z),u=smooth(0,1,x-ix),v=smooth(0,1,z-iz);
   const hash=(a,b)=>{let h=Math.imul(a+seed,374761393)+Math.imul(b+71,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
   return mix(mix(hash(ix,iz),hash(ix+1,iz),u),mix(hash(ix,iz+1),hash(ix+1,iz+1),u),v);
  };
  const height=(u,v)=>{
   const r=Math.hypot(u,v)/shape(Math.atan2(v,u)),edge=1-smooth(.68,1,r);
   const twist=noise(u*4.4+7.3,v*3.1)*.42-.21;
   const fold=v-.18*Math.sin(u*4+seed)-.14*Math.sin(u*9.3+seed*.3)-twist;
   const chain=.35+.52*Math.exp(-((u+.23)**2)/.063)+.41*Math.exp(-((u-.41)**2)/.042)+.30*Math.exp(-((u+.67)**2)/.022);
   const spur=1-Math.abs(2*noise(u*12.9+fold*4.1,fold*5.1-u*3.1)-1);
   const cut=Math.abs(2*noise(u*18+fold*2.4,fold*6.8)-1);
   const relief=chain*Math.exp(-fold*fold*6.5)*(.64+.36*spur+.15*cut)+
      .28*Math.exp(-((fold+.34)**2)*12)*(.41+.59*spur)+.047*noise(u*23,v*17);
   return .2+peak*edge*(.06+relief);
  };
  const vertices=[],colors=[],indices=[],woods=new T.Color(0x30453c),stone=new T.Color(0x999078),c=new T.Color();
  for(let j=0;j<=rings;j++)for(let i=0;i<cols;i++){
   const a=TAU*i/cols,r=shape(a)*j/rings,u=r*Math.cos(a),v=r*Math.sin(a),h=height(u,v);
   const wx=cx+rx*u*co-rz*v*si,wz=cz+rx*u*si+rz*v*co;
   vertices.push(wx,h,wz);
   const du=(height(u+.006,v)-height(u-.006,v))/(.012*rx),dv=(height(u,v+.009)-height(u,v-.009))/(.018*rz);
   const dx=du*co-dv*si,dz=du*si+dv*co,slope=Math.hypot(dx,dz);
   c.copy(woods).lerp(stone,smooth(.12,.52,slope)*.72+smooth(.58,1.1,h/peak)*.22);
   c.multiplyScalar(.77+.38*noise(u*23+6,v*17));
   colors.push(c.r,c.g,c.b);
  }
  for(let j=0;j<rings;j++)for(let i=0;i<cols;i++){
   const a=j*cols+i,b=j*cols+(i+1)%cols;indices.push(a,b,a+cols,b,b+cols,a+cols);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
  const range=new T.Mesh(geo,material);range.name='horizon-massif';scene.add(range);
 }
}
function environment(scene,lowCost) {
  terrainMesh(scene,0,0,515,344,0,174,lowCost);
  const distant=island?.offshore||[[-1690,-1110,375,260,114,81],[1180,-1800,610,365,185,123],[-3150,680,520,420,151,29],[2600,830,355,270,96,77],[120,-3270,420,238,137,69]].map(([x,z,rx,rz,h,seed])=>({x,z,rx,rz,h,seed}));
  for(const part of distant)terrainMesh(scene,part.x,part.z,part.rx,part.rz,part.h,part.seed,lowCost);
  horizonRelief(scene,lowCost);
  const g=new T.Group(), rand=randomStream(9831);
  const pavement=mat(0x454f50), line=mat(0xd7d6bf), grass=mat(0x918f6c);
  const y=groundHeight(15,0)+.12;
  box(g,grass,15,y,0,38,.22,252);box(g,pavement,15,y+.17,0,25,.18,244);
  box(g,pavement,42,y+.16,-19,30,.13,88);
  for(let i=-5;i<=5;i++)box(g,line,15,y+.29,i*20,.63,.04,8);
  for(const s of [-1,1]){
    box(g,line,15+s*11.7,y+.29,0,.28,.02,239);
    for(let i=0;i<5;i++)box(g,line,7+i*4,y+.30,s*111,1.45,.02,8.6);
  }
  const airfield=new T.Group();
  for(const z of [-62,-35,-8,19]){
    box(airfield,M.urban,52,y+2.2,z,16,4.4,18);
    box(airfield,M.rooftop,52,y+4.6,z,16.8,.68,18.7);
    box(airfield,M.trim,43.9,y+1.75,z,.25,3.25,12.3);
    for(let n=-1;n<=1;n++)box(airfield,M.steel,50+n*4,y+5.02,z,.18,.23,18.2);
  }
  box(airfield,M.urban,-13,y+4.8,-40,7.6,9.6,8);
  box(airfield,M.trim,-13,y+10.7,-40,11.1,2.7,11.4);
  box(airfield,M.rooftop,-13,y+12.25,-40,12.2,.75,12.3);
  tube(airfield,M.white,[-13,y+12,-40],[-13,y+20,-40],.28);box(airfield,M.red,-13,y+19.55,-40,.66,1.2,.65);
  const tower=obj(airfield,unitBall,M.white,-16,y+13.7,-40);tower.scale.set(1.9,1.9,1.9);
  g.add(airfield);
  // Narrow service roads follow the relief between each outpost and the airfield.
  for(const [ex,ez] of [[-220,-155],[320,40],[-105,235]]) {
    let last=null;
    for(let i=0;!window.SkyIslandSites&&i<=70;i++){
      const t=i/70,x=mix(4,ex,t)+Math.sin(t*Math.PI*2)*11,z=mix(0,ez,t);
      let point=[x,groundHeight(x,z)+.21,z];
      if(last){const dx=x-last[0],dz=z-last[2],l=Math.hypot(dx,dz),nx=dz/l*1.9,nz=-dx/l*1.9;
        foil(g,grass,[[last[0]+nx,last[1],last[2]+nz],[x+nx,point[1],z+nz],[x-nx,point[1],z-nz],[last[0]-nx,last[1],last[2]-nz]],.12);}
      last=point;
    }
    const h=groundHeight(ex,ez);
    box(g,M.rooftop,ex,h+.08,ez,17,.24,12);box(g,M.urban,ex+3,h+1.75,ez,5.8,3.5,6.9);
    box(g,M.rooftop,ex+3,h+3.57,ez,6.5,.43,7.5);
    tube(g,M.steel,[ex-6,h,ez-3],[ex-6,h+10,ez-3],.23);
    box(g,M.cyan,ex-4.53,h+8.53,ez-3,2.8,1.3,.14);
  }
  // Small settlements on the southern and eastern slopes.
  for(const [cx,cz,n] of [[110,82,11],[-175,121,13],[204,-39,9]]){
    for(let i=0;!window.SkyIslandSites&&i<n;i++){
      const x=cx+(rand()-.5)*43,z=cz+(rand()-.5)*39,h=groundHeight(x,z),w=3+rand()*4,d=3+rand()*5,ht=2+rand()*2;
      box(g,M.urban,x,h+ht/2,z,w,ht,d);box(g,i%3?M.rooftop:M.rock,x,h+ht,z,w+.8,.56,d+.9);
    }
  }
  registerAirfield(g);scene.add(bake(g));
  window.SkyIslandSites?.build(scene,T,groundHeight);
  const crowns=[],dummy=new T.Object3D(),rng=randomStream(75476),greens=[0xb2c6ac,0xdde0c6,0xc4d4b8,0xafc4ae,0xbdc6a2,0xe5dfbd].map(v=>new T.Color(v));
  const forestSun=coastSun(),sunHorizontal=Math.hypot(forestSun.x,forestSun.z)||1;
  const sunX=forestSun.x/sunHorizontal,sunZ=forestSun.z/sunHorizontal,sunSlope=forestSun.y/sunHorizontal;
  for(let i=0;i<(lowCost?5900:16500);i++){
    const x=(rng()-.5)*1120,z=(rng()-.5)*820,e=tide(x,z);
    if(e>.965||(Math.abs(x-14)<58&&Math.abs(z)<134)||window.SkyIslandSites?.isClear?.(x,z))continue;
    const h=groundHeight(x,z);
    if(h<3.1||(island?.roadDistance&&island.roadDistance(x,z)<4.2))continue;
    const fallback=.5+Math.sin(x*.024+1.4*Math.cos(z*.025))*.30+Math.cos(z*.031+x*.014)*.23;
    const patch=island?.forest?island.forest(x,z):clamp(fallback,0,1);
    if(rng()>(.025+.93*patch*patch))continue;
    const steep=Math.hypot(groundHeight(x+3,z)-groundHeight(x-3,z),groundHeight(x,z+3)-groundHeight(x,z-3))/6;
    if(steep>.87&&rng()<.78)continue;
    const height=(4.8+Math.pow(rng(),.80)*9.1)*(.77+patch*.32)*(lowCost?1.12:1),width=height*(.69+.42*rng());
    if(window.SkyCollision){
     window.SkyCollision.addColumn(x,z,Math.max(.20,width*.045),h+height*.42,h);
     window.SkyCollision.addColumn(x,z,width*.38,h+height*.89,h+height*.27);
    }
    const root=window.SkyCollision?.ground(x,z)??h;
    dummy.position.set(x,Math.min(root,h)+height*.418,z);dummy.rotation.set(0,rng()*TAU,0);dummy.scale.set(width,height,width*.94);dummy.updateMatrix();
    let hidden=0;
    for(const distance of [22,58,122,207])hidden=Math.max(hidden,smooth(-.08,.24,(groundHeight(x+sunX*distance,z+sunZ*distance)-h-height*.55)/distance-sunSlope));
    const foliageTint=greens[Math.floor(rng()*greens.length)].clone();
    foliageTint.r*=1-hidden*.48;foliageTint.g*=1-hidden*.37;foliageTint.b*=1-hidden*.24;
    crowns.push([dummy.matrix.clone(),foliageTint,height,root,width,h]);
  }
  for(const part of distant){
    if(part.seed<412||part.seed>417)continue;
    // Keep the mainland's obstacle layout independent of each island's foliage budget.
    const scatter=randomStream(28013+part.seed);
    const atoll=part.seed===417;
    for(let j=0;j<(atoll?(lowCost?1320:4650):(lowCost?470:1950));j++){
      const u=scatter()*2-1,v=scatter()*2-1;
      if(Math.hypot(u,v)>.97)continue;
      if(part.seed<=413&&Math.abs(u)<.58&&Math.abs(v)<.49)continue;
      if(part.seed===414&&Math.hypot(u,v)<.36)continue;
      if(part.seed===415&&Math.abs(v)<.50)continue;
      const x=part.x+part.rx*u,z=part.z+part.rz*v;
      const root=window.SkyCollision.ground(x,z);
      if(root<(atoll?6:4)||root>170||Math.sin(u*12+part.seed)*Math.cos(v*9)<-.32)continue;
      const height=(6+scatter()*8)*(atoll?.79:1),width=height*(.94+scatter()*.51);
      dummy.position.set(x,root+height*.41,z);dummy.rotation.set(0,scatter()*TAU,0);dummy.scale.set(width,height,width);dummy.updateMatrix();
      const shade=greens[Math.floor(scatter()*greens.length)].clone().multiplyScalar(.72+scatter()*.25);
      crowns.push([dummy.matrix.clone(),shade,height,root,width,root]);
      window.SkyCollision.addColumn(x,z,width*.36,root+height*.88,root);
    }
  }
  const leaves=new T.InstancedMesh(treeCards(lowCost),treeMaterial(),crowns.length);leaves.name='coastal-woodland';
  crowns.forEach(([matrix,color],i)=>{leaves.setMatrixAt(i,matrix);leaves.setColorAt(i,color);});scene.add(leaves);
  {
   // Alpha mips remove thin photograph trunks at a distance. Give each tree an
   // opaque tapered stem inside its existing trunk envelope, down to the drawn terrain.
   const trunks=new T.InstancedMesh(new T.CylinderGeometry(.31,.50,1,5),mat(0x514639,.98),crowns.length);
   const shade=new T.MeshBasicMaterial({color:0x192a23,map:glowMap(),opacity:lowCost?.48:.42,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
   const shadows=new T.InstancedMesh(new T.PlaneGeometry(1,1),shade,crowns.length),v=new T.Vector3(),n=new T.Vector3();
   const dx=sunX,dz=sunZ;
   const across=new T.Vector3(dz,0,-dx),along=new T.Vector3(),basis=new T.Matrix4(),cross=new T.Vector3();
   const meshGround=(x,z)=>window.SkyCollision?.ground(x,z)??groundHeight(x,z);
   crowns.forEach(([matrix,color,h,root,w,oldBase],i)=>{
    v.setFromMatrixPosition(matrix);
    const bottom=Math.min(root,oldBase)-.24,top=oldBase+h*.39,diameter=Math.max(.30,w*.079);
    dummy.position.set(v.x,(bottom+top)*.5,v.z);dummy.quaternion.identity();dummy.scale.set(diameter,top-bottom,diameter);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
    const x=v.x-dx*h*.34,z=v.z-dz*h*.34;
    n.set((meshGround(x-2,z)-meshGround(x+2,z))*.25,1,(meshGround(x,z-2)-meshGround(x,z+2))*.25).normalize();
    along.crossVectors(n,across).normalize();cross.crossVectors(along,n);basis.makeBasis(cross,along,n);
    dummy.position.set(x,meshGround(x,z)+.11,z);dummy.quaternion.setFromRotationMatrix(basis);dummy.scale.set(h*.98,h*1.8,1);dummy.updateMatrix();shadows.setMatrixAt(i,dummy.matrix);
   });scene.add(trunks,shadows);
  }
  // Fractured, weather-darkened headlands share the coastline used for the map and collision.
  const rockGeo=new T.IcosahedronGeometry(1,1),rv=rockGeo.getAttribute('position'),rockColors=[];
  for(let i=0;i<rv.count;i++){
   const x=rv.getX(i),y=rv.getY(i),z=rv.getZ(i),k=.93+.13*Math.sin(x*5.1+y*3.2-z*.6)+.061*Math.sin(z*9+x*2.4);
   rv.setXYZ(i,x*k,y*k+.084*Math.sin(z*7+x*2),z*k);const tint=.75+.18*(y+1)*.50+.07*Math.sin(x*4+y*5);rockColors.push(tint,tint*.99,tint*.95);
  }rockGeo.computeVertexNormals();rockGeo.setAttribute('color',new T.Float32BufferAttribute(rockColors,3));
  const rn=rockGeo.getAttribute('normal'),sn=new T.Vector3(),baseNormal=new T.Vector3();
  for(let i=0;i<rv.count;i++){sn.fromBufferAttribute(rn,i);baseNormal.fromBufferAttribute(rv,i).normalize();sn.lerp(baseNormal,.55).normalize();rn.setXYZ(i,sn.x,sn.y,sn.z);}
  const rockMat=new T.MeshStandardMaterial({vertexColors:true,color:0xffffff,roughness:.89});
  if(window.SkyCoastArt?.cliff){
   rockMat.map=coastScan('cliff');
   rockMat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec3 mineralTex=texture2D(map,vMapUv).rgb;
    diffuseColor.rgb*=clamp(.88+(dot(mineralTex,vec3(.29,.53,.18))-.34)*2.8,.34,1.42);`);};
  }
  const stones=new T.InstancedMesh(rockGeo,rockMat,lowCost?190:570),palette=[0x798381,0x727975,0x94948a,0x667575,0xa1a296].map(v=>new T.Color(v));
  const cap=stones.count;let rockCount=0;
  for(let group=0;group<48&&rockCount<cap;group++){
    const a=rng()*TAU,ledge=rng(),ridge=group%5===0;
    for(let i=0;i<13&&rockCount<cap;i++){
     const t=a+(rng()-.5)*(.075+ledge*.16),r=shoreShape(t)*(ridge?.64+rng()*.21:.945+rng()*.103);
     const x=515*Math.cos(t)*r,z=344*Math.sin(t)*r,k=.75+Math.pow(rng(),1.24)*(ridge?5.15:5.8),y=groundHeight(x,z);
     if(window.SkyIslandSites?.isClear?.(x,z)||(ridge&&y<17))continue;
     dummy.position.set(x,y+.11*k,z);dummy.rotation.set(rng()*.43,t+ledge+.3*rng(),rng()*.46);
     dummy.scale.set(k*(1.3+ledge*.60),k*(.5+.39*rng()),k*(.84+rng()*.51));
     dummy.updateMatrix();stones.setMatrixAt(rockCount,dummy.matrix);stones.setColorAt(rockCount,palette[Math.floor(rng()*palette.length)]);rockCount++;
    }
  }stones.count=rockCount;registerShoreRocks(stones);scene.add(stones);
}

function coastDepthTexture() {
 const width=512,height=384,bytes=new Uint8Array(width*height*4);
 const lutSize=1024,metres=new Float32Array(lutSize),pocket=new Float32Array(lutSize),exposure=new Float32Array(lutSize);
 const point=a=>{const r=shoreShape(a);return {x:515*Math.cos(a)*r,z:344*Math.sin(a)*r};};
 const sun=coastSun(),horizontal=Math.hypot(sun.x,sun.z)||1,sx=sun.x/horizontal,sz=sun.z/horizontal,tangent=sun.y/horizontal;
 for(let i=0;i<lutSize;i++){
  const a=i/lutSize*TAU,p=point(a),l=point(a-.012),r=point(a+.012);
  const tx=r.x-l.x,tz=r.z-l.z,length=Math.hypot(tx,tz)||1,nx=tz/length,nz=-tx/length;
  metres[i]=Math.max(130,p.x*nx+p.z*nz);
  const left=point(a-.19),right=point(a+.19),bulge=(p.x-(left.x+right.x)*.5)*nx+(p.z-(left.z+right.z)*.5)*nz;
  pocket[i]=clamp(.36+(1-shoreShape(a))*2.75-bulge*.026,.07,.98);
  exposure[i]=clamp(.62+.25*(nx*.51+nz*.86)+bulge*.009,.22,1);
 }
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const x=(i/(width-1)-.5)*1500,z=(j/(height-1)-.5)*1060,a=Math.atan2(z/344,x/515);
  const idx=(Math.round(a/TAU*lutSize)+lutSize)%lutSize,k=(j*width+i)*4,dist=(tide(x,z)-1)*metres[idx];
  bytes[k]=Math.round(clamp((dist+12)/128,0,1)*255);
  bytes[k+1]=Math.round(pocket[idx]*255);bytes[k+3]=Math.round(exposure[idx]*255);
  let shade=0;
  if(dist>-6&&dist<205){
   for(const step of [14,39,78,137,226,345]){
    const rise=groundHeight(x+sx*step,z+sz*step)/step-tangent;
    shade=Math.max(shade,smooth(-.07,.16,rise));
   }
  }
  bytes[k+2]=Math.round(shade*255);
 }
 const texture=new T.DataTexture(bytes,width,height);texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearFilter;texture.needsUpdate=true;return texture;
}

// Several independent spectral bands are baked once. Mip filtering suppresses
// sub-pixel wavelets towards the horizon without making distant water sparkle.
function swellTexture(){
 const size=256,count=size*size,slopeX=new Float32Array(count),slopeZ=new Float32Array(count),crests=new Float32Array(count),rng=randomStream(120407);
 const sc=new Float32Array(size),ss=new Float32Array(size);
 for(let n=0;n<42;n++){
  const angle=.27+(rng()-.5)*2.25,frequency=2+Math.pow(rng(),1.35)*24;
  const kx=Math.round(Math.cos(angle)*frequency),kz=Math.round(Math.sin(angle)*frequency),freq=Math.hypot(kx,kz)||1;
  const phase=rng()*TAU,amp=(.49+.64*rng())/Math.sqrt(2+freq);
  for(let x=0;x<size;x++){const a=TAU*kx*x/size+phase;sc[x]=Math.cos(a);ss[x]=Math.sin(a);}
  for(let z=0;z<size;z++){
   const a=TAU*kz*z/size,c=Math.cos(a),s=Math.sin(a);
   for(let x=0;x<size;x++){
    const k=z*size+x,d=(sc[x]*c-ss[x]*s)*amp;
    slopeX[k]+=d*kx/freq;slopeZ[k]+=d*kz/freq;crests[k]+=(ss[x]*c+sc[x]*s)*amp;
   }
  }
 }
 const data=new Uint8Array(count*4);
 for(let i=0;i<count;i++){
  data[i*4]=Math.round(127.5+117*Math.tanh(slopeX[i]*.56));
  data[i*4+1]=Math.round(127.5+117*Math.tanh(slopeZ[i]*.86));
  data[i*4+2]=Math.round(127.5+117*Math.tanh(crests[i]*.48));data[i*4+3]=255;
 }
 const tx=new T.DataTexture(data,size,size);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.magFilter=T.LinearFilter;tx.anisotropy=8;
 tx.minFilter=T.LinearMipmapLinearFilter;tx.generateMipmaps=true;tx.needsUpdate=true;return tx;
}
function ocean(scene, map,sky) {
 scene.userData.coastSky=sky;
 map.anisotropy=Math.max(map.anisotropy,6);
 const uniforms=Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights),{clock:{value:0},ripples:{value:map},swells:{value:swellTexture()},coastDepth:{value:coastDepthTexture()},skyMap:{value:sky},sunDir:{value:coastSun()},horizonTint:{value:new T.Color(window.SkyLighting?.horizon||'#94acba')}});
 uniforms.stormStrength={value:0};
 uniforms.outerShelf={value:window.SkyLandmarks.shelfTexture(T)};
 const material=new T.ShaderMaterial({uniforms,lights:true,vertexShader:`
 #include <shadowmap_pars_vertex>
 varying vec3 wpos;
 void main(){vec4 world=modelMatrix*vec4(position,1.0);wpos=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*(world+vec4(0.,.12,0.,0.));
 #endif
 }`,
 fragmentShader:`
 precision highp float;
 uniform float clock,stormStrength;uniform sampler2D ripples;uniform sampler2D swells;uniform sampler2D skyMap;uniform sampler2D coastDepth,outerShelf;uniform vec3 sunDir,horizonTint;
 #include <common>
 #include <packing>
 #include <shadowmap_pars_fragment>
 varying vec3 wpos;
 vec2 equi(vec3 d){return vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5);}
 vec2 swivel(vec2 p,vec2 r){return vec2(dot(p,r),r.x*p.y-r.y*p.x);}
 void main(){
   vec2 q=wpos.xz;float d=length(wpos-cameraPosition);vec3 V=normalize(cameraPosition-wpos);float t=clock;
   vec2 pixel=vec2(length(dFdx(q)),length(dFdy(q)));
   float footprint=min(pixel.x,pixel.y)+.20*sqrt(pixel.x*pixel.y);
   vec3 fetch=texture2D(swells,swivel(q,vec2(.86,.51))*.00134+vec2(t*.00015,.371)).rgb*2.-1.;
   vec2 warped=q+18.*fetch.rg;
   vec3 swell=texture2D(swells,warped*.0063+vec2(-t*.0018,.31+t*.0009)).rgb*2.-1.;
   vec3 crossSea=texture2D(swells,swivel(warped,vec2(.75,-.66))*.019+vec2(.18+t*.004,t*.0018)).rgb*2.-1.;
   vec2 capillary=texture2D(ripples,swivel(q+2.*swell.rg,vec2(.55,.835))*.048+vec2(-t*.004,.27+t*.002)).rb*2.-1.;
   float fine=1.-smoothstep(1.6,12.,footprint);
   vec2 slope=fetch.rg*.033+swell.rg*.139+swivel(crossSea.rg,vec2(.75,.66))*.14+
     swivel(capillary,vec2(.55,-.835))*.185*fine;
   slope*=1.+stormStrength*.48;
   vec3 N=normalize(vec3(slope.x,1.,slope.y)),R=reflect(-V,N);R.y=max(.010,R.y);
   vec3 sky=texture2D(skyMap,equi(normalize(R))).rgb;
   float grazing=1.-clamp(dot(V,N),0.,1.),f=.018+.30*pow(grazing,4.7);
   vec3 body=mix(vec3(.0034,.025,.044),vec3(.006,.041,.066),.5+.5*fetch.b);
   body*=.90+.14*swell.b+.10*(dot(N,sunDir)-sunDir.y);
   float shadow=0.,foam=0.,foamLight=0.;
   if(abs(q.x)<748.&&abs(q.y)<528.){
    vec4 map=texture2D(coastDepth,q/vec2(1500.,1060.)+.5);
    float margin=map.r*128.-12.,cove=map.g,span=23.+65.*cove,bed=.5+.5*swell.b;shadow=map.b;
    float shelf=1.-smoothstep(-3.,span,margin+fetch.r*4.);
    vec3 lagoon=mix(vec3(.009,.106,.117),vec3(.058,.329,.273),cove*.72+bed*.28);
    lagoon*=.72+.55*bed+.09*crossSea.b;
    body=mix(body,lagoon,shelf);body*=mix(vec3(1.),vec3(.56,.68,.78),shadow);
    float reef=smoothstep(.31,.76,swell.r*.57+crossSea.b*.42+.35)*(1.-cove*.65)*shelf*smoothstep(0.,10.,margin);
    body=mix(body,vec3(.011,.083,.095),reef*.56);
    float head=3.6+fetch.b*3.+swell.b*2.3+crossSea.r*.8;
    float spread=max(1.1,min(2.6,fwidth(margin)*.72));
    float seam=1.-smoothstep(.8,spread+2.1,abs(margin-head));
    float outer=1.-smoothstep(.35,1.45+spread,abs(margin-(head+8.2+4.*fetch.g+2.*swell.r)));
    float lace=smoothstep(-.53,.55,crossSea.b*.66+swell.g*.29+capillary.y*.47);
    float churn=(1.-smoothstep(-.6,8.7+fetch.r*4.2,margin))*(.16+.52*lace);
    float sets=.27+.73*smoothstep(-.61,.44,swell.r*.70+fetch.g*.49-crossSea.g*.43);
    foam=clamp((seam*(.35+.74*lace)+outer*lace*.54+churn)*sets*(.69+.43*map.a),0.,.89);
    foamLight=.74+.25*(1.-shadow);
   }
   vec3 reflected=mix(sky*vec3(.62,.74,.82),horizonTint*vec3(.42,.61,.72),.42);
   vec2 reef=(q-vec2(35.,1560.))/vec2(462.,318.);
   float lagoon=1.-smoothstep(.36,.76,length(reef)+.04*fetch.b+.025*crossSea.b);
   vec3 sand=mix(vec3(.006,.14,.165),vec3(.035,.37,.30),.50+.23*swell.r+.12*crossSea.b);
   body=mix(body,sand,lagoon);
   float shoreDist=texture2D(outerShelf,q/5120.+.500390625).r*127.5;
   if(shoreDist<121.){
     float shelf=1.-smoothstep(2.,85.,shoreDist+17.*fetch.r+8.*swell.b);
     vec3 floorColor=mix(vec3(.018,.13,.14),vec3(.074,.44,.32),clamp(.48+.38*fetch.b+.25*swell.r,0.,1.));
     body=mix(body,floorColor,shelf*.87);
     float crest=shoreDist+3.2*swell.b+2.7*crossSea.r+1.6*sin(t*.91+fetch.b);
     float spray=clamp(.52+.34*swell.g+.31*crossSea.b+.21*capillary.x,0.,1.);
     foam=(1.-smoothstep(2.,12.,abs(crest-4.)))*spray+
       (1.-smoothstep(.7,4.,abs(crest-16.)))*spray*spray*.68;
     foamLight=.88;
   }
   if(abs(q.x+1370.)<250.&&abs(q.y)<640.){
     float z=q.y+sunDir.z*54./sunDir.y;
     float h=57.-38.*pow(min(abs(z)*.0025,1.),2.5);
     float deckShadow=(1.-smoothstep(10.,19.,abs(q.x+1370.+h*sunDir.x/sunDir.y)))*(1.-smoothstep(310.,412.,abs(z)));
     body*=1.-deckShadow*.43;
   }
   vec3 c=mix(body,reflected,f);
   float alignment=max(0.,dot(reflect(-sunDir,N),V));
   vec2 sunAxis=normalize(sunDir.xz),crossAxis=vec2(-sunAxis.y,sunAxis.x);
   vec2 fetchUV=vec2(dot(warped,crossAxis)*.024,dot(warped,sunAxis)*.0047);
   float facets=texture2D(swells,fetchUV+vec2(.21+t*.0007,t*.0025)).b*2.-1.;
   float glintSet=.12+.88*smoothstep(-.39,.47,facets*.89+crossSea.b*.27+capillary.y*.28);
   float glitter=pow(alignment,224.)*.78*glintSet+pow(alignment,38.)*.036;
   c+=vec3(1.,.61,.27)*glitter*(1.-shadow*.86)*(1.-.9*stormStrength);
   c=mix(c,vec3(.77,.83,.77)*foamLight,foam);
   #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
   if(abs(q.x)<680.&&abs(q.y)<450.){
     float visibility=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
     c*=.60+.40*visibility;
   }
   #endif
   vec3 horizon=texture2D(skyMap,equi(normalize(vec3(-V.x,.003,-V.z)))).rgb;
   float rim=smoothstep(4200.,23500.,d);
   c=mix(c,mix(horizonTint,horizon,.40+.60*rim),rim*.985);
   vec3 cold=vec3(.31,.45,.56)*dot(c,vec3(.22,.66,.12));
   c=mix(c,cold+.025*vec3(.45,.66,.87),stormStrength*.85);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
 }`});
 const mesh=obj(scene,new T.PlaneGeometry(54000,54000),material);mesh.rotation.x=-Math.PI/2;mesh.position.y=-.12;mesh.receiveShadow=true;
 let lastHorizon='';
 mesh.onBeforeRender=()=>{
  const lighting=window.SkyLighting;if(!lighting)return;
  if(lighting.sun)uniforms.sunDir.value.fromArray(lighting.sun).normalize();
  if(lighting.horizon&&lighting.horizon!==lastHorizon){lastHorizon=lighting.horizon;uniforms.horizonTint.value.set(lastHorizon);}
 };
 return {mesh,uniforms};
}


function canvasMap(w,h) {
 const c=document.createElement('canvas');c.width=w;c.height=h;const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;
 return {canvas:c,ctx:c.getContext('2d'),texture:tx};
}
function glowMap() {
 const {ctx,texture}=canvasMap(64,64);const g=ctx.createRadialGradient(32,32,0,32,32,32);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.13,'rgba(255,255,255,.94)');g.addColorStop(.35,'rgba(255,255,255,.48)');g.addColorStop(1,'rgba(255,255,255,0)');
 ctx.fillStyle=g;ctx.fillRect(0,0,64,64);return texture;
}
function createCockpit() {
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.035,9);
 const ambient=new T.HemisphereLight(0xe5edf1,0x566369,2.25),sun=new T.DirectionalLight(0xfbe7c9,2.0);sun.position.set(-2,4,-4);scene.add(ambient,sun);
 const g=new T.Group();
 const coaming=mat(0x27332f,.84,.05),rail=mat(0x495650,.72,.21), black=mat(0x101915,.83,.03),bolt=mat(0x85938c,.57,.45);
 for(const s of [-1,1]) {
  // Canopy sill and the narrow, forward bow; see-through at the sight line.
  const sill=[[1.38,-.52,-.21],[1.17,-.50,-.81],[.94,-.44,-1.43],[.83,-.49,-1.71]];
  for(let i=0;i<sill.length-1;i++){
    const a=sill[i].slice(),b=sill[i+1].slice();a[0]*=s;b[0]*=s;tube(g,rail,a,b,.036,8);a[1]+=.018;b[1]+=.018;tube(g,black,a,b,.018,8);
  }
  const bow=[[.89,-.43,-1.40],[.88,-.05,-1.45],[.82,.24,-1.42],[.68,.47,-1.35],[.47,.62,-1.29],[.23,.706,-1.26],[0,.727,-1.25]];
  for(let i=0;i<bow.length-1;i++){
   const a=bow[i].slice(),b=bow[i+1].slice();a[0]*=s;b[0]*=s;tube(g,rail,a,b,.021,8);
   a[2]+=.012;b[2]+=.012;tube(g,black,a,b,.013,8);
  }
  for(let i=0;i<6;i++){
   const t=i/5;
   const o=obj(g,unitBall,bolt,s*(.89-.095*t),-.29+.52*t,-1.435+.023*t);o.scale.setScalar(.009);
  }
  const plate=box(g,rail,s*1.06,-.62,-1.12,.39,.10,1.21);plate.rotation.y=s*.35;
  for(let i=0;i<3;i++)box(g,black,s*(.86+i*.079),-.489,-1.31,.042,.033,.18);
  // Ejection warning paint inside the lower frame.
  for(let i=0;i<3;i++)box(g,i%2?M.amber:black,s*(.91+i*.047),-.435,-1.40,.033,.026,.066);
 }
 const hood=[[.0,-.297,-1.28],[.36,-.322,-1.28],[.73,-.422,-1.23],[.99,-.514,-1.07]];
 for(const s of [-1,1]){
  for(let i=0;i<hood.length-1;i++){
   const p=hood[i].slice(),q=hood[i+1].slice();p[0]*=s;q[0]*=s;
   tube(g,coaming,p,q,.048,8);
   const back1=p.slice(),back2=q.slice();back1[2]-=.44;back2[2]-=.44;back1[1]-=.12;back2[1]-=.12;
   const o=triangles(g,coaming,[p,q,back1,back2],[0,1,2,2,1,3]);o.material.side=T.DoubleSide;
  }
 }
 const dashboard=box(g,black,0,-.71,-1.31,2.15,.71,.13);dashboard.rotation.x=.11;
 const baked=bake(g);scene.add(baked);
 // Display artwork is redrawn only while flying in cockpit view.
 const screen=canvasMap(960,220);
 const screenObj=obj(scene,new T.PlaneGeometry(1.78,.408),new T.MeshBasicMaterial({map:screen.texture,toneMapped:false}),0,-.575,-1.219);screenObj.rotation.x=.10;
 let lastPaint=-1;
 function paint(p,time) {
  if(time-lastPaint<.11)return;lastPaint=time;
  const ctx=screen.ctx,w=960,h=220;
  ctx.fillStyle='#202a27';ctx.fillRect(0,0,w,h);
  const blue='#9fcbc0',green='#b6d99d';
  const text=(s,x,y,size=13,c=blue)=>{ctx.fillStyle=c;ctx.font='bold '+size+'px Consolas, monospace';ctx.textAlign='center';ctx.fillText(s,x,y);};
  const bezel=(x,y,ww,hh)=>{ctx.fillStyle='#0d1413';ctx.fillRect(x,y,ww,hh);ctx.strokeStyle='#53605a';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,ww-2,hh-2);
    for(const xx of [x+7,x+ww-7])for(const yy of [y+7,y+hh-7]){ctx.fillStyle='#65716b';ctx.beginPath();ctx.arc(xx,yy,2,0,TAU);ctx.fill();}};
  const dial=(x,y,r,f,label,val)=>{
   ctx.fillStyle='#0c1613';ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.strokeStyle='#6c7c71';ctx.lineWidth=3;ctx.stroke();
   for(let i=0;i<=24;i++){let a=-Math.PI*1.29+i/24*Math.PI*1.58;ctx.strokeStyle=i>20?'#ddb36d':'#9fb6a4';ctx.lineWidth=i%3?1:2;ctx.beginPath();ctx.moveTo(x+Math.cos(a)*(r-4),y+Math.sin(a)*(r-4));ctx.lineTo(x+Math.cos(a)*(r-(i%3?8:12)),y+Math.sin(a)*(r-(i%3?8:12)));ctx.stroke();}
   const a=-Math.PI*1.29+f*Math.PI*1.58;ctx.strokeStyle='#d9ddd0';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*r*.67,y+Math.sin(a)*r*.67);ctx.stroke();
   text(label,x,y+r*.42,11);text(val,x,y+r*.73,12);
  };
  bezel(10,18,178,158);text('ENGINE',98,42,16);text('N1',61,77);text('THR',133,77);
  let th=clamp(Number.isFinite(p.throttle)?p.throttle:(p.speed||90)/170,0,1);
  if(th>1)th/=100;
  dial(61,117,32,th,'','');dial(134,117,32,clamp(th*.91+.07,0,1),'','');
  text(p.braking?'AIR BRAKE':'THR '+Math.round(th*100)+'%',98,164,12,p.braking?'#e8b565':green);
  bezel(199,21,147,166);dial(271,99,59,clamp((p.speed||0)/210,0,1),'KM/H',Math.round((p.speed||0)*3.6));
  bezel(356,4,247,190);ctx.save();ctx.beginPath();ctx.rect(376,26,208,136);ctx.clip();ctx.translate(480,95+(p.pitch||0)*100);ctx.rotate(-(p.roll||0));ctx.fillStyle='#496d76';ctx.fillRect(-250,-250,500,250);ctx.fillStyle='#816d50';ctx.fillRect(-250,0,500,250);
  ctx.strokeStyle='#c3d2c3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-220,0);ctx.lineTo(220,0);ctx.stroke();
  for(let i=-3;i<=3;i++)if(i){ctx.beginPath();ctx.moveTo(-20,i*15);ctx.lineTo(20,i*15);ctx.stroke();}
  ctx.restore();ctx.strokeStyle='#eac068';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(446,93);ctx.lineTo(467,93);ctx.lineTo(472,100);ctx.moveTo(513,93);ctx.lineTo(492,93);ctx.lineTo(487,100);ctx.stroke();text('ATT',481,182,13);
  bezel(614,21,145,166);dial(686,99,58,clamp(p.y/420,0,1),'ALT',Math.round(p.y||0));
  bezel(770,18,181,158);text('FLT CONTROL',860,46,15);text('HDG',810,77,12);text((Math.round(((p.yaw||0)*180/Math.PI+3600)%360)+'').padStart(3,'0'),881,83,24,green);
  text('SYS',811,119,12);text(p.hp<30?'CHECK':'READY',878,121,18,p.hp<30?'#ee9957':green);
  for(let i=0;i<12;i++){ctx.fillStyle=i<Math.ceil((p.hp||0)/100*12)?'#95b9a1':'#36423a';ctx.fillRect(791+i*11,140,8,5);}
  screen.texture.needsUpdate=true;
 }
 return {scene,camera,paint};
}
function deploymentModel(kind,count) {
 const g=new T.Group();
 for(let i=0;i<Math.min(5,count);i++){
  const x=-7+(i%3)*3.2,z=3+Math.floor(i/3)*3.5;
  if(kind==='infantry'){
   const s=squadModel();s.position.set(x,0,z);g.add(s);
  }else if(kind==='guard'){
   box(g,M.olive,x,.69,z,2.26,1.31,3.20);box(g,M.vest,x,1.6,z-.13,1.68,.65,1.64);
   tube(g,M.ink,[x,1.9,z-.5],[x,3.25,z-2.31],.16);
   for(let j=0;j<3;j++)for(const sign of [-1,1]){const wheel=cyl(g,M.rubber,x+sign*1.07,.55,z-1+j,.42,.42,.27,8);wheel.rotation.z=Math.PI/2;}
  }else{
   box(g,M.vest,x,.79,z,2.35,1.33,3.51);box(g,M.urban,x,1.65,z-.83,2.13,.94,1.49);
   box(g,M.white,x,1.8,z+.6,1.20,.04,.86);box(g,M.red,x,1.84,z+.6,.31,.03,.71);box(g,M.red,x,1.84,z+.6,.9,.03,.25);
  }
 }return bake(g);
}
function project3(camera,w,h,x,y,z) {
 const v=new T.Vector3(x,y,z).project(camera);
 return {x:(v.x*.5+.5)*w,y:(.5-v.y*.5)*h,visible:v.z>=-1&&v.z<1&&Math.abs(v.x)<=1&&Math.abs(v.y)<=1,depth:v.z};
}


function convoy() {
 const holder=new T.Group(),v=vessel(false);v.scale.set(1.55,1.20,1.52);holder.add(v);
 for(const s of [-1,1])box(holder,M.cyan,s*6.68,1.50,1,.19,.63,13);
 for(let i=0;i<4;i++){
  const x=i%2?2.1:-2.1,z=-6.1+Math.floor(i/2)*5.1;
  box(holder,i%2?M.cyan:M.white,x,3.16,z,3.6,2.26,4.44);
  for(let l=-1;l<=1;l++)box(holder,M.panel,x+l,4.32,z,.10,.08,4.45);
 }
 return bake(holder);
}
function wakeTexture(){
 const {ctx,texture}=canvasMap(128,256),rand=randomStream(881);
 for(let i=0;i<2100;i++){
  let t=rand(),sg=rand()<.5?-1:1;
  let width=3+Math.pow(t,.81)*50;
  let x=64+sg*width+(rand()-.5)*(5+17*t),y=t*255;
  ctx.fillStyle='rgba(209,239,231,'+((1-t)*.096)+')';ctx.beginPath();ctx.ellipse(x,y,1+rand()*5,1+rand()*3,0,0,TAU);ctx.fill();
 }
 return texture;
}
// The same stylized airframe accessory is used on the rack and in free flight.
function arcadeRoundGeometry() {
 const g=new T.Group();
 body(g,M.white,[[-2.32,.025,0,.025],[-1.71,.19,0,.19],[-1.30,.25,0,.25],[1.40,.25,0,.25],[1.85,.19,0,.19]],0,10);
 body(g,M.trim,[[-2.34,.025,0,.025],[-1.89,.15,0,.15]],0,10);
 body(g,M.amber,[[-.95,.254,0,.254],[-.74,.254,0,.254]],0,10);
 body(g,M.steel,[[1.45,.258,0,.258],[1.89,.20,0,.20]],0,10);
 for(let i=0;i<4;i++){
  const fin=new T.Group();
  foil(fin,M.panel,[[.18,.033,.52],[.23,.033,.43],[.91,.033,1.23],[.82,.033,1.69],[.18,.033,1.52]],.066);
  foil(fin,M.white,[[.18,.03,-.51],[.22,.03,-.57],[.44,.03,-.08],[.20,.03,.07]],.06);
  fin.rotation.z=i*Math.PI/2+Math.PI/4;g.add(fin);
 }
 const geom=new T.BufferGeometry(),pos=[],norm=[],color=[];
 const pieces=bake(g);
 for(const part of pieces.children){
  const p=part.geometry.getAttribute('position'),n=part.geometry.getAttribute('normal'),c=part.material.color;
  for(let i=0;i<p.count;i++){pos.push(p.getX(i),p.getY(i),p.getZ(i));norm.push(n.getX(i),n.getY(i),n.getZ(i));color.push(c.r,c.g,c.b);}
  part.geometry.dispose();
 }
 geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));geom.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
 geom.setAttribute('color',new T.Float32BufferAttribute(color,3));return geom;
}
function vapourMap() {
 const {ctx,texture}=canvasMap(96,96),r=randomStream(967);
 for(let j=0;j<53;j++){
  const a=r()*TAU,d=Math.sqrt(r())*26,x=48+Math.cos(a)*d,y=48+Math.sin(a)*d,sz=10+14*r(),gr=ctx.createRadialGradient(x-sz*.13,y-sz*.23,0,x,y,sz);
  gr.addColorStop(0,'rgba(255,255,255,.48)');gr.addColorStop(.46,'rgba(237,241,242,.26)');gr.addColorStop(1,'rgba(181,189,194,0)');
  ctx.fillStyle=gr;ctx.fillRect(x-sz,y-sz,sz*2,sz*2);
 }return texture;
}
function fxBatch(scene,name,geo,material,capacity,opacityEnabled=false) {
 const mesh=new T.InstancedMesh(geo,material,capacity);mesh.name=name;mesh.frustumCulled=false;mesh.count=0;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.setColorAt(0,new T.Color(0xffffff));mesh.instanceColor.setUsage(T.DynamicDrawUsage);
 let alpha=null;
 if(opacityEnabled){
  alpha=new T.InstancedBufferAttribute(new Float32Array(capacity),1);
  alpha.setUsage(T.DynamicDrawUsage);geo.setAttribute('opacityInstance',alpha);
 }
 scene.add(mesh);const color=new T.Color();
 return {mesh,reset(){mesh.count=0;},
  add(dummy,hex,opacity=1){
   const i=mesh.count;if(i>=capacity)return;dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(hex));if(alpha)alpha.setX(i,opacity);mesh.count=i+1;
  },
  flush(){mesh.visible=mesh.count>0;if(!mesh.visible)return;
   mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);mesh.instanceMatrix.needsUpdate=true;
   mesh.instanceColor.clearUpdateRanges();mesh.instanceColor.addUpdateRange(0,mesh.count*3);mesh.instanceColor.needsUpdate=true;
   if(alpha){alpha.clearUpdateRanges();alpha.addUpdateRange(0,mesh.count);alpha.needsUpdate=true;}
  }};
}
function fxMaterial(texture,additive=false) {
 return new T.ShaderMaterial({uniforms:{fxMap:{value:texture}},transparent:true,depthWrite:false,
  blending:additive?T.AdditiveBlending:T.NormalBlending,side:T.DoubleSide,
  vertexShader:`attribute float opacityInstance;varying vec2 vuv;varying vec3 tint;varying float fade;
   void main(){vuv=uv;tint=instanceColor;fade=opacityInstance;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D fxMap;varying vec2 vuv;varying vec3 tint;varying float fade;
   void main(){vec4 tex=texture2D(fxMap,vuv);gl_FragColor=vec4(tex.rgb*tint,tex.a*fade);
   #include <colorspace_fragment>
   }`});
}
// Fixed rings store missile exhaust in world space. Dropped projectiles leave their old trails to disperse.
function exhaustTrails(scene) {
 const count=12,capacity=200,spacing=5.5,lifetime=2.05,tracks=[];
 for(let i=0;i<count;i++)tracks.push({id:null,points:new Float32Array(capacity*4),head:0,length:0,seen:false,lx:0,ly:0,lz:0,lastTime:0,ignitionTime:0,remaining:spacing,seed:0});
 const maxVertices=count*(capacity+1)*2;
 const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(maxVertices*3),3),edge=new T.BufferAttribute(new Float32Array(maxVertices*4),4),ix=new T.BufferAttribute(new Uint16Array(count*capacity*6),1);
 for(const attr of [pos,edge,ix])attr.setUsage(T.DynamicDrawUsage);
 geo.setAttribute('position',pos);geo.setAttribute('trailData',edge);geo.setIndex(ix);geo.setDrawRange(0,0);
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:`
  attribute vec4 trailData;varying vec4 data;void main(){data=trailData;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec4 data;void main(){
  float side=abs(data.x),age=clamp(data.y,0.,1.);
  float eddy=sin(data.z*.63+data.x*4.)*.095+sin(data.z*.27-age*4.)*.083;
  float skirt=1.-smoothstep(.07,1.,side+eddy);float body=skirt*skirt;
  float textureDensity=.73+.27*sin(data.z*.57+data.x*2.3+sin(data.z*.17));
  float density=(.56-.19*age)*(1.-smoothstep(.30,1.,age))*textureDensity*data.w;
  vec3 c=mix(vec3(.66,.70,.68),vec3(.39,.46,.50),age);
  gl_FragColor=vec4(c,body*density);
  #include <colorspace_fragment>
 }`});
 const mesh=obj(scene,geo,mat);mesh.name='exhaust-trails';mesh.frustumCulled=false;mesh.renderOrder=2;
 const here=new T.Vector3(),prev=new T.Vector3(),tangent=new T.Vector3(),side=new T.Vector3(),ray=new T.Vector3();
 function point(t,x,y,z,at) {
  const a=t.head*4;t.points[a]=x;t.points[a+1]=y;t.points[a+2]=z;t.points[a+3]=at;t.head=(t.head+1)%capacity;t.length=Math.min(capacity,t.length+1);
 }
 function clear(t){t.id=null;t.length=0;t.head=0;t.remaining=spacing;t.seen=false;}
 function choose(id,now){
  let free=null;for(const t of tracks){if(t.id===id)return t;if(t.id===null||(!t.seen&&now-t.lastTime>lifetime))free=t;}
  if(!free)return null;clear(free);free.id=id;free.seed=typeof id==='number'?id*.73:2.42;return free;
 }
 function extend(t,x,y,z,now){
  const dx=x-t.lx,dy=y-t.ly,dz=z-t.lz,dist=Math.hypot(dx,dy,dz);
  if(dist>200){t.head=0;t.length=0;t.remaining=spacing;point(t,x,y,z,now);}
  else if(dist>.00001){
   let step=t.remaining;
   for(;step<=dist;step+=spacing){const f=step/dist;point(t,t.lx+dx*f,t.ly+dy*f,t.lz+dz*f,mix(t.lastTime,now,f));}
   t.remaining=step-dist;
  }t.lx=x;t.ly=y;t.lz=z;t.lastTime=now;
 }
 function update(q,now,age,ignition,dir) {
  if(age<ignition)return;
  const x=q.x-dir.x*1.92,y=q.y-dir.y*1.92,z=q.z-dir.z*1.92,t=choose(q.id,now);if(!t)return;
  if(!t.length){
   // Reconstruct the first bright segment when one frame spans release and ignition.
   const useOrigin=age<.45&&Number.isFinite(q.originX),fraction=clamp(ignition/Math.max(.001,age),0,1);
   t.lx=useOrigin?mix(q.originX,x,fraction):x;t.ly=useOrigin?mix(q.originY,y,fraction):y;t.lz=useOrigin?mix(q.originZ,z,fraction):z;
   t.ignitionTime=now-Math.max(0,age-ignition);t.lastTime=useOrigin?t.ignitionTime:now;point(t,t.lx,t.ly,t.lz,t.lastTime);
  }
  extend(t,x,y,z,now);t.seen=true;
 }
 function end(id,x,y,z,now){
  if(id==null)return;
  for(const t of tracks)if(t.id===id&&!t.seen&&t.length&&now-t.lastTime<.19){
   // End a live plume once at its reported hit, without painting repeat segments for a lingering cue.
   if(Math.hypot(x-t.lx,y-t.ly,z-t.lz)>.15){extend(t,x,y,z,now);point(t,x,y,z,now);}
   break;
  }
 }
 function draw(camera,now,drawPuff){
  let v=0,j=0;const indices=ix.array;
  for(const t of tracks){
   if(t.id===null)continue;
   if(now-t.lastTime>lifetime){clear(t);continue;}
   const start=(t.head-t.length+capacity)%capacity,n=t.length+(t.seen?1:0);let prior=-1;
   for(let k=0;k<n;k++){
    const a=((start+k)%capacity)*4,tip=k===t.length;const born=tip?t.lastTime:t.points[a+3],age=clamp((now-born)/lifetime,0,1);
    if(age>=1)continue;
    const wx=tip?t.lx:t.points[a],wy=tip?t.ly:t.points[a+1],wz=tip?t.lz:t.points[a+2];
    const whirl=born*7+t.seed;
    const drift=2.6*age+1.5*age*age;
    here.set(wx+age*age*2.4+drift*Math.sin(whirl*1.72)*.74,wy+age*age*2.3+drift*Math.sin(whirl*1.10)*.47,wz+drift*Math.cos(whirl*.97)*.66);
    if(!tip&&((start+k)%capacity)%4===0&&age>.08)drawPuff(here,age,whirl);
    if(prior>=0&&here.distanceToSquared(prev)<.004)continue;
    if(prior>=0)tangent.subVectors(here,prev);
    else if(k+1<n){const b=((start+k+1)%capacity)*4;if(k+1===t.length)tangent.set(t.lx-wx,t.ly-wy,t.lz-wz);else tangent.set(t.points[b]-wx,t.points[b+1]-wy,t.points[b+2]-wz);}
    else continue;
    ray.subVectors(camera.position,here);side.crossVectors(tangent,ray);
    if(side.lengthSq()<.000001)side.setFromMatrixColumn(camera.matrixWorld,0);else side.normalize();
    const width=(.24+age*3.75+age*age*1.75)*(.86+.18*Math.sin(whirl*2.87)+.13*Math.sin(whirl*.73));side.multiplyScalar(width);
    pos.setXYZ(v,here.x-side.x,here.y-side.y,here.z-side.z);pos.setXYZ(v+1,here.x+side.x,here.y+side.y,here.z+side.z);
    const emergence=.04+.96*smooth(0,.105,born-t.ignitionTime);
    edge.setXYZW(v,-1,age,born*51+t.seed,emergence);edge.setXYZW(v+1,1,age,born*51+t.seed,emergence);
    if(prior>=0){indices[j++]=prior;indices[j++]=prior+1;indices[j++]=v;indices[j++]=prior+1;indices[j++]=v+1;indices[j++]=v;}
    prev.copy(here);prior=v;v+=2;
   }
  }
  geo.setDrawRange(0,j);mesh.visible=j>0;
  if(j){for(const att of [pos,edge]){att.clearUpdateRanges();att.addUpdateRange(0,v*att.itemSize);att.needsUpdate=true;}ix.clearUpdateRanges();ix.addUpdateRange(0,j);ix.needsUpdate=true;}
 }
 return {reset(){tracks.forEach(clear);geo.setDrawRange(0,0);},begin(){for(const t of tracks)t.seen=false;},update,end,draw};
}

function armamentFX(scene,model,camera,glow) {
 const roundGeo=arcadeRoundGeometry(),roundMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.35});
 const racks=[-1,1].map(side=>{const o=obj(model,roundGeo,roundMat,4.22*side,-.77,-.5);o.name=side<0?'port-rack-round':'starboard-rack-round';return o;});
 const rounds=fxBatch(scene,'arcade-rounds',roundGeo,roundMat,16);
 const streakGeo=new T.LatheGeometry([new T.Vector2(.01,-.50),new T.Vector2(.44,-.36),new T.Vector2(.50,-.18),new T.Vector2(.30,.23),new T.Vector2(.02,.50)],7);
 streakGeo.rotateX(Math.PI/2);
 const streaks=fxBatch(scene,'ordnance-streaks',streakGeo,new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),256);
 const heatMaterial=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.43,depthWrite:false,blending:T.NormalBlending,toneMapped:false});
 const plumes=fxBatch(scene,'burner-plumes',streakGeo,heatMaterial,88);
 const glints=fxBatch(scene,'ordnance-glints',new T.PlaneGeometry(1,1),fxMaterial(glow,true),192,true);
 const vapour=fxBatch(scene,'impact-vapour',new T.PlaneGeometry(1,1),fxMaterial(vapourMap()),192,true);
 vapour.mesh.renderOrder=3;glints.mesh.renderOrder=4;plumes.mesh.renderOrder=3;
 const batches=[rounds,streaks,plumes,glints,vapour],trails=exhaustTrails(scene),released=[-100,-100];
 const dummy=new T.Object3D(),euler=new T.Euler(0,0,0,'YXZ'),axis=new T.Vector3(0,0,-1),upZ=new T.Vector3(0,0,1),spin=new T.Quaternion();
 const dir=new T.Vector3(),orientation=new T.Quaternion(),start=new T.Vector3(),velocity=new T.Vector3(),offset=new T.Vector3();
 let previousState=null,previousPlayer=null,previousPhase=-1,lastTime=-1;
 function orient(yaw,pitch){orientation.setFromEuler(euler.set(pitch||0,-(yaw||0),0,'YXZ'));dir.copy(axis).applyQuaternion(orientation);}
 function place(x,y,z,quat,w,h,l){
  dummy.position.set(x,y,z);dummy.quaternion.copy(quat);dummy.scale.set(w,h,l);
 }
 function light(batch,x,y,z,w,h,hex,alpha,angle=0) {
  place(x,y,z,camera.quaternion,w,h,1);
  if(angle)dummy.quaternion.multiply(spin.setFromAxisAngle(upZ,angle));
  batch.add(dummy,hex,alpha);
 }
 function streak(batch,x,y,z,thickness,length,hex) {
  place(x,y,z,orientation,thickness,thickness,length);batch.add(dummy,hex);
 }
 function at(x,y,z,d){return offset.set(x+dir.x*d,y+dir.y*d,z+dir.z*d);}
 function drawMissile(q,now){
  const age=Number.isFinite(q.age)?q.age:Math.max(0,5.8-(q.life||5.8));
  const ignition=Number.isFinite(q.igniteAt)?q.igniteAt:.15,side=q.launchSide||0;
  if(side&&(!q.weaponOwner||q.weaponOwner==='player'))released[side<0?0:1]=Math.max(released[side<0?0:1],now-age);
  orient(q.yaw,q.pitch);orientation.multiply(spin.setFromAxisAngle(upZ,(q.roll||0)*(1-smooth(0,.36,age))));
  place(q.x,q.y,q.z,orientation,1,1,1);rounds.add(dummy,0xffffff);
  if(age<ignition)return;
  const ease=smooth(0,.10,age-ignition),flicker=.84+.16*Math.sin(age*99),length=(2.4+3.6*ease)*flicker;
  let a=at(q.x,q.y,q.z,-1.82-length*.42);
  streak(plumes,a.x,a.y,a.z,.35+.13*ease,length,0xfe9d47);
  a=at(q.x,q.y,q.z,-1.82-length*.23);
  streak(streaks,a.x,a.y,a.z,.145+.096*ease,length*.46,0xffc17a);
  a=at(q.x,q.y,q.z,-1.94);const range=a.distanceTo(camera.position),diameter=.72+Math.min(1.0,range*.0024);
  light(glints,a.x,a.y,a.z,diameter,diameter,0xfd963f,.24+.13*ease);
  trails.update(q,now,age,ignition,dir);
 }
 function projectile(q,now){
  if(q.kind==='missile'){drawMissile(q,now);return;}
  const gun=q.kind==='gun',ally=q.kind==='friendly'||q.kind==='guard';
  orient(q.yaw,q.pitch);const range=Math.hypot(q.x-camera.position.x,q.y-camera.position.y,q.z-camera.position.z);
  const age=Math.max(.001,Number.isFinite(q.age)?q.age:.08);
  const length=Math.min(gun?11:8,Math.max(.52,age*(q.speed||300)*(gun?.65:.78)));
  const width=gun?(.043+Math.min(.37,range*.00077)):(.24+Math.min(.32,range*.00065));
  const c=at(q.x,q.y,q.z,-length*.46);
  streak(streaks,c.x,c.y,c.z,width,length,gun?0xfff2c6:ally?0x97fff0:0xff906a);
  if(gun||range<280){streak(plumes,c.x,c.y,c.z,width*(gun?1.82:2.6),length*.92,gun?0xd5985b:ally?0x4badb2:0xd75331);}
  // A small head becomes visible for a frame even when a tracer runs almost along the eye ray.
  const head=width*(gun?2.1:3.2);
  light(glints,q.x,q.y,q.z,head,head,gun?0xffe9ad:ally?0xa7ffe5:0xff9769,.70);
 }
 function muzzle(e,life){
  orient(e.yaw,e.pitch);
  // A short taper grows from the reported muzzle. Nearby faint light reaches past the canopy sill.
  const f=1-life,len=2.15+3.1*Math.sin(f*Math.PI);
  let c=at(e.x,e.y,e.z,len*.43);streak(plumes,c.x,c.y,c.z,.38*life+.105,len,0xffbd70);
  c=at(e.x,e.y,e.z,len*.32);streak(streaks,c.x,c.y,c.z,.14*life+.033,len*.61,0xffe7a3);
  c=at(e.x,e.y,e.z,len*.70);light(glints,c.x,c.y,c.z,.60+.95*life,.60+.95*life,0xffbc60,.45*life);
 }
 function contact(e,f,scale,comfort){
  const splash=e.kind==='splash',dust=e.kind==='dust',imp=e.kind==='missileImpact',explosion=e.kind==='explosion',soft=e.kind==='repair'||e.kind==='flare'||e.kind==='evade';
  const large=imp||explosion,seed=(typeof e.id==='number'?e.id:0)*.613,life=1-f;
  const factor=scale*(large?1:.53),w=(large?8.5:3.0)*scale,flash=life*life;
  if(!splash&&!dust){
   const hue=soft?0xb0f4e9:large?0xffb45d:0xffd299;
   let primary=w+f*w*1.65;
   if(comfort){
    const distance=Math.hypot(camera.position.x-e.x,camera.position.y-e.y,camera.position.z-e.z);
    primary=Math.min(primary,Math.max(.03,distance*.16));
   }
   light(glints,e.x,e.y,e.z,primary,primary,hue,flash*(comfort?.38:.95));
   if(large){
    const core=primary*.55;light(glints,e.x,e.y+.25,e.z,core,core,0xffffdd,clamp(1-f*3,0,1)*(comfort?.38:1));
   }
  }
  if(soft)return;
  const n=large?12:splash?8:dust?5:4;
  for(let i=0;i<n;i++){
   const a=seed+i*2.3999,ru=.46+.54*Math.abs(Math.sin(seed+i*3.37)),r=f*(large?12:5)*factor*ru;
   const rise=(splash?(3+13*ru):large?(3+7*ru):1.4+4*ru)*factor*f;
   start.set(e.x+Math.cos(a)*r,e.y+rise-(splash?5.1:2.8)*f*f*factor,e.z+Math.sin(a)*r);
   if(splash||dust||large){
    const size=(large?(3.2+9.4*f):splash?(1.1+4.1*f):2.5+6*f)*scale*(.65+.52*ru);
    light(vapour,start.x,start.y,start.z,size,splash?size*(1.23+ru):size,splash?0xe5f6f3:dust?0xc0ae87:0x778387,
      (large?(.45+.21*ru):(.66+.14*ru))*life*smooth(0,.10,f),a);
   }
   if(!dust&&f<.72){
    velocity.set(Math.cos(a)*ru,.32+ru*1.08,Math.sin(a)*ru).normalize();
    orientation.setFromUnitVectors(axis,velocity);
    const thick=(splash?.13:.14)*factor*(.32+life),len=(splash?1.85:2.65)*factor*(.25+life);
    streak(streaks,start.x,start.y,start.z,thick,len,splash?0xd3f1f2:0xffbd6f);
   }
  }
 }
 function update(state,visualTime){
  const now=Number.isFinite(state.elapsed)?state.elapsed:visualTime,mode=state.mode;
  if(previousState!==state||previousPlayer!==state.player||previousPhase!==state.phase||now<lastTime-.001||mode==='menu'){
   trails.reset();released[0]=released[1]=-100;
  }
  previousState=state;previousPlayer=state.player;previousPhase=state.phase;lastTime=now;
  for(const b of batches)b.reset();
  trails.begin();
  if(mode!=='menu'){
   const rounds=state.projectiles||[];
   for(let i=Math.max(0,rounds.length-152);i<rounds.length;i++)projectile(rounds[i],now);
   const events=state.effects||[];
   for(let i=Math.max(0,events.length-62);i<events.length;i++){
    const e=events[i],life=clamp(e.life/Math.max(.001,e.maxLife||1),0,1),f=1-life;if(life<=0)continue;
    if(e.kind==='muzzle'){muzzle(e,life);continue;}
    if(e.kind==='launch'){
     if(e.side)released[e.side<0?0:1]=Math.max(released[e.side<0?0:1],now-(e.maxLife-e.life));
     // Cold separation leaves only a faint wisp at the pylon before the motor lights.
     const size=.40+f*1.36;light(vapour,e.x,e.y+.18*f,e.z,size,size,0xbac5c3,.15*life);continue;
    }
    if(e.projectileId!=null)trails.end(e.projectileId,e.x,e.y,e.z,now);
    contact(e,f,clamp(e.size||1,.25,3.2),state.comfortMode!==false);
   }
  }
  const p=state.player||{},ammo=state.race?0:(p.missiles??2);
  for(let i=0;i<racks.length;i++)racks[i].visible=mode==='menu'?!state.inspectCamera:(ammo>0&&(ammo>1||!p.nextMissileSide||p.nextMissileSide===(i?1:-1))&&now-released[i]>.78);
  trails.draw(camera,now,drawTrailPuff);for(const b of batches)b.flush();
 }
 function drawTrailPuff(point,age,eddy){
  const size=(1.12+age*5.4)*(.85+.17*Math.sin(eddy));
  light(vapour,point.x+age*Math.sin(eddy)*.8,point.y+.49*age,point.z+age*Math.cos(eddy)*.7,size,size*.84,0xc3d0cf,(1-age)*.31*smooth(.08,.41,age),eddy);
 }
 return {update};
}

// Occupied local columns are built from opaque triangles, so the empty space
// beyond a swept wing or either side of a ship's mast remains traversable.
function movingCameraHull(base) {
 const triangles=[],bounds=new T.Box3(),inverse=new T.Matrix4(),matrix=new T.Matrix4();
 base.updateWorldMatrix(true,true);inverse.copy(base.matrixWorld).invert();
 base.traverse(mesh=>{
  if(!mesh.isMesh||mesh.material.transparent)return;
  const geo=mesh.geometry,pos=geo.getAttribute('position'),idx=geo.index;if(!pos)return;
  matrix.multiplyMatrices(inverse,mesh.matrixWorld);
  for(let i=0,n=idx?idx.count:pos.count;i<n;i+=3){
   const tri=new T.Triangle();tri.a.fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(matrix);
   tri.b.fromBufferAttribute(pos,idx?idx.getX(i+1):i+1).applyMatrix4(matrix);
   tri.c.fromBufferAttribute(pos,idx?idx.getX(i+2):i+2).applyMatrix4(matrix);
   bounds.expandByPoint(tri.a);bounds.expandByPoint(tri.b);bounds.expandByPoint(tri.c);triangles.push(tri);
  }
 });
 if(bounds.isEmpty())return null;
 const step=.90,orgX=Math.floor(bounds.min.x/step)*step,orgZ=Math.floor(bounds.min.z/step)*step;
 const nx=Math.floor((bounds.max.x-orgX)/step)+1,nz=Math.floor((bounds.max.z-orgZ)/step)+1;
 const low=new Float32Array(nx*nz).fill(Infinity),high=new Float32Array(nx*nz).fill(-Infinity),voxel=new T.Box3();
 for(const tri of triangles){
  const {a,b,c}=tri,x0=Math.floor((Math.min(a.x,b.x,c.x)-orgX)/step),x1=Math.floor((Math.max(a.x,b.x,c.x)-orgX)/step);
  const z0=Math.floor((Math.min(a.z,b.z,c.z)-orgZ)/step),z1=Math.floor((Math.max(a.z,b.z,c.z)-orgZ)/step);
  const y0=Math.floor(Math.min(a.y,b.y,c.y)/step),y1=Math.floor(Math.max(a.y,b.y,c.y)/step);
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){
   voxel.min.set(orgX+x*step,y*step,orgZ+z*step);voxel.max.copy(voxel.min).addScalar(step);
   if(!voxel.intersectsTriangle(tri))continue;
   const k=z*nx+x;low[k]=Math.min(low[k],Math.max(voxel.min.y,Math.min(a.y,b.y,c.y)));
   high[k]=Math.max(high[k],Math.min(voxel.max.y,Math.max(a.y,b.y,c.y)));
  }
 }
 const boundingRadius=Math.hypot(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x)),Math.max(Math.abs(bounds.min.y),Math.abs(bounds.max.y)),Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z)))+step;
 return {low,high,nx,nz,step,orgX,orgZ,bounds,radius:boundingRadius};
}
function localColumnHit(a,b,x0,x1,y0,y1,z0,z1,pad) {
 let near=0,far=1;
 // Three slab intervals, including a stationary eye already inside a hull.
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
 if(Math.abs(dx)<1e-8){if(a.x<x0-pad||a.x>x1+pad)return null;}
 else{const p=(x0-pad-a.x)/dx,q=(x1+pad-a.x)/dx;near=Math.max(near,Math.min(p,q));far=Math.min(far,Math.max(p,q));}
 if(Math.abs(dy)<1e-8){if(a.y<y0-pad||a.y>y1+pad)return null;}
 else{const p=(y0-pad-a.y)/dy,q=(y1+pad-a.y)/dy;near=Math.max(near,Math.min(p,q));far=Math.min(far,Math.max(p,q));}
 if(Math.abs(dz)<1e-8){if(a.z<z0-pad||a.z>z1+pad)return null;}
 else{const p=(z0-pad-a.z)/dz,q=(z1+pad-a.z)/dz;near=Math.max(near,Math.min(p,q));far=Math.min(far,Math.max(p,q));}
 return near<=far?near:null;
}
function cameraClearance(camera,contacts) {
 const start=new T.Vector3(),sample=new T.Vector3(),raised=new T.Vector3(),better=new T.Vector3();
 const limited=new T.Vector3(),slide=new T.Vector3(),slid=new T.Vector3(),localStart=new T.Vector3(),localEnd=new T.Vector3(),nearest=new T.Vector3(),delta=new T.Vector3();
 const collision=window.SkyCollision;
 function trace(a,b,pad){
  let first=collision?.sweep(a,b,pad)??null;
  if(first===0)return 0;
  delta.subVectors(b,a);const d2=delta.lengthSq();
  for(const slot of contacts.values()){
   const shape=slot.cameraHull;if(!shape)continue;
   const t=d2?clamp(nearest.subVectors(slot.g.position,a).dot(delta)/d2,0,1):0;
   nearest.copy(a).addScaledVector(delta,t);
   if(nearest.distanceToSquared(slot.g.position)>(slot.worldRadius+pad)**2)continue;
   const p=pad*slot.inverseScale;
   localStart.copy(a).applyMatrix4(slot.toLocal);localEnd.copy(b).applyMatrix4(slot.toLocal);
   const {bounds,step,nx,nz,orgX,orgZ}=shape;
   const broad=localColumnHit(localStart,localEnd,bounds.min.x,bounds.max.x,bounds.min.y,bounds.max.y,bounds.min.z,bounds.max.z,p);
   if(broad===null||(first!==null&&broad>=first))continue;
   const x0=clamp(Math.floor((Math.min(localStart.x,localEnd.x)-p-orgX)/step),0,nx-1),x1=clamp(Math.floor((Math.max(localStart.x,localEnd.x)+p-orgX)/step),0,nx-1);
   const z0=clamp(Math.floor((Math.min(localStart.z,localEnd.z)-p-orgZ)/step),0,nz-1),z1=clamp(Math.floor((Math.max(localStart.z,localEnd.z)+p-orgZ)/step),0,nz-1);
   for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
    const k=z*nx+x;if(shape.high[k]<shape.low[k])continue;
    const wx=orgX+x*step,wz=orgZ+z*step;
    const hit=localColumnHit(localStart,localEnd,wx,wx+step,shape.low[k],shape.high[k],wz,wz+step,p);
    if(hit!==null&&(first===null||hit<first))first=hit;
   }
  }
  return first;
 }
 function cut(out,a,b,hit){
  const fraction=Math.max(0,hit-.16/Math.max(.001,a.distanceTo(b)));
  return out.copy(a).lerp(b,fraction);
 }
 function resolve(anchor,wanted,previous,snap,cockpit,dt){
  const tangent=Math.tan(camera.fov*Math.PI/360);
  // Enclose the complete near-plane rectangle, including its four corners at ultrawide aspect ratios.
  const pad=.13+camera.near*Math.sqrt(1+tangent*tangent*(1+camera.aspect*camera.aspect));
  start.copy(anchor);
  if(trace(start,start,pad)===0){
   start.y=Math.max(start.y,(collision?.surface(start.x,start.z,pad)??groundHeight(start.x,start.z))+pad+.19);
   for(let lift=1;lift<=16&&trace(start,start,pad)===0;lift*=2)start.y+=lift;
  }
  const first=trace(start,wanted,pad);
  if(first!==null){
   cut(limited,start,wanted,first);
   if(!cockpit&&limited.distanceToSquared(start)<18*18){
    // A modest higher perch often preserves framing better than crowding the airframe.
    raised.copy(wanted);
    raised.y=Math.max(raised.y+9,(collision?.surface(raised.x,raised.z,pad)??groundHeight(raised.x,raised.z))+pad+1.1);
    if(!snap)raised.y=Math.min(raised.y,Math.max(previous.y,wanted.y)+45*dt);
    let highHit=trace(start,raised,pad);
    if(snap&&highHit!==null&&highHit<.54){raised.y+=12;highHit=trace(start,raised,pad);}
    if(highHit===null)better.copy(raised);else cut(better,start,raised,highHit);
    if(better.distanceToSquared(start)>limited.distanceToSquared(start)+4)limited.copy(better);
   }
   wanted.copy(limited);
  }
  if(!snap){
   const movement=trace(previous,wanted,pad);
   if(movement!==null){
    if(movement<.00001&&trace(previous,previous,pad)!==null){
     // A moving contact can already enclose last frame's eye. Cut to the pilot's clear point.
     wanted.copy(start);return !cockpit;
    }
    cut(sample,previous,wanted,movement);
    let bestDistance=trace(start,sample,pad)===null?sample.distanceToSquared(wanted):Infinity;
    // Slide around the obstructing face, avoiding a spring arm pinned indefinitely to its corner.
    for(let axis=0;axis<3;axis++){
     slide.copy(wanted).setComponent(axis,previous.getComponent(axis));
     const blocked=trace(previous,slide,pad);
     if(blocked===null)slid.copy(slide);else cut(slid,previous,slide,blocked);
     const distance=slid.distanceToSquared(wanted);
     if(distance+.0001<bestDistance&&trace(start,slid,pad)===null){bestDistance=distance;sample.copy(slid);}
    }
    if(bestDistance===Infinity){
     // Search along the verified arm for a point reachable from both ends.
     for(let k=4;k>=0;k--){slid.copy(start).lerp(wanted,k*.2);if(trace(previous,slid,pad)===null){sample.copy(slid);bestDistance=slid.distanceToSquared(wanted);break;}}
    }
    if(bestDistance===Infinity){
     const dx=start.x-previous.x,dz=start.z-previous.z,length=Math.max(.001,Math.hypot(dx,dz));
     for(let level=0;level<3&&bestDistance===Infinity;level++){
      const rise=level===0?3:level===1?8:18;
      for(let edge=-1;edge<=1;edge++){
       slid.copy(start).lerp(previous,.5);slid.y=Math.max(start.y,previous.y)+rise;
       slid.x+=edge*rise*dz/length;slid.z-=edge*rise*dx/length;
       if(trace(previous,slid,pad)!==null||trace(start,slid,pad)!==null)continue;
       const dist=slid.distanceToSquared(wanted);if(dist<bestDistance){bestDistance=dist;sample.copy(slid);}
      }
     }
    }
    // No continuous two-segment route exists for these separated/teleported states.
    // Use a deliberate nose-view cut; the chase arm grows out from a clear position next frame.
    if(bestDistance===Infinity){wanted.copy(start);return !cockpit;}
    wanted.copy(sample);
   }
  }
  return !cockpit&&wanted.distanceToSquared(anchor)<11.0*11.0;
 }
 return {resolve};
}

function SkyScene(canvas) {
 if(!(this instanceof SkyScene))return new SkyScene(canvas);
 this.canvas=canvas;
 // Detect software rasterizers up front so MSAA does not quadruple the first frame.
 let software=false;
 try{
  const probe=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'});
  if(probe){
   const ids=probe.getExtension('WEBGL_debug_renderer_info');
   if(ids)software=/swiftshader|llvmpipe|software raster|basic render driver/i.test(probe.getParameter(ids.UNMASKED_RENDERER_WEBGL));
   probe.getExtension('WEBGL_lose_context')?.loseContext();
  }
 }catch{}
 const renderer=new T.WebGLRenderer({canvas,antialias:!software,alpha:false,powerPreference:'high-performance',stencil:false});
 renderer.setClearColor(0x99acb5);renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
 renderer.autoClear=false;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(59,1,.4,25000);
 const lightField=window.SkyLighting;
 const sunDirection=new T.Vector3().fromArray(lightField?.sun||[.60,.23,-.77]).normalize();
 scene.background=new T.Color(lightField?.horizon||'#99acb5');scene.fog=new T.FogExp2(scene.background,.00024);
 const hemi=new T.HemisphereLight(0xddeaf3,0x536469,.57),sun=new T.DirectionalLight(0xffdcad,2.72);
 sun.position.copy(sunDirection).multiplyScalar(1500);
 if(!software){
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  sun.castShadow=true;sun.shadow.mapSize.set(3072,3072);Object.assign(sun.shadow.camera,{left:-725,right:725,top:540,bottom:-540,near:240,far:2760});
  sun.shadow.bias=-.00012;sun.shadow.normalBias=.30;sun.shadow.camera.updateProjectionMatrix();
 }
 scene.add(hemi,sun);
 const loader=new T.TextureLoader();
 const fallback=document.createElement('canvas');fallback.width=fallback.height=2;
 let ctx=fallback.getContext('2d');ctx.fillStyle='#9db5c2';ctx.fillRect(0,0,2,2);
 let sky=new T.CanvasTexture(fallback);sky.colorSpace=T.SRGBColorSpace;
 const defaultNormal=canvasMap(2,2);defaultNormal.ctx.fillStyle='#80ff80';defaultNormal.ctx.fillRect(0,0,2,2);
 let ripples=defaultNormal.texture;
 const radiance=window.SkyRadiance?.(T,lightField);
 if(radiance)scene.environment=radiance;
 if(window.SkyArt){
  sky=loader.load(lightField?.sky||window.SkyArt.sky,tx=>{scene.background=tx;if(!radiance)scene.environment=tx;});
  sky.colorSpace=T.SRGBColorSpace;sky.mapping=T.EquirectangularReflectionMapping;
  ripples=loader.load(window.SkyArt.normal);
 }
 ripples.colorSpace=T.NoColorSpace;ripples.wrapS=ripples.wrapT=T.RepeatWrapping;ripples.anisotropy=2;
 window.SkyCollision?.reset();
 const sea=ocean(scene,ripples,sky);environment(scene,software);
 const archipelago=window.SkyLandmarks.build(T,scene,software);
 const horizon=scene.userData.horizonUniforms;
 const overcast=loader.load(window.SkyArt.sky);
 overcast.mapping=T.EquirectangularReflectionMapping;overcast.colorSpace=T.SRGBColorSpace;
 if(!software)scene.traverse(item=>{if(item.isMesh&&item.material?.isMeshStandardMaterial&&!item.material.transparent){item.castShadow=true;item.receiveShadow=true;}});
 const model=fighter(),sortiePylons=model.getObjectByName('sortie-pylons');scene.add(model);
 const bases={fighter:airContact(),bomber:bomber(),flagship:vessel(true),transport:vessel(false),squad:squadModel(),convoy:convoy()};
 const wakeTex=wakeTexture(),wakeMat=new T.MeshBasicMaterial({map:wakeTex,transparent:true,opacity:.91,depthWrite:false,side:T.DoubleSide});
 const glow=glowMap();
 const wingmate=model.clone();
 wingmate.name='wingman';
 wingmate.scale.setScalar(.94);
 const recognitionGlow=new T.SpriteMaterial({map:glow,color:0x59f6d6,transparent:true,opacity:.83,blending:T.AdditiveBlending,depthWrite:false});
 for(const side of [-1,1]){
  const lamp=new T.Sprite(recognitionGlow);lamp.position.set(side*7.38,.20,3.06);lamp.scale.set(1.35,1.35,1);wingmate.add(lamp);
 }
 bases.wingman=wingmate;
 const airframeShadow=window.SkyAirframeShadow?.create(T,renderer,model,sunDirection);
 const courseWorld=new window.SkyCourseWorld(T,scene,model);
 const flameMaterial=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:'varying vec2 flareUV;void main(){flareUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 flareUV;void main(){float f=clamp(1.-flareUV.y,0.,1.);float ribs=.75+.25*cos(flareUV.x*75.398+flareUV.y*3.);gl_FragColor=vec4(mix(vec3(.42,.09,.055),vec3(.98,.29,.074),f),.34*f*f*ribs);
  #include <colorspace_fragment>
  }`});
 const engineGlows=[];
 for(const s of [-1,1]) {
  const engine=new T.Group();engine.position.set(s*.86,.02,8.21);model.add(engine);
  const plume=obj(engine,new T.ConeGeometry(.245,1,13,1,true),flameMaterial);plume.geometry.rotateX(Math.PI/2);plume.position.z=.50;
  const lamp=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xffa552,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));lamp.position.z=.30;lamp.scale.set(1.03,1.03,1);engine.add(lamp);engineGlows.push({plume,lamp});
 }
 const cockpit=createCockpit();
 const deployed=new Map(),contacts=new Map(),cameraHulls=new Map(),clearance=cameraClearance(camera,contacts),previousEye=new T.Vector3();
 const weapons=armamentFX(scene,model,camera,glow);
 const trailPos=[[],[]], trails=[];
 for(let i=0;i<2;i++){
  const n=38,tri=[];for(let j=0;j<n-1;j++)tri.push(j*2,j*2+1,j*2+2,j*2+1,j*2+3,j*2+2);
  const geom=new T.BufferGeometry();const attr=new T.BufferAttribute(new Float32Array(n*2*3),3);attr.setUsage(T.DynamicDrawUsage);geom.setAttribute('position',attr);geom.setIndex(tri);geom.setDrawRange(0,0);
  const trail=obj(scene,geom,new T.MeshBasicMaterial({color:0xd5ebe4,transparent:true,opacity:.23,side:T.DoubleSide,depthWrite:false}));trail.frustumCulled=false;trails.push(trail);
 }
 const aim=new T.Vector3(),forward=new T.Vector3(),desiredPos=new T.Vector3(),desiredTarget=new T.Vector3(),back=new T.Vector3(),eyeEuler=new T.Euler(0,0,0,'YXZ'),rollQuat=new T.Quaternion(),vz=new T.Vector3(0,0,1);
 const size=new T.Vector2();let w=1,h=1,lastPx=0,clock=0,formerMode='none',formerCamera='none',formerPlayer=null,formerPhase=-1,cameraInit=false,endFrame=0;
 let lastComfort=true,eyeBank=0,settlingBank=false,bodyMotion=0;
 const safePixel=Math.min(window.devicePixelRatio||1,1.6);
 let pixelBudget=software?340000:1850000, frameSum=0,frameSamples=0,previousStamp=0;
 function adaptResolution(isActive) {
  const now=performance.now(),ms=previousStamp?now-previousStamp:0;previousStamp=now;
  if(!isActive||ms<=0||ms>1300||document.hidden){frameSum=0;frameSamples=0;return;}
  frameSum+=ms;frameSamples++;
  if(frameSamples<16)return;
  const mean=frameSum/frameSamples;frameSum=0;frameSamples=0;
  if(mean>36)pixelBudget=Math.max(software?160000:250000,pixelBudget*(mean>70?.62:.78));
  else if(mean<19)pixelBudget=Math.min(software?480000:1850000,pixelBudget*1.08);
 }
 function fit(inspecting,quality){
  const rect=canvas.getBoundingClientRect(),ww=Math.max(1,Math.round(rect.width||canvas.clientWidth||innerWidth)),hh=Math.max(1,Math.round(rect.height||canvas.clientHeight||innerHeight));
  // Inspection is stationary. Preserve panel lines even after a performance-limited flight.
  const budget=inspecting?3600000:quality==='high'?3000000:quality==='economy'?Math.min(pixelBudget,600000):pixelBudget;
  const px=Math.min(safePixel,Math.max(.22,Math.sqrt(budget/(ww*hh))));
  if(ww===w&&hh===h&&Math.abs(lastPx-px)<.015)return;
  w=ww;h=hh;lastPx=px;renderer.setPixelRatio(px);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();cockpit.camera.aspect=w/h;cockpit.camera.updateProjectionMatrix();renderer.getDrawingBufferSize(size);
 }
 const contactWake=new T.PlaneGeometry(1,1);
 let battle=null;
 function syncContacts(state) {
  const all=[...(state.enemies||[]),...(state.allies||[])],seen=new Set();
  if(state.mode!=='menu'&&state.wingman)all.push(state.wingman);
  if(state.front&&state.mode!=='menu'&&!state.inspectCamera){
   if(!battle&&window.SkyBattleScene)battle=window.SkyBattleScene(T,scene,camera,{fxBatch,fxMaterial,glow,wakeTex,bases,software});
   if(battle)battle.begin(state,clock);
   all.push(...(state.front.patrols||[]));
  }else battle?.hide();
  recognitionGlow.opacity=.52+.38*Math.pow(Math.max(0,Math.cos(clock*4.8)),8);
  for(const e of all) {
   if(e.dead||e.hp<=0)continue;
   if(battle?.batchContact(e))continue;
   const key=e.id+':'+e.type;seen.add(key);
   let slot=contacts.get(key);
   if(!slot){
    const g=new T.Group(),base=bases[e.type]||bases.fighter,copy=base.clone();g.add(copy);scene.add(g);
    if(!cameraHulls.has(base))cameraHulls.set(base,movingCameraHull(base));
    const cameraHull=cameraHulls.get(base),inverseScale=1/Math.max(.001,Math.min(copy.scale.x,copy.scale.y,copy.scale.z));
    slot={g,copy,wake:null,cameraHull,toLocal:new T.Matrix4(),inverseScale,worldRadius:(cameraHull?.radius||0)*Math.max(copy.scale.x,copy.scale.y,copy.scale.z)};
    contacts.set(key,slot);
    if(['flagship','transport','convoy'].includes(e.type)){
     const wv=obj(g,contactWake,wakeMat);wv.rotation.x=-Math.PI/2;
     const k=e.type==='flagship'?1.7:e.type==='convoy'?1.5:1;wv.position.set(0,-.30,11*k+17*k);wv.scale.set(20*k,39*k,1);slot.wake=wv;
    }
   }
   const boat=!!slot.wake;
   let yy=boat?Math.max(.42,groundHeight(e.x,e.z)+.17):e.type==='squad'?groundHeight(e.x,e.z)+.1:e.y;
   slot.g.position.set(e.x,yy,e.z);slot.g.rotation.set(boat?Math.sin(clock*1.3+e.x)*.015:(e.pitch||0),-(e.yaw||0),boat?Math.sin(clock*.92+e.z)*.023:(e.roll||0),'YXZ');
   if(e.type==='squad')slot.copy.rotation.z=Math.sin(clock*7)*.048;
   slot.copy.updateWorldMatrix(true,false);slot.toLocal.copy(slot.copy.matrixWorld).invert();
  }
  for(const [key,slot] of contacts)if(!seen.has(key)){scene.remove(slot.g);contacts.delete(key);}
  for(const s of state.sectors||[])for(const [kind,count] of Object.entries(s.units||{})){
   const key=s.id+kind;let slot=deployed.get(key);
   if(slot&&slot.count===count&&slot.lost===s.lost)continue;
   if(slot)scene.remove(slot.g);
   const g=deploymentModel(kind,s.lost?0:count);
   const ox=kind==='guard'?3:kind==='repair'?9:-4,oz=kind==='guard'?-5:kind==='repair'?6:3;
   g.position.set(s.x+ox,groundHeight(s.x+ox,s.z+oz)+.18,s.z+oz);scene.add(g);deployed.set(key,{g,count,lost:s.lost});
  }
 }
 function updateTrails(p,enabled,dt) {
  model.updateMatrixWorld();
  for(let i=0;i<2;i++){
   const trail=trails[i],list=trailPos[i],s=i?1:-1;
   if(!enabled){list.length=0;trail.geometry.setDrawRange(0,0);continue;}
   if(dt>0){
    const tip=new T.Vector3(s*7.3,.15,3.28).applyMatrix4(model.matrixWorld);const prev=list[0];
    if(prev&&prev.distanceTo(tip)>70)list.length=0;
    if(!prev||prev.distanceToSquared(tip)>1.0){
      list.unshift(tip);if(list.length>38)list.pop();
    }
   }
   const attr=trail.geometry.attributes.position;
   for(let j=0;j<list.length;j++){
    const pos=list[j],width=.060*(1-j/38);
    attr.setXYZ(j*2,pos.x-width,pos.y,pos.z);attr.setXYZ(j*2+1,pos.x+width,pos.y+.06,pos.z);
   }attr.needsUpdate=true;trail.geometry.setDrawRange(0,Math.max(0,list.length-1)*6);
  }
 }
 // Composition uses the actual jet's silhouette and natural horizon. The same clearance solver
 // used in flight protects the orbit above a ridge, beside an aircraft or alongside a ship.
 const inspectionShape=[
  [0,-.1,-10.66],[-7.50,.1,2.72],[7.50,.1,2.72],[-7.50,.1,3.38],[7.50,.1,3.38],
  [-4.62,.36,8.13],[4.62,.36,8.13],[-2.74,3.68,6.72],[2.74,3.68,6.72],
  [-.86,.02,8.30],[.86,.02,8.30],[0,1.50,-5.18],[-4.22,-1.42,-.5],[4.22,-1.42,-.5]
 ].map(a=>new T.Vector3(...a));
 const orbitFocus=new T.Vector3(),orbitRay=new T.Vector3(),orbitRight=new T.Vector3(),orbitUp=new T.Vector3();
 const orbitPosition=new T.Vector3(),orbitChoice=new T.Vector3(),orbitVertex=new T.Vector3(),worldUp=new T.Vector3(0,1,0);
 let inspectionRevision=-1;
 function frameAircraft(options,fromMenu,player,snap){
  if(fromMenu){model.position.set(-415,192,510);model.rotation.set(.015,3.24,.39,'YXZ');}
  else{model.position.set(player.x,player.y,player.z);model.rotation.set(player.pitch||0,-(player.yaw||0),player.roll||0,'YXZ');}
  model.visible=true;aim.copy(model.position);forward.set(0,0,-1).applyQuaternion(model.quaternion);
  orbitFocus.set(0,.30,-.72).applyQuaternion(model.quaternion).add(model.position);
  if(camera.view?.enabled)camera.clearViewOffset();camera.up.copy(worldUp);camera.fov=35;camera.aspect=w/h;camera.updateProjectionMatrix();
  const az=options.azimuth+model.rotation.y,elev=options.elevation,tan=Math.tan(camera.fov*Math.PI/360);
  let bestRatio=-1;
  for(let attempt=0;attempt<4;attempt++){
   const tilt=attempt===0?elev:attempt===1?Math.max(elev,.47):attempt===2?Math.max(elev,.94):1.50;
   orbitRay.set(Math.sin(az)*Math.cos(tilt),Math.sin(tilt),Math.cos(az)*Math.cos(tilt));
   orbitRight.crossVectors(worldUp,orbitRay).normalize();orbitUp.crossVectors(orbitRay,orbitRight).normalize();
   let fitDistance=16;
   for(const pt of inspectionShape){
    orbitVertex.copy(pt).applyQuaternion(model.quaternion).add(model.position).sub(orbitFocus);
    const depth=orbitVertex.dot(orbitRay);
    fitDistance=Math.max(fitDistance,depth+Math.abs(orbitVertex.dot(orbitRight))/(tan*camera.aspect*.78),depth+Math.abs(orbitVertex.dot(orbitUp))/(tan*.66));
   }
   fitDistance=Math.max(15.6,fitDistance*options.zoom);
   orbitPosition.copy(orbitFocus).addScaledVector(orbitRay,fitDistance);
   clearance.resolve(orbitFocus,orbitPosition,previousEye,true,false,0);
   const ratio=orbitPosition.distanceTo(orbitFocus)/fitDistance;
   if(ratio>bestRatio){bestRatio=ratio;orbitChoice.copy(orbitPosition);}
   if(ratio>=.92)break;
  }
  const presetChange=snap||inspectionRevision!==options.revision;
  camera.position.copy(orbitChoice);
  clearance.resolve(orbitFocus,camera.position,previousEye,presetChange,false,1/60);
  camera.lookAt(orbitFocus);inspectionRevision=options.revision;
 }

 this.project=(x,y,z)=>project3(camera,w,h,x,y,z);
 this.aimPoint=(range=350)=>this.project(aim.x+forward.x*range,aim.y+forward.y*range,aim.z+forward.z*range);
 this.render=(state,delta=1/60)=>{
  if(!state)return;
  const inspecting=!!state.inspectCamera,menu=state.mode==='menu',moving=!inspecting&&(state.mode==='playing'||menu);
  adaptResolution(state.mode==='playing');fit(inspecting,state.renderQuality);const dt=clamp(Number(delta)||0,0,.1);
  clock+=moving?dt:0;
  let p=state.player||{x:-55,y:122,z:690,yaw:0,pitch:0,roll:0,speed:99};
  const viewKey=inspecting?'aircraft-inspection':state.cameraMode;
  const cockpitView=!inspecting&&!menu&&state.cameraMode==='cockpit';
  const cameraPhase=state.race?.resetCount||0;
  const snap=!cameraInit||(formerMode==='menu')!==menu||formerCamera!==viewKey||formerPlayer!==p||formerPhase!==cameraPhase;
  previousEye.copy(camera.position);syncContacts(state);let ownAirframeTooClose=false;
  if(inspecting){frameAircraft(state.inspectCamera,menu,p,snap);}else if(menu){
   const a=Math.sin(clock*.10)*.12;model.position.set(400,204+Math.sin(clock*.32)*1.8,-560);
   model.rotation.set(.025,-.23+a,-.23+Math.sin(clock*.19)*.055,'YXZ');
   camera.fov=41;camera.updateProjectionMatrix();camera.up.set(0,1,0);camera.setViewOffset(w,h,Math.round(-w*.17),0,w,h);
   camera.position.copy(model.position).add(new T.Vector3(23,11,-18));camera.lookAt(model.position.clone().add(new T.Vector3(0,.6,0)));
  }else{
   if(camera.view&&camera.view.enabled)camera.clearViewOffset();
   const yaw=p.yaw||0,pitch=p.pitch||0,roll=p.roll||0;
   aim.set(p.x,p.y,p.z);forward.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
   model.position.copy(aim);model.rotation.set(pitch,-yaw,roll,'YXZ');
   const comfort=state.comfortMode!==false,bankTarget=comfort?0:cockpitView?roll:Math.sin(roll)*.17;
   const motionTarget=comfort?0:1;
   if(snap){bodyMotion=motionTarget;settlingBank=false;}
   else{
    bodyMotion=mix(bodyMotion,motionTarget,1-Math.exp(-dt*5));
    if(Math.abs(bodyMotion-motionTarget)<.001)bodyMotion=motionTarget;
    if(comfort!==lastComfort)settlingBank=true;
   }
   if(settlingBank){
    // Follow the shorter arc even when the switch is thrown midway through a barrel roll.
    const diff=Math.atan2(Math.sin(bankTarget-eyeBank),Math.cos(bankTarget-eyeBank));
    eyeBank+=clamp(diff*(1-Math.exp(-dt*6)),-1.65*dt,1.65*dt);
    if(Math.abs(diff)<.001)settlingBank=false;
   }
   if(!settlingBank)eyeBank=bankTarget;
   lastComfort=comfort;
   const newFov=(cockpitView?66:58)+(p.boost?(cockpitView?7:10)*bodyMotion:0);
   const cameraDt=snap?1:1-Math.exp(-dt*7.7);
   const fov=snap||Math.abs(newFov-camera.fov)<.01?newFov:mix(camera.fov,newFov,cameraDt);
   if(fov!==camera.fov){camera.fov=fov;camera.updateProjectionMatrix();}
   back.copy(forward).negate();
   if(cockpitView){
    camera.quaternion.setFromEuler(eyeEuler.set(pitch,-yaw,eyeBank,'YXZ'));
    desiredPos.set(0,1.92,-3.48).applyQuaternion(camera.quaternion).add(aim);
    camera.position.copy(desiredPos);clearance.resolve(aim,camera.position,previousEye,snap,true,dt);
   }else{
    // A lightly damped chase camera keeps the contact visible through banked turns.
    const chaseDistance=clamp(25.6/(w/h),26.4,54);
    const lift=7.7;
    desiredPos.copy(aim).addScaledVector(back,chaseDistance);
    desiredPos.x+=Math.cos(yaw)*roll*.53*bodyMotion;desiredPos.z+=Math.sin(yaw)*roll*.53*bodyMotion;desiredPos.y+=lift;
    desiredPos.y=Math.max(groundHeight(desiredPos.x,desiredPos.z)+4.2,desiredPos.y);
    // Damp around the aircraft in local space to avoid the camera losing distance at speed.
    if(!snap&&endFrame)camera.position.addScaledVector(forward,(p.speed||0)*dt);
    camera.position.lerp(desiredPos,snap?1:1-Math.exp(-dt*12));
    ownAirframeTooClose=clearance.resolve(aim,camera.position,previousEye,snap,false,dt);
    desiredTarget.copy(aim).addScaledVector(forward,95);
    desiredTarget.y-=3.8;
    camera.up.set(0,1,0);camera.lookAt(desiredTarget);rollQuat.setFromAxisAngle(vz,eyeBank);camera.quaternion.multiply(rollQuat);
   }
   cockpit.camera.aspect=w/h;cockpit.camera.updateProjectionMatrix();
  }
  model.visible=!cockpitView&&!ownAirframeTooClose;sortiePylons.visible=!state.race&&!state.survey&&!(menu&&inspecting);
  for(const en of engineGlows){const k=(p.boost?3.9:.76)*(1+.08*Math.sin(clock*32));en.plume.scale.set(1,1,k);en.plume.position.z=k*.50;en.lamp.material.opacity=p.boost?.84:.21;}
  if(snap){for(const path of trailPos)path.length=0;}
  camera.updateMatrixWorld();weapons.update(state,clock);updateTrails(p,!menu&&model.visible&&(p.boost||Math.abs(p.roll)>.31),moving?dt:0);
  surfTimeUniform.value=clock;sea.uniforms.clock.value=clock;sea.mesh.position.x=camera.position.x;sea.mesh.position.z=camera.position.z;
  const weather=state.operationId;
  const storm=weather==='storm',day=weather==='relief';
  const blend=storm?clamp(.88+.10*Math.sin(clock*.18)-(state.phase===3?.31:0),0,1):0;
  const dome=(day||storm)&&overcast.image?overcast:sky;
  if(dome.image){scene.background=dome;sea.uniforms.skyMap.value=dome;}
  horizon.skyPano.value=dome;
  horizon.cloudiness.value=day?.27:blend;
  sea.uniforms.stormStrength.value=blend;
  scene.fog.density=.00024+.00054*blend;
  scene.fog.color.set(storm?0x556978:day?0x99afba:0x99acb5);
  scene.backgroundIntensity=storm?.29+(1-blend)*.34:day?.94:1;
  hemi.intensity=storm?.67:day?.89:.57;sun.intensity=storm?1.9-1.37*blend:day?2.47:2.72;
  sun.color.setHex(storm?0xb7cfef:day?0xfff1db:0xffdcad);
  courseWorld.update(state);
  archipelago.update(clock);battle?.draw();
  camera.updateMatrixWorld();airframeShadow?.update(dt);renderer.clear();renderer.render(scene,camera);
  if(cockpitView&&!state.cockpitOverlayReady){cockpit.paint(p,clock);renderer.clearDepth();renderer.render(cockpit.scene,cockpit.camera);}
  formerMode=state.mode;formerCamera=viewKey;formerPlayer=p;formerPhase=cameraPhase;cameraInit=true;endFrame=moving;
 };
 this.dispose=()=>{battle?.dispose();contactWake.dispose();courseWorld.dispose();airframeShadow?.dispose();radiance?.dispose();sky.dispose();overcast.dispose();sea.uniforms.outerShelf.value.dispose();renderer.dispose();};
}
SkyScene.groundHeight=groundHeight;
window.SkyScene=SkyScene;
})();

