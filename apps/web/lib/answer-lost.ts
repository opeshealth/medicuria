/**
 * A save that was sent and whose answer never came back. The proxies stop waiting after some seconds, but the service goes on and may well have saved,
 * so no page may then say "Not saved". Two things follow, for every client that uses this file:
 *  - the refusal gets a code of its own, <service>_answer_lost, and the page says that it is not known yet (lib/clinical/server-message.ts);
 *  - pressing again repeats the very same command, with the same command id, so the service answers what it did the first time.
 */
/** Said by a proxy after the command was sent (_unavailable, _upstream_unavailable, _protocol_error, response_too_large, also with the service's name before
 *  it), by a clinical service whose database did not answer, perhaps at the commit (unavailable), or by the browser client itself. */
const NO_USABLE_ANSWER=/^(?:unavailable|invalid_response)$|(?:^|_)response_too_large$|_(?:upstream_unavailable|protocol_error)$/;
/** POST calls that only ask something: a search keeps its own code, because nothing could have been saved. */
const ASKS_ONLY=/(?:^|\/)(?:search|find|preview)$/;
export const LOST_CODE=/(?:^|_)answer_lost$/;
/** Refusals that come with a 5xx status although nothing was done: a part that is not set up, not connected, not approved or switched off, a database login
 *  that is refused before the first statement, or no token for the service, so that the proxy sent nothing. */
const NOTHING_DONE=/_not_(?:configured|authorized|integrated|approved)$|^(?:db|database)_role_denied$|^service_token_unavailable$/;
/** After a save that failed: is it unknown whether the service saved? Where nothing was done, "Not saved" is true. */
export const mayBeSaved=(r:{status:number;code:string})=>LOST_CODE.test(r.code)||(r.status===0||r.status>=500)&&r.code!=="offline"&&!NOTHING_DONE.test(r.code);
export const isWrite=(method:string,route:string)=>method!=="GET"&&!ASKS_ONLY.test(route.split("?")[0]);

/** The code to give the page. `service` is the name the proxy uses in its own codes (lab, beds, operations). Any other refusal keeps its code. */
export function answerCode(service:string,method:string,route:string,code:string):string{
 return isWrite(method,route)&&(code===service+"_unavailable"||NO_USABLE_ANSWER.test(code))?service+"_answer_lost":code;
}

type Json=Record<string,unknown>;
export type Command={body:unknown;key:string};
// Software timing, not a hospital choice: after this the same words are a new act (the same reading taken again later), not a repeat of the lost one.
const REPEAT_MS=15*60_000;
// A command that holds a typed PIN or password is never kept: its form keeps the command id, and the person types the secret again.
const SECRET=/pin$|password|secret$/i;
const holdsSecret=(body:unknown)=>!!body&&typeof body==="object"&&Object.keys(body).some(k=>SECRET.test(k));
const lost=new Map<string,{command:Command;until:number}>();
// Many forms write the time of the press in the command. Such a time is within these last seconds and has seconds of its own; a time that a person typed has
// none, and stays part of the command. Without this, the second press after a lost answer would carry another time and be recorded as a second act.
const JUST_NOW_MS=30_000,INSTANT=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/,TYPED=/:00(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/;
const withoutPressTime=(now:number)=>(_:string,v:unknown)=>{
 if(typeof v!=="string"||!INSTANT.test(v)||TYPED.test(v))return v;
 const ago=now-Date.parse(v);return ago>=0&&ago<=JUST_NOW_MS?"(time of the press)":v;
};
const intentOf=(service:string,method:string,route:string,body:unknown,plain?:(k:string,v:unknown)=>unknown)=>{
 const {commandId:_id,...rest}=(body&&typeof body==="object"&&!Array.isArray(body)?body:{body}) as Json;
 // The session's form token is part of it: another person at this computer never repeats the command of the one before.
 const session=typeof document==="undefined"?"":document.cookie?.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="))??"";
 return session+" "+method+" "+service+"/"+route+" "+JSON.stringify(rest,plain);
};
/**
 * One command to send. When the answer to the same command (same address, same inputs) was lost, the lost one is given back with its own id, also when
 * the form made a new id for this press, or wrote the time of this press: the time of the first press stays the time of the act. `settle` is told the outcome: only a lost answer is remembered, in memory, never in browser storage.
 */
export function sameCommand(service:string,method:string,route:string,body:unknown,key:string,now:()=>number=Date.now){
 // As it is written, and without the time of the press; the first one wins, so a form that keeps its own first time finds its own command.
 const at=now(),intents=[intentOf(service,method,route,body),intentOf(service,method,route,body,withoutPressTime(at))];
 const kept=intents.map(x=>lost.get(x)).find(x=>x&&x.until>at);
 const command:Command=kept?kept.command:{body,key};
 return {command,settle(code:string|null){
  if(code!==null&&LOST_CODE.test(code)){if(holdsSecret(body))return;const entry={command,until:now()+REPEAT_MS};for(const x of intents)lost.set(x,entry);}
  // Answered: every address under which this command was remembered goes, also the one with the time of the first press.
  else if(code!=="offline"&&code!=="unauthenticated"&&code!=="identity_denied"){for(const [x,e] of lost)if(e.command===command||e.until<=now())lost.delete(x);}
 }};
}

/** `code` is "" when saved, and <service>_answer_lost when it may be saved; `said` is what the service answered beside its refusal. */
export type Saved<T=unknown>={ok:true;status:number;code:"";data:T;said?:undefined}|{ok:false;status:number;code:string;data:null;said?:Json|null};
/** The name a proxy uses in its own codes, from its address. */
const NAMES:Record<string,string>={"billing-and-cashier":"billing","blood-bank":"blood_bank","patient-portal":"portal","dose-administration":"medication","devices-and-gateways":"m36","restricted-records":"restricted_records"};
export const serviceOf=(url:string):string=>{const base=/^\/api\/([a-z-]+)\/proxy\//.exec(url)?.[1]??"clinical";return NAMES[base]??base;};
/**
 * A save for a page that calls its address itself instead of a client of its own. `service` is the name its proxy uses in its codes. The command id goes in
 * the body and in the header, as `key`; a lost answer gives <service>_answer_lost, and the next press repeats the first command.
 */
export async function sendSave<T=unknown>(service:string,url:string,opts:{body:unknown;key:string;method?:"POST"|"PUT";headers?:Record<string,string>;/** Address without a command id header. */noKeyHeader?:boolean;signal?:AbortSignal}):Promise<Saved<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline",data:null};
 const method=opts.method??"POST",{command,settle}=sameCommand(service,method,url,opts.body,opts.key);
 const refused=(status:number,code:string,said?:Json|null):Saved<T>=>{const told=answerCode(service,method,url,code);settle(told);return {ok:false,status,code:told,data:null,said};};
 const token=typeof document==="undefined"?"":document.cookie?.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="))?.slice("__Host-synq_ops_csrf=".length)??"";
 try{
  const r=await fetch(url,{method,credentials:"same-origin",cache:"no-store",redirect:"error",signal:opts.signal,
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":decodeURIComponent(token),...(opts.noKeyHeader?{}:{"Idempotency-Key":command.key}),...opts.headers},body:JSON.stringify(command.body)});
  let data:unknown=null,readable=true;
  if(r.status!==204)try{data=await r.json();}catch{readable=false;}
  if(r.ok&&readable){settle(null);return {ok:true,status:r.status,code:"",data:data as T};}
  const said=data as {code?:unknown;error?:unknown}|null;
  return refused(r.ok?503:r.status,typeof said?.code==="string"?said.code:typeof said?.error==="string"?said.error:r.status>=500||r.ok?service+"_unavailable":"request_failed",said as Json|null);
 }catch{return refused(0,service+"_unavailable");}
}
