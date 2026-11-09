/** Double-submit CSRF check shared by the state-changing clinical BFF routes: exactly one session CSRF cookie, and a header equal to it. */
import {timingSafeEqual} from "node:crypto";
const COOKIE="__Host-synq_ops_csrf";
export function csrfMatches(request){
 const cookies=(request.headers.get("cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+"="));
 const header=request.headers.get("x-synq-ops-csrf");
 if(cookies.length!==1||!header||header.length<32)return false;
 const a=Buffer.from(cookies[0].slice(COOKIE.length+1)),b=Buffer.from(header);
 return a.length===b.length&&timingSafeEqual(a,b);
}
