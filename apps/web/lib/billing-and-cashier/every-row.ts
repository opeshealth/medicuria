/**
 * Every row of a list the billing service gives in parts of 200, up to `most` rows, for a page that adds amounts up. `complete` is false when there are
 * more rows than were read, or when a later part did not answer: the page then says "at least". A row that moved to the next part while the list was
 * read is counted once (`id` names it).
 */
type Row=Record<string,unknown>;
type Answer={ok:true;data:unknown}|{ok:false};
export type EveryRow={items:Row[];total:number;complete:boolean}&Row;
export const PART=200;
export async function everyRow<F extends {ok:false}>(ask:(part:{offset:number;limit:number})=>Promise<{ok:true;data:unknown}|F>,id:string,most=2000):Promise<{ok:true;data:EveryRow}|F>{
 const seen=new Set<unknown>(),items:Row[]=[];let first:Row={},total=0,at=0,complete=false;
 while(at<most){
  const r:Answer|F=await ask({offset:at,limit:PART});
  if(!r.ok){if(at===0)return r as F;break;}
  const d=(r as {data:unknown}).data as Row|Row[]|null,part=(Array.isArray(d)?d:Array.isArray(d?.items)?d.items:[]) as Row[];
  if(at===0&&d&&!Array.isArray(d))first=d;
  let fresh=0;for(const x of part){const k=x[id];if(k!=null&&seen.has(k))continue;seen.add(k);items.push(x);fresh++;}
  const said=Array.isArray(d)?NaN:Number(d?.total);total=Number.isFinite(said)?said:items.length;at+=part.length;
  // A list the service does not page answers its first rows again: that is all it can give, so nobody knows whether there is more.
  if(at>part.length&&part.length&&!fresh)break;
  if(part.length<PART||Number.isFinite(said)&&at>=said){complete=!(Number.isFinite(said)&&at<said);break;}
 }
 return {ok:true,data:{...first,items,total:Math.max(total,items.length),complete}};
}
