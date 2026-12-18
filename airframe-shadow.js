/* A local directional shadow for the player's rigid airframe. */
(() => {
  'use strict';
  const resolution=384;

  function collectCaster(T,model,rootInverse) {
    const coordinates=[],indices=[],relative=new T.Matrix4(),vertex=new T.Vector3();
    model.traverseVisible(node=>{
      if(!node.isMesh||node.isSkinnedMesh||node.isInstancedMesh)return;
      const geometry=node.geometry,positions=geometry?.getAttribute('position');
      if(!positions)return;
      const materials=Array.isArray(node.material)?node.material:[node.material];
      const solid=m=>m?.visible&&m.isMeshStandardMaterial&&!m.transparent&&m.opacity>.98;
      if(!materials.some(solid))return;
      relative.multiplyMatrices(rootInverse,node.matrixWorld);
      const offset=coordinates.length/3;
      for(let i=0;i<positions.count;i++){
        vertex.fromBufferAttribute(positions,i).applyMatrix4(relative);
        coordinates.push(vertex.x,vertex.y,vertex.z);
      }
      const index=geometry.getIndex(),limit=index?index.count:positions.count;
      const drawStart=Math.max(0,geometry.drawRange.start),drawEnd=Math.min(limit,drawStart+geometry.drawRange.count);
      const append=(start,count)=>{
        const stop=Math.min(drawEnd,start+count);
        for(let i=Math.max(drawStart,start);i<stop;i++)indices.push(offset+(index?index.getX(i):i));
      };
      if(Array.isArray(node.material)){
        for(const g of geometry.groups)if(solid(materials[g.materialIndex]))append(g.start,g.count);
      }else append(0,limit);
    });
    const result=new T.BufferGeometry();
    result.setAttribute('position',new T.Float32BufferAttribute(coordinates,3));result.setIndex(indices);
    if(indices.length){result.computeBoundingBox();result.computeBoundingSphere();}
    return result;
  }

  const vertexHeader=`
    uniform mat4 airSunProjection;
    uniform mat4 airRootInverse;
    uniform vec3 airPartOrigin;
    varying vec4 airSunCoord;
  `;
  const vertexProject=`
    #include <project_vertex>
    mat4 airRootFromPart=airRootInverse*modelMatrix;
    vec4 airLocal=airRootFromPart*vec4(transformed,1.);
    airSunCoord=airSunProjection*airLocal;
    // A later clone using this material must never sample the player's shadow.
    airSunCoord.w=distance(airRootFromPart[3].xyz,airPartOrigin)<.04?1.:0.;
  `;
  const fragmentHeader=`
    uniform sampler2D airSunDepth;
    varying vec4 airSunCoord;
    float airDirectVisibility(){
      vec3 p=airSunCoord.xyz*.5+.5;
      const float pixel=1./384.;
      vec3 sx=dFdx(p),sy=dFdy(p);
      if(airSunCoord.w<.5||any(lessThan(p,vec3(0.)))||any(greaterThan(p,vec3(1.))))return 1.;
      // Compare on the receiver plane at each nearest texel center. A flat
      // wing facing the sun should not cast a stippled shadow onto itself.
      float det=sx.x*sy.y-sx.y*sy.x;
      vec2 slope=abs(det)>1.e-11?vec2(sx.z*sy.y-sy.z*sx.y,sx.x*sy.z-sy.x*sx.z)/det:vec2(0.);
      float shade=0.;
      for(int j=-1;j<=1;j++){
        for(int i=-1;i<=1;i++){
          vec2 delta=vec2(float(i),float(j))*pixel*1.13;
          vec2 uv=p.xy+delta;
          vec2 center=(floor(uv/pixel)+.5)*pixel;
          float receiver=p.z+clamp(dot(slope,center-p.xy),-.017,.017)-.00056;
          float z=texture2D(airSunDepth,uv).r;
          float weight=(i==0?2.:1.)*(j==0?2.:1.);
          shade+=weight*smoothstep(z-.00024,z+.00024,receiver);
        }
      }
      return 1.-shade*(.82/16.);
    }
  `;
  const directLight=`
    #include <lights_fragment_end>
    float airVisibility=airDirectVisibility();
    reflectedLight.directDiffuse*=airVisibility;
    reflectedLight.directSpecular*=airVisibility;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect*=airVisibility;
    #endif
    #ifdef USE_SHEEN
      sheenSpecularDirect*=airVisibility;
    #endif
  `;

  function create(T,renderer,model,sunVector) {
    const noop={update:()=>false,dispose(){}};
    if(!renderer.capabilities.isWebGL2&&!renderer.extensions.has('WEBGL_depth_texture'))return noop;
    model.updateWorldMatrix(true,true);
    const inverse=new T.Matrix4().copy(model.matrixWorld).invert();
    const caster=collectCaster(T,model,inverse);
    if(!caster.getIndex().count){caster.dispose();return noop;}

    const target=new T.WebGLRenderTarget(resolution,resolution,{depthBuffer:true,stencilBuffer:false,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false});
    target.depthTexture=new T.DepthTexture(resolution,resolution,T.UnsignedShortType);
    target.depthTexture.format=T.DepthFormat;target.depthTexture.minFilter=T.NearestFilter;
    target.depthTexture.magFilter=T.NearestFilter;
    target.texture.generateMipmaps=false;target.texture.name='airframe depth target';
    const depthMaterial=new T.MeshDepthMaterial({side:T.DoubleSide,blending:T.NoBlending,colorWrite:false});
    const shadowScene=new T.Scene(),occluder=new T.Mesh(caster,depthMaterial);shadowScene.add(occluder);
    const center=caster.boundingSphere.center.clone(),radius=Math.max(1,caster.boundingSphere.radius*1.05);
    const sunCamera=new T.OrthographicCamera(-radius,radius,radius,-radius,radius*.5,radius*3.5);
    const localSun=new T.Vector3(),previousSun=new T.Vector3(),projection=new T.Matrix4();
    const uniforms={airSunDepth:{value:target.depthTexture},airSunProjection:{value:projection},airRootInverse:{value:inverse}};
    const installed=[],copies=[];
    const relative=new T.Matrix4();
    model.traverse(node=>{
      if(!node.isMesh)return;
      const original=node.material;
      const partOrigin=new T.Vector3().setFromMatrixPosition(relative.multiplyMatrices(inverse,node.matrixWorld));
      function receive(source){
        if(!source?.isMeshStandardMaterial)return source;
        const m=source.clone(),compile=source.onBeforeCompile,key=source.customProgramCacheKey();
        m.name=source.name;m.customProgramCacheKey=()=>key+'|sky-airframe-depth-v1';
        m.onBeforeCompile=function(shader,webgl){
          compile.call(this,shader,webgl);
          Object.assign(shader.uniforms,uniforms,{airPartOrigin:{value:partOrigin}});
          shader.vertexShader=vertexHeader+shader.vertexShader.replace('#include <project_vertex>',vertexProject);
          shader.fragmentShader=fragmentHeader+shader.fragmentShader.replace('#include <lights_fragment_end>',directLight);
        };
        copies.push(m);return m;
      }
      const replacement=Array.isArray(original)?original.map(receive):receive(original);
      if(replacement!==original){node.material=replacement;installed.push({node,original,replacement});}
    });
    let initialized=false,disposed=false,timeSinceDraw=1,previousTime=performance.now();
    const minChange=Math.cos(.22*Math.PI/180),snapChange=Math.cos(20*Math.PI/180);
    function update(dt){
      if(disposed)return false;
      const now=performance.now();
      timeSinceDraw+=Number.isFinite(dt)?Math.max(0,dt):Math.min(.5,(now-previousTime)/1000);
      previousTime=now;
      if(!model.visible)return false;
      model.updateWorldMatrix(true,false);inverse.copy(model.matrixWorld).invert();
      localSun.copy(sunVector).transformDirection(inverse);
      if(localSun.lengthSq()<.5)return false;
      const change=localSun.dot(previousSun);
      if(initialized&&(change>minChange||(timeSinceDraw<1/30&&change>snapChange)))return false;
      sunCamera.position.copy(center).addScaledVector(localSun,radius*2);
      sunCamera.up.set(0,1,0);
      if(Math.abs(localSun.y)>.97)sunCamera.up.set(0,0,1);
      sunCamera.lookAt(center);sunCamera.updateMatrixWorld(true);
      projection.multiplyMatrices(sunCamera.projectionMatrix,sunCamera.matrixWorldInverse);
      const saved=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      const auto=renderer.autoClear,xr=renderer.xr.enabled,shadows=renderer.shadowMap.enabled;
      try{
        renderer.autoClear=false;renderer.xr.enabled=false;renderer.shadowMap.enabled=false;
        renderer.setRenderTarget(target);renderer.clear(false,true,false);renderer.render(shadowScene,sunCamera);
      }finally{
        renderer.setRenderTarget(saved,face,mip);renderer.autoClear=auto;renderer.xr.enabled=xr;renderer.shadowMap.enabled=shadows;
      }
      previousSun.copy(localSun);initialized=true;timeSinceDraw=0;return true;
    }
    function dispose(){
      if(disposed)return;disposed=true;
      for(const {node,original,replacement} of installed)if(node.material===replacement)node.material=original;
      for(const mat of copies)mat.dispose();
      caster.dispose();depthMaterial.dispose();target.dispose();
    }
    return {update,dispose};
  }
  window.SkyAirframeShadow={create};
})();
