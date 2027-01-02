/** Readings that no longer count: refused, withdrawn, or replaced by a corrected one. */
const VOID=["CORRECTED","INVALIDATED","REJECTED"];
/** The lists of a visit that come a page at a time, oldest first: the rows, the mark of the next page in the answer, and the name it is asked by. */
const PAGED={observations:["observations","nextCursor","afterId"],"note-index":["notes","nextId","afterId"],audit:["history","nextRevision","afterRevision"]};
const kindOf=address=>/^\/api\/clinical\/longitudinal\/[^/]+\/[^/]+\/(observations|note-index|audit)(?:\?|$)/.exec(address)?.[1];
export const comesInPages=address=>kindOf(address)!==undefined;
/** The most pages one list is read for. A longer list is "not read": its first pages are the oldest rows and would pass as the newest. */
export const MOST_PAGES=50;
/**
 * Every row of such a list, page after page; null when a page failed, a page mark came back twice, or the list does not end within MOST_PAGES.
 * get(address) gives the body, or null when it was not read.
 */
export async function everyPage(address,get,kind=kindOf(address),first=null){
 const [list,mark,param]=PAGED[kind],rows=[],seen=new Set();
 for(let page=0,next="";page<MOST_PAGES;page++){
  const data=page===0&&first?first:(await get(address+(next?(address.includes("?")?"&":"?")+param+"="+encodeURIComponent(next):"")))?.data;
  if(!Array.isArray(data?.[list]))return null;
  rows.push(...data[list]);
  if(data[mark]==null||data[mark]==="")return rows;
  next=String(data[mark]);
  if(seen.has(next))return null;
  seen.add(next);
 }
 return null;
}
/** Every reading of one code of a visit, oldest first; null when not all of them were read. */
export const allReadings=(base,code,get)=>everyPage(base+"/observations?code="+encodeURIComponent(code)+"&limit=100",get,"observations");
/**
 * Every reading of several codes of one visit, by code, asked for together: the visit is opened once for all of them instead of once for each.
 * Only a code with more than one page is asked again, for its further pages. null for a code that was not read in full. A service that does not know
 * the joint read yet (404) is asked code by code; any other failure is a failure of all of them. ask(address) gives {status,body}.
 */
export async function readingsOfCodes(base,codes,ask){
 const body=async address=>{const r=await ask(address);return r.status===200?r.body:null;};
 const r=await ask(base+"/observation-lists?codes="+codes.map(encodeURIComponent).join(",")+"&limit=100");
 const lists=r.status===200?r.body?.data?.lists:null,whole=Array.isArray(lists);
 if(!whole&&r.status!==404)return Object.fromEntries(codes.map(code=>[code,null]));
 return Object.fromEntries(await Promise.all(codes.map(async code=>{
  const first=whole?lists.find(x=>x?.code===code):null;
  if(whole&&!first)return [code,null];
  return [code,await everyPage(base+"/observations?code="+encodeURIComponent(code)+"&limit=100",body,"observations",first)];
 })));
}
/**
 * The newest reading kept under one of the codes. The service answers oldest first, a page at a time, so every page is read: the first row alone
 * is the reading of the admission. A page that fails makes the whole answer "not read". get(address) gives the body, or null when it was not read.
 */
export async function latestReading(base,codes,get){
 let best=null,o2=false;
 for(const code of codes){
  const rows=await allReadings(base,code,get);
  if(!rows)return {ok:false};
  for(const o of rows)if(!VOID.includes(o.status)&&(!best||Date.parse(o.measuredAt)>=Date.parse(best.measuredAt))){best=o;o2=code==="SPO2_ON_OXYGEN";}
 }
 return {ok:true,v:typeof best?.value==="string"?best.value:null,u:typeof best?.unit==="string"?best.unit:"",...(typeof best?.measuredAt==="string"?{at:best.measuredAt}:{}),...(o2?{o2}:{})};
}
/**
 * The latest vital signs of a stay in one line. Three different answers: the values, "—" when none is recorded, and words when a read failed.
 * An oxygen reading taken while the patient was given oxygen says so: the same number means something else then.
 * reads, in this order: systolic, diastolic, heart rate, temperature, oxygen; each is {ok:false} (not read) or {ok:true,v:value or null,u:unit,o2:true when on oxygen}.
 */
export function vitalsLine(reads,lang){
 const fr=lang==="fr",[sys,dia,hr,temp,spo2]=reads,has=r=>!!r?.ok&&r.v!=null,parts=[];
 // A half blood pressure whose other half was not read shows a question mark, never a value alone as if it were complete.
 if(has(sys)||has(dia))parts.push((fr?"TA ":"BP ")+(has(sys)?sys.v:"?")+(has(dia)?"/"+dia.v:dia?.ok?"":"/?")+" "+(has(sys)?sys.u:dia.u));
 if(has(hr))parts.push((fr?"FC ":"HR ")+hr.v+" "+hr.u);
 if(has(temp))parts.push("T "+temp.v+" "+temp.u);
 if(has(spo2))parts.push("SpO₂ "+spo2.v+spo2.u+(spo2.o2?fr?" sous oxygène":" on oxygen":""));
 const failed=reads.filter(r=>!r?.ok).length;
 if(failed===reads.length)return fr?"Lecture impossible":"Could not be read";
 if(failed)return parts.length?parts.join(" · ")+(fr?" · certaines n’ont pas pu être lues":" · some could not be read"):fr?"Certaines n’ont pas pu être lues":"Some could not be read";
 return parts.length?parts.join(" · "):"—";
}
