import {isRefresh,noteRepeated} from "./read-again.mjs";
/**
 * Reads that survive a short failure, for every page. A service that restarts, a slow answer or a cut connection used to turn a whole list into
 * "could not be read" after one try. Here a read (GET of this site's /api/ only) is quietly asked ONCE more after a short pause.
 * - Once in total: the layers above (lib/read-again.mjs) are told, and do not repeat it again. An address that is known to be away, a timed refresh and
 *   the second question after a time limit are asked once only, so a service in trouble is not asked 4 or 8 times for one page.
 * - Too many requests (429) is not repeated in front of the person. A page that was left repeats nothing.
 * - A write is never sent twice. A refusal, a wrong address, a fault (500) and a module that is off are answers, and are given at once.
 * - After the last try the caller gets the failure as it is: never an empty list.
 * - Then one lost read is asked again in the background; when it answers, the lists of the page are told to read again (READS_BACK).
 */
export const PAUSES_MS=Object.freeze([1000]);
/** Longest Retry-After that is waited for in front of the person; a longer one waits in the background. */
export const LONGEST_WAIT_MS=8000;
/** A read that takes longer than this says so in the note at the foot of the page. */
export const SLOW_MS=5000;
/** How long the last good list may stay on screen, marked with its time, while it cannot be read again. */
export const KEEP_LAST_MS=5*60_000;
/** Event on window: the services answer again. */
export const READS_BACK="medicuria-reads-back";
/** So many reads may wait for another try at once; more of them would only burden a service that is starting. */
const MOST_WAITING=24,FIRST_LOOK_MS=10_000,LONGEST_LOOK_MS=60_000;
const SHORT=new Set([429,502,503,504]);
/** A 503 that says the hospital has not set this up: asking again cannot help. */
const SETTLED=/not_authorized|not_configured|not_enabled|not_deployed|not_integrated|disabled/;
/** The patient portal says so with these codes when no bills, no free times or no queue is connected to it. At the cashier the same first word means a short failure. */
const PORTAL="/api/patient-portal/patient/",PORTAL_SETTLED=/^(billing|slots|queue_status)_unavailable$/;

/** A pause that ends early, with the caller's own reason, when the caller stops waiting. */
function pause(ms,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(signal.reason);return;}
  const stop=()=>{clearTimeout(timer);reject(signal.reason);};
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",stop);resolve();},ms);
  signal?.addEventListener("abort",stop,{once:true});
 });
}
/** Retry-After in milliseconds (seconds or a date), or null. */
function askedWait(res,now){
 const v=res.headers.get("retry-after");if(!v)return null;
 const ms=/^\d+$/.test(v.trim())?Number(v)*1000:Date.parse(v)-now;
 return Number.isFinite(ms)?Math.max(0,ms):null;
}
async function settled(res,url){
 if(res.status!==503)return false;
 try{const b=await res.clone().json();return SETTLED.test(String(b?.code??"")+" "+String(b?.error??""))||url.startsWith(PORTAL)&&PORTAL_SETTLED.test(String(b?.error??""));}catch{return false;}
}

/** Gives a fetch that repeats a read after a short failure and passes everything else through once. Sign-in addresses are never repeated. */
export function createSteadyReads({fetch:ask,origin,now=Date.now,random=Math.random,sleep=pause,later=(run,ms)=>setTimeout(run,ms),online=()=>typeof navigator==="undefined"||navigator.onLine!==false,visible=()=>true,onBack=()=>{},onChange=()=>{},place=()=>"",slowMs=SLOW_MS}){
 let waiting=0,slow=0,looking=false,lookMs=FIRST_LOOK_MS;
 const lost=new Map(); // address -> not before
 const late=new Set(); // addresses whose caller ran out of time: the next question is the repeat
 const changed=()=>onChange({waiting,slow,lost:lost.size});

 /** The address when this request may be asked again, else null. */
 function readOf(input,init){
  const request=typeof input==="object"&&input!==null&&"url" in input?input:null;
  if(String(init?.method??request?.method??"GET").toUpperCase()!=="GET")return null;
  let url;try{url=new URL(request?request.url:String(input),origin);}catch{return null;}
  if(url.origin!==origin||!url.pathname.startsWith("/api/")||url.pathname.startsWith("/api/operations/auth/"))return null;
  return url.pathname+url.search;
 }
 function look(){
  if(looking||!lost.size)return;
  looking=true;
  later(async()=>{
   looking=false;
   const next=[...lost].find(([,at])=>at<=now());
   if(!next||!visible()||!online()){look();return;}
   const url=next[0];let ok=false,short=true;
   try{const res=await ask(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"});ok=res.ok;short=SHORT.has(res.status);void res.body?.cancel().catch(()=>{});}catch{/* still away */}
   if(ok){lost.clear();lookMs=FIRST_LOOK_MS;changed();onBack();return;}
   lost.delete(url);
   if(short)lost.set(url,0); // behind the others, so each lost address has its turn
   lookMs=Math.min(LONGEST_LOOK_MS,lookMs*2);changed();look();
  },lookMs);
 }
 function lose(url,wait){
  if(!lost.has(url)&&lost.size>=50)return;
  lost.set(url,now()+(wait??0));changed();look();
 }

 async function steady(input,init){
  const url=readOf(input,init);
  if(!url)return ask(input,init);
  const tries=isRefresh()||lost.has(url)||late.delete(url)?0:PAUSES_MS.length,from=place();
  let told=false;const timer=setTimeout(()=>{told=true;slow++;changed();},slowMs);
  const signal=init?.signal??(typeof input==="object"&&input!==null&&"signal" in input?input.signal:undefined);
  let counted=false;
  try{
   for(let turn=0;;turn++){
    let res=null,error=null,wait=null;
    try{res=await ask(input,init);}catch(e){error=e;}
    if(res){
     if(!SHORT.has(res.status)||await settled(res,url)){if(SHORT.has(res.status))noteRepeated();if(lost.delete(url))changed();return res;}
     wait=askedWait(res,now());
    }else if(signal?.aborted||!(error instanceof TypeError)||!online()){
     if(signal?.reason?.name==="TimeoutError"){if(turn<tries){if(late.size<50)late.add(url);}else noteRepeated();}
     throw error;
    }
    const end=turn>=tries||res?.status===429||(wait??0)>LONGEST_WAIT_MS||(!counted&&waiting>=MOST_WAITING);
    if(end){noteRepeated();lose(url,wait);if(res)return res;throw error;}
    if(!counted){counted=true;waiting++;changed();}
    try{await sleep(Math.max(wait??0,Math.round(PAUSES_MS[turn]*(0.75+random()/2))),signal);}
    catch(stop){
     // The caller's own time limit ended the pause: the answer already here says more than "too late".
     if(res&&signal?.reason?.name==="TimeoutError"){noteRepeated();lose(url,wait);return res;}
     throw stop;
    }
    noteRepeated(); // said before the second question, so that it counts whatever its answer is
    if(place()!==from){if(res)return res;throw error;} // the page was left
   }
  }finally{clearTimeout(timer);if(told)slow--;if(counted)waiting--;if(told||counted)changed();}
 }
 return {fetch:steady,state:()=>({waiting,slow,lost:lost.size})};
}

const hasRows=read=>read?.phase==="ready"||read?.phase==="empty";
/** The read to show: a failed one gives way to the last good one, marked oldFrom, for KEEP_LAST_MS. A refusal or a sign-out always shows. */
export function keepLast(last,next,goodAt,now){
 return next?.phase==="unavailable"&&hasRows(last)&&Number.isFinite(goodAt)&&now-goodAt<=KEEP_LAST_MS?{...last,oldFrom:goodAt}:next;
}
/** The small note while something is read again; null when there is nothing to say. */
export function readingNote(lang,{waiting,slow=0,oldFrom},time){
 if(oldFrom!==null)return lang==="fr"?`Connexion difficile. Certaines listes datent de ${time(oldFrom)} et peuvent avoir changé. Nouvelle lecture en cours.`:`Connection trouble. Some lists were last updated at ${time(oldFrom)} and may have changed. Reading again.`;
 return waiting>0?lang==="fr"?"La lecture prend plus de temps que d’habitude. Nouvel essai en cours.":"Reading is taking longer than usual. Trying again."
  :slow>0?lang==="fr"?"La lecture prend plus de temps que d’habitude. Veuillez patienter.":"Reading is taking longer than usual. Please wait.":null;
}
