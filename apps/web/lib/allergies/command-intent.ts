import {uuidV4} from "../uuid.ts";
/**
 * One command id per user intent (W1-09, W3-08). A retry of the same intent (same key, same inputs) reuses the id, so the service replays the first
 * result instead of acting twice after a timeout or a lost reply. A new id is issued only after the intent succeeded (done) or when its inputs changed.
 * Pure and framework-free so it can be tested with node --test; the screens hold one instance per page view (useRef). Nothing is stored in the browser.
 */
export type CommandIntents={
 /** The command id for this intent: the same while the key and the inputs stay the same and the intent has not succeeded. */
 id(key:string,inputs?:unknown):string;
 /** The intent succeeded: the next submit of this key is a new command. */
 done(key:string):void;
 /** Forget every pending intent (for example when the patient or the unit changes). */
 clear():void;
};
function fingerprint(inputs:unknown):string{
 // Key order must not matter: {a,b} and {b,a} are the same request.
 return JSON.stringify(inputs??null,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,(v as Record<string,unknown>)[k]])):v);
}
export function createCommandIntents(newId:()=>string=()=>uuidV4()):CommandIntents{
 const pending=new Map<string,{fp:string;id:string}>();
 return {
  id(key,inputs){
   const fp=fingerprint(inputs);
   const current=pending.get(key);
   if(current&&current.fp===fp)return current.id;
   const id=newId();
   pending.set(key,{fp,id});
   return id;
  },
  done(key){pending.delete(key);},
  clear(){pending.clear();},
 };
}
