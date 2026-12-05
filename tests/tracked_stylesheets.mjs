/* Browser fixtures inject apps/web/app/globals.css into a synthetic origin. Chrome then requests each stylesheet it imports.
 * Serve those requests from the tracked shared package. A missing file stays a 404, which stops the fixture. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import path from "node:path";
const SHARED=/^\/packages\/ux-core\/src\/[a-z0-9-]+\.css$/;
export async function trackedStylesheets(root,page){
 const globals=await readFile(path.join(root,"apps/web/app/globals.css"),"utf8");
 const imported=[...globals.matchAll(/@import\s+(?:url\()?["']([^"']+)["']/g)].map(match=>path.posix.join("/apps/web/app",match[1])).filter(name=>SHARED.test(name));
 const responses=[];
 page.on("response",response=>{
  const pathname=new URL(response.url()).pathname;
  if(pathname.endsWith(".css"))responses.push({pathname,status:response.status(),contentType:response.headers()["content-type"]});
 });
 return {
  async serve(route,url){
   if(/^\/fonts\/inter\/InterVariable(?:-Italic)?\.woff2$/.test(url.pathname)){
    const body=await readFile(path.join(root,"apps/web/public",url.pathname));
    await route.fulfill({status:200,contentType:"font/woff2",body});return true;
   }
   if(!SHARED.test(url.pathname))return false;
   const body=await readFile(path.join(root,url.pathname)).catch(()=>null);
   if(!body)return false;
   await route.fulfill({status:200,contentType:"text/css",body});
   return true;
  },
  /** Every shared stylesheet the application imports was requested, and each one arrived as real CSS. */
  verify(){
   for(const name of imported)assert.ok(responses.some(item=>item.pathname===name),name+" was not requested");
   for(const item of responses)assert.deepEqual([item.status,item.contentType],[200,"text/css"],item.pathname);
  }
 };
}
