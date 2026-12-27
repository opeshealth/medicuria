/**
 * The hospital's screen lock for the staff phone app (settings m33.screenLock.idleMinutes and unlockTries), so a phone never stays open longer, and never
 * allows more wrong PINs, than the hospital says. The phone sends the token it already has for the mobile gateway; the staff sign-in service gives the setting
 * (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/screen-lock-settings). Nothing about a person is read or answered.
 */
const bearerShape=/^Bearer ([A-Za-z0-9_.~-]{16,16000})$/;
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});

/** verify(token) -> claims or null, as in mobile-gateway.mjs. channel() -> {url, secret} of the sign-in service, or null. */
export function createMobileScreenLock({verify,channel,fetcher=fetch}){
 return async function handle(request){
  const match=bearerShape.exec(request.headers.get("authorization")??"");
  if(!match)return json(401,{error:"identity_denied"});
  let claims;
  // The keys could not be read: said as such, because the phone signs a person out on a 401.
  try{claims=await verify(match[1]);}catch{return json(503,{error:"screen_lock_unavailable"});}
  if(!claims)return json(401,{error:"identity_denied"});
  const to=channel();
  if(!to)return json(503,{error:"screen_lock_unavailable"});
  try{
   const res=await fetcher(to.url+"/internal/screen-lock-settings",{headers:{Authorization:"Bearer "+to.secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
   const {idleMinutes,unlockTries}=res.ok?(await res.json())??{}:{};
   return [idleMinutes,unlockTries].every(n=>Number.isInteger(n)&&n>=1)?json(200,{idleMinutes,unlockTries}):json(503,{error:"screen_lock_unavailable"});
  }catch{return json(503,{error:"screen_lock_unavailable"});}
 };
}
