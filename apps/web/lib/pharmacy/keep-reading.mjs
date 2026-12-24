/** One pharmacy read that asks again by itself while the service cannot answer. Reads only, never a command. */
const WAITS=[2000,5000,15000];
export const nextReadDelay=failures=>WAITS[Math.min(failures,WAITS.length-1)];
/** An outage is read again. A refusal (401, 403, 404) or a module that is switched off is an answer. */
export const mayReadAgain=(status,error)=>error!=="module_not_authorized"&&error!=="cell_not_integrated"&&(status===0||status===408||status===429||status>=500);
/** `read` gives the value, or null when it failed. The failure stays on the screen until a value arrives. Returns the function that stops it. */
export function keepReading(read,{mayRetry,onValue,onFailed,schedule=(f,ms)=>setTimeout(f,ms),cancel=id=>clearTimeout(id)}){
 let live=true,timer,failures=0;
 const run=async()=>{
  const value=await Promise.resolve().then(read).catch(()=>null);
  if(!live)return;
  if(value!==null&&value!==undefined){onValue(value);return;}
  onFailed();
  if(mayRetry())timer=schedule(run,nextReadDelay(failures++));
 };
 void run();
 return()=>{live=false;if(timer!==undefined)cancel(timer);};
}
