// Rest timer. On screen it rings by itself. With the phone locked, the worker in push-worker/ sends a notification.
import { LS } from "./store.js";
import { PUSH_URL } from "./config.js";
import { mmss, buzz, toast } from "./ui.js";
const $=id=>document.getElementById(id), bar=$("restbar"), clock=$("restclock"), lbl=$("restlbl"), mini=$("hdrrest");
let rest=null, tick=0, rang=false, ctx=null, cancelled=false;
export const push = { sub:LS.get("push",null), bad:"" };
export const pushReady = () => !!PUSH_URL && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const pushOn = () => pushReady() && !!push.sub && Notification.permission==="granted";

/* ---------- bell ---------- */
export function unlock(){ try{ if (navigator.audioSession) navigator.audioSession.type = LS.get("loudDing",false) ? "playback" : "transient"; ctx ||= new (window.AudioContext||window.webkitAudioContext)(); if (ctx.state!=="running") ctx.resume(); }catch(e){ ctx=null; } }
document.addEventListener("pointerdown", ()=>{ if (ctx && ctx.state!=="running") ctx.resume().catch(()=>{}); }, {passive:true});
export function ding(){
  if (!ctx) return; try{ if (ctx.state!=="running") ctx.resume(); const t0=ctx.currentTime+.02, m=ctx.createGain(); m.gain.value=.9; m.connect(ctx.destination);
    for (const [ratio,amp,dec] of [[1,.55,2.2],[2,.22,1.6],[2.76,.28,1.2],[5.4,.12,.6],[8.93,.06,.35]]){ const o=ctx.createOscillator(), g=ctx.createGain(); o.frequency.value=1046.5*ratio; g.gain.setValueAtTime(.0001,t0); g.gain.exponentialRampToValueAtTime(amp,t0+.005); g.gain.exponentialRampToValueAtTime(.0001,t0+dec); o.connect(g); g.connect(m); o.start(t0); o.stop(t0+dec+.05); } }catch(e){}
}

/* ---------- worker calls ---------- */
async function call(path, body){ const c=new AbortController(), k=setTimeout(()=>c.abort(),8000); try{ const r=await fetch(PUSH_URL+path,{ method:"POST", keepalive:true, signal:c.signal, headers:{"content-type":"application/json"}, body:JSON.stringify({ token:LS.get("pushKey",null), ...body }) }); if (!r.ok) throw new Error("http "+r.status); return r.json(); } finally{ clearTimeout(k); } }
const b64u = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c=>c.charCodeAt(0));
export async function enablePush(){
  if (!pushReady()) throw new Error("Open Lift Log from your home screen first.");
  if (await Notification.requestPermission()!=="granted") throw new Error("Notifications are off. Turn them on in iPhone Settings → Notifications → Lift Log.");
  if (!LS.get("pushKey",null)){ const p=await fetch(PUSH_URL+"/pair",{method:"POST"}); if (p.status===409) throw new Error("The timer is paired with an older install. Ask Claude to reset it."); if (!p.ok) throw new Error("The timer service didn't answer."); LS.set("pushKey",(await p.json()).token); }
  const reg=await navigator.serviceWorker.ready, k=await (await fetch(PUSH_URL+"/key")).json(), old=await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
  const s=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:b64u(k.key) }); push.sub=s.toJSON(); push.bad=""; LS.set("push",push.sub);
}
export async function disablePush(){ try{ await call("/cancel",{sub:push.sub}); const r=await navigator.serviceWorker.ready; await (await r.pushManager.getSubscription())?.unsubscribe(); }catch(e){} push.sub=null; LS.set("push",null); }
export const testPush = () => call("/timer",{ sub:push.sub, seconds:10, label:"Test" });
let seq=Promise.resolve();
function schedule(){ if (!pushOn()||!rest) return; cancelled=false; const r=rest; seq=seq.then(()=>{ const s=Math.round((r.end-Date.now())/1000); if (rest!==r||s<3) return; return call("/timer",{ sub:push.sub, seconds:s, label:r.name }); }).then(()=>{ push.bad=""; }).catch(()=>{ if (!push.bad) toast("Locked-phone alert didn't set. Keep the app open for the bell."); push.bad="Couldn't reach the timer service last time."; }); }
function cancelPush(){ if (!pushOn()||cancelled) return; cancelled=true; seq=seq.then(()=>call("/cancel",{sub:push.sub})).catch(()=>{}); }

/* ---------- timer ---------- */
export function startRest(sec, name){ unlock(); if (!(sec>0)) return; rest={ end:Date.now()+sec*1000, name }; rang=false; LS.set("rest",rest); run(); schedule(); }
function run(){ bar.hidden=false; document.body.classList.add("resting"); clearInterval(tick); tick=setInterval(draw,250); draw(); }
export function stopRest(){ if (rest) cancelPush(); rest=null; LS.set("rest",null); clearInterval(tick); bar.hidden=true; bar.classList.remove("over"); document.body.classList.remove("resting"); }
function draw(){
  if (!rest) return; const left=(rest.end-Date.now())/1000, over=left<0, t=over?"+"+mmss(-left):mmss(left);
  clock.textContent=t; mini.textContent=t; mini.classList.toggle("over",over); bar.classList.toggle("over",over); lbl.textContent=over?"Go. Next set.":rest.name;
  if (left<2.5 && document.visibilityState==="visible") cancelPush();              // app is open, so the bell handles it
  if (over && !rang){ rang=true; if (left>-3){ ding(); buzz([200,100,200]); } }
  if (left<-900) stopRest();
}
export function resumeRest(){ const r=LS.get("rest",null); if (r?.end && r.end>Date.now()-600000){ rest=r; rang=r.end<Date.now(); run(); } else LS.set("rest",null); }
$("rest-skip").addEventListener("click", stopRest);
$("rest-add").addEventListener("click", ()=>{ if (!rest) return; rest={ ...rest, end:Math.max(rest.end,Date.now())+30000 }; rang=false; LS.set("rest",rest); draw(); schedule(); });
$("rest-less").addEventListener("click", ()=>{ if (!rest) return; rest={ ...rest, end:Math.max(Date.now()+1000,rest.end-15000) }; LS.set("rest",rest); draw(); schedule(); });

/* ---------- keep the screen on during a workout ---------- */
let lock=null; export async function keepAwake(on){ try{ if (on && LS.get("awake",true) && document.visibilityState==="visible"){ if (!lock||lock.released) lock=await navigator.wakeLock?.request("screen"); } else if (lock){ await lock.release(); lock=null; } }catch(e){} }
