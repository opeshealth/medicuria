/**
 * The words typed in the searches of patient accounts, invoices, receipts and deposits can be a patient's name or phone number: the browser sends
 * them in the body and never in an address. The real browser client and the real web route run here; the sign-in and the network are replaced.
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
 [/\/lib\/service-token$/,js("export const serviceBearer=async()=>globalThis.__signIn.bearer;")],
 [/\/lib\/operations-auth$/,js("export const OPS_COOKIE={token:'t'};export const opsConfig=()=>({apiOrigin:'https://ops.example.test'});export const opsCheckOrigin=()=>globalThis.__signIn.origin;export const opsCheckCsrf=()=>globalThis.__signIn.csrf;")]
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
const web=p=>new URL("../apps/web/"+p,import.meta.url),read=p=>readFileSync(web(p),"utf8");
const {POST,GET}=await import(web("app/api/billing-and-cashier/search/[list]/route.ts").href);
const proxy=await import(web("app/api/billing-and-cashier/proxy/[...segments]/route.ts").href);
const policy=await import(web("lib/billing-and-cashier/proxy-policy.ts").href);
const client=await import(web("lib/billing-and-cashier/client.ts").href);
const WORDS="Synthetic Name 690000000",LISTS=["accounts","invoices","payments","deposits","charges"];
/** The charges not yet invoiced are a worklist on the service. */
const upstream=list=>list==="charges"?"worklists/uninvoiced":list;
const signedIn=()=>({bearer:{ok:true,token:"t".repeat(120)},origin:true,csrf:true});
/** Runs f with the network replaced and gives back what was asked. */
async function asking(answer,f){
 const real=globalThis.fetch,asked=[];
 globalThis.fetch=async(url,init={})=>{asked.push({url:String(url),...init});return answer();};
 try{return {result:await f(),asked};}finally{globalThis.fetch=real;}
}
const request=(list,body,{type="application/json",query=""}={})=>{const href="https://web.example.test/api/billing-and-cashier/search/"+list+query;
 return Object.assign(new Request(href,{method:"POST",headers:{"content-type":type},body:typeof body==="string"?body:JSON.stringify(body)}),{cookies:{get:()=>({value:"s"})},nextUrl:new URL(href)});};
const post=(list,body,o)=>POST(request(list,body,o),{params:Promise.resolve({list})});

test("the browser puts the words in the body, with the form token, and nothing in the address",async()=>{
 for(const list of LISTS){
  const {result,asked}=await asking(()=>Response.json({items:[{id:1}],total:1}),()=>client.search(list,{q:WORDS,offset:0,limit:50}));
  assert.equal(result.ok,true);assert.equal(result.data.total,1);assert.equal(asked.length,1);
  assert.equal(asked[0].url,"/api/billing-and-cashier/search/"+list);assert.equal(asked[0].method,"POST");
  assert.deepEqual(JSON.parse(asked[0].body),{q:WORDS,offset:0,limit:50});assert.ok("x-synq-ops-csrf" in asked[0].headers);
 }
 const no=await asking(()=>Response.json({error:"forbidden"},{status:403}),()=>client.search("accounts",{q:WORDS}));
 assert.deepEqual(no.result,{ok:false,kind:"forbidden",status:403,code:"forbidden"});
});
test("the web route reads the list with the person's own token and writes nothing",async()=>{
 globalThis.__signIn=signedIn();
 for(const list of LISTS){
  const {result,asked}=await asking(()=>Response.json({items:[],total:0}),()=>post(list,{q:" "+WORDS+" ",offset:200,limit:200}));
  assert.equal(result.status,200);assert.equal(result.headers.get("cache-control"),"no-store");
  assert.equal(asked.length,1);assert.equal(asked[0].method,"GET");assert.equal(asked[0].body,undefined);assert.equal(asked[0].headers.Authorization,"Bearer "+"t".repeat(120));
  const url=new URL(asked[0].url);assert.equal(url.origin+url.pathname,"https://ops.example.test/api/v1/operations/M19/billing/"+upstream(list));
  assert.deepEqual(Object.fromEntries(url.searchParams),{q:WORDS,offset:"200",limit:"200"});
 }
 assert.equal(GET,undefined,"there is no address to put the words in");
});
test("the service decides: its refusal reaches the screen, an unexpected answer does not",async()=>{
 globalThis.__signIn=signedIn();
 assert.equal((await asking(()=>Response.json({error:"forbidden"},{status:403}),()=>post("accounts",{q:"ab"}))).result.status,403);
 assert.equal((await asking(()=>Response.json({},{status:500}),()=>post("accounts",{q:"ab"}))).result.status,503);
 assert.equal((await asking(()=>new Response("<html>"),()=>post("accounts",{q:"ab"}))).result.status,503);
});
test("without a sign-in, from another site or without the form token nothing is asked",async()=>{
 for(const [change,status] of [[{bearer:{ok:false,error:"identity_denied",status:401}},401],[{origin:false},403],[{csrf:false},403]]){
  globalThis.__signIn={...signedIn(),...change};
  const {result,asked}=await asking(()=>Response.json({}),()=>post("accounts",{q:WORDS}));
  assert.equal(result.status,status);assert.equal(asked.length,0);
 }
});
test("only the five lists, only the words and the part to read",async()=>{
 globalThis.__signIn=signedIn();
 const refused=async(status,...a)=>{const {result,asked}=await asking(()=>Response.json({}),()=>post(...a));assert.equal(result.status,status,JSON.stringify(a));assert.equal(asked.length,0);};
 for(const list of ["refunds","expenses","ledger","settings","config","..",""])await refused(404,list,{q:WORDS});
 for(const bad of [{},{q:" "},{q:5},{q:"a".repeat(81)},{q:"a\nb"},{q:"ab",limit:0},{q:"ab",limit:201},{q:"ab",limit:"50"},{q:"ab",offset:-1},{q:"ab",status:"DRAFT"},[],"no json"])await refused(400,"accounts",bad);
 await refused(413,"accounts",{q:"a".repeat(3000)});
 await refused(415,"accounts",{q:"ab"},{type:"text/plain"});await refused(400,"accounts",{q:"ab"},{query:"?q=ab"});
});
test("the words cannot come back into an address: the list proxy refuses them, and still pages and filters",async()=>{
 globalThis.__signIn=signedIn();
 const get=(path,query)=>{const href="https://web.example.test/api/billing-and-cashier/proxy/"+path+"?"+query;
  return asking(()=>Response.json([]),()=>proxy.GET(Object.assign(new Request(href),{cookies:{get:()=>({value:"s"})},nextUrl:new URL(href)}),{params:Promise.resolve({segments:path.split("/")})}));};
 for(const list of LISTS){
  const no=await get(upstream(list),"q=ab&limit=50");assert.equal(no.result.status,400,list);assert.equal(no.asked.length,0);
  const yes=await get(upstream(list),"limit=50&offset=50");assert.equal(yes.result.status,200,list);assert.equal(yes.asked.length,1);
 }
 assert.equal((await get("price-list","q=paracetamol")).result.status,200,"the price list holds no person");
 assert.deepEqual([...policy.SEARCHED_LISTS],LISTS);
});
test("the pages search these lists only through the body",()=>{
 const cx="components/billing-and-cashier/cx/",data=read(cx+"data.tsx");
 assert.match(data,/export function useSeek\(path:SearchedList,/);assert.match(data,/usePaged\(on\?path:null,\{q\},deps,limit,inBody\)/);
 for(const f of ["Accounts.tsx","ReceiptsRefunds.tsx","CashierDesk.tsx","Insurance.tsx"])assert.doesNotMatch(read(cx+f),/"GET","(?:accounts|invoices|payments|deposits|worklists\/uninvoiced)",\{query:\{[^}]*\bq\b/,f);
});
test("a list the service does not search reads its older rows once words are typed, and says when some were left out",()=>{
 const cx="components/billing-and-cashier/cx/",kit=read(cx+"Kit.tsx");
 assert.match(read(cx+"data.tsx"),/all:\(\)=>setPages\(p=>Math\.max\(p,Math\.ceil\(SEARCH_ROWS\/limit\)\)\)/);
 assert.match(kit,/readAll=!server&&!seek&&q\.trim\(\)\.length>1&&more\?\.has\?more\.all:undefined/);assert.match(kit,/The oldest records are not searched/);
 for(const f of ["Books.tsx","CashierDesk.tsx"])assert.match(read(cx+f),/more=\{[a-z]+\.more\}/,f+" gives its list the way to read on");
});
