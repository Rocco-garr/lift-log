// The plan as the lifter sees it: plan.json (written by the Sunday review) with his own edits laid on top. His edits always win.
import { S, saveChanges, doneSessions, today, localDate, LS } from "./store.js";
import { BENCH } from "./config.js";
import { nextTarget, bestEstimate, daysBetween, minutesFor, canDoAt } from "./coach.js";
export const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
export const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const parseDate = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
export const addDays = (d,n) => new Date(d.getFullYear(), d.getMonth(), d.getDate()+n);
export const fmtShort = s => { const d=parseDate(s); return `${MONTHS[d.getMonth()].slice(0,3)} ${d.getDate()}`; };
export const fmtDate = s => `${DOW[parseDate(s).getDay()]} ${fmtShort(s)}`;

/* ---------- exercises ---------- */
const cache=new Map(); export const clearLib=()=>cache.clear();
export function lib(name){
  if (cache.has(name)) return cache.get(name);
  const c=S.catalog?.[name], p=S.plan?.library?.[name], m=S.changes.exercises?.[name]; let L=null;
  if (c||p||m) L={ inc:5, d:[], i:[], ...(c||{}), ...(p||{}), ...(m||{}) };
  if (S.catalog) cache.set(name, L); return L;
}
export const allNames = () => [...new Set([...Object.keys(S.plan?.library||{}), ...Object.keys(S.catalog||{}), ...Object.keys(S.changes.exercises||{})])];
export const similar = (name, place) => { const L=lib(name); if (!L) return []; const own=(L.swaps||[]).filter(n=>lib(n));
  const rest=allNames().filter(n=>n!==name && !own.includes(n) && lib(n).p && lib(n).p===L.p); return [...own, ...rest].filter(n=>canDoAt(lib(n), place)); };

/* ---------- weeks ---------- */
export const planStart = () => S.plan?.startDate ? parseDate(S.plan.startDate) : null;
export const weekOf = d => { if (!S.plan?.startDate) return 0; const n=daysBetween(S.plan.startDate, d); return n<0?0:Math.floor(n/7)+1; };
export const totalWeeks = () => (S.plan?.benchWeeks||[]).length || 10;
export const curWeek = () => Math.max(1, weekOf(today()));
export const benchWeek = () => { const w=S.plan?.benchWeeks||[]; return w.find(x=>x.week===curWeek()) || w[w.length-1] || null; };
function resolve(ex){
  if (!ex.bench) return { ...ex };
  const b=benchWeek()?.[ex.bench]; return b ? { ...ex, sets:b.sets, reps:String(b.reps), weight:b.weight, note:[ex.note,b.note].filter(Boolean).join(" ") } : { ...ex };
}

/* ---------- his edits: one small record per workout, keyed by permanent slot ids ---------- */
export const slot = e => e.id || e.name;
export const edits = id => S.changes.days[id] ||= { removed:[], swaps:{}, added:[], order:[], tweaks:{} };
export const isEdited = id => { const d=S.changes.days[id]; return !!d && (d.removed.length||d.added.length||d.order.length||Object.keys(d.swaps).length||Object.keys(d.tweaks).length)>0; };
export function applyEdits(base, d){
  let out=base.map(e=>{ const id=slot(e), to=d?.swaps?.[id]; let x={ ...e, id, orig:e.name };
    if (to && to!==e.name && lib(to)){ const { bench, ...rest }=x; x={ ...rest, name:to, note:"", weight:null, swapped:true, ...(bench?{ sets:3, reps:lib(to).kind?"20":"6-10", rest:120, effort:"1–2 reps short." }:{}) }; }
    const tw=d?.tweaks?.[id]; if (tw && !x.bench) x={ ...x, ...tw }; return x; });
  if (!d) return out;
  out=out.filter(e=>!d.removed.includes(e.id));
  for (const a of d.added) if (lib(a.name)) out.push({ rest:90, weight:null, effort:"1 rep short. Last set to failure.", ...a, ...(d.tweaks[a.id]||{}), orig:a.name, added:true });
  if (d.order.length){ const at=new Map(d.order.map((id,i)=>[id,i])); let lastSeen=-1; const key=new Map(out.map(e=>{ if (at.has(e.id)) lastSeen=at.get(e.id); return [e, at.has(e.id)?at.get(e.id):lastSeen+0.5]; })); out=out.map((e,i)=>[e,i]).sort((a,b)=>key.get(a[0])-key.get(b[0])||a[1]-b[1]).map(x=>x[0]); }
  return out;
}
/* Edits that point at something the Sunday review took out of the plan: shown in Settings, never dropped silently. */
export function staleEdits(){ const out=[]; for (const [id,d] of Object.entries(S.changes.days)){ const T=(S.plan?.templates||[]).find(t=>t.id===id); if (!T) continue; const ids=new Set(T.exercises.map(slot)); for (const k of [...d.removed, ...Object.keys(d.swaps)]) if (!ids.has(k)) out.push({ template:T.name, slot:k }); } return out; }

const placeOf = t => t.place || (/^home/.test(t.id) ? "home" : "gym");
export function templates(){
  const plan=(S.plan?.templates||[]).map(t=>({ ...t, place:placeOf(t), kind:"plan", exercises:applyEdits((t.exercises||[]).map(resolve), S.changes.days[t.id]) }));
  const mine=(S.changes.workouts||[]).map(t=>({ ...t, custom:true, kind:"mine", exercises:t.exercises.map(e=>({ ...e, id:slot(e), orig:e.name })) }));
  return [...plan, ...mine];
}
export const readyMade = () => S.ready.map(t=>({ ...t, kind:"ready", exercises:applyEdits(t.exercises, S.changes.days[t.id]) }));
export const findTemplate = id => templates().find(t=>t.id===id) || readyMade().find(t=>t.id===id) || null;
export const coreTemplates = () => templates().filter(t=>t.kind==="plan" && !t.optional && t.weekday!=null);
/* The home version of a gym day (home-day1…home-day5, linked by "replaces"). */
export const homeVersion = id => templates().find(t=>t.replaces===id) || null;
export const plannedPerWeek = () => coreTemplates().length || 5;
export function countsForWeek(s){ const t=(S.plan?.templates||[]).find(x=>x.id===s.templateId); return !t?.optional && !(S.ready.find(x=>x.id===s.templateId)?.place==="cardio"); }
export const weekSessions = w => doneSessions().filter(s=>weekOf(s.date)===w && countsForWeek(s));
export const title = t => t.kind==="plan" && t.label ? `${t.label} · ${t.name}` : t.name;
export const minutes = exs => Math.max(5, Math.round(exs.reduce((n,e)=>n+minutesFor(e,lib(e.name)),0)/5)*5);

/* Save a new exercise list for a workout. Plan and ready-made workouts store only the differences. */
export function saveList(t, list){
  if (t.kind==="mine"){ const w=S.changes.workouts.find(x=>x.id===t.id); if (w) w.exercises=list.map(({orig,swapped,added,after,...e})=>e); saveChanges(); return; }
  const base=t.kind==="plan" ? (S.plan.templates.find(x=>x.id===t.id)?.exercises||[]).map(resolve) : S.ready.find(x=>x.id===t.id).exercises, d={ removed:[], swaps:{}, added:[], order:[], tweaks:{} }, ids=new Set(list.map(e=>e.id));
  const old=S.changes.days[t.id], known=new Set(base.map(slot)); d.removed=[...base.map(slot).filter(i=>!ids.has(i)), ...(old?.removed||[]).filter(i=>!known.has(i))];
  for (const e of list){
    const b=base.find(x=>slot(x)===e.id);
    if (!b){ d.added.push({ id:e.id, name:e.name, sets:e.sets, reps:e.reps, rest:e.rest||90, ...(e.effort?{effort:e.effort}:{}) }); continue; }
    if (e.name!==b.name) d.swaps[e.id]=e.name;
    if (!e.bench){ const tw={}; for (const k of ["sets","reps","rest"]) if (e[k]!==b[k]) tw[k]=e[k]; if (Object.keys(tw).length) d.tweaks[e.id]=tw; }
  }
  const natural=[...base.map(slot).filter(i=>ids.has(i)), ...d.added.map(a=>a.id)], now=list.map(e=>e.id); if (natural.join()!==now.join()) d.order=now;
  if (d.removed.length||d.added.length||d.order.length||Object.keys(d.swaps).length||Object.keys(d.tweaks).length) S.changes.days[t.id]=d; else delete S.changes.days[t.id];
  saveChanges();
}
/* The untouched version of an exercise from the plan or a ready-made workout, bench numbers filled in. */
export function original(templateId, name){ const p=S.plan?.templates.find(t=>t.id===templateId), l=(p||S.ready.find(t=>t.id===templateId))?.exercises||[], i=l.findIndex(x=>x.name===name), e=l[i]; return e ? { ...(p?resolve(e):e), id:slot(e), orig:e.name, after:l.slice(i+1).map(slot) } : null; }
export const newSlot = () => "u"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

/* ---------- history lookups ---------- */
const got = e => (e?.sets||[]).some(s=>Number(s.r)>0);
export function lastFor(name, templateId){
  const l=doneSessions(), has=s=>s.exercises.some(e=>e.name===name && got(e)), s=l.find(x=>x.templateId===templateId && has(x)) || l.find(has);
  return s ? { date:s.date, sets:s.exercises.find(e=>e.name===name && got(e)).sets.filter(x=>Number(x.r)>0) } : null;
}
export function targetFor(ex, templateId){ const last=lastFor(ex.name, templateId); return { last, ...nextTarget(ex, last, lib(ex.name), S.plan?.updated) }; }
export function coachCtx(){
  return { sessions:doneSessions(), lib, templates:templates(), goal:S.changes.goal, protect:S.changes.protect ? { name:BENCH, target:S.plan?.goal||185 } : null, weights:S.changes.weights, height:S.changes.height||null, today:today() };
}
export const benchBest = () => bestEstimate(coachCtx(), BENCH);
export function streak(){ let w=curWeek(), n=0; if (weekOf(today())<1) return 0; if (weekSessions(w).length<3) w--; while (w>=1 && weekSessions(w).length>=3){ n++; w--; } return n; }

/* An edit made against a plan saved before slots had ids is keyed by name. Re-key it once the plan with ids arrives. */
function settle(){
  let n=0; for (const T of S.plan?.templates||[]){ const d=S.changes.days[T.id]; if (!d) continue; const id=new Map(T.exercises.filter(e=>e.id).map(e=>[e.name,e.id])), k=x=>{ if (!id.has(x)) return x; n++; return id.get(x); };
    const r={ ...d, removed:d.removed.map(k), order:d.order.map(k), swaps:Object.fromEntries(Object.entries(d.swaps).map(([a,b])=>[k(a),b])), tweaks:Object.fromEntries(Object.entries(d.tweaks).map(([a,b])=>[k(a),b])) }; S.changes.days[T.id]=r; }
  if (n) saveChanges();
}
/* One-time move of swaps saved by the old version of the app. Waits for a plan whose slots have ids. */
export function migrateSwaps(){
  settle(); if (!S.plan?.templates.every(t=>t.exercises.every(e=>e.id))) return;
  const old=LS.get("swaps",null); if (!old || LS.get("swapsMoved",false) || !S.plan) return; let n=0;
  for (const [k,to] of Object.entries(old)){ const i=k.indexOf("|"), T=S.plan.templates.find(t=>t.id===k.slice(0,i)), e=T?.exercises.find(x=>x.name===k.slice(i+1)); if (e){ edits(T.id).swaps[slot(e)]=to; n++; } }
  LS.set("swapsMoved", true); if (n) saveChanges();
}
export { localDate };
