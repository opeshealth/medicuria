/**
 * Runs the real proxy handlers (apps/web/app/api/<proxy>/proxy/.../route.ts) and says whether a browser address gets through.
 * Only the sign-in, the origin/CSRF check and the network are replaced; every allow-list and query check is the shipped code.
 */
import {registerHooks} from "node:module";
import {existsSync,readFileSync,readdirSync,statSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

export const ID="0f8fad5b-d9cb-469f-a165-70867728950e";
const HOLE="\u0002";
const js=code=>"data:text/javascript,"+encodeURIComponent(code);
const STUBS=[
 [/^next\/server$/,js("export class NextRequest{}\nexport class NextResponse extends Response{static json(b,i){return Response.json(b,i);}}")],
 [/\/lib\/service-token$/,js("export async function serviceBearer(){return {ok:true,token:'t'.repeat(120)};}")],
 [/\/lib\/operations-auth$/,js("export const OPS_COOKIE={token:'t',csrf:'c'};export const opsConfig=()=>({apiOrigin:'https://ops.example.test',webOrigin:'https://web.example.test'});export const opsCheckOrigin=()=>true;export const opsCheckCsrf=()=>true;")],
 [/staff-authorization\.mjs$/,js("export const getM28StaffAuthorization=()=>null;")],
 [/synthetic-exchange\.mjs$/,js("export const syntheticAnalyticsExchange=()=>true;")],
];
let hooked=false;
function hook(){
 if(hooked)return;hooked=true;
 registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.startsWith("file:")&&context.parentURL.includes("/apps/web/")){
   for(const [re,url] of STUBS)if(re.test(specifier))return {url,shortCircuit:true};
   if(specifier.startsWith(".")&&!/\.(?:mjs|js|json|ts)$/.test(specifier)){
    const base=resolve(dirname(fileURLToPath(context.parentURL)),specifier);
    for(const ext of [".ts",".mjs"])if(existsSync(base+ext))return next(pathToFileURL(base+ext).href,context);
   }
  }
  return next(specifier,context);
 }});
}
const VERB_BFF={allergies:"lib/allergies/allergy-bff.mjs",medication:"lib/medication/medication-bff.mjs","dose-administration":"lib/dose-administration/dose-administration-bff.mjs"};
/** The errors that mean "this address, or this question, is not on the list" (a bad value answers invalid_... and is not one of them). */
const REFUSED=new Set(["route_denied","invalid_path","not_found","unsupported_filter","invalid_limit","unknown_filter"]);

/** Proxy name -> words of its allow-list, see sampleRoutes. Filled by loadProxies. */
export const words={};
/** Loads every proxy: proxy name -> judge(method,route,query) -> {ok,error,upstream}. */
export async function loadProxies(web){
 hook();
 for(const m of ["M10","M11","M12","M13","M14","M15","M16","M17","M18","M19","M20","M36"]){process.env["MEDICURIA_"+m+"_ENABLED"]="true";process.env["MEDICURIA_"+m+"_AUTHORIZATION_REF"]="TEST-ONLY-REFERENCE";}
 for(const s of ["CLINICAL","ANALYTICS","AUDIT","CONTENT","FLEET","HR","INSURANCE","INTEGRATION_MANAGEMENT","NUTRITION","OFFLINE","PHARMACY","PORTAL","PRIVACY","PROGRAMMES","REFERRAL","RELIABILITY","SCHEDULING","SPECIALTY"])process.env["MEDICURIA_"+s+"_API_ORIGIN"]="https://api.example.test";
 const out={};
 for(const proxy of readdirSync(join(web,"app/api"))){
  const dir=join(web,"app/api",proxy,"proxy");
  if(!existsSync(dir))continue;
  // The words the allow-list itself knows ("approve", "transactions"): tried where a screen puts a word only known at run time.
  const policy=["proxy-policy.ts","proxy-policy.mjs"].map(n=>join(web,"lib",proxy,n)).find(existsSync);
  const text=policy?readFileSync(policy,"utf8"):readFileSync(join(dir,"[...segments]","route.ts"),"utf8");
  words[proxy]=[...new Set(text.replace(/\/\/.*$/gm,"").match(/[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*/g)??[])].filter(w=>w.length>2&&w.length<41);
  if(VERB_BFF[proxy]){
   const {VERBS}=await import(pathToFileURL(join(web,VERB_BFF[proxy])).href);
   out[proxy]=async(method,route)=>{
    const [verb,...rest]=route.split("/"),v=Object.hasOwn(VERBS,verb)?VERBS[verb]:null;
    const ok=!!v&&v.method===method&&rest.length===(v.subject==="none"?0:1);
    return {ok,error:ok?null:"not_found",upstream:ok?v.path(rest[0]):null};
   };
   continue;
  }
  const mods={};
  for(const name of readdirSync(dir))if(statSync(join(dir,name)).isDirectory()&&existsSync(join(dir,name,"route.ts")))mods[name]=await import(pathToFileURL(join(dir,name,"route.ts")).href);
  out[proxy]=async(method,route,query="")=>{
   const mod=mods[route]??mods["[...segments]"];
   if(!mod?.[method])return {ok:false,error:mod?"method_not_offered":"route_denied",upstream:null};
   const href="https://web.example.test/api/"+proxy+"/proxy/"+route+(query?"?"+query:"");
   const headers={"content-type":"application/json","idempotency-key":ID};
   const request=new Request(href,method==="GET"?{method}:{method,headers,body:JSON.stringify({commandId:ID,eventId:ID,key:"triage.payment_before_consultation"})});
   Object.assign(request,{cookies:{get:()=>({value:"s".repeat(120)})},nextUrl:new URL(href)});
   const real=globalThis.fetch;let upstream=null;
   globalThis.fetch=async url=>{upstream=decodeURIComponent(new URL(url).pathname);return Response.json({},{status:200});};
   try{
    const res=await mod[method](request,{params:Promise.resolve({segments:route.split("/")})});
    let body=null;try{body=await res.clone().json();}catch{/* a file */}
    // For a write the body here is not a real one: only a refusal of the address itself counts.
    const error=body?.error??body?.code??null;
    return {ok:upstream!==null||!REFUSED.has(error),error,upstream};
   }finally{globalThis.fetch=real;}
  };
 }
 return out;
}

const PART=[ID,"abcd","ABCD","1","2026-12-22","REQ-0001","SR-001","PATIENT","abcd-efgh"];
/** Concrete addresses for a route with holes. A hole glued to the end of a word is a query text ("appointments"+query). */
export function* sampleRoutes(route,vocabulary=[]){
 const clean=route.replace(/([^/\u0002])\u0002$/,"$1");
 let out=[clean];
 for(let i=0;i<(clean.match(/\u0002/g)??[]).length&&i<4;i++)out=out.flatMap(r=>(i<2?PART:PART.slice(0,4)).map(p=>r.replace(HOLE,p)));
 yield* out;
 // One hole is a word of the allow-list, the others an identifier or another tried value.
 const parts=clean.split(HOLE),holes=parts.length-1;
 if(!holes||holes>4)return;
 for(const word of vocabulary)for(const other of holes===1?[ID]:[ID,"1"])for(let at=0;at<holes;at++){yield parts.reduce((r,p,i)=>r+(i-1===at?word:other)+p);}
}
const VALUE={from:["2026-12-01T00:00:00Z","2026-12-01"],to:["2026-12-02T00:00:00Z","2026-12-02"],limit:["25"],offset:["0"],after:[ID],order:["recent"],zone:["Africa/Douala"],staleAfterMinutes:["15"]};
const ANY=[ID,"abcd","ABCD","1","2026-12-22","2026-12-22T00:00:00Z","2026-12","true","open","mine","medication","VERIFIED"];
/** Concrete query texts: the keys are the screen's own, unknown values are tried with several kinds of value. */
export function sampleQueries(query){
 if(!query||query.startsWith(HOLE))return [""];
 const pairs=query.split("&").map(p=>p.replace(/^\u0002+|\u0002+$/g,m=>p===m?"":m)).filter(p=>p&&p!==HOLE).map(p=>{const i=p.indexOf("=");return i<0?null:[p.slice(0,i).replaceAll(HOLE,""),p.slice(i+1)||HOLE];}).filter(p=>p&&p[0]);
 const build=pick=>pairs.map(([k,v])=>k+"="+encodeURIComponent(v.includes(HOLE)?(VALUE[k]?VALUE[k][Math.min(pick,VALUE[k].length-1)]:/Ids?$/.test(k)&&pick===0?ID:v.replaceAll(HOLE,ANY[pick])):v)).join("&");
 return [...new Set(ANY.map((_,i)=>build(i)))];
}

const ADDRESS=new Set(["route_denied","invalid_path","not_found","method_not_offered"]),QUESTION=new Set(["unsupported_filter","invalid_limit"]);
/**
 * Says for every record of readProxyCalls whether its proxy lets it through: a list of {record,method,why,route}, only the refused ones.
 * why "address" = no method the call may use reaches this address; why "question" = the address is open but its query keys or limit are not.
 */
export async function refusedCalls(proxies,records){
 const seen=new Map(),refused=[];
 const address=async(proxy,method,route)=>{
  const key="A "+proxy+" "+method+" "+route;
  if(seen.has(key))return seen.get(key);
  let found=null;
  for(const r of sampleRoutes(route,words[proxy])){const a=await proxies[proxy](method,r);if(a.upstream||!ADDRESS.has(a.error)){found=r;break;}}
  seen.set(key,found);return found;
 };
 const question=async(proxy,route,query)=>{
  const key="Q "+proxy+" "+route+" "+query;
  if(seen.has(key))return seen.get(key);
  let ok=false;
  for(const q of sampleQueries(query)){const a=await proxies[proxy]("GET",route,q);if(a.upstream||!QUESTION.has(a.error)){ok=true;break;}}
  seen.set(key,ok);return ok;
 };
 for(const record of records){
  const methods=record.methods.length?record.methods:["GET","POST","PUT"];
  if(!proxies[record.proxy]){refused.push({record,why:"address",method:methods.join("|")});continue;}
  let why=null;
  // A call that names its methods needs each of them; one that names none needs any.
  let any=false;
  for(const m of methods){
   const at=await address(record.proxy,m,record.route);
   if(!at){why??={why:"address",method:m};continue;}
   any=true;
   if(m==="GET"&&record.query&&!(await question(record.proxy,at,record.query)))why={why:"question",method:m};
  }
  if(why&&!(why.why==="address"&&any&&!record.methods.length))refused.push({record,...why});
 }
 return refused;
}
export const spoken=text=>text.replaceAll(HOLE,"{}");
