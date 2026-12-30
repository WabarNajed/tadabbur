
/* Tadabbur: pre-rendered commentary with independently selected authentic Quran recitations.
   All verse references and media checksums must be verified in the narration index. */
(()=>{
'use strict';
const rootApp=document.querySelector('#app');if(!rootApp)return;
const audio=new Audio();audio.preload='metadata';let ui=null,task=0,aborter=null,blob=null,current=null,manifest=null,part=0,end=0,ready=false,wanted=false,loading=false,ended=false,indexPromise=null,indexAt=0;
const tr=(a,b)=>document.documentElement.lang==='ar'?a:b;
const checkedMediaUrl=u=>{const x=new URL(u,location.href);if(x.origin===location.origin&&x.pathname.startsWith(new URL('./',location.href).pathname))return x.href;
if(x.protocol==='https:'&&x.hostname==='raw.githubusercontent.com'&&/^\/WabarNajed\/tadabbur\/[0-9a-f]{40}\/audio-staging\/ep\d+\/(?:manifest\.json|commentary-\d{3}\.mp3)$/i.test(x.pathname)&&!x.search&&!x.hash)return x.href;throw Error('رابط التسجيل غير محقق')};
async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function verified(url,sha,signal){if(!/^[a-f0-9]{64}$/.test(sha))throw Error('بصمة الملف غير متاحة');const r=await fetch(checkedMediaUrl(url),{signal,cache:'force-cache'});if(!r.ok)throw Error('تعذر تحميل ملف التسجيل');const bytes=await r.arrayBuffer();if(await digest(bytes)!==sha)throw Error('تعذر التحقق من سلامة التسجيل');return bytes}
function release(){audio.pause();audio.removeAttribute('src');audio.load();if(blob){URL.revokeObjectURL(blob);blob=null}}
function paint(message){if(!ui?.isConnected)return;const p=ui.querySelector('[data-n-player-status]');if(message!==undefined)p.textContent=message;
ui.querySelector('[data-n-player-play]').textContent=loading?tr('جارٍ التحميل…','Loading…'):!audio.paused?tr('إيقاف مؤقت','Pause'):ended?tr('استمع من البداية','Restart'):tr('تشغيل','Play');
ui.querySelector('[data-n-player-play]').disabled=loading;
ui.querySelector('[data-n-player-prev]').disabled=loading||!manifest||part===0;
ui.querySelector('[data-n-player-next]').disabled=loading||!manifest||part>=manifest.segments.length-1;
ui.querySelector('[data-n-player-count]').textContent=manifest?tr('المقطع ','Segment ')+(part+1)+' / '+manifest.segments.length:tr('التسجيل جاهز مسبقًا','Pre-rendered narration');
const pr=ui.querySelector('progress');pr.max=manifest?.segments.length||1;pr.value=manifest?part+(ended?1:0):0;
}
function halt(message=tr('متوقف','Stopped'),reset=true){task++;aborter?.abort();ready=false;wanted=false;loading=false;end=0;ended=false;release();if(reset){manifest=null;part=0}paint(message)}
function clearIfDetached(){if(ui&&!ui.isConnected){halt('',true);ui=null;current=null}}
function index(){if(!indexPromise||Date.now()-indexAt>60000){indexAt=Date.now();indexPromise=fetch('./narration-index.json',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))}return indexPromise}
function validateManifest(m,id){
 if(m.episode_id!==id||m.render_complete!==true||!Array.isArray(m.segments)||m.segments.length<2||m.segments.length>500)throw Error('تسجيل الحلقة غير مكتمل');
 for(const seg of m.segments){if(seg.type==='ayah'){if(!checkedQuoteRef([seg.surah,seg.start,seg.end]))throw Error('مرجع آية غير محقق')}
 else if(seg.type==='commentary'){if(!/^commentary-\d{3}\.mp3$/.test(seg.file)||!/^[a-f0-9]{64}$/.test(seg.sha256)||!Number.isFinite(seg.duration)||seg.duration<=0)throw Error('مقطع الشرح غير محقق')}
 else throw Error('نوع المقطع غير مدعوم')}
 return m
}
async function metadata(src,token){await new Promise((res,rej)=>{let done=false;const timer=setTimeout(()=>finish(Error('تعذر تحميل الصوت')),20000);function finish(e){if(done)return;done=true;clearTimeout(timer);audio.removeEventListener('loadedmetadata',m);audio.removeEventListener('error',err);e?rej(e):res()}const m=()=>finish();const err=()=>finish(Error('تعذر تحميل الصوت'));audio.addEventListener('loadedmetadata',m,{once:true});audio.addEventListener('error',err,{once:true});audio.src=src;audio.load();if(audio.readyState>=1)finish()});if(token!==task)throw Error('cancelled')}
async function play(){if(!ready)return;wanted=true;try{await audio.play();paint()}catch{wanted=false;paint(tr('اضغط تشغيل مرة أخرى لبدء الصوت','Press Play again to begin'))}}
async function loadPart(n,autoplay=true){
 const token=++task;aborter?.abort();aborter=new AbortController();release();ready=false;loading=true;end=0;ended=false;wanted=autoplay;part=n;paint(tr('جارٍ تجهيز المقطع…','Preparing segment…'));
 try{const seg=manifest.segments[n];if(!seg)throw Error('مقطع غير موجود');
 if(seg.type==='commentary'){const u=new URL(seg.file,current.manifest).href;const bytes=await verified(u,seg.sha256,aborter.signal);if(token!==task)return;blob=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));await metadata(blob,token);if(Math.abs(audio.duration-seg.duration)>1.2)throw Error('مدة التسجيل لا تطابق الفهرس');paint(tr('شرح الحلقة · صوت فصيح','Commentary · Fasih'))}
 else{const r=favGet();const d=await favSource(r,seg.surah,aborter.signal);if(token!==task)return;let src=d.meta.url;if(d.blob){blob=URL.createObjectURL(d.blob);src=blob}const start=d.rows[seg.start-1][1]/1000;end=d.rows[seg.end-1][2]/1000;await metadata(src,token);if(end>audio.duration+1.5||start>=end)throw Error('توقيت الآيات غير محقق');audio.currentTime=seg.start===1?0:start;const s=lpChapter(seg.surah);paint(s.heading+' · '+seg.start+(seg.start===seg.end?'':'–'+seg.end)+' · '+r.name)}
 if(token!==task)return;loading=false;ready=true;paint();if(wanted)await play()
 }catch(e){if(token!==task)return;ready=false;loading=false;wanted=false;paint(e.message||tr('تعذر تشغيل المقطع','Could not play segment'))}
}
async function begin(){
 if(loading)return;
 if(ready&&!ended){if(audio.paused)await play();else{wanted=false;audio.pause();paint()}return}
 if(manifest){await loadPart(ended?0:part);return}
 const token=++task;aborter?.abort();aborter=new AbortController();loading=true;paint(tr('جارٍ تجهيز الحلقة…','Preparing episode…'));
 try{
 if(lpView.open){lpStop();lpView.close()}npStop();stopAudio();
 const bytes=await verified(current.manifest,current.sha256,aborter.signal);if(token!==task)return;
 const m=JSON.parse(new TextDecoder().decode(bytes));const e=episodes.find(x=>x.id===current.id);if(!e||!current.source_body_sha256||await digest(new TextEncoder().encode(e.body))!==current.source_body_sha256||(m.source_body_sha256&&m.source_body_sha256!==current.source_body_sha256))throw Error(tr('النص تغير؛ التسجيل يحتاج تحديثًا','Episode text changed; recording needs updating'));manifest=validateManifest(m,current.id);part=0;loading=false;await loadPart(0);
 }catch(e){if(token!==task)return;loading=false;wanted=false;paint(e.message||tr('تعذر تشغيل التسجيل','Could not play recording'))}
}
function nextPart(){if(!ready)return;ready=false;audio.pause();if(part+1<manifest.segments.length){void loadPart(part+1,true)}else{wanted=false;ended=true;paint(tr('انتهى الاستماع للحلقة','Episode listening complete'))}}
audio.addEventListener('ended',nextPart);audio.addEventListener('timeupdate',()=>{if(ready&&end&&audio.currentTime>=end)nextPart()});setInterval(()=>{if(ready&&end&&!audio.paused&&audio.currentTime>=end)nextPart()},65);audio.addEventListener('play',()=>paint());audio.addEventListener('pause',()=>paint());
async function attach(){
 clearIfDetached();const p=rootApp.querySelector('.reader .audio-panel');if(!p||p.querySelector('[data-narration-player]')||window.__tadGuideActive)return;
 const route=location.hash.slice(1).split('/');if(!['episode','lookup'].includes(route[0]))return;const id=Number(route[1]);if(!id)return;const entries=await index();if(!p.isConnected||p.querySelector('[data-narration-player]'))return;const entry=entries[String(id)];if(!entry||entry.ready!==true)return;
 try{current={id,manifest:checkedMediaUrl(entry.manifest),sha256:entry.sha256,source_body_sha256:entry.source_body_sha256}}catch{return}
 const box=document.createElement('section');box.dataset.narrationPlayer='1';box.className='fasih-preview-block';box.innerHTML='<strong>'+tr('استمع إلى الحلقة كاملة','Listen to the full episode')+'</strong><small>'+tr('الشرح بصوت فصيح · الآيات بتلاوة قارئك المفضل','Arabic commentary by Fasih · Quran recitation by your favourite reciter')+'</small><progress max="1" value="0" style="width:100%" aria-label="تقدّم الاستماع"></progress><small data-n-player-count></small><div class="row"><button class="outline" data-n-player-prev>'+tr('السابق','Previous')+'</button><button data-n-player-play>'+tr('تشغيل','Play')+'</button><button class="outline" data-n-player-next>'+tr('التالي','Next')+'</button></div><button class="outline" data-n-player-stop>'+tr('إيقاف','Stop')+'</button><small data-n-player-status role="status"></small><small>'+tr('مصدر التلاوة: المكتبة الصوتية للقرآن الكريم. نموذج فصيح: يحيى النواسني (NightPrince)، CPML غير التجاري.','Recitation: MP3Quran. Fasih: Yahya Elnawasany (NightPrince), non-commercial CPML.')+'</small>';
 p.append(box);ui=box;paint(tr('جاهز للاستماع','Ready to listen'));
 box.querySelector('[data-n-player-play]').onclick=()=>void begin();
 box.querySelector('[data-n-player-prev]').onclick=()=>{if(manifest&&part>0)void loadPart(part-1,true)};
 box.querySelector('[data-n-player-next]').onclick=()=>{if(manifest&&part+1<manifest.segments.length)void loadPart(part+1,true)};
 box.querySelector('[data-n-player-stop]').onclick=()=>halt();
}
const observe=new MutationObserver(()=>{void attach()});observe.observe(rootApp,{childList:true,subtree:true});void attach();
window.addEventListener('hashchange',()=>{halt();clearIfDetached();void attach()});window.addEventListener('pagehide',()=>halt());
document.addEventListener('click',e=>{if(e.target.closest('[data-np-surah],[data-listen-start],[data-tour-open]'))halt()},true);
})();
