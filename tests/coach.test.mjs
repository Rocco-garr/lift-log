// Run: node --test tests/*.mjs     Checks the trainer's rules, above all that goals never mix.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import * as C from "../js/coach.js"; import { EVIDENCE } from "../js/evidence.js";
const cat=JSON.parse(fs.readFileSync(new URL("../data/exercises.json",import.meta.url))), plan=JSON.parse(fs.readFileSync(new URL("../plan.json",import.meta.url))), ready=JSON.parse(fs.readFileSync(new URL("../data/workouts.json",import.meta.url)));
const lib=n=>cat[n]||plan.library[n]?{inc:5,d:[],i:[],...cat[n],...plan.library[n]}:null, B="Bench Press (Barbell)", T="2026-06-30", day=n=>new Date(Date.UTC(2026,5,30-n)).toISOString().slice(0,10);
const ses=(ago,exs,x={})=>({id:"s"+ago,date:day(ago),templateId:"t",status:"done",exercises:exs.map(([name,...s])=>({name,sets:s.map(([w,r])=>({w,r}))})),...x});
const ctx=(o={})=>({sessions:[],lib,templates:[],goal:"lean",protect:null,weights:[],height:null,today:T,...o});
const wts=(start,perDay)=>[21,17,14,10,7,3,0].map(a=>({d:day(a),w:start+(21-a)*perDay})), ids=c=>C.insights(c).map(i=>i.id), one=[ses(1,[[B,[135,8]]])];

test("only the active goal speaks", ()=>{
  const down=wts(180,-0.12), up=wts(180,0.12);                                   // about -0.84 and +0.84 lb a week
  for (const g of ["lean","gain"]){ const t=C.insights(ctx({goal:g,weights:down,sessions:one})).find(i=>i.id==="weight-low"); assert.ok(t,g); assert.match(t.text,/Add about \d+ calories/); assert.doesNotMatch(JSON.stringify(C.insights(ctx({goal:g,weights:down,sessions:one}))),/Trim|deficit of/); }
  assert.ok(ids(ctx({goal:"cut",weights:down,sessions:one})).includes("weight-ok"));
  assert.ok(ids(ctx({goal:"cut",weights:up,sessions:one})).includes("cut-slow"));
  assert.ok(!ids(ctx({goal:"cut",weights:down,sessions:one})).includes("weight-low"));
  assert.ok(ids(ctx({goal:"gain",weights:up,sessions:one})).includes("weight-ok"));
  for (const g of Object.keys(C.GOALS)) assert.ok(C.insights(ctx({goal:g,weights:down,sessions:one})).filter(i=>/^(weight|cut)-/.test(i.id)).length<=1, g+": one verdict on bodyweight, never two");
});
test("a protected bench never changes the goal's targets", ()=>{ const a=ctx({goal:"lean",weights:wts(180,-0.12),sessions:one}), f=c=>C.insights(c).filter(i=>i.id!=="protect"&&!/bench/i.test(i.title)); assert.deepEqual(f(a),f({...a,protect:{name:B,target:185}})); });
test("no cutting advice for someone already light; too-fast loss is flagged", ()=>{
  assert.ok(ids(ctx({goal:"cut",weights:wts(140,-0.05),height:72,sessions:one})).includes("cut-lean"));
  assert.ok(ids(ctx({goal:"cut",weights:wts(220,-0.5),height:70,sessions:one})).includes("cut-fast"));
});
test("no food advice without enough weigh-ins", ()=>{ const i=ids(ctx({sessions:one,weights:[{d:day(2),w:180},{d:day(0),w:170}]})); assert.ok(i.includes("weigh-in")); assert.ok(!i.some(x=>/^(weight|cut)-/.test(x))); });
test("order: warns when bench isn't first, quiet when it is", ()=>{
  const p={name:B,target:185}, e=n=>({name:n,sets:3,reps:"8-12"});
  assert.equal(C.checkWorkout([e("Triceps Pushdown (Bar)"),e(B)],ctx({protect:p}))[0].id,"order-protect");
  assert.equal(C.checkWorkout([e(B),e("Triceps Pushdown (Bar)")],ctx({protect:p})).length,0);
  assert.equal(C.checkWorkout([e("Lat Pulldown (Cable)"),e(B)],ctx({protect:p})).length,0);
  assert.equal(C.checkWorkout([e("Dumbbell Fly"),e("Bench Press (Dumbbell)")],ctx({goal:"lean"})).length,0,"order doesn't matter for growth, so say nothing");
  assert.equal(C.checkWorkout([e("Dumbbell Fly"),e("Bench Press (Dumbbell)")],ctx({goal:"strength"}))[0].id,"iso-first");
});
test("cardio before legs: warned for lifting goals, not for the cardio goal", ()=>{ const x=[{name:"Treadmill Run",sets:1,reps:"30"},{name:"Leg Press",sets:3,reps:"8-12"}]; assert.equal(C.checkWorkout(x,ctx())[0].id,"cardio-first"); assert.equal(C.checkWorkout(x,ctx({goal:"cardio"})).length,0); assert.equal(C.checkWorkout([{...x[0],reps:"5-10"},x[1]],ctx()).length,0,"short warm-up is fine"); });
test("chest work the day before bench is flagged", ()=>{ const tpl=[{id:"d1",weekday:3,exercises:[{name:B}]}]; assert.ok(C.checkWorkout([{name:"Bench Press (Dumbbell)",sets:4,reps:"12"},{name:"Dumbbell Fly",sets:3,reps:"12"}],ctx({protect:{name:B,target:185},templates:tpl})).some(f=>f.id==="eve-of-bench")); });
test("dumbbell for barbell: fine for muscle, warned for the protected lift, start weight is cautious", ()=>{
  const s=[ses(3,[[B,[155,5]]])], D="Bench Press (Dumbbell)";
  assert.equal(C.compareSwap(B,D,ctx({sessions:s})).level,"ok");
  const r=C.compareSwap(B,D,ctx({sessions:s,protect:{name:B,target:185}})); assert.equal(r.level,"warn"); assert.ok(r.start.w<=155*0.83/2);
  assert.equal(C.compareSwap("Romanian Deadlift (Barbell)","Leg Extension (Machine)",ctx()).level,"warn");
});
test("progression", ()=>{
  const L=lib("Lat Pulldown (Cable)"), ex={name:"x",sets:3,reps:"8-12",weight:140}, last=(...r)=>({date:"2026-06-20",sets:r.map(([w,n])=>({w,r:n}))});
  assert.equal(C.nextTarget(ex,last([140,12],[140,12],[140,12]),L,"2026-06-01").w,150);
  assert.equal(C.nextTarget(ex,last([140,12],[140,11],[140,9]),L,"2026-06-01").w,140);
  assert.equal(C.nextTarget(ex,last([140,6],[140,6],[140,5]),L,"2026-06-01").w,130);
  assert.equal(C.nextTarget({...ex,weight:130},last([140,6],[140,6],[140,5]),L,"2026-06-21").w,130,"a newer review can lower the weight after a miss");
  assert.equal(C.nextTarget({...ex,weight:130},last([140,11],[140,10],[140,9]),L,"2026-06-21").w,140,"but not after a good session");
  assert.equal(C.nextTarget({...ex,weight:null},last([120,12],[140,12],[140,12]),L).w,140,"a light first set doesn't hold you back");
  assert.equal(C.nextTarget({sets:2,reps:"6-12"},last([0,12],[0,12]),lib("Chest Dip")).w,0);
  const dip=lib("Chest Dip"); assert.ok(C.isAssisted(dip)); assert.equal(C.nextTarget({sets:2,reps:"6-12"},last([30,12],[30,12]),dip).w,25,"assisted: progress is less help");
  assert.equal(C.nextTarget({...ex,bench:"day1",weight:160},last([140,12],[140,12],[140,12]),L).w,160);
});
test("skipped sets (0 reps) never count as work", ()=>{ assert.equal(C.setsByMuscle([{name:B,sets:[{w:135,r:0},{w:135,r:8}]}],lib).chest,1); assert.deepEqual(C.history(ctx({sessions:[ses(1,[[B,[135,0]]])]}),B),[]); });
test("shortening keeps the protected lift and hits the time", ()=>{ const d=plan.templates.find(t=>t.id==="day1").exercises.map(e=>e.bench?{...e,sets:3,reps:"5"}:e), c=ctx({protect:{name:B,target:185}}), o=C.trimToTime(d,30,c); assert.ok(o.some(e=>e.name===B&&e.sets===3)); assert.ok(o.reduce((n,e)=>n+C.minutesFor(e,lib(e.name)),0)<=30); });
test("cardio goal keeps the cardio, just shorter", ()=>{ const x=[{name:"Leg Press",sets:3,reps:"8-12",rest:120},{name:"Seated Row (Machine)",sets:3,reps:"8-12",rest:90},{name:"Stationary Bike",sets:1,reps:"30"}], o=C.trimToTime(x,30,ctx({goal:"cardio"})); assert.ok(o.some(e=>e.name==="Stationary Bike")); assert.equal(C.trimToTime([{name:"Stationary Bike",sets:1,reps:"30-45"}],20,ctx())[0].reps,"20"); });
test("every weekday has a home version that needs only dumbbells and a bench; leg days become abs", ()=>{ for (const d of [1,2,3,4,5]){ const t=plan.templates.find(x=>x.id===`home-day${d}`); assert.equal(t.replaces,`day${d}`); for (const e of t.exercises){ assert.ok(C.canDoAt(lib(e.name),"home"),e.name); assert.ok(!(e.weight>35),e.name); } } for (const d of [2,4]){ const v=C.setsByMuscle(plan.templates.find(x=>x.id===`home-day${d}`).exercises,lib); assert.ok(v.core>=10); assert.ok(v.quads+v.hamstrings<=3); } });
test("the week trains back and shoulders enough", ()=>{ const v=C.setsByMuscle(plan.templates.filter(t=>/^day/.test(t.id)).flatMap(t=>t.exercises.map(e=>({...e,sets:e.sets||3}))),lib); for (const m of ["back","side delts","rear delts"]) assert.ok(v[m]>=10,`${m} ${v[m]}`); });
test("sick day cuts sets and never pushes", ()=>{ const o=C.easyDay([{name:"Leg Press",sets:4},{name:"Crunch",sets:1}]); assert.deepEqual(o.map(e=>e.sets),[2,1]); assert.ok(o.every(e=>/3–4 reps early/.test(e.effort))); });
test("moving a workout home only uses what's there", ()=>{ for (const t of plan.templates) for (const p of ["home","none"]){ const o=C.moveTo(t.exercises.map(e=>({...e,sets:e.sets||3,reps:e.reps||"8"})),p,Object.keys(cat),lib); assert.ok(o.exercises.length>0,t.id+p); assert.equal(new Set(o.exercises.map(e=>e.name)).size,o.exercises.length); for (const e of o.exercises) assert.ok(C.canDoAt(lib(e.name),p),e.name); } });
test("every rule cites something real, and the data files are sound", ()=>{
  const src=fs.readFileSync(new URL("../js/coach.js",import.meta.url),"utf8"); for (const m of src.matchAll(/refs:\s*\[([^\]]*)\]/g)) for (const r of m[1].matchAll(/"(\w+)"/g)) assert.ok(EVIDENCE[r[1]],r[1]);
  for (const [n,e] of Object.entries(cat)){ assert.ok(e.m&&e.e&&e.p,n); if (e.img) for (const k of ["t","0","1"]) assert.ok(fs.existsSync(new URL(`../img/ex/${e.img}-${k}.webp`,import.meta.url)),n+k); }
  for (const t of [...ready,...plan.templates]) for (const e of t.exercises) assert.ok(lib(e.name),e.name);
  const slots=plan.templates.flatMap(t=>t.exercises.map(e=>e.id)); assert.ok(slots.every(Boolean)); assert.equal(new Set(slots).size,slots.length);
});
