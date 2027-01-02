/**
 * Tells our own web server that a page failed: the class of the error, its stack trace and the address without its query. The server keeps only the
 * kind, the place and the address as a template (error-report.mjs). Loaded on every page, so it is small and has no library behind it.
 */
const ADDRESS="/api/health/browser-error",MOST_A_PAGE=5;
const told=new Set();
/** Browsers report these for things that are no fault of a page: a request the page itself gave up, a page from before an update, no network. */
const NO_FAULT=/^(AbortError|TimeoutError|ChunkLoadError)$|failed to fetch|load failed|networkerror|dynamically imported module|module script failed/i;

export function reportBrowserError(error){
  try{
    if(!(error instanceof Error)||error.digest||NO_FAULT.test(error.name)||NO_FAULT.test(error.message))return false;
    // The first line of a stack is the message, which can quote what was typed: only the lines that name a place go.
    const stack=String(error.stack??"").split("\n").filter((l)=>/^\s*at\s|@.*:\d+/.test(l)&&!l.includes(error.message||"\n")).slice(0,8).join("\n").slice(0,1500);
    const key=error.name+stack;
    if(told.has(key)||told.size>=MOST_A_PAGE)return false;
    told.add(key);
    return navigator.sendBeacon(ADDRESS,JSON.stringify({name:error.name,stack,path:location.pathname}));
  }catch{return false;}
}
export function installBrowserErrors(){
  addEventListener("error",(e)=>{reportBrowserError(e.error);});
  addEventListener("unhandledrejection",(e)=>{reportBrowserError(e.reason);});
}
