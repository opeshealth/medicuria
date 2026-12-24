/**
 * Speed alarm (M40). Every call the web BFF makes to a backend service is timed and kept in a small rolling window in this process,
 * labelled by route template only (method and path with every identifier replaced by ":id"; no query string), so no patient identifier
 * is ever kept. Administrators read p50/p95/p99 per route and overall for the last 5 and 60 minutes through /api/reliability/speed.
 * When p95 over the last 5 minutes passes the facility's threshold (reliability setting speed_alarm_p95_ms, default 1000 ms) an M37
 * message is sent, at most once per speed_alarm_repeat_minutes (default 30). Nothing leaves this process otherwise; no external monitoring.
 */
const MINUTE=60_000;
const KEEP_MINUTES=60;
const MAX_ROUTES=300;
const MAX_SAMPLES_PER_BUCKET=2000;
export const DEFAULTS=Object.freeze({p95Ms:1000,repeatMinutes:30,minSamples:20});

/** Route template: identifiers (anything with a digit, long tokens, e-mail-like or encoded text) become ":id". */
export function routeTemplate(method,rawUrl){
  let path;
  try{path=new URL(String(rawUrl),"http://x").pathname;}catch{return null;}
  // API segments are lower-case words (kebab or snake case), versions (v1) and module codes (M37). Anything else, including a capitalised
  // word that could be a name, is treated as an identifier.
  const parts=path.split("/").filter(Boolean).slice(0,10).map((s)=>
    s.length<=32&&(/^[a-z][a-z_-]*$/.test(s)||/^v[0-9]{1,2}$/.test(s)||/^M[0-9]{2,3}$/.test(s))?s:":id");
  return String(method||"GET").toUpperCase()+" /"+parts.join("/");
}

export function percentile(sorted,p){
  if(!sorted.length)return null;
  const i=Math.min(sorted.length-1,Math.max(0,Math.ceil(p/100*sorted.length)-1));
  return sorted[i];
}
function summary(values){
  const s=[...values].sort((a,b)=>a-b);
  return {count:s.length,p50:percentile(s,50),p95:percentile(s,95),p99:percentile(s,99),max:s.length?s[s.length-1]:null};
}

/**
 * Collects answer times and warns when they are too slow. After a warning, also one that could not be sent, it stays silent until the
 * repeat time has passed.
 */
export function createSpeedAlarm({now=()=>Date.now(),notify=async()=>false,log=(m)=>console.warn(m)}={}){
  /** minute -> Map(route -> number[]) */
  const buckets=new Map();
  const routes=new Set();
  let settings={...DEFAULTS};
  let lastAlertAt=0,lastCheckAt=0,lastAlert=null;
  function prune(t){const oldest=Math.floor(t/MINUTE)-KEEP_MINUTES;for(const k of buckets.keys())if(k<=oldest)buckets.delete(k);}
  function record(route,ms){
    if(!route||!Number.isFinite(ms)||ms<0)return;
    if(!routes.has(route)){if(routes.size>=MAX_ROUTES)route="OTHER";else routes.add(route);}
    const t=now(),minute=Math.floor(t/MINUTE);
    let b=buckets.get(minute);
    if(!b){b=new Map();buckets.set(minute,b);prune(t);}
    let list=b.get(route);
    if(!list){list=[];b.set(route,list);}
    if(list.length<MAX_SAMPLES_PER_BUCKET)list.push(Math.round(ms));
    if(t-lastCheckAt>=15_000){lastCheckAt=t;void check();}
  }
  function window(minutes){
    const from=Math.floor(now()/MINUTE)-minutes+1;
    const per=new Map();const all=[];
    for(const [m,b] of buckets){if(m<from)continue;for(const [r,l] of b){let x=per.get(r);if(!x){x=[];per.set(r,x);}for(const v of l){x.push(v);all.push(v);}}}
    const byRoute=[...per].map(([route,v])=>({route,...summary(v)})).sort((a,b)=>(b.p95??0)-(a.p95??0));
    return {minutes,overall:summary(all),routes:byRoute};
  }
  async function check(){
    const w=window(5).overall;
    if(w.count<settings.minSamples||w.p95==null||w.p95<=settings.p95Ms)return false;
    const t=now();
    if(lastAlertAt&&t-lastAlertAt<settings.repeatMinutes*MINUTE)return false;
    lastAlertAt=t;
    const slowest=window(5).routes.slice(0,3).map((r)=>r.route+" p95 "+r.p95+" ms").join("; ");
    const title="Medicuria is slow: p95 "+w.p95+" ms over 5 minutes (limit "+settings.p95Ms+" ms). Slowest: "+slowest;
    lastAlert={at:new Date(t).toISOString(),p95:w.p95,limit:settings.p95Ms,sent:false};
    log("medicuria.speed_alarm "+JSON.stringify({p95:w.p95,limit:settings.p95Ms,count:w.count,slowest}));
    try{lastAlert.sent=Boolean(await notify({title,windowStart:Math.floor(t/MINUTE)}));}catch{lastAlert.sent=false;}
    return true;
  }
  function applySettings(list){
    if(!Array.isArray(list))return;
    const pick=(k)=>{const s=list.find((x)=>x&&x.key===k);const v=Number(s?.value);return Number.isFinite(v)&&v>0?v:undefined;};
    settings={...settings,p95Ms:pick("speed_alarm_p95_ms")??settings.p95Ms,repeatMinutes:pick("speed_alarm_repeat_minutes")??settings.repeatMinutes};
  }
  function report(){
    return {generatedAt:new Date(now()).toISOString(),threshold:{p95Ms:settings.p95Ms,repeatMinutes:settings.repeatMinutes,minSamples:settings.minSamples},
      alarm:window(5).overall.count>=settings.minSamples&&(window(5).overall.p95??0)>settings.p95Ms,lastAlert,last5:window(5),last60:window(60)};
  }
  return {record,window,check,applySettings,report};
}

/** M37 sender, configured like reliability-core's backup notices. Unconfigured: returns false and the alarm stays in the log and on the endpoint. */
export function m37Notifier(env,baseFetch){
  const need=["ORIGIN","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","AUDIENCE","RECIPIENT","FACILITY_ID"];
  const v=Object.fromEntries(need.map((k)=>[k,(env["MEDICURIA_SPEED_ALARM_NOTIFY_"+k]||"").trim()]));
  if(need.some((k)=>!v[k]))return async()=>false;
  let held=null;
  async function token(){
    if(held&&Date.now()<held.renewAt)return held.token;
    const {readFile}=await import("node:fs/promises");
    const secret=(await readFile(v.CLIENT_SECRET_FILE,"utf8")).trim();
    const basic=Buffer.from(encodeURIComponent(v.CLIENT_ID)+":"+encodeURIComponent(secret)).toString("base64");
    const r=await baseFetch(v.TOKEN_ENDPOINT,{method:"POST",headers:{Authorization:"Basic "+basic,Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},
      body:"grant_type=client_credentials&audience="+encodeURIComponent(v.AUDIENCE)+"&medicuria_facility="+encodeURIComponent(v.FACILITY_ID),redirect:"error",signal:AbortSignal.timeout(4000)});
    if(r.status!==200)throw new Error("token refused");
    const b=await r.json();const life=Number(b.expires_in);
    if(!b.access_token||!(life>60&&life<=900))throw new Error("unusable token");
    held={token:b.access_token,renewAt:Date.now()+(life-60)*1000};
    return held.token;
  }
  return async({title,windowStart})=>{
    // Same window, same command id: a retry never makes a second message.
    const {createHash}=await import("node:crypto");
    const h=createHash("sha256").update("speed-alarm|"+v.FACILITY_ID+"|"+windowStart).digest("hex");
    const commandId=h.slice(0,8)+"-"+h.slice(8,12)+"-5"+h.slice(13,16)+"-8"+h.slice(17,20)+"-"+h.slice(20,32);
    const r=await baseFetch(new URL("/api/v1/operations/M37/items",v.ORIGIN),{method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
      headers:{Authorization:"Bearer "+await token(),Accept:"application/json","Content-Type":"application/json"},
      body:JSON.stringify({recordType:"MESSAGE",commandId,fields:{title:title.slice(0,240),recipientRef:v.RECIPIENT,templateRef:"M40_SPEED_ALARM",channel:"internal",severity:"critical",escalationRef:"speed-alarm:"+windowStart}})});
    if(r.status===401)held=null;
    return r.status===201||r.status===409;
  };
}

/** Process-wide alarm and the timing fetch wrapper (Node runtime only). */
export function speedAlarm(){return globalThis.__medicuriaSpeedAlarm??null;}
/** Measures every backend call of this server by wrapping fetch, once per process. MEDICURIA_SPEED_ALARM_ENABLED=false leaves it out. */
export function installSpeedAlarm(env=process.env){
  const g=globalThis;
  if(g.__medicuriaSpeedAlarm)return g.__medicuriaSpeedAlarm;
  if(env.MEDICURIA_SPEED_ALARM_ENABLED==="false")return null;
  const base=g.fetch.bind(g);
  const alarm=createSpeedAlarm({notify:m37Notifier(env,base)});
  g.__medicuriaSpeedAlarm=alarm;
  g.fetch=async function timedFetch(input,init){
    const started=performance.now();
    const method=init?.method??(typeof input==="object"&&input&&"method" in input?input.method:"GET");
    const url=typeof input==="string"||input instanceof URL?String(input):input?.url;
    try{return await base(input,init);}
    finally{
      // Only calls to backend APIs; the alarm's own M37 and token calls use the base fetch and are not counted.
      if(url&&/\/api\//.test(url))alarm.record(routeTemplate(method,url),performance.now()-started);
    }
  };
  return alarm;
}
