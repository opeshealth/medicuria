/**
 * Failures of the web server and of the pages in the browser. Each becomes one line in the log of this server, "medicuria.error {...}"; the watcher on
 * the host (deploy/synthetic/error-watch.sh) counts them and shows them to the IT administrator. Nothing is sent from here, so a receiver that is
 * down cannot slow or break a request.
 * A line holds the kind of error, the file and line in the program and the address as a template. Never the message, the query, a body, a header, a
 * cookie, a name or an IP address: a message can quote what somebody typed.
 */
import {routeTemplate} from "./speed-alarm.mjs";

/** More lines than this in one minute say nothing new and would fill the log. */
const LINES_A_MINUTE=60;

/** The class of the error, when it looks like one; anything else is "Error". */
export function errorType(name){return typeof name==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,55}$/.test(name)&&/(Error|Exception)$/.test(name)?name:"Error";}
/** File, line and column of the first place in a stack trace that names a program file; no folder, no address. */
export function errorPlace(stack){
  if(typeof stack!=="string")return null;
  for(const line of stack.slice(0,8000).split("\n")){
    // Chrome and Node write "   at name (file:1:2)", Firefox and Safari "name@file:1:2". The first line can be the message.
    if(!/^\s*at\s|@/.test(line))continue;
    const m=/([A-Za-z0-9_.~-]{1,80}\.(?:m?js|cjs|tsx?)):(\d{1,7})(?::(\d{1,7}))?\)?\s*$/.exec(line);
    if(m)return m[1]+":"+m[2]+(m[3]?":"+m[3]:"");
  }
  return null;
}
/** Next.js already gives a template ("/workforce/patients/[id]"); an address of the browser is made into one. */
function route(where,value){
  if(typeof value!=="string"||!value.startsWith("/"))return null;
  if(where==="server"&&/^\/[A-Za-z_()[\].\/-]*$/.test(value)&&value.length<=160)return value;
  return routeTemplate("GET",value)?.slice(4)??null;
}
/** What is kept of one failure. */
export function errorRecord({where,name,stack,path}){
  const out={where:where==="browser"?"browser":"server",type:errorType(name)};
  const r=route(out.where,path),at=errorPlace(stack);
  if(r)out.route=r;
  if(at)out.at=at;
  return out;
}
export function createErrorLog({now=()=>Date.now(),write=(line)=>console.error(line)}={}){
  const minute={server:{at:-1,lines:0},browser:{at:-1,lines:0}};
  return (input)=>{
    // Counted apart: a browser that fails again and again must not hide a failure of the server.
    try{
      const record=errorRecord(input),m=minute[record.where],t=Math.floor(now()/60_000);
      if(m.at!==t){m.at=t;m.lines=0;}
      if(++m.lines>LINES_A_MINUTE)return false;
      write("medicuria.error "+JSON.stringify(record));return true;
    }catch{return false;}
  };
}
export const logError=createErrorLog();
