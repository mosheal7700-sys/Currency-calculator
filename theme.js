/* מצב יום/לילה משותף לכל הדפים (נשמר במכשיר). טעינה בראש הדף כדי למנוע הבהוב */
(function(){
 var KEY='travelThemeV1';
 function saved(){try{return localStorage.getItem(KEY)}catch(e){return null}}
 function isDark(){return document.documentElement.classList.contains('dark')}
 var st=document.createElement('style');
 st.textContent='html.dark{filter:invert(.92) hue-rotate(180deg);background:#fff}'
  +'html.dark img,html.dark video,html.dark iframe,html.dark .no-invert,html.dark .top{filter:invert(1) hue-rotate(180deg)}'
  +'.theme-btn{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:8px 13px;font:600 .9rem system-ui;cursor:pointer;color:#26364d}';
 document.head.appendChild(st);
 function apply(d){
  document.documentElement.classList.toggle('dark',d);
  var m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',d?'#0d1b33':'#173b75');
  document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.textContent=d?'☀️ מצב יום':'🌙 מצב לילה';b.setAttribute('aria-pressed',String(d))});
 }
 apply(saved()==='dark');
 var FK='travelFontV1',FS=['100%','112.5%','125%'],FN=['רגיל','גדול','גדול מאוד'];
 function fsaved(){try{var n=parseInt(localStorage.getItem(FK),10);return n>=0&&n<3?n:0}catch(e){return 0}}
 function fapply(n){document.documentElement.style.fontSize=FS[n];document.querySelectorAll('[data-font-toggle]').forEach(function(b){b.textContent='🔠 גודל כתב: '+FN[n]})}
 fapply(fsaved());
 window.toggleFont=function(){var n=(fsaved()+1)%3;try{localStorage.setItem(FK,String(n))}catch(e){}fapply(n)};
 window.toggleTheme=function(){var d=!isDark();try{localStorage.setItem(KEY,d?'dark':'light')}catch(e){}apply(d)};
 document.addEventListener('DOMContentLoaded',function(){
  apply(isDark());fapply(fsaved());
  document.querySelectorAll('[data-font-toggle]').forEach(function(b){b.addEventListener('click',window.toggleFont)});
  document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.addEventListener('click',window.toggleTheme)});
 });
})();
