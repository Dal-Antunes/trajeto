'use strict';
/* Filma e grava o caminho do GPS ao mesmo tempo. Tudo vai primeiro para o celular (IndexedDB),
   segundo a segundo, e só depois sobe em partes para um repositório PRIVADO do GitHub.
   Nada é apagado do celular sem um toque da pessoa. */
const $=i=>document.getElementById(i),dono=/\.github\.io$/.test(location.hostname)?location.hostname.split('.')[0]:(new URLSearchParams(location.search).get('dono')||'teste');
const REPO=dono+'/filmagens',PARTE=4*1048576,FATIA=1000,API='https://api.github.com/repos/'+REPO;
const dorme=ms=>new Promise(r=>setTimeout(r,ms)),fmt=ms=>{const s=Math.max(0,ms/1000|0);return`${s/60|0}:${String(s%60).padStart(2,'0')}`};
const mb=n=>n>1e9?(n/1e9).toFixed(1).replace('.',',')+' GB':Math.max(1,Math.round(n/1e6))+' MB';
function alerta(t){$('alerta').hidden=!t;$('alerta').textContent=t||''}

/* ---------- banco no celular ---------- */
let bd;
const abreBd=()=>new Promise((r,x)=>{const q=indexedDB.open('filmagem',1);q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore('sessoes',{keyPath:'id'});d.createObjectStore('fatias',{keyPath:['s','take','seq']});d.createObjectStore('pontos',{keyPath:['s','n']})};q.onsuccess=()=>r(q.result);q.onerror=()=>x(q.error)});
const tx=(loja,modo,f)=>new Promise((r,x)=>{const t=bd.transaction(loja,modo,modo==='readwrite'?{durability:'strict'}:undefined),q=f(t.objectStore(loja));t.oncomplete=()=>r(q?.result);t.onerror=t.onabort=()=>x(t.error||Error('banco'))});
const poe=(l,v)=>tx(l,'readwrite',s=>s.put(v)),pega=(l,k)=>tx(l,'readonly',s=>s.get(k)),todos=(l,f)=>tx(l,'readonly',s=>s.getAll(f));
const daSessao=(id,...a)=>IDBKeyRange.bound([id,...a],[id,...a,[]]);
const tira=(l,f)=>tx(l,'readwrite',s=>s.delete(f));

/* ---------- mapa ---------- */
const cv=$('mapa'),g=cv.getContext('2d'),sonda=document.body.appendChild(document.createElement('i'));sonda.hidden=true;
const cor=v=>{sonda.style.color=`var(--${v})`;return getComputedStyle(sonda).color};
let M=null,V={x:0,y:0,s:.9},C={},segue=true,pos=null,trilha=[],marca=null,corrigindo=false;
const xy=(la,lo)=>[(lo-M.origem[0])*M.origem[2],(la-M.origem[1])*M.origem[3]],ll=(x,y)=>[y/M.origem[3]+M.origem[1],x/M.origem[2]+M.origem[0]];
let pedido=0;const desenha=()=>{if(!pedido)pedido=requestAnimationFrame(()=>{pedido=0;pinta()})};
function cores(){for(const k of['bg','ink','pre','via','viab','rota'])C[k]=cor(k);desenha()}
function pinta(){if(!M)return;const d=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
 g.setTransform(d,0,0,d,0,0);g.fillStyle=C.bg;g.fillRect(0,0,w,h);
 const X=x=>w/2+(x-V.x)*V.s,Y=y=>h/2-(y-V.y)*V.s,rx=w/2/V.s+60,ry=h/2/V.s+60,vis=(x,y)=>Math.abs(x-V.x)<rx&&Math.abs(y-V.y)<ry;
 if(V.s>.22){g.fillStyle=C.pre;g.beginPath();for(const b of M.predios)if(vis(b[0],b[1])){g.moveTo(X(b[0]),Y(b[1]));for(let i=2;i<b.length;i+=2)g.lineTo(X(b[i]),Y(b[i+1]));g.closePath()}g.fill()}
 const lar=[14,11,9,7,4];g.lineCap=g.lineJoin='round';
 for(const p of[0,1])for(let k=4;k>=0;k--){g.beginPath();for(const v of M.vias)if(v[0]===k){const a=v.b;if(a[0]>V.x+rx||a[2]<V.x-rx||a[1]>V.y+ry||a[3]<V.y-ry)continue;g.moveTo(X(v[2]),Y(v[3]));for(let i=4;i<v.length;i+=2)g.lineTo(X(v[i]),Y(v[i+1]))}
  const l=Math.max([2.4,1.8,1.4,.9,.6][k],lar[k]*V.s);g.lineWidth=p?l:l+1.6;g.strokeStyle=p?C.via:C.viab;g.stroke()}
 if(trilha.length){g.beginPath();trilha.forEach((p,i)=>i&&!p.pula?g.lineTo(X(p.x),Y(p.y)):g.moveTo(X(p.x),Y(p.y)));g.strokeStyle=C.rota;g.lineWidth=6;g.stroke()}
 if(marca){g.beginPath();g.arc(X(marca.x),Y(marca.y),13,0,7);g.lineWidth=4;g.strokeStyle=C.ink;g.stroke()}
 if(pos){const x=X(pos.x),y=Y(pos.y);g.beginPath();g.arc(x,y,Math.max(10,pos.ac*V.s),0,7);g.fillStyle=C.rota;g.globalAlpha=.18;g.fill();g.globalAlpha=1;g.beginPath();g.arc(x,y,9,0,7);g.fill();g.lineWidth=3;g.strokeStyle=C.bg;g.stroke()}}
function rua(o){let via=null,vd=45;for(const v of M.vias){const b=v.b;if(!v[1]||o.x<b[0]-60||o.x>b[2]+60||o.y<b[1]-60||o.y>b[3]+60)continue;for(let i=2;i<v.length-2;i+=2){const ax=v[i],ay=v[i+1],dx=v[i+2]-ax,dy=v[i+3]-ay,k=Math.max(0,Math.min(1,((o.x-ax)*dx+(o.y-ay)*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(ax+dx*k-o.x,ay+dy*k-o.y);if(d<vd){vd=d;via=v[1]}}}return via}
{const dedos=new Map();let andou=0;
 cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);dedos.set(e.pointerId,[e.offsetX,e.offsetY]);if(dedos.size===1)andou=0};
 cv.onpointermove=e=>{const a=dedos.get(e.pointerId);if(!a)return;const b=[e.offsetX,e.offsetY];if(dedos.size===1){andou+=Math.hypot(b[0]-a[0],b[1]-a[1]);if(andou>8){segue=false;V.x-=(b[0]-a[0])/V.s;V.y+=(b[1]-a[1])/V.s}}
  else{andou=99;const o=[...dedos].find(z=>z[0]!==e.pointerId)[1];V.s=Math.min(6,Math.max(.03,V.s*Math.hypot(b[0]-o[0],b[1]-o[1])/(Math.hypot(a[0]-o[0],a[1]-o[1])||1)))}dedos.set(e.pointerId,b);desenha()};
 cv.onpointerup=cv.onpointercancel=e=>{if(!dedos.delete(e.pointerId))return;if(andou<9&&e.type==='pointerup'){if(corrigindo){marca={x:V.x+(e.offsetX-cv.clientWidth/2)/V.s,y:V.y-(e.offsetY-cv.clientHeight/2)/V.s};corrigindo=false;confirma()}else{segue=true;if(pos){V.x=pos.x;V.y=pos.y}}desenha()}};
 cv.onwheel=e=>{e.preventDefault();V.s=Math.min(6,Math.max(.03,V.s*Math.exp(-e.deltaY/400)));desenha()}}

/* ---------- GPS ---------- */
let vigia=null,ultimoFix=0,giro=null;
addEventListener('deviceorientationabsolute',e=>{if(e.alpha!=null)giro=[Math.round(e.alpha),Math.round(e.beta),Math.round(e.gamma)]});
function ligaGps(){if(!navigator.geolocation)return erroGps({code:2});if(vigia!=null)navigator.geolocation.clearWatch(vigia);vigia=navigator.geolocation.watchPosition(chegou,erroGps,{enableHighAccuracy:true,maximumAge:0,timeout:20000})}
function erroGps(e){if(e.code===1){$('onde').textContent='A localização está bloqueada';$('prec').textContent='No Chrome, toque no ícone ao lado do endereço, abra Permissões e permita a Localização. Depois recarregue a página.';if(S)alerta('A localização foi bloqueada. A filmagem continua, mas sem o trajeto.')}
 else if(!pos){$('onde').textContent='Ainda não achei o GPS';$('prec').textContent='Confira se a localização do celular está ligada e fique a céu aberto. Continuo tentando.'}}
function chegou(p){const c=p.coords;ultimoFix=Date.now();const[x,y]=xy(c.latitude,c.longitude);pos={x,y,ac:c.accuracy,la:c.latitude,lo:c.longitude};
 if(S){const q={s:S.id,n:S.np++,t:Date.now(),gps:p.timestamp,la:c.latitude,lo:c.longitude,ac:Math.round(c.accuracy*10)/10,vel:c.speed,rumo:c.heading,alt:c.altitude,giro,filmando:!!(R&&R.mr.state==='recording')};grava('pontos',q);if(c.accuracy<=50){const u=trilha.at(-1);if(u&&u.filmando)S.dist+=Math.hypot(x-u.x,y-u.y)>2?Math.hypot(x-u.x,y-u.y):0;if(!u||Math.hypot(x-u.x,y-u.y)>2)trilha.push({x,y,filmando:q.filmando})}}
 if(segue){V.x=x;V.y=y}mostraOnde();desenha()}
function mostraOnde(){if(!pos||!M)return;const r=rua(marca||pos);if(S){$('rua').textContent=r||'Fora das ruas com nome';return}
 if(marca)$('onde').textContent=r?`Saída: ${r}`:'Lugar confirmado';else $('onde').textContent=r?`Você está na ${r}?`.replace('na Largo','no Largo'):'Você está aqui?';
 $('prec').textContent=pos.ac>40?`O GPS ainda está impreciso (${Math.round(pos.ac)} m). Espere um pouco a céu aberto.`:`GPS bom: erro de até ${Math.round(pos.ac)} m.`;$('aqui').disabled=$('corrigir').disabled=false}
async function confirma(){$('passo1').hidden=true;$('passo2').hidden=false;mostraOnde();const l=await livre();$('cabe').textContent=l==null?'':`Cabem cerca de ${Math.min(999,l/75e6|0)} minutos de vídeo neste celular.`}
$('aqui').onclick=()=>{marca={x:pos.x,y:pos.y};confirma();desenha()};
$('corrigir').onclick=()=>{corrigindo=true;$('onde').textContent='Toque no mapa no lugar certo'};
$('voltar').onclick=()=>{marca=null;corrigindo=false;$('passo1').hidden=false;$('passo2').hidden=true;mostraOnde();desenha()};
const livre=async()=>{try{const e=await navigator.storage.estimate();return e.quota-e.usage}catch{return null}};

/* ---------- gravação ---------- */
let S=null,R=null,luz=null,tique=0,fila=Promise.resolve(),presas=[],abrindo=false;
/* Se o celular recusar a escrita (cheio), a fatia fica na memória e a gravação para com aviso. */
function grava(l,v){fila=fila.then(async()=>{presas.push([l,v]);while(presas.length){await poe(...presas[0]);presas.shift()}}).catch(()=>{if(S&&!S.cheio){S.cheio=true;alerta('O celular ficou sem espaço. Parei de filmar; o que já foi gravado está guardado.');termina()}});return fila}
const salvaS=s=>{const{np,...o}=s;return grava('sessoes',structuredClone(o))};
async function acende(){try{if(!luz||luz.released)luz=await navigator.wakeLock.request('screen')}catch{}}
const tipo=()=>['video/webm;codecs=h264,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>window.MediaRecorder?.isTypeSupported(t))||'';
async function liga(){if(!S||R||abrindo)return;abrindo=true;const dona=S;let fluxo=null;
 try{fluxo=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}},audio:S.som});
  if(S!==dona||document.hidden){fluxo.getTracks().forEach(t=>t.stop());return}
  const mr=new MediaRecorder(fluxo,{mimeType:tipo()||undefined,videoBitsPerSecond:6e6}),n=S.takes.length+1,tk={n,t0:Date.now(),mime:mr.mimeType,fatias:0,bytes:0};
  const r={mr,fluxo,tk,parou:null,quadros:-1,viva:Date.now(),cheia:Date.now()};r.parou=new Promise(k=>mr.onstop=k);
  mr.ondataavailable=e=>{if(!e.data.size)return;if(e.data.size>.12*(tk.bytes/Math.max(1,tk.fatias)))r.cheia=Date.now();tk.fatias++;tk.bytes+=e.data.size;dona.bytes+=e.data.size;grava('fatias',{s:dona.id,take:n,seq:tk.fatias,t:Date.now(),blob:e.data});salvaS(dona)};
  mr.onstart=()=>{tk.t0=Date.now()};mr.onerror=()=>corta('erro da câmera').then(volta);
  fluxo.getVideoTracks()[0].onended=()=>{if(R===r)corta('a câmera foi desligada').then(volta)};
  const v=fluxo.getVideoTracks()[0].getSettings();tk.largura=v.width;tk.altura=v.height;tk.pagina=4;tk.tela=screen.orientation?.type;tk.janela=[innerWidth,innerHeight];
  S.takes.push(tk);R=r;$('ver').srcObject=fluxo;$('ver').play().catch(()=>{});mr.start(FATIA);await salvaS(S);if(trilha.length)trilha.at(-1).filmando=false;
  $('rec').className='';$('retomar').hidden=true;return true}
 catch(e){fluxo?.getTracks().forEach(t=>t.stop());const m={NotAllowedError:'A câmera está bloqueada. Permita a câmera nas permissões do site.',NotFoundError:'Não achei a câmera deste aparelho.',NotReadableError:'Outro aplicativo está usando a câmera. Feche-o e tente de novo.'}[e.name]||'Não consegui ligar a câmera.';alerta(m);return false}
 finally{abrindo=false}}
/* Fecha o trecho atual. O próximo começa em um arquivo novo, da mesma filmagem. */
async function corta(motivo){const r=R;if(!r)return;R=null;const dona=S;r.tk.fim=Date.now();r.tk.motivo=motivo;$('rec').className='parado';if(r.mr.state!=='inactive'){r.mr.stop();await Promise.race([r.parou,dorme(4000)])}r.fluxo.getTracks().forEach(t=>t.stop());await salvaS(dona);await fila}
/* Trava deitado e espera a tela virar antes de ligar a câmera, senão o vídeo sai de lado.
   Se o celular não virar, não faz mal: o sensor de posição vai junto e o vídeo é girado na montagem. */
async function deita(){try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();await screen.orientation.lock('landscape')}catch{}
 for(let i=0;i<15&&innerWidth<innerHeight;i++)await dorme(100);await dorme(200);try{await screen.orientation.lock(screen.orientation.type)}catch{}}
async function volta(){if(!S||S.acabando||document.hidden)return;await acende();if(await liga()){const a=S.takes.at(-2);alerta(`A filmagem parou por um momento${a?.motivo?` (${a.motivo})`:''} e já voltou. O que foi filmado antes está guardado.`)}else if(S)$('retomar').hidden=false}
document.addEventListener('visibilitychange',async()=>{if(document.hidden){if(S)corta('a tela apagou ou você saiu da página')}else{ligaGps();if(S){await fila;volta()}else{if(enviando)acende();bombeia()}}});
$('retomar').onclick=async()=>{$('retomar').hidden=true;await deita();await volta()};
$('gravar').onclick=async()=>{if(S)return;alerta('');const l=await livre();if(l!=null&&l<150e6)return alerta('O celular está quase sem espaço. Libere espaço antes de filmar.');
 if(!window.MediaRecorder||!navigator.mediaDevices)return alerta('Este navegador não consegue filmar. Abra no Chrome.');
 const a=new Date(),z=n=>String(n).padStart(2,'0');trilha=[];const[la,lo]=ll(marca.x,marca.y);
 S={id:`${a.getFullYear()}-${z(a.getMonth()+1)}-${z(a.getDate())}_${z(a.getHours())}h${z(a.getMinutes())}m${z(a.getSeconds())}`,nota:$('nota').value.trim(),criado:+a,partida:{la,lo,rua:rua(marca)},estado:'gravando',som:$('som').checked,takes:[],bytes:0,dist:0,np:0,partes:{}};
 document.body.dataset.tela='gravando';scrollTo(0,0);segue=true;cv.clientWidth;desenha();navigator.storage?.persist?.().catch(()=>{});
 await deita();
 acende();if(!await liga()){const t=$('alerta').textContent;S=null;sai();alerta(t);return}
 if(pos)chegou({coords:{latitude:pos.la,longitude:pos.lo,accuracy:pos.ac,speed:null,heading:null,altitude:null},timestamp:Date.now()});
 clearInterval(tique);tique=setInterval(relogio,500)};
/* A imagem pode travar com o som e o GPS ainda correndo: sem quadro novo na tela, ou sem peso de vídeo no arquivo, fecha o trecho e liga a câmera de novo. */
const TRAVA=6000;
function vigiaImagem(){const r=R;if(!r||document.hidden)return;const q=$('ver').getVideoPlaybackQuality?.().totalVideoFrames;if(q!==r.quadros||q==null){r.quadros=q;r.viva=Date.now()}
 if(Date.now()-Math.min(r.viva,r.cheia)>TRAVA){navigator.vibrate?.([300,150,300]);corta('a imagem da câmera travou').then(volta)}}
function relogio(){if(!S)return;vigiaImagem();const ms=S.takes.reduce((a,k)=>a+(k.fim||Date.now())-k.t0,0),sem=Date.now()-ultimoFix>12000;$('relogio').textContent=fmt(ms);$('dados').textContent=(sem?'GPS sem sinal agora; a filmagem continua. ':'')+`${S.dist>=1000?(S.dist/1000).toFixed(1).replace('.',',')+' km':Math.round(S.dist)+' m'} de trajeto · ${mb(S.bytes)} guardados no celular`}
function sai(){clearInterval(tique);document.body.dataset.tela='inicio';$('ver').srcObject=null;$('passo1').hidden=false;$('passo2').hidden=true;$('nota').value='';marca=null;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});if(!enviando)luz?.release?.().catch(()=>{});mostraOnde();desenha()}
let terminando=null;const termina=()=>terminando??=(async()=>{const s=S;if(!s)return;s.acabando=true;$('fim').disabled=true;while(abrindo)await dorme(100);await corta('fim');s.estado='gravada';s.fim=Date.now();delete s.acabando;await salvaS(s);S=null;sai();await lista();bombeia()})().finally(()=>{terminando=null;$('fim').disabled=false});
$('fim').onclick=termina;
addEventListener('beforeunload',e=>{if(S||enviando){e.preventDefault();e.returnValue=''}});

/* ---------- envio ---------- */
let chave=localStorage.getItem('chave')||'',enviando=null,progresso={},motivo='',cancela=null;
class Falha extends Error{constructor(m,fatal,espera){super(m);this.fatal=fatal;this.espera=espera}}
async function gh(caminho,o={}){cancela=new AbortController();const z=setTimeout(()=>cancela.abort(),180000);let r;
 try{r=await fetch(API+caminho,{...o,cache:'no-store',signal:cancela.signal,headers:{Authorization:'Bearer '+chave,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(o.body?{'Content-Type':'application/json'}:{})}});
  const j=await r.json().catch(()=>null);if(r.ok)return j;
  if(r.status===401)throw new Falha('O código do GitHub venceu ou foi cancelado. Conecte de novo.',true);
  if(r.status===404&&o.livre404)return null;
  if(r.status===404)throw new Falha(`O código não abre o espaço “${REPO.split('/')[1]}”. Confira o passo 2.`,true);
  if(r.status===429||r.status===403&&(r.headers.get('retry-after')||/rate limit/i.test(j?.message||'')))throw new Falha('O GitHub pediu uma pausa.',false,Math.max(60,+r.headers.get('retry-after')||0)*1000);
  if(r.status===403)throw new Falha('O código não tem permissão para gravar. Crie outro pelo link.',true);
  const f=new Falha('O GitHub respondeu '+r.status+'.',false);f.status=r.status;throw f}
 catch(e){if(e instanceof Falha)throw e;throw new Falha('Sem internet ou sinal fraco.',false)}finally{clearTimeout(z)}}
const b64=b=>new Promise((r,x)=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.onerror=()=>x(f.error);f.readAsDataURL(b)});
async function shaGit(b){const d=new Uint8Array(await b.arrayBuffer()),h=new TextEncoder().encode(`blob ${d.length}\0`),t=new Uint8Array(h.length+d.length);t.set(h);t.set(d,h.length);return[...new Uint8Array(await crypto.subtle.digest('SHA-1',t))].map(x=>x.toString(16).padStart(2,'0')).join('')}
/* Sobe um arquivo e só dá por enviado se o GitHub devolver a mesma impressão digital. */
async function sobe(caminho,blob){const sha=await shaGit(blob),url='/contents/'+caminho.split('/').map(encodeURIComponent).join('/');
 const existe=async()=>{const p=caminho.split('/'),n=p.pop(),d=await gh('/contents/'+p.map(encodeURIComponent).join('/'),{livre404:true});return Array.isArray(d)?d.find(x=>x.name===n)?.sha:null};
 const manda=async antigo=>{const r=await gh(url,{method:'PUT',body:JSON.stringify({message:'Filmagem: '+caminho,content:await b64(blob),...(antigo?{sha:antigo}:{})})});if(r?.content?.sha!==sha)throw new Falha('Uma parte chegou diferente. Vou mandar de novo.',false);return sha};
 try{return await manda()}catch(e){if(e.status!==422&&e.status!==409)throw e;const a=await existe();if(a===sha)return sha;if(a)return manda(a);throw e}}
/* Junta fatias de 1 s em partes de ~4 MB. As chaves são lidas primeiro para não carregar o vídeo todo. */
async function plano(id,n){const out=[];let a=null;await new Promise((r,x)=>{const t=bd.transaction('fatias'),q=t.objectStore('fatias').openCursor(daSessao(id,n));q.onsuccess=()=>{const c=q.result;if(!c)return;const v=c.value;if(!a||a.bytes>=PARTE)out.push(a={de:v.seq,ate:v.seq,bytes:0});a.ate=v.seq;a.bytes+=v.blob.size;c.continue()};t.oncomplete=r;t.onerror=()=>x(t.error)});return out}
const ext=m=>/mp4/.test(m)?'mp4':'webm',faixa=(id,n,a,b)=>IDBKeyRange.bound([id,n,a],[id,n,b]);
const trajeto=async s=>({versao:1,id:s.id,nota:s.nota,criado:s.criado,fim:s.fim,partida:s.partida,som:s.som,interrompida:!!s.interrompida,distancia_m:Math.round(s.dist),takes:s.takes,pontos:(await todos('pontos',daSessao(s.id))).map(({s:_,...p})=>p)});
const json=o=>new Blob([JSON.stringify(o)],{type:'application/json'});
async function envia(s){const base='filmagens/'+s.id;s.partes||={};const planos=[];for(const k of s.takes)planos.push([k,await plano(s.id,k.n)]);
 const total=planos.reduce((a,p)=>a+p[1].length,0)+2;let feito=0;const anda=()=>{progresso[s.id]=[feito,total];mostraLinha(s)};
 const um=async(nome,fazer)=>{if(!s.partes[nome]){if(S)throw new Falha('Esperando a filmagem terminar.',false);if(bloqueado())throw new Falha('Esperando o Wi-Fi.',false,-1);const b=await fazer();s.partes[nome]={sha:await sobe(base+'/'+nome,b),bytes:b.size};await poe('sessoes',s)}feito++;anda()};
 anda();await um('trajeto.json',async()=>json(await trajeto(s)));
 for(const[k,ps]of planos)for(let i=0;i<ps.length;i++){const p=ps[i];await um(`trecho-${String(k.n).padStart(2,'0')}/parte-${String(i+1).padStart(4,'0')}.${ext(k.mime)}`,async()=>{const f=await todos('fatias',faixa(s.id,k.n,p.de,p.ate));if(!f.length)throw new Falha('Falta uma parte deste vídeo no celular.',true);return new Blob(f.map(x=>x.blob))})}
 await um('completo.json',async()=>json({id:s.id,partes:s.partes}));
 s.estado='enviada';s.enviada=Date.now();await poe('sessoes',s)}
const bloqueado=()=>$('wifi').checked&&navigator.connection?.type&&navigator.connection.type!=='wifi';
let acorda=null;const cutuca=()=>acorda?.();
function bombeia(){if(enviando||S||!chave||!bd)return;enviando=(async()=>{let n=0;for(;;){if(S||!chave)break;const s=(await todos('sessoes')).filter(x=>x.estado==='gravada').sort((a,b)=>a.criado-b.criado)[0];if(!s)break;
  try{motivo='';acende();await envia(s);n=0;await lista()}catch(e){motivo=e.message||'Algo falhou.';if(e.fatal){$('msg-envio').textContent=motivo;await lista();break}if(e.message==='Esperando a filmagem terminar.')break;n++;mostraLinha(s);await Promise.race([dorme(e.espera===-1?3e4:e.espera||Math.min(60000,3000*2**Math.min(n,5))),new Promise(r=>acorda=r)])}}})().catch(e=>{motivo='Algo falhou no celular: '+e.message}).finally(()=>{enviando=null;if(!S)luz?.release?.().catch(()=>{});lista()})}
addEventListener('online',()=>{cutuca();bombeia()});navigator.connection?.addEventListener?.('change',()=>{cutuca();bombeia()});
$('wifi').checked=localStorage.getItem('wifi')==='1';$('wifi').onchange=()=>{localStorage.setItem('wifi',$('wifi').checked?1:0);cutuca();bombeia()};

/* ---------- lista ---------- */
function texto(s){if(s.estado==='enviada')return'Enviada e conferida.';if(s.estado==='gravando')return'';const p=progresso[s.id];if(!chave)return'Guardada no celular. Conecte o envio abaixo.';if(motivo&&p)return`${motivo} Está guardada no celular e ${enviando?'continuo tentando':'espera você'}.`;return p?`Enviando ${Math.round(p[0]/p[1]*100)}%. Deixe esta página aberta.`:'Guardada no celular, na fila de envio.'}
function mostraLinha(s){const d=document.querySelector(`[data-s="${s.id}"]`);if(!d)return;d.querySelector('.e').textContent=texto(s);const b=d.querySelector('progress'),p=progresso[s.id];b.hidden=!p||s.estado!=='gravada';if(p){b.max=p[1];b.value=p[0]}}
async function lista(){const q=(await todos('sessoes')).filter(s=>s.id!==S?.id).sort((a,b)=>b.criado-a.criado),el=$('lista');el.replaceChildren();if(!q.length){const p=document.createElement('p');p.className='m';p.textContent='Nenhuma ainda.';el.append(p)}
 for(const s of q){const d=document.createElement('div'),b=document.createElement('b'),i=document.createElement('p'),e=document.createElement('p'),pr=document.createElement('progress'),l=document.createElement('div');d.className='f';d.dataset.s=s.id;e.className='e';l.className='l';
  b.textContent=s.nota||s.partida?.rua||'Filmagem';const dur=s.takes.reduce((a,k)=>a+(k.fim||k.t0)-k.t0,0);i.className='m';i.textContent=`${new Date(s.criado).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})} · ${fmt(dur)} · ${mb(s.bytes)}${s.interrompida?' · recuperada de uma interrupção':''}`;
  const bt=(t,f)=>{const x=document.createElement('button');x.textContent=t;x.onclick=()=>f(x);l.append(x)};
  bt('Salvar cópia no celular',()=>baixa(s));bt('Apagar do celular',x=>{if(x.dataset.ok)return apaga(s);x.dataset.ok=1;x.textContent=s.estado==='enviada'?'Toque de novo para apagar':'Ainda não foi enviada! Apagar mesmo?';setTimeout(()=>{delete x.dataset.ok;x.textContent='Apagar do celular'},4000)});
  d.append(b,i,pr,e,l);el.append(d);mostraLinha(s)}
 $('est-envio').textContent=chave?'conectado':'não conectado';$('desconectar').hidden=!chave}
async function baixa(s){const salva=(b,n)=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)};for(const k of s.takes){const f=await todos('fatias',daSessao(s.id,k.n));if(f.length)salva(new Blob(f.map(x=>x.blob),{type:k.mime}),`${s.id}_trecho-${k.n}.${ext(k.mime)}`);await dorme(700)}salva(json(await trajeto(s)),s.id+'_trajeto.json')}
async function apaga(s){if(enviando&&s.estado!=='enviada')return alerta('Esta filmagem está na fila de envio. Desconecte o envio antes de apagar.');await tira('fatias',daSessao(s.id));await tira('pontos',daSessao(s.id));await tira('sessoes',s.id);lista()}

/* ---------- conexão ---------- */
document.querySelector('.repo').textContent=REPO.split('/')[1];
$('criar').href='https://github.com/settings/personal-access-tokens/new?'+new URLSearchParams({name:'Filmagem com GPS',description:'Envio das filmagens do celular',target_name:dono,expires_in:90,contents:'write'});
$('conectar').onclick=async()=>{const k=$('chave').value.trim(),m=$('msg-envio'),velha=chave;if(!/^github_pat_\w+$/.test(k)){m.textContent='O código começa com “github_pat_”. Copie de novo pelo link acima.';return}if(enviando){m.textContent='Espere o envio atual terminar.';return}
 $('conectar').disabled=true;m.textContent='Conferindo…';chave=k;
 try{const r=await gh('');if(!r.private)throw new Falha('Esse espaço está aberto ao público. Por segurança, não envio nada para lá.',true);
  await sobe('conexao/'+Date.now()+'.json',json({teste:true}));localStorage.setItem('chave',k);$('chave').value='';m.textContent='Conectado. As filmagens sobem sozinhas daqui em diante.';$('s-envio').open=false}
 catch(e){chave=velha;m.textContent=e.message}$('conectar').disabled=false;await lista();bombeia()};
$('desconectar').onclick=()=>{chave='';localStorage.removeItem('chave');cancela?.abort();cutuca();$('msg-envio').textContent='Desconectado. As filmagens continuam guardadas no celular.';lista()};

/* ---------- início ---------- */
(async()=>{
 // Só uma aba por vez: outra aba trataria a filmagem em andamento como interrompida.
 if(navigator.locks&&!await new Promise(r=>navigator.locks.request('unica',{ifAvailable:true},l=>{r(!!l);return l?new Promise(()=>{}):null}))){$('onde').textContent='A filmagem já está aberta em outra aba';$('prec').textContent='Feche esta aba e use a outra.';return}
 bd=await abreBd();
 for(const s of await todos('sessoes'))if(s.estado==='gravando'){ // página fechada no meio: recupera o que foi gravado
  const f=await todos('fatias',daSessao(s.id));for(const k of s.takes){const q=f.filter(x=>x.take===k.n);k.fatias=q.length;k.bytes=q.reduce((a,x)=>a+x.blob.size,0);k.fim||=q.at(-1)?.t||k.t0}
  s.bytes=f.reduce((a,x)=>a+x.blob.size,0);s.fim=f.at(-1)?.t||s.criado;s.estado='gravada';s.interrompida=true;if(!f.length){await apaga(s);continue}await poe('sessoes',s);alerta('A última filmagem foi interrompida, mas recuperei o que já estava gravado.')}
 await lista();if('serviceWorker'in navigator){const tinha=!!navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!tinha)return;const t=()=>S||enviando||$('passo1').hidden?setTimeout(t,4000):location.reload();t()});navigator.serviceWorker.register('sw.js').then(r=>document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!S)r.update().catch(()=>{})})).catch(()=>{})}
 M=await(await fetch('mapa.json')).json();for(const v of M.vias){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(let i=2;i<v.length;i+=2){a=Math.min(a,v[i]);c=Math.max(c,v[i]);b=Math.min(b,v[i+1]);d=Math.max(d,v[i+1])}v.b=[a,b,c,d]}
 cores();matchMedia('(prefers-color-scheme:dark)').addEventListener('change',cores);new ResizeObserver(desenha).observe(cv);ligaGps();bombeia()})().catch(e=>alerta('Não consegui abrir: '+e.message));
