/* Shared fictional Cape Bay terrain, with north towards negative Z. */
(() => {
  'use strict';
  const tau=2*Math.PI,rad=Math.PI/180;
  const mix=(a,b,t)=>a+(b-a)*t;
  function ease(a,b,x){const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);}
  // Ratios follow the coast clockwise from the east headland.
  const shoreline=[[0,1.04],[9,1.03],[19,.826],[26,.84],[37,1.03],[51,.966],[66,.865],[80,1.045],
    [91,1.095],[99,.96],[107,.815],[115,.90],[129,1.11],[142,.997],[153,.905],[166,.966],
    [181,1.085],[193,1.015],[209,.925],[223,1.095],[239,1.06],[251,.895],[264,.93],[277,1.045],
    [289,.936],[303,1.07],[316,1.12],[326,.966],[338,.917],[350,1.01],[360,1.04]];
  const outline=new Float32Array(1441);
  for(let i=0,j=0;i<outline.length;i++){
    const d=i/4,a=d*rad;
    while(j<shoreline.length-2&&d>shoreline[j+1][0])j++;
    const [a0,r0]=shoreline[j],[a1,r1]=shoreline[j+1];
    outline[i]=mix(r0,r1,ease(a0,a1,d))+.009*Math.sin(23*a+.32)+.004*Math.cos(41*a+1.07);
  }
  function radius(a){
    const u=((a/tau%1+1)%1)*1440,i=Math.floor(u);
    return mix(outline[i],outline[i+1],u-i);
  }
  function shorePoint(a,ratio=1){
    const r=radius(a)*ratio;
    return {x:515*Math.cos(a)*r,z:344*Math.sin(a)*r};
  }
  function tide(x,z){return Math.hypot(x/515,z/344)/radius(Math.atan2(z/344,x/515));}
  const runway={a:[15,-122],b:[15,122],width:25};
  const landmark=(id,name,kind,x,z)=>({id,name,kind,x,z});
  const coastal=(id,name,kind,degrees,ratio=1)=>{
    const angle=degrees*rad;
    return {id,name,kind,angle,...shorePoint(angle,ratio)};
  };
  const landmarks=[coastal('southHarbor','南港渔港','harbor',107),coastal('eastQuay','东湾客运码头','quay',19),
    coastal('beacon','白石岬灯塔','lighthouse',129,.965),landmark('village','石澳村','village',-174,184),
    landmark('ridge','鹰背岭','ridge',-222,-110),landmark('airfield','岬湾机场','airfield',15,0)];
  const [harbor,quay,beacon,village]=landmarks;
  const toPair=p=>[p.x,p.z];
  function smoothRoad(points){
    const result=[];
    for(let j=0;j<points.length-1;j++){
      const a=points[Math.max(0,j-1)],b=points[j],c=points[j+1],d=points[Math.min(points.length-1,j+2)];
      const steps=Math.max(2,Math.ceil(Math.hypot(b[0]-c[0],b[1]-c[1])/8));
      for(let i=0;i<steps;i++){
        const t=i/steps,t2=t*t,t3=t2*t;
        result.push([0,1].map(k=>.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t2+
          (-a[k]+3*b[k]-3*c[k]+d[k])*t3)));
      }
    }
    result.push(points.at(-1));return result;
  }
  const roads=[
    [[58,37],[49,89],[49,132],[10,155],[-47,152],[-103,168],toPair(village),[-143,219],[-105,235],toPair(harbor)],
    [[49,89],[117,78],[180,101],[220,110],[268,87],[300,55],[320,40],[366,53],toPair(quay)],
    [[58,37],[68,-32],[61,-90],[31,-146],[-29,-163],[-83,-181],[-123,-196],[-180,-186],[-220,-155]],
    [toPair(village),[-221,172],[-248,178],[-267,193],[-290,207],toPair(beacon)]
  ].map(smoothRoad);
  function roadDistance(x,z) {
    let best=Infinity;
    for(const path of roads)for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1];
      const k=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
      best=Math.min(best,(a[0]+dx*k-x)**2+(a[1]+dz*k-z)**2);
    }
    return Math.sqrt(best);
  }
  const hill=(u,v)=>Math.exp(-u*u-v*v);
  function relief(x,z) {
    const r=tide(x,z);if(r>=1)return 0;
    const a=Math.atan2(z/344,x/515),coast=1-r;
    const west=ease(-125,-380,x),rocky=.5+.5*Math.cos(3*a-.28);
    const shore=ease(0,mix(.163,.041,Math.max(west*.9,rocky*.7)),coast);
    const u=x+219,v=z+94;
    const fold=v+.38*u+19*Math.sin(u*.018);
    const ridge=92*hill(u/172,fold/65)+32*hill((u+105)/79,(fold+14)/43);
    const east=74*hill((x-186)/133,(z+124-.33*(x-186))/65);
    const south=35*hill((x-146)/89,(z-159)/76);
    const ridgeWeight=Math.min(1,(ridge+east+south)/64);
    const ravines=Math.abs(Math.sin(x*.040+Math.sin(z*.037)*1.35+z*.012));
    const rough=4.2*Math.sin(x*.034+z*.016)+2.6*Math.cos(z*.057-x*.025)+1.1*Math.sin(x*.123-z*.10);
    let h=shore*(8+ridge+east+south+rough*(.32+.68*ridgeWeight)+ravines*8*ridgeWeight);
    // Keep the airfield terrace continuous across the runway, apron and hangars.
    const airport=(1-ease(43,84,Math.abs(x-18)))*(1-ease(126,154,Math.abs(z)));
    h=mix(h,8.7,airport);
    const fields=hill((x-village.x)/57,(z-village.z)/39);
    h=mix(h,9.4,fields*.62);
    return Math.max(.21,h+.22);
  }
  const minX=-624,minZ=-425,cell=4,nx=313,nz=215;
  const heights=new Float32Array(nx*nz);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)heights[j*nx+i]=relief(minX+i*cell,minZ+j*cell);
  function height(x,z){
    const u=(x-minX)/cell,v=(z-minZ)/cell;
    if(u<0||v<0||u>=nx-1||v>=nz-1)return 0;
    const i=Math.floor(u),j=Math.floor(v),k=j*nx+i;
    return mix(mix(heights[k],heights[k+1],u-i),mix(heights[k+nx],heights[k+nx+1],u-i),v-j);
  }
  function forest(x,z){
    const edge=tide(x,z);
    if(edge>=.965)return 0;
    const airfield=ease(48,82,Math.abs(x-17))+ease(125,151,Math.abs(z));
    const settlement=ease(.6,1.2,Math.hypot((x-village.x)/59,(z-village.z)/40));
    const woods=.49+.24*Math.sin(x*.023+1.1*Math.sin(z*.016))+.20*Math.cos(z*.026+x*.011)+.08*Math.sin(z*.079-x*.037);
    return ease(.19,.76,woods)*ease(.963,.84,edge)*Math.min(1,airfield)*settlement;
  }
  const offshore=[[-1690,-1110,375,260,114,81],[1180,-1800,610,365,185,123],[-3150,680,520,420,151,29],
    [2600,830,355,270,96,77],[120,-3270,420,238,137,69],
    [-1370,-465,236,226,114,412],[-1370,462,237,221,86,413],
    [-112,-1610,465,306,221,414],[1460,-427,235,154,63,415],
    [1660,-711,146,111,42,416],[35,1560,462,318,89,417],
    [-449,1342,76,66,39,418],[499,1770,113,69,37,419]
  ].map(([x,z,rx,rz,h,seed])=>({x,z,rx,rz,h,seed}));
  const bridge={x:-1370,deck:z=>58-38*Math.pow(Math.abs(z)/400,2.5)};
  const sights=[
    {id:'bridge',name:'双岬跨海大桥',short:'双岬大桥',x:bridge.x,y:68,z:0,range:835,near:190,
      spawn:[-2130,145,0],hint:'以两座桥塔为框，拍下桥面与海峡。'},
    {id:'summit',name:'云脊天文台',short:'云脊天文台',x:-112,y:236,z:-1610,range:820,near:140,
      spawn:[-245,274,-943],hint:'拉高越过主峰，让白色天文圆顶进入取景框。'},
    {id:'wind',name:'东礁海上风场',short:'东礁风场',x:1410,y:66,z:42,range:810,near:160,
      spawn:[920,128,604],hint:'沿海面接近风场，拍下第一排转动的叶片。'},
    {id:'lagoon',name:'月牙环礁',short:'月牙环礁',x:35,y:10,z:1560,range:890,near:240,
      spawn:[236,240,830],hint:'向下压低机头，让碧蓝泻湖落在取景框中央。'}
  ];
  const windFarm=[[1305,69],[1430,42],[1560,15],[1690,-12],[1380,-93],[1510,-120],[1640,-147],[1770,-174]];
  function offshoreRadius(a,seed){const k=seed*.21;return .97+.12*Math.cos(3*a+k)+.078*Math.sin(5*a-k)+.046*Math.cos(8*a+.4*k)+.019*Math.sin(13*a+k);}
  function offshoreHeight(px,pz,h,seed){
    const a=Math.atan2(pz,px),r=Math.hypot(px,pz)/offshoreRadius(a,seed);
    if(r>=1)return seed===417?-.9:.27;
    if(seed===417){
      const ridge=.70+.036*Math.sin(7*a)+.031*Math.cos(11*a+.38);
      const rim=ease(.46,ridge,r)*ease(1,ridge-.01,r);
      const gap=ease(.16,.72,Math.abs(Math.atan2(Math.sin(a+1.35),Math.cos(a+1.35))));
      const ravines=Math.abs(Math.sin(px*32+pz*11+Math.sin(pz*29)*1.4))*.085+.045*Math.cos(56*a+11*r);
      return -.9+rim*gap*h*(.38+.16*Math.sin(a*5)+.14*Math.sin(9*a+.8)+.068*Math.cos(23*a)+ravines)*(1+.26*pz);
    }
    if(seed===414){
      const rock=.62*hill((px+.29)/.42,(pz-.1)/.23)+.48*hill((px-.51)/.3,(pz+.21)/.42);
      const cap=1-ease(.08,.54,Math.hypot(px,pz));
      return .28+h*ease(0,.36,1-r)*mix(.15+rock+.14*Math.abs(Math.cos(11*px+6*pz)),.88,cap);
    }
    if(seed===412||seed===413){
      const gully=1-ease(.08,.47,Math.abs(px));
      const rim=.54*hill((px-.46)/.36,pz/.65)+.69*hill((px+.4)/.36,(pz-.02)/.43);
      return .32+h*ease(0,.32,1-r)*mix(.14+rim+.068*Math.cos(14*px+3*pz),.19,gully);
    }
    const k=seed*.23,u=px*Math.cos(k)+pz*Math.sin(k),v=-px*Math.sin(k)+pz*Math.cos(k);
    const crest=.71*hill((u+.27)/.55,(v+.06+.25*u)/.30)+.60*hill((u-.43)/.34,(v-.10)/.24);
    const valleys=Math.abs(Math.sin(10*u+4*v+1.9*Math.sin(4*v)));
    return .32+h*ease(0,.23,1-r)*(.08+crest*(.83+.17*valleys)+.11*hill(u/.8,v/.55));
  }
  function worldHeight(x,z){
    if(Math.abs(x)<625&&Math.abs(z)<426)return height(x,z);
    for(const o of offshore){
      const px=(x-o.x)/o.rx,pz=(z-o.z)/o.rz;
      if(Math.abs(px)>1.25||Math.abs(pz)>1.25)continue;
      if(Math.hypot(px,pz)<offshoreRadius(Math.atan2(pz,px),o.seed))return offshoreHeight(px,pz,o.h,o.seed);
    }
    return 0;
  }
  function traceIslands(path){
    for(const o of offshore){
      if(o.seed<412)continue;
      for(let i=0;i<=96;i++){
        const a=tau*i/96,r=offshoreRadius(a,o.seed);
        const x=o.x+Math.cos(a)*r*o.rx,z=o.z+Math.sin(a)*r*o.rz;
        if(i)path.lineTo(x,z);else path.moveTo(x,z);
      }
      path.closePath();
      if(o.seed===417){
        path.moveTo(o.x+.46*o.rx,o.z);
        path.ellipse(o.x,o.z,.46*o.rx,.46*o.rz,0,0,tau,true);
      }
    }
  }
  globalThis.SkyIsland=Object.freeze({radius,shorePoint,tide,height,worldHeight,forest,roadDistance,roads,runway,landmarks,offshore,offshoreRadius,offshoreHeight,sights,windFarm,traceIslands,bridge});
})();
