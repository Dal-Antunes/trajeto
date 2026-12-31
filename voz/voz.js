'use strict';
/* Mostra uma frase por vez, grava sem compressão (WAV, 48 kHz, 24 bits), guarda no aparelho
   e envia para um repositório PRIVADO. As frases também vêm de lá: nesta página não há nenhuma. */
const $=i=>document.getElementById(i),dono=/\.github\.io$/.test(location.hostname)?location.hostname.split('.')[0]:'teste';
const API=`https://api.github.com/repos/${dono}/filmagens`,LIMITE=90;
const chave=localStorage.getItem('chave')||'';
const alerta=t=>{$('alerta').hidden=!t;$('alerta').textContent=t||''};
const el=(t,o={},...f)=>{const e=Object.assign(document.createElement(t),o);e.append(...f);return e};
let bd,L=[],T=[],n=0,G=null,abrindo=false,tocando=null;

/* ---------- guardado no aparelho ---------- */
const abreBd=()=>new Promise((r,x)=>{const q=indexedDB.open('voz',1);q.onupgradeneeded=()=>q.result.createObjectStore('tomadas',{keyPath:'id'});q.onsuccess=()=>r(q.result);q.onerror=()=>x(q.error)});
const tx=(m,f)=>new Promise((r,x)=>{const t=bd.transaction('tomadas',m),q=f(t.objectStore('tomadas'));t.oncomplete=()=>r(q.result);t.onerror=t.onabort=()=>x(t.error||Error('banco'))});
const guarda=t=>tx('readwrite',s=>s.put(t));

/* ---------- GitHub ---------- */
async function gh(caminho,o={}){let r;const c=new AbortController(),z=setTimeout(()=>c.abort(),120000);
 try{r=await fetch(API+caminho,{...o,cache:'no-store',signal:c.signal,headers:{Authorization:'Bearer '+chave,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(o.body?{'Content-Type':'application/json'}:{})}});
  const j=await r.json().catch(()=>null);if(r.ok)return j;
  const e=Error(r.status===401?'O código do envio venceu. Ligue o envio de novo.':r.status===404?'Não achei as frases no seu espaço privado.':r.status===403||r.status===429?'O GitHub recusou agora. Tente de novo em um minuto.':'O GitHub respondeu '+r.status+'.');e.status=r.status;throw e}
 catch(e){if(e.status)throw e;throw Error('Sem internet ou sinal fraco.')}finally{clearTimeout(z)}}
const b64=b=>new Promise((r,x)=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.onerror=()=>x(f.error);f.readAsDataURL(b)});
async function shaGit(b){const d=new Uint8Array(await b.arrayBuffer()),h=new TextEncoder().encode(`blob ${d.length}\0`),t=new Uint8Array(h.length+d.length);t.set(h);t.set(d,h.length);return[...new Uint8Array(await crypto.subtle.digest('SHA-1',t))].map(x=>x.toString(16).padStart(2,'0')).join('')}
/* Só dá por enviado se o GitHub devolver a mesma impressão digital do arquivo. */
async function sobe(caminho,blob){const sha=await shaGit(blob),p=caminho.split('/'),nome=p.pop();
 try{const r=await gh('/contents/'+caminho,{method:'PUT',body:JSON.stringify({message:'Voz: '+caminho,content:await b64(blob)})});if(r?.content?.sha===sha)return}
 catch(e){if(e.status!==422&&e.status!==409)throw e}
 const d=await gh('/contents/'+p.join('/')).catch(()=>[]);if(!d.find?.(x=>x.name===nome&&x.sha===sha))throw Error('O envio não se confirmou. Tente de novo.')}
async function busca(){const j=await gh('/contents/vozes/frases.json');const t=new TextDecoder().decode(Uint8Array.from(atob(j.content),c=>c.charCodeAt(0)));JSON.parse(t);localStorage.setItem('frases',t);return t}

/* ---------- gravação ---------- */
function wav(partes,taxa){const N=partes.reduce((a,p)=>a+p.length,0),b=new DataView(new ArrayBuffer(44+N*3)),s=(o,t)=>[...t].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));
 s(0,'RIFF');b.setUint32(4,36+N*3,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,taxa,true);b.setUint32(28,taxa*3,true);b.setUint16(32,3,true);b.setUint16(34,24,true);s(36,'data');b.setUint32(40,N*3,true);
 let o=44;for(const p of partes)for(const v of p){const x=Math.round(Math.max(-1,Math.min(1,v))*8388607);b.setUint8(o++,x&255);b.setUint8(o++,x>>8&255);b.setUint8(o++,x>>16&255)}return new Blob([b],{type:'audio/wav'})}
async function mics(){const d=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='audioinput'&&x.deviceId&&x.deviceId!=='default'&&x.label),v=$('mic').value;$('mic').replaceChildren($('mic').options[0],...d.map(x=>el('option',{value:x.deviceId,textContent:x.label})));$('mic').value=v;if($('mic').selectedIndex<0)$('mic').value=''}
async function comeca(){if(G||abrindo)return;abrindo=true;alerta('');para();let fluxo,ctx;
 try{const id=$('mic').value;fluxo=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1,...(id?{deviceId:{exact:id}}:{})}});
  ctx=new AudioContext({sampleRate:48000});await ctx.audioWorklet.addModule('captura.js');await ctx.resume();
  const no=new AudioWorkletNode(ctx,'captura',{numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'}),tr=fluxo.getAudioTracks()[0];
  const g=G={fluxo,ctx,no,partes:[],n:0,pico:0,visto:0,frase:L[n],mic:tr.label,ajustes:tr.getSettings(),luz:null};
  no.port.onmessage=e=>{if(G!==g)return;g.partes.push(e.data);g.n+=e.data.length;for(const v of e.data){const a=Math.abs(v);if(a>g.pico)g.pico=a;if(a>g.visto)g.visto=a}if(g.n>LIMITE*48000)termina()};
  tr.onended=()=>{if(G===g){termina();alerta('O microfone foi desligado. Guardei o que já estava gravado.')}};
  ctx.createMediaStreamSource(fluxo).connect(no);navigator.wakeLock?.request('screen').then(l=>{if(G===g)g.luz=l;else l.release()}).catch(()=>{});
  mics();document.body.classList.add('gravando');trava();requestAnimationFrame(mede)}
 catch(e){G=null;fluxo?.getTracks().forEach(t=>t.stop());ctx?.close();alerta({NotAllowedError:'O microfone está bloqueado. No Chrome, toque no ícone ao lado do endereço, abra Permissões e permita o Microfone.',NotFoundError:'Não achei nenhum microfone.',NotReadableError:'Outro aplicativo está usando o microfone. Feche-o e tente de novo.',OverconstrainedError:'O microfone escolhido não está ligado. Escolha outro em “Microfone e dicas”.'}[e.name]||'Não consegui ligar o microfone: '+e.message)}
 finally{abrindo=false}}
function mede(){if(!G)return;const p=G.visto;G.visto*=.86;$('nivel').firstElementChild.style.width=Math.max(0,Math.min(100,100+20*Math.log10(p||1e-6)*1.8))+'%';$('nivel').className=p>.97?'alto':'';$('estado').textContent=`Gravando · ${(G.n/48000).toFixed(1).replace('.',',')} s`;requestAnimationFrame(mede)}
async function termina(){const g=G;if(!g)return;G=null;g.fluxo.getTracks().forEach(t=>t.stop());g.ctx.close();g.luz?.release();document.body.classList.remove('gravando');$('nivel').firstElementChild.style.width=0;$('estado').textContent='';
 const a=new Date(),z=(x,k=2)=>String(x).padStart(k,'0');
 if(g.n<4800){trava();return alerta('Não entrou som. Confira o microfone e grave de novo.')}
 const t={id:`${a.getFullYear()}-${z(a.getMonth()+1)}-${z(a.getDate())}_${z(a.getHours())}h${z(a.getMinutes())}m${z(a.getSeconds())}-${z(a.getMilliseconds(),3)}`,criado:+a,frase:g.frase.id,cena:g.frase.cena,texto:g.frase.texto,segundos:g.n/48000,taxa:48000,pico:g.pico,mic:g.mic,ajustes:g.ajustes,wav:wav(g.partes,48000),enviada:0};
 T.push(t);try{await guarda(t);navigator.storage?.persist?.()}catch{alerta('O aparelho está sem espaço. Envie esta gravação agora, antes de fechar a página.')}mostra()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&G){termina();alerta('A gravação parou porque a tela apagou ou você saiu da página. O que foi gravado está guardado.')}});
addEventListener('beforeunload',e=>{if(G||T.some(t=>t.indo)){e.preventDefault();e.returnValue=''}});

/* ---------- ouvir e enviar ---------- */
function para(){if(tocando){const x=tocando;tocando=null;x.a.pause();URL.revokeObjectURL(x.a.src);mostra()}}
function ouve(t){const era=tocando?.t===t;para();if(era)return;const a=new Audio(URL.createObjectURL(t.wav));tocando={t,a};a.onended=para;a.play().catch(()=>{para();alerta('Não consegui tocar. Tente de novo.')});mostra()}
async function envia(t){if(t.indo||t.enviada)return;t.indo=true;alerta('');mostra();
 try{const base=`vozes/${t.cena}/${t.frase}/${t.id}`,{wav:w,indo,enviada,...ficha}=t;await sobe(base+'.wav',w);await sobe(base+'.json',new Blob([JSON.stringify(ficha,null,1)]));t.enviada=Date.now();delete t.indo;await guarda(t).catch(()=>{})}
 catch(e){alerta(e.message+' A gravação continua guardada neste aparelho.')}delete t.indo;mostra()}
async function apaga(t,b){if(!b.dataset.ok){b.dataset.ok=1;b.textContent='Apagar mesmo?';setTimeout(()=>{delete b.dataset.ok;b.textContent='Apagar'},3000);return}if(tocando?.t===t)para();await tx('readwrite',s=>s.delete(t.id));T=T.filter(x=>x!==t);mostra()}

/* ---------- tela ---------- */
const da=f=>T.filter(t=>t.frase===f.id&&t.texto===f.texto);
function trava(){const g=!!G;$('gravar').textContent=g?'Parar':da(L[n]).length?'Gravar de novo':'Gravar';$('antes').disabled=g||!n;$('depois').disabled=g||n===L.length-1;for(const b of document.querySelectorAll('#pontos button,#tomadas button'))b.disabled=g||b.dataset.fixo==='1';$('mic').disabled=g}
function mostra(){const f=L[n];$('cena').textContent=f.momento||'';$('frase').textContent=f.texto;$('tom').textContent=f.tom||'';
 const env=L.filter(x=>da(x).some(t=>t.enviada)).length;$('conta').textContent=`Frase ${n+1} de ${L.length} · ${env===L.length?'todas enviadas':env+(env===1?' enviada':' enviadas')}`;
 $('pontos').replaceChildren(...L.map((x,i)=>{const d=da(x),b=el('button',{className:d.some(t=>t.enviada)?'e':d.length?'g':'',onclick:()=>vai(i)});b.setAttribute('aria-label',`Frase ${i+1}${b.className==='e'?', enviada':b.className?', gravada':''}`);if(i===n)b.setAttribute('aria-current','true');return b}));
 const d=da(f);$('tomadas').replaceChildren(...d.map((t,i)=>{const av=t.pico>=.99?'Estourou: afaste um pouco o microfone':t.pico<.03?'Muito baixo: chegue mais perto':'';
  const e=el('button',{textContent:t.enviada?'Enviada':t.indo?'Enviando…':'Enviar',className:t.enviada||av?'':'p',onclick:()=>envia(t)});if(t.enviada||t.indo)e.dataset.fixo='1';
  const x=el('button',{textContent:'Apagar'});x.onclick=()=>apaga(t,x);if(t.indo)x.dataset.fixo='1';
  return el('div',{className:'t'},el('p',{},el('b',{textContent:'Gravação '+(i+1)}),el('span',{className:t.enviada?'ok':av?'av':'',textContent:t.segundos.toFixed(1).replace('.',',')+' s'+(t.enviada?' · enviada e conferida':av?' · '+av:'')})),
   el('div',{className:'l'},el('button',{textContent:tocando?.t===t?'Parar':'Ouvir',onclick:()=>ouve(t)}),e,x))}).reverse());trava()}
function vai(i){if(G||i<0||i>=L.length)return;para();alerta('');n=i;mostra();scrollTo(0,0)}
$('gravar').onclick=()=>G?termina():comeca();$('antes').onclick=()=>vai(n-1);$('depois').onclick=()=>vai(n+1);

/* ---------- início ---------- */
const falta=(t,x,link)=>{$('v-titulo').textContent=t;$('v-texto').textContent=x;$('v-link').hidden=!link};
(async()=>{
 if(!chave)return falta('Falta ligar o envio neste aparelho','Toque no botão, abra “Envio” no fim da página e conecte. Depois volte para cá.',true);
 if(!navigator.mediaDevices||!window.AudioWorkletNode)return falta('Este navegador não grava','Abra esta página no Chrome.');
 bd=await abreBd();T=await tx('readonly',s=>s.getAll());T.forEach(t=>delete t.indo);
 let t=localStorage.getItem('frases');try{t=await busca()}catch(e){if(!t||e.status===401)return falta('Não consegui abrir as frases',e.message,e.status===401);alerta(e.message+' Você pode gravar assim mesmo e enviar depois.')}
 L=JSON.parse(t).frases;if(!L.length)return falta('Nenhuma frase para gravar agora','');
 n=Math.max(0,L.findIndex(f=>!da(f).some(x=>x.enviada)));$('vazio').hidden=true;$('tela').hidden=false;mostra();mics().catch(()=>{})
})().catch(e=>falta('Não consegui abrir',e.message));
