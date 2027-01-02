/**
 * Every claim of the insurance service, read in parts of 100 (GET claims?limit=100&offset=n) until a part comes back short. `cut` is true when the
 * list was not read to its end: the ceiling was reached, or the service is an older one that takes no offset and answers its first rows again (then
 * only the newest 100 are known). `partial` is true when a later part did not answer. A claim that moved between two parts is counted once.
 */
type Row=Record<string,unknown>;
export const CLAIM_PART=100;
export type EveryClaim={ok:true;rows:Row[];cut:boolean;partial:boolean}|{ok:false;error:string};
export async function everyClaim(ask:(part:{limit:number;offset:number})=>Promise<{ok:true;data:unknown}|{ok:false;error:string}>,most=5000):Promise<EveryClaim>{
 const seen=new Set<string>(),rows:Row[]=[];let at=0;
 while(at<most){
  const r=await ask({limit:CLAIM_PART,offset:at});
  if(!r.ok){if(at===0)return {ok:false,error:r.error};return {ok:true,rows,cut:false,partial:true};}
  const part=Array.isArray(r.data)?r.data as Row[]:[];let fresh=0;
  for(const x of part){const k=String(x.id??"");if(seen.has(k))continue;seen.add(k);rows.push(x);fresh++;}
  if(part.length<CLAIM_PART)return {ok:true,rows,cut:false,partial:false};
  // A full part with nothing new after the first one: the service did not move on, so nobody knows what lies beyond its first rows.
  if(at>0&&!fresh)return {ok:true,rows,cut:true,partial:false};
  at+=part.length;
 }
 return {ok:true,rows,cut:true,partial:false};
}
