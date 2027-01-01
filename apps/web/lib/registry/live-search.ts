/**
 * Search while typing, for every box where staff look up a patient: the search goes out after a short pause in the typing, the search before it
 * is cancelled, and an answer that comes back late, for earlier words, is dropped and never shown under the words now in the box.
 * No timer, no request and no state of its own beyond that: the page gives the question to ask and takes the answer.
 */
export const LIVE_SEARCH_WAIT_MS=250;
export type LiveSearch<Q>={
 /** New words: null when they are too short to search (nothing is asked, any search under way is cancelled). wait 0 asks at once (Enter, the Search button). */
 type(query:Q|null,wait?:number):void;
 /** Stops the pause and drops any answer still on its way (the box was emptied, a patient was chosen, the page closed). */
 cancel():void;
};
type Clock={set:(run:()=>void,ms:number)=>unknown;clear:(timer:unknown)=>void};
const wallClock:Clock={set:(run,ms)=>setTimeout(run,ms),clear:timer=>clearTimeout(timer as ReturnType<typeof setTimeout>)};
export function liveSearch<Q,A>(ask:(query:Q,signal:AbortSignal)=>Promise<A>,on:{
 /** True from the first letter that can be searched until the answer for the latest words is in. */
 searching:(busy:boolean)=>void;
 /** The answer for the words now in the box, never for earlier ones. */
 answer:(answer:A,query:Q)=>void;
 /** The read itself failed (network). Not called for a cancelled search. */
 failed?:(query:Q)=>void;
},wait:number=LIVE_SEARCH_WAIT_MS,clock:Clock=wallClock):LiveSearch<Q>{
 let timer:unknown=null,run=0,under:AbortController|null=null;
 const stop=()=>{if(timer!==null){clock.clear(timer);timer=null;}under?.abort();under=null;run++;};
 return {
  type(query,pause=wait){
   stop();
   if(query===null){on.searching(false);return;}
   const mine=run;
   on.searching(true);
   timer=clock.set(()=>{
    timer=null;
    const controller=new AbortController();under=controller;
    void ask(query,controller.signal).then(
     answer=>{if(mine!==run)return;under=null;on.searching(false);on.answer(answer,query);},
     ()=>{if(mine!==run)return;under=null;on.searching(false);on.failed?.(query);});
   },Math.max(0,pause));
  },
  cancel(){stop();on.searching(false);}
 };
}
