/* Spatial queries in the same world coordinates used by the flight scene. */
(() => {
  'use strict';
  const cellSize=20,epsilon=1e-7;
  const terrain=new Map(),solids=new Map();
  let queryId=0;
  const cell=v=>Math.floor(v/cellSize);
  const key=(i,j)=>i*65536+j;
  const field=(x,z)=>globalThis.SkyIsland?.worldHeight(x,z)??0;

  function insert(index,shape){
    for(let j=cell(shape.z0);j<=cell(shape.z1);j++){
      for(let i=cell(shape.x0);i<=cell(shape.x1);i++){
        const id=key(i,j);
        let items=index.get(id);
        if(!items){items=[];index.set(id,items);}
        items.push(shape);
      }
    }
  }
  function visit(index,x0,z0,x1,z1,callback){
    const stamp=++queryId;
    for(let j=cell(z0);j<=cell(z1);j++){
      for(let i=cell(x0);i<=cell(x1);i++){
        const items=index.get(key(i,j));
        if(!items)continue;
        for(const item of items){
          if(item.stamp===stamp)continue;
          item.stamp=stamp;
          if(item.x1>=x0&&item.x0<=x1&&item.z1>=z0&&item.z0<=z1)callback(item);
        }
      }
    }
  }
  function edge(ax,az,bx,bz,sign){
    const size=Math.hypot(bx-ax,bz-az);
    const nx=sign*(az-bz)/size,nz=sign*(bx-ax)/size;
    return {nx,nz,k:-nx*ax-nz*az};
  }
  function addTerrainMesh(geometry){
    const pos=geometry?.getAttribute('position');
    if(!pos)return;
    const idx=geometry.getIndex(),count=idx?idx.count:pos.count;
    for(let i=0;i+2<count;i+=3){
      const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;
      const ax=pos.getX(a),ay=pos.getY(a),az=pos.getZ(a);
      const bx=pos.getX(b),by=pos.getY(b),bz=pos.getZ(b);
      const cx=pos.getX(c),cy=pos.getY(c),cz=pos.getZ(c);
      const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
      if(Math.abs(det)<epsilon)continue;
      const gx=((by-ay)*(cz-az)-(cy-ay)*(bz-az))/det;
      const gz=((bx-ax)*(cy-ay)-(cx-ax)*(by-ay))/det;
      const sign=Math.sign(det);
      insert(terrain,{kind:'triangle',x0:Math.min(ax,bx,cx),x1:Math.max(ax,bx,cx),z0:Math.min(az,bz,cz),
        z1:Math.max(az,bz,cz),top:Math.max(ay,by,cy),gx,gz,k:ay-gx*ax-gz*az,slope:Math.hypot(gx,gz),
        edges:[edge(ax,az,bx,bz,sign),edge(bx,bz,cx,cz,sign),edge(cx,cz,ax,az,sign)]});
    }
  }
  function addBox(x,z,halfX,halfZ,top,yaw=0,bottom=-Infinity){
    if(!(halfX>0&&halfZ>0&&top>=bottom))return;
    const co=Math.cos(yaw),si=Math.sin(yaw);
    const ex=Math.abs(co)*halfX+Math.abs(si)*halfZ,ez=Math.abs(si)*halfX+Math.abs(co)*halfZ;
    insert(solids,{kind:'box',x,z,halfX,halfZ,top,bottom,co,si,x0:x-ex,x1:x+ex,z0:z-ez,z1:z+ez});
  }
  function addColumn(x,z,radius,top,bottom=-Infinity){
    if(!(radius>0&&top>=bottom))return;
    insert(solids,{kind:'column',x,z,radius,top,bottom,x0:x-radius,x1:x+radius,z0:z-radius,z1:z+radius});
  }
  function triangleTop(t,x,z,r){
    for(const e of t.edges)if(e.nx*x+e.nz*z+e.k < -r-epsilon)return -Infinity;
    return Math.min(t.top,t.gx*x+t.gz*z+t.k+t.slope*r);
  }
  function ground(x,z){
    const items=terrain.get(key(cell(x),cell(z)));
    let y=-Infinity;
    if(items)for(const t of items){
      if(t.top>y&&x>=t.x0-epsilon&&x<=t.x1+epsilon&&z>=t.z0-epsilon&&z<=t.z1+epsilon)
        y=Math.max(y,triangleTop(t,x,z,0));
    }
    return y===-Infinity?field(x,z):Math.max(0,y);
  }
  function footprint(item,x,z,r){
    const dx=x-item.x,dz=z-item.z;
    if(item.kind==='column')return dx*dx+dz*dz<=(r+item.radius)**2;
    const u=Math.max(0,Math.abs(dx*item.co-dz*item.si)-item.halfX);
    const v=Math.max(0,Math.abs(dx*item.si+dz*item.co)-item.halfZ);
    return u*u+v*v<=r*r+epsilon;
  }
  function fieldTop(x,z,r){
    let y=field(x,z);
    if(r>0){
      const d=r*Math.SQRT1_2;
      y=Math.max(y,field(x-r,z),field(x+r,z),field(x,z-r),field(x,z+r),
        field(x-d,z-d),field(x+d,z-d),field(x-d,z+d),field(x+d,z+d));
    }
    return y;
  }
  function surface(x,z,radius=0,ceiling=Infinity){
    const r=Math.max(0,radius);
    let y=ground(x,z);
    if(r>0){
      if(terrain.size)visit(terrain,x-r,z-r,x+r,z+r,t=>{
        if(t.top>y)y=Math.max(y,triangleTop(t,x,z,r));
      });
      else y=Math.max(y,fieldTop(x,z,r));
    }
    visit(solids,x-r,z-r,x+r,z+r,s=>{
      if(s.bottom<=ceiling&&s.top>y&&footprint(s,x,z,r))y=s.top;
    });
    return y;
  }

  // Intersect the interval with one half-space, f(start) + t*f(delta) >= 0.
  function clip(time,start,delta){
    if(Math.abs(delta)<epsilon)return start>=-epsilon;
    const t=-start/delta;
    if(delta>0)time.lo=Math.max(time.lo,t);else time.hi=Math.min(time.hi,t);
    return time.lo<=time.hi+epsilon;
  }
  function triangleSweep(t,a,dx,dy,dz,r,time){
    for(const e of t.edges){
      if(!clip(time,e.nx*a.x+e.nz*a.z+e.k+r,e.nx*dx+e.nz*dz))return false;
    }
    // Bound clearance in XZ as well as vertically for the camera near plane and wings.
    return clip(time,t.top+r-a.y,-dy)
      &&clip(time,t.gx*a.x+t.gz*a.z+t.k-a.y+r*(1+t.slope),t.gx*dx+t.gz*dz-dy);
  }
  function solidSweep(s,a,dx,dy,dz,r,time){
    if(!clip(time,s.top+r-a.y,-dy)||!clip(time,a.y-s.bottom+r,dy))return false;
    const ox=a.x-s.x,oz=a.z-s.z;
    if(s.kind==='box'){
      const u=ox*s.co-oz*s.si,v=ox*s.si+oz*s.co;
      const du=dx*s.co-dz*s.si,dv=dx*s.si+dz*s.co;
      return clip(time,s.halfX+r+u,du)&&clip(time,s.halfX+r-u,-du)
        &&clip(time,s.halfZ+r+v,dv)&&clip(time,s.halfZ+r-v,-dv);
    }
    const speed2=dx*dx+dz*dz,dist2=ox*ox+oz*oz-(s.radius+r)**2;
    if(speed2<epsilon)return dist2<=epsilon;
    const projection=ox*dx+oz*dz,disc=projection*projection-speed2*dist2;
    if(disc<0)return false;
    const d=Math.sqrt(disc);
    time.lo=Math.max(time.lo,(-projection-d)/speed2);
    time.hi=Math.min(time.hi,(-projection+d)/speed2);
    return time.lo<=time.hi+epsilon;
  }
  function fieldSweep(a,dx,dy,dz,r,limit){
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)*limit/2));
    const clearance=t=>a.y+dy*t-r-fieldTop(a.x+dx*t,a.z+dz*t,r);
    if(clearance(0)<=0)return 0;
    for(let i=1;i<=steps;i++){
      let hi=i/steps*limit;
      if(clearance(hi)>0)continue;
      let lo=(i-1)/steps*limit;
      for(let j=0;j<10;j++){const mid=(hi+lo)/2;if(clearance(mid)>0)lo=mid;else hi=mid;}
      return hi;
    }
    return null;
  }
  function sweep(from,to,padding=0){
    const dx=to.x-from.x,dy=to.y-from.y,dz=to.z-from.z,r=Math.max(0,padding);
    const x0=Math.min(from.x,to.x)-r,z0=Math.min(from.z,to.z)-r;
    const x1=Math.max(from.x,to.x)+r,z1=Math.max(from.z,to.z)+r;
    const minY=Math.min(from.y,to.y)-r,maxY=Math.max(from.y,to.y)+r;
    let best=Infinity;
    if(from.y<=r)return 0;
    if(to.y<=r)best=(from.y-r)/(-dy);
    const time={lo:0,hi:1};
    const test=s=>{
      if(best===0||s.top<minY||s.bottom>maxY)return;
      time.lo=0;time.hi=Math.min(1,best);
      const hit=s.kind==='triangle'?triangleSweep(s,from,dx,dy,dz,r,time):solidSweep(s,from,dx,dy,dz,r,time);
      if(hit)best=Math.min(best,Math.min(1,Math.max(0,time.lo)));
    };
    if(terrain.size)visit(terrain,x0,z0,x1,z1,test);
    else {
      const t=fieldSweep(from,dx,dy,dz,r,Math.min(1,best));
      if(t!==null)best=Math.min(best,t);
    }
    visit(solids,x0,z0,x1,z1,test);
    return best===Infinity?null:best;
  }
  function reset(){terrain.clear();solids.clear();queryId=0;}
  globalThis.SkyCollision=Object.freeze({reset,addTerrainMesh,addBox,addColumn,ground,surface,sweep});
})();
