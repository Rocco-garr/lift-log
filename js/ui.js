// Small building blocks shared by every screen. Text always goes in as text nodes, never as HTML, so nothing typed or downloaded can run as code.
import { lib } from "./plan.js";
export const V = { view:"home", id:null, place:"gym", editing:null, trim:null, calOffset:0, seg:"graphs", lift:null, range:84, volWk:false, tables:{}, confirm:null };
export const nav = { render(){}, go(){}, start(){} };                               // filled in by app.js
export function h(tag, attrs, ...kids){
  const el=document.createElement(tag);
  for (const [k,v] of Object.entries(attrs||{})){
    if (v==null||v===false) continue;
    if (k==="class") el.className=v; else if (k==="style") el.style.cssText=v; else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v===true?"":v);
  }
  for (const kid of kids.flat(Infinity)) if (kid!=null && kid!==false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
export const svg = (tag, attrs, ...kids) => { const el=document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k,v] of Object.entries(attrs||{})) if (v!=null) el.setAttribute(k,v); el.append(...kids.flat().filter(x=>x!=null)); return el; };
const PATHS = { swap:"M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8", up:"M12 19V5M6 11l6-6 6 6", down:"M12 5v14M6 13l6 6 6-6", x:"M6 6l12 12M18 6 6 18", plus:"M12 5v14M5 12h14", more:"M5 12h.01M5 12.01h.01M12 12h.01M19 12h.01", back:"M15 5l-7 7 7 7", next:"M9 5l7 7-7 7", play:"M8 5v14l11-7z", gear:"M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6", check:"M5 12.5l4.5 4.5L19 7", lift:"M6 6v12M18 6v12M3 9v6M21 9v6M6 12h12", search:"M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21", clock:"M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", trash:"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", edit:"M4 20h4L19 9l-4-4L4 16z" };
export const icon = n => svg("svg",{viewBox:"0 0 24 24",class:"ic i-"+n,"aria-hidden":"true"}, svg("path",{d:PATHS[n]}));
export const mmss = s => { s=Math.max(0,Math.round(s)); return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`; };
export const num = v => { const n=parseFloat(v); return Number.isFinite(n) ? n : null; };
export const btn = (label, onclick, cls="", extra) => h("button",{class:"btn "+cls, onclick, type:"button", ...extra}, label);
export const iconBtn = (ic, label, onclick, extra) => h("button",{class:"ib",type:"button","aria-label":label,onclick,...extra}, icon(ic));

/* ---------- photos ---------- */
export function thumb(name, cls=""){
  const L=lib(name), box=h("span",{class:"th "+cls}); 
  if (!L?.img){ box.append(icon("lift")); return box; }
  box.append(h("img",{src:`img/ex/${L.img}-t.webp`,alt:"",width:56,height:56,loading:"lazy",decoding:"async",onerror:e=>e.target.replaceWith(icon("lift"))})); return box;
}
export function photo(name){
  const L=lib(name); if (!L?.img) return null; const f=h("div",{class:"photo"});
  const im=k=>h("img",{src:`img/ex/${L.img}-${k}.webp`,class:"f"+k,alt:k?`${name}, end position`:`${name}, start position`,width:480,height:320,decoding:"async",onerror:e=>{ e.target.remove(); if (k) f.classList.add("still"); if (!f.querySelector("img")) f.remove(); }});
  f.append(im(0), im(1)); return f;
}

/* ---------- the barbell: one plate per exercise, filled as its sets get done ---------- */
const PLATE = ["#e23b32","#2f74e6","#ffc72c","#36b061","#f1f2f4"];
export function barbell(parts, label){
  const n=Math.min(parts.length,9), W=340, H=74, mid=H/2, g=svg("svg",{viewBox:`0 0 ${W} ${H}`,class:"barbell",role:"img","aria-label":label});
  g.append(svg("rect",{x:4,y:mid-2.5,width:W-8,height:5,rx:2.5,class:"bb-bar"}), svg("rect",{x:112,y:mid-3.5,width:5,height:7,class:"bb-bar"}), svg("rect",{x:W-117,y:mid-3.5,width:5,height:7,class:"bb-bar"}));
  const w=Math.min(13,(104-n*2)/Math.max(n,1));
  for (let i=0;i<n;i++){
    const ht=Math.max(26,68-i*6), y=mid-ht/2, f=Math.max(0,Math.min(1,parts[i])), c=PLATE[i%5];
    for (const x of [110-(i+1)*(w+2), W-110+i*(w+2)+2]){ g.append(svg("rect",{x,y,width:w,height:ht,rx:3,class:"bb-empty"})); if (f>0) g.append(svg("rect",{x,y:y+ht*(1-f),width:w,height:ht*f,rx:3,fill:c})); }
  }
  return g;
}

/* ---------- sheets, toast ---------- */
const host=document.getElementById("sheet"); let backTo=null, toastT=0;
export function sheet(build, cls=""){
  if (host.hidden) backTo=document.activeElement;
  const panel=h("div",{class:"sheet "+cls,role:"dialog","aria-modal":"true",tabindex:-1}), draw=()=>{ const y=panel.scrollTop; panel.replaceChildren(...build(draw).flat().filter(Boolean)); panel.scrollTop=y; };
  const bg=h("div",{class:"sheet-bg",onclick:e=>{ if (e.target===bg) closeSheet(); }}, panel);
  draw(); host.replaceChildren(bg); host.hidden=false; document.body.classList.add("locked"); panel.focus({preventScroll:true}); return draw;
}
export function closeSheet(){ if (host.hidden) return; host.replaceChildren(); host.hidden=true; document.body.classList.remove("locked"); try{ backTo?.isConnected && backTo.focus({preventScroll:true}); }catch(e){} backTo=null; }
document.addEventListener("keydown", e=>{ if (e.key==="Escape") closeSheet(); });
export const head = (t, sub) => h("div",{class:"sh-head"}, h("div",{}, h("h3",{},t), sub?h("p",{class:"muted small"},sub):null), iconBtn("x","Close",closeSheet));
export function toast(msg, undo){ const el=document.getElementById("toast"); el.replaceChildren(h("span",{},msg)); if (undo) el.append(h("button",{type:"button",onclick:()=>{ el.hidden=true; undo(); }},"Undo")); el.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>{ el.hidden=true; }, undo?6000:2200); }
export const buzz = p => { try{ navigator.vibrate?.(p); }catch(e){} };
export const chips = (opts, cur, pick, label) => h("div",{class:"chips",role:"group","aria-label":label}, opts.map(([k,t])=>h("button",{class:"chip",type:"button","aria-pressed":String(k===cur),onclick:()=>pick(k)},t)));
export const setText = (s, L) => L?.kind==="cardio" ? `${s.r} min${s.mi?` · ${s.mi} mi`:""}` : L?.kind==="time" ? `${s.r}s${s.w?` +${s.w}`:""}` : `${s.w||"BW"}×${s.r}`;
export const unitOf = (L, reps) => L?.kind==="cardio" ? `${reps} min` : L?.kind==="time" ? `${String(reps).replace(/\s*sec/,"")} sec` : String(reps).replace(/^([\d–-]+)\/(leg|side)$/,"$1 each $2").replace(/^([\d–-]+)$/,"$1 reps");
