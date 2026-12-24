/**
 * Random version-4 UUIDs for command and idempotency keys (audit SY-01).
 * crypto.randomUUID exists only in secure contexts (HTTPS or localhost); a staff device on the local network over plain http lacks it.
 * Then the id is built from crypto.getRandomValues, which every browser offers in any context. There is never a fixed fallback value:
 * a shared constant would make the server treat different orders as one replayed command. With no random source at all this throws,
 * so the action fails visibly instead of sending a guessable key.
 */
type RandomSource={randomUUID?:()=>string;getRandomValues?:<T extends ArrayBufferView>(array:T)=>T};

export function uuidV4(source:RandomSource|undefined=globalThis.crypto as RandomSource|undefined):string{
 if(source&&typeof source.randomUUID==="function")return source.randomUUID();
 if(!source||typeof source.getRandomValues!=="function")throw new Error("no_secure_random_source");
 const b=source.getRandomValues(new Uint8Array(16));
 b[6]=(b[6]&0x0f)|0x40; // version 4
 b[8]=(b[8]&0x3f)|0x80; // RFC 9562 variant
 const h=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
}

/**
 * One command id per user intent (audit SY-01/SY-04). The same intent (for example route + inputs) gets the same id until a definite answer:
 * a retry after a lost or 5xx answer reuses it, so the service can never act twice; success or a refusal (status 1-499) settles it, and the
 * next intent — or the same form with changed inputs, which is a different intent — gets a new id.
 */
export function intentIds(make:()=>string=()=>uuidV4()){
 const ids=new Map<string,string>();
 return {
  id(intent:string):string{let v=ids.get(intent);if(!v){v=make();ids.set(intent,v);}return v;},
  settle(intent:string,status:number):void{if(status>0&&status<500&&status!==401)ids.delete(intent);},
  forget(intent:string):void{ids.delete(intent);},
 };
}

/**
 * One whole command per user intent, for a body that holds a time (or another value) taken at the press. A retry must repeat the same body with the
 * same id, or the service refuses it as another command. `of` makes the body once and gives it back until a definite answer settles it.
 */
export function keptCommands(){
 const kept=new Map<string,object>();
 return {
  of<T extends object>(intent:string,make:()=>T):T{let v=kept.get(intent) as T|undefined;if(!v){v=make();kept.set(intent,v);}return v;},
  settle(intent:string,status:number):void{if(status>0&&status<500&&status!==401)kept.delete(intent);},
 };
}

/**
 * Per-intent keys for module clients whose caller passes no key (audit SY-12/SY-13). The same method, address and body is one intent:
 * a retry after a lost or 5xx answer sends the same key, and a definite answer settles it, so a later identical request is a new intent.
 */
export const clientIntents=intentIds();
export function requestIntent(method:string,route:string,body:unknown):string{return method+" "+route+" "+JSON.stringify(body??null);}
