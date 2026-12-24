/**
 * A visit list comes in pages ordered by a random visit number, so its first page alone hides visits at random.
 * Every page is read; if one cannot be read the whole read fails, because a shorter list would look complete.
 */
const PAGED=/^\/api\/beds\/proxy\/encounter-worklist-(?:mine|my-stays)$/;
export const MAX_PAGES=40;
export const isPagedWorklist=url=>PAGED.test(url);
/** @param {string} url @param {(url:string)=>Promise<{status:number,body:unknown}>} read */
export async function readWorklistPages(url,read){
 const first=await read(url);
 if(!PAGED.test(url)||first.status!==200)return first;
 const items=[],seen=new Set();let page=first;
 for(let n=1;;n++){
  const b=page.body;
  if(page.status!==200)return page;
  if(!b||typeof b!=="object"||!Array.isArray(b.items))return n===1?first:{status:502,body:null};
  items.push(...b.items);
  const next=typeof b.nextAfter==="string"?b.nextAfter:null;
  if(!next)return {status:200,body:{...first.body,items,nextAfter:null}};
  if(seen.has(next)||n>=MAX_PAGES)return {status:502,body:null};
  seen.add(next);
  page=await read(url+"/"+next);
 }
}
