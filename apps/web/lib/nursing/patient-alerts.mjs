/**
 * Every open observation alert of the hospital, page after page (the service gives 50 at a time, oldest first), so that the alert of a patient far
 * down the list is found too. null when any page could not be read or the list does not end: that is never "no alert".
 */
const URL="/api/clinical/observation-governance/alerts?limit=50",PAGES=60;
/** @param {typeof fetch} [fetcher] @returns {Promise<Record<string,unknown>[]|null>} */
export async function readOpenAlerts(fetcher=fetch){
 const all=[];let after="";
 try{
  for(let page=0;page<PAGES;page++){
   const r=await fetcher(URL+(after?"&afterId="+encodeURIComponent(after):""),{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(r.status!==200)return null;
   const body=await r.json();
   if(!Array.isArray(body?.items))return null;
   all.push(...body.items);
   if(!body.nextCursor)return all;
   if(body.nextCursor===after)return null;
   after=body.nextCursor;
  }
 }catch{/* said by the caller */}
 return null;
}
