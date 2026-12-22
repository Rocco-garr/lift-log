// Progress tab: graphs and history.
import { S, saveSessions, saveChanges, doneSessions, removeSession, syncAll, today, localDate } from "./store.js";
import { V, nav, h, btn, iconBtn, chips, sheet, closeSheet, head, toast, setText, num, thumb } from "./ui.js";
import { lib, DOW, MONTHS, parseDate, addDays, fmtDate, fmtShort, coachCtx, curWeek, weekOf, weekSessions, plannedPerWeek, streak, coreTemplates, countsForWeek } from "./plan.js";
import { GOALS, MUSCLES, history, weeklyVolume, weightTrend, trend, daysBetween } from "./coach.js";
import { BENCH } from "./config.js";
import { lineChart, barChart, volumeBars, table } from "./charts.js";
const stat=(v,l)=>h("div",{class:"stat"},h("b",{},String(v)),h("span",{},l));
const RANGES=[[28,"4 weeks"],[84,"12 weeks"],[9999,"All"]];

export function viewProgress(){
  return [ h("h1",{},"Progress"), chips([["graphs","Graphs"],["history","History"]],V.seg,k=>{ V.seg=k; nav.render(); },"Section"), ...(V.seg==="history"?histView():graphs()) ];
}
function graphs(){
  const done=doneSessions(), ctx=coachCtx(); if (!done.length) return [h("div",{class:"empty"},"Finish a workout and your graphs start here.")];
  return [ h("div",{class:"stats"}, stat(`${weekSessions(curWeek()).length}/${plannedPerWeek()}`,"this week"), stat(streak(),"week streak"), stat(done.length,"workouts")), lift(ctx), volume(ctx), weight(ctx), weekly(), records(done) ];
}
function lift(ctx){
  const count=new Map(); for (const s of ctx.sessions) for (const e of s.exercises) count.set(e.name,(count.get(e.name)||0)+1);
  const names=[...count.keys()].filter(n=>history(ctx,n).length>1).sort((a,b)=>(b===BENCH)-(a===BENCH)||count.get(b)-count.get(a)); if (!names.length) return h("section",{class:"card"},h("h3",{},"Strength"),h("p",{class:"muted"},"Do the same lift twice and its graph shows up here."));
  const name=names.includes(V.lift)?V.lift:names[0], all=history(ctx,name), pts=all.filter(p=>daysBetween(p.date,ctx.today)<=V.range), k=pts.length>2?trend(pts):null, goal=name===BENCH&&ctx.protect?ctx.protect.target:null, cur=(pts[pts.length-1]||all[all.length-1]);
  const sel=h("select",{class:"bigsel","aria-label":"Lift to graph",onchange:e=>{ V.lift=e.target.value; nav.render(); }},names.map(n=>h("option",{value:n,selected:n===name},n)));
  return h("section",{class:"card"}, sel, h("div",{class:"spread end"}, h("div",{class:"bignum"},Math.round(cur.v),h("small",{},"lb estimated max")), k!=null?h("span",{class:"delta "+(k>0.05?"up":k<-0.05?"dn":"")},`${k>=0?"▲":"▼"} ${Math.abs(k).toFixed(1)} lb/week`):null),
    chips(RANGES,V.range,r=>{ V.range=r; nav.render(); },"Time range"),
    pts.length>1 ? (V.tables.lift?table(["Date","Best set","Est. max"],pts.slice().reverse().map(p=>[fmtShort(p.date),`${p.w}×${p.r}`,Math.round(p.v)])):lineChart(pts.map(p=>({date:p.date,v:p.v,sub:`${p.w}×${p.r}`})),{goal,label:name})) : h("p",{class:"muted"},"Not enough in this range. Pick a longer one."),
    h("div",{class:"spread"}, h("span",{class:"muted small"},"Estimated from your best set each day."), btn(V.tables.lift?"Graph":"Table",()=>{ V.tables.lift=!V.tables.lift; nav.render(); },"sm")));
}
function volume(ctx){
  const g=GOALS[ctx.goal], v=weeklyVolume(ctx,V.volWk?1:4);
  return h("section",{class:"card"}, h("h3",{},"Hard sets per muscle"), h("p",{class:"muted small"},`The grey band is what ${g.name.toLowerCase()} calls for: ${g.sets[0]}–${g.sets[1]} a week. Helper muscles get half credit.`),
    chips([[false,"4-week average"],[true,"Last 7 days"]],V.volWk,k=>{ V.volWk=k; nav.render(); },"Period"), v.weeks?volumeBars(v.avg,MUSCLES,g.sets):h("p",{class:"muted"},"Nothing logged in this stretch."));
}
export function weighSheet(){
  const last=S.changes.weights[S.changes.weights.length-1], day=h("input",{id:"wd",type:"date",value:today(),max:today()}), inp=h("input",{id:"wt",inputmode:"decimal",placeholder:last?String(last.w):"lb",autocomplete:"off"}), hi=h("input",{id:"wh",inputmode:"numeric",placeholder:"inches",value:S.changes.height||""}), msg=h("p",{class:"bad small",role:"alert"});
  sheet(redraw=>[ head("Bodyweight","Morning, after the bathroom, before food. Same scale."), h("div",{class:"two"},h("div",{class:"field"},h("label",{for:"wt"},"Weight (lb)"),inp),h("div",{class:"field"},h("label",{for:"wd"},"Date"),day)), h("div",{class:"field"},h("label",{for:"wh"},"Height in inches (optional, helps the trainer keep cuts safe)"),hi), msg,
    btn("Save",()=>{ const w=num(inp.value), ht=num(hi.value), c=S.changes; if (ht!=null&&(ht<48||ht>90)){ msg.textContent="Height should be in inches, like 72."; return; } if (w==null&&ht===(c.height||null)){ msg.textContent="Type your weight first."; return; } if (w!=null&&(w<70||w>600)){ msg.textContent="That doesn't look like pounds."; return; } if (w!=null&&(!day.value||day.value>today())){ msg.textContent="Pick today or an earlier day."; return; }
      if (w!=null){ c.weights=[...c.weights.filter(p=>p.d!==day.value),{d:day.value,w:Math.round(w*10)/10}].sort((a,b)=>a.d.localeCompare(b.d)); c.weightsGone=(c.weightsGone||[]).filter(d=>d!==day.value); } c.height=ht; saveChanges(); closeSheet(); toast("Saved"); nav.render(); },"primary wide"),
    S.changes.weights.length?h("div",{class:"wlist"},S.changes.weights.slice(-10).reverse().map(p=>h("div",{class:"spread"},h("span",{},fmtDate(p.d)),h("b",{},`${p.w} lb`),iconBtn("trash",`Delete ${p.d}`,()=>{ S.changes.weights=S.changes.weights.filter(x=>x.d!==p.d); S.changes.weightsGone=[...(S.changes.weightsGone||[]),p.d].slice(-60); saveChanges(); redraw(); nav.render(); })))):null ]);
}
function weight(ctx){
  const w=S.changes.weights.filter(p=>daysBetween(p.d,today())<=Math.max(V.range,28)), t=weightTrend(ctx), g=GOALS[ctx.goal], last=S.changes.weights[S.changes.weights.length-1];
  const lo=last?g.rate[0]/100*last.w:0, hi=last?g.rate[1]/100*last.w:0, f=x=>`${x>0?"+":x<0?"−":""}${Math.abs(x).toFixed(1)}`;
  return h("section",{class:"card"}, h("div",{class:"spread"},h("h3",{},"Bodyweight"),btn("Log weight",weighSheet,"sm primary")), last?h("div",{class:"spread end"},h("div",{class:"bignum"},last.w,h("small",{},"lb")),t.ready?h("span",{class:"delta"},`${f(t.lbPerWeek)} lb/week`):null):null,
    w.length>1?lineChart(w.map(p=>({date:p.d,v:p.w})),{label:"Bodyweight",dp:1}):h("p",{class:"muted"},last?"One more weigh-in starts the graph.":"The trainer can't judge your food without this. It takes ten seconds."),
    last?h("p",{class:"muted small"},`Your goal wants ${f(lo)} to ${f(hi)} lb a week.${t.ready?"":" The trend needs 4 weigh-ins across 2 weeks."}`):null);
}
function weekly(){
  const n=Math.max(8,Math.min(16,curWeek())), monday=addDays(parseDate(today()),-((new Date().getDay()+6)%7)), done=doneSessions().filter(countsForWeek);
  const cols=Array.from({length:n},(_,i)=>{ const a=addDays(monday,-7*(n-1-i)), A=localDate(a), B=localDate(addDays(a,6)); return { label:`${a.getMonth()+1}/${a.getDate()}`, title:`Week of ${fmtShort(A)}`, n:done.filter(s=>s.date>=A&&s.date<=B).length, cur:i===n-1 }; });
  return h("section",{class:"card"},h("h3",{},"Workouts per week"),barChart(cols,{max:plannedPerWeek(),target:plannedPerWeek()}),h("p",{class:"muted small"},`The dashed line is your plan: ${plannedPerWeek()} a week.`));
}
function records(done){
  const best=new Map(), prs=done.flatMap(s=>(s.prs||[]).map(p=>({...p,date:s.date}))).filter(p=>!lib(p.name)?.assist).slice(0,6);
  for (const s of done) for (const e of s.exercises){ const L=lib(e.name); if (L?.assist||L?.kind) continue; for (const x of e.sets){ const w=num(x.w)||0,r=num(x.r)||0; if (!w||!r) continue; const c=best.get(e.name); if (!c||w>c.w||(w===c.w&&r>c.r)) best.set(e.name,{w,r,date:s.date}); } }
  return h("section",{class:"card"},h("h3",{},"Records"), prs.length?h("div",{class:"rows"},prs.map(p=>h("div",{class:"spread"},h("span",{},p.name),h("span",{class:"good"},`${p.set}, ${fmtShort(p.date)}`)))):h("p",{class:"muted"},"New bests show up here."), h("details",{class:"more"},h("summary",{},"Heaviest set on every exercise"),h("div",{class:"rows"},[...best].sort((a,b)=>a[0].localeCompare(b[0])).map(([n,b])=>h("div",{class:"spread"},h("span",{},n),h("b",{},`${b.w}×${b.r}`))))));
}

/* ---------- history ---------- */
function calendar(){
  const now=new Date(), base=new Date(now.getFullYear(),now.getMonth()+V.calOffset,1), y=base.getFullYear(), m=base.getMonth(), days=new Date(y,m+1,0).getDate(), by=new Map(), plan=new Set(coreTemplates().map(t=>t.weekday)), T=today();
  for (const s of doneSessions()) by.set(s.date,[...(by.get(s.date)||[]),s]); const cells=Array.from({length:base.getDay()},()=>h("span",{})); let n=0;
  for (let d=1;d<=days;d++){ const ds=localDate(new Date(y,m,d)), l=by.get(ds); if (l) n++; const c="cd"+(l?" did":plan.has(new Date(y,m,d).getDay())&&ds>=T?" plan":"")+(ds===T?" today":""); cells.push(l?h("button",{class:c,type:"button","aria-label":`${fmtDate(ds)}, trained`,onclick:()=>sheet(()=>[head(fmtDate(ds)),...l.map(s=>h("div",{class:"sec"},h("h4",{},s.templateName),lines(s)))])},d):h("span",{class:c},d)); }
  return h("section",{class:"card"},h("div",{class:"spread"},h("h3",{},`${MONTHS[m]} ${y}`),h("div",{class:"row"},h("span",{class:"muted small"},`${n} day${n===1?"":"s"}`),iconBtn("back","Previous month",()=>{ V.calOffset--; nav.render(); }),iconBtn("next","Next month",()=>{ V.calOffset++; nav.render(); },{disabled:V.calOffset>=0||null}))),h("div",{class:"cal dow","aria-hidden":"true"},DOW.map(d=>h("span",{},d[0]))),h("div",{class:"cal"},cells));
}
export const lines = s => s.exercises.map(e=>h("div",{class:"hx"},thumb(e.name,"s"),h("div",{},h("b",{},e.name),h("span",{},e.sets.map(x=>setText(x,lib(e.name))).join(", ")))));
function editSheet(s){
  const copy=JSON.parse(JSON.stringify(s.exercises));
  sheet(()=>[head("Fix this workout",fmtDate(s.date)), ...copy.map(e=>h("div",{class:"sec"},h("h4",{},e.name),e.sets.map((x,i)=>h("div",{class:"set"},h("span",{class:"n"},i+1),h("input",{inputmode:"decimal",value:x.w??"","aria-label":`${e.name} set ${i+1} weight`,oninput:ev=>{ x.w=num(ev.target.value)??0; }}),h("input",{inputmode:"numeric",value:x.r??"","aria-label":`${e.name} set ${i+1} reps`,oninput:ev=>{ x.r=num(ev.target.value)??0; }}),h("span",{}))))), h("p",{class:"muted small"},"Set reps to 0 to mark a set as skipped."), btn("Save",()=>{ s.exercises=copy; s.prs=[]; s.synced=false; saveSessions(); syncAll(); closeSheet(); toast("Saved"); nav.render(); },"primary wide")]);
}
function histView(){
  const l=doneSessions(); return [ calendar(), ...(l.length?l.slice(0,V.histN||30).map(s=>{ const mins=s.finishedAt?Math.round((new Date(s.finishedAt)-new Date(s.startedAt))/6e4):0, n=s.exercises.reduce((a,e)=>a+e.sets.filter(x=>Number(x.r)>0).length,0);
    return h("details",{class:"card hist"}, h("summary",{},h("div",{},h("b",{},s.templateName),h("span",{class:"muted small"},`${fmtDate(s.date)}${mins>1&&mins<300?`, ${mins} min`:""}, ${n} sets${s.feel?`, ${s.feel.toLowerCase()}`:""}`)),s.prs?.length?h("span",{class:"pill good"},`${s.prs.length} PR${s.prs.length>1?"s":""}`):S.token&&!s.synced?h("span",{class:"pill warn"},"Not backed up"):null), ...lines(s), s.notes?h("p",{class:"note"},s.notes):null,
      h("div",{class:"row"},btn("Edit",()=>editSheet(s),"sm"),btn(V.confirm===s.id?"Tap again to delete":"Delete",e=>{ if (V.confirm!==s.id){ V.confirm=s.id; e.target.textContent="Tap again to delete"; return; } V.confirm=null; removeSession(s.id); toast("Deleted"); nav.render(); },"sm"))); }):[h("div",{class:"empty"},"No finished workouts yet.")]), l.length>(V.histN||30)?btn("Show older",()=>{ V.histN=(V.histN||30)+30; nav.render(); },"wide"):null ];
}
export { weekOf, saveChanges };
