/**
 * Sends one stock or buying command per user intent through the operations proxy. The first body of an intent (address and values, without the
 * command id) is kept until a definite answer, so pressing again after a lost or 5xx answer repeats the same id and body, and the service gives
 * back the record it already made. It is kept outside the form on purpose: a form closed and filled in again with the same values is the same retry.
 */
import {call,OperationsError} from "../facility-configuration/api";
import {keptCommands} from "../uuid";
const kept=keptCommands();
/** An answer that could not be read, also behind a success status, leaves open whether the command was done: 0, like no answer. */
const statusOf=(e:unknown)=>e instanceof OperationsError&&e.status>=400?e.status:0;
/** `body` may hold a freshly made commandId: it is used for a new intent and dropped for a retry. A body without one is sent as it is. */
export async function commandOnce<T>(path:string,body:object):Promise<T>{
 const {commandId,...said}=body as {commandId?:unknown};
 if(commandId===undefined)return call<T>(path,{method:"POST",body});
 const intent=path+" "+JSON.stringify(said);
 try{const done=await call<T>(path,{method:"POST",body:kept.of(intent,()=>body)});kept.settle(intent,200);return done;}
 catch(e){kept.settle(intent,statusOf(e));throw e;}
}
