/**
 * Reading many staff-record lists at once. The service answers several kinds in one read (GET /staff-records?kind=a,b,c), so "what waits for me"
 * does not send one request for each of the seventy drawn lists. Every list still gets its own answer: nothing is left out and nothing is guessed.
 */
type Raw=Record<string,unknown>;
type Failed={ok:false;status:number;kind:string;code:string;details:string[]};
export type Answer={ok:true;status:number;data:unknown}|Failed;
export type Ask=(query:{kind:string;page:number;size:number})=>Promise<Answer>;
/** The browser proxy refuses a value longer than this (lib/hr/proxy-policy.ts safeQuery). */
export const MAX_VALUE=80;
/** The service's largest page, and the most pages read together before the lists of a batch are asked one by one. */
export const PAGE=100,MAX_PAGES=5;
/** Occupational-health lists: each reading is audited and may be refused by a hospital setting, so each is asked alone, as before. */
export const ALONE=new Set(["medical","exposures","dosimetry"]);
export function batchKinds(kinds:readonly string[],max=MAX_VALUE):string[][]{
 const out:string[][]=[];let row:string[]=[];
 for(const k of kinds){
  if(ALONE.has(k)){out.push([k]);continue;}
  if(row.length&&[...row,k].join(",").length>max){out.push(row);row=[];}
  row.push(k);
 }
 if(row.length)out.push(row);
 return out;
}
const itemsOf=(d:unknown):Raw[]=>{const x=(d as {items?:unknown}|null)?.items;return Array.isArray(x)?x as Raw[]:[];};
const totalOf=(d:unknown)=>{const n=(d as {total?:unknown}|null)?.total;return typeof n==="number"?n:itemsOf(d).length;};
/** The answer of each kind, in the shape one read of that kind has. */
export async function readKinds(kinds:readonly string[],ask:Ask):Promise<Map<string,Answer>>{
 const out=new Map<string,Answer>();
 const alone=(k:string)=>ask({kind:k,page:0,size:PAGE}).then(r=>{out.set(k,r);});
 await Promise.all(batchKinds(kinds).map(async part=>{
  if(part.length===1)return alone(part[0]);
  const kind=part.join(","),first=await ask({kind,page:0,size:PAGE});
  // One kind this person may not read refuses the whole read: then each list answers for itself. A service that does not answer is not asked six times more.
  if(!first.ok){if([400,403,404,422].includes(first.status))await Promise.all(part.map(alone));else for(const k of part)out.set(k,first);return;}
  const pages=Math.ceil(totalOf(first.data)/PAGE);
  const rest=pages>1&&pages<=MAX_PAGES?await Promise.all(Array.from({length:pages-1},(_,i)=>ask({kind,page:i+1,size:PAGE}))):[];
  if(pages>MAX_PAGES||rest.some(r=>!r.ok)){await Promise.all(part.map(alone));return;}
  const seen=new Set<unknown>(),rows=[first,...rest].flatMap(r=>r.ok?itemsOf(r.data):[]).filter(x=>!seen.has(x.id)&&!!seen.add(x.id));
  for(const k of part){const items=rows.filter(x=>x.kind===k);out.set(k,{ok:true,status:first.status,data:{items,page:0,size:PAGE,total:items.length}});}
 }));
 return out;
}
/** Identical reads of one moment share one request. */
export function shareReads<T>(read:(key:string)=>Promise<T>):(key:string)=>Promise<T>{
 const open=new Map<string,Promise<T>>();
 return key=>{let hit=open.get(key);if(!hit){hit=read(key);open.set(key,hit);}return hit;};
}
