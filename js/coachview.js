// Trainer tab and Settings.
import { S, LS, saveChanges, saveSessions, doneSessions, syncAll, loadPlan, problems } from "./store.js";
import { V, nav, h, btn, chips, sheet, closeSheet, head, toast, setText } from "./ui.js";
import { lib, coachCtx, curWeek, fmtDate, addDays, planStart, localDate, totalWeeks, findTemplate, saveList, newSlot, staleEdits, isEdited, clearLib, benchBest, title } from "./plan.js";
import { GOALS, insights, weeklyVolume, weightTrend, history, daysBetween, MUSCLES } from "./coach.js";
import { EVIDENCE, CONF } from "./evidence.js";
import { conf, refs, pickExercise, exerciseSheet } from "./sheets.js";
import { weighSheet } from "./progress.js";
import { push, pushReady, pushOn, enablePush, disablePush, testPush, unlock, ding } from "./timer.js";
import { PUSH_URL, DATA_REPO, BENCH } from "./config.js";

const HIDE_DAYS=28;
export const visible = () => { const q=S.changes.quiet, t=localDate(new Date()); return insights(coachCtx()).filter(i=>!(q[i.id] && daysBetween(q[i.id],t)<HIDE_DAYS)); };
function act(a){
  if (a.type==="weigh") return weighSheet();
  if (a.type==="goal") return goalSheet();
  if (a.type==="exercise") return exerciseSheet({name:a.name});
  if (a.type==="edit"){ V.id=a.template; V.editing=true; return nav.go("preview"); }
  if (a.type==="addTo"){ const t=findTemplate(a.template); if (!t) return; const before=JSON.stringify(S.changes.days[t.id]??null), have=new Set(t.exercises.map(e=>e.name)); const kept=t.exercises.filter(e=>!(a.drop||[]).includes(e.name)); saveList(t,[...kept.slice(0,1),...a.exercises.filter(e=>!have.has(e.name)).map(e=>({id:newSlot(),...e})),...kept.slice(1)]); V.id=t.id; V.editing=false; nav.go("preview"); return toast(`${t.name} updated`,()=>{ const b=JSON.parse(before); if (b) S.changes.days[t.id]=b; else delete S.changes.days[t.id]; saveChanges(); nav.render(); }); }
  if (a.type==="pick") return pickExercise({ title:`Work for ${a.muscle}`, group:/delts/.test(a.muscle)?"shoulders":a.muscle, onPick:n=>chooseDay(n) });
}
function chooseDay(name){ sheet(()=>[head("Add to which workout?",name), ...nav.templates().filter(t=>t.kind!=="ready"&&!t.optional).map(t=>h("button",{class:"opt",type:"button",onclick:()=>{ if (t.exercises.some(e=>e.name===name)) return toast("Already in that one"); const L=lib(name); saveList(t,[...t.exercises,{id:newSlot(),name,sets:3,reps:L.kind==="cardio"?"20":L.c?"8-12":"10-15",rest:L.c?90:60}]); closeSheet(); toast(`Added to ${t.name}`); nav.render(); }},h("b",{},title(t)),h("span",{},`${t.exercises.length} exercises`)))]); }
export function insightCard(i, compact){
  return h("article",{class:"tip-card s"+i.sev}, h("h3",{},i.title), h("p",{},i.text), h("div",{class:"row"}, i.act?btn(i.act.label,()=>act(i.act),"sm primary"):null, i.id!=="start"?btn("Hide",()=>{ S.changes.quiet[i.id]=localDate(new Date()); saveChanges(); nav.render(); toast("Hidden for 4 weeks",()=>{ delete S.changes.quiet[i.id]; saveChanges(); nav.render(); }); },"sm ghost"):null, conf(i.conf)), compact?null:refs(i.refs));
}

/* ---------- goal ---------- */
export function goalSheet(){
  sheet(()=>[ head("Your goal","One at a time. Everything the trainer says follows the one you pick."), ...Object.entries(GOALS).map(([k,g])=>h("button",{class:"opt",type:"button","aria-pressed":String(k===S.changes.goal),onclick:()=>{ if (k!==S.changes.goal){ S.changes.goal=k; saveChanges(); toast(g.name); } closeSheet(); nav.render(); }},h("b",{},g.name),h("span",{},g.why))) ]);
}
function goalCard(){
  const g=GOALS[S.changes.goal], w=S.changes.weights.at(-1)?.w, row=(a,b)=>h("div",{class:"spread top"},h("span",{class:"muted"},a),h("span",{class:"rt"},b)), lb=x=>`${x>0?"+":x<0?"−":""}${Math.abs(x/100*w).toFixed(1)}`;
  return h("section",{class:"card"}, h("div",{class:"spread"},h("h2",{},g.name),btn("Change",goalSheet,"sm")), h("p",{class:"muted"},g.why),
    h("div",{class:"rows"}, row("Sets per muscle",`${g.sets[0]}–${g.sets[1]} a week`), row("Reps",g.reps), row("Effort",g.effort), row("Rest",g.rest), row("Bodyweight", w?`${lb(g.rate[0])} to ${lb(g.rate[1])} lb a week`:g.rate[1]<=0?"Down slowly":g.rate[0]>0?"Up slowly":g.rate[1]>=.25&&g.rate[0]>=0?"Steady to slightly up":"Steady"), row("Protein", w?`${Math.round(g.protein[0]*w/5)*5}–${Math.round(g.protein[1]*w/5)*5} g a day`:`${g.protein[0]}–${g.protein[1]} g per lb of bodyweight`), row("Cardio",g.cardio)),
    h("label",{class:"switch"},h("input",{type:"checkbox",checked:S.changes.protect,onchange:e=>{ S.changes.protect=e.target.checked; saveChanges(); nav.render(); }}),h("span",{},h("b",{},`Protect my ${S.plan?.goal||185} bench`),h("small",{},"Warns you when a workout, swap or order would cost your bench. Doesn't change the goal above."))), refs(g.refs));
}

/* ---------- Ask Claude ---------- */
const ASKS=["What should I change this week?","Why has my bench slowed down?","Is my workout order hurting me?","Build me a workout for today","Am I eating enough for my goal?"];
export function briefing(q){
  const c=coachCtx(), g=GOALS[c.goal], v=weeklyVolume(c), w=weightTrend(c), L=[];
  L.push(q,"","Here is my data from Lift Log. Use current research, tell me when you're unsure, and don't just agree with me.",`Goal (only one is active): ${g.name}. Targets: ${g.sets.join("–")} sets per muscle a week, bodyweight ${g.rate.join(" to ")}% a week.`);
  if (c.protect) L.push(`Protected lift: bench ${c.protect.target}. Best estimate in the last 4 weeks: ${Math.round(benchBest()||0)||"none"}. Plan week ${curWeek()} of ${totalWeeks()}.`);
  L.push(w.ready?`Bodyweight: ${w.avg.toFixed(1)} lb, ${w.lbPerWeek>=0?"+":""}${w.lbPerWeek.toFixed(2)} lb a week.`:S.changes.weights.length?`Bodyweight: ${S.changes.weights.at(-1).w} lb (not enough weigh-ins for a trend).`:"Bodyweight: not logged yet.");
  L.push(`Average hard sets a week: ${MUSCLES.map(m=>`${m} ${v.avg[m]}`).join(", ")}.`,"","The trainer flagged: "+(insights(c).filter(i=>i.sev>=2).map(i=>i.title).join("; ")||"nothing"),"","Last workouts, newest first:");
  for (const s of c.sessions.slice(0,8)) L.push(`${s.date} ${s.templateName}${s.feel?` (${s.feel})`:""}: ${s.exercises.map(e=>`${e.name} ${e.sets.filter(x=>x.r>0).map(x=>setText(x,lib(e.name))).join(", ")||"skipped"}`).join("; ")}${s.notes?` Notes: ${s.notes}`:""}`);
  L.push("",`Full history is in my GitHub repo ${DATA_REPO} if you can open it.`); return L.join("\n");
}
function askCard(){
  const box=h("textarea",{id:"ask",rows:3,maxlength:600,placeholder:"Ask anything about your training","aria-label":"Your question"},""), out=h("p",{class:"small muted",role:"status"},"Copies your question with your numbers and opens Claude. Paste it there and send. No API key involved.");
  return h("section",{class:"card"},h("h2",{},"Ask Claude"),box,h("div",{class:"chips wrap"},ASKS.map(a=>h("button",{class:"chip",type:"button",onclick:()=>{ box.value=a; }},a))),btn("Copy and open Claude",async()=>{ const q=box.value.trim()||ASKS[0]; try{ await navigator.clipboard.writeText(briefing(q)); out.textContent="Copied. Paste it into Claude."; window.open("https://claude.ai/new","_blank","noopener,noreferrer"); }catch(e){ out.textContent="Your phone blocked copying. Tap the button once more."; } },"primary wide"),out);
}
function reviewCard(){
  const r=S.plan?.review; let w=Math.max(curWeek(),(r?.week||0)+1); const d=planStart()&&w<=totalWeeks()?addDays(planStart(),w*7-1):null; if (!r&&!d) return null;
  return h("section",{class:"card"},h("h2",{},r?.week?`Sunday review, week ${r.week}`:"Sunday review"),r?.summary?h("p",{},r.summary):h("p",{class:"muted"},"Every Sunday Claude reads your week and sets the next one."),r?.changes?.length?h("details",{class:"more"},h("summary",{},`${r.changes.length} change${r.changes.length>1?"s":""} to your plan`),h("ul",{},r.changes.map(c=>h("li",{},c)))):null,r?.next?h("p",{class:"note"},r.next):null,d?h("p",{class:"muted small"},`Next review: ${fmtDate(localDate(d))}.`):null);
}
export function viewCoach(){
  const l=visible();
  return [ h("h1",{},"Trainer"), goalCard(), l.length?h("div",{class:"stack"},l.map(i=>insightCard(i))):h("p",{class:"muted"},"Nothing to flag. Keep going."), askCard(), reviewCard(),
    h("details",{class:"card more"},h("summary",{},"The research behind it"),h("p",{class:"muted small"},"General training info, not medical advice. If something hurts, stop and get it checked."),Object.values(EVIDENCE).filter(e=>e.u).map(e=>h("div",{class:"sec"},h("h4",{},e.t),h("p",{},e.f),h("p",{class:"small"},h("a",{href:e.u,target:"_blank",rel:"noopener noreferrer"},e.y),` · ${CONF[e.s]}`)))) ];
}

/* ---------- settings ---------- */
export function viewSettings(){
  const un=doneSessions().filter(s=>!s.synced).length, tok=h("input",{id:"token",type:"password",autocomplete:"off",autocapitalize:"off",spellcheck:"false",placeholder:S.token?"Saved. Paste a new one to replace it.":"github_pat_…"}), msg=h("p",{class:"small",role:"status"}), stale=staleEdits(), edited=(S.plan?.templates||[]).filter(t=>isEdited(t.id)), log=LS.get("errlog",[]);
  return [ h("h1",{},"Settings"),
    h("section",{class:"card"},h("h2",{},"Backup"),h("p",{},!S.token?"Your workouts are only on this phone. Add a GitHub token to back them up.":un?`${un} workout${un>1?"s":""} waiting to back up.`:"Everything is backed up to your private repo."),S.token&&!/^github_pat_/.test(S.token)?h("p",{class:"bad"},"Your saved token is a classic one, and it can open every repo you own. Make a fine-grained one below, then delete the old one on GitHub."):null,h("p",{class:"small "+(S.syncBad?"bad":"muted")},S.syncMsg),problems.full?h("p",{class:"bad"},"This phone's storage is full. Free up space so workouts keep saving."):null,
      h("div",{class:"field"},h("label",{for:"token"},"GitHub token"),tok),msg,h("div",{class:"row"},btn("Save and back up",()=>{ const v=tok.value.trim(); if (v){ if (/^(ghp_|gho_|ghs_)/.test(v)){ msg.className="small bad"; msg.textContent="That's a classic token. It can open every repo you own. Make a fine-grained one for lift-log-data only."; return; } if (!/^github_pat_\w{20,}$/.test(v)){ msg.className="small bad"; msg.textContent="That doesn't look like a fine-grained token. It starts with github_pat_."; return; } S.token=v; LS.set("token",v); tok.value=""; } syncAll().then(nav.render); },"primary"),S.token?btn("Remove token",()=>{ S.token=""; LS.set("token",""); nav.render(); }):null),
      h("details",{class:"more"},h("summary",{},"How to make a token"),h("ol",{class:"steps"},["On github.com: Settings, Developer settings, Fine-grained tokens, Generate new token.","Repository access: Only select repositories, then lift-log-data. Nothing else.","Permissions: Contents, Read and write. Nothing else.","Set an expiration date, copy it, and paste it above."].map(x=>h("li",{},x))))),
    h("section",{class:"card"},h("h2",{},"Rest timer"),
      !PUSH_URL?h("p",{},"Rings while the app is open on screen. The locked-phone alert is built and waits for its free Cloudflare address."):!pushReady()?h("p",{},"Open Lift Log from your home screen to turn on the locked-phone alert."):h("p",{},pushOn()?"The locked-phone alert is on.":"Get a notification when rest is over, even with the phone locked."),push.bad?h("p",{class:"bad small"},push.bad):null,
      h("div",{class:"row"},PUSH_URL&&pushReady()?btn(pushOn()?"Turn off alert":"Turn on alert",async e=>{ e.target.disabled=true; try{ pushOn()?await disablePush():await enablePush(); toast(pushOn()?"Alert is on":"Alert is off"); }catch(x){ toast(x.message||"That didn't work"); } nav.render(); },"primary"):null,pushOn()?btn("Test in 10 seconds",()=>testPush().then(()=>toast("Lock your phone now"),()=>toast("The timer service didn't answer"))):null,btn("Play the bell",()=>{ unlock(); setTimeout(ding,60); })),
      tog("loudDing",false,"Ring on silent","May pause your music.",unlock),tog("awake",true,"Keep the screen on during workouts","So the bell always works.")),
    h("section",{class:"card"},h("h2",{},"My plan changes"),edited.length||stale.length?null:h("p",{class:"muted"},"None. When you add, remove or reorder exercises, it shows here."),edited.map(t=>h("div",{class:"spread"},h("span",{},t.name),btn("Undo all",()=>{ const o=S.changes.days[t.id]; delete S.changes.days[t.id]; saveChanges(); nav.render(); toast(`${t.name} is back to the plan`,()=>{ S.changes.days[t.id]=o; saveChanges(); nav.render(); }); },"sm"))),stale.length?h("p",{class:"muted small"},`${stale.length} of your edits point at exercises the Sunday review already replaced: ${stale.map(s=>s.template).join(", ")}.`):null,
      Object.keys(S.changes.quiet).length?btn("Bring back hidden tips",()=>{ S.changes.quiet={}; saveChanges(); toast("Tips are back"); },"sm"):null),
    h("section",{class:"card"},h("h2",{},"App"),h("p",{class:"muted small"},`Version 10. Plan updated ${S.plan?.updated||"never"}.`),h("div",{class:"row"},btn("Refresh plan",async()=>{ toast(await loadPlan()?"Plan is up to date":"No connection"); clearLib(); syncAll(); nav.render(); }),btn("Copy all my data",()=>navigator.clipboard.writeText(JSON.stringify({sessions:S.sessions,changes:S.changes},null,2)).then(()=>toast("Copied"),()=>toast("Couldn't copy"))),btn("Repair the app",()=>{ if (navigator.onLine===false) return toast("Connect to the internet first"); window.LL.repair(); })),
      log.length?h("details",{class:"more"},h("summary",{},`${log.length} recent error${log.length>1?"s":""}`),log.map(x=>h("p",{class:"small muted"},`${x.t.slice(0,16).replace("T"," ")} ${x.m}`)),btn("Clear",()=>{ LS.set("errlog",null); nav.render(); },"sm")):null) ];
}
function tog(k,d,t,s,after){ return h("label",{class:"switch"},h("input",{type:"checkbox",checked:LS.get(k,d),onchange:e=>{ LS.set(k,e.target.checked); after?.(); }}),h("span",{},h("b",{},t),h("small",{},s))); }
export { BENCH, history, chips, saveSessions };
