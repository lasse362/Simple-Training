// 3D-Muskelansicht für ltfi (eigener Code auf Basis von Three.js, MIT). Modell: koerper.glb, siehe LIZENZ-modell.txt
import * as THREE from './three.module.min.js';
import {GLTFLoader} from './GLTFLoader.js';
import {OrbitControls} from './OrbitControls.js';
import {MeshoptDecoder} from './meshopt_decoder.module.js';
import {M,PART} from './muskeln.js';

// App-Gruppe → Muskeln im Modell (genaue IDs, keine Präfixe)
const KOPF=new Set(['Kopf','Auge']);
export const GROUPS={
 'Brust':['pectoralis-major','pectoralis-minor','serratus-anterior'],
 'Schultern':['deltoid','infraspinatus','supraspinatus','teres-minor','subscapularis'],
 'Trizeps':['triceps-brachii','anconeus'],
 'Bizeps':['biceps-brachii','brachialis','brachioradialis','coracobrachialis'],
 'Oberer Rücken':['trapezius','rhomboid-major','rhomboid-minor'],
 'Latissimus':['latissimus-dorsi','teres-major'],
 'Unterer Rücken':['iliocostalis-lumborum','iliocostalis-thoracis','longissimus-thoracis','spinalis-thoracis','multifidus-lumborum','quadratus-lumborum'],
 'Bauch / Rumpf':['rectus-abdominis','external-abdominal-oblique','internal-abdominal-oblique','transversus-abdominis','pyramidalis','iliacus','psoas-major','tensor-fasciae-latae','sartorius'],
 'Gesäß':['gluteus-maximus','gluteus-medius','gluteus-minimus'],
 'Oberschenkel vorne':['rectus-femoris','vastus-lateralis','vastus-medialis','vastus-intermedius'],
 'Oberschenkel hinten':['biceps-femoris','semimembranosus','semitendinosus','adductor-longus','adductor-brevis','adductor-magnus','adductor-minimus','gracilis','pectineus'],
 'Waden':['gastrocnemius','soleus','plantaris'],
 'Unterarme':['flexor-carpi-radialis','flexor-carpi-ulnaris','palmaris-longus','flexor-digitorum-superficialis','flexor-digitorum-profundus','flexor-pollicis-longus','pronator-teres','pronator-quadratus','supinator','extensor-carpi-radialis-longus','extensor-carpi-radialis-brevis','extensor-carpi-ulnaris','extensor-digitorum','extensor-digiti-minimi','extensor-indicis','abductor-pollicis-longus','extensor-pollicis-longus','extensor-pollicis-brevis']};
const G_OF={};for(const g in GROUPS)for(const i of GROUPS[g])G_OF[i]=g;

// Farben: untrainiert = natürliches Muskelrot, trainiert = Orange bis Gelb
export const STOPS=[[0,'#bd8d7d'],[.12,'#c9654a'],[.4,'#ea6a26'],[.7,'#ff9a1f'],[1,'#ffd23a']];
const ST=STOPS.map(([t,c])=>[t,new THREE.Color(c)]),TENDON='#e6decf',BONE='#e6dcc8',KNORPEL='#cfd6d4',AUGE='#f7f5f0',IRIS='#5b7f95',SEL=new THREE.Color('#924434');
function heat(t){t=Math.max(0,Math.min(1,t));for(let i=1;i<ST.length;i++)if(t<=ST[i][0]){const [a,ca]=ST[i-1],[b,cb]=ST[i];return ca.clone().lerp(cb,(t-a)/(b-a))}return ST[ST.length-1][1].clone()}
export const heatHex=t=>'#'+heat(t).getHexString();
// kleine feste Helligkeits-Unterschiede, damit benachbarte Muskeln sich voneinander abheben
const jit=id=>{let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;return 1+((h%100)/100-.5)*.2};
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
// ---------- Muskelfasern (eigener Shader-Zusatz) ----------
// _faser.xyz ist entlang einer Muskelfaser gleich: Rauschen darüber ergibt Linien genau im Faserverlauf. _faser.w = Abstand zur Sehne.
const GRAU={value:0};
const RAUSCH=`float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
const RAND=`{float rn=abs(dot(normalize(normal),normalize(vViewPosition)));diffuseColor.rgb*=mix(.42,1.,smoothstep(.02,.55,rn));}`;
function faser(mat,uG){mat.userData.grau=uG;const uS=mat.userData.sehne={value:new THREE.Color(TENDON)};
 mat.onBeforeCompile=s=>{s.uniforms.uSehne=uS;s.uniforms.uGrau=uG;
  s.vertexShader='attribute vec4 _faser;varying vec4 vFas;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFas=vec4(_faser.xyz*500.,_faser.w*40.);');
  s.fragmentShader='varying vec4 vFas;uniform vec3 uSehne;uniform float uGrau;\n'+RAUSCH+s.fragmentShader
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 q=vFas.xyz;float fw=length(fwidth(q))*.6;
   vec3 fq=fw*vec3(.2,.5,1.25),k=1.-smoothstep(vec3(.3),vec3(.9),fq);
   float n1=vn(q*.2+7.),n2=vn(q*.5+31.),n3=vn(q*1.25+3.),n4=vn(q*.07+11.);
   // Furchen zwischen Faserbündeln: schmale Linien, wo das Rauschen die Mitte kreuzt
   float f1=1.-smoothstep(0.,.12+fq.x,abs(n1-.5)),f2=1.-smoothstep(0.,.15+fq.y,abs(n2-.5)),f3=1.-smoothstep(0.,.28+fq.z*.5,abs(n3-.5));
   float zack=(n2-.5)*17.+(n3-.5)*10.*k.z+(n1-.5)*8.;
   float w=.35+fw*.7,fl=smoothstep(-w,w,vFas.w+zack*smoothstep(0.,3.,40.-abs(vFas.w)));
   float tief=f1*.55*k.x+f2*.4*k.y+f3*.3*k.z;
   // Relief: Höhe an zwei Nachbarpunkten berechnen statt Pixelblöcke zu vergleichen
   #define FH(p) -((1.-smoothstep(0.,.2+fq.x,abs(vn((p)*.2+7.)-.5)))*.5*k.x+(1.-smoothstep(0.,.24+fq.y,abs(vn((p)*.5+31.)-.5)))*.28*k.y)
   float st=.0007*mix(.55,1.,fl),h0=FH(q),hx=(FH(q+dFdx(q))-h0)*st,hy=(FH(q+dFdy(q))-h0)*st;
   vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),R1=cross(sy,normal),R2=cross(normal,sx);float dt=dot(sx,R1)*faceDirection;
   vec3 gr=sign(dt)*(hx*R1+hy*R2);normal=normalize(abs(dt)*normal-gr);
   vec3 fleisch=mix(diffuseColor.rgb,vec3(.584,.498,.434),uGrau)*(1.-.3*tief)*(1.+(n4-.5)*.22+(n3-.5)*.16*k.z),sehne=uSehne*(1.-.3*tief)*(1.+(n2-.5)*.12*k.y);
   diffuseColor.rgb=mix(sehne,fleisch,fl);`+RAND+`
`)};
 mat.customProgramCacheKey=()=>'faser';return mat}
function knochen(mat){mat.onBeforeCompile=s=>{s.uniforms.uGrau=GRAU;s.fragmentShader='uniform float uGrau;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+RAND)};mat.customProgramCacheKey=()=>'knochen';return mat}
const keyOf=(id,p)=>id+'|'+(p||'');
const nodeOf=o=>{for(;o;o=o.parent)if(o.userData&&o.userData.kind)return o;return null};

// api: level(gruppe)→0..1 · line(gruppe)→Text · exs(gruppe)→[Übungen] · picked(gruppe|null) · hidden()→bool
export function create(root,api){
 const q=s=>root.querySelector(s),stage=q('.m3s'),canvas=q('canvas'),load=q('.m3load'),tip=q('.m3tip');
 let renderer;try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true})}catch(e){throw new Error('webgl')}
 const prV=Math.min(devicePixelRatio||1,2);let prL=prV,prJ=prV,lz=0,mit=16;renderer.setPixelRatio(prV); /* langsames Gerät: beim Bewegen gröber zeichnen, im Stand wieder scharf */ const setPr=p=>{if(Math.abs(p-prJ)<.01)return;prJ=p;renderer.setPixelRatio(p);renderer.setSize(W,H,false)};renderer.outputColorSpace=THREE.SRGBColorSpace;
 const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(30,1,.01,100);
 scene.add(new THREE.HemisphereLight(0xffffff,0x7a6a62,1.9));
 const k1=new THREE.DirectionalLight(0xfff4ea,1.7);k1.position.set(1.2,2,3);scene.add(k1);
 const k2=new THREE.DirectionalLight(0xffffff,1);k2.position.set(-2,1.2,-3);scene.add(k2);
 const ctl=new OrbitControls(cam,canvas);
 ctl.enableDamping=true;ctl.minPolarAngle=.2;ctl.maxPolarAngle=Math.PI-.2;ctl.zoomToCursor=true;ctl.enablePan=true;ctl.screenSpacePanning=true;
 let center=new THREE.Vector3(),dist=3,front=1,needs=true,W=1,H=1,vOff=0,vTo=0,fly=null,raf=0,ready=false;
 let sel=null,selG=null,layer='all',face=false,iso=null;const hidden=new Set(),nodes=[],meshes=[];
 const wake=()=>{needs=true;run()};
 ctl.addEventListener('change',()=>{needs=true});ctl.addEventListener('start',()=>{fly=null;run()});
 function resize(){const r=stage.getBoundingClientRect();if(!r.width||!r.height)return;W=r.width;H=r.height;renderer.setSize(W,H,false);cam.aspect=W/H;cam.updateProjectionMatrix();wake()}
 new ResizeObserver(resize).observe(stage);
 const seen=()=>stage.isConnected&&stage.offsetParent!==null&&!document.hidden;
 // läuft nur, solange die Ansicht zu sehen ist und sich etwas bewegt (Akku)
 let idle=0,scharf=false;
 function run(){if(!raf&&seen()){idle=0;raf=requestAnimationFrame(loop)}}
 function loop(){raf=0;if(!seen())return;
  if(fly){const k=Math.min(1,(performance.now()-fly.t0)/450),e=1-(1-k)**3;ctl.target.lerpVectors(fly.fT,fly.toT,e);cam.position.lerpVectors(fly.fC,fly.toC,e);needs=true;if(k>=1)fly=null}
  if(Math.abs(vTo-vOff)>.5){vOff+=(vTo-vOff)*.2;needs=true}else if(vOff!==vTo){vOff=vTo;needs=true}
  if(needs){if(vOff>0)cam.setViewOffset(W,H,0,vOff,W,H);else cam.clearViewOffset()}
  const jetzt=performance.now(),dz=jetzt-lz;lz=jetzt;
  if(ctl.update()||needs){if(idle===0&&dz<400){mit+=(dz-mit)*.15;if(mit>28&&prL>1){prL=Math.max(1,prL*.85);mit=20}}if(dz<400&&!scharf)setPr(prL);scharf=false;renderer.render(scene,cam);needs=false;idle=0}
  else if(++idle===10&&prJ<prV){setPr(prV);renderer.render(scene,cam);scharf=true}
  if(idle<30)raf=requestAnimationFrame(loop)}
 ['pointerdown','pointermove','wheel','touchstart'].forEach(t=>canvas.addEventListener(t,run,{passive:true}));
 document.addEventListener('visibilitychange',wake);canvas.addEventListener('webglcontextrestored',wake);

 function paint(){const aktiv=!!(sel||selG);GRAU.value=aktiv?1:0;
  for(const m of meshes){const s=sel?m.id===sel.id:!!selG&&m.group===selG,voll=sel?s&&(m.part||'')===(sel.part||''):s;
   const c=heat(m.group?api.level(m.group):0);if(voll&&sel)c.copy(SEL);else if(s&&sel)c.lerp(SEL,.55);
   m.mesh.material.color.copy(c).multiplyScalar(m.j);m.mesh.material.userData.sehne.value.set(voll&&sel&&/^Kein Muskel/.test((M[m.id]||[])[3])?'#cf9a58':TENDON);m.mesh.material.userData.grau.value=!aktiv||voll?0:s?.35:.94}wake()}
 function vis(){for(const o of nodes){const d=o.userData;let v=true;
   if(layer==='deep'&&d.layer==='superficial')v=false;
   if(layer==='bone'&&d.kind!=='bone')v=false;
   if(face&&d.kind==='head')v=false;
   if(face&&d.kind==='muscle'&&KOPF.has((M[d.id]||[])[2]))v=false;
   if(d.kind==='muscle'&&hidden.has(keyOf(d.id,d.part)))v=false;
   if(iso)v=d.kind==='bone'||(d.kind==='muscle'&&iso.has(keyOf(d.id,d.part)));
   o.visible=v}
  const r=q('[data-m3=reset]');r.hidden=!hidden.size&&!iso;r.textContent=iso?'Alles zeigen':'Alle einblenden ('+hidden.size+')';wake()}
 const press=(s,f)=>root.querySelectorAll(s).forEach(b=>{const on=f(b);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 function view(dir){fly=null;vTo=vOff=0;cam.clearViewOffset();cam.position.set(center.x,center.y+dist*.05,center.z+front*dir*dist);ctl.target.copy(center);ctl.update();press('[data-m3v]',b=>+b.dataset.m3v===dir);wake()}
 function setLayer(l){layer=l;press('[data-m3l]',b=>b.dataset.m3l===l)}
 function closeTip(){tip.hidden=true;tip.innerHTML='';vTo=0;wake()}
 function clear(){sel=null;closeTip();paint()}
 const gKeys=g=>meshes.filter(m=>m.group===g).map(m=>keyOf(m.id,m.part));
 const isoK=k=>{iso=new Set(k);sel=null;closeTip();paint();vis()},hideK=k=>{k.forEach(x=>hidden.add(x));sel=null;closeTip();paint();vis()};
 function acts(host,g,one){const b=(t,f)=>{const x=el('button',null,t);x.type='button';x.onclick=f;host.append(x)};
  if(one)b('Isolieren',()=>isoK([one]));if(g)b(g+' isolieren',()=>isoK(gKeys(g)));if(one)b('Ausblenden',()=>hideK([one]));if(g)b(g+' ausblenden',()=>hideK(gKeys(g)))}
 function card(id,part,cy){sel={id,part};selG=null;api.picked(null);paint();
  const I=M[id]||[id,'','','',''],g=G_OF[id]||null,nd=meshes.find(m=>m.id===id);tip.innerHTML='';
  const x=el('button','m3x','×');x.type='button';x.setAttribute('aria-label','Schließen');x.onclick=clear;
  const dl=el('dl'),add=(t,v)=>{if(v)dl.append(el('dt',null,t),el('dd',null,v))};
  add('Was er macht',I[3]);add('Arbeitet mit',I[4]);
  if(g){add('In deinem Training',api.line(g));add('Trainiert vor allem bei',api.exs(g).join(', '))}
  else add('In deinem Training','Wird keiner Muskelgruppe zugerechnet.');
  const a=el('div','m3acts');acts(a,g,keyOf(id,part));
  tip.append(x,el('b',null,I[0]),el('span','m3lat',I[1]+(part&&PART[part]?' · '+(part==='transverse-part'&&id==='arytenoid'?'querer Teil':PART[part]):'')),el('span','m3lat',I[2]+' · '+(nd&&nd.node.userData.layer==='deep'?'tief':'oberflächlich')),dl,a);
  tip.hidden=false;tip.scrollTop=0;
  // Karte liegt unten: Modell so weit hochschieben, dass der Muskel darüber sichtbar bleibt
  if(cy!=null)vTo=Math.max(0,vOff+(cy-.25)*H);wake()}

 const ray=new THREE.Raycaster(),pt=new THREE.Vector2();let down=null,last=null,tT=0,many=false;const act=new Set();
 canvas.addEventListener('pointerdown',e=>{act.add(e.pointerId);many=act.size>1;down=many?null:[e.clientX,e.clientY]});
 const off=e=>{act.delete(e.pointerId)};canvas.addEventListener('pointercancel',off);
 canvas.addEventListener('pointerup',e=>{off(e);if(!ready||many||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>8)return;
  const r=canvas.getBoundingClientRect(),X=e.clientX,Y=e.clientY;pt.set((X-r.left)/r.width*2-1,-(Y-r.top)/r.height*2+1);ray.setFromCamera(pt,cam);
  const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true},hit=ray.intersectObjects(scene.children,true).find(h=>shown(h.object)),now=performance.now();clearTimeout(tT);
  if(hit&&last&&now-last.t<350&&Math.hypot(X-last.x,Y-last.y)<30){const d=cam.position.clone().sub(ctl.target).normalize();fly={t0:now,fT:ctl.target.clone(),fC:cam.position.clone(),toT:hit.point.clone(),toC:hit.point.clone().add(d.multiplyScalar(dist*.22))};last=null;run();return}
  last={t:now,x:X,y:Y};const n=hit&&nodeOf(hit.object);
  tT=setTimeout(()=>{if(n&&n.userData.kind==='muscle')card(n.userData.id,n.userData.part,(Y-r.top)/r.height);else clear()},280)});
 // Wischen auf dem Modell gehört dem Modell (keine Wisch-Gesten der App)
 ['touchstart','touchmove'].forEach(t=>stage.addEventListener(t,e=>e.stopPropagation(),{passive:true}));
 root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const D=b.dataset;
  if(D.m3v){view(+D.m3v)}
  else if(D.m3l){setLayer(D.m3l);clear();vis()}
  else if(D.m3==='face'){face=!face;if(face&&layer!=='all')setLayer('all');press('[data-m3=face]',()=>face);vis()}
  else if(D.m3==='reset'){hidden.clear();iso=null;vis()}});

 const L=new GLTFLoader();L.setMeshoptDecoder(MeshoptDecoder);
 const done=new Promise((ok,no)=>L.load(new URL('./koerper.glb',import.meta.url).href,g=>{
  g.scene.traverse(o=>{if(o.userData&&o.userData.kind)nodes.push(o);if(!o.isMesh)return;const mat=o.material&&o.material.name,node=nodeOf(o),d=node?node.userData:{};
   if(d.kind==='muscle'){const flesh=mat==='muscle';o.material=faser(new THREE.MeshStandardMaterial({color:STOPS[0][1],roughness:.56}),{value:0});meshes.push({mesh:o,node,id:d.id,part:d.part,group:G_OF[d.id]||null,flesh,j:jit(d.id+(d.part||''))})}
   else o.material=knochen(new THREE.MeshStandardMaterial({color:mat==='cartilage'?KNORPEL:mat==='eye'?AUGE:mat==='iris'?IRIS:mat==='pupil'?'#0c0c0c':BONE,roughness:/eye|iris|pupil/.test(mat)?.25:.7}))});
  scene.add(g.scene);const box=new THREE.Box3().setFromObject(g.scene);box.getCenter(center);const s=box.getSize(new THREE.Vector3());
  dist=s.y/2/Math.tan(THREE.MathUtils.degToRad(cam.fov/2))*1.1;
  const c=meshes.find(m=>m.id==='pectoralis-major');if(c){const p=new THREE.Box3().setFromObject(c.mesh).getCenter(new THREE.Vector3());front=Math.sign(p.z-center.z)||1}
  ctl.minDistance=dist*.03;ctl.maxDistance=dist*1.6;ready=true;load.hidden=true;resize();view(1);paint();vis();ok()},
  e=>{const t=e.total||3510000;load.textContent='Modell wird geladen … '+Math.min(100,Math.round(e.loaded/t*100))+' %'},no));
 return{done,update(){paint();if(sel&&!tip.hidden)card(sel.id,sel.part)},
  pick(g){selG=g;sel=null;closeTip();paint()},isoG(g){isoK(gKeys(g))},hideG(g){hideK(gKeys(g))},wake(){resize();wake()},
  // aus der Muskelliste: Muskel freistellen, heranfahren, Karte zeigen
  zeig(id){const ms=meshes.filter(m=>m.id===id);if(!ms.length)return;hidden.clear();iso=new Set(ms.map(m=>keyOf(m.id,m.part)));vis();
   const re=ms.filter(m=>m.node.userData.side!=='links'),b=new THREE.Box3();re.forEach(m=>b.expandByObject(m.mesh));const c=b.getCenter(new THREE.Vector3()),r=Math.max(b.getSize(new THREE.Vector3()).length()/2,.03);
   const z=c.z-center.z,x=c.x-center.x,dir=new THREE.Vector3(x*4,.05,/Rücken|Nacken|Gesäß|hinten|Wade/.test((M[id]||[])[2])?-1:/Beckenboden/.test((M[id]||[])[2])?-.6:1).normalize();
   const D=Math.max(ctl.minDistance*2,Math.min(dist,r/Math.tan(THREE.MathUtils.degToRad(cam.fov/2))*1.9));
   fly={t0:performance.now(),fT:ctl.target.clone(),fC:cam.position.clone(),toT:c,toC:c.clone().add(dir.multiplyScalar(D))};press('[data-m3v]',()=>false);vOff=vTo=0;card(id,re[0].part,.5)},
  // nur für Tests
  _:{meshes,nodes,card,get iso(){return iso},hidden,cam,ctl,color:g=>{const m=meshes.find(x=>x.group===g&&x.flesh);return '#'+m.mesh.material.color.getHexString()}}}}
