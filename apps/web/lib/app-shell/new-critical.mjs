/**
 * Which critical alerts arrived while the person was working. The first read of a browser session is the starting point: those are already
 * counted on the bell. An alert nobody acknowledged is called again by the service (last_called_at) and then counts as arrived once more, also when it
 * was read. Only message numbers are kept, per signed-in person, and only for this browser session.
 */
const KEY="mc-critical-seen:",KEEP=200;
/** @param {string|null} scope @param {{getItem(k:string):string|null,setItem(k:string,v:string):void}|null} store */
export function criticalWatch(scope,store){
 const key=KEY+(scope??"");
 let seen=null;
 try{const v=JSON.parse(store?.getItem(key)??"null");if(Array.isArray(v))seen=new Set(v.filter(x=>typeof x==="string"));}catch{/* unreadable: start again */}
 return {
  /** @param {{id:string,severity?:string,acked:boolean,read:boolean,calledAt?:string}[]} items the whole inbox @returns {string[]} ids that are new and critical */
  take(items){
   const open=items.filter(i=>i.severity==="CRITICAL"&&!i.acked&&(!i.read||i.calledAt)).map(i=>({id:i.id,key:i.calledAt?i.id+"@"+i.calledAt:i.id}));
   const known=seen,fresh=known===null?[]:open.filter(i=>!known.has(i.key)).map(i=>i.id);
   seen=new Set([...(seen??[]),...open.map(i=>i.key)].slice(-KEEP));
   try{store?.setItem(key,JSON.stringify([...seen]));}catch{/* storage closed: this page still remembers */}
   return fresh;
  }
 };
}
