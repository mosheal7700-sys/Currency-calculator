(() => {
'use strict';
const STORAGE_KEY='travelJournalTripsV1';
const $=id=>document.getElementById(id);
const isFirstRun = localStorage.getItem(STORAGE_KEY) === null;
let trips=loadTrips(), editingId=null, draftPlaces=[];
function loadTrips(){try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]')}catch{return []}}
if (isFirstRun) {
 trips = [{
  id:'demo-jerusalem', name:'טיול לדוגמה – יום וחצי בירושלים', start:'', end:'',
  notes:'זהו טיול לדוגמה שנועד להמחיש את פעולת היומן. אפשר לפתוח, לערוך, לשמור, לשתף או למחוק אותו. סדר התחנות הוא הצעה בלבד.',
  places:[
   {name:'שער יפו והעיר העתיקה',address:'שער יפו, ירושלים, ישראל',notes:'נקודת פתיחה נוחה לסיור בעיר העתיקה. אפשר להתחיל כאן ולשוטט בסמטאות.'},
   {name:'הכותל המערבי',address:'הכותל המערבי, ירושלים, ישראל',notes:'תחנה מרכזית בעיר העתיקה. כדאי להקדיש זמן לתצפית ולביקור ברחבה.'},
   {name:'כנסיית הקבר',address:'כנסיית הקבר, העיר העתיקה, ירושלים, ישראל',notes:'אתר היסטורי מרכזי ברובע הנוצרי. מומלץ לבדוק שעות פתיחה לפני ההגעה.'},
   {name:'שוק מחנה יהודה',address:'שוק מחנה יהודה, ירושלים, ישראל',notes:'עצירה לאוכל, קפה וסיבוב בין הדוכנים.'},
   {name:'מוזיאון ישראל',address:'מוזיאון ישראל, דרך רופין 11, ירושלים, ישראל',notes:'אפשר לסיים בביקור במוזיאון ובמוצגים המרכזיים. בדקו מראש שעות פתיחה.'}
  ]
 }];
 localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
}
function persist(){localStorage.setItem(STORAGE_KEY,JSON.stringify(trips))}
function uid(){return 't'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2600)}
function dateText(a,b){if(!a&&!b)return 'תאריכים לא הוגדרו';if(a&&b)return `${a} – ${b}`;return a||b}
function render(){
 const el=$('tripList');
 if(!trips.length){el.innerHTML='<div class="empty"><strong>עדיין אין טיולים שמורים</strong>לחץ על „טיול חדש” כדי להתחיל לתכנן.</div>';return}
 el.innerHTML=trips.map(t=>`<article class="trip-card"><h3>${esc(t.name||'טיול ללא שם')}</h3><p>🗓 ${esc(dateText(t.start,t.end))}</p><p>📍 ${(t.places||[]).length} מקומות שמורים</p><div class="card-actions"><button class="primary" data-edit="${t.id}">פתח וערוך</button><button class="secondary" data-share="${t.id}">שתף</button><button class="secondary" data-export="${t.id}">ייצא</button><button class="secondary" data-delete="${t.id}">מחק</button></div></article>`).join('');
}
function openEditor(t=null){
 editingId=t?.id||null;draftPlaces=JSON.parse(JSON.stringify(t?.places||[]));
 $('editorTitle').textContent=t?'עריכת טיול':'טיול חדש';$('tripName').value=t?.name||'';$('tripStart').value=t?.start||'';$('tripEnd').value=t?.end||'';$('tripNotes').value=t?.notes||'';
 renderPlaces();$('editor').hidden=false;$('editor').scrollIntoView({behavior:'smooth',block:'start'});
}
function closeEditor(){$('editor').hidden=true;editingId=null;draftPlaces=[]}
function renderPlaces(){
 $('places').innerHTML=draftPlaces.map((p,i)=>`<div class="place" data-index="${i}"><div class="place-head"><strong>מקום ${i+1}</strong><button type="button" class="remove" data-remove="${i}">הסר</button></div><div class="place-grid"><label>שם המקום<input data-field="name" data-i="${i}" value="${esc(p.name||'')}" placeholder="שם אתר / עיר"></label><label>כתובת או מיקום<input data-field="address" data-i="${i}" value="${esc(p.address||'')}" placeholder="כתובת, עיר או קישור למפה"></label></div><label>הערות<textarea data-field="notes" data-i="${i}" rows="2" placeholder="מה כדאי לראות או לזכור?">${esc(p.notes||'')}</textarea></label><div class="place-links">${p.address?`<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}">פתיחה ב-Google Maps</a><a target="_blank" rel="noopener" href="https://waze.com/ul?q=${encodeURIComponent(p.address)}&navigate=yes">ניווט ב-Waze</a>`:''}</div></div>`).join('');
}
function readPlaceInputs(){
 document.querySelectorAll('[data-field]').forEach(el=>{const i=Number(el.dataset.i);draftPlaces[i][el.dataset.field]=el.value});
}
function save(){
 readPlaceInputs();const t={id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),places:draftPlaces};
 if(editingId){const i=trips.findIndex(x=>x.id===editingId);if(i>=0)trips[i]=t;else trips.unshift(t)}else trips.unshift(t);
 persist();render();closeEditor();toast('הטיול נשמר במכשיר');
}
async function compressToBase64Url(text){
 const bytes=new TextEncoder().encode(text);
 if(!('CompressionStream' in window))return null;
 const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
 const compressed=new Uint8Array(await new Response(stream).arrayBuffer());
 let binary='';for(let i=0;i<compressed.length;i+=0x8000)binary+=String.fromCharCode(...compressed.subarray(i,i+0x8000));
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function decompressFromBase64Url(s){
 const base=s.replace(/-/g,'+').replace(/_/g,'/');
 const binary=atob(base+'='.repeat((4-base.length%4)%4));
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new TextDecoder().decode(await new Response(stream).arrayBuffer());
}
async function shareTrip(t){
 try{
  const token=await compressToBase64Url(JSON.stringify({format:'travel-journal-trip-v1',trip:t}));
  if(!token){toast('שיתוף קישור אינו נתמך בדפדפן הזה. אפשר לייצא לקובץ.');return}
  const url=new URL(location.href);url.hash='share='+token;
  if(url.href.length>7000){toast('הטיול גדול מדי לקישור. השתמש בייצוא לקובץ.');return}
  await navigator.clipboard.writeText(url.href);toast('קישור השיתוף הועתק');
 }catch(e){toast('לא ניתן ליצור קישור. אפשר לנסות ייצוא לקובץ.')}
}
function exportTrip(t){
 const blob=new Blob([JSON.stringify({format:'travel-journal-trip-v1',trip:t},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(t.name||'trip').replace(/[\\/:*?"<>|]/g,'_')+'.json';a.click();URL.revokeObjectURL(a.href);
}
async function handleShareHash(){
 const match=location.hash.match(/^#share=(.+)$/);if(!match)return;
 try{
  const obj=JSON.parse(await decompressFromBase64Url(match[1]));
  if(obj.format!=='travel-journal-trip-v1'||!obj.trip)throw new Error('bad format');
  const t=obj.trip;
  $('sharedNotice').hidden=false;
  $('sharedNotice').innerHTML=`<strong>קיבלת טיול לשיתוף: ${esc(t.name||'טיול ללא שם')}</strong><p>אפשר לייבא עותק של הטיול למכשיר שלך. השינויים שתבצע לא ישפיעו על הטיול המקורי.</p><button id="acceptShared" class="primary">ייבא את הטיול ליומן שלי</button>`;
  $('acceptShared').addEventListener('click',()=>{
   const copy={...t,id:uid(),places:(t.places||[]).map(p=>({...p}))};trips.unshift(copy);persist();render();$('sharedNotice').hidden=true;history.replaceState(null,'',location.pathname+location.search);toast('הטיול יובא בהצלחה');
  });
 }catch(e){$('sharedNotice').hidden=false;$('sharedNotice').textContent='קישור השיתוף אינו תקין או שאינו נתמך.'}
}
$('newTripBtn').addEventListener('click',()=>openEditor());
$('closeEditor').addEventListener('click',closeEditor);
$('addPlaceBtn').addEventListener('click',()=>{readPlaceInputs();draftPlaces.push({name:'',address:'',notes:''});renderPlaces()});
$('places').addEventListener('input',e=>{const el=e.target;if(el.dataset.field)draftPlaces[Number(el.dataset.i)][el.dataset.field]=el.value});
$('places').addEventListener('click',e=>{const i=e.target.dataset.remove;if(i!==undefined){readPlaceInputs();draftPlaces.splice(Number(i),1);renderPlaces()}});
$('saveTripBtn').addEventListener('click',save);
$('shareTripBtn').addEventListener('click',()=>{readPlaceInputs();const t={id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),places:draftPlaces};shareTrip(t)});
$('exportTripBtn').addEventListener('click',()=>{readPlaceInputs();exportTrip({id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),places:draftPlaces})});
$('tripList').addEventListener('click',e=>{
 const b=e.target;
 if(b.dataset.edit){const t=trips.find(x=>x.id===b.dataset.edit);if(t)openEditor(t)}
 if(b.dataset.share){const t=trips.find(x=>x.id===b.dataset.share);if(t)shareTrip(t)}
 if(b.dataset.export){const t=trips.find(x=>x.id===b.dataset.export);if(t)exportTrip(t)}
 if(b.dataset.delete){const t=trips.find(x=>x.id===b.dataset.delete);if(t&&confirm(`למחוק את הטיול „${t.name}”?`)){trips=trips.filter(x=>x.id!==t.id);persist();render()}}
});
$('importBtn').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const obj=JSON.parse(await file.text());if(obj.format!=='travel-journal-trip-v1'||!obj.trip)throw new Error();trips.unshift({...obj.trip,id:uid()});persist();render();toast('הטיול יובא בהצלחה')}catch{toast('הקובץ אינו קובץ טיול תקין')}e.target.value='';
});
render();handleShareHash();
if('serviceWorker'in navigator)navigator.serviceWorker.register('../service-worker.js').catch(()=>{});
})();