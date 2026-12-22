/* Safety net. Plain script, loads before everything else and depends on nothing.
   If the app hasn't drawn itself in time, or crashes while starting, this shows a repair screen instead of a blank one. */
(function(){
  "use strict";
  var up=false, shown=false, KEY="ll.errlog";
  function log(msg){ try{ var a=JSON.parse(localStorage.getItem(KEY)||"[]"); a.unshift({t:new Date().toISOString(),m:String(msg).slice(0,300)}); localStorage.setItem(KEY,JSON.stringify(a.slice(0,15))); }catch(e){} }
  function repair(){
    var jobs=[];
    try{ if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function(r){ return Promise.all(r.map(function(x){ return x.unregister(); })); })); }catch(e){}
    try{ if (window.caches) jobs.push(caches.keys().then(function(k){ return Promise.all(k.map(function(n){ return caches.delete(n); })); })); }catch(e){}
    var go=function(){ location.replace(location.pathname+"?r="+Date.now()); };
    Promise.all(jobs).then(go,go); setTimeout(go,4000);
  }
  function button(label, fn, main){ var b=document.createElement("button"); b.className="btn wide"+(main?" primary":""); b.textContent=label; b.addEventListener("click",function(){ fn(b); }); return b; }
  function show(){
    if (up||shown) return; shown=true;
    var box=document.getElementById("app"); if (!box) return;
    var c=document.createElement("section"); c.className="card"; var h=document.createElement("h2"); h.textContent="Lift Log didn't start"; var p=document.createElement("p"); p.textContent="Your workouts are safe on this phone. Repair downloads a fresh copy of the app and leaves your workouts alone.";
    c.appendChild(h); c.appendChild(p);
    c.appendChild(button("Repair the app", function(b){ if (navigator.onLine===false){ b.textContent="Connect to the internet, then tap again"; return; } b.textContent="Repairing…"; repair(); }, true));
    c.appendChild(button("Try again", function(){ location.reload(); }));
    c.appendChild(button("Copy my workouts", function(b){ var t=localStorage.getItem("ll.sessions")||"[]"; if (navigator.clipboard) navigator.clipboard.writeText(t).then(function(){ b.textContent="Copied"; },function(){ b.textContent="Couldn't copy"; }); }));
    box.textContent=""; box.appendChild(c);
  }
  window.LL={ log:log, repair:repair, ready:function(){ up=true; } };
  window.addEventListener("error", function(e){
    if (e.target && e.target!==window && e.target.tagName==="SCRIPT"){ log("load failed: "+e.target.src); show(); return; }
    if (e.message) log(e.message+" @"+(e.filename||"").split("/").pop()+":"+e.lineno); if (!up && e.message) show();
  }, true);
  window.addEventListener("unhandledrejection", function(e){ log("promise: "+(e.reason&&e.reason.message||e.reason)); });
  setTimeout(show, 7000);
})();
