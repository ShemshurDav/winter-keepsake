import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const $=id=>document.getElementById(id);
const canvas=$('space'), hash=location.hash.slice(1);
const msg=s=>{$('status').textContent=s;$('progress').hidden=true;$('splash').hidden=false};
let timer;
function flash(s){clearTimeout(timer);$('flash').hidden=false;$('flash').textContent=s;timer=setTimeout(()=>$('flash').hidden=true,2400)}
function pressed(id,v){$(id).setAttribute('aria-pressed',String(v))}
function select(head){pressed('scene',!head);pressed('faces',head)}
for(let i=1;i<=38;i++){
 const dot=document.createElement('b'),size=4+18*Math.sin(i*26.2)**4;
 dot.style.cssText='left:'+(i%2===0?94:6+0)+(14*Math.sin(i*8.7))+'%;top:'+(3+(i*29%91))+'%;width:'+size+'px;height:'+size+'px;opacity:'+(.04+.29*Math.cos(i)**6);
 document.querySelector('.dots').append(dot);
}
$('share').onclick=async()=>{
 if(navigator.share){try{await navigator.share({title:document.title,url:location.href});return}catch(err){if(err.name==='AbortError')return}}
 try{await navigator.clipboard.writeText(location.href);flash('Ссылка скопирована')}catch{prompt('Скопируйте полную ссылку',location.href)}
};
const edition=$('edition').textContent.trim();
const files={main:'winter.bin',scene:'all.bin',faces:'close.bin'};
async function load(id,key){
 const r=await fetch(files[id]+'?v='+encodeURIComponent(edition),{cache:'no-cache',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('fetch');
 const bytes=Number(r.headers.get('content-length')),reader=r.body.getReader(),blocks=[];
 let loaded=0;
 while(true){
  const {done,value}=await reader.read();if(done)break;
  blocks.push(value);loaded+=value.length;
  if(bytes&&id==='main'){$('progress').value=loaded/bytes;$('status').textContent=loaded<bytes?'Загрузка 3D · '+Math.floor(loaded/bytes*100)+' %':'Подготовка модели…'}
 }
 const all=await new Blob(blocks).arrayBuffer();
 return crypto.subtle.decrypt({name:'AES-GCM',iv:all.slice(0,12)},key,all.slice(12));
}
async function still(key){
 canvas.hidden=true;$('zoom').hidden=true;$('paint').hidden=true;document.querySelector('footer i').hidden=true;
 $('hint').textContent='Для вращения и смены цвета нужен WebGL 2. Сейчас открыты фото модели.';
 const pic=$('fallback');let current=0;
 async function show(id){
  const n=++current;
  const raw=await load(id,key);
  if(n!==current)return;
  if(pic.src)URL.revokeObjectURL(pic.src);
  pic.src=URL.createObjectURL(new Blob([raw],{type:'image/jpeg'}));
  select(id==='faces');pic.hidden=false;$('toolbar').hidden=false;$('splash').hidden=true;
 }
 for(const i of ['scene','faces'])$(i).onclick=()=>show(i).catch(()=>msg('Не удалось загрузить вид. Обновите страницу.'));
 await show('scene');
}
async function init(){
 if(!/^[A-Za-z0-9_-]{43}$/.test(hash)){$('share').hidden=true;return msg('Откройте полную ссылку на модель, включая часть после знака #.')}
 const bytes=Uint8Array.from(atob(hash.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));
 const key=await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['decrypt']);
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
 if(!gl||!window.DecompressionStream)return still(key);
 let rendering=false;
 try{
 const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(18,1,.001,8);
 camera.position.set(0,.15,.85);
 const controls=new OrbitControls(camera,canvas);
 controls.enableDamping=true;controls.dampingFactor=.15;controls.screenSpacePanning=true;
 controls.minDistance=.048;controls.maxDistance=2.8;controls.zoomSpeed=1.08;controls.rotateSpeed=.69;
 controls.zoomToCursor=true;controls.target.set(0,.095,0);controls.update();
 const zip=await load('main',key);
 const source=new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'));
 const buf=await new Response(source).arrayBuffer();
 const gltf=await new GLTFLoader().parseAsync(buf,'');
 const model=gltf.scene;scene.add(model);
 const materials=[];
 model.traverse(o=>{
  if(!o.isMesh)return;
  const m=new T.MeshStandardMaterial({vertexColors:false,color:0xeee9df,metalness:o.name==='Star'?.53:.01,roughness:o.name==='Star'?.35:.78});
  o.material=m;materials.push(m);
 });
 const hemi=new T.HemisphereLight(0xfff9f4,0xc0ad9b,1.27);scene.add(hemi);
 function light(c,v,x,y,z){const obj=new T.DirectionalLight(c,v);obj.position.set(x,y,z);scene.add(obj)}
 light(0xfff1de,2.23,-4,5,3.55);light(0xffe2b2,1.95,2,3,-4);light(0xf1f5ff,.73,4,1,2);
 const shadow=new T.Mesh(new T.PlaneGeometry(.31,.201),new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;void main(){vec2 p=(v-.5)*2.;gl_FragColor=vec4(.009,.015,.013,.59*(1.-smoothstep(.38,1.,length(p))));}'}));
 shadow.rotation.x=-Math.PI*.5;shadow.position.y=-.0002;scene.add(shadow);
 let face=false,color=false,tween=null,raf=0,mode='scene';
 const aim=new T.Vector3(),vec=new T.Vector3();
 function request(){if(!raf)raf=requestAnimationFrame(paint)}
 function paint(time){
  raf=0;
  if(tween){
   const f=Math.min(1,Math.max(0,(time-tween.start)/tween.ms));
   const u=f*f*(3-2*f);
   camera.position.lerpVectors(tween.pos,tween.to,u);
   controls.target.lerpVectors(tween.old,tween.center,u);
   if(f>=1)tween=null;else request();
  }
  if(controls.update())request();
  shadow.visible=camera.position.y>0;
  renderer.render(scene,camera);
 }
 function preset(head,animate=true){
  face=head;mode=head?'faces':'scene';select(head);
  const target=head?new T.Vector3(.02187,.16605,.01296):new T.Vector3(0,.089,0);
  // Only reserve a margin for the initial framing. Panning uses the full viewport.
  const h=canvas.clientHeight;
  const corner=matchMedia('(max-height:500px) and (orientation:landscape)').matches;
  const margin=corner?0:Math.max(h-document.querySelector('footer').getBoundingClientRect().top,document.querySelector('header').getBoundingClientRect().bottom);
  const fraction=Math.max(.55,1-2*margin/Math.max(h,1));
  const height=head?Math.max(.052/fraction,.058/camera.aspect):Math.max(.211/fraction,.163/camera.aspect);
  const distance=height*.5/Math.tan(camera.fov*Math.PI/360);
  const v=new T.Vector3(0,head?.001:.073,1).normalize().multiplyScalar(distance).add(target);
  if(!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){
   tween=null;camera.position.copy(v);controls.target.copy(target);controls.update();
  }else tween={pos:camera.position.clone(),old:controls.target.clone(),center:target,to:v,start:performance.now(),ms:540};
  request();
 }
 function resize(){
  const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
  renderer.setPixelRatio(Math.min(2.4,devicePixelRatio,Math.sqrt(2950000/(w*h))));
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(mode)preset(face,false);request();
 }
 function zoom(mult){
  tween=null;mode='';vec.subVectors(camera.position,controls.target);
  vec.setLength(T.MathUtils.clamp(vec.length()*mult,controls.minDistance,controls.maxDistance));
  camera.position.copy(controls.target).add(vec);controls.update();request()
 }
 controls.addEventListener('change',request);
 controls.addEventListener('start',()=>{mode='';tween=null});
 $('plus').onclick=()=>zoom(.76);$('minus').onclick=()=>zoom(1/.76);
 $('reset').onclick=$('scene').onclick=()=>preset(false);
 $('faces').onclick=()=>preset(true);
 $('paint').onclick=()=>{
  color=!color;pressed('paint',color);
  for(const mat of materials){mat.vertexColors=color;mat.color.set(color?0xffffff:0xeee9df);mat.needsUpdate=true}
  $('paint').querySelector('span').textContent=color?'Без цвета':'Роспись';
  flash(color?'Роспись включена':'Белый пластик');request()
 };
 canvas.ondblclick=()=>preset(!face);
 document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='+'||e.key==='=')zoom(.8);else if(e.key==='-')zoom(1.25);
  else if(e.key==='Home')preset(false);
  else if(e.key.startsWith('Arrow')){
   e.preventDefault();tween=null;mode='';const theta=new T.Spherical().setFromVector3(aim.subVectors(camera.position,controls.target));
   theta.theta+=e.key==='ArrowRight'?.12:e.key==='ArrowLeft'?-.12:0;
   theta.phi+=e.key==='ArrowUp'?-.09:e.key==='ArrowDown'?.09:0;
   camera.position.copy(aim.setFromSpherical(theta.makeSafe())).add(controls.target);controls.update();request()
  }
 });
 $('toolbar').hidden=false;$('zoom').hidden=false;
 $('hint').textContent=matchMedia('(pointer:coarse)').matches?'Один палец — вращение, два — зум и сдвиг':'Вращайте мышью · Колесо для зума · Правая кнопка для сдвига';
 new ResizeObserver(resize).observe(canvas);
 resize();paint(performance.now());rendering=true;$('splash').hidden=true;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();still(key).catch(()=>msg('Обновите страницу, чтобы восстановить 3D.'))},{once:true});
 }catch(e){if(e.name==='OperationError'||rendering)throw e;console.error(e.message);await still(key)}
}
init().catch(e=>msg(e.name==='OperationError'?'Ссылка неполная или устарела. Запросите полную ссылку.':'Модель не загрузилась. Проверьте подключение и обновите страницу.'));

