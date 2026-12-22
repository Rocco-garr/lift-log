// Everything that is saved: on the phone (localStorage, with a second copy in IndexedDB) and in the private backup repo.
import { DATA_REPO } from "./config.js";
export const clone = o => JSON.parse(JSON.stringify(o));
const pad = n => String(n).padStart(2,"0");
export const localDate = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const today = () => localDate(new Date());

/* ---------- second copy (IndexedDB) ---------- */
let dbp=null;
const db = () => dbp ||= new Promise((ok,no)=>{ const r=indexedDB.open("liftlog",1); r.onupgradeneeded=()=>r.result.createObjectStore("kv"); r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error); }).catch(()=>null);
async function idb(mode, fn){ const d=await db(); if (!d) return null; return new Promise(ok=>{ try{ const tx=d.transaction("kv",mode), q=fn(tx.objectStore("kv")); tx.oncomplete=()=>ok(q.result ?? null); tx.onerror=tx.onabort=()=>ok(null); }catch(e){ ok(null); } }); }
const MIRROR = new Set(["sessions","active","changes"]);
const pending = new Map(); let flushT=0;
function mirror(k, v){ pending.set(k, v); clearTimeout(flushT); flushT=setTimeout(flush, 150); }
export function flush(){ for (const [k,v] of pending) idb("readwrite", s=>v==null ? s.delete(k) : s.put(JSON.stringify(v), k)); pending.clear(); }

/* ---------- localStorage ---------- */
export const problems = { damaged:[], full:false };
export const LS = {
  get(k, d){ let raw=null; try{ raw=localStorage.getItem("ll."+k); if (raw==null) return d; const v=JSON.parse(raw); return v==null ? d : v; }
    catch(e){ if (raw!=null){ problems.damaged.push(k); try{ localStorage.setItem("ll."+k+".damaged", raw); }catch(_){} } return d; } },
  set(k, v){ try{ if (v==null) localStorage.removeItem("ll."+k); else localStorage.setItem("ll."+k, JSON.stringify(v)); problems.full=false; }catch(e){ problems.full=true; } if (MIRROR.has(k)) mirror(k, v); }
};
/* If the phone's fast storage lost or damaged something, bring it back from the second copy. Returns the names restored. */
export async function restoreFromMirror(){
  const back=[];
  for (const k of MIRROR){
    const raw=await idb("readonly", s=>s.get(k)); if (!raw) { if (S[k] && k!=="active") mirror(k, S[k]); continue; }
    let v; try{ v=JSON.parse(raw); }catch(e){ continue; }
    if (k==="sessions"){ const have=new Set(S.sessions.map(s=>s.id)), gone=new Set(LS.get("deleted",[])); const miss=cleanSessions(v).filter(s=>!have.has(s.id)&&!gone.has(s.id)); if (miss.length){ S.sessions.push(...miss); saveSessions(); back.push("workouts"); } }
    else if (k==="active"){ if (!S.active && problems.damaged.includes("active") && v?.status==="active"){ S.active=v; saveActive(); back.push("the workout in progress"); } }
    else if (problems.damaged.includes("changes") || localStorage.getItem("ll.changes")==null){ S.changes=cleanChanges(v); LS.set("changes", S.changes); back.push("your settings"); }
  }
  return back;
}

/* ---------- shape checks: nothing from storage or the network is trusted blindly ---------- */
const isDate = s => typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function cleanSession(s){
  if (!s || typeof s!=="object" || !/^[\w-]{1,60}$/.test(s.id||"") || !isDate(s.date) || !Array.isArray(s.exercises)) return null;
  s.templateName=String(s.templateName||"Workout"); s.startedAt=typeof s.startedAt==="string"?s.startedAt:s.date+"T12:00:00.000Z";
  s.exercises=s.exercises.filter(e=>e && typeof e.name==="string").map(e=>({ ...e, target:e.target||{}, sets:Array.isArray(e.sets)?e.sets.filter(x=>x && typeof x==="object"):[] }));
  return s;
}
export const cleanSessions = a => (Array.isArray(a)?a:[]).map(cleanSession).filter(Boolean);
export const blankChanges = () => ({ v:1, at:null, goal:"lean", protect:true, days:{}, workouts:[], exercises:{}, weights:[], quiet:{} });
const obj = o => o && typeof o==="object" && !Array.isArray(o) ? o : {}, arr = a => Array.isArray(a) ? a : [];
const GOAL_IDS = ["lean","strength","gain","cut","maintain","cardio"], okEx = e => e && typeof e.name==="string";
export function cleanChanges(c){
  c={ ...blankChanges(), ...obj(c) }; if (!GOAL_IDS.includes(c.goal)) c.goal="lean";
  c.days=Object.fromEntries(Object.entries(obj(c.days)).map(([k,d])=>[k,{ removed:arr(d?.removed), swaps:obj(d?.swaps), added:arr(d?.added).filter(okEx), order:arr(d?.order), tweaks:obj(d?.tweaks) }]));
  c.workouts=arr(c.workouts).filter(w=>w && w.id && Array.isArray(w.exercises)).map(w=>({ ...w, name:String(w.name||"My workout"), exercises:w.exercises.filter(okEx) }));
  c.exercises=obj(c.exercises); c.quiet=obj(c.quiet); c.weights=arr(c.weights).filter(p=>isDate(p?.d) && p.w>50 && p.w<700);
  return c;
}
function cleanPlan(p){ return p && Array.isArray(p.templates) && p.templates.length && p.templates.every(t=>t && typeof t.id==="string" && typeof t.name==="string" && Array.isArray(t.exercises) && t.exercises.every(okEx)) && p.library && typeof p.library==="object" ? p : null; }

/* ---------- live state ---------- */
export const S = {
  plan: cleanPlan(LS.get("plan", null)), catalog: null, ready: [],
  sessions: cleanSessions(LS.get("sessions", [])), active: LS.get("active", null),
  changes: cleanChanges(LS.get("changes", {})),
  token: LS.get("token", ""), shas: LS.get("shas", {}), syncMsg:"", syncBad:false
};
if (S.active && (S.active.status!=="active" || !Array.isArray(S.active.exercises))) S.active=null;
const byNewest = (a,b)=>(b.startedAt||"").localeCompare(a.startedAt||"");
S.sessions.sort(byNewest);
export function saveSessions(){ S.sessions.sort(byNewest); LS.set("sessions", S.sessions); }
export function saveActive(){ LS.set("active", S.active); }
export function saveChanges(){ S.changes.at=new Date().toISOString(); LS.set("changes", S.changes); LS.set("changesDirty", true); clearTimeout(saveChanges.t); saveChanges.t=setTimeout(()=>syncAll(), 4000); }
export const doneSessions = () => S.sessions.filter(s=>s.status==="done");
addEventListener("pagehide", flush); addEventListener("visibilitychange", ()=>{ if (document.visibilityState==="hidden") flush(); });
try{ navigator.storage?.persist?.(); }catch(e){}

/* ---------- plan and exercise files ---------- */
async function getJSON(u, opts){ const r=await fetch(u, opts); if (!r.ok) throw new Error("http "+r.status); return r.json(); }
export async function loadFiles(){
  const [c,w]=await Promise.all([getJSON("data/exercises.json"), getJSON("data/workouts.json")]); S.catalog=c; S.ready=w;
}
export async function loadPlan(){ try{ const p=cleanPlan(await getJSON("plan.json?t="+Date.now(), {cache:"no-store"})); if (p){ S.plan=p; LS.set("plan", p); return true; } }catch(e){ /* offline: keep the saved plan */ } return false; }

/* ---------- backup to the private repo ---------- */
const b64 = s => { const b=new TextEncoder().encode(s); let o=""; for (const x of b) o+=String.fromCharCode(x); return btoa(o); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,"")), c=>c.charCodeAt(0)));
async function gh(path, opts={}){
  const c=new AbortController(), k=setTimeout(()=>c.abort(), 20000);
  try{ return await fetch("https://api.github.com/repos/"+DATA_REPO+"/contents/"+path, { cache:"no-store", signal:c.signal, ...opts, headers:{ Accept:"application/vnd.github+json", Authorization:"Bearer "+S.token } }); } finally { clearTimeout(k); }
}
const why = r => new Error(r.status===401||r.status===403 ? "token" : r.status===404 ? "repo" : "http "+r.status);
async function put(path, obj, message, sha){
  const body=x=>JSON.stringify({ message, content:b64(JSON.stringify(obj,null,2)), ...(x?{sha:x}:{}) });
  let r=await gh(path,{method:"PUT",body:body(sha)});
  if (r.status===409||r.status===422){ const g=await gh(path); if (g.ok) r=await gh(path,{method:"PUT",body:body((await g.json()).sha)}); }
  if (!r.ok) throw why(r); return (await r.json()).content.sha;
}
export async function removeSession(id){
  S.sessions=S.sessions.filter(s=>s.id!==id); saveSessions(); LS.set("deleted", [...new Set([...LS.get("deleted",[]), id])].slice(-200));
  await dropRemote(id);
}
async function dropRemote(id){
  if (!S.token) return false;
  try{ const g=await gh("sessions/"+id+".json"); if (g.status===404) return true; if (!g.ok) return false; const r=await gh("sessions/"+id+".json",{method:"DELETE",body:JSON.stringify({message:"Remove workout "+id,sha:(await g.json()).sha})}); return r.ok; }catch(e){ return false; }
}
/* Newer copy wins, but weigh-ins from both sides are kept. */
export function mergeChanges(local, remote, dirty, firstTime){
  if (firstTime){                                                                 // new install: the backup is the truth, plus anything just added here
    const R=cleanChanges(remote), L=cleanChanges(local), ids=new Set(R.workouts.map(w=>w.id)), w=new Map([...R.weights,...L.weights].map(p=>[p.d,p]));
    return cleanChanges({ ...R, height:L.height||R.height, days:{...L.days,...R.days}, workouts:[...R.workouts,...L.workouts.filter(x=>!ids.has(x.id))], exercises:{...L.exercises,...R.exercises}, weights:[...w.values()].sort((a,b)=>a.d.localeCompare(b.d)) });
  }
  const win = dirty && (local.at||"")>=(remote.at||"") ? local : (remote.at||"")>(local.at||"") ? remote : local, lose = win===local ? remote : local;
  const w=new Map([...(lose.weights||[]), ...(win.weights||[])].filter(p=>isDate(p?.d)&&p.w>0).map(p=>[p.d,p])); for (const d of win.weightsGone||[]) w.delete(d);
  return cleanChanges({ ...win, weights:[...w.values()].sort((a,b)=>a.d.localeCompare(b.d)) });
}
let busy=false, again=false; export const onSync = { fn:()=>{} };
const say = (t,bad)=>{ S.syncMsg=t; S.syncBad=!!bad; onSync.fn(false); };
export async function syncAll(){
  if (!S.token){ say(navigator.onLine===false ? "Offline" : "Saved on this phone only", false); return; }
  if (busy){ again=true; return; } busy=true; say("Backing up…"); let changed=false;
  try{
    const r=await gh("sessions");
    if (!r.ok && r.status!==404) throw why(r);
    if (r.ok){
      const files=(await r.json()).filter(f=>f.name?.endsWith(".json")), gone=new Set(LS.get("deleted",[])), have=new Map(S.sessions.map(s=>[s.id,s]));
      for (const f of files){
        const id=f.name.slice(0,-5), mine=have.get(id);
        if (gone.has(id)){ await dropRemote(id); continue; }
        if (mine && (!mine.synced || S.shas[id]===f.sha)) continue;               // unsent edits on the phone win
        const g=await gh("sessions/"+f.name); if (!g.ok) continue;
        let s=null; const j=await g.json(); try{ s=cleanSession(JSON.parse(unb64(j.content))); }catch(e){}
        if (!s || s.id!==id) continue; s.synced=true; S.shas[id]=j.sha;
        if (mine) Object.assign(mine,s); else S.sessions.push(s); changed=true;
      }
    }
    for (const s of S.sessions.filter(x=>x.status==="done" && !x.synced)){
      const stamp=JSON.stringify(s), { synced, ...copy }=s; S.shas[s.id]=await put("sessions/"+s.id+".json", copy, `Workout ${s.date} · ${s.templateName}`, S.shas[s.id]);
      if (JSON.stringify(s)===stamp) s.synced=true; else again=true;               // edited while sending: send again
    }
    LS.set("shas", S.shas); saveSessions();
    const c=await gh("app/changes.json"), dirty=LS.get("changesDirty",false);
    if (!c.ok && c.status!==404) throw why(c);
    let sha=null, remote=null; if (c.ok){ const j=await c.json(); sha=j.sha; try{ remote=JSON.parse(unb64(j.content)); }catch(e){} }
    const sent=S.changes.at, merged=remote && typeof remote==="object" ? mergeChanges(S.changes, remote, dirty, !LS.get("changesSynced",false)) : S.changes;
    if (remote && JSON.stringify(merged)!==JSON.stringify(S.changes)){ S.changes=merged; LS.set("changes", merged); changed=true; }
    if (dirty || (!remote && S.changes.at)){ await put("app/changes.json", S.changes, "Settings, plan edits and weigh-ins", sha); if (S.changes.at===sent || S.changes.at===merged.at) LS.set("changesDirty", false); else again=true; }
    LS.set("changesSynced", true); say(/^github_pat_/.test(S.token) ? "Backed up" : "Backed up. Replace your token", !/^github_pat_/.test(S.token));
  }catch(e){ say(e.message==="token" ? "Backup stopped: check token" : e.message==="repo" ? "Backup stopped: repo not found" : "Offline. Will retry", e.message==="token"||e.message==="repo"); }
  busy=false; onSync.fn(changed); if (again){ again=false; setTimeout(syncAll, 1500); }
}
addEventListener("online", ()=>syncAll());
