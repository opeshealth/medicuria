"use client";
/**
 * What signing out would throw away. Signing out empties every open tab of the same sign-in, so the shell asks first when words were typed that
 * may not be saved, here or in another tab. Nothing typed leaves its tab: the tabs tell each other only yes.
 */
const CHANNEL="medicuria-unsaved-text";
/** How long the other tabs have to answer. A tab the browser has put to sleep does not answer; signing out never waits for it. */
const ANSWER_MS=300;
type Field=HTMLInputElement|HTMLTextAreaElement;
/** What stood in a field before the person typed in it. */
const before=new WeakMap<Field,string>();
const typed=new Set<Field>();

/** A field for writing. Not a search, not a PIN; the consultation note saves itself and says through beforeunload when it has not. */
function writing(target:EventTarget|null):Field|null{
 const el=target as Field|null,tag=el?.tagName;
 if(!el||tag!=="TEXTAREA"&&!(tag==="INPUT"&&["text","number","tel","email"].includes(el.type)))return null;
 return el.closest('[role="search"],.cx-search,[data-note-field],[data-screen-lock]')?null:el;
}
export function watchTyping():()=>void{
 const enter=(event:Event)=>{for(const el of typed)if(!el.isConnected)typed.delete(el);const el=writing(event.target);if(el&&!typed.has(el))before.set(el,el.value);};
 const input=(event:Event)=>{const el=writing(event.target);if(!el)return;if(!before.has(el))before.set(el,"");typed.add(el);};
 document.addEventListener("focusin",enter,true);document.addEventListener("input",input,true);
 return()=>{document.removeEventListener("focusin",enter,true);document.removeEventListener("input",input,true);};
}
/** Typed words that still stand in this tab, or a page that would itself ask before it is closed (its own beforeunload question). */
export function hasUnsavedText():boolean{
 if([...typed].some(el=>el.isConnected&&el.value!==before.get(el)))return true;
 const event=new Event("beforeunload",{cancelable:true});
 window.dispatchEvent(event);
 return event.defaultPrevented;
}
/** Answers the question of another tab of the same sign-in. */
export function answerTabs(tag:string|null):()=>void{
 if(!tag||typeof BroadcastChannel!=="function")return()=>{};
 const channel=new BroadcastChannel(CHANNEL);
 channel.onmessage=event=>{if(event.data?.type==="ask"&&event.data.tag===tag&&hasUnsavedText())channel.postMessage({type:"unsaved",id:event.data.id});};
 return()=>channel.close();
}
export function otherTabsUnsaved(tag:string|null):Promise<boolean>{
 if(!tag||typeof BroadcastChannel!=="function")return Promise.resolve(false);
 return new Promise(done=>{
  const channel=new BroadcastChannel(CHANNEL),id=Date.now()+":"+Math.random();
  const end=(found:boolean)=>{window.clearTimeout(timer);channel.close();done(found);};
  const timer=window.setTimeout(()=>end(false),ANSWER_MS);
  channel.onmessage=event=>{if(event.data?.type==="unsaved"&&event.data.id===id)end(true);};
  channel.postMessage({type:"ask",id,tag});
 });
}
/**
 * The page is left for good: signed out, or another person has signed in. No page may ask "Leave site?" any more, because staying would leave
 * the first person's covered page open.
 */
export function leaveForGood(go:()=>void){
 window.addEventListener("beforeunload",event=>event.stopImmediatePropagation(),{capture:true});
 go();
}
