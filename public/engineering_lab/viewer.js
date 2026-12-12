/* Local WebGL2 renderer for the supplied RB22 GLB. No network libraries. */
(async function(){
const host=document.getElementById('canvas'), status=document.getElementById('status'), pins=document.getElementById('pins');
const canvas=document.createElement('canvas');canvas.setAttribute('aria-label','Rotatable RB22 car. Click a part for details.');host.append(canvas);
const gl=canvas.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:false});
if(!gl){status.textContent='WebGL 2 is unavailable. Enable browser hardware acceleration or use Edge/Chrome. The component list still works.';return;}
const vs=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;layout(location=1) in vec3 norm;layout(location=2) in vec2 uv;
uniform mat4 vp;out vec3 raw;out vec3 normal;out vec2 tex;out vec3 world;
void main(){raw=pos;world=vec3(pos.x,-pos.z,pos.y);normal=vec3(norm.x,-norm.z,norm.y);tex=uv;gl_Position=vp*vec4(world,1.0);}`;
const fs=`#version 300 es
precision highp float;
in vec3 raw;in vec3 normal;in vec2 tex;in vec3 world;uniform sampler2D base;uniform vec4 factor;uniform int matType;uniform int selectedPart;uniform bool picking;uniform vec3 eye;out vec4 color;
int region(vec3 p){float x=abs(p.x),y=p.y,z=p.z;
if(matType==1 || (x>.58 && (abs(y-1.70)<.39 || abs(y+1.73)<.39)))return 3;
if(matType==2)return 7;
if(y>2.16 && (x>.18 || z>-.43))return 0;
if(y< -2.04 && z<-.52)return 10;
if(y< -1.48 && z>-.34)return 11;
if((abs(y-1.70)<.50 || abs(y+1.73)<.35) && x>.25 && x<.64 && z>-.76)return 2;
if(y>1.0 && x<.30)return 1;
if(y>-.36 && y<.15 && x<.22 && z<-.90)return 9;
if(y>-.12 && y<.95 && x<.23 && z<-.67)return 6;
if(y>-.2 && y<1.0 && x<.22)return 7;
if(x>.37 && y<1.16 && y> -1.64 && z>-.25)return 4;
if(x>.25 && y<.87 && y> -1.55)return 5;
if(y<-.22 && x<.42)return 8;
if(y>1.1)return 1;if(y< -1.5)return 11;return 5;}
void main(){vec4 b=texture(base,tex)*factor;if(b.a<.14)discard;int r=region(raw);if(picking){color=vec4(float(r+1)/255.0,0.,0.,1.);return;}
vec3 n=normalize(normal);if(!gl_FrontFacing)n=-n;vec3 v=normalize(eye-world);float light=.58+.45*max(dot(n,normalize(vec3(3.,6.,4.))),0.)+.20*max(dot(n,normalize(vec3(-4.,3.,-5.))),0.);float spec=pow(max(dot(n,normalize(v+normalize(vec3(3.,6.,4.)))),0.),35.)*.12;vec3 col=b.rgb*light+spec; if(r==selectedPart)col=mix(col,vec3(1.,.76,.15),.12);color=vec4(col,1.);}`;
function shader(type,code){const sh=gl.createShader(type);gl.shaderSource(sh,code);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh;}
try{
const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vs));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
const u=Object.fromEntries(['vp','base','factor','matType','selectedPart','picking','eye'].map(k=>[k,gl.getUniformLocation(program,k)]));gl.uniform1i(u.base,0);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.DITHER);
const sub=(a,b)=>a.map((v,i)=>v-b[i]), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], unit=a=>a.map(v=>v/(Math.hypot(...a)||1));
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o;};
function look(eye,at){const z=unit(sub(eye,at)),x=unit(cross([0,1,0],z)),y=cross(z,x);return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];}
function proj(aspect){const f=1/Math.tan(Math.PI/9),n=.05,far=100;return [f/aspect,0,0,0,0,f,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0];}
function transform(m,p){return [0,1,2,3].map(r=>m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]);}
let az=1.05,el=.48,dist=8.4,labels=true,ready=false,dirty=true,draws=[],vp,eye;const target=[0,.46,.12];
const marker=parts.map((p,i)=>{const b=document.createElement('button');b.className='pin';b.dataset.part=i;b.textContent=String(i+1).padStart(2,'0');b.title=p.n;b.setAttribute('aria-label',p.n);b.onclick=e=>{e.stopPropagation();select(i)};b.hidden=true;pins.append(b);return b});
updateHighlight=()=>{dirty=true;};
function view(mode){const a={iso:[1.05,.48,8.4],top:[0,1.565,8.5],side:[Math.PI/2,.12,8.6],rear:[Math.PI,.27,7.8]}[mode];[az,el,dist]=a;dist*=Math.max(1,1.2/(host.clientWidth/host.clientHeight));dirty=true;}
for(const k of ['iso','top','side','rear'])document.getElementById(k).onclick=()=>view(k);
document.getElementById('reset').onclick=()=>{view('iso');select(0)};document.getElementById('toggle').onclick=e=>{labels=!labels;e.currentTarget.setAttribute('aria-pressed',String(labels));dirty=true;};
let fb=null,rb=null,fbtex=null;function resize(){const d=Math.min(devicePixelRatio||1,1.5),w=Math.max(1,Math.round(host.clientWidth*d)),h=Math.max(1,Math.round(host.clientHeight*d));if(canvas.width===w&&canvas.height===h&&fb)return;canvas.width=w;canvas.height=h;if(fb){gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);gl.deleteTexture(fbtex);}fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);fbtex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,fbtex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,fbtex,0);rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);gl.bindFramebuffer(gl.FRAMEBUFFER,null);dirty=true;}
new ResizeObserver(resize).observe(host);resize();view('iso');
function draw(pick=false){gl.bindFramebuffer(gl.FRAMEBUFFER,pick?fb:null);gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);eye=[target[0]+dist*Math.sin(az)*Math.cos(el),target[1]+dist*Math.sin(el),target[2]+dist*Math.cos(az)*Math.cos(el)];vp=mul(proj(canvas.width/canvas.height),look(eye,target));gl.useProgram(program);gl.uniformMatrix4fv(u.vp,false,vp);gl.uniform3fv(u.eye,eye);gl.uniform1i(u.picking,pick?1:0);gl.uniform1i(u.selectedPart,selected);for(const d of draws){gl.bindVertexArray(d.vao);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,d.texture);gl.uniform4fv(u.factor,d.factor);gl.uniform1i(u.matType,d.type);gl.drawElements(gl.TRIANGLES,d.count,d.indexType,0);}gl.bindVertexArray(null);if(!pick){marker.forEach((b,i)=>{let a=parts[i].a,p=transform(vp,[a[0],-a[2],a[1]]),x=p[0]/p[3],y=p[1]/p[3];b.hidden=!labels||!ready||p[3]<=0||Math.abs(x)>1||Math.abs(y)>1;b.style.left=(x+1)*50+'%';b.style.top=(1-y)*50+'%';b.style.zIndex=i===selected?'2':'1';});}}
function frame(){requestAnimationFrame(frame);if(dirty){dirty=false;draw();}}frame();
let pointers=new Map(),gesture=false,start=null,lastPinch=0;canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===1){start=[e.clientX,e.clientY];gesture=false;}else{gesture=true;lastPinch=0;}});canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const [a,b]=[...pointers.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(lastPinch>0)dist=Math.max(2.5,Math.min(22,dist*lastPinch/d));lastPinch=d;dirty=true;return;}if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)gesture=true;if(gesture){az-=(e.clientX-prev[0])*.009;el=Math.max(-1.45,Math.min(1.565,el+(e.clientY-prev[1])*.009));dirty=true;}});canvas.addEventListener('pointerup',e=>{const click=!gesture&&pointers.size===1&&ready;pointers.delete(e.pointerId);lastPinch=0;if(click){const r=canvas.getBoundingClientRect(),x=Math.floor((e.clientX-r.left)*canvas.width/r.width),y=Math.floor((r.bottom-e.clientY)*canvas.height/r.height),pixel=new Uint8Array(4);draw(true);if(x>=0&&x<canvas.width&&y>=0&&y<canvas.height)gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);gl.bindFramebuffer(gl.FRAMEBUFFER,null);if(pixel[0]>=1&&pixel[0]<=parts.length)select(pixel[0]-1);dirty=true;}});canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);gesture=true;});canvas.addEventListener('wheel',e=>{e.preventDefault();dist=Math.max(2.5,Math.min(22,dist*Math.exp(e.deltaY*.001)));dirty=true;},{passive:false});
status.textContent='Loading local RB22 geometry…';const res=await fetch(new URL('rb22.glb',document.baseURI));if(!res.ok)throw Error('rb22.glb: HTTP '+res.status);const bytes=await res.arrayBuffer(),dv=new DataView(bytes);if(dv.getUint32(0,true)!==0x46546c67)throw Error('Invalid GLB file');const jsonLen=dv.getUint32(12,true),g=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,jsonLen))),bin=28+jsonLen;
function viewBytes(i){const v=g.bufferViews[i];return new Uint8Array(bytes,bin+(v.byteOffset||0),v.byteLength);}
function attr(i){const a=g.accessors[i],v=g.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],size={5126:4,5123:2,5125:4}[a.componentType];const start=bin+(v.byteOffset||0)+(a.byteOffset||0);return new Uint8Array(bytes,start,a.count*n*size);}
const textures=new Map();function white(){let t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);return t;}const defaultTex=white();
async function texture(i){if(i==null)return defaultTex;if(textures.has(i))return textures.get(i);const task=(async()=>{const im=g.images[g.textures[i].source],blob=new Blob([viewBytes(im.bufferView)],{type:im.mimeType});let bitmap=await createImageBitmap(blob);const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap);bitmap.close();gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);return t;})();textures.set(i,task);return task;}
const prims=g.meshes[0].primitives;let loaded=0;for(const p of prims){const m=g.materials[p.material],name=m.name.toLowerCase(),b=m.pbrMetallicRoughness||{};const t=await texture(b.baseColorTexture?.index);const vao=gl.createVertexArray();gl.bindVertexArray(vao);for(const [loc,key,n] of [[0,'POSITION',3],[1,'NORMAL',3],[2,'TEXCOORD_0',2]]){const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,attr(p.attributes[key]),gl.STATIC_DRAW);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,0,0);}const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,attr(p.indices),gl.STATIC_DRAW);gl.bindVertexArray(null);draws.push({vao,texture:t,factor:b.baseColorFactor||[1,1,1,1],count:g.accessors[p.indices].count,indexType:g.accessors[p.indices].componentType,type:/sidewall|wheel_hub|discs/.test(name)?1:/steering|sw_decals|lcd|clearled/.test(name)?2:0});status.textContent='Preparing textures '+Math.round(++loaded/prims.length*100)+'%';}
ready=true;status.hidden=true;canvas.dataset.loaded='true';select(0);dirty=true;
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status.hidden=false;status.textContent='Graphics context lost. Refresh this page to restart the viewer.';});
}catch(e){console.error(e);status.hidden=false;status.textContent='Model could not load: '+e.message+' — keep all three files together.';}
})();
