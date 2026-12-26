/**
 * The staff search, the nutrition worklist search and the doctor's order search ask in the body, like the patient search. The real browser clients and the real web routes run here; the sign-in and the network are replaced.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const js=code=>"data:text/javascript,"+encodeURIComponent(code);
const STUBS=[
 [/^next\/server$/,js("export class NextRequest{}\nexport class NextResponse extends Response{static json(b,i){return Response.json(b,i);}}")],
 [/\/service-token$/,js("export const serviceBearer=async(_,audience)=>{globalThis.__signIn.audience=audience;return globalThis.__signIn.bearer;};")],
 [/\/operations-auth$/,js("export const OPS_COOKIE={token:'t'};export const opsConfig=()=>({});export const opsCheckOrigin=()=>globalThis.__signIn.origin;export const opsCheckCsrf=()=>globalThis.__signIn.csrf;")]
];
registerHooks({resolve(name,context,next){
 if(context.parentURL?.startsWith("file:")&&context.parentURL.includes("/apps/web/")){
  for(const [re,url] of STUBS)if(re.test(name))return {url,shortCircuit:true};
  if(name.startsWith(".")&&!/\.(?:mjs|js|json|ts)$/.test(name)){
   const base=resolve(dirname(fileURLToPath(context.parentURL)),name);
   for(const end of [".ts",".mjs"])if(existsSync(base+end))return next(pathToFileURL(base+end).href,context);
  }
 }
 return next(name,context);
}});
for(const s of ["HR","NUTRITION","CLINICAL"])process.env["MEDICURIA_"+s+"_API_ORIGIN"]="https://"+s.toLowerCase()+".example.test";
const web=p=>new URL("../apps/web/"+p,import.meta.url),load=p=>import(web(p).href);
const hr=await load("lib/hr/client.ts"),nutrition=await load("lib/nutrition/client.ts"),orders=await load("lib/dashboards/order-search.ts");
const WORDS="Synthetic Name",TOKEN="t".repeat(120),signedIn=()=>({bearer:{ok:true,token:TOKEN},origin:true,csrf:true});
/** One search: what the page asks, the web route, its list proxy, and where it goes in the service. */
const SEARCHES=[
 {name:"staff",address:"/api/hr/search/staff",audience:"hr",service:"https://hr.example.test/api/v1/hr/staff",proxy:["hr","staff"],extra:{status:"ACTIVE",page:0,size:25,includeSex:"true"},
  ask:()=>hr.call("GET","staff",{query:{q:WORDS,status:"ACTIVE",departmentId:undefined,page:0,size:25,includeSex:"true"}})},
 {name:"nutrition worklist",address:"/api/nutrition/search/worklist",audience:"nutrition",service:"https://nutrition.example.test/api/v1/nutrition/worklist",proxy:["nutrition","worklist"],extra:{sort:"ward",dir:"asc",page:0,size:100},
  ask:()=>nutrition.call("GET","worklist",{query:{q:WORDS,ward:undefined,sort:"ward",dir:"asc",page:0,size:100}})},
 {name:"orders",address:"/api/beds/search/orders",audience:"clinical",service:"https://clinical.example.test/api/v1/clinical/orders/search",proxy:["beds","order-search"],extra:{limit:200},
  ask:()=>orders.orderSearch(" "+WORDS+" ")(new AbortController().signal)}
];
/** Runs f with the network replaced and gives back what was asked. */
async function asking(answer,f){
 const real=globalThis.fetch,asked=[];
 globalThis.fetch=async(url,init={})=>{asked.push({url:String(url),...init});return answer();};
 try{return {result:await f(),asked};}finally{globalThis.fetch=real;}
}
const request=(address,init)=>Object.assign(new Request("https://web.example.test"+address,init),{cookies:{get:()=>({value:"s"})},nextUrl:new URL("https://web.example.test"+address)});
const post=async(s,body,{type="application/json",query=""}={})=>(await load("app"+s.address+"/route.ts")).POST(request(s.address+query,{method:"POST",headers:{"content-type":type},body:typeof body==="string"?body:JSON.stringify(body)}));

for(const s of SEARCHES){
 test(s.name+": the browser puts the words in the body, and nothing in the address",async()=>{
  const {asked}=await asking(()=>Response.json({items:[],total:0}),s.ask);
  assert.equal(asked.length,1);assert.equal(asked[0].url,s.address);assert.equal(asked[0].method,"POST");
  assert.deepEqual(JSON.parse(asked[0].body),{q:WORDS,...s.extra});assert.ok("x-synq-ops-csrf" in asked[0].headers);
 });
 test(s.name+": the web route only reads, with the person's own token and the same filters",async()=>{
  globalThis.__signIn=signedIn();
  const {result,asked}=await asking(()=>Response.json({items:[{id:1}]}),()=>post(s,{q:WORDS,...s.extra}));
  assert.equal(result.status,200);assert.deepEqual(await result.json(),{items:[{id:1}]});assert.equal(result.headers.get("cache-control"),"no-store");
  assert.equal(globalThis.__signIn.audience,s.audience);assert.equal(asked.length,1);assert.equal(asked[0].method,"GET");assert.equal(asked[0].body,undefined);
  assert.equal(asked[0].headers.Authorization,"Bearer "+TOKEN);const url=new URL(asked[0].url);assert.equal(url.origin+url.pathname,s.service);
  assert.deepEqual(Object.fromEntries(url.searchParams),Object.fromEntries(Object.entries({q:WORDS,...s.extra}).map(([k,v])=>[k,String(v)])));
  assert.equal((await asking(()=>Response.json({error:"forbidden"},{status:403}),()=>post(s,{q:WORDS}))).result.status,403,"the service decides");
  assert.equal((await asking(()=>Response.json({},{status:500}),()=>post(s,{q:WORDS}))).result.status,503);
 });
 test(s.name+": nothing is asked without a sign-in, from another site, without the form token or with another question",async()=>{
  const refused=async(status,...a)=>{const {result,asked}=await asking(()=>Response.json({}),()=>post(s,...a));assert.equal(result.status,status,JSON.stringify(a));assert.equal(asked.length,0);};
  for(const [change,status] of [[{bearer:{ok:false,error:"identity_denied",status:401}},401],[{origin:false},403],[{csrf:false},403]]){globalThis.__signIn={...signedIn(),...change};await refused(status,{q:WORDS});}
  globalThis.__signIn=signedIn();
  for(const bad of [{},{q:" "},{q:"a".repeat(101)},{q:"a\nb"},{q:WORDS,facility:"x"},{q:{a:1}},[],"no json"])await refused(400,bad);
  await refused(413,{q:"a".repeat(3000)});await refused(415,{q:WORDS},{type:"text/plain"});await refused(400,{q:WORDS},{query:"?q=a"});
 });
 test(s.name+": the list proxy refuses the words in an address and still gives the list",async()=>{
  globalThis.__signIn=signedIn();const [module,list]=s.proxy,{GET}=await load("app/api/"+module+"/proxy/[...segments]/route.ts");
  const get=query=>asking(()=>Response.json({items:[]}),()=>GET(request("/api/"+module+"/proxy/"+list+"?"+query),{params:Promise.resolve({segments:[list]})}));
  const {q,...rest}={q:WORDS,...s.extra},plain=new URLSearchParams(rest).toString();
  const no=await get("q=ab&"+plain);assert.equal(no.result.status,400);assert.equal(no.asked.length,0);
  const yes=await get(plain);assert.equal(yes.result.status,200);assert.equal(yes.asked.length,1);
 });
}
test("without words the lists are read as before, and a write stays a write",async()=>{
 for(const [c,path,address] of [[hr,"staff","/api/hr/proxy/staff?page=0"],[nutrition,"worklist","/api/nutrition/proxy/worklist?page=0"]]){
  const {asked}=await asking(()=>Response.json({items:[]}),()=>c.call("GET",path,{query:{q:"",page:0}}));assert.equal(asked[0].url,address);assert.equal(asked[0].method,"GET");
 }
 const {asked}=await asking(()=>Response.json({}),()=>hr.call("POST","staff",{body:{a:1}}));assert.equal(asked[0].url,"/api/hr/proxy/staff");assert.ok(asked[0].headers["Idempotency-Key"]);
 assert.equal(orders.orderSearch(" a "),null);
});
test("the pages have no other way to send these words",()=>{
 for(const p of ["components/app-shell/GlobalSearchModal.tsx","components/dashboards/doctor/OrdersPage.tsx"])assert.match(readFileSync(web(p),"utf8"),/orderSearch\(query\)/);
});
