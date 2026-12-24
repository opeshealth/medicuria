/**
 * Keeps the sign-in of a person who works, in the browser: when to ask the server for the next short session, and what to say when it ends.
 * It decides nothing about access. The server and the sign-in issuer check the account at every renewal (lib/session-renewal.mjs).
 */
/** How often an open page looks whether a renewal is due. */
export const LOOK_MS=30_000;
/** Shortest time between two requests of one page. */
export const PAUSE_MS=60_000;
/** The server renews a session with this many seconds left or fewer (KEEP_SECONDS there). */
export const RENEW_AT_SECONDS=600;
/** From this many seconds before the end the person is told to save. */
export const WARN_SECONDS=600,WARN_UNRENEWED_SECONDS=240;
/** Without the hospital's own idle time (no screen lock here) a session is kept only for somebody who used the page this recently. */
export const USED_WITHIN_MINUTES=5;

/**
 * One request at a time for everything that changes the session cookies, over all tabs of this browser. Without it the answer of a renewal could
 * arrive after a lock or a sign-out in another tab and bring the session back.
 */
export function oneAtATime(work,locks=globalThis.navigator?.locks){
 return typeof locks?.request==="function"?locks.request("medicuria-session",work):Promise.resolve().then(work);
}
/** When to ask again after an answer. */
export function nextLook(now,answer){
 return now+(answer?.state==="active"&&Number.isFinite(answer.expiresIn)?Math.max(PAUSE_MS,(answer.expiresIn-RENEW_AT_SECONDS)*1000):PAUSE_MS);
}
/** What the page shows: nothing, "ended", or the minutes left. reload when the browser now carries another person's session. */
export function sessionNotice(answer,person){
 if(!answer)return {show:"none"};
 if(answer.state==="ended")return {show:"ended"};
 if(person&&answer.person&&answer.person!==person)return {show:"reload"};
 const left=[];
 if(Number.isFinite(answer.endsIn)&&answer.endsIn<=WARN_SECONDS)left.push(answer.endsIn);
 if(answer.state==="waiting"&&Number.isFinite(answer.expiresIn)&&answer.expiresIn<=WARN_UNRENEWED_SECONDS)left.push(answer.expiresIn);
 return left.length?{show:"soon",minutes:Math.max(1,Math.ceil(Math.min(...left)/60))}:{show:"none"};
}
/**
 * One page's keeper. ask() sends the request and gives the server's answer, or null when none came. inUse() is true while the person uses the
 * screen or the screen is locked. look() asks only when a renewal is due and the session is in use; look(true) asks at once.
 * A screen that is not used is not kept signed in, but its end is counted down and said: it never ends without a word. Once it has ended,
 * look(true) asks although nobody touched the page yet: the person comes back from signing in again in the other tab.
 */
export function createKeeper({ask,inUse,show,now=Date.now}){
 let due=0,busy=false,last=null,lastAt=0;
 return {
  async look(atOnce=false){
   if(busy||(!atOnce&&now()<due))return;
   if(!inUse()&&!(atOnce&&last?.state==="ended")){
    if(!last||last.state==="ended")return;
    const left=(last.expiresIn??0)-(now()-lastAt)/1000;
    if(left<=0){last={state:"ended"};show(last);}
    else if(left<=WARN_UNRENEWED_SECONDS)show({...last,state:"waiting",expiresIn:left,endsIn:null});
    return;
   }
   busy=true;
   try{
    const answer=await ask();
    // No answer (network, server): the running session is unchanged, so its time goes on from the last answer.
    if(answer){last=answer;lastAt=now();}
    due=nextLook(now(),answer);
    if(last&&!answer){
     const gone=(now()-lastAt)/1000,left=Math.max(0,(last.expiresIn??0)-gone);
     show(last.state==="ended"||left<=0?{state:"ended"}:{...last,state:"waiting",expiresIn:left,endsIn:Number.isFinite(last.endsIn)?Math.max(0,last.endsIn-gone):null});
    }else if(answer)show(answer);
   }finally{busy=false;}
  }
 };
}
