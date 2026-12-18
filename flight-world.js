/* Visual markers share the same world coordinates as the simulation and camera. */
(() => {
  'use strict';
  class SkyCourseWorld {
    constructor(T,scene,plane){
      this.T=T;
      this.root=new T.Group();
      this.root.name='flight-events';
      scene.add(this.root);
      this.gates=[0,1,2].map(i=>this.makeGate(i));
      this.buoy=this.makeBeacon();
      this.escort=new T.Mesh(new T.RingGeometry(.989,1,100),new T.MeshBasicMaterial({
        color:0x89f9e9,side:T.DoubleSide,transparent:true,opacity:.58,toneMapped:false,depthWrite:false
      }));
      this.escort.rotation.x=-Math.PI/2;
      this.root.add(this.escort);
      this.rain=this.makeRain();
      this.aircraft=plane;
      const helper=new T.Object3D();
      this.helper=helper;
      const dot=new T.IcosahedronGeometry(1,1);
      this.dots=new T.InstancedMesh(dot,new T.MeshBasicMaterial({color:0xd9ffed,transparent:true,opacity:.68,depthWrite:false}),16);
      this.dots.frustumCulled=false;this.root.add(this.dots);
      this.mist=this.makeMist();
      this.aircraft.add(this.mist);
      this.reset();
    }
    reset(){
      for(const ring of this.gates)ring.visible=false;
      this.dots.visible=this.buoy.visible=this.escort.visible=false;
      if(this.ghost)this.ghost.visible=false;
    }
    makeGate(index){
      const T=this.T;
      const group=new T.Group();
      const finish=index===0;
      const material=new T.MeshBasicMaterial({color:finish?0xffc36a:0xa5fbeb,transparent:true,opacity:finish?.97:.52,depthWrite:false,toneMapped:false});
      const strip=new T.MeshBasicMaterial({color:0x122f3e,transparent:true,opacity:finish?.72:.32,depthWrite:false});
      const add=(geo,mat)=>{
        const mesh=new T.Mesh(geo,mat);group.add(mesh);return mesh;
      };
      const ring=add(new T.TorusGeometry(1,finish?.018:.012,6,96),material);
      ring.renderOrder=3;
      add(new T.TorusGeometry(1.012,.031,6,96),strip).renderOrder=1;
      const halo=new T.MeshBasicMaterial({color:material.color,transparent:true,opacity:finish?.18:.075,blending:T.AdditiveBlending,depthWrite:false});
      add(new T.TorusGeometry(1,.052,5,80),halo).renderOrder=2;
      const tick=new T.BoxGeometry(.026,.11,.026);
      for(let i=0;i<8;i++){
        const angle=Math.PI*i/4;
        const marker=add(tick,material);
        marker.position.set(Math.sin(angle)*1.045,Math.cos(angle)*1.045,0);
        marker.rotation.z=-angle;marker.renderOrder=4;
      }
      const core=new T.MeshBasicMaterial({color:0xffe7ac,transparent:true,opacity:.77,depthWrite:false,toneMapped:false});
      if(finish){
        const arc=new T.TorusGeometry(.40,.007,4,12,.60);
        for(let i=0;i<4;i++)add(arc,core).rotation.z=Math.PI*.5*i+.49;
      }
      group.userData={material,halo};
      this.root.add(group);
      return group;
    }
    makeBeacon(){
      const T=this.T,g=new T.Group();
      const orange=new T.MeshBasicMaterial({color:0xff7729,toneMapped:false});
      const rubber=new T.MeshStandardMaterial({color:0x323a3c});
      const raft=new T.Mesh(new T.TorusGeometry(4.7,.95,8,12),orange);
      raft.rotation.x=Math.PI/2;raft.position.y=1.25;g.add(raft);
      const deck=new T.Mesh(new T.CylinderGeometry(4,4,.6,12),rubber);
      deck.position.y=1.05;g.add(deck);
      const mast=new T.Mesh(new T.CylinderGeometry(.11,.15,6,6),rubber);
      mast.position.set(2.7,3.2,0);g.add(mast);
      const flag=new T.Mesh(new T.BoxGeometry(2.3,1.4,.11),orange);
      flag.position.set(3.8,5.64,0);g.add(flag);
      const tex=document.createElement('canvas');tex.width=tex.height=96;
      const ctx=tex.getContext('2d'),grad=ctx.createRadialGradient(48,48,3,48,48,47);
      grad.addColorStop(0,'#fff');grad.addColorStop(.54,'#fffa');grad.addColorStop(1,'#fff0');
      ctx.fillStyle=grad;ctx.fillRect(0,0,96,96);
      const smoke=new T.CanvasTexture(tex),puffs=[];
      for(let i=0;i<16;i++){
        const plume=new T.Sprite(new T.SpriteMaterial({map:smoke,color:0xff862b,transparent:true,depthWrite:false,toneMapped:false}));
        g.add(plume);puffs.push(plume);
      }
      const ring=new T.Mesh(new T.RingGeometry(105,107,96),new T.MeshBasicMaterial({color:0xffac49,side:T.DoubleSide,transparent:true,opacity:.55,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;ring.position.y=1;g.add(ring);
      g.userData={puffs,ring};this.root.add(g);return g;
    }
    makeMist(){
      const T=this.T,group=new T.Group();
      const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
      const c=canvas.getContext('2d'),gradient=c.createRadialGradient(64,64,3,64,64,63);
      gradient.addColorStop(0,'#ffffffe0');gradient.addColorStop(.46,'#d4e6f364');gradient.addColorStop(1,'#dbefff00');
      c.fillStyle=gradient;c.fillRect(0,0,128,128);
      const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide});
      const wing=new T.PlaneGeometry(3.9,7.1);
      wing.rotateX(-Math.PI/2);
      for(const side of [-1,1]){
        const mesh=new T.Mesh(wing,mat);
        mesh.position.set(side*3.28,.40,1.22);mesh.rotation.y=side*.71;group.add(mesh);
      }
      group.userData.mat=mat;return group;
    }
    makeRain(){
      const T=this.T,geometry=new T.BufferGeometry(),seeds=[];
      let n=47;
      const rand=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
      for(let i=0;i<950;i++){
        const x=rand(),y=rand(),z=rand();
        seeds.push(x,y,z,0,x,y,z,1);
      }
      geometry.setAttribute('drop',new T.Float32BufferAttribute(seeds,4));
      geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(950*6),3));
      const material=new T.ShaderMaterial({
        uniforms:{time:{value:0},density:{value:0}},
        transparent:true,depthWrite:false,
        vertexShader:`
          attribute vec4 drop;
          uniform float time;
          varying float fade;
          void main(){
            vec3 span=vec3(110.,95.,110.);
            vec3 drift=vec3(-9.,-41.,3.);
            vec3 q=mod(drop.xyz*span+time*drift-cameraPosition,span)-span*.5;
            q+=drift*.040*drop.w;
            fade=(1.-smoothstep(23.,47.,length(q)))*smoothstep(3.,12.,length(q));
            gl_Position=projectionMatrix*viewMatrix*vec4(q+cameraPosition,1.);
          }`,
        fragmentShader:`
          varying float fade;
          uniform float density;
          void main(){
            gl_FragColor=vec4(.72,.84,.93,fade*density);
          }`
      });
      const rain=new T.LineSegments(geometry,material);
      rain.frustumCulled=false;this.root.add(rain);return rain;
    }
    showGhost(s){
      const frame=SkyRush.ghost(s);
      if(!frame)return;
      const T=this.T;
      if(!this.ghost){
        const group=new T.Group();
        const mat=new T.MeshBasicMaterial({color:0x90e9ff,transparent:true,opacity:.23,depthWrite:false});
        this.aircraft.updateWorldMatrix(true,true);
        const inv=this.aircraft.matrixWorld.clone().invert();
        this.aircraft.traverse(child=>{
          if(!child.isMesh||!child.material.normalMap||!child.material.roughnessMap)return;
          const mesh=new T.Mesh(child.geometry,mat);
          mesh.applyMatrix4(new T.Matrix4().multiplyMatrices(inv,child.matrixWorld));group.add(mesh);
        });
        this.root.add(group);this.ghost=group;
      }
      const [,x,y,z,yaw,pitch,roll]=frame;
      this.ghost.position.set(x,y,z);this.ghost.rotation.set(pitch,-yaw,roll,'YXZ');
      this.ghost.visible=Math.hypot(x-s.player.x,y-s.player.y,z-s.player.z)>14;
    }
    update(s){
      this.reset();
      this.rain.visible=s.mode!=='menu'&&s.operationId==='storm';
      if(this.rain.visible){
        this.rain.material.uniforms.time.value=s.elapsed;
        this.rain.material.uniforms.density.value=(s.comfortMode?.14:.26)*(s.phase===3?.58:1);
      }
      const p=s.player;
      const amount=Math.min(1,Math.max(0,(Math.abs(p.turnRate)-.55)*1.12)+(p.boost?.29:0));
      this.mist.visible=amount>0&&!s.inspectCamera;
      this.mist.userData.mat.opacity=amount*.26;
      if(s.mode==='menu'||s.inspectCamera)return;
      const ship=s.allies?.find(unit=>unit.type==='convoy');
      if(ship?.guideRadius&&!ship.arrived){
        this.escort.visible=true;
        this.escort.position.set(ship.x,.68,ship.z);
        this.escort.scale.setScalar(ship.guideRadius);
        this.escort.material.opacity=ship.guiding?.74:.39;
      }
      if(s.rescue){
        const call=s.rescue,g=this.buoy;
        g.visible=true;g.position.set(call.x,.34*Math.sin(s.elapsed*2.8),call.z);
        const {puffs,ring}=g.userData;
        ring.material.color.setHex(call.active?0xffac49:0x69ffce);
        for(let i=0;i<puffs.length;i++){
          const f=(i/puffs.length+s.elapsed*.19)%1,t=f*5;
          const puff=puffs[i],width=9+f*25;
          puff.position.set(2+f*f*23+Math.sin(t*4)*f*5,5+f*76,Math.sin(t*3)*f*4);
          puff.scale.set(width,width*1.24,1);puff.material.opacity=(1-f)*.79*(call.active?1:call.life/5);
        }
      }
      const r=s.race;if(!r||r.index>=r.gates.length)return;
      this.showGhost(s);
      let n=0;
      this.gates.forEach((ring,i)=>{
        const g=r.gates[r.index+i];if(!g)return;
        ring.visible=true;ring.position.set(g.x,g.y,g.z);ring.rotation.y=-g.yaw;
        ring.scale.setScalar(g.r);
        const color=i?0x7beddc:r.index===r.gates.length-1?0xbfff91:0xffbd50;
        ring.userData.material.color.setHex(color);ring.userData.halo.color.setHex(color);
        const prev=r.gates[r.index+i-1];
        if(!prev||!i)return;
        for(let k=1;k<=8;k++){
          const f=k/9;
          this.helper.position.set(prev.x+(g.x-prev.x)*f,prev.y+(g.y-prev.y)*f,prev.z+(g.z-prev.z)*f);
          this.helper.scale.setScalar(i===1?1.85:1.26);this.helper.updateMatrix();
          this.dots.setMatrixAt(n++,this.helper.matrix);
        }
      });
      this.dots.count=n;this.dots.visible=n>0;this.dots.instanceMatrix.needsUpdate=true;
    }
    dispose(){
      this.root.removeFromParent();this.mist.removeFromParent();
      const assets=new Set();
      for(const group of [this.root,this.mist]){
        group.traverse(obj=>{
          if(obj.geometry&&obj.parent!==this.ghost&&!obj.isSprite)assets.add(obj.geometry);
          if(obj.material)assets.add(obj.material);
          if(obj.material?.map)assets.add(obj.material.map);
        });
      }
      this.dots.dispose();for(const item of assets)item.dispose();
    }
  }
  window.SkyCourseWorld=SkyCourseWorld;
})();
