/**
 * A save that was sent and whose answer never came back. The proxies stop waiting after some seconds, but the service goes on and may well have saved,
 * so no page may then say "Not saved". Two things follow, for every client that uses this file:
 *  - the refusal gets a code of its own, <service>_answer_lost, and the page says that it is not known yet (lib/clinical/server-message.ts);
 *  - pressing again repeats the very same command, with the same command id, so the service answers what it did the first time.
 */
/** Said by a proxy after the command was sent (_unavailable, _upstream_unavailable, _protocol_error, response_too_large), or by the browser client itself. */
const NO_USABLE_ANSWER=/^(?:response_too_large|invalid_response)$|_(?:upstream_unavailable|protocol_error)$/;
/** POST calls that only ask something: a search keeps its own code, because nothing could have been saved. */
const ASKS_ONLY=/(?:^|\/)(?:search|find|preview)$/;
export const LOST_CODE=/(?:^|_)answer_lost$/;
export const isWrite=(method:string,route:string)=>method!=="GET"&&!ASKS_ONLY.test(route.split("?")[0]);

/** The code to give the page. `service` is the name the proxy uses in its own codes (lab, beds, operations). Any other refusal keeps its code. */
export function answerCode(service:string,method:string,route:string,code:string):string{
 return isWrite(method,route)&&(code===service+"_unavailable"||NO_USABLE_ANSWER.test(code))?service+"_answer_lost":code;
}

type Json=Record<string,unknown>;
export type Command={body:unknown;key:string};
// Software timing, not a hospital choice: after this the same words are a new act (the same reading taken again later), not a repeat of the lost one.
const REPEAT_MS=15*60_000;
const lost=new Map<string,Command&{until:number}>();
const intentOf=(service:string,method:string,route:string,body:unknown)=>{
 const {commandId:_id,...rest}=(body&&typeof body==="object"&&!Array.isArray(body)?body:{body}) as Json;
 // The session's form token is part of it: another person at this computer never repeats the command of the one before.
 const session=typeof document==="undefined"?"":document.cookie?.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="))??"";
 return session+" "+method+" "+service+"/"+route+" "+JSON.stringify(rest);
};
/**
 * One command to send. When the answer to the same command (same address, same inputs) was lost, the lost one is given back with its own id, also when
 * the form made a new id for this press. `settle` is told the outcome: only a lost answer is remembered, in memory, never in browser storage.
 */
export function sameCommand(service:string,method:string,route:string,body:unknown,key:string,now:()=>number=Date.now){
 const intent=intentOf(service,method,route,body),kept=lost.get(intent);
 const command:Command=kept&&kept.until>now()?{body:kept.body,key:kept.key}:{body,key};
 return {command,settle(code:string|null){
  if(code!==null&&LOST_CODE.test(code))lost.set(intent,{...command,until:now()+REPEAT_MS});else if(code!=="offline"&&code!=="unauthenticated"&&code!=="identity_denied")lost.delete(intent);
 }};
}
