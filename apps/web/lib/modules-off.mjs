/**
 * Which modules the hospital has switched off, for the web server (contract medicuria-staff-signin-v1.yaml, /internal/modules-off).
 *
 * Every signed-in request passes here, so the answer is kept for a few seconds and an older one still serves while the next is fetched. A read that
 * fails takes nothing away and stops no page: the last known answer stays, and before the first one nothing counts as off. The issuer leaves the
 * rights of a switched-off module out of the service tokens; this list only makes the menus, the pages and the kept tokens follow at once.
 */
import catalog from "./app-shell/catalog.json" with {type:"json"};
import {signinChannel} from "./session-renewal.mjs";

/** How long one answer is used, and for how long after that it still serves while the next one is fetched. */
const KEEP_MS=5_000,STALE_MS=60_000;
/** The longest a request waits, and the longest a read may take. */
const WAIT_MS=800,READ_MS=2_000,LOG_MS=60_000;
const MODULE=/^(M[0-9]{2}|PROGRAMMES)$/;
/** Never off, whatever an answer says: without these nobody could sign in, find a patient or switch a module on again. */
const ALWAYS_ON=new Set(["M01","M29","M30","M32","M33","M34","M40"]);
const NOTHING=Object.freeze({version:null,off:Object.freeze([])});
const STATE=Symbol.for("medicuria.modulesOff");
/** Shared by the pages and the proxies of this web server, which are separate bundles. */
const memory=()=>globalThis[STATE]??=newMemory();
/** known: the last answer. fresh: until when it is used without asking. usable: until when it serves while asking. */
export const newMemory=()=>({known:NOTHING,fresh:0,usable:0,silent:false,asking:null,told:-Infinity});

/** The list as sent, or null for any other shape: half a list is never used. */
function readList(body){
 if(!body||!Number.isSafeInteger(body.version)||body.version<0||!Array.isArray(body.off)||!body.off.every(id=>typeof id==="string"&&MODULE.test(id)))return null;
 return Object.freeze({version:body.version,off:Object.freeze(body.off.filter(id=>!ALWAYS_ON.has(id)))});
}
/** Starts one read. Requests that arrive meanwhile share it; its answer is dropped when a newer read was started after a switch. */
function ask(state,channel,{fetcher,now,log}){
 const mine={answer:null};
 state.asking=mine;
 mine.answer=(async()=>{
  let found=null,why="";
  try{
   const res=await fetcher(channel.url+"/internal/modules-off",{headers:{Authorization:"Bearer "+channel.secret,Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(READ_MS)});
   found=res.status===200?readList(await res.json()):null;
   why=res.status===200?"its answer was not understood":"it answered "+res.status;
  }catch(e){why="no answer ("+(e?.cause?.code??e?.code??e?.name??"error")+")";}
  if(state.asking!==mine)return;
  state.asking=null;state.fresh=now()+KEEP_MS;state.silent=!found;
  if(found){state.known=found;state.usable=state.fresh+STALE_MS;return;}
  if(now()-state.told<LOG_MS)return;
  state.told=now();log("medicuria: the list of switched-off modules could not be read from the sign-in service, the last known one stays: "+why);
 })();
 return mine;
}
/** Waits for a read, but never longer than a page may. A read that is too slow counts as silent, so the requests after it do not wait too. */
async function waitFor(state,mine,wait){
 let timer;
 await Promise.race([mine.answer,new Promise(done=>{timer=setTimeout(()=>{if(state.asking===mine)state.silent=true;done();},wait);})]);
 clearTimeout(timer);
}

/**
 * The list in force. Asks at most once every few seconds, whatever the number of requests, and waits only for a first answer or after a long pause.
 * @returns {Promise<{version:number|null,off:readonly string[]}>} version null: never read
 */
export async function modulesOff({env=process.env,fetcher=(url,init)=>fetch(url,init),now=Date.now,wait=WAIT_MS,log=line=>console.warn(line),state=memory()}={}){
 if(state.fresh>now())return state.known;
 // A web server without a sign-in service has no switches.
 if(!env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL)return NOTHING;
 let mine=state.asking;
 if(!mine){
  const channel=signinChannel(env);
  if(!channel)return state.known;
  mine=ask(state,channel,{fetcher,now,log});
 }
 if(!state.silent&&state.usable<=now())await waitFor(state,mine,wait);
 return state.known;
}
/** After a switch made through this web server: the next page already follows it. listVersion is what the sign-in service said, kept if the read fails. */
export async function modulesSwitched(listVersion,options={}){
 const state=options.state??memory();
 if(Number.isSafeInteger(listVersion)&&listVersion>=0)state.known=Object.freeze({...state.known,version:listVersion});
 // A read from before the switch may still be under way: its answer is not used.
 state.asking=null;state.fresh=0;state.usable=0;state.silent=false;
 return modulesOff({...options,state});
}
/** The version a service token is asked for and kept under. Null while nothing was ever switched, so tokens are kept as they were before. */
export async function modulesVersion(options){
 const {version}=await modulesOff(options);
 return version||null;
}

const SERVICES=new Map([...catalog.groups.flatMap(g=>g.modules).map(m=>[m.id,m.service]),["PROGRAMMES","programmes"]]);
/** Whether a switched-off module runs in this service: only then can the switches explain that a person has no right left there. */
export const serviceTouched=(service,off)=>off.some(id=>SERVICES.get(id)===service);

export {modulesOfPage,switchedOffModule} from "./app-shell/module-pages.mjs";
