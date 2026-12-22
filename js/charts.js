// Charts, drawn as SVG. One color for data, grey for grid and targets, tap or hover for exact numbers.
import { h, svg, num } from "./ui.js";
import { parseDate, fmtShort } from "./plan.js";
const R1=x=>Math.round(x*10)/10, days=d=>parseDate(d).getTime()/864e5, txt=(a,s)=>{ const t=svg("text",a); t.textContent=s; return t; };
function ticks(lo,hi){ const pad=Math.max((hi-lo)*.12,1); lo=Math.max(0,lo-pad); hi+=pad; let s,a,b; for (s of [1,2,5,10,20,25,50,100,200,500]){ a=Math.floor(lo/s)*s; b=Math.ceil(hi/s)*s; if (b-a<=3*s) break; } while (b-a<2*s) b+=s; const o=[]; for (let v=a;v<=b;v+=s) o.push(v); return o; }
function tip(){ const b=h("b"), s=h("span"), el=h("div",{class:"tip",hidden:true},b,s); return { el, show(fx,fy,below,v,sub){ b.textContent=v; s.textContent=sub; el.hidden=false; el.classList.toggle("below",below); const half=el.offsetWidth/2/(el.parentNode.clientWidth||1e9); el.style.left=(Math.min(Math.max(fx,half),1-half)*100).toFixed(2)+"%"; el.style.top=(fy*100).toFixed(2)+"%"; } }; }
function hover(el,on,off){ let t=0; const go=e=>{ clearTimeout(t); on(e); }; el.addEventListener("pointermove",go); el.addEventListener("pointerdown",go); el.addEventListener("pointerleave",e=>{ clearTimeout(t); if (e.pointerType==="touch") t=setTimeout(off,1800); else off(); }); }
/* pts: oldest first [{date,v,sub}] */
export function lineChart(pts,{goal=null,unit="lb",label="Trend",dp=0}={}){
  const W=340,H=180,L=34,R=328,T=14,B=154, vs=pts.map(p=>p.v).concat(goal==null?[]:[goal]), tk=ticks(Math.min(...vs),Math.max(...vs)), y0=tk[0], y1=tk[tk.length-1], d0=days(pts[0].date), span=Math.max(days(pts[pts.length-1].date)-d0,1), f=v=>v.toFixed(dp);
  const Y=v=>R1(B-(v-y0)/(y1-y0)*(B-T)), P=pts.map(p=>({p,x:R1(L+(days(p.date)-d0)/span*(R-L)),y:Y(p.v)})), last=P[P.length-1];
  const g=svg("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":`${label}: ${pts.length} points, latest ${f(last.p.v)} ${unit}${goal!=null?`, goal ${goal}`:""}`});
  for (const t of tk) g.append(svg("line",{class:"grid",x1:L,x2:R,y1:Y(t),y2:Y(t)}), txt({class:"axis",x:L-6,y:Y(t)+3.5,"text-anchor":"end"},t));
  g.append(txt({class:"axis",x:L,y:B+16,"text-anchor":"start"},fmtShort(pts[0].date)), txt({class:"axis",x:R,y:B+16,"text-anchor":"end"},fmtShort(last.p.date)));
  const line=P.map((q,i)=>(i?"L":"M")+q.x+" "+q.y).join(""); g.append(svg("path",{class:"ar",d:`${line}L${last.x} ${B}L${P[0].x} ${B}Z`}), svg("path",{class:"ln",d:line}));
  if (goal!=null) g.append(svg("line",{class:"goal",x1:L,x2:R,y1:Y(goal),y2:Y(goal)}), txt({class:"axis strong",x:L+4,y:Y(goal)-5},"Goal "+goal));
  if (P.length<=24) for (const q of P) g.append(svg("circle",{class:"dot",cx:q.x,cy:q.y,r:4})); else g.append(svg("circle",{class:"dot",cx:last.x,cy:last.y,r:4.5}));
  const xh=svg("line",{class:"xh",y1:T,y2:B}), ring=svg("circle",{class:"dot",r:6}), foc=svg("g",{visibility:"hidden"},xh,ring), tt=tip(); g.append(foc);
  hover(g,e=>{ const b=g.getBoundingClientRect(), vx=(e.clientX-b.left)/b.width*W; const q=P.reduce((a,c)=>Math.abs(c.x-vx)<Math.abs(a.x-vx)?c:a); for (const k of ["x1","x2"]) xh.setAttribute(k,q.x); ring.setAttribute("cx",q.x); ring.setAttribute("cy",q.y); foc.setAttribute("visibility","visible"); tt.show(q.x/W,q.y/H,q.y<T+(B-T)*.35,`${f(q.p.v)} ${unit}`,`${q.p.sub?q.p.sub+" · ":""}${fmtShort(q.p.date)}`); },()=>{ foc.setAttribute("visibility","hidden"); tt.el.hidden=true; });
  return h("div",{class:"chart"},g,tt.el);
}
/* cols: [{label,n,cur,future,title}] */
export function barChart(cols,{max=1,unit="workouts",target=null}={}){
  const W=340,H=132,L=24,R=332,T=16,B=108, mx=Math.max(max,...cols.map(c=>c.n||0)), s=(R-L)/cols.length, bw=Math.min(22,s*.62), Y=v=>R1(B-v/mx*(B-T));
  const g=svg("svg",{viewBox:`0 0 ${W} ${H}`,role:"img","aria-label":`${unit} per week: ${cols.filter(c=>!c.future).map(c=>c.n).join(", ")}`}), tt=tip();
  for (const v of [...new Set([0,Math.round(mx/2),mx])]) g.append(svg("line",{class:"grid",x1:L,x2:R,y1:Y(v),y2:Y(v)}), txt({class:"axis",x:L-6,y:Y(v)+3.5,"text-anchor":"end"},v));
  if (target!=null) g.append(svg("line",{class:"goal",x1:L,x2:R,y1:Y(target),y2:Y(target)}));
  const bars=[],hits=[]; cols.forEach((c,i)=>{ const cx=L+s*(i+.5), v=c.n||0, y=v&&!c.future?Y(v):B-2, r=Math.min(4,(B-y)/2), x=R1(cx-bw/2); const b=v&&!c.future?svg("path",{class:"bar"+(c.cur?" cur":""),d:`M${x} ${B}V${R1(y+r)}a${r} ${r} 0 0 1 ${r} ${-r}h${R1(bw-2*r)}a${r} ${r} 0 0 1 ${r} ${r}V${B}Z`}):svg("rect",{class:"bar dim",x,y:B-2,width:bw,height:2}); bars.push(b); g.append(b); if (cols.length<=13||i%2===0) g.append(txt({class:"axis",x:cx,y:B+15,"text-anchor":"middle"},c.label)); const hit=svg("rect",{class:"hit",x:L+s*i,y:0,width:s,height:H}); hits.push(hit); });
  g.append(...hits); hover(g,e=>{ const i=hits.indexOf(e.target); if (i<0) return; const c=cols[i], y=c.n?Y(c.n):B; bars.forEach((b,j)=>b.classList.toggle("on",j===i)); tt.show((L+s*(i+.5))/W,y/H,y<T+30,c.future?"Coming up":`${c.n} ${c.n===1?unit.replace(/s$/,""):unit}`,c.title||c.label); },()=>{ bars.forEach(b=>b.classList.remove("on")); tt.el.hidden=true; });
  return h("div",{class:"chart"},g,tt.el);
}
/* Sets per muscle against the goal's range. The number is printed on every row, so color is never the only signal. */
export function volumeBars(vol, muscles, range){
  const mx=Math.max(range[1]*1.2,...muscles.map(m=>vol[m])), pc=v=>Math.min(100,v/mx*100);
  return h("div",{class:"vol"}, muscles.map(m=>{ const v=vol[m], st=v<range[0]?"low":v>range[1]?"high":"ok"; return h("div",{class:"vrow "+st,role:"img","aria-label":`${m}: ${v} sets, ${st==="low"?"under":st==="high"?"over":"in"} the ${range[0]} to ${range[1]} range`}, h("span",{class:"vn"},m[0].toUpperCase()+m.slice(1)), h("span",{class:"vt"}, h("i",{class:"band",style:`left:${pc(range[0])}%;width:${pc(range[1])-pc(range[0])}%`}), h("i",{class:"fill",style:`width:${pc(v)}%`})), h("b",{},v)); }));
}
export function table(heads, rows){ const r=(tag,c)=>h("tr",{},c.map((x,i)=>h(tag,{class:i?"r":null},x))); return h("div",{class:"tscroll"},h("table",{class:"ctable"},h("thead",{},r("th",heads)),h("tbody",{},rows.map(c=>r("td",c))))); }
export { num };
