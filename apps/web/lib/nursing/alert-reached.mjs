/**
 * Whether the alerts a nurse just sent are in somebody's inbox. The observation service answers the press at once; the message travels after it, and the
 * notification service may hold it while nobody is in the role. Only handoff ACCEPTED means that it arrived. It never means that a person read it.
 */
/** When to ask again. The notification service delivers every ten seconds, so a message that arrives at all is normally seen within these waits. */
export const ASK_AFTER_MS=[1500,3000,4500,6000,8000];
const wait=ms=>new Promise(done=>setTimeout(done,ms));
/**
 * read: gives the current rows of these alerts, or null when they could not be read.
 * reached: every alert arrived. kept: sent, and at least one has not arrived yet. unread: the sending could not be read back. alert: the row to name.
 */
export async function alertsReached(alertIds,read,waits=ASK_AFTER_MS){
 let last=null;
 for(let n=0;n<=waits.length;n++){
  if(n)await wait(waits[n-1]);
  const rows=await read();
  if(!rows)continue;
  const mine=alertIds.map(id=>rows.find(x=>x.alertId===id));
  if(mine.some(x=>!x||(!x.escalatedAt&&!x.resolved)))return {outcome:"unread",alert:null};
  last=mine.find(x=>x.handoff!=="ACCEPTED"&&!x.resolved)??null;
  if(!last)return {outcome:"reached",alert:mine[0]??null};
 }
 return last?{outcome:"kept",alert:last}:{outcome:"unread",alert:null};
}
