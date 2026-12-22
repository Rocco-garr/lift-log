// Pop-up panels: exercise details, exercise picker, swap, new exercise.
import { S, saveChanges, saveActive } from "./store.js";
import { V, nav, h, icon, iconBtn, btn, thumb, photo, sheet, closeSheet, head, toast, chips, setText, unitOf, mmss, buzz, num } from "./ui.js";
import { lib, clearLib, allNames, similar, lastFor, coachCtx, fmtDate, fmtShort, newSlot } from "./plan.js";
import { compareSwap, history, trend, canDoAt, PLACES, repsOf, warmup, plates, nextTarget, isAssisted } from "./coach.js";
import { CONF, EVIDENCE } from "./evidence.js";
import { lineChart } from "./charts.js";

const video = n => "https://www.youtube.com/results?search_query="+encodeURIComponent(n.replace(/[()]/g," ").replace(/\s+-\s+/g," ").replace(/\s+/g," ").trim()+" proper form");
const sec = (t,...b) => h("div",{class:"sec"},h("h4",{},t),...b);
export const conf = c => h("span",{class:"conf "+c}, CONF[c]);
export const refs = ids => ids?.length ? h("details",{class:"refs"},h("summary",{},"Why"),ids.filter(i=>EVIDENCE[i]).map(i=>{ const e=EVIDENCE[i]; return h("p",{},h("b",{},e.t+". "),e.f+" ", e.u?h("a",{href:e.u,target:"_blank",rel:"noopener noreferrer"},e.y):h("span",{class:"muted"},e.y)); })) : null;

function effort(ex, L){
  const e=(ex.effort||"").toLowerCase(), n=ex.sets||3;
  if (L.kind==="cardio") return "Easy means you can talk in full sentences. Hard means a few words at a time.";
  if (L.kind==="time") return "Hold until your position starts to slip, then stop.";
  if (ex.bench) return "Every rep moves clean. If one slows to a grind, rack it. Never to failure on bench, and use a spotter or safeties when it's heavy.";
  if (e.startsWith("easy")) return "Easy today. Stop with 3–4 good reps left on every set.";
  if (e.includes("last set")) return `Sets 1–${Math.max(1,n-1)}: stop with 1 good rep left. Last set: go until you can't finish a rep with good form.`;
  if (e.includes("to failure")) return "Every set until the next rep would break down. Burning isn't failure.";
  return "Stop with 1–2 good reps left.";
}
function progressRule(ex, L){
  const r=repsOf(ex.reps), inc=L.inc||0, per=L.e==="Dumbbell"?" per hand":""; if (!r||L.kind) return null;
  if (ex.bench) return "The bench plan sets this. Hit every set and next week goes up.";
  if (isAssisted(L)) return `Log the machine's help as the weight. Less help is progress. Every set at ${r.hi}? Take ${inc||5} lb of help off.`;
  if (!inc) return r.lo===r.hi?`${r.lo} every set.`:`Work from ${r.lo} up to ${r.hi} reps. Past that, slow the lowering to 3 seconds or pick a harder version.`;
  return r.lo===r.hi ? `Every set at ${r.lo} with a rep to spare? Add ${inc} lb${per}.` : `Work from ${r.lo} up to ${r.hi} reps. When every set hits ${r.hi}, add ${inc} lb${per} and start back near ${r.lo}.`;
}
export function exerciseSheet(ex, ctx={}){
  const L=lib(ex.name); if (!L) return;
  sheet(()=>{
    const hist=history(coachCtx(),ex.name), last=lastFor(ex.name), k=hist.length>3?trend(hist.slice(-8)):null, best=hist.reduce((a,b)=>!a||b.w>a.w||(b.w===a.w&&b.r>a.r)?b:a,null), w=num(ex.weight), wu=["Barbell","Smith machine"].includes(L.e)&&w?warmup(w):[], pl=L.e==="Barbell"&&w?plates(w):null, rule=ex.sets?progressRule(ex,L):null;
    return [ head(ex.name, [L.m,L.e].filter(Boolean).join(", ")), photo(ex.name),
      ex.sets ? h("div",{class:"goalline"}, h("b",{},`${ex.sets} × ${unitOf(L,ex.reps)}`), w?h("b",{},`${w} lb${isAssisted(L)?" of help":""}`):null, ex.rest?h("span",{class:"muted"},`${mmss(ex.rest)} rest`):null) : null,
      sec("How to do it", L.how?h("p",{},L.how):null, L.steps?h("ol",{class:"steps"},L.steps.map(s=>h("li",{},s))):null),
      ex.sets?sec("How hard", h("p",{},effort(ex,L))):null, rule?sec("When to add weight", h("p",{},rule)):null, ex.note?sec("Note",h("p",{},ex.note)):null,
      wu.length?sec("Warm-up", h("p",{},wu.map(([a,b])=>`${a}×${b}`).join(", "),". Then your work sets."), pl?h("p",{class:"muted small"},`${w} lb is ${pl.length?pl.join(" + ")+" on each side of a 45 lb bar":"the empty bar"}.`):null):null,
      hist.length>1?sec("Estimated max", lineChart(hist.slice(-20).map(p=>({date:p.date,v:p.v,sub:`${p.w}×${p.r}`})),{label:ex.name}), h("p",{class:"muted small"},[best?`Heaviest: ${best.w}×${best.r} on ${fmtShort(best.date)}.`:"", k!=null?`Trend: ${k>=0?"+":"−"}${Math.abs(k).toFixed(1)} lb a week.`:""].join(" "))):null,
      last?h("p",{class:"muted small"},`Last time, ${fmtDate(last.date)}: ${last.sets.map(s=>setText(s,L)).join(", ")}`):null,
      h("div",{class:"row"}, h("a",{class:"btn",href:video(ex.name),target:"_blank",rel:"noopener noreferrer"},"Watch a video"), ctx.swap?btn("Swap it",()=>ctx.swap()):null, ctx.add?btn("Add it",()=>ctx.add(ex.name),"primary"):null) ];
  });
}

/* ---------- picker ---------- */
const GROUPS=[["","All"],["chest","Chest"],["back","Back"],["shoulders","Shoulders"],["biceps","Biceps"],["triceps","Triceps"],["quads","Quads"],["hamstrings","Hamstrings"],["glutes","Glutes"],["calves","Calves"],["core","Abs"],["cardio","Cardio"],["other","Other"]];
const inGroup=(L,g)=>{ const d=L.d||[]; if (!g) return true; if (g==="cardio") return L.kind==="cardio"; if (g==="shoulders") return d.some(m=>/delts/.test(m)); if (g==="other") return L.kind!=="cardio"&&!d.some(m=>/delts/.test(m)||GROUPS.some(x=>x[0]===m)); return d.includes(g); };
export function pickExercise({ title="Add an exercise", place="gym", group="", taken=[], onPick }){
  let q="", g=group, p=place, n=40; const used=new Set(doneNames());
  const list=h("div",{class:"plist"}), fill=()=>{
    const words=q.toLowerCase().split(/\s+/).filter(Boolean), all=allNames().filter(x=>{ const L=lib(x); return L && canDoAt(L,p) && inGroup(L,g) && words.every(w=>(x+" "+L.m+" "+L.e).toLowerCase().includes(w)); }).sort((a,b)=>(used.has(b)-used.has(a))||((lib(b).c||0)-(lib(a).c||0))||a.localeCompare(b));
    list.replaceChildren(...all.slice(0,n).map(x=>{ const L=lib(x), inIt=taken.includes(x); return h("div",{class:"prow"}, h("button",{class:"pinfo",type:"button","aria-label":`Details for ${x}`,onclick:()=>exerciseSheet({name:x},{add:onPick})},thumb(x)), h("button",{class:"pmain",type:"button",disabled:inIt||null,onclick:()=>onPick(x)}, h("b",{},x), h("span",{},inIt?"Already in this workout":`${L.m}, ${L.e.toLowerCase()}${used.has(x)?", done before":""}`)), inIt?null:iconBtn("plus",`Add ${x}`,()=>onPick(x))); }));
    if (all.length>n) list.append(btn(`Show more (${all.length-n})`,()=>{ n+=60; fill(); },"wide"));
    if (!all.length) list.append(h("p",{class:"muted"},"Nothing matches. Try another word or place, or make your own."));
    list.append(btn("Make my own exercise",()=>newExercise(q,onPick),"wide ghost"));
  };
  const input=h("input",{class:"search",type:"search",placeholder:"Search 280+ exercises","aria-label":"Search exercises",autocomplete:"off",oninput:e=>{ q=e.target.value; n=40; fill(); }}), top=h("div",{class:"picktop"});
  const bars=()=>top.replaceChildren(chips(Object.entries(PLACES).map(([k,v])=>[k,v.name]),p,k=>{ p=k; n=40; bars(); fill(); },"Place"), chips(GROUPS,g,k=>{ g=k; n=40; bars(); fill(); },"Muscle"));
  sheet(()=>[head(title), input, top, list],"tall"); bars(); fill();
}
const doneNames=()=>S.sessions.flatMap(s=>s.exercises.map(e=>e.name));

const KINDS=[["hpress","Chest press"],["fly","Chest fly"],["vpull","Pulldown or pull-up"],["row","Row"],["vpress","Shoulder press"],["side","Side raise"],["rear","Rear delt"],["curl","Biceps"],["tri","Triceps"],["squat","Squat or quads"],["lunge","Lunge"],["hinge","Hamstring hinge"],["legcurl","Leg curl"],["thrust","Glutes"],["calf","Calves"],["abs","Abs"],["run","Cardio"]];
function newExercise(name, onPick){
  const inp=h("input",{id:"nx",value:name,maxlength:60,placeholder:"Example: Pendulum Squat"}), kind=h("select",{id:"nk"},KINDS.map(([k,v])=>h("option",{value:k},v))), eq=h("select",{id:"ne"},["Machine","Cable","Dumbbell","Barbell","Smith machine","Bodyweight","Kettlebell","Band"].map(x=>h("option",{value:x},x))), msg=h("p",{class:"bad small",role:"alert"});
  sheet(()=>[head("Make an exercise","It gets tracked and graphed like the rest."), h("div",{class:"field"},h("label",{for:"nx"},"Name"),inp), h("div",{class:"field"},h("label",{for:"nk"},"What it trains"),kind), h("div",{class:"field"},h("label",{for:"ne"},"Equipment"),eq), msg,
    btn("Save and add",()=>{ const n=inp.value.trim().replace(/\s+/g," "); if (n.length<3){ msg.textContent="Give it a name first."; return; } if (["__proto__","constructor","prototype"].includes(n)||allNames().some(x=>x.toLowerCase()===n.toLowerCase())){ msg.textContent="That name is taken. Search for it, or use another name."; return; }
      const twin=Object.values(S.catalog).find(x=>x.p===kind.value); S.changes.exercises[n]={ m:twin.m, e:kind.value==="run"?"Cardio machine":eq.value, p:kind.value, d:twin.d, i:twin.i, c:twin.c||0, inc:eq.value==="Bodyweight"?0:eq.value==="Machine"||eq.value==="Smith machine"?10:5, own:1, ...(twin.kind?{kind:twin.kind}:{}) }; clearLib(); saveChanges(); onPick(n); },"primary wide")]);
}

/* ---------- swap ---------- */
/* where = { name, orig, templateId, sets, reps, apply(newName) } */
export function swapSheet(where){
  let p=V.place==="cardio"?"gym":V.place, all=false;
  sheet(redraw=>{
    const ctx=coachCtx(), c=similar(where.name,p), show=all?c:c.slice(0,6), back=where.orig&&where.orig!==where.name&&!c.slice(0,6).includes(where.orig)?[where.orig]:[];
    return [ head("Swap", where.name), chips(Object.entries(PLACES).map(([k,v])=>[k,v.name]),p,k=>{ p=k; redraw(); },"Place"), ...[c.map(n=>compareSwap(where.name,n,ctx).once).find(Boolean)].filter(Boolean).map(t=>h("p",{class:"warn"},t)),
      ...[...back,...show.filter(n=>!back.includes(n))].map(n=>{ const r=compareSwap(where.name,n,ctx), l=lastFor(n,where.templateId), L=lib(n);
        return h("div",{class:"swap"}, h("button",{class:"pinfo",type:"button","aria-label":`Details for ${n}`,onclick:()=>exerciseSheet({name:n})},thumb(n)), h("button",{class:"pmain",type:"button",onclick:()=>{ closeSheet(); buzz(15); where.apply(n, r.start); }}, h("b",{},n===where.orig?`${n} (original)`:n), h("span",{class:r.level==="warn"&&!r.once?"warn":""},r.text), h("span",{class:"tiny"}, CONF[r.conf], l?` · last ${l.sets.slice(0,3).map(s=>setText(s,L)).join(", ")}`:r.start?` · try ${r.start.w} lb ${r.start.text}`:""))); }),
      c.length>6&&!all?btn(`Show ${c.length-6} more`,()=>{ all=true; redraw(); },"wide"):null, !c.length?h("p",{class:"muted"},"Nothing here trains the same muscles. Try another place or browse everything."):null,
      btn("Browse all exercises",()=>pickExercise({title:"Swap in",place:p,taken:[where.name],onPick:n=>{ closeSheet(); where.apply(n, compareSwap(where.name,n,coachCtx()).start); }}),"wide ghost") ];
  });
}
export { newSlot, nextTarget, saveActive, icon, nav, toast };
