/** Reads a long list of the scheduling service to its end, up to a bound. The answer always says whether more follow, so no screen shows a part as the whole. */
export type Answer<T>={ok:true;data:T}|{ok:false;status:number;code?:string};
export type Pages<T>={ok:true;rows:T[];more:boolean}|{ok:false;status:number;code?:string};
type Page<T>={items:T[];nextCursor?:string|null};

/** At most `max` pages. One page that fails fails the whole: half a list is never given as all of it. */
export async function readPages<T>(page:(after?:string)=>Promise<Answer<Page<T>>>,max:number):Promise<Pages<T>>{
 const rows:T[]=[];let after:string|undefined;
 for(let i=0;i<max;i++){
  const r=await page(after);
  if(!r.ok)return r;
  if(!Array.isArray(r.data?.items))return {ok:false,status:502};
  const next=r.data.nextCursor||undefined;
  rows.push(...r.data.items);
  if(!next)return {ok:true,rows,more:false};
  if(next===after)break;   // a cursor that does not move on would repeat the same rows
  after=next;
 }
 // Only a cursor that stood still can have repeated a row.
 return {ok:true,rows:[...new Map(rows.map(r=>[(r as {id?:unknown}).id??r,r])).values()],more:true};
}

const MAX_DUE_READS=20;
/** Follow-ups come by due day and have no cursor: the next read starts on the last day read, and a follow-up met twice is kept once. */
export async function byDueDay<T extends {followUpId:string;dueOn:string}>(read:(from:string)=>Promise<Answer<T[]>>,from:string,size:number):Promise<Pages<T>>{
 const rows=new Map<string,T>();let day=from;
 for(let i=0;i<MAX_DUE_READS;i++){
  const r=await read(day);
  if(!r.ok)return r;
  if(!Array.isArray(r.data))return {ok:false,status:502};
  for(const x of r.data)rows.set(x.followUpId,x);
  if(r.data.length<size)return {ok:true,rows:[...rows.values()],more:false};
  const last=r.data[r.data.length-1].dueOn;
  if(last<=day)break;   // one day alone fills a read
  day=last;
 }
 return {ok:true,rows:[...rows.values()],more:true};
}
