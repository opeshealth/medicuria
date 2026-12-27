/**
 * From a paper that React has already drawn on the page to the sections of the one paper (print-doc.ts): headings, facts, tables, lists and text become the
 * engine's own, so nothing of the page's look reaches the paper and nothing it says is lost. Buttons, icons and the hospital's head and foot are left out
 * (the engine puts its own). An image or a drawing (a QR code, a curve) is kept as it is.
 */
import type {ReactNode} from "react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import type {Cell,Column,Section,Toned} from "./print-doc.ts";
import {escapeText} from "./print-text.ts";

const SKIP="script,style,template,button,nav,dialog:not([open]),a.sm,a[class^=button-],input[type=hidden],svg.lucide,[hidden],[data-no-print],[data-row-actions],.sr-only,.visually-hidden,.mc-lh,.mc-lh-watermark";
const BLOCK="h1,h2,h3,h4,h5,h6,p,div,section,article,header,footer,main,aside,table,dl,ul,ol,figure,details,blockquote,pre,form,fieldset,label";
/** What must be read before the content: it goes to the box above it. */
const WARNING="[role=alert],[data-not-released],[data-read-first]";
/** What the page marks from a stored state as critical: on paper white on solid red, never the amber of "outside the usual". */
const CRITICAL="[data-critical]";
const HEADING=/^(H[1-6]|LEGEND|SUMMARY|FIGCAPTION|CAPTION)$/;
const clean=(s:string)=>s.replace(/[ \t\r\f\v]*\n\s*/g,"\n").replace(/[ \t]+/g," ").trim();

/** What a person reads in an element; a line break stays, a form control gives its value, and each part of an element marked data-lines is a line. */
export function readText(node:Node):string{
 // React writes no line break of its own: one in a text was typed by a person, and is kept.
 if(node.nodeType===3)return (node.textContent??"").replace(/[ \t\u200b]+/g," ");
 if(node.nodeType!==1)return "";
 const e=node as HTMLElement;
 if(e.matches(SKIP))return "";
 if(e.tagName==="BR")return "\n";
 if(e.matches("select"))return (e as HTMLSelectElement).selectedOptions[0]?.textContent??"";
 if(e.matches("input[type=checkbox],input[type=radio]"))return (e as HTMLInputElement).checked?"[x] ":"[ ] ";
 if(e.matches("input,textarea"))return (e as HTMLInputElement).value;
 const own=[...e.childNodes].map(readText).join(e.matches("[data-lines]")?"\n":"");
 return e.matches(BLOCK+",li,tr,dt,dd")?"\n"+own+"\n":own;
}
const text=(e:Element)=>clean(readText(e)).replace(/\n+/g,"\n");
const line=(e:Element)=>text(e).replace(/\n/g," ");

/** A cell: its words, the smaller words under them, and whether it is marked as abnormal. */
function cellOf(e:Element|undefined):Cell{
 if(!e)return "";
 const copy=e.cloneNode(true) as HTMLElement,live=e.querySelectorAll("select,input,textarea");
 // A copy forgets what was typed or chosen.
 copy.querySelectorAll("select,input,textarea").forEach((c,i)=>{c.replaceWith(readText(live[i]));});
 const small=[...copy.querySelectorAll("small")];small.forEach(s=>s.remove());
 const critical=e.matches(CRITICAL)||!!e.querySelector(CRITICAL),mark=critical?{tone:"critical" as const}:{};
 // A bold name with smaller words on the next line.
 const parts=text(copy).split("\n"),named=parts.length>1&&!!copy.querySelector("br")&&/^(B|STRONG)$/.test(copy.firstElementChild?.tagName??"")&&!small.length;
 if(named)return {text:parts[0],strong:true,note:parts.slice(1).join(" · "),...mark};
 const own=line(copy),note=small.map(line).filter(Boolean).join(" · "),alert=!critical&&(e.matches("[data-off],[data-alert]")||!!e.querySelector("[data-off],[data-alert]"));
 const bold=copy.querySelector("b,strong"),strong=!!bold&&line(bold)===own;
 if(!own&&note)return critical?{text:note,...mark}:note;
 return note||alert||strong||critical?{text:own,...(strong?{strong}:{}),...(note?{note}:{}),...(alert?{alert}:{}),...mark}:own;
}
function tableOf(t:HTMLTableElement,title:string|undefined):Section[]{
 const caption=t.caption&&!t.caption.matches(".sr-only,.visually-hidden")?line(t.caption):"",name=title||caption||undefined;
 const rows=[...t.rows].filter(r=>!r.matches(SKIP)&&r.parentElement!==t.tHead&&r.parentElement!==t.tFoot),head=t.tHead?.rows[t.tHead.rows.length-1];
 if(!head&&rows.every(r=>r.cells.length%2===0&&[...r.cells].every((c,i)=>i%2===1||c.tagName==="TH"||r.cells.length===2)))
  return [{type:"facts",title:name,rows:rows.flatMap(r=>[...r.cells].flatMap((c,i):[string,Cell][]=>i%2?[]:[[line(c),cellOf(r.cells[i+1])]]))}];
 // Names with written text beside them read as headings with their text, which keeps its own lines. The name of the table stands in each heading: the
 // conclusion of an earlier, replaced version must never read like the valid one.
 if(rows.length&&rows.every(r=>r.cells.length===2)&&t.querySelector("[data-as-written]"))
  return rows.map((r):Section=>({type:"text",title:(name?name+" · ":"")+line(r.cells[0]),text:text(r.cells[1])||"—"}));
 const heads=head??rows.shift();
 if(!heads)return [];
 // A column that only holds buttons (or nothing) has no place on paper.
 const width=(c:HTMLTableCellElement)=>c.colSpan||1,count=[...heads.cells].reduce((n,c)=>n+width(c),0);
 const spread=(r:HTMLTableRowElement)=>{const out:Cell[]=[];for(const c of r.cells){out.push(cellOf(c));for(let i=1;i<width(c);i++)out.push("");}return out;};
 const labels=[...heads.cells].flatMap(c=>[line(c),...Array.from({length:width(c)-1},()=>"")]);
 // One wide cell across the table: the words of an empty table, or the name of the rows under it.
 const wide=(r:HTMLTableRowElement)=>count>1&&r.cells.length===1&&width(r.cells[0])>=count;
 const body=rows.filter(r=>!wide(r)).map(spread),groups:{before:number;label:string}[]=[];
 if(body.length){let before=0;for(const r of rows)if(wide(r))groups.push({before,label:line(r.cells[0])});else before++;}
 const sums=[...(t.tFoot?.rows??[])].map(spread),empty=(x:Cell)=>x===""||x===null||x===undefined;
 const keep=labels.map((l,i)=>!!l||[...body,...sums].some(r=>!empty(r[i])));
 const pick=<X,>(r:X[])=>r.filter((_,i)=>keep[i]!==false),align=[...heads.cells].flatMap(c=>Array.from({length:width(c)},()=>c.matches("[data-num],.num")?"right" as const:undefined));
 return [{type:"table",title:name,columns:pick(labels.map((label,i):Column=>align[i]?{label,align:align[i]}:{label})),rows:body.map(pick),
  ...(groups.length?{groups}:{}),...(sums.length?{totals:sums.map(pick)}:{}),...(!body.length&&rows.length?{empty:line(rows[0])}:{})}];
}
/** The markup of an image or a drawing, without what could run in it. */
function drawn(e:Element):string{
 const copy=e.cloneNode(true) as Element;
 copy.querySelectorAll("script,foreignObject").forEach(x=>x.remove());
 for(const x of [copy,...copy.querySelectorAll("*")])for(const a of [...x.attributes])if(/^on/i.test(a.name))x.removeAttribute(a.name);
 return copy.outerHTML;
}

/** The code of a paper with the words beside it, as one drawing: the page break never parts them. */
function codeWithWords(e:Element):string{
 const picture=e.querySelector("img"),said=[...e.querySelectorAll("[data-lines]>*")].map(line).filter(Boolean);
 return `<div style="display:flex;gap:12px;align-items:center;padding:4px 0 8px">${picture?drawn(picture):""}<div>${said.map((x,i)=>i?`<div>${escapeText(x)}</div>`:`<b>${escapeText(x)}</b>`).join("")}</div></div>`;
}
/** The sections of a drawn paper, in the order they are read. What must be read first (an alert, a value not released, something critical) is put in
 *  `warnings` when it is given; what the page marks as critical keeps that meaning there. */
export function sectionsOf(node:Element,warnings?:(string|Toned)[]):Section[]{
 const out:Section[]=[];let title:string|undefined,said:string[]=[];
 const name=()=>{const t=title;title=undefined;return t;};
 // Lines of text that follow each other are one part, under the heading before them.
 const flush=()=>{const all=said.map(clean).filter(Boolean).join("\n");said=[];if(all)out.push({type:"text",title:name(),text:all});};
 const add=(s:Section[])=>{flush();out.push(...s);};
 const walk=(e:Element):void=>{
  if(e.matches(SKIP))return;
  if(warnings&&e!==node&&e.matches(WARNING+","+CRITICAL)){const w=line(e);if(w&&!warnings.some(x=>(typeof x==="string"?x:x.text)===w))warnings.push(e.matches(CRITICAL)?{text:w,tone:"critical"}:w);return;}
  if(e.matches("[data-qr-payload]")){add([{type:"drawing",title:name(),html:codeWithWords(e)}]);return;}
  if(HEADING.test(e.tagName)){flush();const t=line(e);if(t)title=title?title+" · "+t:t;return;}
  if(e.tagName==="TABLE"){flush();add(tableOf(e as HTMLTableElement,name()));return;}
  if(e.tagName==="DL"){
   flush();
   // Written answers under their names: each is text under its own heading, with the heading above them all.
   if(e.matches("[data-as-written]")){const over=name();for(const d of e.querySelectorAll("dt")){const v=d.nextElementSibling,own=line(d);out.push({type:"text",title:over?over+" · "+own:own,text:(v?text(v):"")||"—"});}return;}
   const rows:[string,Cell][]=[];
   for(const d of e.querySelectorAll("dt,dd"))if(!d.closest(SKIP)){if(d.tagName==="DT")rows.push([line(d),""]);else if(rows.length){const last=rows[rows.length-1],v=cellOf(d);last[1]=last[1]?String(typeof last[1]==="object"&&"text" in last[1]?last[1].text:last[1])+", "+line(d):v;}}
   if(rows.length)add([{type:"facts",title:name(),rows}]);return;
  }
  if(e.matches("ul,ol")){
   flush();const items=[...e.children].filter(x=>!x.matches(SKIP)).map((x,i)=>(e.tagName==="OL"?i+1+". ":"")+text(x).replace(/\n/g," — ")).filter(Boolean);
   if(items.length)add([{type:"notes",title:name(),items}]);return;
  }
  if(e.matches("svg,img,canvas")){if(e.tagName!=="CANVAS"&&!(e.closest("[aria-hidden=true]")&&e.tagName!=="IMG"))add([{type:"drawing",title:name(),html:drawn(e)}]);return;}
  if(!e.querySelector(BLOCK+",legend,summary,figcaption,svg:not(.lucide),img")){said.push(readText(e));return;}
  let run="";
  for(const c of e.childNodes){
   const block=c.nodeType===1&&((c as Element).matches(BLOCK+",legend,summary,figcaption,svg:not(.lucide),img")||!!(c as Element).querySelector(BLOCK+",img,svg:not(.lucide)"));
   if(!block){run+=readText(c);continue;}
   if(run.trim())said.push(run);run="";walk(c as Element);
  }
  if(run.trim())said.push(run);
 };
 walk(node);flush();
 if(title)out.push({type:"text",title,text:"—"});
 return out;
}

/** The same for a view that does not stand on the page: it is drawn aside, read, and taken away. Its data must be given to it, it cannot fetch. */
export function sectionsFrom(view:ReactNode):{sections:Section[];warnings:(string|Toned)[]}{
 const host=document.createElement("div"),root=createRoot(host),warnings:(string|Toned)[]=[];
 flushSync(()=>root.render(view));
 const sections=sectionsOf(host,warnings);
 // The page that calls this may be drawing: the view is taken away after its own work is done.
 setTimeout(()=>root.unmount(),0);
 return {sections,warnings};
}

const STILL_MS=400,MOST_MS=8000;
/** Calls `then` once when a drawn paper has stopped changing: names and titles that are read after it was drawn are in it. An element marked data-waits still
 *  waits for one of them. After eight seconds the paper is taken as it is, with a dash for what did not come. Returns the way to give up. */
export function whenStill(node:HTMLElement,then:()=>void):()=>void{
 let quiet=0,over=false;
 const stop=()=>{over=true;clearTimeout(quiet);clearTimeout(most);watch.disconnect();},go=()=>{if(over)return;stop();then();};
 const wait=()=>{clearTimeout(quiet);quiet=window.setTimeout(()=>{if(!node.matches("[data-waits]")&&!node.querySelector("[data-waits]"))go();},STILL_MS);};
 const watch=new MutationObserver(wait),most=window.setTimeout(go,MOST_MS);
 watch.observe(node,{attributes:true,childList:true,subtree:true,characterData:true});wait();
 return stop;
}
/** A card or a poster that the page draws with its own styles, as a `drawing`: its markup, and the rules of the page that dress it (screen sizes left out). */
export function drawingOf(node:HTMLElement):{html:string;css:string}{
 const all=[node,...node.querySelectorAll<HTMLElement>("*")],mine=(selector:string)=>/[.[]/.test(selector)&&all.some(e=>{try{return e.matches(selector);}catch{return false;}});
 const rules:string[]=[],names=new Set<string>();
 for(const sheet of document.styleSheets){
  let list:CSSRuleList;try{list=sheet.cssRules;}catch{continue;}
  for(const r of list)if(r instanceof CSSStyleRule&&mine(r.selectorText)){rules.push(r.cssText);for(const m of r.cssText.matchAll(/var\((--[\w-]+)/g))names.add(m[1]);}
 }
 const markup=drawn(node);for(const m of markup.matchAll(/var\((--[\w-]+)/g))names.add(m[1]);
 // The page's own colours travel with it: the paper does not know them.
 // Paper is light: the colours are read without the dark theme, which is put back before anything is drawn.
 const page=document.documentElement,theme=page.getAttribute("data-medicuria-theme"),at=getComputedStyle(node);
 if(theme)page.removeAttribute("data-medicuria-theme");
 const colours=[...names].map(n=>[n,at.getPropertyValue(n).trim()]).filter(x=>x[1]).map(([n,v])=>n+":"+v).join(";");
 if(theme)page.setAttribute("data-medicuria-theme",theme);
 return {html:`<div data-page-drawing>${markup}</div>`,css:`[data-page-drawing]{${colours}}[data-page-drawing] *{box-sizing:border-box}\n`+rules.join("\n")};
}

/** The markup of something an area draws for its paper alone (a wall poster), for a "drawing" section with a look of its own. Call it from a button. */
export function htmlFrom(view:ReactNode):string{
 const host=document.createElement("div"),root=createRoot(host);
 flushSync(()=>root.render(view));
 const html=host.innerHTML;setTimeout(()=>root.unmount(),0);return html;
}
