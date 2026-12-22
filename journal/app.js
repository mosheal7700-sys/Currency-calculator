(() => {
'use strict';
const STORAGE_KEY='travelJournalTripsV1';
const GEMINI_KEY_STORAGE='travelJournalGeminiApiKey';
const MAX_SHARE_URL=200000;
const GEMINI_MODEL='gemini-3.5-flash-lite';
const $=id=>document.getElementById(id);
// מסך עריכת טיול נפרד חזותית + חיווי שמירה אוטומטית.
const viewStyle=document.createElement('style');viewStyle.textContent='body.editing-trip #tripList,body.editing-trip .toolbar,body.editing-trip #sharedNotice{display:none!important}body.editing-trip #editor{display:block!important;margin-top:0}#saveStatus{font-size:.82rem;color:#667085;margin-inline-start:auto} .transport-toggles{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:8px 0 14px;padding:9px;background:#eef4fb;border-radius:10px}.transport-toggles label{display:inline-flex;align-items:center;gap:5px;margin:0;font-weight:500}.transport-toggles input{width:18px;height:18px;margin:0;accent-color:#1d5795}';document.head.appendChild(viewStyle);
const saveStatus=document.createElement('span');saveStatus.id='saveStatus';saveStatus.textContent='השינויים נשמרים אוטומטית';$('editorTitle')?.parentElement?.appendChild(saveStatus);if($('saveTripBtn'))$('saveTripBtn').hidden=true;
const uid=()=>`p${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
const safeHttp=u=>{u=String(u||'').trim();return /^https?:\/\//i.test(u)?u:''};
const MAX_ATT_BYTES=10*1024*1024;
// קבצים מצורפים (תמונות ו-PDF) נשמרים ב-IndexedDB ולא ב-localStorage, כדי לא לחרוג ממכסת האחסון.
let dbPromise=null;
function fileDb(){return dbPromise||(dbPromise=new Promise((res,rej)=>{if(!window.indexedDB){rej(new Error('אחסון קבצים אינו נתמך בדפדפן הזה'));return}const r=indexedDB.open('travelJournalFiles',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))}
async function idb(mode,fn){const db=await fileDb();return new Promise((res,rej)=>{const tx=db.transaction('files',mode);const rq=fn(tx.objectStore('files'));tx.oncomplete=()=>res(rq&&rq.result);tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})}
const putFile=(id,blob)=>idb('readwrite',st=>st.put(blob,id));
const getFile=id=>idb('readonly',st=>st.get(id)).catch(()=>null);
const delFile=id=>idb('readwrite',st=>st.delete(id)).catch(()=>{});
const fileUrls=new Map();
async function fileUrl(id){if(fileUrls.has(id))return fileUrls.get(id);const blob=await getFile(id);if(!blob)return '';const u=URL.createObjectURL(blob);fileUrls.set(id,u);return u}
const linksOnly=l=>(l||[]).filter(a=>a&&a.kind==='link'&&safeHttp(a.url));
function deleteAttList(list){(list||[]).forEach(a=>{if(a.kind!=='link'){delFile(a.id);const u=fileUrls.get(a.id);if(u){URL.revokeObjectURL(u);fileUrls.delete(a.id)}}})}
function deleteFilesOf(places){(places||[]).forEach(p=>deleteAttList(p.attachments))}
function deleteDayFiles(day){if(!day)return;deleteAttList(day.attachments);deleteFilesOf(day.places)}
function allAttLists(t){
 const lists=[t.attachments=t.attachments||[]];
 (t.days||[]).forEach(d=>{lists.push(d.attachments=d.attachments||[]);(d.places||[]).forEach(p=>lists.push(p.attachments=p.attachments||[]))});
 return lists;
}
const blobToDataUrl=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b)});
const isFirstRun=localStorage.getItem(STORAGE_KEY)===null;
const AIRPORT_RE=/(נמל תעופה|נמל התעופה|שדה תעופה|שדה התעופה|airport)/i;
let reorgSnapshot=null;
let trips=loadTrips(),editingId=null,draftDays=[],autoSaveTimer=null,autoSaveBusy=false,openDayIdx=null,draftTripObj={attachments:[]};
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
   if(Array.isArray(t.days)) return {...t,days:t.days.map((d,index)=>({...d,id:d.id||uid(),date:d.date||'',collapsed:index===0?!!d.collapsed:true,routeCollapsed:typeof d.routeCollapsed==='boolean'?d.routeCollapsed:true,transportModes:d.transportModes||{walking:true,driving:true,transit:true},publicTransit:d.publicTransit!==false,segmentModes:d.segmentModes||{},segmentRecommendations:d.segmentRecommendations||{},places:(d.places||[]).map(normalizePlace)}))};
   changed=true;
   return {...t,days:[{id:uid(),date:'',routeCollapsed:true,transportModes:{walking:true,driving:true,transit:true},publicTransit:true,segmentModes:{},segmentRecommendations:{},places:(t.places||[]).map(normalizePlace)}]};
  });
  if(changed)localStorage.setItem(STORAGE_KEY,JSON.stringify(normalized));
  return normalized;
 }catch{return []}
}
function normalizePlace(p){return {...p,id:p.id||uid(),name:p.name||'',address:p.address||'',town:p.town||'',notes:p.notes||'',searchText:p.searchText||p.name||p.address||'',detailsVisible:typeof p.detailsVisible==='boolean'?p.detailsVisible:!!(p.name||p.address||p.town),aiAnswer:p.aiAnswer||'',website:p.website||'',attachments:Array.isArray(p.attachments)?p.attachments.filter(a=>a&&a.id&&a.kind):[]}}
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
 draftDays=clone(t?.days||[]);let foundOpen=false;draftDays.forEach(d=>{if(!d.collapsed&&!foundOpen)foundOpen=true;else d.collapsed=true});
 $('aiBuilder').hidden=true;$('aiBuildToggle').setAttribute('aria-expanded','false');$('aiBuildStatus').textContent='';$('aiDest').value='';openDayIdx=null;attOpen.clear();draftTripObj={attachments:clone(t?.attachments||[]),aiRequest:t?.aiRequest||null,fromFile:!!t?.fromFile,brief:t?.brief||null};reorgSnapshot=null;setTimeout(()=>{try{syncUndoReorg()}catch{}},0);document.body.classList.remove('editing-day');$('editorTitle').textContent=t?'עריכת טיול':'טיול חדש';
 $('tripName').value=t?.name||'';$('tripStart').value=t?.start||'';$('tripEnd').value=t?.end||'';$('tripNotes').value=t?.notes||'';lastAutoEnd=(validISO(t?.start)&&draftDays.length&&t?.end===addDaysISO(t.start,draftDays.length-1))?t.end:'';applyDates();
 $('tripDetailsFields').hidden=true;$('tripDetailsToggle').textContent='＋ פרטי הטיול';$('tripDetailsToggle').setAttribute('aria-expanded','false');renderDays();$('editor').hidden=false;document.body.classList.add('editing-trip');$('editor').scrollIntoView({behavior:'smooth',block:'start'});
 if(!t){addDay(true)}
}
function closeEditor(){
 if(editingId||$('tripName').value.trim()||$('tripStart').value||$('tripEnd').value||$('tripNotes').value.trim()||draftDays.some(d=>d.date||d.anchor||d.endAnchor||(d.places||[]).some(p=>p.searchText||p.name||p.address||p.town||p.notes)))persistDraft(true);
 $('editor').hidden=true;document.body.classList.remove('editing-trip','editing-day');if(history.state&&history.state.jDay!==undefined)history.replaceState(null,'');openDayIdx=null;editingId=null;draftDays=[];render();
}

// ===== קואורדינטות, נקודות גישה וסימוני אמינות =====
function parseCoords(lat,lng,src){lat=Number(lat);lng=Number(lng);if(!isFinite(lat)||!isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(lat===0&&lng===0))return null;return {lat:+lat.toFixed(6),lng:+lng.toFixed(6),src:src||'ai'}}
function parseCoordsText(t){
 t=String(t||'').trim();
 const mapy=t.match(/[?&]x=(-?\d+(?:\.\d+)?)&y=(-?\d+(?:\.\d+)?)/)||null; // Mapy.com: x=אורך, y=רוחב
 if(mapy)return parseCoords(mapy[2],mapy[1],'paste');
 const osm=t.match(/mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/)||t.match(/#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/); // OpenStreetMap
 if(osm)return parseCoords(osm[1],osm[2],'paste');
 const m=t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)||t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)||t.match(/[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/)||t.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
 return m?parseCoords(m[1],m[2],'paste'):null;
}
function kmBetween(a,b){const R=6371,t=x=>x*Math.PI/180,dl=t(b.lat-a.lat),dg=t(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(t(a.lat))*Math.cos(t(b.lat))*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
function parseAccess(h){const m=String(h||'').match(/^\s*(pier|cablecar|parking|viewpoint|entrance)\s*[|:]\s*(.+)$/i);return m?{type:m[1].toLowerCase(),name:m[2].trim()}:null}
const GENERIC_RE=/\b(river|lake|bay|valley|pass|plateau|mountain|mountains|mount|village|old quarter|delta|archipelago|canyon|gorge|forest|national park|waterfall)\b|(^|\s)(נהר|אגם|מפרץ|עמק|מעבר|הר|הרי|כפר|רובע|שמורת|קניון)(\s|$)/i;
function isGenericPlace(p){
 if(!p||p.verified||p.accessStop||p.accessName||(p.coords&&p.coords.src==='paste'))return false;
 const txt=`${p.name||''} ${p.searchText||''}`;
 if(/kaufhaus|\bmall\b|shopping|outlet|plaza|galleria|\bcent(er|re)\b|מרכז קניות|קניות|חנות|שוק/i.test(txt))return false; // "קניון" יכול להיות גם מרכז קניות
 const en=String(p.name||'').match(/\(([^)]*[A-Za-z][^)]*)\)\s*$/);
 if(en&&!/(^|\s)(נהר|אגם|מפרץ|עמק|מעבר|הר|הרי|כפר|רובע|שמורת)(\s|$)/.test(String(p.name||''))&&!GENERIC_RE.test(`${en[1]} ${p.searchText||''}`)&&!/[A-Za-z]/.test(String(p.searchText||'').replace(en[1],'')))return false; // יש שם באנגלית שאינו מציין תכונת טבע
 return GENERIC_RE.test(txt);
}
// מקום שרחוק מאוד משאר מקומות היום (לפי קואורדינטות משוערות) = כנראה טעות זיהוי
function dayOutlierIds(day){
 const pl=(day.places||[]).filter(x=>x.coords&&!x.accessStop);if(pl.length<3||String(day.transferNote||'').trim())return new Set();
 const med=a=>{const v=[...a].sort((x,y)=>x-y);return v[Math.floor(v.length/2)]};
 const c={lat:med(pl.map(x=>x.coords.lat)),lng:med(pl.map(x=>x.coords.lng))};
 return new Set(pl.filter(x=>kmBetween(x.coords,c)>80).map(x=>x.id));
}
function placeWarnings(p,day){
 const w=[];
 if(isGenericPlace(p))w.push('יעד כללי (נהר, אגם, עמק, כפר וכו\'): מפות עלולה לבחור נקודה שרירותית. כדאי להזין נקודת גישה או להדביק מיקום ממפות');
 if(day&&!p.verified&&dayOutlierIds(day).has(p.id))w.push('המקום נראה רחוק משאר היעדים באותו יום, ייתכן שזוהה לא נכון');
 return w;
}
const ACCESS_LABEL={pier:{icon:'⚓',start:'מזח – יציאה לשייט',end:'מזח – עגינה בסיום השייט'},cablecar:{icon:'🚠',start:'תחנת רכבל – יציאה',end:'תחנת רכבל – חזרה'},airport:{icon:'✈️',start:'שדה תעופה – המראה',end:'שדה תעופה – נחיתה'}};
function accessStopPlace(type,name,role,forName,town){
 const L=ACCESS_LABEL[type];
 return normalizePlace({name:`${L.icon} ${L[role]} (${name})`,searchText:name,town:town||'',notes:`נקודת ${role==='start'?'יציאה':'חזרה'} עבור ${forName}`,detailsVisible:true,accessStop:type,accessRole:role});
}
// מסיר את תחנות הגישה הקיימות ובונה אותן מחדש לפי הרמזים (accessHint) של המקומות: מזח או רכבל לפני רצף יעדים ואחריו
function applyAccessHints(list){
 const base=(list||[]).filter(x=>!x.accessStop);const out=[];
 const acc=base.map(x=>parseAccess(x.accessHint));
 base.forEach((x,i)=>{if(acc[i]&&!['pier','cablecar'].includes(acc[i].type)){x.accessName=acc[i].name;x.accessType=acc[i].type}});
 let i=0;
 while(i<base.length){
  const a=acc[i];
  if(a&&(a.type==='pier'||a.type==='cablecar')){
   let j=i;while(j+1<base.length&&acc[j+1]&&acc[j+1].type===a.type)j++;
   out.push(accessStopPlace(a.type,a.name,'start',base[i].name,base[i].town));
   for(let k=i;k<=j;k++)out.push(base[k]);
   out.push(accessStopPlace(a.type,acc[j].name,'end',base[j].name,base[j].town));
   i=j+1;
  }else{out.push(base[i]);i++}
 }
 return out;
}
// מקטעים בתוך קבוצת גישה (מזח ← יעדים ← מזח): שייט או רכבל, בלי תלות בהחלטת ה-AI
function forceAccessModes(day,rec,mins){
 const pl=day.places||[];
 for(let k=0;k<pl.length;k++){
  if(!pl[k].accessStop||pl[k].accessRole!=='start')continue;
  let j=k+1;while(j<pl.length&&!(pl[j].accessStop===pl[k].accessStop&&pl[j].accessRole==='end'))j++;
  if(j>=pl.length)continue;
  const mode=pl[k].accessStop==='pier'?'boat':pl[k].accessStop==='airport'?'flight':'lift';
  for(let t=k;t<j;t++){const key=`${pl[t].id}__${pl[t+1].id}`;if((day.segmentUserModes||{})[key])continue;rec[key]=mode;if(mins)delete mins[key]}
 }
}
function mapsDirUrl(o,d,mode='driving'){return `https://www.google.com/maps/dir/?${new URLSearchParams({api:'1',origin:o,destination:d,travelmode:mode}).toString()}`}
function mapsQuery(p){
 if(p.coords&&p.coords.src==='paste')return `${p.coords.lat},${p.coords.lng}`; // מיקום מדויק שהודבק ממפות
 if(!p.detailsVisible)return (p.searchText||'').trim();
 // שם המקום (באנגלית אם יש) + הכתובת או היישוב, כדי שגוגל מפות לא ינחש מקום אחר עם שם דומה
 const full=String(p.name||'').trim(),m0=full.match(/\(([^)]*[A-Za-z][^)]*)\)\s*$/),m=m0&&m0[1].trim().length>=6?m0:null;
 const nm=(m?m[1]:full).trim(),addr=String(p.address||'').trim(),town=String(p.town||'').trim();
 const norm=x=>x.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 if(p.accessName){const c=String(addr||town).split(',').map(t=>t.trim()).filter(Boolean).slice(-3).join(', ');return `${p.accessName}${c?`, ${c}`:''}`} // נקודת גישה מוגדרת במקום שם האתר הכללי
 // כתובת רחוב של AI שגויה לעיתים קרובות, לכן עם שם באנגלית שולחים רק את האזור הרחב (עיר, מחוז, מדינה), לא את הרחוב
 // מסירים רק חלקי רחוק (מספר בית, Street/Road/Pho/Duong, קוד Plus) ושומרים קומונה, שכונה ומחוז
 const streetRe=/(\bstreet\b|\bst\.|\broad\b|\brd\b|\bavenue\b|\bave\b|\blane\b|\balley\b|\bpho\b|\bduong\b|\bđường\b|\bhighway\b|\bQL\d)/i;
 const coarse=x=>{const parts=String(x||'').split(',').map(t=>t.trim()).filter(t=>t&&!/^[A-Z0-9]{4}\+[A-Z0-9]{2,}/.test(t)&&!streetRe.test(t)&&!(/\d/.test(t)&&!/ward|district|commune|quận|phường/i.test(t)));return parts.length>4?parts.slice(-4).join(', '):parts.join(', ')};
 if(nm&&m&&(addr||town)){const ctx=coarse(addr||town);return (norm(ctx).includes(norm(nm))?ctx:`${nm}, ${ctx}`).trim()}
 if(nm&&(addr||town)){const ctx=addr||town;return (norm(ctx).includes(norm(nm))?ctx:`${nm}, ${ctx}`).trim()}
 return (addr||[p.name,p.town].filter(Boolean).join(', ')||p.searchText||'').trim();
}
function navLinks(p){
 const q=mapsQuery(p);if(!q)return '';
 return `<a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}">פתיחה ב-Google Maps</a><a target="_blank" rel="noopener" href="https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes">ניווט ב-Waze</a>`;
}
// עוגנים כמו „הא זיאנג (Ha Giang, Vietnam)”: לגוגל מפות שולחים את החלק באנגלית
function anchorQuery(a){const m=String(a||'').match(/\(([^)]*[A-Za-z][^)]*)\)\s*$/);if(!m)return String(a||'').trim();return (m[1].trim().length>=6?m[1]:String(a).replace(/\s*\([^)]*\)\s*$/,'')).trim()} // קיצור קצר כמו (HAN) מתפרש לא נכון (בית חאנון): משמיטים אותו ושולחים את השם העברי
function routeSegments(day){
 const places=day.places||[];const anchor=anchorQuery(day.anchor);const segments=[];
 const placeLabel=p=>p?(p.name||p.searchText||p.address||'מקום ללא שם'):'';
 if(anchor&&places.length)segments.push({fromId:'anchor',toId:places[0].id,from:anchor,to:placeLabel(places[0])});
 for(let i=0;i<places.length-1;i++)segments.push({fromId:places[i].id,toId:places[i+1].id,from:placeLabel(places[i]),to:placeLabel(places[i+1])});
 const endAnchor=anchorQuery(day.endAnchor);
 if(endAnchor&&places.length)segments.push({fromId:places[places.length-1].id,toId:'endAnchor',from:placeLabel(places[places.length-1]),to:endAnchor});
 return segments;
}
function routeUrl(segment,mode){
 if(mode==='flight')return `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${segment.from} to ${segment.to}`)}`;
 if(mode==='boat'||mode==='lift')return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(segment.to)}`; // אין מצב שייט בגוגל מפות: פותחים את היעד במפה
 const params=new URLSearchParams({api:'1',origin:segment.from,destination:segment.to,travelmode:mode});
 if(mode==='transit')params.set('dir_action','navigate');
 return `https://www.google.com/maps/dir/?${params.toString()}`;
}
function fullDayRouteData(day, mode) {
 const places = day.places || [];
 if (!places.length) return { fullUrl: '', fallback: [], waypointCount: 0 };

 const dayCtx = anchorQuery(day.endAnchor) || anchorQuery(day.anchor);
 const label = p => stopLabel(p, dayCtx);

 const hasStart = !!(day.anchor || '').trim();
 const hasEnd = !!(day.endAnchor || '').trim();
 const origin = hasStart ? anchorQuery(day.anchor) : label(places[0]);
 const destination = hasEnd ? anchorQuery(day.endAnchor) : label(places[places.length - 1]);
 if (!origin || !destination) return { fullUrl: '', fallback: [], waypointCount: 0 };

 // תחנות הביניים נשמרות לפי הסדר המקורי של היום.
 const middlePlaces = places.slice(
  hasStart ? 0 : 1,
  hasEnd ? places.length : places.length - 1
 );
 const middle = middlePlaces.map(label).filter(Boolean);
 const stops = [origin, ...middle, destination];

 const makeUrl = (from, to, waypoints) => {
  const params = new URLSearchParams({
   api: '1',
   origin: from,
   destination: to,
   travelmode: mode
  });
  if (waypoints.length) params.set('waypoints', waypoints.join('|'));
  if (mode === 'transit') params.set('dir_action', 'navigate');
  return `https://www.google.com/maps/dir/?${params.toString()}`;
 };

 // ניסיון ראשון: כל המסלול בקישור אחד.
 const fullUrl = makeUrl(stops[0], stops[stops.length - 1], stops.slice(1, -1));

 // חלופה: מקטעים רציפים עם עד 3 תחנות ביניים בכל קישור.
 const fallback = [];
 let from = 0;
 while (from < stops.length - 1) {
  const to = Math.min(from + 4, stops.length - 1);
  fallback.push({
   url: makeUrl(stops[from], stops[to], stops.slice(from + 1, to)),
   from: stops[from],
   to: stops[to]
  });
  from = to;
 }

 return { fullUrl, fallback, waypointCount: middle.length };
}
function renderFullDayRoute(day, modes) {
 const blocks = modes.map(([mode, label]) => {
  const data = fullDayRouteData(day, mode);
  if (!data.fullUrl) return '';

  const fallbackHtml = data.waypointCount > 3
   ? `
    <details class="full-route-fallback">
     <summary>אם חסרות תחנות במסלול – הצג מסלול חלופי מחולק</summary>
     <div class="route-mode-buttons">
      ${data.fallback.map((part, i) => `
       <a class="route-mode full-route-mode" target="_blank" rel="noopener" href="${esc(part.url)}">
        חלק ${i + 1}: ${esc(part.from)} ← ${esc(part.to)}
       </a>
      `).join('')}
     </div>
    </details>
   `
   : '';

  return `
   <div class="full-route-group">
    <div class="route-mode-buttons">
     <a class="route-mode full-route-mode" target="_blank" rel="noopener" href="${esc(data.fullUrl)}">
      ${label} – מסלול מלא
     </a>
    </div>
    ${fallbackHtml}
   </div>
  `;
 }).join('');

 return `
  <div class="full-day-route">
   <strong>מסלול יומי כולל</strong>
   <span>תחילה ננסה לפתוח את כל תחנות היום במסלול אחד. אם Google Maps לא יציג את כולן, אפשר להשתמש במסלול החלופי המחולק.</span>
   ${blocks}
  </div>
 `;
}
function renderRoutePanel(day,di){
 const enabled=day.transportModes||{
  walking:true,
  driving:true,
  transit:true
 };
 const modes=[
  ['walking','הליכה'],
  ['driving','רכב'],
  ['transit','תחבורה ציבורית']
 ];
 const links=day.routesVisible
  ? modes
    .filter(([mode])=>enabled[mode]!==false)
    .map(([mode,label])=>{
      const data=fullDayRouteData(day,mode);
      return data.fullUrl
       ? `<a class="route-mode full-route-mode" target="_blank" rel="noopener" href="${esc(data.fullUrl)}">${label}</a>`
       : '';
    }).join('')
  : '';

 return `
  <section class="route-panel">
   <div class="transport-toggles">
    <strong>אמצעי תחבורה</strong>
    ${modes.map(([mode,label])=>`
     <label>
      <input type="checkbox" data-transport-mode="${mode}" data-transport-day="${di}" ${enabled[mode]!==false?'checked':''}>
      ${label}
     </label>
    `).join('')}
    <button type="button" class="secondary small" data-show-routes="${di}">${day.routesVisible?'הסתר מסלולים':'הצג מסלולים'}</button>
   </div>
   ${day.routesVisible?`<div class="route-mode-buttons">${links||'<span>אין מספיק נקודות ליצירת מסלול.</span>'}</div>`:''}
  </section>
 `;
}
// מקום בלי כתובת וללא יישוב: מוסיפים הקשר גאוגרפי מעוגני היום (למשל „Ha Giang, Vietnam”), אחרת גוגל מנחש מקום אחר או לא מוצא מסלול
function stopLabel(p,ctx){
 const q=(mapsQuery(p)||p.name||'').trim();
 if(ctx&&q&&!String(p.address||'').trim()&&!String(p.town||'').trim()&&!q.toLowerCase().includes(String(ctx).toLowerCase()))return `${q}, ${ctx}`;
 return q;
}
function dayItems(day){
 const places=day.places||[];const a=(day.anchor||'').trim(),e=(day.endAnchor||'').trim();
 const ctx=anchorQuery(e)||anchorQuery(a);
 return [{id:'anchor',label:anchorQuery(a),short:a},...places.map(p=>({id:p.id,label:stopLabel(p,ctx),short:p.name||p.searchText||p.address||'',coords:p.coords&&p.coords.src==='ai'?p.coords:null})),{id:'endAnchor',label:anchorQuery(e),short:e}];
}
// מקטעי שייט רצופים הם הפלגה אחת: מחזירים את מיקום המקטע בתוך הרצף
function boatRun(day,a,b){
 const items=dayItems(day),rec=(day.segmentRecommendations||{});
 const isBoat=k=>items[k]&&items[k+1]&&rec[`${items[k].id}__${items[k+1].id}`]==='boat';
 const i=items.findIndex(x=>x.id===a.id);if(i<0||!isBoat(i))return null;
 let s0=i,e0=i;while(isBoat(s0-1))s0--;while(isBoat(e0+1))e0++;
 return {pos:i-s0+1,total:e0-s0+1};
}
const segMinutes=(day,key)=>{const man=(day.segmentManualMinutes||{})[key];return man>0?{m:man,manual:true}:((day.segmentMinutes||{})[key]>0?{m:day.segmentMinutes[key],manual:false}:null)};
function parseDuration(txt){
 const t=String(txt||'').trim().replace(/[׳']/g,'').replace(/ש(עות|עה)?|h/gi,':').replace(/ד(קות|קה)?|m/gi,'');
 let m=t.match(/^(\d+)\s*:\s*(\d*)$/);if(m)return Number(m[1])*60+Number(m[2]||0);
 m=t.match(/^(\d+(?:\.\d+)?)$/);if(m)return Math.round(Number(m[1]));
 return NaN;
}
function segmentHtml(day,a,b){
 const from=a.label,to=b.label;if(!from||!to)return '';
 const enabled=day.transportModes||{walking:true,driving:true,transit:true};
 const rec=(day.segmentRecommendations||{})[`${a.id}__${b.id}`];
 const names={walking:'🚶 הליכה',transit:'🚌 תחבורה ציבורית',driving:'🚗 רכב',boat:'⛴️ שייט / מעבורת',flight:'✈️ טיסה',lift:'🚠 רכבל'};
 const shown=['walking','transit','driving'].filter(m=>enabled[m]!==false);
 if(rec==='boat'||rec==='flight'||rec==='lift')shown.unshift(rec); // אריח שייט מופיע רק כשה-AI המליץ עליו
 const touch=new Set([a.id,b.id]);const kinds=new Set((day.places||[]).filter(p=>touch.has(p.id)&&p.accessStop).map(p=>p.accessStop==='pier'?'boat':p.accessStop==='airport'?'flight':'lift'));
 const extra=['lift','boat','flight'].filter(m=>kinds.has(m)&&!shown.includes(m)); // בקטעים סמוכים לתחנת רכבל, מזח או נמל תעופה אפשר לבחור את האמצעי ידנית
 const fallbackOrder={transit:['driving','walking'],driving:['transit','walking'],walking:['transit','driving']};
 const recOff=!!rec&&rec!=='boat'&&rec!=='flight'&&rec!=='lift'&&enabled[rec]===false;
 const alt=recOff?(fallbackOrder[rec]||[]).find(m=>enabled[m]!==false):'';
 const buttons=shown.map(m=>{
  const isRec=rec===m,isAlt=alt===m;
  const run=m==='boat'?boatRun(day,a,b):null;
  const label=run&&run.total>1?`⛴️ שייט ${run.pos}/${run.total}`:names[m];
  return `<a class="route-mode full-route-mode seg-mode ${isRec?'recommended':''} ${isAlt?'alt-recommended':''} ${m==='boat'?'boat-tile':''} ${m==='flight'?'flight-tile':''} ${m==='lift'?'flight-tile lift-tile':''}" target="_blank" rel="noopener" href="${esc(routeUrl({from,to},m))}"><span>${label}</span>${isRec&&segMinutes(day,`${a.id}__${b.id}`)?`<span class="route-eta">${segMinutes(day,`${a.id}__${b.id}`).manual?'✎ ':'≈ '}${fmtMinutes(segMinutes(day,`${a.id}__${b.id}`).m)}</span>`:''}${isRec?`<span class="route-ai-mark">${(day.segmentUserModes||{})[`${a.id}__${b.id}`]?'👆 הבחירה שלך':'✨ המלצת AI'}</span>`:''}${isAlt?'<span class="route-ai-mark alt">חלופה מומלצת</span>':''}</a>`;
 }).join('');
 const run0=rec==='boat'?boatRun(day,a,b):null;
 const boatNote=run0&&run0.total>1?`<div class="segment-note boat-note">${run0.total} המקטעים הרצופים האלה הם שייט אחד באותה סירה – אין צורך בנסיעה בין התחנות.</div>`:'';
 const pickKey=`${a.id}__${b.id}`;const userPick=!!(day.segmentUserModes||{})[pickKey];
 const pick=shown.length?`<div class="mode-pick"><span>בחר אמצעי:</span>${[...extra,...shown].map(m=>`<button type="button" class="mode-chip ${rec===m?'on':''}" data-pick-mode="${m}">${names[m].split(' ')[0]}</button>`).join('')}${userPick?'<small>הבחירה שלך</small>':''}</div>`:'';
 const aPl0=(day.places||[]).find(p=>p.id===a.id),bPl0=(day.places||[]).find(p=>p.id===b.id);
 const needFlightSplit=rec==='flight'&&!((aPl0&&aPl0.accessStop==='airport'&&aPl0.accessRole==='start'&&bPl0&&bPl0.accessStop==='airport'&&bPl0.accessRole==='end'));
 const splitBtn=needFlightSplit?`<button type="button" class="secondary small" data-split-flight>✈️ פרק לטיסה: שדה המראה, שדה נחיתה ונסיעות אליהם</button>`:'';
 const note=boatNote+(recOff?`<div class="segment-note">המלצת AI: ${names[rec]} (אמצעי זה אינו מסומן)${alt?` · החלופה המומלצת: ${names[alt]}`:''}</div>`:'');
 return `<div class="segment-title">מקטע: ${esc(a.short||a.label)} ← ${esc(b.short||b.label)}</div>${shown.length?`<div class="route-mode-buttons">${buttons}</div>`:'<div class="segment-note">סמן לפחות אמצעי תחבורה אחד כדי להציג מסלול</div>'}${pick}${splitBtn}${note}${(a.coords||b.coords)&&shown.length?`<div class="segment-note coords-note"><a target="_blank" rel="noopener" href="${esc(mapsDirUrl(a.coords?`${a.coords.lat},${a.coords.lng}`:from,b.coords?`${b.coords.lat},${b.coords.lng}`:to))}">📍 גיבוי: מסלול לפי קואורדינטות משוערות</a> (אם החיפוש לפי שם לא מצא מסלול)</div>`:''}${shown.length?`<button type="button" class="eta-edit secondary" data-edit-eta>✎ ${segMinutes(day,`${a.id}__${b.id}`)?.manual?'עדכן את הזמן שהזנת':'הזן זמן נסיעה (למשל מגוגל מפות)'}</button>`:''}`;
}
function refreshSegments(di){
 const d=draftDays[di];if(!d)return;const items=dayItems(d);
 for(let i=0;i<items.length-1;i++){const el=document.querySelector(`[data-seg="${di}-${i}"]`);if(el)el.innerHTML=segmentHtml(d,items[i],items[i+1])}
}
function anchorCard(kind,di,value){
 const start=kind==='start';
 return `<div class="anchor-card ${start?'anchor-start':'anchor-end'}"><label>${start?'🏁 נקודת עוגן – תחילת המסלול':'🏠 נקודת סיום – חזרה'}
  <div class="search-input-row"><input type="text" ${start?`data-day-anchor="${di}"`:`data-day-end-anchor="${di}"`} value="${esc(value||'')}" placeholder="${start?'למשל: שם המלון או נקודת המוצא':'למשל: המלון, מלון אחר או הבית'}"><button type="button" class="mic-button secondary" data-voice-day="${kind}-${di}" aria-label="${start?'הכתבה לנקודת התחלה':'הכתבה לנקודת סיום'}" title="הכתבה קולית">🎙️</button></div>
 </label><button type="button" class="secondary small anchor-apply" data-anchor-apply="${kind}-${di}" title="אחרי שינוי שם העוגן: להחליף אותו גם בימים אחרים שבהם הוא מופיע">↔ החל על ימים נוספים</button><span class="voice-status" id="${start?'dayVoiceStatus':'dayVoiceStatusEnd'}${di}" aria-live="polite"></span></div>`;
}
function dayInfoBanner(d,items){
 let total=0,any=false;const rec=d.segmentRecommendations||{},mins=d.segmentMinutes||{};
 for(let i=0;i<items.length-1;i++){const k=`${items[i].id}__${items[i+1].id}`;const sm=segMinutes(d,k);if(sm&&(rec[k]||sm.manual)){total+=sm.m;any=true}}
 const visit=(d.places||[]).reduce((a,p)=>a+(p.accessStop?0:(Number(p.visitMinutes)>0?Number(p.visitMinutes):0)),0);
 const tr=String(d.transferNote||'').trim();
 const dayTotal=total+visit;
 return (tr?`<div class="segment-note transfer-note">🧳 יום מעבר: ${esc(tr)}</div>`:'')+(any?`<div class="segment-note eta-note">⏱ זמן מעבר ביום: ≈ ${fmtMinutes(total)} (הערכה גסה, מקטעים שעודכנו ידנית מסומנים ב-✎)</div>`:'')+(visit>0?`<div class="segment-note eta-note">🕒 זמן ביקורים משוער: ${fmtMinutes(visit)}${any?` · סה"כ ביום (נסיעות + ביקורים): ≈ ${fmtMinutes(dayTotal)}`:''}</div>`:'')+(dayTotal>660?`<div class="segment-note eta-warn">⚠️ יום עמוס: נסיעות וביקורים יחד מעל 11 שעות. כדאי להוריד מקום או לפצל.</div>`:'')+(any&&total>480?`<div class="segment-note eta-warn">⚠️ יום עמוס מדי בנסיעות (מעל 8 שעות). כדאי להקל על היום או לפצל אותו.</div>`:'');
}
function renderDayItinerary(d,di){
 const places=d.places||[];const items=dayItems(d);
 let html=dayInfoBanner(d,items)+anchorCard('start',di,d.anchor);
 for(let i=0;i<=places.length;i++){
  html+=`<div class="segment" data-seg="${di}-${i}">${segmentHtml(d,items[i],items[i+1])}</div>`;
  if(i<places.length)html+=renderPlace(places[i],di,i);
 }
 return html+anchorCard('end',di,d.endAnchor);
}
// פירוק מקטע טיסה: שדה המראה (עם טרמינל), שדה נחיתה, ונסיעות מהמקום לשדה וממנו אל היעד
// מחזיר 'split' (פורק), 'driving' (אין צורך בטיסה) או 'skip' (אין מה לפרק)
async function splitFlightCore(day,si){
 const items=dayItems(day);const a=items[si],b=items[si+1];if(!a||!b)return 'skip';
 const pls=day.places||[];const aPl=pls.find(p=>p.id===a.id),bPl=pls.find(p=>p.id===b.id);
 const needStart=!(aPl&&aPl.accessStop==='airport'&&aPl.accessRole==='start'),needEnd=!(bPl&&bPl.accessStop==='airport'&&bPl.accessRole==='end');
 if(!needStart&&!needEnd)return 'skip';
 const from=aPl&&aPl.accessStop==='airport'?(aPl.searchText||aPl.name):(a.short||a.label),to=bPl&&bPl.accessStop==='airport'?(bPl.searchText||bPl.name):(b.short||b.label);
 const prompt=`אתה מתכנן טיסות. נוסעים מ-"${from}" אל "${to}".${needStart?'':' שדה ההמראה כבר ידוע, ואין צורך להחזיר אותו.'}${needEnd?'':' שדה הנחיתה כבר ידוע, ואין צורך להחזיר אותו.'}\nבחר את שדה התעופה המסחרי המתאים ביותר להמראה ולנחיתה (עם טרמינל אם ידוע, בעיקר בשדות גדולים). החזר JSON בלבד: {"feasible":true,"fromAirport":"English airport name, Terminal N","toAirport":"English airport name, Terminal N","fromKm":מרחק בק"מ מנקודת היציאה לשדה ההמראה,"toKm":מרחק בק"מ משדה הנחיתה ליעד,"flightKm":מרחק הטיסה בק"מ בין השדות,"fromRoad":"city|intercity","toRoad":"city|intercity"}. אם אין צורך בטיסה (המרחק קטן מ-250 ק"מ או שאפשר להגיע ברכב) החזר {"feasible":false}. זו המלצה מידע כללי בלבד, ללא נתוני זמן אמת.`;
 const ob=parseGeminiJson(await gemini(prompt));
 day.segmentRecommendations=day.segmentRecommendations||{};day.segmentMinutes=day.segmentMinutes||{};day.segmentUserModes=day.segmentUserModes||{};
 const oldKey=`${a.id}__${b.id}`;
 if(ob.feasible===false){day.segmentRecommendations[oldKey]='driving';delete day.segmentUserModes[oldKey];delete day.segmentMinutes[oldKey];return 'driving'}
 const fa=needStart?String(ob.fromAirport||'').trim():'',ta=needEnd?String(ob.toAirport||'').trim():'';
 if((needStart&&!fa)||(needEnd&&!ta))throw new Error('Gemini לא החזיר שדה תעופה. נסה שוב.');
 const ins=[];if(needStart)ins.push(accessStopPlace('airport',fa,'start',b.short||b.label,''));if(needEnd)ins.push(accessStopPlace('airport',ta,'end',b.short||b.label,''));
 day.places.splice(si,0,...ins); // מיד אחרי a (או בתחילת היום כש-a הוא העוגן)
 delete day.segmentRecommendations[oldKey];delete day.segmentMinutes[oldKey];delete day.segmentUserModes[oldKey];
 const first=ins[0],last=ins[ins.length-1];const legs=[];
 if(needStart){day.segmentRecommendations[`${a.id}__${first.id}`]='driving';legs.push([`${a.id}__${first.id}`,Number(ob.fromKm),ob.fromRoad])}
 if(needEnd){day.segmentRecommendations[`${last.id}__${b.id}`]='driving';legs.push([`${last.id}__${b.id}`,Number(ob.toKm),ob.toRoad])}
 forceAccessModes(day,day.segmentRecommendations,day.segmentMinutes);
 legs.forEach(([k,km,road])=>{if(km>0){const m=extractMinutes({km:[km],road:[road==='intercity'?'intercity':'city']},1,['driving']);if(m&&m[0])day.segmentMinutes[k]=m[0]}});
 const fk=Number(ob.flightKm);if(fk>=250){const fkey=`${needStart?first.id:a.id}__${needEnd?last.id:b.id}`;day.segmentMinutes[fkey]=Math.round((fk/800*60+30)/5)*5} // זמן טיסה בין השדות, בלי הגעה וביקורת
 return 'split';
}
// כל מקטעי הטיסה של יום שחסרים בהם שדות תעופה (גם במהלך בנייה אוטומטית)
function flightSegmentsNeedingSplit(day){
 const items=dayItems(day),pls=day.places||[],out=[];
 for(let si=0;si<items.length-1;si++){
  const a=items[si],b=items[si+1];if((day.segmentRecommendations||{})[`${a.id}__${b.id}`]!=='flight')continue;
  const aPl=pls.find(p=>p.id===a.id),bPl=pls.find(p=>p.id===b.id);
  if(!(aPl&&aPl.accessStop==='airport'&&aPl.accessRole==='start'&&bPl&&bPl.accessStop==='airport'&&bPl.accessRole==='end'))out.push(si);
 }
 return out;
}
async function autoSplitFlights(day,tag){
 let n=0;
 for(let guard=0;guard<6;guard++){
  const todo=flightSegmentsNeedingSplit(day);if(!todo.length)break;
  const r=await splitFlightCore(day,todo[0]);
  if(r==='split')n++;else if(r==='skip')break;
 }
 return n;
}
async function splitFlight(di,si,btn){
 readInputs();const day=draftDays[di];if(!day)return;
 if(btn){btn.disabled=true;btn.textContent='Gemini בוחר שדות תעופה…'}
 try{
  const r=await splitFlightCore(day,si);
  renderDays();scheduleAutoSave(0);
  toast(r==='split'?'המקטע פורק לטיסה עם שדות תעופה ונסיעות אליהם. בדוק את השדות והטרמינלים':r==='driving'?'Gemini: אין צורך בטיסה, המקטע הוחלף בנסיעה ברכב':'אין מה לפרק במקטע הזה');
 }catch(err){toast(err.message||'לא ניתן לפרק את הטיסה כרגע')}
 finally{if(btn){btn.disabled=false;btn.textContent='✈️ פרק לטיסה: שדה המראה, שדה נחיתה ונסיעות אליהם'}}
}
// הערכת זמן ביקור לכל מקום שאין לו (Gemini): קריאה אחת ליום, לא נוגע במקומות שכבר יש להם זמן
async function estimateVisits(){
 const go=$('aiVisitGo');readInputs();go.disabled=true;let filled=0,failed=0;
 try{
  for(let i=0;i<draftDays.length;i++){
   const day=draftDays[i];const list=(day.places||[]).filter(p=>!p.accessStop&&!(Number(p.visitMinutes)>0)&&(p.name||p.searchText));
   if(!list.length)continue;
   go.textContent=`⏱ מעריך זמני ביקור… יום ${i+1}`;
   try{
    const info=list.map((p,k)=>({"מספר":k+1,name:p.name||p.searchText,town:p.town||'',notes:String(p.notes||'').slice(0,120)}));
    const out=extractJson(await geminiPaced(`אתה מדריך טיולים מנוסה. עבור כל מקום קבע זמן ביקור ריאלי בדקות (כולל כניסה, תור וחניה), למטייל משפחתי רגיל.\n${JSON.stringify(info)}\nהחזר JSON בלבד: {"minutes":[מספר דקות לכל מקום, לפי הסדר]} עם בדיוק ${list.length} מספרים. זו הערכה כללית.`,{maxTokens:1024,temperature:0.2}));
    (out.minutes||[]).forEach((m,k)=>{if(visitOk(m)&&list[k]){list[k].visitMinutes=Math.round(Number(m));filled++}});
   }catch{failed++}
  }
 }finally{go.disabled=false;go.textContent='⏱ הערך זמני ביקור לכל הטיול (Gemini)'}
 renderDays();scheduleAutoSave(0);toast(filled||failed?`הוערכו זמני ביקור ל-${filled} מקומות${failed?`, ${failed} ימים נכשלו`:''}. אפשר לתקן ידנית בכל כרטיס`:'לכל המקומות כבר יש זמן ביקור');
}
async function splitAllFlights(){
 const go=$('aiSplitFlightsGo');readInputs();go.disabled=true;let total=0,failed=0;
 try{
  for(let i=0;i<draftDays.length;i++){
   if(!flightSegmentsNeedingSplit(draftDays[i]).length)continue;
   go.textContent=`✈️ מפרק טיסות ביום ${i+1}…`;
   try{total+=await autoSplitFlights(draftDays[i])}catch(e){failed++}
   renderDays();scheduleAutoSave(0);
  }
 }finally{go.disabled=false;go.textContent='✈️ פרק את כל מקטעי הטיסה (שדות תעופה ונסיעות)'}
 toast(total||failed?`פורקו ${total} מקטעי טיסה${failed?`, ${failed} ימים נכשלו (אפשר לנסות ביום עצמו)`:''}`:'אין מקטעי טיסה שצריך לפרק');
}
async function recommendModes(di,quiet){
 readInputs();const day=draftDays[di];if(!day)return false;
 const items=dayItems(day);const segs=[];
 for(let i=0;i<items.length-1;i++)if(items[i].label&&items[i+1].label)segs.push({a:items[i],b:items[i+1]});
 if(!segs.length){if(!quiet)toast('הוסף נקודות ליום (ונקודות עוגן) כדי לקבל המלצות תחבורה');return false}
 const btn=quiet?null:document.querySelector(`[data-recommend-day="${di}"]`);if(btn){btn.disabled=true;btn.textContent='Gemini בודק…'}
 try{
  const list=segs.map((s,i)=>`${i+1}. מ-"${s.a.label}" אל "${s.b.label}"`).join('\n');
  const prompt=`המלץ על אמצעי תחבורה מועדף אחד לכל מקטע ברשימה. יש בדיוק ${segs.length} מקטעים. החזר JSON בלבד במבנה: {"modes":["walking","transit","driving"],"km":[12,3,140],"road":["city","city","intercity"],"minutes":[30,15,120]}. בנוסף החזר, בכל אחד מהמערכים באותו אורך ובאותו סדר: km (מרחק הדרך המשוער בק"מ), road (סוג הדרך: "city" בתוך עיר, "intercity" בין ערים בכביש רגיל או מהיר, "mountain" כביש הרים או כפרי איטי) ו-minutes (זמן משוער בדקות; לשייט ולטיסה זה הנתון החשוב). חובה להחזיר בדיוק ${segs.length} מחרוזות, ורק ערכים walking, transit, driving או boat, לפי סדר המקטעים. ערך "boat" (שייט או מעבורת) רק כשהמים הם הדרך עצמה, למשל מעבר לאי, שייט במפרץ או מעבורת; אם אפשר להגיע ברכב או ברגל – אל תבחר boat. ערך "flight" (טיסה) רק למעבר בין ערים רחוקות מאוד, כשטיסה היא הדרך הסבירה (מעל כ-6 שעות נסיעה). ללא הסברים. זו המלצה כללית מתוך ידע כללי בלבד, ללא נתוני מפה או זמן אמת.\nהמקטעים:\n${list}`;
  let modes=[],mins=null;
  for(let attempt=0;attempt<2;attempt++){
   try{const raw=await gemini(prompt+(attempt?`\nהחזר בדיוק ${segs.length} ערכים במערך modes.`:''));const ob=parseGeminiJson(raw);modes=extractTransportModes(ob);mins=extractMinutes(ob,segs.length,modes);if(modes.length===segs.length&&modes.every(Boolean))break}catch(e){if(/מפתח Gemini|מגבלת/.test(e.message||''))throw e}
  }
  if(modes.length!==segs.length||!modes.every(Boolean))throw new Error('Gemini לא החזיר המלצה תקינה לכל המקטעים. נסה שוב.');
  if(/טיס|flight/i.test(String(day.transferNote||''))){[0,segs.length-1].forEach(k=>{const s0=segs[k];if(!s0)return;const m0=modes[k];if((k===0&&s0.a.id==='anchor'||k===segs.length-1&&s0.b.id==='endAnchor')&&(m0==='driving'||m0==='transit')&&!(Number((mins||[])[k])<90)){modes[k]='flight';if(mins)mins[k]=Math.max(Number(mins[k])||0,240)}})} // הערת היום מציינת טיסה: המקטע מהעוגן או אל העוגן הוא טיסה
  day.segmentRecommendations=day.segmentRecommendations||{};
  const oldMins=day.segmentMinutes||{};day.segmentMinutes={};segs.forEach((s,i)=>{const k=`${s.a.id}__${s.b.id}`;if((day.segmentUserModes||{})[k]){if(oldMins[k])day.segmentMinutes[k]=oldMins[k];return} // בחירה ידנית נשמרת
   day.segmentRecommendations[k]=modes[i];if(mins)day.segmentMinutes[k]=mins[i]});
  forceAccessModes(day,day.segmentRecommendations,day.segmentMinutes); // שייט, רכבל וטיסה בין תחנות גישה
  if(!quiet){renderDays();scheduleAutoSave(0);toast('המלצות התחבורה עודכנו')}
  return true;
 }catch(err){if(quiet)throw err;toast(err.message||'לא ניתן לקבל המלצות כרגע');return false}
 finally{const b=quiet?null:document.querySelector(`[data-recommend-day="${di}"]`);if(b){b.disabled=false;b.textContent='🚦 המלץ על תחבורה לכל מקטע'}}
}
// המלצות תחבורה לכל הטיול: רק מצב ההגעה והזמנים, בלי לשנות סדר, מקומות או עוגנים; בחירות ידניות ומקטעי שייט/רכבל/טיסה נשמרים
async function recommendAllTransport(){
 const go=$('aiTransportGo');readInputs();
 const idx=draftDays.map((d,i)=>i).filter(i=>dayItems(draftDays[i]).filter(x=>x.label).length>=2);
 if(!idx.length){toast('אין ימים עם לפחות שני מקומות');return}
 go.disabled=true;let done=0;const failed=[];
 try{
  for(const i of idx){
   go.textContent=`🚦 יום ${i+1} (${done+1}/${idx.length})…`;
   try{await recommendModes(i,true)}catch(e){failed.push(i+1);if(/מפתח Gemini|מגבלת/.test(e.message||'')){toast(e.message);break}}
   done++;renderDays();scheduleAutoSave(0);
  }
 }finally{go.disabled=false;go.textContent='🚦 המלץ תחבורה לכל הטיול (בלי לשנות דבר אחר)'}
 toast(failed.length?`הושלם. לא הצלחתי בימים: ${failed.join(', ')}. אפשר לנסות אותם שוב ביום עצמו.`:`המלצות התחבורה עודכנו ב-${idx.length} ימים`);
}
function daySummaryHtml(d,di){
 const places=d.places||[];
 const names=places.map(p=>p.name||p.searchText||p.address).filter(Boolean);
 const ends=[(d.anchor||'').trim(),(d.endAnchor||'').trim()];
 const parts=[`📍 ${places.length} מקומות`];if((d.attachments||[]).length)parts.push(`📎 ${d.attachments.length}`);if(d.date)parts.unshift(`🗓 ${esc(d.date)}`);
 return `<section class="day-card day-summary" data-day="${di}">
  <div class="day-head">
   <div class="day-title-group"><strong class="day-title">יום ${di+1}</strong><button type="button" class="day-toggle" data-toggle-day="${di}" aria-label="פתח את יום ${di+1}">＋ פתח יום</button></div>
   <button type="button" class="remove-day" data-remove-day="${di}">הסר יום</button>
  </div>
  <div class="day-summary-actions"><span class="day-order-actions"><button type="button" class="secondary small" data-day-up="${di}" aria-label="הזז יום למעלה" title="הזז יום למעלה" ${di===0?'disabled':''}>↑</button><button type="button" class="secondary small" data-day-down="${di}" aria-label="הזז יום למטה" title="הזז יום למטה" ${di===draftDays.length-1?'disabled':''}>↓</button></span><button type="button" class="secondary small" data-dup-day="${di}">שכפל יום</button><button type="button" class="secondary small" data-copy-day="${di}">העתק מקומות ליום…</button></div>
  <div class="day-summary-text"><div>${parts.join(' · ')}</div>${ends[0]||ends[1]?`<div>🏁 ${esc(ends[0]||'—')} ← 🏠 ${esc(ends[1]||'—')}</div>`:''}${names.length?`<div class="day-summary-names">${esc(names.join(' · '))}</div>`:''}</div>
 </section>`;
}
function dayScreenHtml(d,di){
 return `<section class="day-card day-screen" data-day="${di}">
  <div class="day-head"><div class="day-title-group"><strong class="day-title">יום ${di+1}</strong></div></div>
  <div class="day-body">
   <label class="day-date">תאריך <input type="date" data-day-date="${di}" value="${esc(d.date||'')}" ${di===0?'':'disabled'}></label>
   <div class="day-date-note">${di===0?'שינוי התאריך מעדכן את תאריך תחילת הטיול ואת כל הימים העוקבים.':(d.date?'התאריך מחושב אוטומטית לפי תאריך תחילת הטיול.':'הגדר תאריך ליום 1 כדי שהימים יקבלו תאריכים.')}</div>
   ${renderAttachments(d.attachments,`d:${di}`,'צילומים ומסמכים של היום')}
   ${renderRoutePanel(d,di)}
   <div class="day-places">${renderDayItinerary(d,di)}</div>
   <div class="day-ai-organizer">
    <button type="button" class="secondary small" data-organize-day="${di}">✨ הצע סדר לפי אזורים</button>
    <button type="button" class="secondary small" data-recommend-day="${di}">🚦 המלץ על תחבורה לכל מקטע</button>
   </div>
   <div class="day-add-actions day-screen-actions">
    <button type="button" class="secondary small add-place" data-add-place="${di}">＋ הוסף מיקום</button>
    <button type="button" class="secondary small add-day" data-add-day-after="${di}">＋ הוסף יום</button>
    <button type="button" class="primary small" data-back-days>← חזרה למסך הימים</button>
   </div>
   <div class="day-step-nav">
    <button type="button" class="secondary small" data-day-step="-1" ${di>0?'':'disabled'}>→ יום קודם</button>
    <button type="button" class="secondary small" data-day-step="1" ${draftDays[di+1]?'':'disabled'}>יום הבא ←</button>
   </div>
  </div>
 </section>`;
}
function addDaysISO(iso,n){const [y,m,d]=String(iso).split('-').map(Number);return new Date(Date.UTC(y,m-1,d+n)).toISOString().slice(0,10)}
const validISO=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&!isNaN(Date.parse(v));
let lastAutoEnd='';
// תאריכי הימים נגזרים מתאריך תחילת הטיול: יום 1 = תאריך ההתחלה, וכל יום עוקב = היום שאחריו.
function applyDates(){
 const start=$('tripStart').value;
 if(!validISO(start)){if(!start)draftDays.forEach(d=>{d.date=''});return}
 draftDays.forEach((d,i)=>{d.date=addDaysISO(start,i)});
 if(draftDays.length){
  const end=$('tripEnd').value,newEnd=addDaysISO(start,draftDays.length-1);
  if(!end||end===lastAutoEnd){$('tripEnd').value=newEnd;lastAutoEnd=newEnd}
 }
}
function renderDays(){
 const inDay=openDayIdx!==null&&draftDays[openDayIdx];
 if(openDayIdx!==null&&!inDay)openDayIdx=null;
 document.body.classList.toggle('editing-day',!!inDay);
 if(inDay){
  $('editorTitle').textContent=`יום ${openDayIdx+1} – ${$('tripName').value.trim()||'טיול ללא שם'}`;
  $('days').innerHTML=dayScreenHtml(draftDays[openDayIdx],openDayIdx);
 }else{
  $('editorTitle').textContent=editingId?'עריכת טיול':'טיול חדש';
  $('days').innerHTML=`<div class="trip-attachments">${renderAttachments(draftTripObj.attachments,'t','מסמכי הטיול – טיסות, ויזה ועוד')}</div>`+draftDays.map(daySummaryHtml).join('')+`<div class="day-add-actions"><button type="button" class="secondary small add-day" data-add-day-after="-1">＋ הוסף יום</button></div>`;
 }
 draftDays.forEach((d,di)=>(d.places||[]).forEach((p,pi)=>{
  if(p.aiAnswer){const box=$(`aiAnswer${di}-${pi}`);if(box){try{JSON.parse(p.aiAnswer);renderAiAnswer(box,p.aiAnswer,di)}catch{}}}
 }));
 hydrateAttachments();
}
function moveDay(di,delta){
 readInputs();const to=di+delta;if(to<0||to>=draftDays.length)return;
 const [day]=draftDays.splice(di,1);draftDays.splice(to,0,day);applyDates();
 renderDays();scheduleAutoSave(0);
 document.querySelector(`[data-day="${to}"]`)?.scrollIntoView({block:'center'});
 toast(`היום הועבר למקום ${to+1}${$('tripStart').value?' – התאריכים עודכנו לפי הסדר החדש':''}`);
}
function showDay(di){
 readInputs();attOpen.clear();openDayIdx=di;
 if(!(history.state&&history.state.jDay!==undefined))history.pushState({jDay:di},'');else history.replaceState({jDay:di},'');
 renderDays();window.scrollTo({top:0});
}
function showDaysList(){
 readInputs();attOpen.clear();openDayIdx=null;renderDays();window.scrollTo({top:0});
}
function backToDays(){
 if(history.state&&history.state.jDay!==undefined)history.back();else showDaysList();
}
window.addEventListener('popstate',()=>{
 if(openDayIdx!==null&&!(history.state&&history.state.jDay!==undefined)&&!$('editor').hidden){scheduleAutoSave(0);showDaysList()}
});
const attOpen=new Set();
function attHolder(scope){const [k,x,y]=scope.split(':');if(k==='t')return draftTripObj;if(k==='d')return draftDays[+x];return draftDays[+x]?.places[+y]}
function renderAttachments(list,scope,label){
 list=list||[];const open=attOpen.has(scope),n=list.length;
 const items=list.map((a,ai)=>{
  const del=`<button type="button" class="att-del" data-att-del="${scope}" data-att-idx="${ai}" aria-label="הסר" title="הסר">✕</button>`;
  const title=esc(a.title||a.fileName||'קובץ');
  if(a.kind==='link'){const u=safeHttp(a.url);return `<div class="att-item">${u?`<a target="_blank" rel="noopener" href="${esc(u)}">🔗 ${title}</a>`:`<span>🔗 ${title}</span>`}${del}</div>`}
  if(a.kind==='pdf')return `<div class="att-item"><button type="button" class="secondary small" data-att-pdf="${esc(a.id)}" data-att-file="${esc(a.id)}">📄 ${title}</button>${del}</div>`;
  return `<div class="att-item att-image"><img data-att-file="${esc(a.id)}" alt="${title}"><span>${title}</span>${del}</div>`;
 }).join('');
 const body=open?`<div class="att-body">${items?`<div class="att-list">${items}</div>`:'<div class="att-empty">קישור, תמונה או PDF: כרטיסים, הזמנות ואישורים</div>'}<div class="att-actions"><button type="button" class="secondary small" data-att-link="${scope}">＋ קישור</button><button type="button" class="secondary small" data-att-pick="${scope}">＋ תמונה / PDF</button></div></div>`:'';
 return `<div class="attachments"><button type="button" class="att-toggle ${n?'has':''}" data-att-toggle="${scope}" aria-expanded="${open}"><span>📎 ${label}${n?` · ${n}`:''}</span><span class="att-caret">${open?'▲ סגור':'▼ פתח'}</span></button>${body}</div>`;
}
function hydrateAttachments(){
 document.querySelectorAll('[data-att-file]').forEach(async el=>{
  const u=await fileUrl(el.dataset.attFile);
  if(!u){el.classList.add('att-missing');el.title='הקובץ אינו קיים במכשיר הזה';return}
  if(el.tagName==='IMG')el.src=u;else el.dataset.url=u;
 });
}
function showLightbox(src){
 const o=document.createElement('div');o.className='lightbox';
 o.innerHTML=`<img src="${src}" alt=""><button type="button" aria-label="סגור">✕</button>`;
 o.addEventListener('click',()=>o.remove());document.body.appendChild(o);
}
async function shrinkImage(file){
 try{
  const bmp=await createImageBitmap(file);const sc=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const w=Math.round(bmp.width*sc),h=Math.round(bmp.height*sc);
  const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(bmp,0,0,w,h);if(bmp.close)bmp.close();
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.8));
  return blob&&(sc<1||blob.size<file.size)?blob:file;
 }catch{return file}
}
async function storeAttachmentFile(f){
 const isPdf=f.type==='application/pdf'||/\.pdf$/i.test(f.name||'');const isImg=(f.type||'').startsWith('image/');
 if(!isPdf&&!isImg)throw new Error('נתמכים רק תמונות וקובצי PDF');
 const blob=isImg?await shrinkImage(f):f;
 if(blob.size>MAX_ATT_BYTES)throw new Error('הקובץ גדול מדי (מעל 10MB)');
 const id=uid();await putFile(id,blob);
 return {id,kind:isPdf?'pdf':'image',title:(f.name||'קובץ').replace(/\.[^.]+$/,''),fileName:f.name||'',size:blob.size};
}
function addAttachmentLink(scope){
 readInputs();const p=attHolder(scope);if(!p)return;
 let url=prompt('הדבק קישור (הזמנה, כרטיס, מלון וכו׳):','https://');if(!url)return;url=url.trim();
 if(!/^https?:\/\//i.test(url))url='https://'+url;
 let host='';try{host=new URL(url).hostname;if(!host)throw 0}catch{toast('הקישור אינו תקין');return}
 const title=prompt('שם לקישור (אפשר להשאיר ריק):',host);if(title===null)return;
 p.attachments=p.attachments||[];p.attachments.push({id:uid(),kind:'link',title:(title||host).trim(),url});
 renderDays();scheduleAutoSave(0);
}
let attTarget=null;
async function cloneAtts(list){
 const out=[];
 for(const a of list||[]){
  if(a.kind==='link')out.push({...a,id:uid()});
  else{const blob=await getFile(a.id);if(blob){const nid=uid();await putFile(nid,blob);out.push({...a,id:nid})}}
 }
 return out;
}
async function clonePlaceDeep(p){
 const q=clone(p);q.id=uid();delete q.expanded;q.attachments=await cloneAtts(p.attachments);
 return q;
}
async function duplicateDay(di){
 readInputs();const src=draftDays[di];if(!src)return;
 const places=[],idMap={};
 for(const p of src.places||[]){const q=await clonePlaceDeep(p);idMap[p.id]=q.id;places.push(q)}
 const rec={};
 for(const [k,v] of Object.entries(src.segmentRecommendations||{})){
  const [a,b]=k.split('__');const na=a==='anchor'?a:idMap[a],nb=b==='endAnchor'?b:idMap[b];if(na&&nb)rec[`${na}__${nb}`]=v;
 }
 const mn={};
 for(const [k,v] of Object.entries(src.segmentMinutes||{})){const [a,b]=k.split('__');const na=a==='anchor'?a:idMap[a],nb=b==='endAnchor'?b:idMap[b];if(na&&nb)mn[`${na}__${nb}`]=v}
 const um={};
 for(const k of Object.keys(src.segmentUserModes||{})){const [a,b]=k.split('__');const na=a==='anchor'?a:idMap[a],nb=b==='endAnchor'?b:idMap[b];if(na&&nb)um[`${na}__${nb}`]=true}
 const mm={};
 for(const [k,v] of Object.entries(src.segmentManualMinutes||{})){const [a,b]=k.split('__');const na=a==='anchor'?a:idMap[a],nb=b==='endAnchor'?b:idMap[b];if(na&&nb)mm[`${na}__${nb}`]=v}
 const day={...clone(src),id:uid(),date:'',attachments:await cloneAtts(src.attachments),places,segmentRecommendations:rec,segmentMinutes:mn,segmentManualMinutes:mm,segmentUserModes:um,segmentModes:{},collapsed:true};
 draftDays.splice(di+1,0,day);applyDates();renderDays();scheduleAutoSave(0);toast(`יום ${di+1} שוכפל – היום החדש הוא יום ${di+2}`);
}
async function copyDayPlaces(di){
 readInputs();const src=draftDays[di];if(!src)return;
 if(draftDays.length<2){toast('כדי להעתיק, הוסף תחילה יום נוסף');return}
 if(!(src.places||[]).length){toast('אין מקומות להעתקה ביום הזה');return}
 const choices=draftDays.map((d,i)=>`יום ${i+1}${d.date?' ('+d.date+')':''}`).join('\n');
 const answer=prompt(`להעתיק את המקומות של יום ${di+1} לאיזה יום?\n${choices}\nהקלד מספר יום:`,String(Math.min(di+2,draftDays.length)));
 if(answer===null)return;const target=Number(answer)-1;
 if(!Number.isInteger(target)||target<0||target>=draftDays.length||target===di){toast('מספר היום אינו תקין');return}
 for(const p of src.places)draftDays[target].places.push(await clonePlaceDeep(p));
 renderDays();scheduleAutoSave(0);toast(`${src.places.length} מקומות הועתקו ליום ${target+1}`);
}
// ===== תמונות אוטומטיות של מקומות (ויקיפדיה וויקימדיה Commons, בלי מפתח ובלי Gemini) =====
const PHOTO_BAD=/(\bmap\b|logo|flag|coat[ _]of[ _]arms|diagram|icon|screenshot|\.svg|\.pdf|\.tif|\.djvu)/i;
function photoQueries(p){
 const full=String(p.name||''),m=full.match(/\(([^)]*[A-Za-z][^)]*)\)\s*$/);
 const en=(m?m[1]:(/[A-Za-z]/.test(p.searchText||'')?p.searchText:'')).replace(/,.*$/,'').trim();
 const town=String(p.town||'').split(',')[0].trim();
 const qs=[];if(en){qs.push(en);if(town&&!en.toLowerCase().includes(town.toLowerCase()))qs.push(`${en} ${town}`)}
 return qs;
}
async function wikiJson(url){const r=await fetch(url);if(!r.ok)throw new Error('http '+r.status);return r.json()}
// מחזיר עד 3 תמונות חדשות; exclude = כתובות שכבר הוצגו או הוסרו (כדי ש"חפש אחרות" יביא תמונות אחרות)
async function fetchPlacePhotos(p,exclude=[]){
 const qs=photoQueries(p);if(!qs.length)return [];
 const skip=new Set(exclude);const pool=[],seen=new Set();
 const add=(url,title,page)=>{if(!url||seen.has(url)||skip.has(url)||PHOTO_BAD.test(title||''))return;seen.add(url);pool.push({url,title:String(title||'').replace(/^File:/,'').replace(/\.[a-z]+$/i,''),page})};
 for(const q of qs){
  try{const j=await wikiJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=480`);
   Object.values(j.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0)).forEach(pg=>pg.thumbnail&&add(pg.thumbnail.source,pg.title,`https://en.wikipedia.org/wiki/${encodeURIComponent(String(pg.title).replace(/ /g,'_'))}`))}catch{}
  try{const j=await wikiJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q+' filetype:bitmap')}&gsrlimit=24&prop=imageinfo&iiprop=url&iiurlwidth=480`);
   Object.values(j.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0)).forEach(pg=>{const ii=pg.imageinfo&&pg.imageinfo[0];if(ii)add(ii.thumburl||ii.url,pg.title,ii.descriptionurl)})}catch{}
  if(pool.length>=3)break;
 }
 return pool.slice(0,3);
}
function photosHtml(p,di,pi){
 if(p.accessStop)return '';
 const ph=Array.isArray(p.photos)?p.photos:[];
 const strip=ph.length?`<div class="place-photos">${ph.map((x,i)=>`<figure class="${x.manual?'manual':''}"><a href="${esc(x.page||x.url)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(x.url)}" alt="${esc(x.title)}" onerror="${x.manual?"this.hidden=true;this.closest('figure').querySelector('.photo-fail').hidden=false":"this.closest('figure').classList.add('broken')"}"></a><div class="photo-fail" hidden>התמונה לא נטענה. הקישור עשוי לפוג או להיחסם.</div><figcaption>${esc(String(x.title).slice(0,45))}</figcaption><button type="button" class="photo-x" data-photo-del="${di}-${pi}-${i}" aria-label="הסר תמונה">✕</button></figure>`).join('')}</div><small class="photo-credit">תמונות: ויקיפדיה / ויקימדיה Commons, לפי שם המקום. בדוק שהן מתאימות, ואפשר להסיר.</small>`:'';
 return `${strip}<div class="photo-actions"><div class="photo-add"><input type="url" class="photo-url" placeholder="הדבק קישור לתמונה (למשל מגוגל מפות)" dir="ltr"><input type="text" class="photo-cap" placeholder="כיתוב, למשל: הכניסה למבנה"><button type="button" class="secondary small" data-photo-add="${di}-${pi}">➕ הוסף תמונה</button></div><button type="button" class="secondary small" data-photo-find="${di}-${pi}">🖼 ${ph.length?'חפש תמונות אחרות':'הוסף תמונות מויקימדיה'}</button></div>`;
}
async function addPhotosToTrip(){
 const go=$('aiPhotosGo');readInputs();
 const todo=[];draftDays.forEach(d=>(d.places||[]).forEach(p=>{if(!p.accessStop&&!(p.photos||[]).length&&photoQueries(p).length)todo.push(p)}));
 if(!todo.length){toast('אין מקומות בלי תמונות');return}
 go.disabled=true;let done=0,found=0;
 const worker=async()=>{while(todo.length){const p=todo.shift();try{const ph=await fetchPlacePhotos(p,p.photoSeen||[]);if(ph.length){p.photos=ph;p.photoSeen=[...new Set([...(p.photoSeen||[]),...ph.map(x=>x.url)])];found++}}catch{}done++;go.textContent=`🖼 מחפש תמונות… ${done}`}};
 try{await Promise.all([worker(),worker(),worker()])}finally{go.disabled=false;go.textContent='🖼 הוסף תמונות לכל המקומות (ויקימדיה, בלי Gemini)'}
 renderDays();scheduleAutoSave(0);toast(`נמצאו תמונות ל-${found} מתוך ${done} מקומות. תמונה של מקום פחות מוכר עלולה להיות לא מתאימה, אפשר להסיר`);
}
function renderPlace(p,di,pi){
 const open=!!p.expanded;
 const title=p.name||p.searchText||p.address||`מיקום ${pi+1} – טרם הוגדר`;
 const warns=placeWarnings(p,draftDays[di]);
 return `<article class="place ${open?'expanded':'collapsed'} ${p.accessStop?'access-stop':''}" data-place="${di}-${pi}">
  <div class="place-collapsed-head">
   <button type="button" class="place-title" data-toggle-place="${di}-${pi}" aria-expanded="${open}" ${warns.length?`title="${esc(warns.join('. '))}"`:''}>${esc(title)}${Number(p.visitMinutes)>0?` · ⏱ ${fmtVisit(p.visitMinutes)}`:''}${(p.attachments||[]).length?` · 📎 ${p.attachments.length}`:''}${((!String(p.address||'').trim()&&(p.name||p.searchText)&&!p.accessStop)||warns.length)?' · ⚠️':''}</button>
   <div class="place-order-actions">
    <button type="button" class="secondary" data-move-up="${di}-${pi}" aria-label="הזז למעלה" title="הזז למעלה" ${pi===0?'disabled':''}>↑</button>
    <button type="button" class="secondary" data-move-down="${di}-${pi}" aria-label="הזז למטה" title="הזז למטה" ${pi===(draftDays[di].places.length-1)?'disabled':''}>↓</button>
    <button type="button" class="move-place" data-move-day="${di}-${pi}">העבר ליום…</button>
   </div>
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
   ${photosHtml(p,di,pi)}
   ${p.detailsVisible?`<div class="identified-details">
    <label>שם המקום
     <div class="search-input-row">
      <input data-place-field="name" data-day="${di}" data-place-index="${pi}" value="${esc(p.name)}" placeholder="שם המקום">
      <button type="button" class="mic-button secondary" data-place-google="${di}-${pi}" aria-label="חיפוש בגוגל" title="חיפוש בגוגל">🔎</button>
      <button type="button" class="mic-button secondary site-btn ${safeHttp(p.website)?'has':''}" data-place-site="${di}-${pi}" aria-label="אתר המקום" title="${safeHttp(p.website)?'פתח את אתר המקום':'אין קישור – לחיצה תחפש אתר רשמי ב-Wikidata'}">🌐</button>
     </div>
    </label>
    <div class="place-grid"><label>יישוב / עיר<input data-place-field="town" data-day="${di}" data-place-index="${pi}" value="${esc(p.town)}" placeholder="עיר או יישוב"></label><label>אתר המקום (קישור) <button type="button" class="secondary small" data-paste-site="${di}-${pi}">📋 הדבק</button><input type="url" inputmode="url" dir="ltr" data-place-field="website" data-day="${di}" data-place-index="${pi}" value="${esc(p.website||'')}" placeholder="https://…"></label></div>
    <label>כתובת${p.addressApprox?' (משוערת – אזור, לא כתובת רחוב)':''}<input data-place-field="address" data-day="${di}" data-place-index="${pi}" value="${esc(p.address)}" placeholder="כתובת, אם ידועה"></label>
    ${warns.length?`<div class="place-warn">⚠️ ${warns.map(esc).join('<br>⚠️ ')}<br><button type="button" class="secondary small" data-verify-place="${di}-${pi}">✔ אימתתי את המיקום, הסר אזהרה</button></div>`:''}
    <label>נקודת גישה (מזח, חניה, תצפית, תחנת רכבל), אם המקום עצמו אינו נקודה במפה<input data-place-field="accessName" data-day="${di}" data-place-index="${pi}" value="${esc(p.accessName||'')}" placeholder="למשל Sapa Cable Car Station"></label>
    <div class="coords-row"><button type="button" class="secondary small" data-paste-coords="${di}-${pi}">📍 הדבק קישור או קואורדינטות ממפות</button>${p.coords?`<small>${p.coords.src==='paste'?'מיקום מדויק שהודבק':'קואורדינטות משוערות (AI)'}: ${p.coords.lat}, ${p.coords.lng}</small>${p.coords.src==='paste'?`<button type="button" class="secondary small" data-clear-coords="${di}-${pi}">נקה</button>`:''}`:''}</div>
    ${p.accessStop?'':`<label>זמן ביקור משוער (דקות)<input type="number" min="0" step="5" inputmode="numeric" data-place-field="visitMinutes" data-day="${di}" data-place-index="${pi}" value="${esc(p.visitMinutes||'')}" placeholder="למשל 90"></label>`}
    <label>הערות אישיות לטיול<textarea data-place-field="notes" data-day="${di}" data-place-index="${pi}" rows="2">${esc(p.notes)}</textarea></label>
    <div class="ai-question"><label>שאלה על המקום<div class="search-input-row"><input id="aiQuestion${di}-${pi}" data-ai-question="${di}-${pi}" placeholder="כתוב או אמור שאלה"><button type="button" class="mic-button secondary" data-voice-question="${di}-${pi}" aria-label="הכתבת שאלה" title="הכתבת שאלה">🎙️</button></div></label><span class="voice-status" id="questionVoiceStatus${di}-${pi}" aria-live="polite"></span><button type="button" class="secondary small" data-ask-place="${di}-${pi}">שאל את Gemini</button></div>
    <div class="ai-answer" id="aiAnswer${di}-${pi}">${p.aiAnswer?linkify(p.aiAnswer):''}</div>
   </div>`:''}
   ${renderAttachments(p.attachments,`p:${di}:${pi}`,'צילומים ומסמכים')}
   <div class="place-editor-actions"><button type="button" class="remove" data-remove-place="${di}-${pi}">הסר מיקום</button><button type="button" class="primary small" data-close-place="${di}-${pi}">סגור</button></div>
  </div>`:''}
 </article>`;
}
function readInputs(){
 document.querySelectorAll('[data-place-field]').forEach(el=>{
  const d=Number(el.dataset.day),p=Number(el.dataset.placeIndex);
  if(draftDays[d]?.places[p]){draftDays[d].places[p][el.dataset.placeField]=el.value;if(el.dataset.placeField==='address')draftDays[d].places[p].addressApprox=false}
 });
 document.querySelectorAll('[data-day-date]').forEach(el=>{const d=Number(el.dataset.dayDate);if(draftDays[d])draftDays[d].date=el.value});
 document.querySelectorAll('[data-day-anchor]').forEach(el=>{const d=Number(el.dataset.dayAnchor);if(draftDays[d])draftDays[d].anchor=el.value});
 document.querySelectorAll('[data-day-end-anchor]').forEach(el=>{const d=Number(el.dataset.dayEndAnchor);if(draftDays[d])draftDays[d].endAnchor=el.value});
}
function addDay(autoOpen=false){
 readInputs();
 const day={id:uid(),date:'',anchor:'',endAnchor:'',collapsed:true,routeCollapsed:true,transportModes:{walking:true,driving:true,transit:true},publicTransit:true,segmentModes:{},segmentRecommendations:{},places:[]};draftDays.push(day);
 if(autoOpen)day.places.push({...normalizePlace({}),expanded:true});
 applyDates();const di=draftDays.length-1;
 if(openDayIdx!==null){openDayIdx=di;history.replaceState({jDay:di},'')}
 renderDays();if(!autoOpen||editingId)scheduleAutoSave(0);
 if(openDayIdx!==null)window.scrollTo({top:0});else document.querySelector(`[data-day="${di}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function addPlace(di){
 readInputs();if(!draftDays[di])return;
 draftDays.forEach(dd=>(dd.places||[]).forEach(pl=>{pl.expanded=false}));draftDays[di].places.push({...normalizePlace({}),expanded:true});
 renderDays();scheduleAutoSave(0);const pi=draftDays[di].places.length-1;
 document.querySelector(`[data-place="${di}-${pi}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
}
function buildDraftTrip(){
 readInputs();
 return {id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),attachments:draftTripObj.attachments||[],aiRequest:draftTripObj.aiRequest||null,fromFile:!!draftTripObj.fromFile,brief:draftTripObj.brief||null,days:draftDays.map(d=>({id:d.id||uid(),attachments:d.attachments||[],date:d.date||'',anchor:d.anchor||'',endAnchor:d.endAnchor||'',collapsed:!!d.collapsed,routeCollapsed:!!d.routeCollapsed,transportModes:d.transportModes||{walking:true,driving:true,transit:true},publicTransit:d.publicTransit!==false,segmentModes:d.segmentModes||{},segmentRecommendations:d.segmentRecommendations||{},segmentMinutes:d.segmentMinutes||{},segmentManualMinutes:d.segmentManualMinutes||{},segmentUserModes:d.segmentUserModes||{},sleepAt:d.sleepAt||'',transferNote:d.transferNote||'',places:(d.places||[]).map(p=>{const q={...p};delete q.expanded;return q})}))};
}
function persistDraft(showStatus=false){
 if(!$('editor')||$('editor').hidden)return;
 const hasContent=draftTripObj.attachments.length||$('tripName').value.trim()||$('tripStart').value||$('tripEnd').value||$('tripNotes').value.trim()||draftDays.some(d=>d.date||d.anchor||d.endAnchor||(d.places||[]).some(p=>p.searchText||p.name||p.address||p.town||p.notes));
 if(!editingId&&!hasContent)return;
 const status=$('saveStatus');if(status)status.textContent='שומר…';
 const t=buildDraftTrip();
 if(!editingId)editingId=t.id;
 const i=trips.findIndex(x=>x.id===editingId);if(i>=0)trips[i]=t;else trips.unshift(t);
 try{persist();if(status)status.textContent='נשמר';if(showStatus)toast('הטיול נשמר במכשיר');}catch(err){if(status)status.textContent='שגיאה בשמירה';toast('לא ניתן לשמור במכשיר – ייתכן שאחסון הדפדפן מלא')}
}
function scheduleAutoSave(delay=700){
 if(autoSaveTimer)clearTimeout(autoSaveTimer);
 const status=$('saveStatus');if(status)status.textContent='ממתין לשמירה…';
 autoSaveTimer=setTimeout(()=>{autoSaveTimer=null;persistDraft(false)},delay);
}
function save(){if(autoSaveTimer){clearTimeout(autoSaveTimer);autoSaveTimer=null}persistDraft(true);render()}
function tripForTransfer(t){const copy=clone(t);delete copy.places;copy.attachments=linksOnly(copy.attachments);copy.days=(copy.days||[]).map(d=>({...d,attachments:linksOnly(d.attachments),places:(d.places||[]).map(p=>{delete p.expanded;delete p.photoSeen;if(p.photos){p.photos=p.photos.filter(x=>x.manual);if(!p.photos.length)delete p.photos}p.attachments=linksOnly(p.attachments);return p})}));return copy}
async function compressToBase64Url(text){
 if(!('CompressionStream'in window))return null;
 const stream=new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream('gzip'));
 const bytes=new Uint8Array(await new Response(stream).arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
// פתיחת gzip בלי DecompressionStream (אייפון ישן / דפדפנים ישנים): inflate קטן בקוד רגיל
function gunzipJs(b){
 let p=10;const fl=b[3];if(b[0]!==31||b[1]!==139)throw new Error('not gzip');
 if(fl&4)p+=2+b[p]+(b[p+1]<<8);if(fl&8)while(b[p++]);if(fl&16)while(b[p++]);if(fl&2)p+=2;
 let bp=p*8;const out=[];
 const bit=()=>{const v=(b[bp>>3]>>(bp&7))&1;bp++;return v};
 const bits=n=>{let v=0;for(let i=0;i<n;i++)v|=bit()<<i;return v};
 const build=lens=>{const cnt=new Array(16).fill(0),offs=new Array(16).fill(0),syms=[];lens.forEach(l=>cnt[l]++);cnt[0]=0;for(let i=1;i<16;i++)offs[i]=offs[i-1]+cnt[i-1];lens.forEach((l,i)=>{if(l)syms[offs[l]++]=i});return {cnt,syms}};
 const dec=t=>{let code=0,first=0,idx=0;for(let l=1;l<16;l++){code|=bit();const c=t.cnt[l];if(code-c<first)return t.syms[idx+(code-first)];idx+=c;first+=c;first<<=1;code<<=1}throw new Error('bad code')};
 const LB=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],LE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
 const DB=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],DE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
 const fixedL=[];for(let i=0;i<288;i++)fixedL.push(i<144?8:i<256?9:i<280?7:8);const FL=build(fixedL),FD=build(new Array(30).fill(5));
 let last;
 do{
  last=bit();const type=bits(2);
  if(type===0){bp=(bp+7)&~7;let q=bp>>3;const len=b[q]|(b[q+1]<<8);q+=4;for(let i=0;i<len;i++)out.push(b[q+i]);bp=(q+len)*8}
  else{
   let L=FL,D=FD;
   if(type===2){
    const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4,ord=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],cl=new Array(19).fill(0);
    for(let i=0;i<nc;i++)cl[ord[i]]=bits(3);
    const ct=build(cl),lens=[];
    while(lens.length<nl+nd){const sy=dec(ct);if(sy<16)lens.push(sy);else{let rep,v=0;if(sy===16){v=lens[lens.length-1];rep=3+bits(2)}else if(sy===17)rep=3+bits(3);else rep=11+bits(7);while(rep--)lens.push(v)}}
    L=build(lens.slice(0,nl));D=build(lens.slice(nl));
   }
   for(;;){
    const sy=dec(L);if(sy<256)out.push(sy);else if(sy===256)break;else{
     const si=sy-257,len=LB[si]+bits(LE[si]),ds=dec(D),dist=DB[ds]+bits(DE[ds]);
     for(let i=0;i<len;i++)out.push(out[out.length-dist]);
    }
   }
  }
 }while(!last);
 return new Uint8Array(out);
}
async function decompressFromBase64Url(s){
 const base=s.replace(/-/g,'+').replace(/_/g,'/'),binary=atob(base+'='.repeat((4-base.length%4)%4));
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 if(!('DecompressionStream'in window))return new TextDecoder().decode(gunzipJs(bytes));
 return new TextDecoder().decode(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
function buildTripHtml(t,href){
 const tripName=String(t.name||'טיול ללא שם');
 const daysHtml=(t.days||[]).map((day,index)=>{
  const places=(day.places||[]).map((place,i)=>{
   const title=esc(place.name||place.searchText||place.address||`מיקום ${i+1}`);
   const address=place.address?`<div class="muted">${esc(place.address)}</div>`:'';
   const town=place.town?`<div class="muted">${esc(place.town)}</div>`:'';
   const notes=place.notes?`<p>${esc(place.notes)}</p>`:'';
   const site=safeHttp(place.website)?`<div class="att">🌐 <a href="${esc(safeHttp(place.website))}">אתר המקום</a></div>`:'';
   const links=site+(place.attachments||[]).filter(a=>a.kind==='link'&&safeHttp(a.url)).map(a=>`<div class="att">📎 <a href="${esc(safeHttp(a.url))}">${esc(a.title||a.url)}</a></div>`).join('');
   return `<li><strong>${title}</strong>${town}${address}${notes}${links}</li>`;
  }).join('');
  const start=day.anchor?`<p><strong>נקודת התחלה:</strong> ${esc(day.anchor)}</p>`:'';
  const finish=day.endAnchor?`<p><strong>נקודת סיום:</strong> ${esc(day.endAnchor)}</p>`:'';
  return `<section class="day">
    <h2>יום ${index+1}${day.date?` – ${esc(day.date)}`:''}</h2>
    ${linksOnly(day.attachments).map(a=>`<div class="att">📎 <a href="${esc(safeHttp(a.url))}">${esc(a.title||a.url)}</a></div>`).join('')}
    ${start}
    <ol>${places||'<li>לא הוגדרו מקומות</li>'}</ol>
    ${finish}
   </section>`;
 }).join('');
 const notes=t.notes?`<p class="trip-notes">${esc(t.notes)}</p>`:'';
 const tripLinks=linksOnly(t.attachments).map(a=>`<div class="att">📎 <a href="${esc(safeHttp(a.url))}">${esc(a.title||a.url)}</a></div>`).join('');
 return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(tripName)}</title>
<style>
*{box-sizing:border-box}
body{font-family:Arial,system-ui,sans-serif;max-width:850px;margin:0 auto;padding:22px;background:#f2f5fa;color:#1d2939;line-height:1.65}
header,.day{background:#fff;border:1px solid #dce5f0;border-radius:14px;padding:18px;margin:14px 0}
h1,h2{color:#173b75}.trip-notes{white-space:pre-line;line-height:1.7}
h1{margin-top:0}
.muted{color:#667085;font-size:.92em}
.att{font-size:.92em;margin-top:4px}
.share{display:inline-block;background:#1d5795;color:#fff;padding:11px 18px;border-radius:10px;text-decoration:none;font-weight:bold}
li{margin:10px 0}
p{white-space:pre-wrap}
</style>
</head>
<body>
<header>
<h1>${esc(tripName)}</h1>
<p><strong>תאריכים:</strong> ${esc(dateText(t.start,t.end))}</p>
${notes}
${tripLinks}
<p><a class="share" href="${esc(href)}" target="_blank" rel="noopener">פתח / ייבא את הטיול באפליקציה</a></p>
<details class="fallback" open><summary>הכפתור לא נפתח? (למשל מתוך WhatsApp)</summary>
<p><strong>דרך 1, העתקת הקישור:</strong> לחץ „העתק קישור”, פתח את Chrome או Safari, הדבק בשורת הכתובת ופתח.</p>
<textarea readonly rows="3" dir="ltr" onfocus="this.select()" style="width:100%;font-size:14px">${esc(href)}</textarea>
<p><button type="button" class="share" style="border:0;font-size:1em;cursor:pointer" onclick="var t=this.parentNode.previousElementSibling,m=this.nextElementSibling;t.focus();t.select();t.setSelectionRange(0,t.value.length);var ok=false;try{ok=document.execCommand('copy')}catch(e){}if(!ok&&navigator.clipboard){navigator.clipboard.writeText(t.value);ok=true}m.textContent=ok?'הקישור הועתק ✓':'לא הצלחתי להעתיק – העתק ידנית מהתיבה';">📋 העתק קישור</button> <span class="muted"></span></p>
<p><strong>דרך 2, הורדת הקובץ:</strong> בתוך WhatsApp לחץ על הקובץ ושמור או הורד אותו למכשיר. אחר כך פתח אותו מתוך „קבצים” בעזרת Chrome, או פתח את האפליקציה ← „ייבוא טיול / שחזור גיבוי” ← בחר את קובץ ה-HTML הזה.</p>
<p><a href="${esc(href.split('#')[0])}">פתח את האפליקציה (בלי הטיול)</a></p></details>
<p class="muted">הקישור מכיל את נתוני הטיול. פתחו אותו כדי לייבא עותק ליומן באפליקציה, או ייבאו את הקובץ דרך „ייבוא טיול מקובץ”. מפתח Gemini והגדרות אישיות אינם נכללים. קישורים מצורפים נכללים; תמונות ומסמכים שנשמרו במכשיר השולח אינם נכללים.</p>
</header>
${daysHtml||'<p>לא הוגדרו ימים בטיול.</p>'}
</body>
</html>`;
}
// שם קובץ מתוך שם הטיול. he=true: עברית נשארת (קובץ JSON להורדה); אחרת תעתיק לאותיות לטיניות (WhatsApp/iOS משבשים עברית)
const HE_LAT={א:'a',ב:'b',ג:'g',ד:'d',ה:'a',ו:'o',ז:'z',ח:'ch',ט:'t',י:'i',כ:'k',ך:'k',ל:'l',מ:'m',ם:'m',נ:'n',ן:'n',ס:'s',ע:'a',פ:'p',ף:'f',צ:'tz',ץ:'tz',ק:'k',ר:'r',ש:'sh',ת:'t'};
function tripFileSlug(name,he){
 let s=String(name||'');
 if(he)s=s.replace(/[^\p{L}\p{N} _-]/gu,' ');
 else s=s.replace(/[א-ת]/g,c=>HE_LAT[c]??'').replace(/[^A-Za-z0-9 _-]/g,' ');
 return s.replace(/\s+/g,' ').trim().slice(0,50).replace(/ /g,'-');
}
// שם קובץ באנגלית לשיתוף בוואטסאפ (עברית משתבשת שם): שם הטיול אם הוא כבר לטיני, אחרת ערים מהמקומות והעוגנים + מספר ימים
function englishTripName(t){
 const name=String(t.name||'');const lat=(name.match(/[A-Za-z]/g)||[]).length,he=(name.match(/[א-ת]/g)||[]).length;
 if(lat>=4&&lat>he)return tripFileSlug(name,false);
 const OK=s=>/^[A-Za-z][A-Za-z .'-]{2,30}$/.test(s)&&!/airport|international/i.test(s);
 const cities=new Map(),countries=new Map();
 const bump=(m,s)=>{s=String(s||'').replace(/\(.*?\)/g,'').trim();if(OK(s))m.set(s,(m.get(s)||0)+1)};
 const seen=s=>{const parts=String(s||'').split(',').map(x=>x.trim()).filter(Boolean);if(!parts.length)return;bump(cities,parts[0]);if(parts.length>1)bump(countries,parts[parts.length-1])};
 (t.days||[]).forEach(d=>{(d.places||[]).filter(p=>!p.accessStop).forEach(p=>seen(p.town));seen(d.anchor);seen(d.endAnchor)});
 const rank=m=>[...m.entries()].sort((x,y)=>y[1]-x[1]);
 let cs=rank(countries);const foreign=cs.filter(x=>!/^israel$/i.test(x[0]));if(foreign.length)cs=foreign; // הבית (ישראל) לא נכנס אם יש יעד אחר
 const countryList=cs.slice(0,2).filter((x,i)=>i===0||x[1]>=2).map(x=>x[0]);
 const cityList=rank(cities).map(x=>x[0]).filter(c=>!countryList.includes(c)&&!/^israel$/i.test(c)).slice(0,2);
 const n=(t.days||[]).filter(d=>(d.places||[]).length).length||(t.days||[]).length;
 return [...countryList,...cityList,n?`${n}-days`:'trip'].map(s=>s.replace(/ /g,'-')).join('-')||'trip';
}
function downloadBlob(blob,fileName){
 const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download=fileName;a.style.display='none';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000);
}
// קובץ HTML אחד לשיתוף ולייצוא: תיאור הטיול לפי נקודות עניין + קישור/נתונים לייבוא.
async function buildTripFile(t){
 try{
  const token=await compressToBase64Url(JSON.stringify({format:'travel-journal-trip-v2',trip:tripForTransfer(t)}));
  if(!token){toast('הדפדפן אינו תומך ביצירת קישור לטיול. אפשר לגבות את כל הטיולים לקובץ.');return null}
  const shareUrl=new URL(location.href);shareUrl.hash='share='+token;
  if(shareUrl.href.length>MAX_SHARE_URL){
   toast(`הטיול גדול מדי לשיתוף (${shareUrl.href.length.toLocaleString('he-IL')} תווים, המגבלה ${MAX_SHARE_URL.toLocaleString('he-IL')}). נסה לקצר הערות או לפצל לשני טיולים.`);
   return null;
  }
  const tripName=String(t.name||'טיול ללא שם');
  const blob=new Blob(['﻿',buildTripHtml(t,shareUrl.href)],{type:'text/html;charset=utf-8'});
  const latin=englishTripName(t); // שם באנגלית: עברית משתבשת בוואטסאפ
  const fileName=`${latin||'trip'}-${new Date().toISOString().slice(0,10)}.html`; // שם בעברית לפי בקשת המשתמש (אם יתעוות ב-WhatsApp/iOS אפשר לחזור לתעתיק: tripFileSlug(...,false))
  return {blob,fileName,tripName};
 }catch(err){console.error('buildTripFile error:',err);toast('לא ניתן ליצור את קובץ ה-HTML. נסה שוב.');return null}
}
async function shareTrip(t){
 const f=await buildTripFile(t);if(!f)return;
 try{
  const file=new File([f.blob],f.fileName,{type:'text/html'});
  if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
   try{await navigator.share({files:[file],title:`שיתוף טיול: ${f.tripName}`,text:'קובץ HTML לפתיחת הטיול'});toast('חלון השיתוף נפתח');return}
   catch(err){if(err&&err.name==='AbortError')return}
  }
 }catch{}
 downloadBlob(f.blob,f.fileName);toast('קובץ HTML נוצר והורד. אפשר לצרף אותו להודעת WhatsApp.');
}
// קובץ JSON לשיחה עם Claude: אותו פורמט של הייבוא, כולל כל התיקונים הידניים, עם הוראות עריכה
function exportTripJson(t){
 const trip=tripForTransfer(t);
 const obj={format:'travel-journal-trip-v2',claudeInstructions:'זהו טיול מיומן הטיולים, כולל תיקונים ידניים שנעשו באפליקציה. ערוך רק מה שביקשתי. החזר קובץ JSON אחד באותו מבנה בדיוק. שמור כל שדה קיים כפי שהוא, במיוחד id של מקומות, segmentRecommendations, segmentUserModes, segmentManualMinutes, sleepAt, coords, accessHint, accessName, accessStop, accessRole ו-verified. מקום חדש שתוסיף: בלי id. אל תוסיף זמני נסיעה. שמור על הפורמט של תחנות מזח, רכבל ושדה תעופה. כשמבקשים להוסיף ימים: מקם אותם במיקום הגיאוגרפי הנכון בטיול, עדכן את הלינה והעוגנים של הימים השכנים אם צריך, אל תשנה ימים אחרים, והחזר את כל הטיול. ⚠️ רק לקושי גישה או למידע שלא אומת. בסוף כתוב סיכום קצר של מה שהשתנה.',trip};
 const latin=tripFileSlug(t.name,true);
 downloadBlob(new Blob([JSON.stringify(obj,null,1)],{type:'application/json'}),`${latin||'trip'}-${new Date().toISOString().slice(0,10)}.json`);
 toast('קובץ JSON נוצר. אפשר לצרף אותו לשיחה עם Claude ולבקש שינויים. את הקובץ המעודכן מייבאים חזרה (נוצר טיול חדש לצד הקיים).');
}
async function exportTrip(t){
 const f=await buildTripFile(t);if(!f)return;
 downloadBlob(f.blob,f.fileName);toast('קובץ HTML נוצר. הוא כולל את פרטי הטיול וקישור לפתיחתו באפליקציה.');
}
function normalizeImportedTripBase(t){
 if(Array.isArray(t.days))return {...t,id:uid(),days:t.days.map(d=>{const nd={...d,id:uid(),routeCollapsed:typeof d.routeCollapsed==='boolean'?d.routeCollapsed:true,transportModes:d.transportModes||{walking:true,driving:true,transit:true},publicTransit:d.publicTransit!==false,segmentModes:d.segmentModes||{},segmentRecommendations:d.segmentRecommendations||{},segmentMinutes:d.segmentMinutes||{},places:(d.places||[]).map(normalizePlace)};
  if(nd.places.some(x=>x.accessStop))forceAccessModes(nd,nd.segmentRecommendations,nd.segmentMinutes); // מזח, רכבל או שדה תעופה בקובץ מיובא
  return nd})};
 return {...t,id:uid(),days:[{id:uid(),date:'',routeCollapsed:true,transportModes:{walking:true,driving:true,transit:true},publicTransit:true,segmentModes:{},segmentRecommendations:{},places:(t.places||[]).map(normalizePlace)}]};
}
function normalizeImportedTrip(t,keepFiles=false){
 const out=normalizeImportedTripBase(t);
 out.attachments=Array.isArray(out.attachments)?out.attachments:[];
 out.days.forEach(d=>{d.attachments=Array.isArray(d.attachments)?d.attachments:[]});
 if(!keepFiles){out.attachments=linksOnly(out.attachments);out.days.forEach(d=>{d.attachments=linksOnly(d.attachments);d.places.forEach(p=>{p.attachments=linksOnly(p.attachments)})})}
 return out;
}
async function buildBackup(){
 const out=[];let files=0;
 for(const t of trips){
  const c=clone(t);
  for(const list of allAttLists(c))for(const a of list){
   if(a.kind!=='link'){const blob=await getFile(a.id);if(blob){a.data=await blobToDataUrl(blob);files++}}
  }
  out.push(c);
 }
 return {backup:{format:'travel-journal-backup-v1',created:new Date().toISOString(),trips:out},files};
}
async function restoreBackup(list){
 let files=0;
 for(const raw of list){
  const t=normalizeImportedTrip(raw,true);t.id=raw.id||t.id;
  for(const list of allAttLists(t)){
   for(const a of list){
    if(a.kind!=='link'&&a.data){try{await putFile(a.id,await (await fetch(a.data)).blob());files++}catch{}}
    delete a.data;
   }
  }
  const i=trips.findIndex(x=>x.id===t.id);if(i>=0)trips[i]=t;else trips.push(t);
 }
 persist();render();return files;
}
async function handleShareHash(){
 const match=location.hash.match(/^#share=(.+)$/);if(!match)return;
 try{
  const obj=JSON.parse(await decompressFromBase64Url(match[1]));
  if(!['travel-journal-trip-v1','travel-journal-trip-v2'].includes(obj.format)||!obj.trip)throw new Error('bad format');
  const t=obj.trip;$('sharedNotice').hidden=false;
  $('sharedNotice').innerHTML=`<strong>קיבלת טיול לשיתוף: ${esc(t.name||'טיול ללא שם')}</strong><p>אפשר לייבא עותק של הטיול למכשיר שלך. השינויים שתבצע לא ישפיעו על הטיול המקורי.</p><button id="acceptShared" class="primary">ייבא את הטיול ליומן שלי</button>`;
  $('acceptShared').addEventListener('click',()=>{{const nt=normalizeImportedTrip(t);nt.fromFile=true;trips.unshift(nt)};persist();render();$('sharedNotice').hidden=true;history.replaceState(null,'',location.pathname+location.search);toast('הטיול יובא בהצלחה')});
 }catch(err){console.error(err);$('sharedNotice').hidden=false;$('sharedNotice').textContent=`קישור השיתוף לא נפתח (${String(err&&err.message||err).slice(0,60)}). ייתכן שהקישור נחתך בהעתקה. אפשר לפתוח את קובץ ה-HTML ששותף ולייבא אותו דרך „ייבוא טיול / שחזור גיבוי”.`}
}

function movePlace(di,pi,delta){
 readInputs();const day=draftDays[di];if(!day)return;
 const next=pi+delta;if(next<0||next>=day.places.length)return;
 const [item]=day.places.splice(pi,1);day.places.splice(next,0,item);renderDays();scheduleAutoSave(0);
}
function movePlaceToDay(di,pi){
 readInputs();if(!draftDays[di]?.places[pi])return;
 if(draftDays.length<2){toast('כדי להעביר מקום, הוסף תחילה יום נוסף');return}
 const choices=draftDays.map((d,i)=>`יום ${i+1}${d.date?' ('+d.date+')':''}`).join('\n');
 const answer=prompt(`לאיזה יום להעביר את נקודת העניין?\n${choices}\nהקלד מספר יום:`,String(Math.min(di+2,draftDays.length)));
 if(answer===null)return;
 const target=Number(answer)-1;
 if(!Number.isInteger(target)||target<0||target>=draftDays.length){toast('מספר היום אינו תקין');return}
 if(target===di){toast('נקודת העניין כבר נמצאת ביום הזה');return}
 const [place]=draftDays[di].places.splice(pi,1);draftDays[target].places.push(place);renderDays();scheduleAutoSave(0);toast(`נקודת העניין הועברה ליום ${target+1}`);
}
function parseGeminiJson(raw){
 const cleaned=raw.replace(/```(?:json)?/gi,'').replace(/```/g,'').trim();
 const start=cleaned.indexOf('{'),end=cleaned.lastIndexOf('}');
 if(start<0||end<=start)throw new Error('Gemini לא החזיר מבנה נתונים צפוי');
 const body=cleaned.slice(start,end+1);
 try{return JSON.parse(body)}
 catch(e){ // Gemini לפעמים מחזיר תווי בקרה (ירידת שורה) בתוך מחרוזת
  return JSON.parse(body.replace(/[\u0000-\u001f]+/g,' '));
 }
}

function normalizeTransportMode(value){
 const raw=String(value||'').toLowerCase().trim().replace(/[ _-]+/g,'');
 if(['walking','walk','foot','pedestrian','הליכה'].includes(raw))return 'walking';
 if(['transit','publictransport','bus','train','תחבורהציבורית','אוטובוס','רכבת'].includes(raw))return 'transit';
 if(['driving','drive','car','רכב','מכונית'].includes(raw))return 'driving';
 if(['flight','plane','fly','airplane','טיסה','מטוס'].includes(raw))return 'flight';
 if(['boat','ferry','cruise','ship','sailing','שייט','מעבורת','סירה','ספינה'].includes(raw))return 'boat';
 if(['lift','cablecar','cable','gondola','funicular','רכבל','רכבלים'].includes(raw))return 'lift';
 return '';
}

function extractMinutes(obj,n,modes){
 const mv=Array.isArray(obj?.minutes)&&obj.minutes.length===n?obj.minutes:null;
 const kv=Array.isArray(obj?.km)&&obj.km.length===n?obj.km:null;
 const rv=Array.isArray(obj?.road)&&obj.road.length===n?obj.road:null;
 const out=[];
 for(let i=0;i<n;i++){
  const mode=modes?modes[i]:'';const km=kv?Number(kv[i]):NaN;const road=String(rv?rv[i]:'').toLowerCase();
  let m=NaN;
  // לפי מרחק ומהירות שמרנית: מדויק יותר מהערכת זמן ישירה של ה-AI בכבישי הרים
  if(km>0&&(mode==='driving'||mode==='transit'||mode==='walking')){
   const speeds={city:20,intercity:55,mountain:32};const sp=speeds[road]||40;
   const near=Math.min(km,100),far=Math.max(0,km-100),spFar=Math.max(sp,60); // מקטע ארוך מתחלק בין כביש איטי לכביש מהיר
   if(mode==='walking')m=km/4.5*60;
   else if(mode==='driving')m=(near/sp+far/spFar)*60+5;
   else m=(near/(sp*0.85)+far/(spFar*0.85))*60+15;
  }
  if(mode==='flight'&&km>=250)m=km/750*60+150; // זמן טיסה וגם הגעה לשדה, ביקורת ויציאה ממנו
  if(!(m>0)&&mv)m=Number(mv[i]);
  m=Math.round(m/5)*5;
  if(!(m>0&&m<=2880))return null;
  out.push(m);
 }
 return out;
}
function fmtMinutes(m){const h=Math.floor(m/60),mm=m%60;return h?`${h} ש'${mm?` ${mm} ד'`:''}`:`${mm} ד'`}
function extractTransportModes(obj){
 let values=obj?.modes??obj?.segmentModes??obj?.recommendations??obj?.segments??[];
 if(!Array.isArray(values)&&values&&typeof values==='object'){
  values=Object.values(values);
 }
 if(!Array.isArray(values))return [];

 const modes=values.map(item=>
  normalizeTransportMode(
   typeof item==='string'
    ? item
    : item?.mode??item?.recommendedMode??item?.transportMode??item?.recommendation
  )
 );
 // תיקון בחירות לא הגיוניות לפי המרחק: הליכה למרחק ארוך, טיסה למרחק קצר, רכב/תחבורה למרחק של עשרות מטרים
 const kv=Array.isArray(obj?.km)&&obj.km.length===modes.length?obj.km:null;
 if(kv)modes.forEach((m,i)=>{const km=Number(kv[i]);if(!(km>0))return;
  if(m==='walking'&&km>4)modes[i]='driving';
  else if((m==='driving'||m==='transit')&&km<0.6)modes[i]='walking';
  else if(m==='flight'&&km<250)modes[i]='driving';
  else if((m==='driving'||m==='transit')&&km>1200)modes[i]='flight'; // מרחק כזה אינו נסיעה (בין מדינות וחציית ים)
 });
 return modes;
}
async function organizeDay(di){
 readInputs();
 const day=draftDays[di];if(!day)return;
 if(!day.places.length){toast('הוסף לפחות נקודת עניין אחת כדי לסדר את היום');return}
 const anchor=(day.anchor||'').trim(),endAnchor=(day.endAnchor||'').trim();
 if(!anchor||!endAnchor){toast('הזן גם נקודת התחלה וגם נקודת סיום לפני סידור היום');return}
 const places=day.places.map((p,i)=>({"מספר":i+1,name:p.name||p.searchText||'ללא שם',town:p.town||'',address:p.address||''}));
 const button=document.querySelector(`[data-organize-day="${di}"]`);
 if(button){button.disabled=true;button.textContent='Gemini מסדר…'}
 try{
  const orderPrompt=`אתה מתכנן טיול. סדר את נקודות העניין בסדר ביקור הגיוני בין נקודת התחלה קבועה לבין נקודת סיום קבועה.
נקודת התחלה (חובה להישאר ראשונה): "${anchor}".
נקודת סיום (חובה להישאר אחרונה): "${endAnchor}".
אסור לשנות, להחליף או לכלול את נקודות הקצה ברשימת נקודות העניין. סדר רק את נקודות העניין שבין שתי נקודות הקצה. אין לך כלי מפות או נתוני זמן אמת; אל תמציא מרחקים או זמני נסיעה.
החזר JSON בלבד: {"orderedIndices":[${places.length} מספרים מתוך השדה "מספר", כל אחד פעם אחת בלבד]}. ללא הסברים.
נקודות העניין:
${JSON.stringify(places)}`;
  let order=null;
  for(let attempt=0;attempt<3&&!order;attempt++){
   try{order=parseOrder(extractJson(await gemini(orderPrompt+(attempt?'\nהקפד להחזיר בדיוק '+places.length+' מספרים שונים מתוך השדה "מספר".':''),{maxTokens:2048,temperature:0.2})).orderedIndices,places.length)}
   catch(err){if(isFatalAi(err))throw err}
  }
  if(!order)throw new Error('Gemini החזיר סדר אתרים שאינו תקין גם אחרי כמה ניסיונות. נסה שוב בעוד רגע.');
  const proposed=order.map(i=>day.places[i]);
  const routeStops=[{name:anchor},...proposed.map(p=>({name:p.name||p.searchText||'ללא שם',town:p.town||'',address:p.address||''})),{name:endAnchor}];
  const expectedCount=routeStops.length-1;
  const routeDescription=routeStops.map((p,i)=>`${i===0?'נקודת התחלה':i===routeStops.length-1?'נקודת סיום':'תחנה '+i}: ${p.name}${p.town?', '+p.town:''}${p.address?', '+p.address:''}`).join('\n');
  const modePrompt=`המלץ על אמצעי תחבורה אחד לכל מקטע במסלול הבא. יש בדיוק ${expectedCount} מקטעים. החזר JSON בלבד במבנה: {"modes":["walking","transit","driving"],"km":[12,3,140],"road":["city","city","intercity"],"minutes":[30,15,120]}. בנוסף החזר, בכל אחד מהמערכים באותו אורך ובאותו סדר: km (מרחק הדרך המשוער בק"מ), road (סוג הדרך: "city" בתוך עיר, "intercity" בין ערים בכביש רגיל או מהיר, "mountain" כביש הרים או כפרי איטי) ו-minutes (זמן משוער בדקות; לשייט ולטיסה זה הנתון החשוב). חובה להחזיר בדיוק ${expectedCount} מחרוזות, ורק ערכים walking, transit, driving, boat או flight. ערך "boat" (שייט או מעבורת) רק כשהמים הם הדרך עצמה, למשל מעבר לאי, שייט במפרץ או מעבורת; אם אפשר להגיע ברכב או ברגל – אל תבחר boat. ערך "flight" (טיסה) רק למעבר בין ערים רחוקות מאוד, כשטיסה היא הדרך הסבירה (מעל כ-6 שעות נסיעה). כל ערך מתייחס למקטע אחד לפי הסדר. ללא הסברים. זו המלצה כללית בלבד ללא נתוני מפה או זמן אמת.\nהמסלול:\n${routeDescription}`;
  let modes=[],mins=null;
  for(let attempt=0;attempt<2;attempt++){
   try{const modeRaw=await gemini(modePrompt+(attempt===1?`\nהחזר בדיוק ${expectedCount} ערכים במערך modes.`:''));const ob=parseGeminiJson(modeRaw);modes=extractTransportModes(ob);mins=extractMinutes(ob,expectedCount,modes);if(modes.length===expectedCount&&modes.every(Boolean))break;}catch{}
     }
  if(modes.length!==expectedCount||!modes.every(Boolean))throw new Error('Gemini סידר את האתרים, אך לא החזיר המלצת תחבורה תקינה לכל המקטעים. נסה שוב.');
  const recommendations={};recommendations[`anchor__${proposed[0].id}`]=modes[0];
  for(let i=1;i<proposed.length;i++)recommendations[`${proposed[i-1].id}__${proposed[i].id}`]=modes[i];
  recommendations[`${proposed[proposed.length-1].id}__endAnchor`]=modes[modes.length-1];
  const preview=order.map((i,k)=>`${k+1}. ${places[i].name}`).join('\n');
  const modeNames={walking:'הליכה',transit:'תחבורה ציבורית',driving:'רכב',boat:'שייט / מעבורת'};
  const modePreview=modes.map((m,i)=>`${i+1}. ${modeNames[m]}`).join('\n');
  if(confirm(`הצעת מסלול ליום ${di+1}:\n\nתחילה: ${anchor}\n\n${preview}\n\nסיום: ${endAnchor}\n\nהמלצות תחבורה לכל המקטעים:\n${modePreview}\n\nההמלצות מבוססות על ידע כללי ולא על מדידת מפה או מידע בזמן אמת.\n\nלהחיל את הסדר וההמלצות?`)){
   const minutesMap={};if(mins){const keys=Object.keys(recommendations);keys.forEach((k,i)=>{minutesMap[k]=mins[i]})}
   day.places=proposed;day.segmentRecommendations=recommendations;day.segmentMinutes=minutesMap;day.segmentModes={};renderDays();scheduleAutoSave(0);toast('סדר האתרים והמלצות התחבורה עודכנו');
  }
 }catch(err){toast(err.message||'לא ניתן לסדר את היום כרגע')}
 finally{const b=document.querySelector(`[data-organize-day="${di}"]`);if(b){b.disabled=false;b.textContent='✨ הצע סדר לפי אזורים'}}
}
// טקסט עם קישורים לחיצים: קישורי markdown [שם](כתובת) וכתובות http(s) חשופות
function linkify(text){
 const re=/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')\]]*[^\s<>"').,;:!?\]])/g;
 let out='',last=0,m;const src=String(text||'');
 while((m=re.exec(src))){
  out+=esc(src.slice(last,m.index));
  const url=safeHttp(m[2]||m[3]),label=m[1]||m[3];
  out+=url?`<a class="ai-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:esc(m[0]);
  last=m.index+m[0].length;
 }
 return out+esc(src.slice(last));
}
function renderAiAnswer(container, raw, di){
 let obj=null;try{obj=JSON.parse(raw)}catch{}
  const answerText=(!obj||typeof obj!=='object')?String(raw):(obj.answer||String(raw));
 const candidates=Array.isArray(obj?.candidates)?obj.candidates.slice(0,12):[];
 container.innerHTML=`<div class="ai-answer-text">${linkify(answerText)}</div><button type="button" class="secondary small" data-speak-answer="${di}">🔊 הקרא תשובה</button>`+
  (candidates.length?`<div class="ai-candidates"><strong>מקומות שאפשר להוסיף לטיול</strong>${candidates.map((c,i)=>`<div class="ai-candidate"><strong>${esc(c.name||'מקום ללא שם')}</strong><p>${esc([c.town,c.description].filter(Boolean).join(' · '))}</p><button type="button" class="secondary small" data-add-ai-candidate="${i}" data-source-day="${di}">＋ הוסף כנקודת עניין</button></div>`).join('')}</div>`:'');
 container.dataset.candidates=JSON.stringify(candidates);
}
function addAiCandidate(button){
 const candidates=JSON.parse(button.closest('.ai-answer').dataset.candidates||'[]');
 const c=candidates[Number(button.dataset.addAiCandidate)];if(!c)return;
 const dayNames=draftDays.map((d,i)=>`יום ${i+1}`).join('\n');
 let target=Number(button.dataset.sourceDay);
 if(draftDays.length>1){
  const answer=prompt(`לאיזה יום להוסיף את "${c.name}"?\n${dayNames}\nהקלד מספר יום:`,String(target+1));
  if(answer===null)return;target=Number(answer)-1;
 }
 if(!Number.isInteger(target)||target<0||target>=draftDays.length){toast('מספר היום אינו תקין');return}
 const place=normalizePlace({name:c.name||'',town:c.town||'',address:c.address||'',notes:c.description||'',searchText:c.name||'',detailsVisible:true});
 draftDays[target].places.push(place);renderDays();scheduleAutoSave(0);toast(`"${c.name}" נוסף ליום ${target+1}`);
}

function getGeminiKey(){return localStorage.getItem(GEMINI_KEY_STORAGE)||''}
let groundingOff=false; // אם בקשה עם חיפוש גוגל נכשלה (מגבלה/אי-תמיכה), ממשיכים בלי חיפוש עד לרענון הדף
async function gemini(prompt,opts={}){
 const key=getGeminiKey();if(!key)throw new Error('לא נמצא מפתח Gemini. חזור לדף הבית והזן מפתח בהגדרות AI.');
 const url=`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],...(opts.search&&!groundingOff?{tools:[{google_search:{}}]}:{}),generationConfig:{temperature:opts.temperature??0.2,maxOutputTokens:opts.maxTokens||1200}})});
 let data={};try{data=await response.json()}catch{}
 if(!response.ok&&opts.search){groundingOff=true;return gemini(prompt,{...opts,search:false})}
 if(!response.ok){
  const msg=data?.error?.message||`HTTP ${response.status}`;
  if(response.status===400||response.status===403)throw new Error('Gemini דחה את הבקשה או את המפתח. בדוק שהמפתח תקין ושיש הרשאה לשימוש ב-Gemini API.');
  if(response.status===429){
   const e=new Error('הגעת למגבלת הבקשות של Gemini. נסה שוב מאוחר יותר.');e.rateLimited=true;
   const rd=(data?.error?.details||[]).find(d=>String(d['@type']||'').includes('RetryInfo'))?.retryDelay;
   const sec=parseFloat(rd);if(sec>0)e.retryAfterMs=Math.round(sec*1000);
   throw e;
  }
  throw new Error(`שגיאת Gemini: ${msg}`);
 }
 const text=(data.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('\n').trim();
 if(!text)throw new Error('Gemini לא החזיר תשובה. נסה לנסח מחדש.');
 return text;
}
function extractJson(text){
 const cleaned=text.replace(/```(?:json)?/gi,'').replace(/```/g,'').trim();
 const start=cleaned.indexOf('{'),end=cleaned.lastIndexOf('}');
 if(start<0||end<=start)throw new Error('תשובת הזיהוי לא הייתה במבנה צפוי.');
 const body=cleaned.slice(start,end+1);
 try{return JSON.parse(body)}
 catch(e){ // Gemini לפעמים מחזיר תווי בקרה (ירידת שורה) בתוך מחרוזת
  return JSON.parse(body.replace(/[\u0000-\u001f]+/g,' '));
 }
}

// ---------- בניית טיול עם AI ----------
const placeHasContent=p=>!!(p&&((p.name||'').trim()||(p.searchText||'').trim()||(p.address||'').trim()||(p.town||'').trim()||(p.notes||'').trim()||(p.attachments||[]).length));
function dayHasContent(d){return !!((d.places||[]).some(placeHasContent)||(d.anchor||'').trim()||(d.endAnchor||'').trim()||(d.attachments||[]).length)}
function toggleAiBuilder(force){
 const box=$('aiBuilder'),btn=$('aiBuildToggle');const open=force??box.hidden;
 box.hidden=!open;btn.setAttribute('aria-expanded',String(open));
 if(open){
  $('aiFromFileNote').hidden=!draftTripObj.fromFile;
  if(!$('aiDest').value.trim())$('aiDest').value=$('tripName').value.trim();
  const existing=draftDays.some(dayHasContent);$('aiModeRow').hidden=!existing;syncBuilderMode();
  $('aiReorgRow').hidden=draftDays.filter(dayHasContent).length<2;
 }
}
// שם בעברית + שם באנגלית (או בשפה המקומית) בסוגריים, כדי שחיפוש בגוגל יגיע למקום ולאתר שלו
// חיפוש אתר רשמי ב-Wikidata (נתונים אמיתיים שנשמרו ע״י אנשים; זמין למקומות מוכרים בלבד)
async function wikidataSite(place){
 const full=String(place.name||place.searchText||'').trim();
 const m=full.match(/\(([^)]+)\)\s*$/);
 const en=m&&/[A-Za-z]/.test(m[1])?m[1].trim():'';
 const he=full.replace(/\([^)]*\)\s*$/,'').trim();
 const tries=[];if(en)tries.push([en,'en']);if(he)tries.push([he,'he']);
 const api=(q)=>fetch('https://www.wikidata.org/w/api.php?origin=*&format=json&'+q).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()});
 for(const [term,lang] of tries){
  const found=await api(`action=wbsearchentities&type=item&limit=5&language=${lang}&uselang=${lang}&search=${encodeURIComponent(term)}`);
  const ids=(found.search||[]).map(x=>x.id);if(!ids.length)continue;
  const ents=await api(`action=wbgetentities&props=claims&ids=${ids.join('|')}`);
  for(const id of ids){
   const c=ents.entities?.[id]?.claims?.P856;
   const url=c&&c[0]?.mainsnak?.datavalue?.value;
   if(safeHttp(url))return safeHttp(url);
  }
 }
 return '';
}
const FOREIGN_RE=/[^\u0590-\u05FF\u0000-\u024F\u2000-\u206F\s]/; // אותיות מכתבים אחרים (קירילית, ערבית, קוריאנית וכו') = תקלת יצירה
const nrmK=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
// שם באנגלית שמכיל גם את העיר והמדינה ("Fairy Stream, Mui Ne, Vietnam"): משאירים רק את שם המקום
function stripLoc(name,town){
 const parts=String(name||'').split(',').map(t=>t.trim()).filter(Boolean);if(parts.length<2)return String(name||'').trim();
 const t=nrmK(town);const keep=[parts[0]];
 for(const q of parts.slice(1)){const k=nrmK(q);if(k&&(t.includes(k)||/^(vietnam|cyprus|poland|japan|thailand|italy|greece|spain|france|portugal|croatia|israel|turkey|germany|usa|uk)$/.test(k)))continue;keep.push(q)}
 return keep.join(', ');
}
// מילים עם אותיות מכתב זר (ערבית/קירילית) בתיאור = תקלת יצירה: מסירים אותן
function cleanNote(t){return String(t||'').split(/\s+/).filter(w=>!FOREIGN_RE.test(w)).join(' ').replace(/\s+([,.;:])/g,'$1').trim()}
function composeName(x){
 let he=String(x.name).trim();let en=String(x.nameEn||'').trim();
 en=stripLoc(en,x.town);if(!/[\u0590-\u05FF]/.test(he))he=stripLoc(he,x.town);
 if(FOREIGN_RE.test(he)&&en&&!FOREIGN_RE.test(en))he=en; // שם עברי משובש: משתמשים רק באנגלית
 return en&&en.toLowerCase()!==he.toLowerCase()&&!he.includes(en)?`${he} (${en})`:he;
}
const visitOk=v=>{const n=Number(v);return n>=10&&n<=720};
const fmtVisit=m=>{m=Math.round(Number(m));if(!(m>0))return '';return m<60?`${m} ד'`:`${Math.floor(m/60)}:${String(m%60).padStart(2,'0')} ש'`};
function cleanAiDay(d,max){
 const places=(Array.isArray(d.places)?d.places:[]).filter(x=>x&&String(x.name||'').trim()&&!AIRPORT_RE.test(`${x.name} ${x.nameEn||''}`)).slice(0,max).map(x=>normalizePlace({name:composeName(x),town:String(x.town||'').trim(),notes:cleanNote(x.notes),searchText:String(x.name).trim(),detailsVisible:true,coords:parseCoords(x.lat,x.lng,'ai'),accessHint:String(x.access||'').trim(),...(visitOk(x.visitMin)?{visitMinutes:Math.round(Number(x.visitMin))}:{})}));
 const sleepAt=String(d.sleepAt||d.anchor||'').trim();
 const placesA=applyAccessHints(places);
 const startFrom=String(d.startFrom||'').trim();
 const endAt=String(d.endAt||'').trim();
 const transfer=String(d.transfer||'').trim();
 return {places:placesA,startFrom,sleepAt,endAt,transfer};
}
// הגבלת קצב לתהליכי הבנייה: ל-Flash Lite בחשבון חינמי יש כ-15 בקשות לדקה, ולכן ריווח של ~4.3 שניות בין בקשות.
let lastGeminiAt=0;
const AI_MIN_GAP=Number(localStorage.getItem('travelJournalAiGapMs'))||4300;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function geminiPaced(prompt,opts={}){
 const wait=lastGeminiAt+AI_MIN_GAP-Date.now();if(wait>0)await sleep(wait);
 for(let attempt=0;;attempt++){
  lastGeminiAt=Date.now();
  try{return await gemini(prompt,opts)}
  catch(err){
   if(err.rateLimited&&attempt===0){
    const ms=Math.min(err.retryAfterMs?err.retryAfterMs+1000:30000,65000);
    const el=$('aiBuildStatus'),prev=el.textContent;
    el.textContent=`הגעת למכסת הדקה של Gemini – ממתין ${Math.round(ms/1000)} שניות וממשיך…`;
    await sleep(ms);el.textContent=prev;continue;
   }
   throw err;
  }
 }
}
async function requestAiDays({dest,prefs,total,from,to,min,max,used,lastSleep,priorSummary,plan}){
 const count=to-from+1;
 const prompt=`אתה מתכנן טיולים מנוסה. בנה מסלול טיול עבור: "${dest}".${prefs?`\nהעדפות המטייל: ${prefs}.`:''}
הטיול כולו הוא ${total} ימים. כעת בנה את ימים ${from} עד ${to} (${count} ${count===1?'יום':'ימים'}).${lastSleep?` הלילה שלפני יום ${from} ישנו ב: ${lastSleep}; המשך את המסלול משם באופן הגיוני.`:''}${priorSummary?`\nהטיול כבר כולל ימים קודמים (אל תחזור עליהם): \n${priorSummary}\nבנה את ימים ${from}–${to} כהמשך ישיר שלהם.`:''}${plan?`\nתוכנית האזורים שנקבעה לטיול (עקוב אחריה):\n${plan}`:''}${used.length?`\nיעדים שכבר הופיעו ואין לחזור עליהם (גם לא בשם אחר): ${used.slice(-150).join(', ')}.`:''}
לכל יום: בין ${min} ל-${max} יעדים (אתרים, שכונות, חופים, שווקים או מסעדות מוכרים), בסדר ביקור הגיוני וקרובים גיאוגרפית זה לזה כדי למזער נסיעות.
לינה: בטיול עירוני (עיר אחת) יש מקום לינה אחד לכל הטיול. בטיול אזורי (כמה ערים או אזורים) החלף אזור לינה רק כשיש הגיון גיאוגרפי ולא בכל יום; ביום מעבר בחר יעדים שנמצאים בדרך אל אזור הלינה החדש. לכל יום ציין startFrom (איפה ישנו בלילה הקודם) ו-sleepAt (איפה ישנים בלילה של אותו יום), כעיר או אזור.
יום מעבר: אם startFrom רחוק מ-sleepAt (מעל כ-3 שעות נסיעה או טיסה), זה יום מעבר: בחר בו 1–2 יעדים בלבד, ובשדה transfer כתוב משפט קצר עם אמצעי המעבר והזמן המשוער (למשל "טיסה האנוי–דה נאנג"; בלי זמן, כי הזמנים מחושבים בנפרד). ביום רגיל השאר transfer ריק.
עוגנים (startFrom, sleepAt, endAt): כתוב כל אחד בפורמט "שם בעברית (English name, Country)", למשל "הא זיאנג (Ha Giang, Vietnam)", כדי שגוגל מפות ימצא אותו (שם מלא באנגלית ולא קיצור או קוד; לשדה תעופה: "Noi Bai International Airport, Hanoi, Vietnam"). עוגן חייב להיות מקום או עיר אמיתיים שאפשר לחפש במפה, לא תיאור כמו "על הספינה" (בשייט לינה השתמש בשם המפרץ או הנמל).
יעדים: רק מקומות מסוימים וקיימים בשמם (אתר, חוף, שוק, מקדש, מוזיאון, נקודת תצפית).${$('aiFood').checked?' מסעדות ובתי קפה רק אם הם מפורסמים מאוד בשם.':' אל תציע מסעדות, בתי קפה, ברים או מקומות אוכל כלל.'} אל תציע עסקים כלליים ("מסעדת פירות ים מקומית", "שוק מקומי", "מפעל") ואל תציע אזורים רחבים כיעד.
נקודות גישה: אם היעד הוא תכונה טבעית או אזור (נהר, אגם, מפרץ, עמק, מעבר הרים, הר, כפר, רובע) או שמגיעים אליו רק בשייט או ברכבל, מלא בשדה access נקודת גישה מוגדרת וקיימת במפה בפורמט "סוג|שם באנגלית", כשהסוג הוא אחד מ: pier (מזח או נקודת יציאה לשייט), cablecar (תחנת רכבל תחתונה), parking, viewpoint, entrance. למשל "pier|Bai Chay Tourist Wharf, Ha Long" או "cablecar|Sapa Cable Car Station". אם היעד עצמו נקודה ברורה במפה השאר access ריק. אל תמציא נקודות גישה. בשדות lat ו-lng כתוב קואורדינטות עשרוניות משוערות של היעד.
נסיעות: אל תתכנן ליום אחד יותר מכ-6 שעות נסיעה בסך הכול; ביום מעבר ארוך השאר יעד אחד או שניים בלבד.
שמות: בשדה name כתוב שם בעברית רק אם יש שם עברי מקובל או שאתה בטוח בתעתיק; אחרת כתוב בו את השם באנגלית. בשדה nameEn תמיד השם המלא באנגלית או בשפה המקומית (לא קיצור או קוד, למשל "Noi Bai International Airport" ולא "HAN").
אם המטייל ציין מלון או מקום לינה ספציפי, השתמש בשמו המדויק ב-startFrom/sleepAt. נקודות ההתחלה והסיום, שדה התעופה והמלון הם עוגנים ואסור שיופיעו ברשימת places.
אם המטייל ביקש נקודת התחלה או סיום מיוחדת (למשל שדה תעופה ביום הראשון או האחרון), ציין אותה: ביום הראשון ב-startFrom, וביום האחרון בשדה endAt (למשל "שדה התעופה בפאפוס"). בשאר הימים השאר endAt ריק.
החזר JSON בלבד, ללא Markdown, בדיוק במבנה: {"days":[{"startFrom":"עיר או אזור","sleepAt":"עיר או אזור","endAt":"","transfer":"","places":[{"name":"שם היעד בעברית","nameEn":"השם הרשמי באנגלית או בשפה המקומית (לצורך חיפוש באינטרנט)","town":"אזור, מחוז ומדינה באנגלית, למשל Ha Long Bay, Quang Ninh, Vietnam","notes":"משפט קצר: למה כדאי ומה לעשות שם","visitMin":90,"lat":0.0,"lng":0.0,"access":""}]}]}
החזר בדיוק ${count} ימים. השתמש בשמות של מקומות אמיתיים ומוכרים בלבד, בעברית. אל תמציא מקומות או כתובות.`;
 let lastErr;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const raw=await geminiPaced(prompt,{maxTokens:8192,temperature:0.5});
   const obj=extractJson(raw);
   if(!Array.isArray(obj.days)||!obj.days.length)throw new Error('התשובה לא כללה ימים');
   return obj.days;
  }catch(err){lastErr=err;if(/מפתח Gemini|מגבלת הבקשות|דחה את הבקשה/.test(err.message||''))throw err}
 }
 throw lastErr||new Error('לא התקבלה הצעה');
}
const isFatalAi=err=>/מפתח Gemini|מגבלת הבקשות|דחה את הבקשה/.test(err?.message||'');
// מסדר יעדים לפי אזורים ו/או מוסיף המלצות תחבורה ליום אחד (ללא חלונות אישור).
// תחילה קריאה אחת לשניהם; אם התשובה לא תקינה, ניסיון נפרד לכל חלק. מחזיר מה הצליח.
function parseOrder(o,n){
 if(!Array.isArray(o)||o.length!==n)return null;
 const nums=o.map(Number);if(nums.some(x=>!Number.isInteger(x))||new Set(nums).size!==n)return null;
 if(nums.every(x=>x>=1&&x<=n))return nums.map(x=>x-1); // מספור מ-1 (כפי שמוצג ל-Gemini)
 if(nums.every(x=>x>=0&&x<n))return nums;
 return null;
}
async function askArrange(day,wantOrder,wantModes){
 const places=day.places||[];
 const anchor=(day.anchor||'').trim(),endAnchor=(day.endAnchor||'').trim();
 const segCount=places.length-1+(anchor?1:0)+(endAnchor?1:0);
 const n=places.length;
 const info=places.map((p,i)=>({"מספר":i+1,name:p.name||p.searchText||'ללא שם',town:p.town||'',address:p.address||''}));
 const keys=[];if(wantOrder)keys.push(`"orderedIndices":[${n} מספרים מתוך השדה "מספר", כל אחד פעם אחת]`);if(wantModes)keys.push('"modes":["walking","transit","driving"],"km":[ק\"מ לכל מקטע],"road":["city"/"intercity"/"mountain" לכל מקטע],"minutes":[דקות משוערות לכל מקטע]');
 const prompt=`אתה מתכנן טיול.${anchor?` נקודת התחלה קבועה של היום: "${anchor}".`:''}${endAnchor?` נקודת סיום קבועה של היום: "${endAnchor}".`:''} נקודות הקצה אינן חלק מרשימת נקודות העניין ואסור לשנות אותן. אין לך כלי מפות או נתוני זמן אמת; אל תמציא מרחקים או זמני נסיעה.
${wantOrder?'סדר את נקודות העניין בסדר ביקור הגיוני וקרוב גיאוגרפית, כך שהמסלול מתקדם מנקודת ההתחלה אל נקודת הסיום לאורך הדרך, בלי לחזור אחורה. החזר את המספרים (מהשדה "מספר") בסדר החדש, כל מספר פעם אחת בלבד.\n':''}${wantModes?`${wantOrder?'לפי הסדר החדש, ':'לפי הסדר הנתון, '}המלץ על אמצעי תחבורה אחד לכל מקטע ברצף${anchor?' (מנקודת ההתחלה אל התחנה הראשונה, ':' ('}בין כל שתי תחנות עוקבות${endAnchor?', ומהתחנה האחרונה אל נקודת הסיום':''}). יש בדיוק ${segCount} מקטעים; modes מכיל בדיוק ${segCount} ערכים מתוך walking, transit, driving, boat, flight. ערך "boat" (שייט או מעבורת) רק כשהמים הם הדרך עצמה, למשל מעבר לאי, שייט במפרץ או מעבורת; אם אפשר להגיע ברכב או ברגל – אל תבחר boat. ערך "flight" (טיסה) רק למעבר בין ערים רחוקות מאוד, כשטיסה היא הדרך הסבירה (מעל כ-6 שעות נסיעה). זו המלצה כללית.\n`:''}החזר JSON בלבד, ללא Markdown: {${keys.join(',')}}
נקודות העניין:
${JSON.stringify(info)}`;
 let lastErr;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const obj=extractJson(await geminiPaced(prompt+(attempt?'\nהקפד על מבנה תקין ועל מספר הערכים המדויק.':''),{maxTokens:4096,temperature:0.2}));
   const out={};
   if(wantOrder){out.order=parseOrder(obj.orderedIndices,n);if(!out.order)throw new Error('סדר לא תקין')}
   if(wantModes){const m=extractTransportModes(obj);if(m.length!==segCount||!m.every(Boolean))throw new Error('המלצות תחבורה לא תקינות');out.modes=m;out.minutes=extractMinutes(obj,segCount,m)}
   return out;
  }catch(err){lastErr=err;if(isFatalAi(err))throw err}
 }
 throw lastErr||new Error('תשובה לא תקינה');
}
function applyModes(day,modes,minutes){
 const oldRec=day.segmentRecommendations||{},oldMin=day.segmentMinutes||{},oldUser=day.segmentUserModes||{};
 const anchor=(day.anchor||'').trim(),endAnchor=(day.endAnchor||'').trim();
 const ids=[...(anchor?['anchor']:[]),...day.places.map(p=>p.id),...(endAnchor?['endAnchor']:[])];
 const rec={};for(let k=0;k<ids.length-1;k++)rec[`${ids[k]}__${ids[k+1]}`]=modes[k];
 const mins={};if(minutes)for(let k=0;k<ids.length-1;k++)mins[`${ids[k]}__${ids[k+1]}`]=minutes[k];
 const user={};for(const k of Object.keys(oldUser))if(k in rec&&oldRec[k]){rec[k]=oldRec[k];if(oldMin[k]>0)mins[k]=oldMin[k];else delete mins[k];user[k]=true} // בחירה ידנית של המשתמש נשמרת
 forceAccessModes(day,rec,mins);
 day.segmentRecommendations=rec;day.segmentMinutes=mins;day.segmentUserModes=user;day.segmentModes={};
}
async function aiArrangeDay(day,{reorder,transport}){
 const places=day.places||[];const res={order:false,modes:false,wantOrder:false,wantModes:false};
 if(!places.length)return res;
 const anchor=(day.anchor||'').trim(),endAnchor=(day.endAnchor||'').trim();
 const segCount=places.length-1+(anchor?1:0)+(endAnchor?1:0);
 res.wantOrder=reorder&&places.length>1;res.wantModes=transport&&segCount>=1;
 if(!res.wantOrder&&!res.wantModes)return res;
 const original=places.slice();
 try{ // קריאה משולבת
  const o=await askArrange(day,res.wantOrder,res.wantModes);
  if(o.order)day.places=o.order.map(i=>original[i]);
  if(o.modes)applyModes(day,o.modes,o.minutes);
  res.order=res.wantOrder;res.modes=res.wantModes;return res;
 }catch(err){if(isFatalAi(err))throw err;res.reason=err.message}
 // ניסיון נפרד לכל חלק
 if(res.wantOrder){
  try{const o=await askArrange(day,true,false);day.places=o.order.map(i=>original[i]);res.order=true}
  catch(err){if(isFatalAi(err))throw err;res.reason=err.message}
 }
 if(res.wantModes){
  try{const o=await askArrange(day,false,true);applyModes(day,o.modes,o.minutes);res.modes=true}
  catch(err){if(isFatalAi(err))throw err;res.reason=err.message}
 }
 return res;
}
function refreshIfVisible(day){const idx=draftDays.indexOf(day);if(openDayIdx===null||openDayIdx===idx)renderDays();scheduleAutoSave(0)}
async function arrangeDays(days,opts,status){
 const r={orderDone:0,modesDone:0,failedDays:0,error:'',reason:'',orderNeeded:days.filter(d=>(d.places||[]).length>1).length};const retry=[];
 for(let i=0;i<days.length;i++){
  status.textContent=`${opts.reorder?'מסדר לפי אזורים':''}${opts.reorder&&opts.transport?' ומוסיף ':''}${opts.transport?'המלצות תחבורה':''}: יום ${i+1} מתוך ${days.length}…`;
  try{
   if((days[i].places||[]).some(x=>!String(x.address||'').trim()&&!String(x.town||'').trim())){ // מקום בלי מיקום מטעה את הסידור והזמנים
    status.textContent=`משלים כתובות חסרות ליום ${i+1}…`;
    try{await enrichDays([days[i]],$('aiDest').value.trim()||$('tripName').value.trim()||'הטיול',status)}catch{}
   }
   const x=await aiArrangeDay(days[i],opts);
   if(x.order)r.orderDone++;if(x.modes)r.modesDone++;
   if(x.order||x.modes)refreshIfVisible(days[i]);
   if((x.wantOrder&&!x.order)||(x.wantModes&&!x.modes)){retry.push({i,needOrder:x.wantOrder&&!x.order,needModes:x.wantModes&&!x.modes,reason:x.reason})}
  }catch(err){r.error=String(err.message).slice(0,80);return r}
 }
 for(const t of retry){ // ניסיון חוזר אחד לימים שנכשלו
  status.textContent=`מנסה שוב את יום ${t.i+1}…`;
  try{
   const x=await aiArrangeDay(days[t.i],{reorder:t.needOrder,transport:t.needModes});
   if(x.order){r.orderDone++}if(x.modes){r.modesDone++}
   if(x.order||x.modes)refreshIfVisible(days[t.i]);
   if((x.wantOrder&&!x.order)||(x.wantModes&&!x.modes)){r.failedDays++;r.reason=x.reason||t.reason||r.reason}
  }catch(err){r.error=String(err.message).slice(0,80);return r}
 }
 if(opts.transport&&!r.error){for(let i=0;i<days.length;i++){ // טיסה שנבחרה כאמצעי: פירוק אוטומטי לשדות תעופה ונסיעות
  if(!flightSegmentsNeedingSplit(days[i]).length)continue;
  status.textContent=`מפרק מקטעי טיסה ליום ${i+1}…`;
  try{if(await autoSplitFlights(days[i]))refreshIfVisible(days[i])}catch{}
 }}
 return r;
}
let aiBarTimer=null;
function aiBar(on){
 const bar=$('aiProgressBar');if(!bar)return;
 clearInterval(aiBarTimer);
 if(!on){bar.hidden=true;return}
 const t0=Date.now(),src=$('aiBuildStatus');bar.hidden=false;
 const upd=()=>{const sec=Math.round((Date.now()-t0)/1000);bar.textContent=`⏳ ${src.textContent||'Gemini עובד…'} (${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')})`};
 upd();aiBarTimer=setInterval(upd,500);
}
const FOOD_RE=/restaurant|cafe|café|coffee|bistro|eatery|diner|bakery|pizzeria|buffet|steakhouse|seafood|quán|nhà hàng|cơm|phở|מסעד|בית קפה|קפה|פיצה|פיצרי|מאפיי|בופה|דגים/i;
const isFoodPlace=p=>FOOD_RE.test(`${p.name||''} ${p.nameEn||''}`);
const placeKey=n=>{const t=String(n||'');const m=t.match(/\(([^)]*[A-Za-z][^)]*)\)\s*$/);return (m?m[1]:t).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')};
// "לימוד" הטיול: תוכנית אזורים לכל הימים לפני בניית הפרטים, כדי שהאצוות יתחברו בהגיון ולא יחזרו על עצמן
async function planAiTrip({dest,prefs,from,to,priorSummary,lastSleep}){
 const prompt=`אתה מתכנן טיולים מנוסה. טיול: "${dest}".${prefs?` העדפות: ${prefs}.`:''}${priorSummary?`\nימים קודמים שכבר נבנו:\n${priorSummary}\nהמשך מהם.`:''}${lastSleep?` הלילה שלפני יום ${from} ישנו ב: ${lastSleep}.`:''}
תכנן מסלול גיאוגרפי הגיוני (בלי חזרות ובלי קפיצות הלוך וחזור) לימים ${from} עד ${to}: לכל יום ציין את האזור או העיר המרכזיים ואת מקום הלינה בלילה. אם המטייל קבע מלונות או מקומות לינה, ציין אותם בשמם המדויק כ-sleepAt בלילות המתאימים.
החזר JSON בלבד: {"plan":[{"day":${from},"area":"אזור","sleepAt":"עיר או אזור"}]} עם בדיוק ${to-from+1} פריטים.`;
 try{
  const obj=extractJson(await geminiPaced(prompt,{maxTokens:2048,temperature:0.3}));
  if(!Array.isArray(obj.plan))return '';
  return obj.plan.slice(0,to-from+1).map((x,i)=>`יום ${from+i}: אזור ${String(x.area||'').trim()}, לינה ב${String(x.sleepAt||'').trim()}`).join('\n');
 }catch(err){if(isFatalAi(err))throw err;return ''}
}
async function buildTripWithAI(){
 const go=$('aiBuildGo'),status=$('aiBuildStatus');
 const savedReq=draftDays.some(dayHasContent)&&$('aiMode').value!=='replace'?liveRequest():null; // הבקשה המקורית נשמרת ומשמשת אוטומטית בהוספה
 const fromForm=!draftDays.some(dayHasContent)||$('aiMode').value==='replace';const bv=fromForm?tripBrief():null;
 if(fromForm&&!(bv.dest||'').trim()){toast('מלא קודם את בקשת הטיול (יעד ומספר ימים)');openBriefForm('trip');return}
 if(fromForm)$('aiDest').value=bv.dest.trim(); // שאר הפונקציות קוראות את היעד משדה זה
 const typedDest=fromForm?bv.dest.trim():$('aiDest').value.trim();
 const dest=savedReq?.dest||typedDest;
 const total=Math.round(Number(fromForm?bv.days:$('aiDays').value));
 let [min,max]=perDayRange(fromForm?bv:null);
 if(!dest){toast('כתוב יעד או תיאור לטיול');if(!fromForm)$('aiDest').focus();return}
 if(!(total>=1&&total<=30)){toast(fromForm?'הגדר בטופס מספר ימים בין 1 ל-30':'מספר הימים חייב להיות בין 1 ל-30');if(fromForm)openBriefForm('trip');return}
 if(!(min>=1&&max>=1)){toast('הגדר מספר יעדים ליום');return}
 if(min>max)[min,max]=[max,min];
 readInputs();
 const typedPrefs=fromForm?'':$('aiPrefs').value.trim(),sameEnd=$('aiReturn').checked;
 const extraReq=savedReq&&typedDest&&typedDest!==savedReq.dest?`בקשת ההוספה הנוכחית: ${typedDest}`:'';
 const startPt=fromForm?(bv.startPoint||'').trim():$('aiStartPoint').value.trim(),endPt=fromForm?(bv.endPoint||'').trim():$('aiEndPoint').value.trim(),lodg=fromForm?(bv.lodgings||[]).map(x=>({name:x.name,nights:Math.round(Number(x.nights))||0})):readLodgings();
 const pointsText=[(!savedReq&&startPt)?`נקודת ההתחלה של היום הראשון (startFrom): ${startPt}.`:'',endPt?`נקודת הסיום של היום האחרון (endAt): ${endPt}.`:'',lodg.length?`מקומות לינה שהמטייל קבע: ${lodgText(lodg)}. השתמש בשמם המדויק בשדות startFrom ו-sleepAt של הלילות שבהם ישנים שם, בפורמט "שם (English name, City, Country)" ולא רק בשם העיר, שלב את האזורים שלהם בתוכנית בסדר גיאוגרפי הגיוני ואל תשמיט אף אחד מהם. מספר הלילות לפי מה שצוין; אם לא צוין, החלט בעצמך.`:''].filter(Boolean).join(' ');
 const briefText=savedReq?(savedReq.brief||''):briefGeminiText(tripBrief());
 const prefs=[savedReq?.prefs,extraReq,typedPrefs,pointsText,briefText].filter(Boolean).join('; ');
 const sleepOf=d=>{const e=(d.endAnchor||'').trim();return (e&&!AIRPORT_RE.test(e))?e:((d.sleepAt||'').trim()||(d.anchor||'').trim()||e)};
 const existing=draftDays.some(dayHasContent);const replace=existing&&$('aiMode').value==='replace';
 if(replace&&!confirm('להחליף את כל הימים הקיימים בטיול? המקומות, העוגנים והקבצים המצורפים של הימים הקיימים יימחקו.'))return;
 const prior=replace?[]:draftDays.filter(dayHasContent);const off=prior.length;
 const priorSummary=prior.map((d,i)=>`יום ${i+1}: לינה ב${sleepOf(d)||'לא צוין'}; ${(d.places||[]).map(x=>x.name||x.searchText).filter(Boolean).slice(0,6).join(', ')}`).join('\n');
 const priorSleep=prior.length?sleepOf(prior[prior.length-1]):'';
 const airportEnd=prior.length&&AIRPORT_RE.test(String(prior[prior.length-1].endAnchor||''))?String(prior[prior.length-1].endAnchor).trim():''; // יוסר זמנית ויוחזר בסוף הארגון הכולל
 go.disabled=true;aiBar(true);const result=[];const used=[];prior.forEach(d=>(d.places||[]).forEach(x=>{if(x.name)used.push(x.name)}));
 const usedKeys=new Set(used.map(placeKey));let failed=null,plan='';const BATCH=5;
 try{
  for(let from=1;from<=total;from+=BATCH){
   const to=Math.min(total,from+BATCH-1);
   if(from===1&&total>=3){status.textContent='Gemini לומד את הטיול ומתכנן אזורים…';plan=await planAiTrip({dest,prefs,from:off+1,to:off+total,priorSummary,lastSleep:priorSleep})}
   const need=to-from+1;let got=0,tries=0;
   while(got<need&&tries<4){ // אם המודל החזיר פחות ימים משביקשנו, מבקשים את החסרים
    tries++;
    status.textContent=`Gemini בונה ימים ${from+got}–${to} מתוך ${total}${tries>1?' (משלים ימים חסרים)':''}…`;
    const days=await requestAiDays({dest,prefs,total:off+total,from:off+from+got,to:off+to,min,max,used,lastSleep:result.length?result[result.length-1].sleepAt:priorSleep,priorSummary,plan});
    const use=days.slice(0,need-got);got+=use.length;
    use.forEach(d=>{const c=cleanAiDay(d,max);
     c.places=c.places.filter(p=>{if(p.accessStop)return true;const k=placeKey(p.name);if(k&&usedKeys.has(k))return false;usedKeys.add(k);return true});
     if(c.places.length||c.sleepAt||c.startFrom){result.push(c);c.places.forEach(p=>{if(!p.accessStop)used.push(p.name)})}});
   }
  }
 }catch(err){failed=err}
 if(!failed&&result.length<total)failed=new Error(`Gemini לא החזיר את כל הימים. אפשר להוסיף את החסרים במצב "הוסף לטיול הקיים"`);
 go.disabled=false;
 if(!result.length){aiBar(false);status.textContent=failed?failed.message:'לא התקבלה הצעה. נסה שוב.';toast(status.textContent);return}
 // לינה: נקודת ההתחלה של כל יום היא הלינה של הלילה הקודם; נקודת הסיום (אם נבחרה) היא הלינה של אותו ערב.
 result.forEach((c,i)=>{c.anchor=i===0?(priorSleep||c.startFrom||c.sleepAt):(result[i-1].sleepAt||c.startFrom||c.sleepAt);c.endAnchor=c.endAt?c.endAt:(sameEnd?(c.sleepAt||c.anchor):'')});
 const nrm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const sameAs=(a,b)=>{a=nrm(a);b=nrm(b);return a.length>=4&&b.length>=4&&(a.includes(b)||b.includes(a))};
 const airportRe=/(נמל תעופה|נמל התעופה|שדה תעופה|שדה התעופה|airport)/i;
 if(!$('aiFood').checked)result.forEach(c=>{c.places=c.places.filter(p=>!isFoodPlace(p))});
 result.forEach(c=>{c.places=c.places.filter(p=>{const n=p.name||'';
  if(p.accessStop)return true;
  if([c.anchor,c.endAnchor,c.sleepAt,c.startFrom].some(a=>a&&sameAs(n,a)))return false;
  if(airportRe.test(n)&&[c.anchor,c.endAnchor].some(a=>a&&airportRe.test(a)))return false;
  return true})});
 readInputs();
 if(replace){draftDays.forEach(deleteDayFiles);draftDays=[]}
 else{
  while(draftDays.length&&!dayHasContent(draftDays[draftDays.length-1]))draftDays.pop();
 }
 const newDays=result.map(c=>({id:uid(),date:'',anchor:c.anchor,endAnchor:c.endAnchor,collapsed:true,routeCollapsed:true,transportModes:{walking:true,driving:true,transit:true},publicTransit:true,segmentModes:{},segmentRecommendations:{},segmentMinutes:{},segmentManualMinutes:{},segmentUserModes:{},sleepAt:c.sleepAt||'',transferNote:c.transfer||'',attachments:[],places:c.places}));
 newDays.forEach(d=>forceAccessModes(d,d.segmentRecommendations,d.segmentMinutes));
 if(airportEnd&&!replace&&draftDays.length){ // מסירים את שדה התעופה מסוף היום הקודם; הארגון הכולל יחזיר אותו בסוף הטיול
  const lp=draftDays[draftDays.length-1];const sl=sleepOf(lp);lp.endAnchor=sl;lp.sleepAt=sl;
  for(const k of ['segmentRecommendations','segmentMinutes','segmentManualMinutes','segmentUserModes'])for(const key of Object.keys(lp[k]||{}))if(key.endsWith('__endAnchor'))delete lp[k][key];
 }
 newDays.forEach(d=>draftDays.push(d));
 if(!prior.length||!draftTripObj.aiRequest)draftTripObj.aiRequest={dest:typedDest||dest,prefs:typedPrefs,brief:briefText,startPoint:startPt,endPoint:endPt,lodgings:lodg};
 else{const rq=draftTripObj.aiRequest;if(endPt)rq.endPoint=endPt;if(lodg.length)rq.lodgings=[...(rq.lodgings||[]),...lodg]}
 if(!prior.length&&startPt&&newDays.length)newDays[0].anchor=startPt; // נקודת התחלה שהוגדרה נכנסת בדיוק כפי שנכתבה
 if(endPt&&newDays.length)newDays[newDays.length-1].endAnchor=endPt;
 if(!$('tripName').value.trim())$('tripName').value=dest;
 {const stamp=new Date().toLocaleDateString('he-IL');
  const lines=[`✨ בקשת AI (${stamp})`,`יעד/תיאור: ${dest}`,`ימים: ${total} · יעדים ביום: ${min}–${max}`];
  if(prefs)lines.push(`העדפות: ${prefs}`);
  if(sameEnd)lines.push('נקודת סיום לכל יום: הלינה של אותו ערב');
  const nt=$('tripNotes');nt.value=(nt.value.trim()?nt.value.trim()+'\n\n':'')+lines.join('\n');
  $('tripDetailsFields').hidden=false;$('tripDetailsToggle').textContent='− הסתר פרטי הטיול';$('tripDetailsToggle').setAttribute('aria-expanded','true');}
 openDayIdx=null;applyDates();renderDays();scheduleAutoSave(0);
 const placesCount=result.reduce((n,d)=>n+d.places.length,0);
 const baseMsg=failed?`נוצרו ${result.length} מתוך ${total} ימים (${placesCount} יעדים) – ${failed.message}`:`נוצרו ${result.length} ימים ו-${placesCount} יעדים. בדוק את ההצעה ועדכן לפי הצורך.`;
 status.textContent=baseMsg;
 toast(failed?'נוצר רק חלק מהטיול – ראה הודעה בפאנל':(($('aiEnrich').checked||$('aiReorder').checked||$('aiTransport').checked)?'הימים נוצרו. ממשיך להשלים כתובות, סדר והמלצות – ההתקדמות מוצגת בתחתית המסך':'הטיול נבנה. בדוק את ההצעה'));
 const notes=[];let stopped=false;let reorgOk=false;
 if(prior.length&&!replace&&newDays.length){ // הוספה לטיול קיים: ארגון כולל של כל הטיול, ואז שחזור נקודת הסיום
  go.disabled=true;
  const rr=await reorganizeTrip({auto:true,restoreEnd:endPt||airportEnd});reorgOk=rr.ok;notes.push(rr.msg);
 }
 if(!reorgOk&&$('aiEnrich').checked){
  go.disabled=true;
  const r=await enrichDays(newDays,dest,status);
  if(r.error){stopped=true;notes.push(`השלמת כתובות ואתרים הופסקה (${r.error})`)}else notes.push(`הושלמו כתובות ל-${r.filled} יעדים${r.skipped?` (ב-${r.skipped} ימים Gemini לא החזיר תשובה תקינה – אפשר להשלים אותם עם „השלם כתובות חסרות”)`:''}`);
 }
 const wantReorder=$('aiReorder').checked,wantTransport=$('aiTransport').checked;
 let needAttention=stopped;
 if(!reorgOk&&(wantReorder||wantTransport)){
  go.disabled=true;
  const r=await arrangeDays(newDays,{reorder:wantReorder,transport:wantTransport},status);
  const parts=[];
  if(wantReorder)parts.push(`סדר לפי אזורים: ${r.orderDone}/${r.orderNeeded} ימים${r.orderNeeded<newDays.length?` (בשאר אין מה לסדר)`:''}`);
  if(wantTransport)parts.push(`המלצות תחבורה: ${r.modesDone}/${newDays.length} ימים`);
  notes.push(parts.join(' · ')+(r.error?` · הופסק (${r.error})`:''));
  if(r.error||r.failedDays){needAttention=true;notes.push(r.failedDays?`ב-${r.failedDays} ימים Gemini לא החזיר תשובה תקינה${r.reason?` (${r.reason})`:''} – אפשר להפעיל ידנית בכל יום עם „הצע סדר לפי אזורים” או „המלץ על תחבורה לכל מקטע”`:''); }
 }
 if(airportEnd&&!reorgOk){const last=draftDays.filter(dayHasContent).at(-1);if(last&&!AIRPORT_RE.test(last.endAnchor||'')){last.endAnchor=airportEnd;renderDays();scheduleAutoSave(0)}}
 go.disabled=false;aiBar(false);
 const finalMsg=baseMsg+(notes.filter(Boolean).length?' · '+notes.filter(Boolean).join(' · '):'');
 status.textContent=finalMsg;
 if(needAttention){
  toast('הבנייה הסתיימה, אך חלק מההשלמות לא הושלמו – פרטים בפאנל');
  $('aiBuilder').hidden=false; // משאירים את הפאנל פתוח כדי שההודעה תישאר גלויה
 }else{
  toast('הטיול נבנה. '+notes.filter(Boolean).join(' · '));
  toggleAiBuilder(false);
 }
 document.querySelector('.day-summary')?.scrollIntoView({behavior:'smooth',block:'start'});
}
// משלים כתובת ואתר ליעדים של כל יום בקריאה אחת ליום (פחות בקשות מזיהוי יעד-יעד).

// ===== טופס "בקשה מפורטת לתכנון בשיחה": מייצר טקסט שמדביקים בשיחה עם Claude, והתשובה היא קובץ טיול לייבוא =====
const BRIEF_KEY='travelJournalBriefV1';
// יעדים ביום: מהטופס; אם ריק - לפי הקצב; אחרת 4-6
function perDayRange(bv){
 const v=bv||tripBrief()||{};let mn=Math.round(Number(v.minPerDay)),mx=Math.round(Number(v.maxPerDay));
 const pace=String(v.pace||'');const d=/רגוע/.test(pace)?[2,4]:/עמוס/.test(pace)?[5,7]:[4,6];
 if(!(mn>=1))mn=d[0];if(!(mx>=1))mx=d[1];if(mn>10)mn=10;if(mx>10)mx=10;if(mn>mx)[mn,mx]=[mx,mn];return [mn,mx];
}
const BRIEF_FIELDS=[
 {h:'הטיול'},
 {id:'dest',label:'יעד / תיאור הטיול',type:'text',ph:'לדוגמה: וייטנאם – מצפון לדרום, כולל הא ג׳יאנג, שייט והוי אן'},
 {id:'days',label:'מספר ימים',type:'number',ph:'24'},
 {id:'start',label:'תאריך התחלה (אם ידוע)',type:'date'},
 {id:'travelers',label:'מטיילים (מספר, הרכב, גילאי ילדים)',type:'text',ph:'לדוגמה: זוג, בני 50'},
 {h:'נקודות התחלה, לינה וסיום'},
 {id:'startPoint',label:'נקודת התחלה',type:'text',ph:'כתובת, מלון או שדה תעופה'},
 {id:'lodgings',type:'rows',label:'מקומות לינה שכבר נקבעו (מלון או כתובת, ומספר לילות)'},
 {id:'endPoint',label:'נקודת סיום',type:'text',ph:'כתובת, מלון או שדה תעופה'},
 {id:'booked',label:'הזמנות קיימות (טיסות, סיורים, מלונות) עם תאריכים',type:'textarea',ph:'לדוגמה: טיסה להאנוי ב-10.3 בשעה 14:00'},
 {h:'סגנון וקצב'},
 {id:'pace',label:'קצב',type:'select',opts:['מאוזן','רגוע (מעט יעדים, הרבה זמן חופשי)','עמוס (מקסימום חוויות)']},
 {id:'minPerDay',label:'יעדים ביום (מינימום)',type:'number',ph:'4'},
 {id:'maxPerDay',label:'יעדים ביום (מקסימום)',type:'number',ph:'6'},
 {id:'maxDrive',label:'מקסימום שעות נסיעה ליום',type:'number',ph:'6'},
 {id:'likes',label:'מה אוהבים',type:'textarea',ph:'טבע, כפרים, שווקים, היסטוריה, צילום, אוכל מקומי…'},
 {id:'avoid',label:'ממה להימנע',type:'textarea',ph:'אתרים תיירותיים מדי, ימי נסיעה ארוכים, פעילות מסוכנת…'},
 {id:'food',label:'אוכל והגבלות',type:'text',ph:'כשר, צמחוני, אלרגיות; האם לכלול המלצות למסעדות (ברירת מחדל: לא)'},
 {h:'תחבורה וליווי'},
 {id:'modes',type:'checks',label:'אמצעי תחבורה מותרים',opts:['רכב שכור עם נהג','רכב שכור בנהיגה עצמית','אופנוע עם נהג מקומי','אופנוע בנהיגה עצמית','אוטובוס / רכבת','טיסות פנים','שייט','רכבל']},
 {id:'moto',label:'רישיון נהיגה על אופנוע',type:'select',opts:['אין','יש, בתוקף בינלאומי','לא רלוונטי']},
 {id:'guide',label:'ליווי מדריך או נהג מקומי',type:'select',opts:['אם נדרש או מומלץ בנקודות קשות','רק כשחובה','מעדיף לטייל לבד'] },
 {id:'fitness',label:'כושר והליכה',type:'select',opts:['בינוני (עד 4 שעות הליכה ביום)','גבוה (טרק יום מלא)','נמוך (מינימום הליכה)']},
 {h:'אילוצים'},
 {id:'season',label:'עונה / חודש',type:'text',ph:'לדוגמה: מרץ'},
 {id:'budget',label:'תקציב',type:'select',opts:['בינוני','חסכוני','גבוה']},
 {id:'free',label:'זמן פנוי בכל יום',type:'select',opts:['קצת גמישות','הרבה זמן פנוי','יום מלא']},
 {id:'notes',label:'הערות חופשיות',type:'textarea',ph:'כל דבר נוסף שחשוב לדעת'}
];
function briefValues(){
 const o={};const box=document.querySelector('.brief-box');if(!box)return o;
 BRIEF_FIELDS.forEach(f=>{
  if(!f.id)return;
  if(f.type==='rows')o[f.id]=[...box.querySelectorAll('.br-row')].map(r=>({name:r.querySelector('.br-n').value.trim(),nights:r.querySelector('.br-l').value.trim()})).filter(x=>x.name);
  else if(f.type==='checks')o[f.id]=[...box.querySelectorAll(`[data-chk="${f.id}"]:checked`)].map(c=>c.value);
  else o[f.id]=(box.querySelector(`[data-f="${f.id}"]`)?.value||'').trim();
 });
 return o;
}
function briefPrompt(v){
 const L=[];const add=(k,x)=>{if(x&&String(x).trim())L.push(`- ${k}: ${x}`)};
 add('יעד',v.dest);add('מספר ימים',v.days);add('תאריך התחלה',v.start);add('מטיילים',v.travelers);
 add('נקודת התחלה',v.startPoint);
 if(v.lodgings.length)add('מקומות לינה שכבר נקבעו',v.lodgings.map((x,i)=>`${i+1}) ${x.name}${x.nights?` – ${x.nights} לילות`:''}`).join('; '));
 add('נקודת סיום',v.endPoint);add('הזמנות קיימות',v.booked);
 add('קצב',v.pace);add('יעדים ביום (מינימום)',v.minPerDay);add('יעדים ביום (מקסימום)',v.maxPerDay);add('מקסימום שעות נסיעה ליום',v.maxDrive);add('מה אוהבים',v.likes);add('ממה להימנע',v.avoid);add('אוכל והגבלות',v.food);
 add('אמצעי תחבורה מותרים',v.modes.join(', '));add('רישיון אופנוע',v.moto);add('ליווי מדריך או נהג',v.guide);add('כושר והליכה',v.fitness);
 add('עונה / חודש',v.season);add('תקציב',v.budget);add('זמן פנוי ביום',v.free);add('הערות חופשיות (בקשות מחייבות)',v.notes);
 return `אני מבקש ממך לתכנן טיול מפורט ולהחזיר אותו כקובץ שאפשר לייבא לאפליקציית יומן הטיולים שלי.

## פרטי הבקשה
${L.join('\n')}

## איך לעבוד
1. אם חסר פרט שבלעדיו אי אפשר לתכנן (למשל מספר הימים או היעד), שאל לכל היותר 3 שאלות קצרות. אחרת התחל לתכנן בלי לשאול.
2. השתמש בחיפוש ברשת (אם זמין לך) כדי לוודא נקודות קריטיות: מזחים ונקודות יציאה לשייט, תחנות רכבל, שדות תעופה וטרמינלים, שעות פעילות, היתרים ודרישות כניסה, ומצב הדרכים והעונה. מה שלא הצלחת לאמת סמן במפורש בהערות של המקום עם "⚠️ לא אומת".
3. תכנן לפי תקציב זמן ולא לפי מספר יעדים. לכל יום חשב שעות נסיעה, משך ביקור בכל אתר, ארוחות ומנוחה. אל תחרוג ממקסימום שעות הנסיעה שציינתי. לכל מקום (חוץ מתחנות מזח, רכבל ושדה תעופה) כתוב בשדה visitMinutes את זמן הביקור המשוער בדקות, כולל כניסה, תור וחניה (מספר בלבד), והסכום ביום עם זמני הנסיעה צריך להיות ריאלי, עד כ-10 שעות. ביום מעבר ארוך השאר יעד אחד או שניים, ואל תמלא ימים ביעדים רק כדי להגיע למספר. סמן בהערות מה חובה ומה אופציונלי במילים "★ חובה" או "אופציונלי" (בלי ⚠️).
4. סדר את הימים בהיגיון גיאוגרפי, בלי חזרות הלוך ושוב. הלינה בלילה נקבעת בעוגן של סוף היום ושל תחילת היום הבא. אם ציינתי מקומות לינה, השתמש בשמם המדויק כעוגנים וכבד את מספר הלילות. אם ציינתי נקודת התחלה או סיום, הם העוגן הראשון והאחרון. כשהיום מתחיל או מסתיים בטיסה, אל תשים את שדה התעופה גם כעוגן וגם כתחנת ✈️ (נוצר מקטע באורך אפס): העוגן הוא המקום שממנו יוצאים לשדה או אליו מגיעים ממנו (מלון, עיר או כתובת הבית), ותחנת הטיסה היא פריט ברשימת המקומות. אם אין מקום כזה השאר את העוגן ריק.
   לינה: אם לא צוינו מקומות לינה, או שביקשתי (למשל בהערות) שתבחר בעצמך, אתה חייב לבחור אזור או מלון ספציפי וקיים לכל לילה, לבחור אותו לפי הקרבה לתחנות הימים (ולתחבורה ציבורית אם חשובה), ולכתוב אותו בשמו בשדות sleepAt ו-endAnchor של כל יום וב-anchor של היום הבא. אסור להשאיר את הלינה כשם העיר בלבד (למשל "Rome, Italy"). הסבר את הבחירה במשפט אחד ב-trip.notes ואל תמציא מחיר או זמינות.
5. אל תכלול מסעדות ובתי קפה אלא אם ביקשתי, ואל תמציא עסקים, מלונות או כתובות. אם אינך בטוח במקום, אל תכלול אותו.
6. ליעדים שאין להם נקודה אחת במפות (נהר, אגם, מפרץ, עמק, מעבר הרים, הר, כפר) קבע נקודת גישה אמיתית וקיימת (מזח, חניה, תצפית, כניסה, תחנת רכבל) וכתוב אותה בשדה address ובהערות.
7. נקודות קושי בגישה: לכל מקום או יום שהגישה אליו מוגבלת (דרך לא סלולה, אופנוע, הליכה, טרק, שייט, רכבל, עונת גשמים או מפולות, היתרים) כתוב בהערות של המקום ושל היום את סוג הגישה, אם מומלץ או נדרש מדריך או נהג מקומי, ומה כדאי לברר מראש, ו"⚠️" בתחילת ההערה. השתמש ב-⚠️ רק לקושי גישה או למידע שלא אומת, ולא לשום דבר אחר. אתה לא רשות בטיחות: ניסח כהמלצה לבדיקה מול מפעיל מקומי.
8. שייט, רכבל וטיסה פרק לתחנות נפרדות ברשימת המקומות של היום (מבנה בהמשך): לפני רצף יעדי שייט מזח יציאה ואחריו מזח עגינה, לפני יעד שמגיעים אליו ברכבל תחנת הרכבל התחתונה ואחריו תחנת חזרה, ולכל טיסה שדה תעופה להמראה (עם הטרמינל המתאים) ושדה תעופה לנחיתה. שדה תעופה אינו יעד לביקור, הוא רק תחנת טיסה. הגעה למלון אחרי טיסה: אחרי תחנת הנחיתה, כברירת מחדל, הוסף מקום "🏨 מלון – הגעה והנחת מזוודות (שם המלון)" (מקום רגיל ברשימה, בלי accessStop; searchText ו-address של המלון עצמו; visitMinutes 20 עד 30, ועד 60 אם מגיעים אחרי שעת הצ'ק-אין או בלילה), ורק אחריו המשך היום. אם שעת ההגעה מאוחרת בערב או בלילה, המלון הוא כל מה שנשאר ליום. דלג על המלון רק מסיבה ברורה (למשל המשך ישיר לעיר או לטרק אחר באותו יום) וציין זאת בהערות היום. אם לא ידוע מלון, בחר אחד לפי הכלל בסעיף 4. בסוף היום ממילא נכנס המלון כעוגן הסיום.
9. אל תכתוב זמני נסיעה או מסלולים בין המקומות. האפליקציה מחשבת אותם בעצמה.
10. הערות חופשיות: מה שכתוב בשדה "הערות" (וכל טקסט חופשי בשדות אחרים, כמו היעד) הוא בקשה מחייבת, לא רקע. בצע כל בקשה בו, גם אם אין לה שדה מיוחד בטופס, ובסוף ציין בסיכום איך מימשת כל אחת. אם אי אפשר לבצע בקשה, אמור זאת במפורש במקום להתעלם ממנה.

## פורמט הקובץ
החזר קובץ JSON אחד בלבד (בלי טקסט בתוכו), בשם ASCII כמו trip-vietnam.json, בפורמט הבא:
{
 "format":"travel-journal-trip-v2",
 "trip":{
  "name":"שם הטיול בעברית",
  "start":"YYYY-MM-DD או ריק",
  "end":"YYYY-MM-DD או ריק",
  "notes":"סיפור הטיול: סקירה לקורא שעוד לא פתח אף יום. מחולק לפסקאות לפי נושא, בין פסקה לפסקה שורה ריקה, ולכל פסקה כותרת קצרה עם אימוג׳י בשורה משלה (למשל 🧭 סקירה, 🏨 לינה, 🚆 תחבורה, 🎟️ כרטיסים והזמנות, ❓ לא אומת). חובה פסקה בשם ⚠️ נקודות קושי ושימו לב לפי ימים, מיד אחרי הסקירה, עם שורה לכל יום שיש בו קושי (יום 2 (4.1): …): קושי גישה, יום עמוס או ארוך, סגירות, הזמנה מראש חובה, מידע שלא אומת. ימים בלי קושי לא נכללים. זה סיכום בלבד, והפירוט המלא נשאר בהערות המקומות וביום עצמו. בלי טבלאות ובלי Markdown",
  "brief":{העתק לכאן בדיוק, בלי שינוי, את אובייקט ה-JSON שבסעיף "טופס הבקשה" בסוף ההוראות},
  "days":[
   {
    "date":"YYYY-MM-DD או ריק",
    "anchor":"נקודת תחילת היום: עברית (English name, Country) או לעיר: City, Country. אל תחזור על שם העיר פעמיים",
    "endAnchor":"נקודת סוף היום (הלינה) באותו פורמט; ביום האחרון נקודת הסיום",
    "sleepAt":"כמו endAnchor",
    "transferNote":"משפט קצר ביום מעבר ארוך (בלי זמנים), אחרת ריק",
    "places":[
     {
      "name":"שם בעברית (English name)",
      "searchText":"English name",
      "town":"Area, Province, Country",
      "address":"כתובת או אזור באנגלית, או נקודת הגישה",
      "notes":"1–2 משפטים בעברית: למה כדאי, מה לעשות, משך ביקור, וקושי בגישה אם יש",
      "visitMinutes":90,
      "website":"כתובת אתר רשמי אם ידועה, אחרת ריק",
      "detailsVisible":true
     }
    ]
   }
  ]
 }
}
תחנות שייט, רכבל וטיסה הן אותם אובייקטים של מקום עם שני שדות נוספים:
- מזח: "name":"⚓ מזח – יציאה לשייט (Bai Chay Tourist Wharf)" או "⚓ מזח – עגינה בסיום השייט (…)", "accessStop":"pier"
- רכבל: "name":"🚠 תחנת רכבל – יציאה (…)" או "🚠 תחנת רכבל – חזרה (…)", "accessStop":"cablecar"
- טיסה: "name":"✈️ שדה תעופה – המראה (Da Nang International Airport, Terminal 1)" או "✈️ שדה תעופה – נחיתה (…)", "accessStop":"airport"
בכל אחד גם "accessRole":"start" (יציאה, המראה) או "end" (עגינה, חזרה, נחיתה), ו-"searchText" באנגלית.
כללים: שמות אתרים בעברית רק כשאתה בטוח בתעתיק, אחרת באנגלית בלבד; כל המקומות עם town ו-address באנגלית; אל תחזור על אותו שם פעמיים בעברית ובסוגריים (אם השם זהה כתוב אותו פעם אחת); הקובץ חייב להיות JSON תקין בקידוד UTF-8.

## טופס הבקשה (להעתקה בלי שינוי אל trip.brief)
${JSON.stringify(v)}

## מסירה
צור את הקובץ בפועל (למשל בכלי יצירת קבצים) ושלח אותו אליי, ובצ'אט כתוב סיכום קצר: מסלול האזורים, נקודות הקושי המרכזיות, ומה לא אומת. אם אין לך אפשרות ליצור קבצים, כתוב את ה-JSON בבלוק קוד אחד בלי טקסט נוסף, ואם הוא ארוך מדי חלק אותו לפי ימים והמשך כשאבקש.`;
}
// פרמטרים מהטופס המפורט, בנוסח קצר לבנייה האוטומטית (Gemini לא מחפש ברשת, ולכן בלי הוראות אימות)
// הטופס נשמר בתוך הטיול (draftTripObj.brief); הטופס שבסרגל הכלים הכללי נשמר במכשיר
function tripBrief(){return draftTripObj?.brief||{}}
function briefSaved(){try{return JSON.parse(localStorage.getItem(BRIEF_KEY)||'{}')||{}}catch{return {}}}
function briefGeminiText(v){
 v=v||{};const P=[];const add=(k,x)=>{if(x&&String(x).trim())P.push(`${k}: ${String(x).trim()}`)};
 add('מטיילים',v.travelers);add('הזמנות קיימות',v.booked);add('קצב',v.pace);if(v.maxDrive)P.push(`מקסימום ${v.maxDrive} שעות נסיעה ליום, אל תחרוג`);
 add('אוהבים',v.likes);add('להימנע מ',v.avoid);add('אוכל והגבלות',v.food);
 if((v.modes||[]).length)P.push(`אמצעי תחבורה מותרים: ${v.modes.join(', ')}`);
 add('רישיון אופנוע',v.moto);add('ליווי מדריך או נהג',v.guide);add('כושר והליכה',v.fitness);add('עונה',v.season);add('תקציב',v.budget);add('זמן פנוי ביום',v.free);add('הערות חופשיות (בקשות מחייבות, בצע כל אחת)',v.notes);
 return P.length?`פרמטרים מפורטים של המטייל (חובה לכבד אותם): ${P.join('; ')}. אל תכלול מסעדות אלא אם ביקש. בהערת מקום שהגישה אליו קשה (דרך לא סלולה, אופנוע, הליכה, מדריך נדרש) ציין זאת.`:'';
}
function refreshBriefInfo(){
 const el=$('aiBriefInfo');if(!el)return;const v=tripBrief();
 const parts=[];if(v.dest)parts.push(v.dest);if(v.days)parts.push(`${v.days} ימים`);if(v.startPoint)parts.push('התחלה: '+v.startPoint);if((v.lodgings||[]).length)parts.push(`לינה: ${v.lodgings.map(x=>x.name).join(", ")}`);if(v.endPoint)parts.push('סיום: '+v.endPoint);
 const ex=draftDays.some(dayHasContent)&&$('aiMode').value!=='replace';
 el.textContent=v.dest?`📋 בקשת הטיול (מהטופס): ${parts.join(' · ')}${ex?' · שינוי בטופס ישפיע על ארגון מחדש והוספת ימים':''}`:(ex?'📋 לטיול הזה אין טופס שמור. מילוי הטופס ישפיע על ארגון מחדש והוספת ימים.':'📋 הטופס ריק. מלא את בקשת הטיול (יעד, ימים, לינה, העדפות) לפני הבנייה.');
}
// טיול חדש/החלפה: כל הבקשה מגיעה מהטופס. הוספת ימים לטיול קיים: שדות ההוספה בדף
function syncBuilderMode(){
 const existing=draftDays.some(dayHasContent);const append=existing&&$('aiMode').value!=='replace';
 ['lblDest','lblDays'].forEach(id=>{$(id).hidden=!append});
 $('lblDest').firstChild.textContent=append?'יעד / אזור לימים החדשים':'יעד / תיאור הטיול';
 $('lblDays').firstChild.textContent=append?'כמה ימים להוסיף לטיול?':'מספר ימים';
 if(append&&!$('aiDays').dataset.touched){$('aiDays').value=1;$('aiDays').addEventListener('input',()=>{$('aiDays').dataset.touched='1'},{once:true})}
 $('aiBuildGo').textContent=append?'➕ הוסף ימים לטיול':'✨ צור טיול';$('lblPrefs').hidden=true;
 document.querySelector('.ai-points').hidden=true;$('aiFormSummary').hidden=false;$('aiBriefReset').hidden=append;
 refreshBriefInfo();
}
function openBriefForm(mode){
 const inTrip=mode==='trip';
 const persistBrief=v=>{if(inTrip){draftTripObj.brief=v;scheduleAutoSave(0)}}; // הטופס הכללי נפתח תמיד ריק ולא נשמר, כדי שלא יישארו שדות מטיול קודם
 if(document.querySelector('.brief-box'))return;
 let saved=inTrip?{...tripBrief()}:{};
 const ov=document.createElement('div');ov.className='cs-overlay';
 const body=BRIEF_FIELDS.map(f=>{
  if(f.h)return `<h4 class="br-h">${esc(f.h)}</h4>`;
  const lab=`<span>${esc(f.label)}</span>`;
  if(f.type==='textarea')return `<label class="br-f">${lab}<textarea data-f="${f.id}" rows="2" placeholder="${esc(f.ph||'')}">${esc(saved[f.id]||'')}</textarea></label>`;
  if(f.type==='select')return `<label class="br-f">${lab}<select data-f="${f.id}">${f.opts.map(o=>`<option ${saved[f.id]===o?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;
  if(f.type==='checks')return `<div class="br-f">${lab}<div class="br-checks">${f.opts.map(o=>`<label class="ai-check"><input type="checkbox" data-chk="${f.id}" value="${esc(o)}" ${(saved[f.id]||[]).includes(o)?'checked':''}><span>${esc(o)}</span></label>`).join('')}</div></div>`;
  if(f.type==='rows')return `<div class="br-f">${lab}<div class="br-rows" id="br-${f.id}"></div><button type="button" class="secondary small" data-br-add>＋ הוסף שורה</button></div>`;
  return `<label class="br-f">${lab}<input type="${f.type}" data-f="${f.id}" placeholder="${esc(f.ph||'')}" value="${esc(saved[f.id]||'')}"></label>`;
 }).join('');
 ov.innerHTML=`<div class="cs-box brief-box" role="dialog" aria-modal="true"><h3>📝 בקשה מפורטת לתכנון בשיחה</h3><p class="br-intro">מלא מה שרלוונטי (הכול אופציונלי חוץ מהיעד). אחרי זה לחץ "העתק", הדבק בשיחה עם Claude וקבל קובץ טיול לייבוא. הטקסט כולל גם את ההוראות והמבנה, ולכן הוא עובד בשיחה חדשה.</p><div class="br-body">${body}</div><textarea class="br-out" readonly rows="5" hidden></textarea><div class="cs-actions"><button type="button" class="primary" data-br-copy>📋 העתק בקשה לשיחה</button><button type="button" class="secondary" data-br-close>סגור</button></div></div>`;
 document.body.appendChild(ov);
 const rowsHost=ov.querySelector('#br-lodgings');
 const addRow=(n='',l='')=>{const d=document.createElement('div');d.className='br-row ai-lodging-row';d.innerHTML='<input class="br-n" placeholder="שם מלון או כתובת"><input class="br-l" type="number" min="1" max="60" placeholder="לילות"><button type="button" class="secondary small br-x" aria-label="הסר">✕</button>';d.querySelector('.br-n').value=n;d.querySelector('.br-l').value=l;rowsHost.appendChild(d)};
 (saved.lodgings&&saved.lodgings.length?saved.lodgings:[{name:'',nights:''}]).forEach(x=>addRow(x.name,x.nights));
 ov.addEventListener('click',async e=>{
  if(e.target.closest('[data-br-add]'))addRow();
  const x=e.target.closest('.br-x');if(x){if(rowsHost.children.length>1)x.closest('.br-row').remove();else x.closest('.br-row').querySelectorAll('input').forEach(i=>i.value='')}
  if(e.target.closest('[data-br-close]')){persistBrief(briefValues());ov.remove();refreshBriefInfo()}
  if(e.target.closest('[data-br-copy]')){
   const v=briefValues();
   if(!v.dest){toast('כתוב לפחות יעד או תיאור לטיול');ov.querySelector('[data-f="dest"]').focus();return}
   persistBrief(v);
   const text=briefPrompt(v);const out=ov.querySelector('.br-out');out.hidden=false;out.value=text;
   try{await navigator.clipboard.writeText(text);toast('הבקשה הועתקה. הדבק אותה בשיחה חדשה עם Claude')}
   catch{out.focus();out.select();toast('סמן והעתק את הטקסט שמופיע למטה')}
  }
 });
}
$('briefBtn').addEventListener('click',()=>openBriefForm());
$('aiBriefEdit').addEventListener('click',()=>openBriefForm('trip'));
$('aiBriefReset').addEventListener('click',()=>{if(!confirm('לנקות את כל הטופס ולהתחיל בקשה חדשה?'))return;draftTripObj.brief=null;scheduleAutoSave(0);refreshBriefInfo();toast('הטופס נוקה')});
$('aiMode').addEventListener('change',syncBuilderMode);
// ===== נקודות התחלה, לינה וסיום בבנייה האוטומטית =====
function addLodgingRow(name='',nights=''){
 const row=document.createElement('div');row.className='ai-lodging-row';
 row.innerHTML='<input class="lg-name" maxlength="200" placeholder="שם מלון או כתובת לינה"><input class="lg-nights" type="number" min="1" max="60" inputmode="numeric" placeholder="לילות"><button type="button" class="secondary small lg-del" aria-label="הסר שורה">✕</button>';
 row.querySelector('.lg-name').value=name;row.querySelector('.lg-nights').value=nights;
 $('aiLodgings').appendChild(row);
}
function readLodgings(){return [...document.querySelectorAll('#aiLodgings .ai-lodging-row')].map(r=>({name:r.querySelector('.lg-name').value.trim(),nights:Math.round(Number(r.querySelector('.lg-nights').value))||0})).filter(x=>x.name)}
addLodgingRow();
$('aiAddLodging').addEventListener('click',()=>addLodgingRow());
$('aiLodgings').addEventListener('click',e=>{const d=e.target.closest('.lg-del');if(!d)return;const rows=document.querySelectorAll('#aiLodgings .ai-lodging-row');if(rows.length>1)d.closest('.ai-lodging-row').remove();else{d.closest('.ai-lodging-row').querySelectorAll('input').forEach(i=>i.value='')}});
const lodgText=l=>l.map((x,i)=>`${i+1}) ${x.name}${x.nights?` – ${x.nights} לילות`:''}`).join('; ');
// הבקשה העדכנית: הטופס שבטיול (אם עודכן) גובר על התמונה שנשמרה בזמן הבנייה
function liveRequest(){
 const r=draftTripObj.aiRequest,b=tripBrief();if(!Object.keys(b).length)return r;
 const form=(b.lodgings||[]).map(x=>({name:x.name,nights:Math.round(Number(x.nights))||0}));
 const extra=(r?.lodgings||[]).filter(x=>!form.some(f=>f.name.trim().toLowerCase()===x.name.trim().toLowerCase()));
 return {...(r||{}),dest:b.dest||r?.dest||'',brief:briefGeminiText(b),startPoint:b.startPoint||r?.startPoint||'',endPoint:b.endPoint||r?.endPoint||'',lodgings:[...form,...extra]};
}
// לינות שנקבעו בטופס (שם + מספר לילות) לפי סדר הלילות: מערך באורך N-1 (הלילה שאחרי כל יום), '' כשלא נקבע
function lodgingNights(N){
 const out=Array(Math.max(0,N-1)).fill('');const r=liveRequest();let k=0;
 (r?.lodgings||[]).forEach(l=>{const n=Math.round(Number(l.nights))||0;for(let i=0;i<n&&k<out.length;i++)out[k++]=String(l.name||'').trim()});
 return out;
}
function requestText(req){return req?[req.prefs,req.brief,req.startPoint?`נקודת התחלה: ${req.startPoint}`:'',req.endPoint?`נקודת סיום: ${req.endPoint}`:'',(req.lodgings||[]).length?`מקומות לינה שנקבעו: ${lodgText(req.lodgings)}`:''].filter(Boolean).join('; '):''}
// בחירת ימים מתוך רשימה עם תיבות סימון (חלון משלנו)
function pickDaysDialog(title,rows,okText){
 return new Promise(res=>{
  const ov=document.createElement('div');ov.className='cs-overlay';
  ov.innerHTML=`<div class="cs-box" role="dialog" aria-modal="true"><h3></h3><div class="pd-list"></div><div class="cs-actions"><button type="button" class="primary" data-ok></button><button type="button" class="secondary" data-no>ביטול</button></div></div>`;
  ov.querySelector('h3').textContent=title;ov.querySelector('[data-ok]').textContent=okText||'אישור';
  const list=ov.querySelector('.pd-list');
  rows.forEach((r,i)=>{const l=document.createElement('label');l.className='ai-check';const c=document.createElement('input');c.type='checkbox';c.checked=r.checked!==false;c.dataset.i=i;const sp=document.createElement('span');sp.textContent=r.label;l.append(c,sp);list.appendChild(l)});
  const done=v=>{ov.remove();res(v)};
  ov.querySelector('[data-ok]').onclick=()=>done(rows.filter((_,i)=>list.querySelector(`[data-i="${i}"]`).checked));
  ov.querySelector('[data-no]').onclick=()=>done(null);
  document.body.appendChild(ov);
 });
}
// החלפת עוגן (למשל מלון אחר באותה עיר) בימים נוספים: מנקים את המקטעים שנגעו, ואז מסדרים ומחשבים מחדש רק את הימים שהשתנו
const anchorOld=new Map();
document.addEventListener('focusin',e=>{const el=e.target;if(el.dataset?.dayAnchor!==undefined)anchorOld.set(`start-${el.dataset.dayAnchor}`,el.value);else if(el.dataset?.dayEndAnchor!==undefined)anchorOld.set(`end-${el.dataset.dayEndAnchor}`,el.value)});
async function applyAnchorToDays(key){
 const [kind,diS]=key.split('-');const di=Number(diS);readInputs();const day=draftDays[di];if(!day)return;
 const nv=String((kind==='start'?day.anchor:day.endAnchor)||'').trim();const ov=String(anchorOld.get(key)||'').trim();
 if(!ov||nrmK(ov)===nrmK(nv)){toast('ערוך קודם את העוגן ביום הזה (שנה את שם המלון), ואז לחץ על "החל על ימים נוספים"');return}
 const rows=[];draftDays.forEach((d,j)=>{const a=nrmK(d.anchor)===nrmK(ov)&&!(j===di&&kind==='start'),e=nrmK(d.endAnchor)===nrmK(ov)&&!(j===di&&kind==='end');if(a||e)rows.push({j,a,e,label:`יום ${j+1}${a&&e?' (התחלה וסיום)':a?' (נקודת התחלה)':' (נקודת סיום)'}: ${ov}`})});
 if(!rows.length){toast('לא נמצאו ימים נוספים עם אותו עוגן. העוגן עודכן רק ביום הזה');return}
 const sel=await pickDaysDialog(`להחליף את "${ov}" ב-"${nv}" גם בימים האלה?`,rows,'החל וחשב מחדש');
 if(!sel)return;
 const changed=new Set([day]);
 const clean=d=>{for(const k of ['segmentRecommendations','segmentMinutes','segmentManualMinutes','segmentUserModes'])for(const kk of Object.keys(d[k]||{}))if(kk.startsWith('anchor__')||kk.endsWith('__endAnchor'))delete d[k][kk]};
 clean(day);if(kind==='end')day.sleepAt=nv;
 sel.forEach(r=>{const d=draftDays[r.j];if(r.a)d.anchor=nv;if(r.e){d.endAnchor=nv;d.sleepAt=nv}clean(d);changed.add(d)});
 renderDays();scheduleAutoSave(0);
 const status=$('aiBuildStatus');aiBar(true);
 try{const chg=[...changed];const r=await arrangeDays(chg,{reorder:true,transport:true},status);toast(`העוגן הוחלף ב-${chg.length} ימים. ${r.error?'החישוב הופסק: '+r.error:`סדר: ${r.orderDone}/${r.orderNeeded}, תחבורה: ${r.modesDone}/${chg.length}`}`)}
 catch(err){toast('העוגן הוחלף. החישוב מחדש נכשל: '+(err.message||'שגיאה'))}
 finally{aiBar(false);renderDays();scheduleAutoSave(0)}
}
// יעדים כלליים (נהר, כפר, הר...) אינם נקודה במפה: מבקשים מ-Gemini נקודת גישה מוגדרת (מזח, תחנת רכבל, חניה, תצפית, כניסה) וקואורדינטות
// עיר שלא מופיעה בכתובת (למשל מקום בהא ג'יאנג שנרשם כהאנוי) מוחלפת באזור שנגזר מהכתובת
function fixTown(x){const a=String(x.address||'').trim(),t=String(x.town||'').trim();if(!a||!t)return;const first=t.split(',')[0].trim();
 if(nrmK(first).length>=3&&!nrmK(a).includes(nrmK(first))){const parts=a.split(',').map(q=>q.trim()).filter(q=>q&&!/^[A-Z0-9]{4}\+/.test(q)&&!/\d/.test(q));if(parts.length>=2)x.town=parts.slice(-3).join(', ')}}
async function findAccessPoints(days,dest,status){
 let found=0,skipped=0;
 for(let i=0;i<days.length;i++){
  const day=days[i];const list=(day.places||[]).filter(x=>isGenericPlace(x)&&!x.accessHint);
  if(!list.length)continue;
  status.textContent=`מחפש נקודות גישה: יום ${i+1} מתוך ${days.length}…`;
  const prompt=`בטיול ל"${dest}" ביום מסוים מתוכננים היעדים הבאים, שהם תכונות טבעיות, אזורים או כפרים, ולא נקודה מוגדרת במפה:\n${list.map((x,k)=>`${k+1}. ${x.name}${x.town?` (${x.town})`:''}`).join('\n')}\nלכל יעד, בסדר הנתון, החזר נקודת גישה מוגדרת וקיימת בגוגל מפות שאליה נוסעים בפועל: access בפורמט "סוג|שם באנגלית (ואם ידוע גם השם המקומי)", כשהסוג הוא אחד מ: pier (מזח או נקודת יציאה לשייט), cablecar (תחנת רכבל תחתונה), parking, viewpoint, entrance. וגם lat ו-lng משוערים של היעד. אם אינך בטוח בנקודת גישה קיימת, השאר access ריק. אל תמציא.\nהחזר JSON בלבד: {"places":[{"access":"","lat":0.0,"lng":0.0}]} עם בדיוק ${list.length} פריטים.`;
  try{
   const obj=extractJson(await geminiPaced(prompt,{search:true,maxTokens:2048,temperature:0.1}));
   const out=Array.isArray(obj.places)?obj.places:[];
   if(out.length!==list.length){skipped++;continue}
   let any=0;
   list.forEach((x,k)=>{const a=parseAccess(out[k]?.access);if(a){x.accessHint=`${a.type}|${a.name}`;any++}if(!x.coords){const c=parseCoords(out[k]?.lat,out[k]?.lng,'ai');if(c)x.coords=c}});
   if(any){found+=any;day.places=applyAccessHints(day.places);day.segmentRecommendations=day.segmentRecommendations||{};day.segmentMinutes=day.segmentMinutes||{};forceAccessModes(day,day.segmentRecommendations,day.segmentMinutes)}
  }catch(err){if(isFatalAi(err))return {found,skipped,error:String(err.message||'שגיאה').slice(0,80)};skipped++}
  const idx=draftDays.indexOf(day);if(openDayIdx===null||openDayIdx===idx)renderDays();scheduleAutoSave(0);
 }
 return {found,skipped,error:''};
}
$('aiAccessGo').addEventListener('click',async()=>{
 readInputs();const days=draftDays.filter(dayHasContent);const status=$('aiBuildStatus');
 const cand=days.reduce((n,d)=>n+(d.places||[]).filter(x=>isGenericPlace(x)&&!x.accessHint).length,0);
 if(!cand){toast('אין יעדים כלליים בלי נקודת גישה');return}
 const go=$('aiAccessGo');go.disabled=true;$('aiBuildGo').disabled=true;aiBar(true);
 try{
  const dest=$('aiDest').value.trim()||liveRequest()?.dest||$('tripName').value.trim()||'הטיול';
  const r=await findAccessPoints(days,dest,status);
  status.textContent=r.error?`החיפוש הופסק (${r.error}). נמצאו ${r.found} נקודות גישה.`:`נמצאו נקודות גישה ל-${r.found} מתוך ${cand} יעדים כלליים${r.skipped?` · ב-${r.skipped} ימים Gemini לא החזיר תשובה תקינה`:''}. בדוק אותן במפות לפני הנסיעה.`;
  toast(status.textContent);renderDays();scheduleAutoSave(0);
 }catch(err){status.textContent=err.message||'שגיאה';toast(status.textContent)}
 finally{go.disabled=false;$('aiBuildGo').disabled=false;aiBar(false)}
});
async function enrichDays(days,dest,status){
 let filled=0,skipped=0;
 for(let i=0;i<days.length;i++){
  const day=days[i];const list=(day.places||[]).filter(x=>!String(x.address||'').trim());if(!list.length)continue; // רק מקומות בלי כתובת
  status.textContent=`משלים כתובות: יום ${i+1} מתוך ${days.length}…`;
  const prompt=`בטיול ל"${dest}" ביום מסוים מתוכננים היעדים הבאים:\n${list.map((x,k)=>`${k+1}. ${x.name}${x.town?` (${x.town})`:''}`).join('\n')}\nלכל יעד, בסדר הנתון, החזר: address (כתובת הרחוב המלאה אם היא ידועה, באנגלית ובפורמט \"שם המקום, רחוב, אזור, מדינה\"; אם אין למקום כתובת רחוב או שאינך בטוח בה, החזר את המיקום הטוב ביותר שאתה מכיר: רחוב סמוך, אגם, שכונה או אזור, למשל \"Hoan Kiem Lake, Hoan Kiem, Hanoi, Vietnam\"; מחרוזת ריקה רק אם אין לך מושג) ו-exact (true רק אם זו כתובת רחוב מדויקת, אחרת false) אל תמציא כתובות.\nהחזר JSON בלבד, ללא Markdown: {"places":[{"address":"","exact":false}]} עם בדיוק ${list.length} פריטים.`;
  try{
   const obj=extractJson(await geminiPaced(prompt,{search:true,maxTokens:2048,temperature:0.1}));
   const out=Array.isArray(obj.places)?obj.places:[];
   if(out.length===list.length)list.forEach((x,k)=>{
    const a=String(out[k]?.address||'').trim(),w=safeHttp(out[k]?.website);
    if(a&&!x.address){x.address=a;fixTown(x);filled++;if(out[k]?.exact!==true)x.addressApprox=true}
    if(w&&!x.website){try{x.website=new URL(w).origin}catch{x.website=w}} // רק דומיין ראשי: קישורי עומק שהמודל מנחש נוטים לא להיפתח
   });
  }catch(err){
   const idx=draftDays.indexOf(day);if(openDayIdx===null||openDayIdx===idx){renderDays()}scheduleAutoSave(0);
   if(isFatalAi(err))return {filled,error:String(err.message||'שגיאה').slice(0,80),skipped};
   skipped++;continue; // תשובה לא תקינה ליום אחד לא עוצרת את שאר הימים
  }
  const idx=draftDays.indexOf(day);if(openDayIdx===null||openDayIdx===idx)renderDays();scheduleAutoSave(0);
 }
 try{await findAccessPoints(days,dest,status)}catch{}
 return {filled,error:'',skipped};
}
// חלון אישור משלנו עם גלילה: confirm של הדפדפן חותך טקסט ארוך
function confirmScroll(title,body,okText='אישור'){
 return new Promise(res=>{
  const ov=document.createElement('div');ov.className='cs-overlay';
  ov.innerHTML=`<div class="cs-box" role="dialog" aria-modal="true"><h3></h3><pre class="cs-body"></pre><div class="cs-actions"><button type="button" class="primary" data-ok></button><button type="button" class="secondary" data-no>ביטול</button></div></div>`;
  ov.querySelector('h3').textContent=title;ov.querySelector('.cs-body').textContent=body;ov.querySelector('[data-ok]').textContent=okText;
  const done=v=>{ov.remove();res(v)};
  ov.querySelector('[data-ok]').onclick=()=>done(true);ov.querySelector('[data-no]').onclick=()=>done(false);
  document.body.appendChild(ov);
 });
}
async function reorganizeTrip(opts={}){
 const auto=!!opts.auto;const fail=m=>{if(!auto)toast(m);return {ok:false,msg:m}};
 readInputs();
 const days=draftDays.filter(dayHasContent);const N=days.length;
 if(N<2)return fail('אין מספיק ימים לארגון מחדש');
 let [min,max]=perDayRange();
 const fill=auto?false:$('aiReorgFill').checked;
 const flat=[];days.forEach((d,di)=>(d.places||[]).filter(pl=>!pl.accessStop).forEach(pl=>flat.push({pl,from:di+1}))); // תחנות מזח/רכבל נבנות מחדש אחרי הארגון
 if(flat.length<2)return fail('אין מספיק מקומות לארגון');
 if(flat.length>180)return fail(auto?'הארגון הכולל לא הופעל: יותר מדי מקומות לארגון בבת אחת':'יותר מדי מקומות לארגון בבת אחת');
 const go=$('aiReorgGo'),status=$('aiBuildStatus');go.disabled=true;$('aiBuildGo').disabled=true;aiBar(true);
 status.textContent='Gemini לומד את הטיול ומארגן מחדש…';
 try{
  const list=flat.map((x,i)=>`${i+1}. ${x.pl.name||x.pl.searchText||'ללא שם'}${x.pl.town?` (${x.pl.town})`:''} [כיום ביום ${x.from}]`).join('\n');
  const dest=$('aiDest').value.trim()||liveRequest()?.dest||$('tripName').value.trim()||'הטיול'; // תיאור הבקשה מהטופס, כולל אילוצים שנכתבו בו בטקסט חופשי
  const lp=lodgingNights(N);const lpText=lp.some(Boolean)?`\nלינות שנקבעו בטופס (חובה, אל תשנה): ${lp.map((x,i)=>x?`הלילה שאחרי יום ${i+1}: ${x}`:'').filter(Boolean).join('; ')}. סדר את המקומות כך שכל יום יהיה באזור הלינה שלו ושל הלילה שלפניו.`:'';
  const prompt=`אתה מתכנן טיולים מנוסה. הטיול "${dest}"${requestText(liveRequest())?` (בקשת המטייל: ${requestText(liveRequest())})`:''} כולל ${N} ימים והרשימה הבאה של מקומות (המספור הוא מזהה):\n${list}${lpText}\n
כבד את בקשת המטייל כפי שנכתבה, כולל אילוצים על מספר מקומות הלינה ועל אזורי הלינה (למשל "2 מקומות לינה בלבד"): ערכי sleepAt של הימים חייבים לעמוד באילוצים האלה.
משימה: חלק מחדש את כל המקומות בין בדיוק ${N} ימים כך שהמסלול גיאוגרפי והגיוני: בלי חזרות הלוך וחזור בין אזורים רחוקים, כל יום באזור אחד, ובין ${min} ל-${max} מקומות ליום. לכל יום ציין sleepAt (עיר או אזור הלינה בלילה).
אם אותו מקום מופיע יותר מפעם אחת (גם בשם שונה או בכתיב אחר) השאר רק אחד, והמספרים של הכפילויות שים ב-removed.${fill?`\nאם ביום יש פחות מ-${min} מקומות, הוסף ב-add יעדים חדשים ומוכרים באותו אזור שאינם ברשימה (name בעברית, nameEn באנגלית או בשפה המקומית, town, notes במשפט קצר).`:''}
כל מספר מהרשימה חייב להופיע בדיוק פעם אחת: באחד הימים או ב-removed.
sleepAt הוא עיר או אזור הלינה, בפורמט "שם בעברית (English name, Country)".
החזר JSON בלבד: {"days":[{"sleepAt":"","places":[מספרים],"add":[{"name":"","nameEn":"","town":"","notes":""}]}],"removed":[מספרים]} עם בדיוק ${N} ימים.`;
  let obj=null,lastErr;
  for(let attempt=0;attempt<2&&!obj;attempt++){
   try{
    const o=extractJson(await geminiPaced(prompt+(attempt?'\nהקפד על מבנה תקין ועל בדיוק '+N+' ימים.':''),{maxTokens:8192,temperature:0.3}));
    if(!Array.isArray(o.days)||o.days.length!==N)throw new Error('מספר הימים בתשובה לא תקין');
    const seen=new Set(),rem=(Array.isArray(o.removed)?o.removed:[]).map(Number);
    const ok=n=>Number.isInteger(n)&&n>=1&&n<=flat.length;
    for(const d of o.days)for(const n of (Array.isArray(d.places)?d.places:[]).map(Number)){if(!ok(n)||seen.has(n))throw new Error('מספרי מקומות לא תקינים');seen.add(n)}
    for(const n of rem){if(!ok(n)||seen.has(n))throw new Error('מספרי מקומות לא תקינים');seen.add(n)}
    obj=o;obj.removed=rem;
   }catch(err){lastErr=err;if(isFatalAi(err))throw err}
  }
  if(!obj)throw lastErr||new Error('תשובה לא תקינה');
  // מקומות שלא הוזכרו נשארים בסוף היום האחרון
  const mentioned=new Set([...obj.removed,...obj.days.flatMap(d=>(d.places||[]).map(Number))]);
  const leftover=flat.map((_,i)=>i+1).filter(n=>!mentioned.has(n));
  const newPlaces=obj.days.map((d,i)=>{
   const list=(Array.isArray(d.places)?d.places:[]).map(n=>flat[Number(n)-1].pl);
   if(i===N-1)leftover.forEach(n=>list.push(flat[n-1].pl));
   const adds=[];
   if(fill){const have=new Set([...flat.map(x=>placeKey(x.pl.name)),...obj.days.slice(0,i).flatMap(dd=>(dd.add||[]).map(a=>placeKey(composeName(a||{name:''}))))]);
    (Array.isArray(d.add)?d.add:[]).slice(0,Math.max(0,max-list.length)).forEach(a=>{if(!a||!String(a.name||'').trim())return;const pl=normalizePlace({name:composeName(a),town:String(a.town||'').trim(),notes:String(a.notes||'').trim(),searchText:composeName(a),detailsVisible:true});const k=placeKey(pl.name);if(k&&!have.has(k)){have.add(k);adds.push(pl)}})}
   return {list,adds,sleepAt:(i<N-1&&lp[i])||String(d.sleepAt||'').trim()};
  });
  const removedNames=obj.removed.map(n=>flat[n-1].pl.name||flat[n-1].pl.searchText);
  const short=n=>String(n||'').replace(/\s*\([^)]*[A-Za-z][^)]*\)\s*$/,'');
  const preview=newPlaces.map((d,i)=>`יום ${i+1}${d.sleepAt?` (לינה: ${d.sleepAt})`:''}: ${[...d.list.map(p=>short(p.name||p.searchText)),...d.adds.map(p=>'חדש: '+short(p.name))].join(', ')}`).join('\n');
  const totalPlaces=newPlaces.reduce((n,d)=>n+d.list.length+d.adds.length,0);
  aiBar(false);
  if(!auto&&!(await confirmScroll(`ארגון מחדש של כל ${N} ימי הטיול (${totalPlaces} מקומות)`,`${preview}${removedNames.length?`\n\nיוסרו ככפולים: ${removedNames.join(', ')}`:''}\n\nקבצים מצורפים נשארים עם המקומות. המלצות התחבורה יחושבו מחדש.`,'החל ארגון מחדש'))){status.textContent='הארגון מחדש בוטל.';return {ok:false,msg:'הארגון מחדש בוטל.'}}
  reorgSnapshot=JSON.stringify(draftDays);syncUndoReorg();
  days.forEach((d,i)=>{
   if(d!==days[0])d.anchor=newPlaces[i-1].sleepAt||d.anchor;
   d.endAnchor=i===N-1?d.endAnchor:(newPlaces[i].sleepAt||d.endAnchor);
   if(newPlaces[i].sleepAt)d.sleepAt=newPlaces[i].sleepAt;
   d.places=applyAccessHints([...newPlaces[i].list,...newPlaces[i].adds]);d.segmentRecommendations={};d.segmentMinutes={};d.segmentManualMinutes={};d.segmentUserModes={};d.segmentModes={};forceAccessModes(d,d.segmentRecommendations,d.segmentMinutes);
  });
  if(opts.restoreEnd){const last=days[N-1];if(!AIRPORT_RE.test(String(last.endAnchor||''))){last.endAnchor=opts.restoreEnd}} // שחזור נקודת הסיום המקורית (שדה תעופה)
  openDayIdx=null;renderDays();scheduleAutoSave(0);
  const doneMsg=`הטיול אורגן מחדש${removedNames.length?` · הוסרו ${removedNames.length} כפילויות`:''}.`;let msgSoFar=doneMsg;status.textContent=msgSoFar;
  if($('aiEnrich').checked){
   aiBar(true);const er=await enrichDays(days,dest,status);
   msgSoFar+=er.error?` · השלמת כתובות הופסקה (${er.error})`:` · הושלמו כתובות ל-${er.filled} מקומות`;status.textContent=msgSoFar;
  }
  if($('aiReorder').checked||$('aiTransport').checked){
   aiBar(true);const r=await arrangeDays(days,{reorder:false,transport:$('aiTransport').checked},status);
   status.textContent=msgSoFar+($('aiTransport').checked?` · המלצות תחבורה: ${r.modesDone}/${days.length} ימים${r.error?` (הופסק: ${r.error})`:''}`:'');
  }
  if(!auto)toast('הטיול אורגן מחדש. בדוק את התוצאה');
  return {ok:true,msg:status.textContent};
 }catch(err){status.textContent=err.message||'לא ניתן לארגן מחדש כרגע';if(!auto)toast(status.textContent);return {ok:false,msg:'הארגון הכולל נכשל ('+(err.message||'שגיאה')+'); הימים החדשים נוספו ללא ארגון כולל'}}
 finally{go.disabled=false;$('aiBuildGo').disabled=false;aiBar(false)}
}
$('aiReorgGo').addEventListener('click',()=>reorganizeTrip());
$('aiTransportGo').addEventListener('click',recommendAllTransport);
$('aiPhotosGo').addEventListener('click',addPhotosToTrip);
$('aiSplitFlightsGo').addEventListener('click',splitAllFlights);
$('aiVisitGo').addEventListener('click',estimateVisits);
// בטיול שיובא מקובץ (כנראה נבנה עם Claude): אישור לפני כל כלי Gemini, כדי שלא יידרס תכנון בלחיצה שגויה
$('aiAppTools').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.id==='aiUndoReorg'||!draftTripObj.fromFile)return;
 if(!confirm('הטיול הזה יובא מקובץ (כנראה נבנה עם Claude). הפעולה משתמשת ב-Gemini ועלולה לשנות סדר, כתובות או נקודות גישה שנקבעו בקפידה. להמשיך?')){e.stopImmediatePropagation();e.preventDefault()}
},true);
function syncUndoReorg(){const b=$('aiUndoReorg');if(b)b.hidden=!reorgSnapshot}
$('aiUndoReorg').addEventListener('click',()=>{
 if(!reorgSnapshot)return;if(!confirm('לבטל את הארגון האחרון ולהחזיר את הימים למצב שלפניו?'))return;
 try{draftDays=JSON.parse(reorgSnapshot)}catch{return}
 reorgSnapshot=null;syncUndoReorg();openDayIdx=null;renderDays();scheduleAutoSave(0);toast('הארגון בוטל');
});
async function topUpTrip(){
 readInputs();
 const N=Math.max(1,Math.min(4,Math.round(Number($('aiTopUpN').value))||2));
 const withTransfer=$('aiTopUpTransfer').checked;
 const days=draftDays.filter(dayHasContent);
 const isTransfer=d=>!!String(d.transferNote||'').trim()||(d.places||[]).length<=1;
 let target;
 if($('aiTopUpScopeAll').checked)target=days.filter(d=>withTransfer||!isTransfer(d));
 else{
  const raw=$('aiTopUpDays').value.replace(/[\s]+/g,'');
  if(!/^\d+(-\d+)?(,\d+(-\d+)?)*$/.test(raw)){toast('הקלד מספרי ימים, למשל 5 או 4,9 או 3-7');$('aiTopUpDays').focus();return}
  const nums=new Set();
  for(const part of raw.split(',')){const [a,b]=part.split('-').map(Number);const hi=b??a;if(hi<a||hi-a>60){toast('טווח ימים לא תקין');return}for(let k=a;k<=hi;k++)nums.add(k)}
  const bad=[...nums].filter(n=>n<1||n>days.length);
  if(bad.length){toast(`בטיול ${days.length} ימים. יום לא קיים: ${bad.join(', ')}`);return}
  target=[...nums].sort((x,y)=>x-y).map(n=>days[n-1]);
 }
 if(!target.length){toast('אין ימים מתאימים להוספה');return}
 const used=days.flatMap(d=>(d.places||[]).map(p=>p.name).filter(Boolean));
 const usedKeys=new Set(used.map(placeKey));
 const go=$('aiTopUpGo'),status=$('aiBuildStatus');go.disabled=true;$('aiBuildGo').disabled=true;aiBar(true);
 const dest=$('aiDest').value.trim()||$('tripName').value.trim()||'הטיול';
 let added=0,failedDays=0;const touched=[];
 try{
  for(let i=0;i<target.length;i++){
   const d=target[i];
   status.textContent=`מוסיף יעדים: יום ${days.indexOf(d)+1} (${i+1} מתוך ${target.length})…`;
   const existing=(d.places||[]).map(p=>p.name||p.searchText).filter(Boolean);
   const prompt=`אתה מתכנן טיולים מנוסה. טיול: "${dest}". ביום הזה: נקודת התחלה "${d.anchor||'לא צוין'}", נקודת סיום "${d.endAnchor||'לא צוין'}"${d.transferNote?`, ${d.transferNote}`:''}. יעדים קיימים ביום: ${existing.join(', ')||'אין'}.
הצע בדיוק ${N} יעדים נוספים באותו אזור וקרובים לדרך שבין נקודת ההתחלה לנקודת הסיום, שמתאימים ליום הזה. יעדים מסוימים וקיימים בשמם בלבד (לא עסקים כלליים ולא אזורים רחבים). אל תחזור על אף יעד שכבר בטיול: ${used.slice(-200).join(', ')}.
${$('aiFood').checked?'':'אל תציע מסעדות, בתי קפה, ברים או מקומות אוכל. '}name: שם בעברית רק אם אתה בטוח בתעתיק, אחרת באנגלית. nameEn: השם באנגלית או בשפה המקומית. town: אזור, מחוז ומדינה באנגלית.
החזר JSON בלבד: {"places":[{"name":"","nameEn":"","town":"","notes":"משפט קצר"}]}`;
   try{
    const obj=extractJson(await geminiPaced(prompt,{maxTokens:2048,temperature:0.4}));
    const list=(Array.isArray(obj.places)?obj.places:[]).filter(x=>x&&String(x.name||'').trim()&&($('aiFood').checked||!isFoodPlace(x))).slice(0,N);
    let n=0;
    for(const x of list){
     const pl=normalizePlace({name:composeName(x),town:String(x.town||'').trim(),notes:String(x.notes||'').trim(),searchText:composeName(x),detailsVisible:true});
     const k=placeKey(pl.name);if(k&&usedKeys.has(k))continue;usedKeys.add(k);d.places.push(pl);used.push(pl.name);n++;
    }
    if(n){added+=n;touched.push(d)}else failedDays++;
   }catch(err){if(isFatalAi(err))throw err;failedDays++}
   const idx=draftDays.indexOf(d);if(openDayIdx===null||openDayIdx===idx)renderDays();scheduleAutoSave(0);
  }
  if(touched.length&&!$('aiTopUpArrange').checked){
   status.textContent=`נוספו ${added} יעדים ב-${touched.length} ימים (ללא סידור)${failedDays?` · ב-${failedDays} ימים לא התקבלו יעדים חדשים`:''}`;
  }else if(touched.length){
   if($('aiEnrich').checked){aiBar(true);await enrichDays(touched,dest,status)}
   const r=await arrangeDays(touched,{reorder:true,transport:$('aiTransport').checked},status);
   status.textContent=`נוספו ${added} יעדים ב-${touched.length} ימים · סדר: ${r.orderDone}/${touched.length}${$('aiTransport').checked?` · המלצות תחבורה: ${r.modesDone}/${touched.length}`:''}${failedDays?` · ב-${failedDays} ימים לא התקבלו יעדים חדשים`:''}${r.error?` · הופסק (${r.error})`:''}`;
  }else status.textContent=failedDays?'לא התקבלו יעדים חדשים. נסה שוב.':'אין שינוי.';
  toast(status.textContent);
 }catch(err){status.textContent=(err.message||'שגיאה')+(added?` · נוספו עד כה ${added} יעדים`:'');toast(status.textContent)}
 finally{go.disabled=false;$('aiBuildGo').disabled=false;aiBar(false);renderDays();scheduleAutoSave(0)}
}
$('aiTopUpGo').addEventListener('click',topUpTrip);
$('aiRemoveFoodGo').addEventListener('click',async()=>{
 readInputs();
 const hits=[];draftDays.forEach((d,di)=>(d.places||[]).forEach(p=>{if(isFoodPlace(p))hits.push({di,p})}));
 if(!hits.length){toast('לא נמצאו מסעדות או בתי קפה בטיול');return}
 const ok=await confirmScroll(`להסיר ${hits.length} מסעדות ובתי קפה?`,hits.map(h=>`יום ${h.di+1}: ${h.p.name||h.p.searchText}`).join('\n')+'\n\nהזיהוי לפי מילים בשם (restaurant, cafe, coffee, מסעדה, קפה). מקום שהוסר סתם בגלל השם אפשר להוסיף שוב ידנית. ההמלצות והסדר ביום יחושבו מחדש בהרצה ידנית.','הסר');
 if(!ok)return;
 deleteFilesOf(hits.map(h=>h.p));
 draftDays.forEach(d=>{const before=(d.places||[]).length;d.places=(d.places||[]).filter(p=>!isFoodPlace(p));if(d.places.length!==before){d.segmentRecommendations={};d.segmentMinutes={};d.segmentModes={}}});
 renderDays();scheduleAutoSave(0);toast(`הוסרו ${hits.length} מקומות. כדאי להריץ שוב סדר והמלצות תחבורה בימים שהשתנו`);
});
$('aiFillAddrGo').addEventListener('click',async()=>{
 readInputs();const days=draftDays.filter(dayHasContent);
 const missing=days.reduce((n,d)=>n+(d.places||[]).filter(x=>!String(x.address||'').trim()).length,0);
 const status=$('aiBuildStatus');
 if(!missing){toast('לכל המקומות כבר יש כתובת');return}
 const go=$('aiFillAddrGo');go.disabled=true;$('aiBuildGo').disabled=true;aiBar(true);
 try{
  const dest=$('aiDest').value.trim()||$('tripName').value.trim()||'הטיול';
  const r=await enrichDays(days,dest,status);
  const left=days.reduce((n,d)=>n+(d.places||[]).filter(x=>!String(x.address||'').trim()).length,0);
  status.textContent=r.error?`השלמת הכתובות הופסקה (${r.error}). הושלמו ${r.filled} מתוך ${missing}.`:`הושלמו כתובות ל-${r.filled} מתוך ${missing} מקומות${left?` · ${left} מקומות נשארו בלי כתובת (מסומנים ב-⚠️) – אפשר להשתמש ב„זהה מקום עם Gemini”`:''}.`;
  toast(status.textContent);renderDays();scheduleAutoSave(0);
 }catch(err){status.textContent=err.message||'שגיאה';toast(status.textContent)}
 finally{go.disabled=false;$('aiBuildGo').disabled=false;aiBar(false)}
});
$('aiBuildToggle').addEventListener('click',()=>toggleAiBuilder());
$('aiBuildGo').addEventListener('click',buildTripWithAI);
async function findPlace(di,pi){
 readInputs();const p=draftDays[di]?.places[pi];if(!p)return;
 const query=(p.searchText||p.name||p.address||'').trim();if(!query){toast('הקלד או אמור תחילה שם מקום או כתובת');return}
 const status=$(`searchStatus${di}-${pi}`);status.textContent='Gemini מזהה את המקום…';
 try{
  const raw=await gemini(`אתה מסייע בזיהוי מקומות לטיול. זהה את המקום הבא לפי שם החיפוש: "${query}". המשתמש דובר עברית ומחפש בעיקר מקומות בישראל אך ייתכן שגם בעולם. החזר אובייקט JSON בלבד, ללא Markdown, עם השדות: name (השם הרשמי/המוכר של המקום; אם המקום מחוץ לישראל – השם בעברית ואחריו השם באנגלית או בשפה המקומית בסוגריים, למשל: חוף פאפוס (Paphos Beach)), town (עיר או יישוב), address (כתובת הרחוב המלאה אם ידועה; אם אין למקום כתובת רחוב, החזר את המיקום הטוב ביותר שאתה מכיר: רחוב סמוך, אגם, שכונה או אזור, באנגלית, למשל Hoan Kiem Lake, Hoan Kiem, Hanoi, Vietnam; ריק רק אם אין לך מושג), summary (משפט קצר שמסביר מהו המקום), confidence ("high","medium" או "low"), website (כתובת האתר הרשמי של המקום, מתחילה ב-https://, רק אם אתה בטוח בה; אחרת מחרוזת ריקה. אל תמציא קישור). אל תמציא פרטים. אם יש כמה מקומות אפשריים או שאין זיהוי בטוח, ציין זאת ב-summary והשתמש ב-confidence נמוך. אין צורך בקואורדינטות.`,{search:true});
  const obj=extractJson(raw);
  if(obj.name)p.name=String(obj.name);if(safeHttp(obj.website)&&!safeHttp(p.website))p.website=safeHttp(obj.website);if(obj.town)p.town=String(obj.town);if(obj.address)p.address=String(obj.address);
  p.searchText=query;p.detailsVisible=true;p.expanded=true;renderDays();scheduleAutoSave(0);
  const st=$(`searchStatus${di}-${pi}`);if(st)st.textContent=`זוהה: ${obj.summary||'הפרטים מולאו. בדוק שהם מתאימים.'} · רמת ביטחון: ${obj.confidence||'לא צוינה'}`;
 }catch(err){status.textContent=err.message;toast(err.message)}
}
async function askAboutPlace(di,pi){
 readInputs();const p=draftDays[di]?.places[pi];if(!p)return;
 const question=$(`aiQuestion${di}-${pi}`)?.value.trim();
 if(!question){toast('כתוב שאלה על המקום');return}
 const answer=$(`aiAnswer${di}-${pi}`);answer.textContent='Gemini מכין תשובה…';
 const hist=Array.isArray(p.aiChat)?p.aiChat.slice(-6):[];
 const dayCtx=(draftDays[di].places||[]).filter(x=>x!==p).map(x=>x.name||x.searchText).filter(Boolean).slice(0,8).join(', ');
 const chatText=`${dayCtx?`שאר המקומות באותו יום בטיול: ${dayCtx}. `:''}${hist.length?`זו המשך שיחה. השיחה עד כה:\n${hist.map(h=>`שאלה: ${h.q}\nתשובה: ${h.a}`).join('\n')}\nהתייחס לשיחה הקודמת כשהשאלה החדשה מתייחסת אליה (למשל "ומה לגבי זה?"). `:''}`;
 try{
  const raw=await gemini(`ענה בעברית ובאופן שימושי למטייל. המקום: ${p.name||'לא צוין'}, יישוב: ${p.town||'לא צוין'}, כתובת: ${p.address||'לא צוינה'}. ${chatText}שאלת המשתמש: ${question}. אם אינך בטוח בפרט עדכני כגון שעות פתיחה, מחיר או מצב פעילות, ציין שצריך לבדוק מול מקור רשמי. בנוסף, אם בתשובה מופיעים שמות של מקומות ממשיים שאפשר לבקר בהם (למשל מסעדות, מוזיאונים, אתרים ונקודות עניין), החזר אותם בנפרד כמועמדים להוספה לטיול. אל תכלול מושגים כלליים או מקומות שאינך בטוח שקיימים. החזר JSON בלבד: {"answer":"תשובה מלאה בעברית, ללא Markdown מורכב","candidates":[{"name":"שם המקום","town":"עיר","address":"כתובת רק אם ידועה בביטחון, אחרת ריק","description":"תיאור קצר"}]}. אם אין מועמדים החזר candidates ריק. אל תמציא כתובות.`);
  const obj=parseGeminiJson(raw);
  p.aiAnswer=JSON.stringify(obj);p.aiChat=[...hist,{q:question,a:String(obj.answer||'').slice(0,1500)}].slice(-8);renderAiAnswer(answer,p.aiAnswer,di);scheduleAutoSave(0);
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
  for(let i=event.resultIndex;i<event.results.length;i++){const t=event.results[i][0]?.transcript||'';if(event.results[i].isFinal)finalText+=t;else interim+=t;}
  const value=(finalText||interim).trim();
  if(value){
   input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
   const p=draftDays[di]?.places[pi];if(p){p.searchText=value;const links=input.closest('.place-editor')?.querySelector('.place-links');if(links)links.innerHTML=navLinks(p);const title=input.closest('.place')?.querySelector('.place-title');if(title&&p&&!p.detailsVisible)title.textContent=value;}
  }
 };
 recognition.onerror=event=>{if(status)status.textContent=event.error==='not-allowed'?'נדרשת הרשאת מיקרופון': 'לא ניתן לבצע הכתבה. אפשר לנסות שוב.'};
 recognition.onend=()=>{button.classList.remove('recording');button.textContent='🎙️';if(status&&status.textContent==='מקשיב… דבר עכשיו')status.textContent='';if(activeRecognition===recognition)activeRecognition=null};
 try{recognition.start()}catch{activeRecognition=null;button.classList.remove('recording');button.textContent='🎙️';if(status)status.textContent='לא ניתן להפעיל מיקרופון כרגע'}
}
function startVoiceForField(input,button,status){
 const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SpeechRecognition){toast('הכתבה קולית אינה נתמכת בדפדפן הזה. אפשר להשתמש בהקלדה או בהכתבה של המקלדת.');return}
 if(activeRecognition){try{activeRecognition.stop()}catch{};activeRecognition=null;return}
 if(!input)return;
 const recognition=new SpeechRecognition();activeRecognition=recognition;recognition.lang='he-IL';recognition.interimResults=true;recognition.continuous=false;recognition.maxAlternatives=1;
 button.classList.add('recording');button.textContent='■';if(status)status.textContent='מקשיב… דבר עכשיו';
 recognition.onresult=event=>{let finalText='',interim='';for(let i=event.resultIndex;i<event.results.length;i++){const t=event.results[i][0]?.transcript||'';if(event.results[i].isFinal)finalText+=t;else interim+=t;}const value=(finalText||interim).trim();if(value){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}};
 recognition.onerror=event=>{if(status)status.textContent=event.error==='not-allowed'?'נדרשת הרשאת מיקרופון':'לא ניתן לבצע הכתבה. אפשר לנסות שוב.'};
 recognition.onend=()=>{button.classList.remove('recording');button.textContent='🎙️';if(status&&status.textContent==='מקשיב… דבר עכשיו')status.textContent='';if(activeRecognition===recognition)activeRecognition=null};
 try{recognition.start()}catch{activeRecognition=null;button.classList.remove('recording');button.textContent='🎙️';if(status)status.textContent='לא ניתן להפעיל מיקרופון כרגע'}
}
function speakAnswer(button){
 const box=button.closest('.ai-answer');const text=box?.querySelector('.ai-answer-text')?.textContent?.trim();
 if(!text){toast('אין תשובה להקראה');return}
 if(!('speechSynthesis'in window)||!('SpeechSynthesisUtterance'in window)){toast('הקראת טקסט אינה נתמכת בדפדפן הזה');return}
 if(window.speechSynthesis.speaking){window.speechSynthesis.cancel();button.textContent='🔊 הקרא תשובה';return}
 const utterance=new SpeechSynthesisUtterance(text);utterance.lang='he-IL';utterance.rate=0.95;
 const voices=window.speechSynthesis.getVoices();const hebrew=voices.find(v=>/^he(-|_)/i.test(v.lang));if(hebrew)utterance.voice=hebrew;
 utterance.onend=()=>{button.textContent='🔊 הקרא תשובה'};utterance.onerror=()=>{button.textContent='🔊 הקרא תשובה';toast('לא ניתן להקריא את התשובה במכשיר הזה')};button.textContent='■ עצור הקראה';window.speechSynthesis.speak(utterance);
}
$('newTripBtn').addEventListener('click',()=>openEditor());
$('closeEditor').addEventListener('click',closeEditor);
$('tripDetailsToggle').addEventListener('click',()=>{const fields=$('tripDetailsFields');fields.hidden=!fields.hidden;$('tripDetailsToggle').textContent=fields.hidden?'＋ פרטי הטיול':'− הסתר פרטי הטיול';$('tripDetailsToggle').setAttribute('aria-expanded',String(!fields.hidden));});
// שמירה אוטומטית מחליפה את כפתור השמירה הידני.

['tripName','tripStart','tripEnd','tripNotes'].forEach(id=>$(id).addEventListener('input',()=>scheduleAutoSave()));
$('tripStart').addEventListener('input',()=>{applyDates();if(openDayIdx===null&&!$('editor').hidden)renderDays()});
window.addEventListener('pagehide',()=>{if(!$('editor').hidden)persistDraft(false)});
$('shareTripBtn').addEventListener('click',()=>{readInputs();const t={id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),attachments:draftTripObj.attachments||[],days:draftDays};shareTrip(t)});
$('exportJsonBtn').addEventListener('click',()=>{readInputs();exportTripJson({id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),attachments:draftTripObj.attachments||[],days:draftDays,aiRequest:draftTripObj.aiRequest,brief:draftTripObj.brief||null})});
$('exportTripBtn').addEventListener('click',()=>{readInputs();exportTrip({id:editingId||uid(),name:$('tripName').value.trim()||'טיול ללא שם',start:$('tripStart').value,end:$('tripEnd').value,notes:$('tripNotes').value.trim(),attachments:draftTripObj.attachments||[],days:draftDays})});
$('days').addEventListener('input',e=>{
 const el=e.target;
 if(el.dataset.placeField){const d=+el.dataset.day,p=+el.dataset.placeIndex;if(draftDays[d]?.places[p]){draftDays[d].places[p][el.dataset.placeField]=el.value;if(el.dataset.placeField==='address')draftDays[d].places[p].addressApprox=false;const field=el.dataset.placeField;if(field==='website'){const b=el.closest('.place-editor')?.querySelector('[data-place-site]');if(b){const ok=!!safeHttp(el.value);b.classList.toggle('has',ok);b.title=ok?'פתח את אתר המקום':'אין קישור – הוסף בשדה „אתר המקום”'}}if(['searchText','name','town','address'].includes(field)){const card=el.closest('.place-editor');const links=card?.querySelector('.place-links');if(links)links.innerHTML=navLinks(draftDays[d].places[p]);const title=el.closest('.place')?.querySelector('.place-title');if(title&&(!draftDays[d].places[p].detailsVisible||field==='name'))title.textContent=draftDays[d].places[p].name||draftDays[d].places[p].searchText||`מיקום ${p+1} – טרם הוגדר`;refreshSegments(d);}}}
 if(el.dataset.dayDate!==undefined){const d=+el.dataset.dayDate;if(draftDays[d]){draftDays[d].date=el.value;if(d===0){$('tripStart').value=el.value;applyDates()}}}
 if(el.dataset.dayAnchor!==undefined){const d=+el.dataset.dayAnchor;if(draftDays[d]){draftDays[d].anchor=el.value;refreshSegments(d)}}
 if(el.dataset.dayEndAnchor!==undefined){const d=+el.dataset.dayEndAnchor;if(draftDays[d]){draftDays[d].endAnchor=el.value;refreshSegments(d)}}
 if(el.dataset.publicTransit!==undefined){const d=+el.dataset.publicTransit;if(draftDays[d]){draftDays[d].publicTransit=el.checked;renderDays()}}
 if(el.dataset.transportMode){const d=+el.dataset.transportDay;if(draftDays[d]){draftDays[d].transportModes=draftDays[d].transportModes||{walking:true,driving:true,transit:true};draftDays[d].transportModes[el.dataset.transportMode]=el.checked;renderDays();scheduleAutoSave(0)}return}
 scheduleAutoSave();
});
$('days').addEventListener('click',e=>{
 const gBtn=e.target.closest('[data-place-google]');
 if(gBtn){readInputs();const [d,pp]=gBtn.dataset.placeGoogle.split('-').map(Number);const pl=draftDays[d]?.places[pp];
  const q=[pl&&(pl.name||pl.searchText||pl.address),pl&&pl.town].filter(Boolean).join(' ').trim();
  if(!q){toast('הקלד שם מקום כדי לחפש בגוגל');return}
  window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`,'_blank','noopener');return}
 const sBtn=e.target.closest('[data-place-site]');
 if(sBtn){readInputs();const [d,pp]=sBtn.dataset.placeSite.split('-').map(Number);const pl=draftDays[d]?.places[pp];const u=safeHttp(pl&&pl.website);
  if(u)window.open(u,'_blank','noopener');
  else{
   const field=sBtn.closest('.place-editor')?.querySelector('[data-place-field="website"]');
   toast('מחפש אתר רשמי ב-Wikidata…');
   wikidataSite(pl).then(found=>{
    if(found){pl.website=found;renderDays();scheduleAutoSave(0);toast('נמצא אתר רשמי – נשמר בנקודת העניין. לחץ שוב על 🌐 לפתיחה');}
    else{toast('לא נמצא אתר אוטומטית. לחץ 🔎, העתק את הקישור מכרטיס האתר בגוגל והדבק בעזרת „📋 הדבק”');field?.focus()}
   }).catch(()=>{toast('החיפוש האוטומטי לא זמין כרגע. הדבק קישור ידנית');field?.focus()});
  }
  return}
 const anchApply=e.target.closest('[data-anchor-apply]');if(anchApply){applyAnchorToDays(anchApply.dataset.anchorApply);return}
 const coordBtn=e.target.closest('[data-paste-coords]');
 if(coordBtn){const [d,pp]=coordBtn.dataset.pasteCoords.split('-').map(Number);
  const apply=t=>{const c=parseCoordsText(t);if(!c){toast('לא נמצאו קואורדינטות. פתח את המקום במפות והעתק את הקישור המלא (לא קישור קצר של goo.gl), או הדבק "lat, lng"');return}
   readInputs();const pl=draftDays[d]?.places[pp];if(pl){pl.coords=c;renderDays();scheduleAutoSave(0);toast('המיקום הודבק ויישמש לכל המסלולים של המקום')}};
  (navigator.clipboard?.readText?navigator.clipboard.readText():Promise.reject()).then(apply).catch(()=>{const t=prompt('הדבק כאן קישור ממפות או קואורדינטות (lat, lng):');if(t)apply(t)});
  return}
 const verBtn=e.target.closest('[data-verify-place]');
 if(verBtn){const [d,pp]=verBtn.dataset.verifyPlace.split('-').map(Number);readInputs();const pl=draftDays[d]?.places[pp];if(pl){pl.verified=true;renderDays();scheduleAutoSave(0)}return}
 const clrBtn=e.target.closest('[data-clear-coords]');
 if(clrBtn){const [d,pp]=clrBtn.dataset.clearCoords.split('-').map(Number);readInputs();const pl=draftDays[d]?.places[pp];if(pl){delete pl.coords;renderDays();scheduleAutoSave(0)}return}
 const pasteBtn=e.target.closest('[data-paste-site]');
 if(pasteBtn){const [d,pp]=pasteBtn.dataset.pasteSite.split('-').map(Number);const pl=draftDays[d]?.places[pp];
  (navigator.clipboard?.readText?navigator.clipboard.readText():Promise.reject()).then(t=>{const u=safeHttp(String(t).trim());
   if(!u){toast('בלוח אין קישור תקין. העתק קישור שמתחיל ב-https://');return}
   readInputs();if(pl){pl.website=u;renderDays();scheduleAutoSave(0);toast('הקישור הודבק')}
  }).catch(()=>toast('אין הרשאת הדבקה. הדבק ידנית בשדה'));
  return}
 const attTog=e.target.closest('[data-att-toggle]');if(attTog){readInputs();const sc=attTog.dataset.attToggle;if(attOpen.has(sc))attOpen.delete(sc);else attOpen.add(sc);renderDays();return}
 const attDel=e.target.closest('[data-att-del]');
 if(attDel){readInputs();const holder=attHolder(attDel.dataset.attDel);const idx=+attDel.dataset.attIdx;const att=holder?.attachments?.[idx];
  if(att&&confirm(`להסיר את „${att.title||att.fileName||'הקובץ'}”?`)){deleteAttList([att]);holder.attachments.splice(idx,1);renderDays();scheduleAutoSave(0)}return}
 const attLink=e.target.closest('[data-att-link]');if(attLink){addAttachmentLink(attLink.dataset.attLink);return}
 const attPick=e.target.closest('[data-att-pick]');if(attPick){attTarget=attPick.dataset.attPick;$('attFile').click();return}
 const attPdf=e.target.closest('[data-att-pdf]');if(attPdf){if(attPdf.dataset.url)window.open(attPdf.dataset.url,'_blank');else toast('הקובץ אינו קיים במכשיר הזה');return}
 const attImg=e.target.closest('img[data-att-file]');if(attImg){if(attImg.src&&!attImg.classList.contains('att-missing'))showLightbox(attImg.src);else toast('התמונה אינה קיימת במכשיר הזה');return}
 const dayUp=e.target.closest('[data-day-up]');if(dayUp){moveDay(+dayUp.dataset.dayUp,-1);return}
 const dayDown=e.target.closest('[data-day-down]');if(dayDown){moveDay(+dayDown.dataset.dayDown,1);return}
 const dupDay=e.target.closest('[data-dup-day]');if(dupDay){duplicateDay(+dupDay.dataset.dupDay);return}
 const copyDay=e.target.closest('[data-copy-day]');if(copyDay){copyDayPlaces(+copyDay.dataset.copyDay);return}
 const showRoutes=e.target.closest('[data-show-routes]');
 if(showRoutes){
  const d=+showRoutes.dataset.showRoutes;
  if(draftDays[d]){
   draftDays[d].routesVisible=!draftDays[d].routesVisible;
   renderDays();
  }
  return;
 }
 const routeToggle=e.target.closest('[data-toggle-route]');if(routeToggle){readInputs();const d=+routeToggle.dataset.toggleRoute;if(draftDays[d]){draftDays[d].routeCollapsed=!draftDays[d].routeCollapsed;renderDays();scheduleAutoSave(0)}return}
 const routeMode=e.target.closest('[data-route-mode]');if(routeMode){const d=+routeMode.dataset.routeDay;if(draftDays[d]){draftDays[d].segmentModes=draftDays[d].segmentModes||{};draftDays[d].segmentModes[routeMode.dataset.routeKey]=routeMode.dataset.routeMode;window.open(routeMode.dataset.routeUrl,'_blank','noopener');renderDays();scheduleAutoSave(0)}return}
 const pickBtn=e.target.closest('[data-pick-mode]');
 if(pickBtn){
  const box=pickBtn.closest('[data-seg]');const [di,si]=(box?.dataset.seg||'').split('-').map(Number);
  readInputs();const day=draftDays[di];if(!day)return;const items=dayItems(day);if(!items[si]||!items[si+1])return;
  const key=`${items[si].id}__${items[si+1].id}`;const mode=pickBtn.dataset.pickMode;
  day.segmentRecommendations=day.segmentRecommendations||{};
  if(day.segmentRecommendations[key]===mode)return;
  day.segmentRecommendations[key]=mode;day.segmentUserModes=day.segmentUserModes||{};day.segmentUserModes[key]=true;
  if(day.segmentMinutes)delete day.segmentMinutes[key];if(day.segmentManualMinutes)delete day.segmentManualMinutes[key]; // הזמן היה לאמצעי אחר
  renderDays();scheduleAutoSave(0);toast('נבחר אמצעי אחר. אפשר להזין זמן נסיעה עם ✎');return;
 }
 const phFind=e.target.closest('[data-photo-find]');
 if(phFind){const [d,pp]=phFind.dataset.photoFind.split('-').map(Number);readInputs();const pl=draftDays[d]?.places[pp];if(!pl)return;phFind.disabled=true;phFind.textContent='מחפש תמונות…';const shown=(pl.photos||[]).filter(x=>!x.manual).map(x=>x.url);pl.photoSeen=[...new Set([...(pl.photoSeen||[]),...shown])];fetchPlacePhotos(pl,pl.photoSeen).then(ph=>{if(!ph.length){const hadSome=pl.photoSeen.length>0;pl.photoSeen=[];toast(hadSome?'אין עוד תמונות חדשות למקום הזה. החיפוש הבא יתחיל מחדש':'לא נמצאו תמונות למקום הזה')}else{pl.photos=[...(pl.photos||[]).filter(x=>x.manual),...ph];pl.photoSeen=[...new Set([...pl.photoSeen,...ph.map(x=>x.url)])];scheduleAutoSave(0)}renderDays()}).catch(()=>{toast('לא ניתן להביא תמונות כרגע (אין חיבור?)');renderDays()});return}
 const phAdd=e.target.closest('[data-photo-add]');
 if(phAdd){const [d,pp]=phAdd.dataset.photoAdd.split('-').map(Number);const box=phAdd.closest('.photo-add');const url=safeHttp(box.querySelector('.photo-url').value.trim());const cap=box.querySelector('.photo-cap').value.trim();if(!url){toast('הדבק קישור תקין לתמונה (https://…)');return}readInputs();const pl=draftDays[d]?.places[pp];if(!pl)return;pl.photos=[{url,title:cap||'תמונה שלי',page:url,manual:true},...(pl.photos||[])];renderDays();scheduleAutoSave(0);return}
 const phDel=e.target.closest('[data-photo-del]');
 if(phDel){const [d,pp,i]=phDel.dataset.photoDel.split('-').map(Number);readInputs();const pl=draftDays[d]?.places[pp];if(pl&&pl.photos){const [gone]=pl.photos.splice(i,1);if(gone&&!gone.manual)pl.photoSeen=[...new Set([...(pl.photoSeen||[]),gone.url])];renderDays();scheduleAutoSave(0)}return}
 const splitBtn=e.target.closest('[data-split-flight]');
 if(splitBtn){const box=splitBtn.closest('[data-seg]');const [di,si]=(box?.dataset.seg||'').split('-').map(Number);splitFlight(di,si,splitBtn);return}
 const etaBtn=e.target.closest('[data-edit-eta]');
 if(etaBtn){
  const box=etaBtn.closest('[data-seg]');const [di,si]=(box?.dataset.seg||'').split('-').map(Number);
  readInputs();const day=draftDays[di];if(!day)return;
  const items=dayItems(day);if(!items[si]||!items[si+1])return;
  const key=`${items[si].id}__${items[si+1].id}`;const cur=segMinutes(day,key);
  const ans=prompt('זמן הנסיעה בפועל, בדקות (347) או בשעות:דקות (5:47).\nאפשר להעתיק מגוגל מפות. השאר ריק כדי לחזור להערכת ה-AI.',cur?(cur.m>=60?`${Math.floor(cur.m/60)}:${String(cur.m%60).padStart(2,'0')}`:String(cur.m)):'');
  if(ans===null)return;
  day.segmentManualMinutes=day.segmentManualMinutes||{};
  if(!ans.trim())delete day.segmentManualMinutes[key];
  else{const m=parseDuration(ans);if(!(m>0&&m<=2880)){toast('לא הבנתי את הזמן. הקלד למשל 45 או 5:47');return}day.segmentManualMinutes[key]=m}
  renderDays();scheduleAutoSave(0);return;
 }
 const recommend=e.target.closest('[data-recommend-day]');if(recommend){recommendModes(+recommend.dataset.recommendDay);return}
 const organize=e.target.closest('[data-organize-day]');if(organize){organizeDay(+organize.dataset.organizeDay);return}
 const up=e.target.closest('[data-move-up]');if(up){const [d,p]=up.dataset.moveUp.split('-').map(Number);movePlace(d,p,-1);return}
 const down=e.target.closest('[data-move-down]');if(down){const [d,p]=down.dataset.moveDown.split('-').map(Number);movePlace(d,p,1);return}
 const move=e.target.closest('[data-move-day]');if(move){const [d,p]=move.dataset.moveDay.split('-').map(Number);movePlaceToDay(d,p);return}
 const candidate=e.target.closest('[data-add-ai-candidate]');if(candidate){addAiCandidate(candidate);return}
 const voice=e.target.closest('[data-voice]');if(voice){const [d,p]=voice.dataset.voice.split('-').map(Number);startVoiceInput(d,p,voice);return}
 const dayVoice=e.target.closest('[data-voice-day]');if(dayVoice){const [kind,index]=dayVoice.dataset.voiceDay.split('-');const d=Number(index);const selector=kind==='start'?`[data-day-anchor="${d}"]`:`[data-day-end-anchor="${d}"]`;startVoiceForField(document.querySelector(selector),dayVoice,$(kind==='start'?`dayVoiceStatus${d}`:`dayVoiceStatusEnd${d}`));return}
 const questionVoice=e.target.closest('[data-voice-question]');if(questionVoice){const [d,p]=questionVoice.dataset.voiceQuestion.split('-').map(Number);startVoiceForField($(`aiQuestion${d}-${p}`),questionVoice,$(`questionVoiceStatus${d}-${p}`));return}
 const speak=e.target.closest('[data-speak-answer]');if(speak){speakAnswer(speak);return}
 const find=e.target.closest('[data-find-place]');if(find){const [d,p]=find.dataset.findPlace.split('-').map(Number);findPlace(d,p);return}
 const ask=e.target.closest('[data-ask-place]');if(ask){const [d,p]=ask.dataset.askPlace.split('-').map(Number);askAboutPlace(d,p);return}
 const add=e.target.closest('[data-add-place]');if(add){addPlace(+add.dataset.addPlace);return}
 const addDayAfter=e.target.closest('[data-add-day-after]');if(addDayAfter){addDay(false);return}
 const stepBtn=e.target.closest('[data-day-step]');if(stepBtn){const nd=openDayIdx+Number(stepBtn.dataset.dayStep);if(openDayIdx!==null&&draftDays[nd])showDay(nd);return}
 const backDays=e.target.closest('[data-back-days]');if(backDays){backToDays();return}
 const toggleDay=e.target.closest('[data-toggle-day]');if(toggleDay){showDay(+toggleDay.dataset.toggleDay);return}
 const rmDay=e.target.closest('[data-remove-day]');if(rmDay){readInputs();const d=+rmDay.dataset.removeDay;if(confirm(`להסיר את יום ${d+1} וכל המקומות שבו?`)){const [gone]=draftDays.splice(d,1);deleteDayFiles(gone);applyDates();renderDays();scheduleAutoSave(0)}return}
 const rm=e.target.closest('[data-remove-place]');if(rm){readInputs();const [d,p]=rm.dataset.removePlace.split('-').map(Number);const [gone]=draftDays[d].places.splice(p,1);deleteFilesOf(gone?[gone]:[]);renderDays();scheduleAutoSave(0);return}
 const close=e.target.closest('[data-close-place]');if(close){readInputs();const [d,p]=close.dataset.closePlace.split('-').map(Number);draftDays[d].places[p].expanded=false;renderDays();scheduleAutoSave(0);return}
 const toggle=e.target.closest('[data-toggle-place]');if(toggle){readInputs();const [d,p]=toggle.dataset.togglePlace.split('-').map(Number);const willOpen=!draftDays[d].places[p].expanded;draftDays.forEach(dd=>(dd.places||[]).forEach(pl=>{pl.expanded=false}));draftDays[d].places[p].expanded=willOpen;renderDays();scheduleAutoSave(0);return}
});
$('tripList').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.edit){const t=trips.find(x=>x.id===b.dataset.edit);if(t)openEditor(t)}
 if(b.dataset.share){const t=trips.find(x=>x.id===b.dataset.share);if(t)shareTrip(t)}
 if(b.dataset.export){const t=trips.find(x=>x.id===b.dataset.export);if(t)exportTrip(t)}
 if(b.dataset.delete){const t=trips.find(x=>x.id===b.dataset.delete);if(t&&confirm(`למחוק את הטיול „${t.name}”?`)){deleteAttList(t.attachments);(t.days||[]).forEach(deleteDayFiles);trips=trips.filter(x=>x.id!==t.id);persist();render()}}
});
$('importBtn').addEventListener('click',()=>$('importFile').click());
$('attFile').addEventListener('change',async e=>{
 const files=[...e.target.files];e.target.value='';const tg=attTarget;attTarget=null;
 if(!tg||!files.length)return;
 readInputs();const place=attHolder(tg);if(!place)return;
 place.attachments=place.attachments||[];let added=0;
 for(const f of files){try{place.attachments.push(await storeAttachmentFile(f));added++}catch(err){toast(err.message||'לא ניתן לשמור את הקובץ')}}
 if(added){renderDays();scheduleAutoSave(0);toast(added===1?'הקובץ נוסף':`${added} קבצים נוספו`)}
});
async function readTripFromFile(file){
 const text=await file.text();
 const looksHtml=/\.html?$/i.test(file.name||'')||/^\s*(<!doctype html|<html)/i.test(text.replace(/^﻿/,''));
 let obj;
 if(looksHtml){
  const m=text.match(/#share=([A-Za-z0-9_-]+)/);
  if(!m){const err=new Error('no-link');err.userMessage='בקובץ ה-HTML לא נמצא קישור טיול. ודא שזה קובץ שיוצא מהיומן.';throw err}
  obj=JSON.parse(await decompressFromBase64Url(m[1]));
 }else obj=JSON.parse(text);
 if(obj.format==='travel-journal-backup-v1'&&Array.isArray(obj.trips))return {backup:true,trips:obj.trips};
 if(!['travel-journal-trip-v1','travel-journal-trip-v2'].includes(obj.format)||!obj.trip)throw new Error('bad format');
 return {backup:false,trip:obj.trip};
}
$('importFile').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const res=await readTripFromFile(file);
  if(res.backup){
   if(confirm(`לשחזר ${res.trips.length} טיולים מהגיבוי?\nטיול קיים עם אותו מזהה יוחלף בגרסה שבגיבוי; שאר הטיולים לא יימחקו.`)){
    toast('משחזר…');const n=await restoreBackup(res.trips);toast(`שוחזרו ${res.trips.length} טיולים ו-${n} קבצים מצורפים`);
   }
  }else{const nt=normalizeImportedTrip(res.trip);nt.fromFile=true;trips.unshift(nt);persist();render();toast('הטיול יובא בהצלחה')}
 }catch(err){toast(err.userMessage||`הקובץ אינו קובץ טיול תקין (${err.name||'שגיאה'}: ${String(err.message||'').slice(0,60)})`)}
 e.target.value='';
});
$('backupBtn').addEventListener('click',async()=>{
 if(!trips.length){toast('אין טיולים לגיבוי');return}
 toast('מכין גיבוי…');
 try{
  const {backup,files}=await buildBackup();
  downloadBlob(new Blob([JSON.stringify(backup)],{type:'application/json'}),`גיבוי יומן טיולים ${new Date().toISOString().slice(0,10)}.json`);
  toast(`הגיבוי נוצר: ${trips.length} טיולים, ${files} קבצים מצורפים`);
 }catch(err){console.error(err);toast('לא ניתן ליצור גיבוי')}
});
// שדות טקסט מתרחבים לפי התוכן (רק שדות גלויים; מוסתרים מחושבים כשנפתחים)
function growTa(t){if(!t.offsetParent)return;t.style.height='auto';const h=t.scrollHeight+(t.offsetHeight-t.clientHeight);t.style.height=Math.min(h,Math.round(innerHeight*0.7))+'px';t.style.overflowY=h>innerHeight*0.7?'auto':'hidden'}
let growQ=false;function growAll(){if(growQ)return;growQ=true;requestAnimationFrame(()=>{growQ=false;document.querySelectorAll('textarea').forEach(growTa)})}
document.addEventListener('input',e=>{if(e.target.tagName==='TEXTAREA')growTa(e.target)});
document.addEventListener('toggle',growAll,true);document.addEventListener('click',()=>setTimeout(growAll,0),true);
new MutationObserver(growAll).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
window.addEventListener('resize',growAll);growAll();
render();handleShareHash();
if('serviceWorker'in navigator)navigator.serviceWorker.register('../service-worker.js').catch(()=>{});
})();
