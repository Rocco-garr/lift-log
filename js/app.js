// Lift Log: screens for today, choosing a workout, editing it, and logging it. Start-up is at the bottom.
import { S, LS, clone, saveActive, saveSessions, saveChanges, doneSessions, loadFiles, loadPlan, syncAll, onSync, restoreFromMirror, problems, today, localDate } from "./store.js";
import { V, nav, h, icon, iconBtn, btn, thumb, barbell, sheet, closeSheet, head, toast, buzz, chips, setText, unitOf, mmss, num } from "./ui.js";
import { lib, clearLib, allNames, templates, readyMade, coreTemplates, findTemplate, title, minutes, targetFor, lastFor, coachCtx, saveList, newSlot, isEdited, fmtDate, fmtShort, addDays, DOW, planStart, weekOf, curWeek, totalWeeks, benchWeek, benchBest, weekSessions, plannedPerWeek, migrateSwaps, parseDate, original, homeVersion } from "./plan.js";
import { checkWorkout, trimToTime, easyDay, moveTo, e1rm, repsOf, PLACES, isAssisted, history, GOALS } from "./coach.js";
import { exerciseSheet, pickExercise, swapSheet, conf, refs } from "./sheets.js";
import { viewProgress, weighSheet } from "./progress.js";
import { viewCoach, viewSettings, insightCard, visible } from "./coachview.js";
import { startRest, stopRest, resumeRest, keepAwake, pushOn } from "./timer.js";
const app=document.getElementById("app"), FOCUS=new Set(["workout","preview","done","settings"]);

/* ---------- router, with a safety net around every draw ---------- */
const VIEWS={ home:viewHome, workouts:viewWorkouts, preview:viewPreview, workout:viewWorkout, done:viewDone, progress:viewProgress, coach:viewCoach, settings:viewSettings };
function render(){
  let nodes; try{ nodes=VIEWS[V.view]().flat(Infinity).filter(Boolean); }
  catch(e){ window.LL.log(`${V.view}: ${e.message} ${(e.stack||"").split("\n")[1]||""}`); const at=V.view; nodes=[h("section",{class:"card"},h("h2",{},"This screen hit a problem"),h("p",{},"Your workouts are saved. The rest of the app still works."),h("div",{class:"row"},btn("Go to Today",()=>go("home"),"primary"),btn("Repair the app",()=>window.LL.repair())))]; if (at==="home") nodes.push(...(S.active?[btn("Resume workout",()=>go("workout"),"primary wide")]:[])); }
  app.replaceChildren(...nodes); app.dataset.view=V.view;
  for (const b of document.querySelectorAll(".tab")) b.setAttribute("aria-current", b.dataset.view===V.view?"page":"false");
  document.body.classList.toggle("focus", FOCUS.has(V.view)); document.getElementById("back").hidden=!FOCUS.has(V.view)||V.view==="done"; drawSync();
}
function go(v){ if (V.view!==v) V.confirm=null; V.view=v; closeSheet(); document.getElementById("toast").hidden=true; render(); scrollTo(0,0); keepAwake(!!S.active&&v==="workout"); }
Object.assign(nav,{ render, go, templates });
function drawSync(){ const el=document.getElementById("sync"); el.textContent=problems.full?"Storage full":S.syncMsg; el.classList.toggle("bad",S.syncBad||problems.full); }
onSync.fn=changed=>{ drawSync(); if (changed){ clearLib(); if (!["workout","preview","done"].includes(V.view) && document.getElementById("sheet").hidden) render(); } };
const open=(t,edit)=>{ V.id=t.id; V.editing=!!edit; V.trim=null; V.moved=null; go("preview"); };

/* ---------- today ---------- */
const parts = exs => exs.map(e=>e.sets.length?e.sets.filter(s=>s.done).length/e.sets.length:0);
const strip = exs => h("div",{class:"strip"},exs.slice(0,8).map(e=>thumb(e.name)));
function hero(){
  const a=S.active; if (a){ const d=a.exercises.reduce((n,e)=>n+e.sets.filter(s=>s.done).length,0), n=a.exercises.reduce((x,e)=>x+e.sets.length,0); return h("section",{class:"hero"},h("p",{class:"kick"},"In progress"),h("h1",{},a.templateName.replace(/^Day \d · /,"")),h("p",{class:"muted"},`${d} of ${n} sets done`),barbell(parts(a.exercises),`${d} of ${n} sets done`),btn("Resume workout",()=>go("workout"),"primary big wide"),btn(V.confirm==="discard"?"Tap again to throw it away":"Discard",discard,"ghost wide")); }
  const dow=new Date().getDay(), did=doneSessions().filter(s=>s.date===today()), T=coreTemplates().find(t=>t.weekday===dow), opt=templates().find(t=>t.optional&&t.weekday===dow);
  let nx=null; for (let i=1;i<8&&!nx;i++) nx=coreTemplates().find(t=>t.weekday===(dow+i)%7);
  const t=T||nx; if (!t) return h("section",{class:"hero"},h("h1",{},"Pick a workout"),btn("See workouts",()=>go("workouts"),"primary big wide"));
  const done=T&&did.some(s=>s.templateId===T.id||S.plan.templates.find(x=>x.id===s.templateId)?.replaces===T.id), show=done&&nx?nx:t, b=show.exercises.find(e=>e.bench), sub=`${show.exercises.length} exercises, about ${minutes(show.exercises)} min`;
  return h("section",{class:"hero"}, h("p",{class:"kick"},done?`Done for today. Next, ${DOW[show.weekday]}`:T?`${DOW[dow]}, ${show.label.toLowerCase()}`:`Rest day. Next, ${DOW[show.weekday]}`), h("h1",{},show.name), h("p",{class:"muted"},b?`${sub}. Bench ${b.sets}×${b.reps} at ${b.weight}.`:sub+"."), barbell(show.exercises.map(()=>done?0:0),`${show.exercises.length} exercises to do`), strip(show.exercises),
    btn(done||!T?"Start it early":"Start workout",()=>start(show),done||!T?"big wide":"primary big wide"), homeVersion(show.id)?btn(`Home version: ${homeVersion(show.id).name}`,()=>open(homeVersion(show.id)),"wide"):null, h("div",{class:"two"},btn("View or edit",()=>open(show)),btn("Switch",()=>go("workouts"))), !T&&opt?btn(`Optional: ${opt.name}`,()=>open(opt),"ghost wide"):null);
}
function week(){
  const d=new Date(), mon=addDays(parseDate(today()),-((d.getDay()+6)%7)), plan=new Set(coreTemplates().map(t=>t.weekday)), by=new Set(doneSessions().map(s=>s.date)), n=weekSessions(curWeek()).length, per=plannedPerWeek();
  return h("section",{class:"week","aria-label":`${n} of ${per} workouts this week`}, Array.from({length:7},(_,i)=>{ const x=addDays(mon,i), ds=localDate(x), did=by.has(ds); return h("div",{class:"wd"+(did?" did":plan.has(x.getDay())&&ds>=today()?" plan":"")+(ds===today()?" today":"")},h("span",{},DOW[x.getDay()][0]),h("i",{},did?icon("check"):x.getDate())); }));
}
function road(){
  const W=S.plan?.benchWeeks||[], N=W.length, goal=S.plan?.goal||185; if (!N||!S.changes.protect) return null; const cur=weekOf(today()), bw=benchWeek(), best=benchBest(), test=addDays(planStart(),(N-1)*7), est=best?Math.round(best):null, lo=135, pc=est?Math.max(2,Math.min(100,(est-lo)/(goal-lo)*100)):0;
  return h("section",{class:"card"}, h("div",{class:"spread end"},h("div",{},h("h3",{},`Road to ${goal}`),h("p",{class:"muted small"},cur>N?"Plan finished. Time to test.":cur<1?`Starts ${fmtShort(S.plan.startDate)}`:`Week ${cur} of ${N}. Test day ${fmtShort(localDate(test))}.`)),est?h("div",{class:"bignum"},est,h("small",{},"est. max")):null), h("div",{class:"meter",role:"img","aria-label":est?`Estimated max ${est} of ${goal}`:"No estimate yet"},h("i",{style:`width:${pc}%`})), cur<=N&&bw?h("p",{class:"small"},`This week's main bench: ${bw.day1.sets}×${bw.day1.reps} at ${bw.day1.weight} lb.`):null, btn("See the graph",()=>{ V.seg="graphs"; V.lift=null; go("progress"); },"sm"));
}
function viewHome(){
  if (!S.plan) return [h("div",{class:"empty"},"Connect to the internet once so your plan can download."),btn("Try again",async()=>{ await loadPlan(); render(); },"primary wide")];
  const l=visible().filter(i=>i.sev>=2), w=S.changes.weights.at(-1), stale=!w||(new Date(today())-new Date(w.d))/864e5>=2;
  return [ hero(), week(), l[0]?h("section",{class:"sect"},h("div",{class:"spread"},h("h2",{},"From your trainer"),l.length>1?btn(`${l.length-1} more`,()=>go("coach"),"sm ghost"):null),insightCard(l[0],true)):null, road(),
    h("section",{class:"card slim"},h("div",{class:"spread"},h("div",{},h("h3",{},"Bodyweight"),h("p",{class:"muted small"},w?`${w.w} lb on ${fmtShort(w.d)}`:"Not logged yet")),btn("Log weight",weighSheet,stale?"sm primary":"sm"))) ];
}

/* ---------- workouts tab ---------- */
const TABS=[["gym","Gym"],["home","Home"],["none","No equipment"],["cardio","Cardio"]];
const muscles = t => { const m=new Map(); for (const e of t.exercises) for (const x of lib(e.name)?.d||[]) m.set(x,(m.get(x)||0)+(e.sets||0)); return [...m].sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x[0]).join(", "); };
function wcard(t){ const on=S.active?.templateId===t.id, L=t.exercises[0]?.name; return h("article",{class:"wcard"},h("button",{class:"wmain",type:"button",onclick:()=>open(t)},L?thumb(L,"l"):thumb("",""),h("span",{},h("b",{},t.name),h("span",{},t.kind==="plan"&&t.weekday!=null?`${DOW[t.weekday]}${t.optional?", optional":""}: ${muscles(t)}`:t.replaces?`Instead of ${DOW[S.plan.templates.find(x=>x.id===t.replaces)?.weekday]||"a gym day"}: ${muscles(t)}`:t.sub||muscles(t)),h("small",{},`${t.exercises.length} exercise${t.exercises.length===1?"":"s"}, ${minutes(t.exercises)} min${isEdited(t.id)?", edited by you":""}`))),btn(on?"Resume":"Start",()=>start(t),on||(!S.active&&t.kind==="plan"&&!t.optional&&t.weekday===new Date().getDay())?"sm primary":"sm")); }
function viewWorkouts(){
  const p=V.place, all=templates(), plan=all.filter(t=>t.kind==="plan"&&t.place===p), mine=all.filter(t=>t.kind==="mine"&&(t.place||"gym")===p), ready=readyMade().filter(t=>t.place===p), sec=(t,l)=>l.length?h("section",{class:"sect"},h("h2",{},t),h("div",{class:"stack"},l.map(wcard))):null;
  return [ h("h1",{},"Workouts"), chips(TABS,p,k=>{ V.place=k; LS.set("place",k); render(); },"Where are you?"), p==="home"?h("p",{class:"muted small"},PLACES.home.note+"."):null, sec("Your program",plan), sec("Made by you",mine), sec("Ready to go",ready), h("div",{class:"two"},btn("Build a workout",()=>build(p)),btn("Start empty",()=>startEmpty(p))) ];
}
function build(place){
  const inp=h("input",{id:"wn",maxlength:40,placeholder:"Name it"}); sheet(()=>[head("Build a workout"),h("div",{class:"field"},h("label",{for:"wn"},"Name"),inp),btn("Next: add exercises",()=>{ const t={ id:"my-"+Date.now().toString(36), name:inp.value.trim()||"My workout", place, exercises:[] }; S.changes.workouts.push(t); saveChanges(); V.id=t.id; V.editing=true; V.trim=V.moved=null; go("preview"); addTo(findTemplate(t.id)); },"primary wide")]);
}

/* ---------- one workout: look, edit, adjust ---------- */
const fresh = name => { const L=lib(name), k=L.kind; return { id:newSlot(), name, sets:k==="cardio"?1:3, reps:k==="cardio"?"20":k==="time"?"30-60":L.c?"8-12":"10-15", rest:k==="cardio"?0:L.c?90:60, weight:null, effort:k?"":"1 rep short. Last set to failure." }; };
/* Every edit starts from the workout as it is right now, so a plan that arrived a second ago is never overwritten with an old copy. */
function edit(id, fn){ const t=findTemplate(id); if (t){ const l=fn([...t.exercises]); if (l) saveList(t,l); } render(); }
const shift=(tid,eid,to)=>edit(tid,l=>{ const i=l.findIndex(e=>e.id===eid), j=typeof to==="number"?to:i+(to==="up"?-1:1); return i<0||j<0||j>=l.length?null:move(l,i,j); });
function addTo(t){ pickExercise({ place:t.place==="cardio"?"gym":t.place||"gym", group:t.place==="cardio"?"cardio":"", taken:t.exercises.map(e=>e.name), onPick:n=>{ const cur=findTemplate(t.id); if (cur.exercises.some(e=>e.name===n)) return toast("Already in this workout"); const was=original(t.id,n), l=[...cur.exercises]; if (was&&!l.some(e=>e.id===was.id)){ const later=new Set(was.after), at=l.findIndex(e=>later.has(e.id)); delete was.after; l.splice(at<0?l.length:at,0,was); } else l.push(fresh(n)); saveList(cur,l); toast(`Added ${n}`); closeSheet(); render(); } }); }
const REPS=["1-3","3-5","5-8","6-10","8-12","10-15","12-20","15-25"];
function tune(t, id){
  const e0=t.exercises.find(e=>e.id===id), L=lib(e0.name), put=x=>{ const cur=findTemplate(t.id); saveList(cur,cur.exercises.map(e=>e.id===id?{...e,...x}:e)); render(); }, get=()=>findTemplate(t.id).exercises.find(e=>e.id===id), step=(l,k,d,lo,hi,f)=>redraw=>h("div",{class:"spread"},h("span",{},l),h("div",{class:"stepper"},h("button",{type:"button","aria-label":`Less: ${l}`,onclick:()=>{ put({[k]:Math.max(lo,(get()[k]||0)-d)}); redraw(); }},"−"),h("b",{},f(get()[k])),h("button",{type:"button","aria-label":`More: ${l}`,onclick:()=>{ put({[k]:Math.min(hi,(get()[k]||0)+d)}); redraw(); }},"+")));
  sheet(redraw=>e0.bench?[head(e0.name),h("p",{},"Sets, reps and weight come from the bench plan. You can still move, swap or remove it.")]:[head(e0.name,"Sets, reps and rest"),step("Sets","sets",1,1,10,x=>x)(redraw),L.kind?h("div",{class:"spread"},h("span",{},L.kind==="cardio"?"Minutes":"Seconds"),h("input",{class:"mini",inputmode:"numeric",value:String(repsOf(get().reps)?.lo||20),"aria-label":L.kind==="cardio"?"Minutes":"Seconds",onchange:x=>{ const n=num(x.target.value); if (n>0) put({reps:String(Math.min(600,Math.round(n)))}); }})):h("div",{},h("p",{},"Reps"),chips([...new Set([get().reps,...REPS])].map(r=>[r,r]),get().reps,r=>{ put({reps:r}); redraw(); },"Reps")),step("Rest","rest",15,0,600,mmss)(redraw),btn("Done",closeSheet,"primary wide")]);
}
function move(l,i,to){ const o=[...l]; o.splice(to,0,o.splice(i,1)[0]); return o; }
function flags(exs, fix){
  const l=checkWorkout(exs,coachCtx()).filter(f=>!S.changes.quiet["check-"+f.id]); return l.map(f=>h("article",{class:"tip-card "+(f.level==="warn"?"s3":"s1")},h("h3",{},f.title),h("p",{},f.text),h("div",{class:"row"},f.fix&&fix?btn(f.fix.label,()=>fix(f.fix),"sm primary"):null,btn("Don't show again",()=>{ S.changes.quiet["check-"+f.id]=today(); saveChanges(); render(); },"sm ghost"),conf(f.conf)),refs(f.refs)));
}
function viewPreview(){
  const t=findTemplate(V.id); if (!t){ V.view="workouts"; return viewWorkouts(); }
  const temp=V.moved||V.trim, exs=temp?temp.exercises:t.exercises, ed=V.editing&&!temp, total=exs.length;
  const row=(e,i)=>{ const L=lib(e.name)||{}, tg=targetFor(e,t.id), w=tg.w; return h("div",{class:"exrow"+(ed?" ed":"")}, h("button",{class:"pinfo",type:"button","aria-label":`Details for ${e.name}`,onclick:()=>exerciseSheet({...e,weight:w})},thumb(e.name)),
    h("button",{class:"pmain",type:"button",onclick:()=>ed?tune(t,e.id):exerciseSheet({...e,weight:w})},h("b",{},e.name),h("span",{},`${e.sets} × ${unitOf(L,e.reps)}${w?`, ${w} lb${isAssisted(L)?" of help":""}`:""}`),!ed&&tg.last?h("small",{},`Last: ${tg.last.sets.map(s=>setText(s,L)).join(", ")}`):null,ed?h("small",{},"Tap to change sets and reps"):null),
    ed?h("div",{class:"tools"},iconBtn("up",`Move ${e.name} up`,()=>shift(t.id,e.id,"up"),{disabled:i===0||null}),iconBtn("down",`Move ${e.name} down`,()=>shift(t.id,e.id,"down"),{disabled:i===total-1||null}),iconBtn("swap",`Swap ${e.name}`,()=>swapSheet({ name:e.name, orig:e.orig, templateId:t.id, apply:n=>edit(t.id,l=>{ if (l.some(x=>x.name===n)){ toast("Already in this workout"); return null; } const base=original(t.id,n); return l.map(x=>{ if (x.id!==e.id) return x; if (base?.id===x.id) return base; const { bench, ...r }=x; return { ...r, name:n }; }); }) })),iconBtn("trash",`Remove ${e.name}`,()=>{ const snap=clone(S.changes.days[t.id]??null), ws=clone(S.changes.workouts); edit(t.id,l=>l.filter(x=>x.id!==e.id)); toast(`Removed ${e.name}`,()=>{ if (snap) S.changes.days[t.id]=snap; else delete S.changes.days[t.id]; S.changes.workouts=ws; saveChanges(); render(); }); })):null); };
  const fix=f=>{ shift(t.id,exs[f.from].id,f.to); toast("Order updated"); };
  return [ h("div",{class:"whead"},h("h1",{},t.name),h("p",{class:"muted"},`${total} exercise${total===1?"":"s"}, about ${minutes(exs)} min${temp?`. ${temp.note}`:t.sub?`. ${t.sub}`:""}`),temp?.lost?.length?h("p",{class:"warn small"},`No match here for ${temp.lost.join(", ")}.`):null),
    h("div",{class:"two"},btn(S.active?.templateId===t.id?"Resume":"Start",()=>start({...t,exercises:exs}),"primary big",{disabled:total?null:true}),temp?btn("Full version",()=>{ V.trim=V.moved=null; render(); },"big"):btn(ed?"Done editing":"Edit",()=>{ V.editing=!V.editing; render(); },"big")),
    ed||temp||!total?null:h("div",{class:"chips"},[20,30,45].filter(m=>m<minutes(exs)-4).map(m=>h("button",{class:"chip",type:"button",onclick:()=>{ V.trim={ exercises:trimToTime(t.exercises,m,coachCtx()), note:"Shortened for today. It kept what your goal needs most" }; render(); }},`I have ${m} min`)), ["home","none"].filter(p=>t.place==="gym").map(p=>h("button",{class:"chip",type:"button",onclick:()=>{ const hv=p==="home"&&homeVersion(t.id); if (hv) return open(hv); const r=moveTo(t.exercises,p,allNames(),lib); V.moved={ ...r, note:`${p==="home"?"Home":"No-equipment"} version for today`, place:p }; render(); }},p==="home"?"Do it at home":"No equipment")), t.place==="cardio"?null:h("button",{class:"chip",type:"button",onclick:()=>{ V.trim={ exercises:easyDay(t.exercises), note:"Sick-day version. Fewer sets, and every set stops 3–4 reps early", sick:true }; render(); }},"I'm sick")),
    temp?.sick?h("article",{class:"tip-card s3"},h("h3",{},"Check yourself first"),h("p",{},"A stuffy nose or sore throat is usually fine for an easy session. Fever, chest cough, body aches, or a stomach bug means rest today. Stop if you feel worse as you go. One missed day costs you nothing.")):null,
    flags(exs,temp?null:fix), h("div",{class:"stack tight"},exs.map(row)), total?null:h("p",{class:"empty"},"No exercises yet."),
    ed?h("div",{class:"stack"},btn("Add exercise",()=>addTo(t),"primary wide"),isEdited(t.id)?btn("Undo all my changes",()=>{ const o=S.changes.days[t.id]; delete S.changes.days[t.id]; saveChanges(); render(); toast("Back to the original",()=>{ S.changes.days[t.id]=o; saveChanges(); render(); }); },"ghost wide"):null,t.kind==="mine"?btn(V.confirm==="delw"?"Tap again to delete":"Delete this workout",()=>{ if (V.confirm!=="delw"){ V.confirm="delw"; render(); return; } S.changes.workouts=S.changes.workouts.filter(w=>w.id!==t.id); saveChanges(); go("workouts"); },"ghost wide"):null):null ];
}

/* ---------- logging ---------- */
function entry(ex, tid){
  const L=lib(ex.name)||{}, t=targetFor(ex,tid), had=ex.easy&&t.up?t.last?.sets.map(s=>Number(s.w)||0):null, w=(had?.length?(isAssisted(L)?Math.max(...had):Math.min(t.w,Math.max(...had))):t.w)??"";
  return { name:ex.name, note:ex.note||"", effort:ex.effort||"", hint:ex.easy?null:t.why&&(t.up||t.down)?t.why:null, bench:ex.bench||null, orig:ex.orig||ex.name, swappedFrom:ex.swapped&&ex.orig!==ex.name?ex.orig:undefined, target:{ sets:ex.sets, reps:ex.reps, weight:w===""?null:w, rest:ex.rest??90 }, sets:Array.from({length:ex.sets||3},()=>({ w:L.kind==="cardio"?0:w, r:"", done:false })) };
}
function start(t){
  if (S.active){ if (S.active.templateId!==t.id) toast("Finish or discard this one first"); go("workout"); return; }
  const now=new Date(); S.active={ id:"s-"+now.getTime(), templateId:t.id, templateName:title(t), status:"active", startedAt:now.toISOString(), date:localDate(now), week:weekOf(localDate(now)), goal:S.changes.goal, exercises:t.exercises.map(e=>entry(e,t.id)) };
  saveActive(); V.trim=V.moved=null; buzz(10); go("workout");
}
nav.start=start;
function startEmpty(place){ start({ id:"free", name:"Open workout", kind:"free", exercises:[] }); addLive(place); }
function addLive(place){ const a=S.active; pickExercise({ place:place==="cardio"?"gym":place||V.place, group:place==="cardio"?"cardio":"", taken:a.exercises.map(e=>e.name), onPick:n=>{ if (a.exercises.some(e=>e.name===n)) return toast("Already in this workout"); a.exercises.push(entry({...fresh(n),orig:n},a.templateId)); saveActive(); closeSheet(); render(); toast(`Added ${n}`); document.querySelector(".ex:last-of-type")?.scrollIntoView({block:"center"}); } }); }
const isDone=e=>e.sets.length>0&&e.sets.every(s=>s.done);
function viewWorkout(){
  const a=S.active; if (!a){ V.view="home"; return viewHome(); }
  const d=a.exercises.reduce((n,e)=>n+e.sets.filter(s=>s.done).length,0), n=a.exercises.reduce((x,e)=>x+e.sets.length,0), cur=a.exercises.findIndex(e=>!e.skipped&&!isDone(e));
  return [ h("div",{class:"whead"},h("div",{class:"spread"},h("h1",{},a.templateName.replace(/^Day \d · /,"")),h("span",{class:"clock",id:"elapsed"},mmss((Date.now()-new Date(a.startedAt))/1000))),barbell(parts(a.exercises),`${d} of ${n} sets done`)),
    ...a.exercises.map((e,i)=>card(e,i,i===cur)), h("div",{class:"stack"},btn("Add exercise",()=>addLive(),"wide"),btn(d?`Finish, ${d} set${d>1?"s":""} done`:"Check off a set to finish",()=>finish(),"primary big wide",{disabled:d?null:true}),btn(V.confirm==="discard"?"Tap again to throw it away":"Discard workout",discard,"ghost wide")) ];
}
function card(ex, ei, cur){
  const a=S.active, L=lib(ex.name)||{}, t=ex.target, last=lastFor(ex.name,a.templateId), info=()=>exerciseSheet({ name:ex.name, sets:t.sets, reps:t.reps, weight:t.weight, rest:t.rest, effort:ex.effort, note:ex.note, bench:ex.bench },{ swap:()=>swapLive(ei) }), cols=L.kind==="cardio"?["min","miles"]:L.kind==="time"?["lb","sec"]:[isAssisted(L)?"lb help":"lb","reps"];
  const top=h("div",{class:"exhead"},h("button",{class:"pinfo",type:"button","aria-label":`How to do ${ex.name}`,onclick:info},thumb(ex.name)),h("button",{class:"pmain",type:"button",onclick:info},h("b",{},ex.name),h("span",{},`${t.sets} × ${unitOf(L,t.reps)}${t.weight?`, ${t.weight} lb`:""}`)),iconBtn("more",`Options for ${ex.name}`,()=>menu(ei)));
  if (ex.skipped) return h("section",{class:"ex skipped"},top,h("div",{class:"row"},h("span",{class:"muted"},"Skipped today"),btn("Bring it back",()=>{ delete ex.skipped; saveActive(); render(); },"sm")));
  if (isDone(ex)&&!ex.open) return h("section",{class:"ex fin"},top,h("button",{class:"finrow",type:"button",onclick:()=>{ ex.open=true; render(); }},icon("check"),h("span",{},ex.sets.map(s=>setText(s,L)).join(", "))));
  const field=(s,si,k,l,mode)=>h("input",{id:`${k}-${ei}-${si}`,inputmode:mode,autocomplete:"off","aria-label":`${ex.name} set ${si+1} ${l}`,placeholder:k==="w"?(t.weight==null?(L.e==="Bodyweight"?"BW":l):String(t.weight)):k==="mi"?"–":String(t.reps),value:s[k]==null?"":String(s[k]),onfocus:e=>{ e.target.dataset.prev=e.target.value; e.target.value=""; },onblur:e=>{ if (e.target.value===""&&e.target.dataset.prev){ e.target.value=e.target.dataset.prev; s[k]=e.target.dataset.prev; saveActive(); } delete e.target.dataset.prev; },oninput:e=>{ const v=e.target.value.replace(",","."), old=e.target.dataset.prev; s[k]=v; if (k==="w") ex.sets.slice(si+1).forEach((x,j)=>{ if (!x.done&&(x.auto||String(x.w)===String(old))){ x.w=v; x.auto=true; const o=document.getElementById(`w-${ei}-${si+1+j}`); if (o) o.value=v; } }); saveActive(); }});
  return h("section",{class:"ex"+(cur?" cur":"")}, top, ex.hint?h("p",{class:"good small"},ex.hint):null, ex.note?h("p",{class:"small muted"},ex.note):null, last?h("p",{class:"small muted"},`Last, ${fmtDate(last.date)}: ${last.sets.map(s=>setText(s,L)).join(", ")}`):null,
    h("div",{class:"sets"},h("div",{class:"set hd"},h("span",{},"Set"),h("span",{},cols[0]),h("span",{},cols[1]),h("span",{})),ex.sets.map((s,si)=>h("div",{class:"set"+(s.done?" done":"")},h("span",{class:"n"},si+1),L.kind==="cardio"?field(s,si,"r","minutes","decimal"):field(s,si,"w","weight","decimal"),L.kind==="cardio"?field(s,si,"mi","miles","decimal"):field(s,si,"r",L.kind==="time"?"seconds":"reps","numeric"),h("button",{class:"chk",type:"button","aria-label":s.done?`Undo set ${si+1}`:`Complete set ${si+1}`,"aria-pressed":String(!!s.done),onclick:()=>toggle(ex,ei,s,si)},icon("check"))))),
    h("button",{class:"addset",type:"button",onclick:()=>{ const p=ex.sets.at(-1); ex.sets.push({w:p?p.w:"",r:"",done:false}); ex.open=true; saveActive(); render(); }},"Add set"));
}
function toggle(ex, ei, s, si){
  if (!s.done){
    if (s.r===""||s.r==null){ const r=repsOf(ex.target.reps); if (r&&r.lo===r.hi) s.r=String(r.lo); }
    if (!(num(s.r)>0)){ const el=document.getElementById(`r-${ei}-${si}`); if (el){ el.classList.add("need"); el.focus(); } toast(lib(ex.name)?.kind==="cardio"?"Type your minutes first":"Type the reps you got first"); return; }
    if ((s.w===""||s.w==null)&&ex.target.weight!=null) s.w=String(ex.target.weight);
    s.done=true; delete s.auto; buzz(20); const left=S.active.exercises.some(e=>!e.skipped&&!isDone(e)), nx=isDone(ex)?S.active.exercises.find(e=>!e.skipped&&!isDone(e))?.name:ex.name; if (isDone(ex)) delete ex.open; if (left) startRest(ex.target.rest, nx||ex.name); else stopRest();
  } else { s.done=false; ex.open=true; }
  saveActive(); render();
}
function menu(ei){
  const a=S.active, ex=a.exercises[ei], o=(l,s,f)=>h("button",{class:"opt",type:"button",onclick:()=>{ closeSheet(); f(); saveActive(); render(); }},h("b",{},l),s?h("span",{},s):null), mv=to=>{ a.exercises=move(a.exercises,ei,to); const f=checkWorkout(a.exercises.filter(e=>!e.skipped).map(e=>({name:e.name,sets:e.sets.length,reps:e.target.reps})),coachCtx()).find(x=>/order|cardio/.test(x.id)&&x.level==="warn"&&!S.changes.quiet["check-"+x.id]); if (f&&!a.warned?.includes(f.id)){ (a.warned||=[]).push(f.id); toast(`${f.title}. ${f.text.split(". ").pop()}`); } };
  sheet(()=>[head(ex.name), h("button",{class:"opt",type:"button",onclick:()=>swapLive(ei)},h("b",{},"Swap"),h("span",{},"Machine taken? Pick one that trains the same muscles.")), ei>0?o("Move up",null,()=>mv(ei-1)):null, ei<a.exercises.length-1?o("Move down",null,()=>mv(ei+1)):null, ei<a.exercises.length-1?o("Do it last","Come back when it's free.",()=>mv(a.exercises.length-1)):null, ex.sets.length>1&&!ex.sets.at(-1).done?o("Drop the last set",null,()=>ex.sets.pop()):null, ex.skipped?null:o("Skip today","Stays in your plan.",()=>{ ex.skipped=true; ex.sets=ex.sets.map(s=>s.done?s:{...s,r:""}); }),
    o("Remove for good",findTemplate(a.templateId)?"Takes it out of this workout from now on.":null,()=>{ const t=findTemplate(a.templateId), snap=clone(S.changes), old=clone(a.exercises); a.exercises.splice(ei,1); if (t&&t.exercises.some(e=>e.name===ex.name||e.orig===ex.orig)) saveList(t,t.exercises.filter(e=>e.name!==ex.name&&e.orig!==ex.orig)); toast(`Removed ${ex.name}`,()=>{ if (S.active){ S.active.exercises=old; saveActive(); } S.changes.days=snap.days; S.changes.workouts=snap.workouts; saveChanges(); render(); }); })]);
}
function swapLive(ei){
  const a=S.active, old=a.exercises[ei]; swapSheet({ name:old.name, orig:old.orig, templateId:a.templateId, apply:(n,guess)=>{ if (a.exercises.some(e=>e.name===n)) return toast("Already in this workout"); const kept=old.sets.filter(s=>s.done), orig=old.orig||old.name, t=n===orig?original(a.templateId,n):null, sameKind=(lib(n)?.kind||"")===(lib(old.name)?.kind||""), f=fresh(n);
    const e=entry({ name:n, orig, swapped:true, sets:Math.max(1,old.sets.length-kept.length), reps:sameKind?String(old.target.reps):f.reps, rest:old.target.rest, effort:old.bench?"1–2 reps short.":old.effort, ...(n===orig&&t?{...t,sets:Math.max(1,t.sets-kept.length)}:{}) },a.templateId); if (n===orig) delete e.swappedFrom;
    if (guess&&!lastFor(n)){ e.target.weight=guess.w; e.sets.forEach(s=>s.w=guess.w); e.hint=`${guess.w} lb is ${guess.text}. Adjust after set 1.`; }
    if (kept.length){ old.sets=kept; a.exercises.splice(ei+1,0,e); } else a.exercises[ei]=e; saveActive(); render(); toast(`Swapped in ${n}`); } });
}
function newBests(exs){
  const c=coachCtx(), out=[]; for (const e of exs){ const L=lib(e.name); if (isAssisted(L)||L?.kind) continue; let b=0,bs=null; for (const s of e.sets){ const v=e1rm(+s.w,+s.r); if (v>b){ b=v; bs=s; } } const p=Math.max(0,...history(c,e.name).map(x=>x.v)); if (b&&p&&Math.round(b)>Math.round(p)) out.push({ name:e.name, v:Math.round(b), prev:Math.round(p), set:`${bs.w}×${bs.r}` }); } return out;
}
function finish(sure){
  const a=S.active; if (!a) return;
  const loose=a.exercises.filter(e=>!e.skipped).flatMap(e=>e.sets).filter(s=>!s.done&&num(s.r)>0);
  if (loose.length && sure!==true) return void sheet(()=>[head(`${loose.length} set${loose.length>1?"s":""} not checked off`),h("p",{},"You typed reps but didn't tap the check."),btn("Count them",()=>{ for (const s of loose) s.done=true; saveActive(); closeSheet(); finish(true); },"primary wide"),btn("Leave them out",()=>{ closeSheet(); finish(true); },"wide")]);
  const exs=a.exercises.map(e=>({ name:e.name, ...(e.note?{note:e.note}:{}), ...(e.swappedFrom?{swappedFrom:e.swappedFrom}:{}), target:e.target, sets:e.sets.filter(s=>s.done&&num(s.r)>0).map(s=>({ w:num(s.w)??0, r:num(s.r), ...(num(s.mi)>0?{mi:num(s.mi)}:{}) })) })).filter(e=>e.sets.length); if (!exs.length) return toast("Check off a set first");
  const { warned, ...rest }=a, s={ ...rest, exercises:exs, prs:newBests(exs), status:"done", finishedAt:new Date().toISOString(), synced:false };
  S.sessions=S.sessions.filter(x=>x.id!==s.id); S.sessions.push(s); saveSessions(); if (problems.full){ toast("Phone storage is full. Free up space, then tap Finish again."); drawSync(); return; }
  S.active=null; saveActive(); stopRest(); V.lastId=s.id; buzz(s.prs.length?[40,60,40,60,80]:[30,50,30]); go("done"); syncAll();
}
function discard(){ if (V.confirm!=="discard"){ V.confirm="discard"; render(); return; } const old=S.active; V.confirm=null; S.active=null; saveActive(); stopRest(); go("home"); toast("Workout discarded",()=>{ if (!S.active){ S.active=old; saveActive(); go("workout"); } }); }
function viewDone(){
  const s=S.sessions.find(x=>x.id===V.lastId); if (!s){ V.view="home"; return viewHome(); }
  const min=Math.max(1,Math.round((new Date(s.finishedAt)-new Date(s.startedAt))/6e4)), sets=s.exercises.reduce((n,e)=>n+e.sets.length,0), vol=s.exercises.reduce((n,e)=>n+(lib(e.name)?.kind||isAssisted(lib(e.name))?0:e.sets.reduce((m,x)=>m+x.w*x.r,0)),0), st=(v,l)=>h("div",{class:"stat"},h("b",{},v),h("span",{},l));
  return [ h("section",{class:"hero"},h("h1",{},s.prs.length?`${s.prs.length} new best${s.prs.length>1?"s":""}`:"Workout done"),h("p",{class:"muted"},`${s.templateName}, ${fmtDate(s.date)}`),barbell(s.exercises.map(()=>1),"All plates loaded"),h("div",{class:"stats"},st(min,"min"),st(sets,"sets"),st(vol.toLocaleString("en-US"),"lb lifted"))),
    s.prs.length?h("section",{class:"card"},h("div",{class:"rows"},s.prs.map(p=>h("div",{class:"spread"},h("span",{},p.name),h("span",{class:"good"},`${p.set}, est. ${p.v} (was ${p.prev})`))))):null,
    h("section",{class:"card"},h("h3",{},"How did it feel?"),chips(["Easy","Good","Hard","Beat up"].map(f=>[f,f]),s.feel,f=>{ s.feel=s.feel===f?undefined:f; s.synced=false; saveSessions(); render(); },"How it felt"),h("textarea",{class:"notes",rows:3,maxlength:1000,"aria-label":"Notes for the Sunday review",placeholder:"Anything for the Sunday review? Sore elbow, machine taken, ran out of time.",oninput:e=>{ s.notes=e.target.value; s.synced=false; saveSessions(); }},s.notes||"")), btn("Done",()=>{ syncAll(); go("home"); },"primary big wide") ];
}

/* ---------- start-up ---------- */
document.getElementById("back").addEventListener("click",()=>{ if (V.view==="preview"&&V.editing){ V.editing=false; render(); return; } go(V.view==="preview"?"workouts":"home"); });
document.getElementById("gear").addEventListener("click",()=>go("settings"));
for (const b of document.querySelectorAll(".tab")) b.addEventListener("click",()=>go(b.dataset.view));
const typing=()=>document.body.classList.toggle("typing",!!document.activeElement?.matches?.(".sets input")); document.addEventListener("focusin",typing); document.addEventListener("focusout",()=>setTimeout(typing,0));
setInterval(()=>{ const e=document.getElementById("elapsed"); if (e&&S.active) e.textContent=mmss((Date.now()-new Date(S.active.startedAt))/1000); },1000);
let day=today();
function wake(){                                                                  // iPhone can hand back an emptied page after the app sat in the background
  if (document.visibilityState!=="visible") return; keepAwake(!!S.active&&V.view==="workout"); if (!app.childElementCount||app.offsetHeight<20||day!==today()){ day=today(); render(); } if (!["workout","done","preview"].includes(V.view)){ loadPlan().then(ok=>{ if (ok){ clearLib(); if (document.getElementById("sheet").hidden&&!["workout","done","preview"].includes(V.view)&&!app.contains(document.activeElement)) render(); } }); syncAll(); }
}
document.addEventListener("visibilitychange",wake); addEventListener("pageshow",wake);

function updates(){
  if (!("serviceWorker" in navigator)) return; let mine=false; const bar=document.getElementById("update");
  navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(reg=>{
    const offer=()=>{ if (!reg.waiting||!navigator.serviceWorker.controller) return; bar.hidden=false; };   // never swaps itself in during a workout
    offer(); reg.addEventListener("updatefound",()=>{ const w=reg.installing; w?.addEventListener("statechange",()=>{ if (w.state==="installed") offer(); }); });
    document.getElementById("update-btn").addEventListener("click",()=>{ mine=true; bar.hidden=true; reg.waiting?.postMessage("skipWaiting"); setTimeout(()=>location.reload(),2500); });
    setInterval(()=>reg.update().catch(()=>{}),18e5); setTimeout(warmPhotos,4000);
  }).catch(e=>window.LL.log("sw: "+e.message));
  navigator.serviceWorker.addEventListener("controllerchange",()=>{ if (mine) location.reload(); });
}
async function warmPhotos(){ if (navigator.connection?.saveData) return; for (const n of new Set((S.plan?.templates||[]).flatMap(t=>t.exercises.map(e=>e.name)))){ const i=S.catalog?.[n]?.img; if (i) for (const k of ["t","0","1"]) try{ await fetch(`img/ex/${i}-${k}.webp`,{priority:"low"}); }catch(e){ return; } } }

(async()=>{
  V.place=LS.get("place","gym"); if (!TABS.some(t=>t[0]===V.place)) V.place="gym";
  try{ await loadFiles(); }catch(e){ window.LL.log("files: "+e.message); }
  if (!S.catalog){ S.catalog={}; S.ready=[]; }
  if (!S.plan) await loadPlan();
  const moveOld=()=>{ try{ migrateSwaps(); }catch(e){ window.LL.log("swaps: "+e.message); } };
  moveOld(); render(); window.LL.ready(); resumeRest(); updates();
  const back=await Promise.race([restoreFromMirror(), new Promise(r=>setTimeout(()=>r([]),2500))]).catch(()=>[]); if (back.length){ clearLib(); render(); toast(`Restored ${back.join(" and ")}`); }
  loadPlan().then(ok=>{ if (ok){ clearLib(); moveOld(); if (!["workout","done"].includes(V.view)&&document.getElementById("sheet").hidden) render(); } }); syncAll();
})();
export { pushOn, GOALS, totalWeeks };
