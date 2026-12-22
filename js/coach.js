// The trainer. Pure functions: data in, advice out. No DOM, no network, no storage, so tests/coach.test.mjs can check every rule.
//
// Two rules keep the advice from contradicting itself:
//   1. Exactly ONE primary goal is active. Every target (sets, reps, effort, weight trend, cardio) comes from that goal's row in GOALS.
//   2. A protected lift (the 185 bench) can sit beside any goal. It only adds checks about that lift; it never changes the goal's targets.
//
// ctx = { sessions (done, newest first), lib(name), templates (resolved: [{id,name,weekday,optional,exercises}]), goal, protect: {name,target}|null,
//         weights: [{d,w}] , height (inches|null), today: "YYYY-MM-DD", planWeek }

export const MUSCLES = ["chest","back","front delts","side delts","rear delts","biceps","triceps","quads","hamstrings","glutes","calves","core"];
export const GOALS = {
  lean:     { name: "Build muscle, stay lean", short: "Muscle, lean", sets: [10,20], reps: "6–15", effort: "0–2 reps left. Last set of machine and cable work to failure.", rest: "1.5–3 min", rate: [0, 0.25], protein: [0.7,1.0], cardio: "2–3 easy sessions a week, after lifting or on another day.", why: "Enough food to grow, slow enough that little of it is fat.", refs: ["pelland","acsm26","failure","surplus","protein"] },
  strength: { name: "Get stronger", short: "Strength", sets: [6,15], reps: "1–6 on main lifts, 6–12 on the rest", effort: "1–3 reps left on main lifts. No grinding.", rest: "3–5 min on main lifts", rate: [-0.1, 0.35], protein: [0.7,1.0], cardio: "Keep it easy and away from heavy leg work.", why: "Heavy practice on the lifts you want to move, done first and often.", refs: ["acsm26","order","pelland","failure"] },
  gain:     { name: "Gain weight", short: "Gain", sets: [10,20], reps: "6–15", effort: "0–2 reps left", rest: "1.5–3 min", rate: [0.25, 0.5], protein: [0.7,1.0], cardio: "1–2 short easy sessions for your heart. More just burns the food you're trying to keep.", why: "A steady surplus. Past about half a percent a week, most of the extra is fat.", refs: ["surplus","pelland","protein"] },
  cut:      { name: "Lose fat, keep muscle", short: "Lose fat", sets: [8,16], reps: "5–12, keep the weights heavy", effort: "1–2 reps left", rest: "2–3 min", rate: [-0.75, -0.3], protein: [0.8,1.1], cardio: "2–4 sessions a week. Cycling or incline walking costs your legs the least.", why: "A modest deficit with heavy lifting tells your body to keep the muscle.", refs: ["deficit","protein","maintain"] },
  maintain: { name: "Maintain", short: "Maintain", sets: [4,10], reps: "5–12", effort: "1–3 reps left", rest: "As needed", rate: [-0.15, 0.15], protein: [0.7,0.9], cardio: "Whatever you enjoy.", why: "Keeping what you built takes far less than building it, if the weights stay heavy.", refs: ["maintain"] },
  cardio:   { name: "Cardio fitness", short: "Cardio", sets: [4,10], reps: "5–12", effort: "1–3 reps left", rest: "1.5–3 min", rate: [-0.25, 0.25], protein: [0.7,0.9], cardio: "150+ easy minutes a week, or 75+ hard minutes. Add one harder day once that feels fine.", why: "Most of the work goes to your heart and lungs. Two lifting days hold your muscle.", refs: ["concurrent","maintain","practice"] }
};
const BIG = new Set(["chest","back","quads","hamstrings","glutes"]);
const PRIORITY = { lean: MUSCLES, gain: MUSCLES, strength: ["chest","back","front delts","triceps","quads","hamstrings","glutes"], cut: ["chest","back","quads","hamstrings"], maintain: ["chest","back","quads","hamstrings"], cardio: ["back","quads","hamstrings"] };

/* ---------- small helpers ---------- */
const DAY = 864e5;
const t = d => { const [y,m,dd]=d.split("-").map(Number); return Date.UTC(y,m-1,dd); };
export const daysBetween = (a,b) => Math.round((t(b)-t(a))/DAY);
export const e1rm = (w,r) => (w>0 && r>=1 && r<=15) ? w*(1+r/30) : 0;           // Epley. Past ~10 reps it's a rough guide.
export const repsOf = s => { const m=String(s??"").match(/(\d+)\s*[-–]\s*(\d+)/); if (m) return {lo:+m[1],hi:+m[2]}; const n=parseFloat(s); return Number.isFinite(n) ? {lo:n,hi:n} : null; };
const real = e => (e?.sets||[]).filter(s=>s && Number(s.r)>0);                    // a set saved with 0 reps was skipped, not trained
const cap = s => s[0].toUpperCase()+s.slice(1);
const list = a => a.length<2 ? a.join("") : a.slice(0,-1).join(", ")+" and "+a[a.length-1];
const median = a => { const s=[...a].sort((x,y)=>x-y), n=s.length; return n ? (n%2 ? s[(n-1)/2] : (s[n/2-1]+s[n/2])/2) : 0; };
export const isAssisted = L => !!L?.assist;                                       // logged weight is help from the machine: less is better
const isLift = L => L && L.kind!=="cardio" && L.kind!=="time";

/* ---------- weekly volume ---------- */
export function setsByMuscle(exercises, lib){
  const out={}; for (const m of MUSCLES) out[m]=0;
  for (const e of exercises||[]){
    const L=lib(e.name); if (!L || L.kind==="cardio") continue;
    const n = typeof e.sets==="number" ? e.sets : real(e).length; if (!n) continue;
    for (const m of L.d||[]) if (m in out) out[m]+=n;
    for (const m of L.i||[]) if (m in out) out[m]+=n*0.5;
  }
  return out;
}
/* Average counted sets per week over the last n full 7-day blocks that had any training. */
export function weeklyVolume(ctx, weeks=4){
  const per=[];
  for (let k=0;k<weeks;k++){
    const inWk = ctx.sessions.filter(s=>{ const d=daysBetween(s.date, ctx.today); return d>=k*7 && d<(k+1)*7; });
    if (inWk.length) per.push(setsByMuscle(inWk.flatMap(s=>s.exercises||[]), ctx.lib));
  }
  const avg={}; for (const m of MUSCLES) avg[m] = per.length ? Math.round(per.reduce((n,p)=>n+p[m],0)/per.length*10)/10 : 0;
  return { avg, weeks: per.length };
}

/* ---------- history ---------- */
export function history(ctx, name){                                               // oldest first: best set per day
  const L=ctx.lib(name), by=new Map();
  if (isAssisted(L)) return [];
  for (const s of ctx.sessions) (s.exercises||[]).forEach((e,i)=>{ if (e.name!==name) return;
    for (const st of real(e)){ const v=e1rm(+st.w,+st.r), c=by.get(s.date); if (v>0 && (!c || v>c.v)) by.set(s.date,{date:s.date,v,w:+st.w,r:+st.r,pos:i}); } });
  return [...by.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export function trend(pts){                                                       // least-squares slope, lb per week
  if (pts.length<2) return null;
  const x=pts.map(p=>daysBetween(pts[0].date,p.date)/7), y=pts.map(p=>p.v), n=x.length, mx=x.reduce((a,b)=>a+b)/n, my=y.reduce((a,b)=>a+b)/n;
  const den=x.reduce((a,b)=>a+(b-mx)**2,0); return den ? x.reduce((a,b,i)=>a+(b-mx)*(y[i]-my),0)/den : null;
}
/* One good day of 8-rep sets can overstate a max, so this is the middle of the three best days, not the single best. */
export function bestEstimate(ctx, name, days=28){ const v=history(ctx,name).filter(p=>daysBetween(p.date,ctx.today)<=days).map(p=>p.v).sort((a,b)=>b-a).slice(0,3); return v.length ? median(v) : null; }
export function weightTrend(ctx){
  const ws=(ctx.weights||[]).filter(p=>daysBetween(p.d,ctx.today)<=35 && daysBetween(p.d,ctx.today)>=0).sort((a,b)=>a.d.localeCompare(b.d));
  if (ws.length<4 || daysBetween(ws[0].d, ws[ws.length-1].d)<14) return { ready:false, n:ws.length };
  const lb=trend(ws.map(p=>({date:p.d,v:p.w}))), avg=ws.slice(-3).reduce((n,p)=>n+p.w,0)/Math.min(3,ws.length);
  return { ready:true, n:ws.length, lbPerWeek:lb, pct: lb/avg*100, avg };
}

/* ---------- what to lift next ---------- */
/* plannedAt: date the plan's weight was set. A plan newer than your last session wins; otherwise your own log drives it. */
export function nextTarget(ex, last, L, plannedAt){
  const inc=L?.inc ?? 5, r=repsOf(ex.reps), plan=ex.weight==null?null:Number(ex.weight);
  if (!isLift(L) && L) return { w: plan, why:null };
  if (ex.bench) return { w: plan, why:null, fixed:true };
  const sets=(last?.sets||[]).filter(s=>Number(s.r)>0);
  if (!sets.length) return { w: plan, why:null };
  const first=Number(sets[0].w)||0;
  const dir=isAssisted(L)?-1:1, fell=r && Number(sets[0].r)<r.lo;
  // A newer Sunday review can raise the weight, or lower it after a miss. It doesn't pull you back from a weight you just handled.
  if (plan!=null && plannedAt && last.date<=plannedAt && ((plan-first)*dir>=0 || fell)) return { w: plan, why: plan>first && dir>0 ? `Up from ${first} lb.` : null };
  const enough=sets.length>=(ex.sets||1), fit=r?sets.filter(s=>Number(s.r)>=r.lo).map(s=>Number(s.w)||0):[];
  const top=fit.length?(dir>0?Math.max(...fit):Math.min(...fit)):null;            // the hardest weight you got the reps with, so a light first set doesn't hold you back
  if (!r) return { w:first, why:null };
  if (r.lo!==r.hi && enough && sets.every(s=>Number(s.r)>=r.hi && Number(s.w)===top) && inc){
    if (dir<0 && top<=0) return { w:0, why:`Every set hit ${r.hi} with no help. Slow the lowering, or switch to the weighted version.` };
    const w=Math.max(0, top+dir*inc);
    return { w, up:true, why: dir>0 ? `Every set hit ${r.hi}. Go up ${inc} lb.` : `Every set hit ${r.hi}. Take ${inc} lb of help off.` };
  }
  if (fell && inc && first>0 && (top==null || (first-dir*inc-top)*dir>=0)) return { w: Math.max(0, first-dir*inc), down:true, why:`First set fell short of ${r.lo}. ${dir>0?"Drop":"Add"} ${inc} lb${dir>0?"":" of help"} and own the range.` };
  return { w:top??first, why: r.lo!==r.hi && (top??first)>0 ? `Same weight. Add a rep where you can.` : null };
}
export function warmup(w, name){                                                  // ramp for barbell and Smith lifts
  if (!(w>=65)) return [];
  const rd=x=>Math.max(45,Math.round(x/5)*5), out=[[45,10]];
  for (const [p,r] of [[.5,6],[.7,3],[.85,1]]){ const x=rd(w*p); if (x>out[out.length-1][0] && x<w) out.push([x,r]); }
  return out;
}
export function plates(w, bar=45){ let side=(w-bar)/2; if (side<0) return null; const out=[]; for (const p of [45,35,25,10,5,2.5]) while (side>=p-1e-9){ out.push(p); side-=p; } return side<0.01 ? out : null; }

/* ---------- swaps: does this variation help or hurt? ---------- */
const FREE=new Set(["Barbell","Dumbbell","Kettlebell"]);
export function compareSwap(from, to, ctx){
  const A=ctx.lib(from), B=ctx.lib(to), g=GOALS[ctx.goal]||GOALS.lean, out={ level:"ok", text:"", conf:"strong", refs:["modality"], start:null };
  if (!A || !B) return { ...out, text:"No data on one of these yet.", conf:"rule", refs:[] };
  if (B.kind==="cardio" || A.kind==="cardio"){ if (A.kind===B.kind) return { ...out, text:"Same job. Match the time and effort.", conf:"rule", refs:["practice"] };
    return { ...out, level:"warn", text: B.kind==="cardio" ? "This trades lifting sets for cardio, so those muscles get less work this week." : "This trades cardio for lifting.", refs:["practice"], conf:"rule" }; }
  const lost=(A.d||[]).filter(m=>!(B.d||[]).includes(m) && !(B.i||[]).includes(m)), half=(A.d||[]).filter(m=>!(B.d||[]).includes(m) && (B.i||[]).includes(m)), dropped=(A.i||[]).filter(m=>!(B.d||[]).includes(m)&&!(B.i||[]).includes(m)&&MUSCLES.includes(m));
  if (ctx.protect && from===ctx.protect.name){
    const near = B.d?.includes("chest") || B.d?.includes("triceps");
    return { level:"warn", conf:"strong", refs:["modality","order"], start:startFor(A,B,ctx,from), once:`This is your ${ctx.protect.target} lift, and you get strongest at the exact lift you practice. Swap if the bench is taken, then go back to it next time.`,
      text: near ? "Trains the same muscles. Won't build bench practice." : "Trains something else. Won't help your bench today." };
  }
  if (lost.length) return { level:"warn", conf:"strong", refs:["pelland"], start:null, text:`This doesn't train your ${list(lost)}. You'd lose those sets for the week.` };
  let text, refs=["modality"], conf="strong";
  if (half.length){ text=`Your ${list(half)} only get${half.length>1||/s$/.test(half[0])?"":"s"} about half credit from this one.`; refs=["pelland"]; }
  else if (ctx.goal==="strength" && FREE.has(A.e)!==FREE.has(B.e)) text="Similar for muscle. Strength carries over best to the type of lift you practice, so don't bounce between them.";
  else text = ctx.goal==="cut"||ctx.goal==="maintain"||ctx.goal==="cardio" ? "Same muscles. Holds what you have just as well." : "Same muscles, about equal growth.";
  if (dropped.length && A.c && !B.c) text+=` You also lose some ${list(dropped)} work.`;
  if (A.e==="Barbell" && B.e==="Dumbbell" && A.p==="hpress"){ text+=" Triceps likely do a bit less with dumbbells."; refs=["modality","dbbb"]; conf="mixed"; }
  return { level: half.length?"note":"ok", text, conf, refs, start:startFor(A,B,ctx,from) };
}
/* First-time starting weight. Only offered where there is something to base it on, and always labelled a guess. */
function startFor(A,B,ctx,from){
  const h=history(ctx,from), last=h[h.length-1]; if (!last || !["hpress","ipress"].includes(A.p) || A.p!==B.p) return null;
  const w=last.w;
  if (A.e==="Barbell" && B.e==="Dumbbell") return { w: Math.max(5,Math.floor(w*0.83/2*0.9/5)*5), text:"per hand, a cautious first guess" };
  if (A.e==="Barbell" && B.e==="Smith machine") return { w: Math.floor(w*0.9/5)*5, text:"a cautious first guess" };
  return null;
}

/* ---------- checks on one workout: order, overlap, balance ---------- */
const PRESSY=["chest","triceps","front delts"];
export function checkWorkout(exs, ctx){
  const out=[], L=exs.map(e=>ctx.lib(e.name)), p=ctx.protect, pi=p?exs.findIndex(e=>e.name===p.name):-1, g=ctx.goal;
  if (pi>0){
    const PL=L[pi], need=new Set([...(PL?.d||[]),...(PL?.i||[])]);
    const hits=exs.slice(0,pi).filter((e,i)=>L[i] && L[i].kind!=="cardio" && [...(L[i].d||[])].some(m=>need.has(m)));
    if (hits.length) out.push({ id:"order-protect", level:"warn", conf:"strong", refs:["order"], title:"Bench should go first", text:`${hits[0].name} tires the muscles your bench needs. You gain the most strength on what you do first.`, fix:{type:"move", from:pi, to:0, label:"Move bench first"} });
  }
  const firstLift=L.findIndex(isLift), cardioFirst=L.findIndex(l=>l?.kind==="cardio");
  if (cardioFirst>-1 && firstLift>-1 && cardioFirst<firstLift && !(exs[cardioFirst].sets===1 && (repsOf(exs[cardioFirst].reps)?.hi||99)<=10)){
    const legs=L.some(l=>l && isLift(l) && ["quads","hamstrings","glutes"].some(m=>(l.d||[]).includes(m)));
    if (g!=="cardio") out.push({ id:"cardio-first", level:legs?"warn":"note", conf:legs?"strong":"rule", refs:["cardioorder"], title:"Do cardio after lifting", text: legs ? "Lifting first gives better leg strength. Muscle growth comes out the same either way." : "Save your energy for the weights. A 5–10 minute easy warm-up is fine.", fix:{type:"move", from:cardioFirst, to:exs.length-1, label:"Move cardio last"} });
  }
  for (let i=0;i<exs.length;i++){                                                 // isolation right before a compound for the same muscle
    if (!L[i] || L[i].c || !isLift(L[i]) || !(L[i].d||[]).length) continue;
    const j=exs.findIndex((e,k)=>k>i && L[k]?.c && (L[k].d||[]).some(m=>(L[i].d||[]).includes(m)));
    if (j>i && !(pi>0 && j===pi)){
      if (g==="strength") out.push({ id:"iso-first", level:"note", conf:"strong", refs:["order"], title:"Big lift before small lift", text:`${exs[i].name} before ${exs[j].name} will cost you weight on the bigger lift.`, fix:{type:"move", from:j, to:i, label:`Move ${exs[j].name} up`} });
      break;                                                                      // for growth goals order washes out, so stay quiet
    }
  }
  const vol=setsByMuscle(exs, ctx.lib), over=MUSCLES.filter(m=>m!=="core" && vol[m]>11);
  if (over.length) out.push({ id:"session-cap", level:"note", conf:"mixed", refs:["session"], title:`A lot of ${list(over)} in one day`, text:`About ${Math.round(vol[over[0]])} counted sets. Past roughly 11 for one muscle in a session, extra sets add little. Moving a few to another day would do more.` });
  // recovery: this workout vs the protected lift's next or last day
  if (p){
    const press=PRESSY.reduce((n,m)=>n+(vol[m]||0),0), chest=vol.chest+vol.triceps;
    if (pi===-1 && chest>=5){
      const dow=new Date(t(ctx.today)).getUTCDay(), next=(ctx.templates||[]).find(T=>!T.optional && T.weekday===(dow+1)%7 && T.exercises.some(e=>e.name===p.name));
      if (next) out.push({ id:"eve-of-bench", level:"warn", conf:"rule", refs:["practice"], title:"Bench is tomorrow", text:`This has about ${Math.round(chest)} counted chest and triceps sets. Expect tomorrow's bench to feel heavier. Do it after bench day, or cut it in half.` });
    }
    if (pi>-1){
      const y=ctx.sessions.find(s=>daysBetween(s.date,ctx.today)===1); const yv=y?setsByMuscle(y.exercises,ctx.lib):null;
      if (yv && yv.chest+yv.triceps>=5) out.push({ id:"after-press", level:"note", conf:"rule", refs:["practice"], title:"You pressed yesterday", text:`About ${Math.round(yv.chest+yv.triceps)} counted chest and triceps sets. If the warm-ups feel slow, take 5–10 lb off bench and hit clean reps.` });
    }
    void press;
  }
  const legs=vol.quads+vol.hamstrings>=4, run=ctx.sessions.find(s=>daysBetween(s.date,ctx.today)<=1 && (s.exercises||[]).some(e=>["run","stairs"].includes(ctx.lib(e.name)?.p) && real(e).reduce((n,x)=>n+Number(x.r),0)>=25));
  if (legs && run && g!=="cardio") out.push({ id:"run-legs", level:"note", conf:"mixed", refs:["concurrent","fiber"], title:"Your legs did cardio in the last day", text:"One run won't cost you muscle, but your leg numbers may dip today. Don't read it as going backward." });
  return out;
}

/* ---------- shorten a workout without losing the point of it ---------- */
export function minutesFor(e, L){ const n=typeof e.sets==="number"?e.sets:(e.sets||[]).length; if (L?.kind==="cardio") return n*(repsOf(e.reps)?.hi||20); return n*((e.rest||90)+40)/60 + 1; }
export function trimToTime(exs, mins, ctx){
  const v=weeklyVolume(ctx).avg, lo=(GOALS[ctx.goal]||GOALS.lean).sets[0];
  const score=exs.map((e,i)=>{ const L=ctx.lib(e.name)||{}; const need=(L.d||[]).reduce((n,m)=>n+Math.max(0,lo-(v[m]??lo)),0); return (ctx.protect?.name===e.name?1000:0)+(L.kind==="cardio"&&ctx.goal==="cardio"?500:0)+(L.c?20:0)+need*2-i; });
  const out=exs.map(e=>({...e})), total=()=>out.reduce((n,e)=>n+(e.sets?minutesFor(e,ctx.lib(e.name)):0),0);
  const order=[...score.keys()].sort((a,b)=>score[a]-score[b]);
  const steady=i=>ctx.lib(out[i].name)?.kind==="cardio" && out[i].sets===1;
  for (const i of order){ while (total()>mins && out[i].sets>2 && ctx.protect?.name!==out[i].name) out[i].sets--; }
  for (const i of order){ if (total()<=mins) break; if (ctx.protect?.name===out[i].name) continue;
    if (steady(i)){ const left=Math.floor(mins-(total()-minutesFor(out[i],ctx.lib(out[i].name)))); if (left>=10){ out[i].reps=String(left); break; } }   /* cardio gets shorter before it gets dropped */
    if (out.filter(e=>e.sets).length>1) out[i].sets=0; }
  for (const i of [...order].reverse()){                                          // use up any minutes left over
    if (!out[i].sets){ out[i].sets=Math.min(2,exs[i].sets); if (total()>mins) out[i].sets=0; }
    while (out[i].sets && out[i].sets<exs[i].sets){ out[i].sets++; if (total()>mins){ out[i].sets--; break; } }
  }
  return out.filter(e=>e.sets);
}

/* Sick day: same exercises, about a third fewer sets, nowhere near failure, no weight increases. */
export const easyDay = exs => exs.map(e=>({ ...e, sets:Math.max(1,Math.min(e.sets,2)), effort:"Easy. Stop 3–4 reps early.", easy:true }));

/* ---------- the insight list ---------- */
export function insights(ctx){
  const out=[], g=GOALS[ctx.goal]||GOALS.lean, done=ctx.sessions, add=o=>out.push(o);
  if (!done.length) return [{ id:"start", sev:1, title:"Log your first workout", text:"The trainer reads your own numbers. Give it one workout to start.", conf:"rule", refs:[] }];
  const since=daysBetween(done[0].date, ctx.today);
  if (since>=10) add({ id:"layoff", sev:3, title:`${since} days since your last workout`, text:"Start about 10% lighter and stop 2–3 reps short today. You should be back to your old numbers within a week or two.", conf:"rule", refs:["maintain","practice"] });

  // bodyweight against the ONE goal
  const w=weightTrend(ctx), bmi=ctx.height && w.avg ? w.avg/ctx.height**2*703 : null;
  if (w.ready){
    const [lo,hi]=g.rate, lb=w.lbPerWeek, say=`${lb>=0?"up":"down"} ${Math.abs(lb).toFixed(1)} lb a week`;
    if (ctx.goal==="cut"){
      if (bmi && bmi<20) add({ id:"cut-lean", sev:3, title:"You don't have much to cut", text:"At your height and weight you're already light. A cut would cost muscle. Switch the goal to building or maintaining, and talk to a doctor before losing more.", conf:"rule", refs:["deficit"], act:{type:"goal",label:"Change goal"} });
      else if (w.pct<-1) add({ id:"cut-fast", sev:3, title:"Losing too fast", text:`You're ${say}. Faster than about 1% a week usually takes muscle with it. Eat about 200 more calories a day.`, conf:"mixed", refs:["deficit"] });
      else if (w.pct>hi+0.05) add({ id:"cut-slow", sev:w.pct<-0.1?1:2, title:w.pct<-0.1?"Fat loss is slower than planned":"Your weight isn't dropping yet", text:`You're ${say}. Trim about 150–200 calories a day or add a couple of easy cardio sessions, then check again in two weeks.`, conf:"rule", refs:["practice"] });
      else add({ id:"weight-ok", sev:0, title:"Fat loss is on pace", text:`You're ${say}, a pace that keeps muscle.`, conf:"mixed", refs:["deficit"] });
    } else if (w.pct<lo-0.1){
      const low=ctx.goal==="lean"||ctx.goal==="gain";
      add({ id:"weight-low", sev:low?3:2, title: low ? "You're losing weight. That fights your goal." : "Your weight is drifting down", text:`You're ${say}. ${low?"You can still get stronger for a while, but muscle needs food.":"That can slow recovery."} Add about ${w.pct<-0.4||ctx.goal==="gain"?"300":"200"} calories a day and recheck in two weeks.`, conf:"strong", refs:["deficit","surplus"] });
    } else if (w.pct>hi+0.15){
      add({ id:"weight-high", sev:2, title:"Gaining faster than your goal needs", text:`You're ${say}. Past your target pace, more of the gain is fat. Pull back about 150 calories a day.`, conf:"mixed", refs:["surplus"] });
    } else add({ id:"weight-ok", sev:0, title:"Bodyweight is on target", text:`You're ${say}, right where this goal wants it.`, conf:"mixed", refs:["surplus"] });
  } else add({ id:"weigh-in", sev:1, title:"Log your bodyweight", text:`${{cut:"Losing fat",lean:"Building muscle",gain:"Gaining"}[ctx.goal]||"Recovery"} depends on which way your weight is moving. Weigh in 3 mornings a week. The trainer needs 4 weigh-ins across 2 weeks before it says anything about food.`, conf:"rule", refs:["deficit"], act:{type:"weigh",label:"Log weight"} });

  // a scheduled day that never gets done
  const core=(ctx.templates||[]).filter(T=>!T.optional && T.weekday!=null), span=daysBetween(done[done.length-1].date,ctx.today), LEGS=["quads","hamstrings","glutes"], hits=(e,ms)=>(ctx.lib(e.name)?.d||[]).some(m=>ms.includes(m)), stands=T=>[T.id,...(ctx.templates||[]).filter(x=>x.replaces===T.id).map(x=>x.id)], seen=T=>done.filter(s=>stands(T).includes(s.templateId) && daysBetween(s.date,ctx.today)<28).length;
  const skipped=T=>{ const ss=done.filter(s=>s.templateId===T.id).slice(0,4); return ss.length<3 ? [] : T.exercises.filter((e,i)=>i>=2 && e.name!==ctx.protect?.name && ss.filter(s=>!(s.exercises||[]).some(y=>[y.name,y.swappedFrom].some(n=>n===e.name||n===e.orig) && real(y).length)).length>=3); };
  if (span>=21) for (const T of core.filter(T=>!seen(T))){
    const m=setsByMuscle(T.exercises,ctx.lib), top=MUSCLES.filter(x=>m[x]>=3).sort((x,y)=>m[y]-m[x]).slice(0,2), best=T.exercises.filter(e=>hits(e,top)).slice(0,2), leg=top.some(x=>LEGS.includes(x));
    const host=core.filter(X=>X.id!==T.id && seen(X)>0 && X.exercises.some(e=>hits(e,LEGS))===leg).sort((x,y)=>seen(y)-seen(x))[0], add2=host?best.filter(e=>!host.exercises.some(x=>x.name===e.name)):[];
    const drop=host?skipped(host).filter(e=>!(ctx.lib(e.name)?.d||[]).some(x=>MUSCLES.includes(x) && x!=="core")).slice(-add2.length||undefined):[];
    add({ id:"missing-"+T.id, sev:3, title:`${T.name} hasn't happened in 4 weeks`, text:`That day holds most of your ${list(top)} work.${add2.length?` If it doesn't fit your week, do ${list(add2.map(e=>e.name))} on ${host.name}, right after the first lift${drop.length?`, in place of ${list(drop.map(e=>e.name))}, which you skip there anyway`:""}.`:""}`, conf:"strong", refs:["pelland"],
      act: add2.length ? {type:"addTo",template:host.id,drop:drop.map(e=>e.name),exercises:add2.map(e=>({name:e.name,sets:3,reps:e.reps,rest:e.rest})),label:"Make that change"} : null });
  }
  // weekly sets vs the goal
  const vol=weeklyVolume(ctx);
  if (vol.weeks>=2){
    const care=PRIORITY[ctx.goal]||MUSCLES, low=care.filter(m=>m!=="core" && vol.avg[m]<g.sets[0]*0.7).sort((a,b)=>BIG.has(b)-BIG.has(a)||vol.avg[a]-vol.avg[b]);
    if (low.length) add({ id:"volume-"+low.slice(0,3).join("-"), sev:(ctx.goal==="lean"||ctx.goal==="gain")&&vol.avg[low[0]]<4?3:2, title:`${cap(list(low.slice(0,3)))} need${low.length>1||/s$/.test(low[0])?"":"s"} more work`, text:`Hard sets a week right now: ${low.slice(0,3).map(m=>`${m} ${vol.avg[m]}`).join(", ")}. This goal wants about ${g.sets[0]}–${g.sets[1]} each. Build up by 2–4 a week, not all at once.${low.length>3?` Also low: ${list(low.slice(3))}.`:""}`, conf:"strong", refs:["pelland","acsm26"], act:{type:"pick",muscle:low[0],label:`Find ${low[0]} exercises`} });
    const high=care.filter(m=>vol.avg[m]>g.sets[1]*1.25);
    if (high.length) add({ id:"volume-high-"+high[0], sev:1, title:`Plenty of ${list(high.slice(0,2))}`, text:`About ${vol.avg[high[0]]} counted sets a week. More won't hurt if you recover, but those minutes would do more for a muscle that's behind.`, conf:"mixed", refs:["pelland"] });
  }
  // exercises that keep getting skipped: one card, not one per exercise
  const cut=core.map(T=>({T,s:skipped(T)})).filter(x=>x.s.length).sort((x,y)=>y.s.length-x.s.length);
  if (cut.length) add({ id:"skips", sev:2, title: cut.length>1 ? "The ends of your workouts keep getting dropped" : `${cut[0].T.name} is too long for your time`, text:`Missed in at least 3 of your last 4: ${cut.slice(0,3).map(x=>`${list(x.s.map(e=>e.name))} (${x.T.name})`).join("; ")}. Put what you care about in the first four slots and cut the rest. Short on time? Open the workout and tap "I have 30 min".`, conf:"rule", refs:["practice"], act:{type:"edit",template:cut[0].T.id,label:`Fix ${cut[0].T.name}`} });
  // stalls, judged only against sessions where the lift sat in about the same spot
  const names=[...new Set(done.slice(0,20).flatMap(s=>(s.exercises||[]).map(e=>e.name)))], stalls=[];
  for (const n of names){
    const L=ctx.lib(n); if (!isLift(L) || isAssisted(L) || L.p==="power" || n===ctx.protect?.name) continue;   // the protected lift gets its own card
    let h=history(ctx,n).filter(p=>daysBetween(p.date,ctx.today)<=84); if (h.length<5) continue;
    if (daysBetween(h[h.length-1].date, ctx.today)>21) continue;
    const mp=median(h.map(p=>p.pos)), like=h.filter(p=>Math.abs(p.pos-mp)<=1); if (like.length>=5) h=like;
    const recent=h.slice(-3), before=h.slice(0,-3); if (before.length<2 || daysBetween(before[0].date,recent[2].date)<21) continue;
    const gain=Math.max(...recent.map(p=>p.v))-Math.max(...before.map(p=>p.v));
    if (gain<=0.5) stalls.push({n,L,h,gain});
  }
  stalls.sort((a,b)=>(b.L.c||0)-(a.L.c||0));
  for (const s of stalls.slice(0,2)){
    const late=s.h.slice(-3).every(p=>p.pos>=3), losing=w.ready&&w.lbPerWeek<-0.2&&ctx.goal!=="cut";
    const text = ctx.goal==="cut" ? (w.ready&&w.lbPerWeek<-0.2 ? "Holding steady while losing weight is a win. Keep the weight on the bar." : "On a cut, holding steady is the target. Keep the weight on the bar.") :
      losing ? "Your bodyweight is falling too, so food is the first fix. Don't change the exercise yet." :
      late ? "You always do it late in the workout. Do it earlier for 3 weeks before blaming the exercise." :
      "Try one change for 3–4 weeks: add a set, or drop about 10% and build back up through the full rep range.";
    add({ id:"stall-"+s.n, sev:1, title:`${s.n} has stalled`, text:`No new best in your last 3 sessions. ${text}`, conf: late?"strong":"rule", refs: late?["order"]:losing?["deficit"]:["practice"], act:{type:"exercise",name:s.n,label:"See the graph"} });
  }
  // how the week felt
  const feels=done.slice(0,3).map(s=>s.feel);
  if (feels[0]==="Beat up" && feels[1]==="Beat up") add({ id:"beat-up", sev:3, title:"Two rough ones in a row", text:"Make the next workout light: same exercises, half the sets, stop 3–4 reps short. If a joint hurts, skip what hurts it and get it looked at.", conf:"rule", refs:["practice"] });
  // the protected lift, reported on its own
  if (ctx.protect){
    const h=history(ctx,ctx.protect.name).filter(p=>daysBetween(p.date,ctx.today)<=56), best=bestEstimate(ctx,ctx.protect.name), k=trend(h);
    if (best && h.length>=4){ const left=Math.round(ctx.protect.target-best), wk=k>0.2?Math.ceil(left/k):null;
      add({ id:"protect", sev:0, title: left<=0 ? `Your numbers say ${ctx.protect.target} is there` : `About ${left} lb from ${ctx.protect.target}`, text: left<=0 ? "That's estimated from your rep sets, and a real single can come up short of it. Test it fresh, with a spotter." : wk ? `Your estimated max is climbing about ${k.toFixed(1)} lb a week, so roughly ${wk<=1?"a week or two":`${wk} weeks`} at that pace. It's an estimate, so trust how the heavy sets feel.` : "Your estimated max is flat right now. Bench first, eat enough, and follow the planned weights.", conf:"rule", refs:["order"], act:{type:"exercise",name:ctx.protect.name,label:"See the graph"} }); }
  }
  // cardio dose, only when it's the goal
  if (ctx.goal==="cardio"){ const min=done.filter(s=>daysBetween(s.date,ctx.today)<7).flatMap(s=>s.exercises||[]).filter(e=>ctx.lib(e.name)?.kind==="cardio").reduce((n,e)=>n+real(e).reduce((a,x)=>a+Number(x.r),0),0);
    add({ id:"cardio-dose", sev:min<100?2:0, title:`${min} cardio minutes this week`, text: min>=150 ? "That's the weekly target. Add a harder session if it feels easy." : `Aim for 150 easy minutes. ${150-min} to go.`, conf:"rule", refs:["practice"] }); }
  return out.sort((a,b)=>b.sev-a.sev);
}

/* ---------- places ---------- */
export const PLACES = { gym:{ name:"Gym" }, home:{ name:"Home", note:"Dumbbells to 35 lb, a pull-up bar, and a bench that goes from incline to decline" }, none:{ name:"No equipment" } };
const AT_HOME=new Set(["Dumbbell","Bodyweight"]);
export function canDoAt(L, place){
  if (!L) return false; if (place==="gym") return !["pool","bike"].includes(L.needs);
  if (place==="none") return L.e==="Bodyweight" && (!L.needs || L.needs==="pack");
  return AT_HOME.has(L.e) && (!L.needs || ["bench","declinebench","bar","pack","rope"].includes(L.needs));
}
const NEAR={ vpull:["row","pullover"], pullover:["row"], dip:["hpress","tridip"], tridip:["tri","cgpress"], cgpress:["hpress","tri"], legpress:["squat","lunge"], legext:["squat","lunge"], legcurl:["hinge","thrust"], adduct:["sumo"], abduct:["glute","thrust"], glute:["thrust"], ifly:["ipress","fly","hpress"], ipress:["hpress"], fly:["hpress"], dead:["hinge"], power:["squat","hinge"], tri:["cgpress","tridip"], hinge:["thrust","legcurl"], side:["vpress"], front:["vpress"], vpress:["ipress","hpress"], rear:["row","lowback"], row:["lowback"], squat:["lunge"], sumo:["squat"], curl:["hammer"], hammer:["curl"], shrug:["row"], thrust:["glute"], obl:["core","abs"], core:["abs"], run:["cond"], bike:["cond"], stairs:["cond"], ellip:["cond"], rowc:["cond"], walk:["cond"] };
export function moveTo(exs, place, names, lib){                                   // same workout, different place
  const used=new Set(exs.filter(e=>canDoAt(lib(e.name),place)).map(e=>e.name)), out=[], lost=[];
  for (const e of exs){
    const L=lib(e.name); if (canDoAt(L,place)){ out.push({...e}); continue; }
    let hit=null; for (const p of [L?.p, ...(NEAR[L?.p]||[])]){ hit=names.find(n=>{ const X=lib(n); return X && X.p===p && !used.has(n) && canDoAt(X,place) && !(X.kind==="time"); }); if (hit) break; }
    if (!hit){ lost.push(e.name); continue; } used.add(hit);
    const r=repsOf(e.reps)||{hi:12}, B=lib(hit), light=B.kind!=="cardio" && r.hi<15;   // lighter gear: more reps, close to failure
    out.push({ name:hit, sets:e.sets||3, reps: light?"12-20":e.reps, rest:Math.min(e.rest||90,90), weight:null, effort:"1 rep short. Last set to failure.", note: light?"Lighter than the gym, so go slow and get close to failure.":"", orig:e.orig||e.name, swapped:true });
  }
  return { exercises:out, lost };
}
