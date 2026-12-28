/**
 * The charts of a printed report. Drawn for paper: no hover, no shading, one colour unless a part has a meaning of its own, each value written beside its mark. Bars are laid out as lines of
 * text, so a long name wraps and nothing is cut; a course over many days is a line. The table of the same figures stands under it (print-adapters.ts).
 */
import {figure,words,type PaperLang,type Section} from "./print-doc.ts";
import {belowZero,meaningOf} from "./print-colours.ts";
import {escapeText as esc,marked} from "./print-text.ts";

type Chart=Extract<Section,{type:"chart"}>;
type Point=Chart["points"][number];
export function chartHtml(c:Chart,lang:PaperLang):string{
 const all=[...c.points.map(p=>p.value),...(c.other?.values??[])].filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 const top=Math.max(0,...all),low=Math.min(0,...all);
 if(!all.length)return "";
 const key=c.other?`<p class="mp-key"><span><i class="a"></i>${esc(words(c.other.firstName,lang))}</span><span><i class="b"></i>${esc(words(c.other.name,lang))}</span></p>`:"";
 return key+(c.kind==="line"&&c.points.length>1?line(c,lang,top,low):bars(c,lang,Math.max(top,-low)));
}
function bars(c:Chart,lang:PaperLang,top:number):string{
 const bar=(v:number|null|undefined,said:string|null,which:string,tone?:Point["tone"])=>typeof v!=="number"?`<span class="mp-bar"><em>—</em></span>`:
  `<span class="mp-bar"><i class="${which}${kindOf(c,v,said,tone)}${v<0?" less":""}" style="width:${top>0?Math.abs(v)/top*78:0}%"></i><em>${marked(esc(said??figure(v,lang)),tone,isLess(c,v,said))}</em></span>`;
 return `<div class="mp-bars">${c.points.map((p,i)=>`<div><span class="mp-bl">${esc(words(p.label,lang))}</span><span>${bar(p.value,p.said===undefined?null:words(p.said,lang),"a",p.tone)}${c.other?bar(c.other.values[i],null,"b"):""}</span></div>`).join("")}</div>`;
}
/** An amount below zero, and the class of a part that has a meaning. */
const isLess=(c:Chart,v:number,said:string|null)=>belowZero(said??String(v),c.money);
const kindOf=(c:Chart,v:number,said:string|null,tone:Point["tone"])=>tone?" t-"+meaningOf(tone):isLess(c,v,said)?" t-negative":"";
/** A round number just above the highest value, so that the lines of the grid carry plain figures. */
function roundTop(v:number):number{
 if(v<=5)return 5;
 const step=10**Math.floor(Math.log10(v));
 return [1,1.5,2,2.5,3,4,5,6,8,10].map(m=>m*step).find(x=>x>=v)!;
}
function line(c:Chart,lang:PaperLang,highest:number,lowest:number):string{
 const W=720,H=190,left=52,right=20,up=16,down=26,top=roundTop(highest),base=lowest<0?-roundTop(-lowest):0,n=c.points.length;
 const x=(i:number)=>left+(W-left-right)*i/(n-1),y=(v:number)=>up+(H-up-down)*(1-(v-base)/(top-base)),f=(v:number)=>v.toFixed(1);
 const text=(tx:number,ty:number,s:string,at:string,cls="")=>`<text x="${f(tx)}" y="${f(ty)}" text-anchor="${at}"${cls?` class="${cls}"`:""}>${esc(s)}</text>`;
 const ticks=(base<0?[base,0,top]:top===5?[0,1,2,3,4,5]:[0,.5,1].map(p=>p*top)).map(v=>`<line class="g" x1="${left}" x2="${W-right}" y1="${f(y(v))}" y2="${f(y(v))}"/>${text(left-8,y(v)+4,figure(v,lang),"end")}`).join("");
 // A day without a value breaks the line: nothing is drawn between two known days.
 const path=(values:(number|null|undefined)[])=>values.map((v,i)=>typeof v==="number"?`${typeof values[i-1]==="number"?"L":"M"}${f(x(i))} ${f(y(v))}`:"").join("");
 // Long names ("27 December 2026") stand further apart, so that none is written over the next.
 const step=(W-left-right)/(n-1),wide=1.5*(8+6.2*Math.max(...c.points.map(p=>words(p.label,lang).length))),every=Math.max(Math.ceil(n/8),Math.ceil(wide/step)),labels=c.points.map((p,i)=>i%every===0||i===n-1&&i%every>every/2&&i%every*step>=wide?text(x(i),H-8,words(p.label,lang),i===0?"start":i===n-1?"end":"middle"):"").join("");
 const values=c.points.map(p=>p.value),best=values.indexOf(highest),saidOf=(i:number)=>c.points[i].said===undefined?null:words(c.points[i].said,lang),
  dots=values.map((v,i)=>typeof v==="number"&&(n<=16||i===best||c.points[i].tone||isLess(c,v,saidOf(i)))?`<circle class="a${kindOf(c,v,saidOf(i),c.points[i].tone)}" cx="${f(x(i))}" cy="${f(y(v))}" r="3"/>`:"").join("");
 // A part that has a meaning, or an amount below zero, carries its value too: a dot of another colour alone says nothing.
 const told=values.map((v,i)=>{if(typeof v!=="number"||i===best)return "";const kind=kindOf(c,v,saidOf(i),c.points[i].tone);return kind?text(x(i),v<0&&y(v)<H-down-14?y(v)+16:Math.max(11,y(v)-8),(kind===" t-critical"?"! ":"")+(saidOf(i)??figure(v,lang)),i===0?"start":i===n-1?"end":"middle","v"+kind):"";}).join("");
 const highestValue=best>=0?text(x(best),Math.max(11,y(highest)-8),(c.points[best].tone&&meaningOf(c.points[best].tone!)==="critical"?"! ":"")+(saidOf(best)??figure(highest,lang)),best===0?"start":best===n-1?"end":"middle","v"+kindOf(c,highest,saidOf(best),c.points[best].tone)):"";
 return `<svg class="mp-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(words(c.title,lang))}">${ticks}${c.other?`<path class="b" d="${path(c.other.values)}"/>`:""}<path class="a" d="${path(values)}"/>${dots}${labels}${told}${highestValue}</svg>`;
}
