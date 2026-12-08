(() => {
'use strict';
const STORAGE_KEY='travelJournalTripsV1';
const GEMINI_KEY_STORAGE='travelJournalGeminiApiKey';
const GEMINI_MODEL='gemini-3.5-flash-lite';
const $=id=>document.getElementById(id);
const uid=()=>`p${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
const isFirstRun=localStorage.getItem(STORAGE_KEY)===null;
let trips=loadTrips(),editingId=null,draftDays=[];
function loadTrips(){
 try{
  if(isFirstRun){
   const demo=[{id:'demo-jerusalem',name:'טיול לדוגמה – יום וחצי בירושלים',start:'',end:'',notes:'זהו טיול לדוגמה שנועד להמחיש את פעולת היומן. אפשר לפתוח, לערוך, לשמור, לשתף או למחוק אותו. סדר התחנות הוא הצעה בלבד.',days:[{id:uid(),date:'',places:[
    {name:'שער יפו והעיר העתיקה',address:'שער יפו, ירושלים, ישראל',town:'ירושלים',notes:'נקודת פתיחה נוחה לסיור בעיר העתיקה. אפשר להתחיל כאן ולשוטט בסמטאות.'},
    {name:'הכותל המערבי',address:'הכותל המערבי, ירושלים, ישראל',town:'ירושלים',notes:'תחנה מרכזית בעיר העתיקה. כדאי להקדיש זמן לתצפית ולביקור ברחבה.'},
    {name:'כנסיית הקבר',address:'כנסיית הקבר, העיר העתיקה, ירושלים, ישראל',town:'ירושלים',notes:'אתר היסטורי מרכזי ברובע הנוצרי. מומלץ לבדוק שעות פתיחה לפני ההגעה.'},
    {name:'שוק מחנה יהודה',address:'שוק מחנה יהודה, ירושלים, ישראל',town:'ירושלים',notes:'עצירה לאוכל, קפה וסיבוב בין הדוכנים.'},
    {name:'מוזיאון ישראל',address:'מוזיאון ישראל, דרך רופין 11, ירושלים, ישראל',town:'ירושלים',notes:'אפשר לסיים בביקור במוזיאון ובמוצגים המרכזיים. בדקו מראש שעות פתיחה.'}
   ].map(normalizePlace)}]}];
   localStorage.setItem(STORAGE_KEY,JSON.stringify(demo));
   return demo;
  }
  const raw=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');
  let changed=false;
  const normalized=raw.map(t=>{
   if(Array.isArray(t.days)) return {...t,days:t.days.map(d=>({...d,id:d.id||uid(),date:d.date||'',places:(d.places||[]).map(normalizePlace)}))};
   changed=true;
   return {...t,days:[{id:uid(),date:'',places:(t.places||[]).map(normalizePlace)}]};
  });
  if(changed)localStorage.setItem(STORAGE_KEY,JSON.stringify(normalized));
  return normalized;
 }catch{return []}
}
function normalizePlace(p){return {...p,id:p.id||uid(),name:p.name||'',address:p.address||'',town:p.town||'',notes:p.notes||'',searchText:p.searchText||p.name||p.address||'',detailsVisible:typeof p.detailsVisible==='boolean'?p.detailsVisible:!!(p.name||p.address||p.town),aiAnswer:p.aiAnswer||''}}
function persist(){localStorage.setItem(STORAGE_KEY,JSON.stringify(trips))}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2800)}
function allPlaces(t){return (t.days||[]).flatMap(d=>d.places||[])}
function dateText(a,b){if(!a&&!b)return 'תאריכים לא הוגדרו';if(a&&b)return `${a} – ${b}`;return a||b}
function render(){
 const el=$('tripList');
 if(!trips.length){el.innerHTML='<div class="empty"><strong>עדיין אין טיולים שמורים</strong>לחץ על „טיול חדש” כדי להתחיל לתכנן.</div>';return}
 el.innerHTML=trips.map(t=>`<article class="trip-card"><h3>${esc(t.name||'טיול ללא שם')}</h3><p>🗓 ${esc(dateText(t.start,t.end))}</p><p>📅 ${(t.days||[]).length} ימים · 📍 ${allPlaces(t).length} מקומות</p><div class="card-actions"><button class="primary" data-edit="${esc(t.id)}">פתח וערוך</button><button class="secondary" data-share="${esc(t.id)}">שתף</button><button class="secondary" data-export="${esc(t.id)}">ייצא</button><button class="secondary" data-delete="${esc(t.id)}">מחק</button></div></article>`).join('');
}
function openEditor(t=null){
 editingId=t?.id||null;
 draftDays=clone(t?.days||[]);
 $('editorTitle').textContent=t?'עריכת טיול':'טיול חדש';
 $('tripName').value=t?.name||'';$('tripStart').value=t?.start||'';$('tripEnd').value=t?.end||'';$('tripNotes').value=t?.notes||'';
 renderDays();$('editor').hidden=false;$('editor').scrollIntoView({behavior:'smooth',block:'start'});
 if(!t){addDay(true)}
}
function closeEditor(){$('editor').hidden=true;editingId=null;draftDays=[]}
function mapsQuery(p){
 if(!p.detailsVisible)return (p.searchText||'').trim();
 return (p.address||[p.name,p.town].filter(Boolean).join(', ')||p.searchText||'').trim();
}
function navLinks(p){
 const q=mapsQuery(p);if(!q)return '';
 return `<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}">פתיחה ב-Google Maps</a><a target="_blank" rel="noopener" href="https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes">ניווט ב-Waze</a>`;
}
function renderDays(){
 $('days').innerHTML=draftDays.map((d,di)=>`<section class="day-card" data-day="${di}">
  <div class="day-head"><h3>יום ${di+1}</h3><label class="day-date">תאריך <input type="date" data-day-date="${di}" value="${esc(d.date||'')}"></label><button type="button" class="remove-day" data-remove-day="${di}">הסר יום</button></div>
  <div class="day-places">${(d.places||[]).map((p,pi)=>renderPlace(p,di,pi)).join('')}</div>
  <button type="button" class="secondary small add-place" data-add-place="${di}">＋ הוסף מיקום ליום ${di+1}</button>
 </section>`).join('');
}
function renderPlace(p,di,pi){
 const open=!!p.expanded;
 const title=p.name||p.searchText||p.address||`מיקום ${pi+1} – טרם הוגדר`;
 return `<article class="place ${open?'expanded':'collapsed'}" data-place="${di}-${pi}">
  <div class="place-collapsed-head">
   <button type="button" class="place-title" data-toggle-place="${di}-${pi}" aria-expanded="${open}">${esc(title)}</button>
  </div>
  ${open?`<div class="place-editor">
   <label>שם נקודת עניין או כתובת
    <div class="search-input-row">
     <input class="place-search" data-place-field="searchText" data-day="${di}" data-place-index="${pi}" value="${esc(p.searchText||p.name||p.address||'')}" placeholder="הקלד או אמור שם מקום / כתובת">
     <button type="button" class="mic-button secondary" data-voice="${di}-${pi}" aria-label="הכתבה קולית" title="הכתבה קולית">🎙️</button>
    </div>
   </label>
   <div class="search-actions"><button type="button" class="secondary small" data-find-place="${di}-${pi}">✨ זהה מקום עם Gemini</button><span class="search-status" id="searchStatus${di}-${pi}"></span><span class="voice-status" id="voiceStatus${di}-${pi}" aria-live="polite"></span></div>
   <div class="place-links">${navLinks(p)}</div>
   ${p.detailsVisible?`<div class="identified-details">
    <div class="place-grid"><label>שם המקום<input data-place-field="name" data-day="${di}" data-place-index="${pi}" value="${esc(p.name)}" placeholder="שם המקום"></label><label>יישוב / עיר<input data-place-field="town" data-day="${di}" data-place-index="${pi}" value="${esc(p.town)}" placeholder="עיר או יישוב"></label></div>
    <label>כתובת<input data-place-field="address" data-day="${di}" data-place-index="${pi}" value="${esc(p.address)}" placeholder="כתובת, אם ידועה"></label>
    <label>הערות אישיות לטיול<textarea data-place-field="notes" data-day="${di}" data-place-index="${pi}" rows="2">${esc(p.notes)}</textarea></label>
    <div class="ai-question"><label>שאלה על המקום<input id="aiQuestion${di}-${pi}" data-ai-question="${di}-${pi}" placeholder="כתוב כאן שאלה"></label><button type="button" class="secondary small" data-ask-place="${di}-${pi}">שאל את Gemini</button></div>
    <div class="ai-answer" id="aiAnswer${di}-${pi}">${p.aiAnswer?esc(p.aiAnswer):''}</div>
   </div>`:''}
   <div class="place-editor-actions"><button type="button" class="remove" data-remove-place="${di}-${pi}">הסר מיקום</button><button type="button" class="primary small" data-close-place="${di}-${pi}">סגור</button></div>
  </div>`:''}
 </article>`;
}
function readInputs(){
 document.querySelectorAll('[data-place-field]').forEach(el=>{
  const d=Number(el.dataset.day),p=Number(el.dataset.placeIndex);
  if(draftDays[d]?.places[p])draftDays[d].places[p][el.dataset.placeField]=el.value;
 });
 document.querySelectorAll('[data-day-date]').forEach(el=>{const d=Number(el.dataset.dayDate);if(draftDays[d])draftDays[d].date=el.value});
}
function addDay(autoOpen=false){
 readInputs();
 const day={id:uid(),date:'',places:[]};draftDays.push(day);
 if(autoOpen)day.places.push({...normalizePlace({}),expanded:true});
 renderDays();
 const di=draftDays.length-1;
 document.querySelector(`[data-day="${di}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function addPlace(di){
 readInputs();if(!draftDays[di])return;
 draftDays[di].places.push({...normalizePlace({}),expanded:true});
 renderDays();const pi=draftDays[di].places.length-1;
 document.querySelector(`[data-place="${di}-${pi}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function save(){
 readInputs();
 const t={id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),days:draftDays.map(d=>({id:d.id||uid(),date:d.date||'',places:(d.places||[]).map(p=>{const q={...p};delete q.expanded;return q})}))};
 if(editingId){const i=trips.findIndex(x=>x.id===editingId);if(i>=0)trips[i]=t;else trips.unshift(t)}else trips.unshift(t);
 persist();render();closeEditor();toast('הטיול נשמר במכשיר');
}
function tripForTransfer(t){const copy=clone(t);delete copy.places;copy.days=(copy.days||[]).map(d=>({...d,places:(d.places||[]).map(p=>{delete p.expanded;return p})}));return copy}
async function compressToBase64Url(text){
 if(!('CompressionStream'in window))return null;
 const stream=new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('gzip'));
 const bytes=new Uint8Array(await new Response(stream).arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function decompressFromBase64Url(s){
 const base=s.replace(/-/g,'+').replace(/_/g,'/'),binary=atob(base+'='.repeat((4-base.length%4)%4));
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 return new TextDecoder().decode(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function shareTrip(t){
 try{
  const token=await compressToBase64Url(JSON.stringify({format:'travel-journal-trip-v2',trip:tripForTransfer(t)}));
  if(!token){toast('שיתוף קישור אינו נתמך בדפדפן הזה. אפשר לייצא לקובץ.');return}
  const url=new URL(location.href);url.hash='share='+token;
  if(url.href.length>7000){toast('הטיול גדול מדי לקישור. השתמש בייצוא לקובץ.');return}
  await navigator.clipboard.writeText(url.href);toast('קישור השיתוף הועתק');
 }catch{toast('לא ניתן ליצור קישור. אפשר לנסות ייצוא לקובץ.')}
}
function exportTrip(t){
 const blob=new Blob([JSON.stringify({format:'travel-journal-trip-v2',trip:tripForTransfer(t)},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(t.name||'trip').replace(/[\\/:*?"<>|]/g,'_')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function normalizeImportedTrip(t){
 if(Array.isArray(t.days))return {...t,id:uid(),days:t.days.map(d=>({...d,id:uid(),places:(d.places||[]).map(normalizePlace)}))};
 return {...t,id:uid(),days:[{id:uid(),date:'',places:(t.places||[]).map(normalizePlace)}]};
}
async function handleShareHash(){
 const match=location.hash.match(/^#share=(.+)$/);if(!match)return;
 try{
  const obj=JSON.parse(await decompressFromBase64Url(match[1]));
  if(!['travel-journal-trip-v1','travel-journal-trip-v2'].includes(obj.format)||!obj.trip)throw new Error('bad format');
  const t=obj.trip;$('sharedNotice').hidden=false;
  $('sharedNotice').innerHTML=`<strong>קיבלת טיול לשיתוף: ${esc(t.name||'טיול ללא שם')}</strong><p>אפשר לייבא עותק של הטיול למכשיר שלך. השינויים שתבצע לא ישפיעו על הטיול המקורי.</p><button id="acceptShared" class="primary">ייבא את הטיול ליומן שלי</button>`;
  $('acceptShared').addEventListener('click',()=>{trips.unshift(normalizeImportedTrip(t));persist();render();$('sharedNotice').hidden=true;history.replaceState(null,'',location.pathname+location.search);toast('הטיול יובא בהצלחה')});
 }catch{$('sharedNotice').hidden=false;$('sharedNotice').textContent='קישור השיתוף אינו תקין או שאינו נתמך.'}
}
function getGeminiKey(){return localStorage.getItem(GEMINI_KEY_STORAGE)||''}
async function gemini(prompt){
 const key=getGeminiKey();if(!key)throw new Error('לא נמצא מפתח Gemini. חזור לדף הבית והזן מפתח בהגדרות AI.');
 const url=`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:0.2,maxOutputTokens:1200}})});
 let data={};try{data=await response.json()}catch{}
 if(!response.ok){
  const msg=data?.error?.message||`HTTP ${response.status}`;
  if(response.status===400||response.status===403)throw new Error('Gemini דחה את הבקשה או את המפתח. בדוק שהמפתח תקין ושיש הרשאה לשימוש ב-Gemini API.');
  if(response.status===429)throw new Error('הגעת למגבלת הבקשות של Gemini. נסה שוב מאוחר יותר.');
  throw new Error(`שגיאת Gemini: ${msg}`);
 }
 const text=(data.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('\n').trim();
 if(!text)throw new Error('Gemini לא החזיר תשובה. נסה לנסח מחדש.');
 return text;
}
function extractJson(text){
 const cleaned=text.replace(/```(?:json)?/gi,'').replace(/```/g,'').trim();
 const start=cleaned.indexOf('{'),end=cleaned.lastIndexOf('}');
 if(start<0||end<=start)throw new Error('תשובת הזיהוי לא הייתה במבנה צפוי. נסה שוב.');
 return JSON.parse(cleaned.slice(start,end+1));
}
async function findPlace(di,pi){
 readInputs();const p=draftDays[di]?.places[pi];if(!p)return;
 const query=(p.searchText||p.name||p.address||'').trim();if(!query){toast('הקלד או אמור תחילה שם מקום או כתובת');return}
 const status=$(`searchStatus${di}-${pi}`);status.textContent='Gemini מזהה את המקום…';
 try{
  const raw=await gemini(`אתה מסייע בזיהוי מקומות לטיול. זהה את המקום הבא לפי שם החיפוש: "${query}". המשתמש דובר עברית ומחפש בעיקר מקומות בישראל אך ייתכן שגם בעולם. החזר אובייקט JSON בלבד, ללא Markdown, עם השדות: name (השם הרשמי/המוכר של המקום), town (עיר או יישוב), address (כתובת רחוב מלאה רק אם ידועה בביטחון, אחרת מחרוזת ריקה), summary (משפט קצר שמסביר מהו המקום), confidence ("high","medium" או "low"). אל תמציא כתובת, עיר או פרטים. אם יש כמה מקומות אפשריים או שאין זיהוי בטוח, ציין זאת ב-summary והשתמש ב-confidence נמוך. אין צורך בקואורדינטות.`);
  const obj=extractJson(raw);
  if(obj.name)p.name=String(obj.name);if(obj.town)p.town=String(obj.town);if(obj.address)p.address=String(obj.address);
  p.searchText=query;p.detailsVisible=true;p.expanded=true;renderDays();
  const st=$(`searchStatus${di}-${pi}`);if(st)st.textContent=`זוהה: ${obj.summary||'הפרטים מולאו. בדוק שהם מתאימים.'} · רמת ביטחון: ${obj.confidence||'לא צוינה'}`;
 }catch(err){status.textContent=err.message;toast(err.message)}
}
async function askAboutPlace(di,pi){
 readInputs();const p=draftDays[di]?.places[pi];if(!p)return;
 const question=$(`aiQuestion${di}-${pi}`)?.value.trim();
 if(!question){toast('כתוב שאלה על המקום');return}
 const answer=$(`aiAnswer${di}-${pi}`);answer.textContent='Gemini מכין תשובה…';
 try{
  const raw=await gemini(`ענה בעברית ובאופן שימושי למטייל. המקום: ${p.name||'לא צוין'}, יישוב: ${p.town||'לא צוין'}, כתובת: ${p.address||'לא צוינה'}. שאלת המשתמש: ${question}. אם אינך בטוח בפרט עדכני כגון שעות פתיחה, מחיר או מצב פעילות, ציין שצריך לבדוק מול מקור רשמי. אל תמציא עובדות.`);
  p.aiAnswer=raw;answer.textContent=raw;
 }catch(err){answer.textContent=err.message}
}
let activeRecognition=null;
function startVoiceInput(di,pi,button){
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SpeechRecognition){toast('הכתבה קולית אינה נתמכת בדפדפן הזה. אפשר להשתמש בהקלדה או בהכתבה של המקלדת.');return}
 if(activeRecognition){try{activeRecognition.stop()}catch{};activeRecognition=null;return}
 const input=document.querySelector(`[data-place-field="searchText"][data-day="${di}"][data-place-index="${pi}"]`);
 const status=$(`voiceStatus${di}-${pi}`);if(!input)return;
 const recognition=new SpeechRecognition();activeRecognition=recognition;
 recognition.lang='he-IL';recognition.interimResults=true;recognition.continuous=false;recognition.maxAlternatives=1;
 button.classList.add('recording');button.textContent='■';if(status)status.textContent='מקשיב… דבר עכשיו';
 recognition.onresult=event=>{
  let finalText='',interim='';
  for(let i=event.resultIndex;i<event.results.length;i++){
   const text=event.results[i][0]?.transcript||'';
   if(event.results[i].isFinal)finalText+=text;else interim+=text;
  }
  const value=(finalText||interim).trim();
  if(value){input.value=value;const p=draftDays[di]?.places[pi];if(p)p.searchText=value;const links=input.closest('.place-editor')?.querySelector('.place-links');if(links&&p)links.innerHTML=navLinks(p);const title=input.closest('.place')?.querySelector('.place-title');if(title&&p&&!p.detailsVisible)title.textContent=value;}
 };
 recognition.onerror=event=>{if(status)status.textContent=event.error==='not-allowed'?'נדרשת הרשאת מיקרופון': 'לא ניתן לבצע הכתבה. אפשר לנסות שוב.'};
 recognition.onend=()=>{button.classList.remove('recording');button.textContent='🎙️';if(status&&status.textContent==='מקשיב… דבר עכשיו')status.textContent='';if(activeRecognition===recognition)activeRecognition=null};
 try{recognition.start()}catch{activeRecognition=null;button.classList.remove('recording');button.textContent='🎙️';if(status)status.textContent='לא ניתן להפעיל מיקרופון כרגע'}
}
$('newTripBtn').addEventListener('click',()=>openEditor());
$('closeEditor').addEventListener('click',closeEditor);
$('addDayBtn').addEventListener('click',()=>addDay(true));
$('saveTripBtn').addEventListener('click',save);
$('shareTripBtn').addEventListener('click',()=>{readInputs();const t={id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),days:draftDays};shareTrip(t)});
$('exportTripBtn').addEventListener('click',()=>{readInputs();exportTrip({id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),days:draftDays})});
$('days').addEventListener('input',e=>{
 const el=e.target;
 if(el.dataset.placeField){const d=+el.dataset.day,p=+el.dataset.placeIndex;if(draftDays[d]?.places[p]){draftDays[d].places[p][el.dataset.placeField]=el.value;const field=el.dataset.placeField;if(['searchText','name','town','address'].includes(field)){const card=el.closest('.place-editor');const links=card?.querySelector('.place-links');if(links)links.innerHTML=navLinks(draftDays[d].places[p]);const title=el.closest('.place')?.querySelector('.place-title');if(title&&(!draftDays[d].places[p].detailsVisible||field==='name'))title.textContent=draftDays[d].places[p].name||draftDays[d].places[p].searchText||`מיקום ${p+1} – טרם הוגדר`;}}}
 if(el.dataset.dayDate!==undefined){const d=+el.dataset.dayDate;if(draftDays[d])draftDays[d].date=el.value}
});
$('days').addEventListener('click',e=>{
 const voice=e.target.closest('[data-voice]');if(voice){const [d,p]=voice.dataset.voice.split('-').map(Number);startVoiceInput(d,p,voice);return}
 const find=e.target.closest('[data-find-place]');if(find){const [d,p]=find.dataset.findPlace.split('-').map(Number);findPlace(d,p);return}
 const ask=e.target.closest('[data-ask-place]');if(ask){const [d,p]=ask.dataset.askPlace.split('-').map(Number);askAboutPlace(d,p);return}
 const add=e.target.closest('[data-add-place]');if(add){addPlace(+add.dataset.addPlace);return}
 const rmDay=e.target.closest('[data-remove-day]');if(rmDay){readInputs();const d=+rmDay.dataset.removeDay;if(confirm(`להסיר את יום ${d+1} וכל המקומות שבו?`)){draftDays.splice(d,1);renderDays()}return}
 const rm=e.target.closest('[data-remove-place]');if(rm){readInputs();const [d,p]=rm.dataset.removePlace.split('-').map(Number);draftDays[d].places.splice(p,1);renderDays();return}
 const close=e.target.closest('[data-close-place]');if(close){readInputs();const [d,p]=close.dataset.closePlace.split('-').map(Number);draftDays[d].places[p].expanded=false;renderDays();return}
 const toggle=e.target.closest('[data-toggle-place]');if(toggle){readInputs();const [d,p]=toggle.dataset.togglePlace.split('-').map(Number);draftDays[d].places[p].expanded=!draftDays[d].places[p].expanded;renderDays();return}
});
$('tripList').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.edit){const t=trips.find(x=>x.id===b.dataset.edit);if(t)openEditor(t)}
 if(b.dataset.share){const t=trips.find(x=>x.id===b.dataset.share);if(t)shareTrip(t)}
 if(b.dataset.export){const t=trips.find(x=>x.id===b.dataset.export);if(t)exportTrip(t)}
 if(b.dataset.delete){const t=trips.find(x=>x.id===b.dataset.delete);if(t&&confirm(`למחוק את הטיול „${t.name}”?`)){trips=trips.filter(x=>x.id!==t.id);persist();render()}}
});
$('importBtn').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const obj=JSON.parse(await file.text());if(!['travel-journal-trip-v1','travel-journal-trip-v2'].includes(obj.format)||!obj.trip)throw new Error();trips.unshift(normalizeImportedTrip(obj.trip));persist();render();toast('הטיול יובא בהצלחה')}catch{toast('הקובץ אינו קובץ טיול תקין')}e.target.value='';
});
render();handleShareHash();
if('serviceWorker'in navigator)navigator.serviceWorker.register('../service-worker.js').catch(()=>{});
})();