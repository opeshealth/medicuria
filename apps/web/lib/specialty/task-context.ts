/** M17 task-to-task hand-off (navigation only, no authority), following lib/medication-prescribing/task-context.ts.
 * The worklist passes an opaque episode UUID to the longitudinal view through a one-use, 15-minute sessionStorage entry instead of the URL.
 * The destination still reads the episode through /api/specialty/proxy, which re-checks session, role, cell scope and the Issue #71 gate.
 */
import {fullAddress} from "../patient-context/plain-address.ts";
export const EPISODE_KEY="medicuria.m17.episode";
export const TTL_MS=15*60*1000;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function parseEpisode(raw:string|null,now:number):string|null{
 if(!raw)return null;
 try{
  const v=JSON.parse(raw) as {episode?:unknown;at?:unknown}|null;
  if(typeof v?.episode!=="string"||!uuid.test(v.episode)||typeof v.at!=="number"||v.at>now+5000||now-v.at>TTL_MS)return null;
  return v.episode;
 }catch{return null;}
}
export function handOffEpisode(episode:string){
 try{window.sessionStorage.setItem(EPISODE_KEY,JSON.stringify({episode,at:Date.now()}));}
 catch{/* storage blocked: the destination's episode selector remains available */}
}
/** Reads and removes the hand-off. Older links carried ?episode=: honour it once, then scrub it from the address bar and history entry. */
export function takeEpisode():string|null{
 const query=new URLSearchParams(fullAddress().search),legacy=query.get("episode");
 if(legacy!==null){
  query.delete("episode");
  window.history.replaceState(window.history.state,"",fullAddress().pathname+(query.size?"?"+query:"")+window.location.hash);
 }
 let stored:string|null=null;
 try{
  stored=parseEpisode(window.sessionStorage.getItem(EPISODE_KEY),Date.now());
  window.sessionStorage.removeItem(EPISODE_KEY);
 }catch{/* storage blocked */}
 return legacy!==null&&uuid.test(legacy)?legacy:stored;
}
