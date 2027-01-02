/**
 * Takes the failure of a page (lib/browser-errors.mjs) and writes what may be kept of it into the log. Open without signing in, because the sign-in page
 * can fail too: it reads nothing, answers nothing, takes only our own pages, little text, and few lines a minute.
 */
import {logError} from "../../../../lib/error-report.mjs";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const MOST_BYTES=4096;

export async function POST(request:Request):Promise<Response>{
 const done=()=>new Response(null,{status:204,headers:{"Cache-Control":"no-store"}});
 if(request.headers.get("sec-fetch-site")!=="same-origin"||!(Number(request.headers.get("content-length"))<=MOST_BYTES))return done();
 try{
  const text=await request.text();
  if(text.length>MOST_BYTES)return done();
  const said=JSON.parse(text) as {name?:unknown;stack?:unknown;path?:unknown}|null;
  if(said&&typeof said==="object")logError({where:"browser",name:said.name,stack:said.stack,path:said.path});
 }catch{/* not ours: nothing is kept */}
 return done();
}
