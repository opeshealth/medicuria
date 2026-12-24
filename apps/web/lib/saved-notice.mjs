/**
 * The short message after a step ("Saved", or why it was refused), shared by every staff page.
 * A success stays long enough to be read (WCAG 2.2.1) and then goes; a failure stays until the person closes it or the next
 * message replaces it. Both can be closed. The interface time is the same everywhere, so it is not a hospital setting.
 */
export const SAVED_NOTICE_MS=8000;

const NONE=Object.freeze({text:"",error:false});
/** show(state) receives {text,error}; the timers are given only by tests. */
export function createNotice(show,{later=(f,ms)=>setTimeout(f,ms),cancel=id=>clearTimeout(id)}={}){
 let timer;
 const stop=()=>{if(timer!==undefined)cancel(timer);timer=undefined;};
 const clear=()=>{stop();show(NONE);};
 return {
  say(text){stop();if(!text)return show(NONE);show({text,error:false});timer=later(()=>{timer=undefined;show(NONE);},SAVED_NOTICE_MS);},
  fail(text){stop();show(text?{text,error:true}:NONE);},
  clear,stop,
 };
}
