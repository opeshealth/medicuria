/** The operations service gets a person's new rights by a copy, up to 15 seconds after they were given. Until then it refuses them with this code. */
export const ARRIVING="workforce_grant_not_current";
/** Long enough for most copies, short enough for somebody who waits at the screen. */
const PAUSE=4000;
/**
 * The same request once more when the rights have not arrived. The service refuses before it does anything, so nothing can be done twice.
 * init is a function, because each try needs its own time limit.
 */
export async function askWithArrivingRights(url,init,{ask=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const first=await ask(url,init());
 if(first.status!==403)return first;
 const body=await first.clone().json().catch(()=>null);
 if(body?.error!==ARRIVING&&body?.code!==ARRIVING)return first;
 await sleep(PAUSE);
 return ask(url,init());
}
