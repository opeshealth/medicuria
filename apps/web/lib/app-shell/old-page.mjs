/**
 * A page left open while Medicuria was updated asks for program files that are no longer there. "Try again" cannot help; loading the page afresh does.
 */
const STORE="medicuria.freshPage";
/** Software timing: a second failure within this time is not an old page, so the person sees the message instead of a page that loads for ever. */
const ONCE_MS=60_000;
/** True for the errors browsers give when a program or style file of the page could not be loaded. */
export function isOldPage(error){
 return error?.name==="ChunkLoadError"||/loading (css )?chunk|dynamically imported module|importing a module script failed/i.test(String(error?.message??""));
}
/** May the page be loaded afresh by itself now? At most once a minute, and never where that cannot be remembered. */
export function mayLoadAfresh(store,now){
 try{
  const last=Number(store?.getItem(STORE)??0);
  if(!store||now-last<ONCE_MS)return false;
  store.setItem(STORE,String(now));return true;
 }catch{return false;}
}
