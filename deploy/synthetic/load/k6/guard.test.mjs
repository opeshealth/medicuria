// node --test deploy/synthetic/load/k6/guard.test.mjs   (no k6, no network, no stack)
// The address guard, the addresses against the web app's code, and both scripts against a stand-in for k6.
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {allowed,privateAddress,refusal,target} from "./guard.js";
import {DESKS,SCENARIOS,day,perPatient,seats,shell} from "./desks.js";

test("only the demo, this computer and a host marked by hand are allowed",()=>{
 for(const a of ["https://medicuria.hospital:13443","https://medicuria.hospital","http://localhost:3000","http://127.0.0.1:8080/x?y=1","https://oidc-synthetic.test/authorize?a=b"])
  assert.equal(refusal(a),"",a);
 assert.equal(refusal("https://teststack.example:8443/a","teststack.example"),"");
});
test("the live site is refused, also when it is marked",()=>{
 for(const h of ["app.medicuria.com","medicuria.com","www.medicuria.com","app.medicuria.com."])
  for(const marked of [undefined,h])assert.match(refusal("https://"+h+"/",marked),/live site/,h);
});
test("other addresses and look-alikes are refused",()=>{
 for(const a of ["","medicuria.hospital","https://example.com","https://medicuria.hospital.example.com","https://xmedicuria.hospital","https://medicuria.hospital@example.com/",
  "https://example.com#medicuria.hospital","https://example.com\\@medicuria.hospital","https://MEDICURIA.com","//medicuria.hospital","ftp://localhost","http://medicuria.hospital",
  "https://127.0.0.1.example.com","https://localhost.example.com","https://192.168.1.5","https://medicuria.hospital:13443 https://example.com"])assert.notEqual(refusal(a),"",a);
 assert.notEqual(refusal("https://sub.teststack.example","teststack.example"),"");
 assert.throws(()=>allowed("https://example.com/cb?code=secret"),e=>/refused/.test(e.message)&&!/secret/.test(e.message));
});
test("a redirect to another site is refused",()=>{
 assert.equal(target("/workforce","https://medicuria.hospital:13443"),"https://medicuria.hospital:13443/workforce");
 assert.notEqual(refusal(target("//example.com/x","https://medicuria.hospital:13443")),"");
 assert.notEqual(refusal(target("https://app.medicuria.com/","https://medicuria.hospital:13443")),"");
});
test("public addresses are told from private ones",()=>{
 for(const a of ["127.0.0.1","10.1.2.3","192.168.65.254","172.17.0.1","::1","::ffff:192.168.0.2"])assert.equal(privateAddress(a),true,a);
 for(const a of ["","8.8.8.8","172.32.0.1","192.169.1.1","2001:db8::1"])assert.equal(privateAddress(a),false,a);
});
test("every scenario fills the nine desks",()=>{
 assert.equal(Object.keys(DESKS).length,9);
 assert.equal(Object.values(DESKS).reduce((n,d)=>n+d.share,0),100);
 for(const [name,s] of Object.entries(SCENARIOS)){const at=seats(s.users);assert.equal(at.length,s.users);if(name!=="smoke")assert.equal(new Set(at).size,9);}
});
test("the hospital's day starts at midnight in Douala",()=>{
 const d=day(Date.parse("2027-01-01T23:30:00Z"));
 assert.equal(d.date,"2027-01-02");assert.equal(decodeURIComponent(d.span),"from=2027-01-01T23:00:00Z&to=2027-01-02T23:00:00Z");
});

const web=fileURLToPath(new URL("../../../../apps/web/",import.meta.url));
test("every address is still used by the web app, and every account exists",()=>{
 let code="";
 const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){if(e.name==="synthetic-preview"||e.name==="node_modules")continue;const p=join(dir,e.name);
  if(e.isDirectory())walk(p);else if(/\.(ts|tsx|mjs)$/.test(e.name))code+=readFileSync(p,"utf8")+"\n";}};
 walk(join(web,"lib"));walk(join(web,"components"));
 const reads=[...shell(),...perPatient("x"),...Object.values(DESKS).flatMap(d=>d.reads(day(Date.now())))],missing=[];
 for(const x of reads){
  const path=x.path.split("?")[0].replace(/\/x$/,"/"),proxy=/^\/api\/(.+?)\/proxy\//.exec(path);
  if(proxy&&!existsSync(join(web,"app/api",proxy[1],"proxy")))missing.push(path);
  const cut=path.lastIndexOf("/",path.length-2)+1,tail=path.slice(cut),rest=proxy?path.slice(proxy[0].length):path;
  // Written in one piece, or as a base address and its last part.
  if(!(code.includes(path)||code.includes('"'+rest)||code.includes('/'+rest+'"')||code.includes(path.slice(0,cut))&&new RegExp('["`/]'+tail+'["`/?]').test(code)))missing.push(path);
 }
 assert.deepEqual([...new Set(missing)],[]);
 const cards=new Set(JSON.parse(readFileSync(join(web,"lib/job-cards.json"),"utf8")).map(c=>c.id));
 for(const d of Object.values(DESKS))for(const j of d.jobs)for(const id of [j,j+"-2"])assert.ok(cards.has(id),id);
});

// ---- a stand-in for k6: a web server that only knows the sign-in and answers every read
const W="https://medicuria.hospital:13443",I="https://oidc-synthetic.test",P="11111111-1111-4111-8111-111111111111";
const k={sent:[],figures:{},clock:0,ip:"192.168.65.254",status:()=>200,evil:null,vu:1};
class Jar{constructor(){this.c={};}cookiesForURL(){return Object.fromEntries(Object.entries(this.c).map(([n,v])=>[n,[v]]));}}
function answer(method,url,body,params={}){
 k.sent.push({method,url,body,params});
 const res=(status,text="",location)=>({status,body:text,headers:location?{Location:location}:{},remote_ip:k.ip,timings:{duration:5},json:()=>JSON.parse(text)});
 const path=url.slice(url.indexOf("/",8)),signed=params.jar?.c["__Host-synq_ops_access"];
 if(path==="/api/health"||path.startsWith("/.well-known"))return res(200,"{}");
 if(path==="/api/operations/auth/demo-start"){assert.equal(params.headers.Origin,W);return res(303,"",k.evil??I+"/authorize?login_hint=x");}
 if(path==="/api/operations/auth/start")return res(302,"",I+"/authorize?state=s");
 if(path.startsWith("/authorize"))return path.includes("login_hint")?res(303,"",W+"/api/operations/auth/callback?code=c&state=s"):res(303,"",W+"/staff-signin/start?state=s&lang=en");
 if(path.startsWith("/staff-signin/start"))return res(200,'<form action="/staff-signin/login"><input name="csrf" value="no"></form><form method="post" action="/staff-signin/signin"><input type="hidden" name="csrf" value="c&amp;1"><input name="lang" value="en"><input name="staff_id"></form>');
 if(path==="/staff-signin/signin"){assert.equal(body.csrf,"c&1");assert.equal(body.secret,"not-a-real-pin");return res(303,"",I+"/staff-signin-return?code=c&state=s");}
 if(path.startsWith("/staff-signin-return"))return res(303,"",W+"/api/operations/auth/callback?code=c&state=s");
 if(path.startsWith("/api/operations/auth/callback")){params.jar.c["__Host-synq_ops_access"]="t";params.jar.c["__Host-synq_ops_csrf"]="a%2Bb";return res(303,"",W+"/workforce/home");}
 assert.ok(signed,"asked without a session: "+path);
 if(method==="POST")assert.equal(params.headers["x-synq-ops-csrf"],"a+b");
 const status=k.status(path);if(status!==200)return res(status,"{}");
 if(path.endsWith("/register"))return res(201,JSON.stringify({patientId:P}));
 if(path.endsWith("/config/TEST"))return res(200,JSON.stringify({versions:[{status:"ACTIVE",requiredAnalytes:["a"],testCode:"T1"}]}));
 if(path.startsWith("/api/beds/proxy/occupancy"))return res(200,JSON.stringify({wards:[{wardId:P}]}));
 return res(200,JSON.stringify({arrivals:[{patientId:P},{patientId:null}],entries:[{patientId:P}],items:path.includes("unpaid?offset=0")?Array(200).fill({}):[{}]}));
}
const http={CookieJar:Jar,request:answer,get:(u,p)=>answer("GET",u,null,p),post:(u,b,p)=>answer("POST",u,b,p),batch:l=>l.map(x=>answer(x.method,x.url,x.body,x.params))};
class Figure{constructor(n){this.n=n;k.figures[n]=[];}add(v,tags){k.figures[this.n].push({v:Number(v),tags});}}
globalThis.__k6={k6:{sleep:s=>{k.clock+=s*1000;}},"k6/http":{default:http},"k6/metrics":{Counter:Figure,Rate:Figure,Trend:Figure},
 "k6/execution":{default:{vu:{get idInTest(){return k.vu;}},scenario:{iterationInTest:0}}}};
const exportsOf={k6:"export const sleep=globalThis.__k6.k6.sleep;","k6/http":'export default globalThis.__k6["k6/http"].default;',"k6/execution":'export default globalThis.__k6["k6/execution"].default;',
 "k6/metrics":'export const {Counter,Rate,Trend}=globalThis.__k6["k6/metrics"];'};
let run=0;
registerHooks({resolve(s,c,next){if(exportsOf[s])return {url:"data:text/javascript,"+encodeURIComponent(exportsOf[s]),shortCircuit:true};
 const r=next(s,c);return /\/(session|reads|writes)\.js$/.test(r.url)?{...r,url:r.url+"?run="+run}:r;}});
const realNow=Date.now;
async function load(file,env,accounts){
 run++;k.sent=[];k.figures={};k.status=()=>200;k.evil=null;k.vu=1;k.ip="192.168.65.254";
 globalThis.__ENV=env;globalThis.open=()=>JSON.stringify(accounts??[]);
 return import("./"+file);
}
const sum=n=>k.figures[n].reduce((a,x)=>a+x.v,0);
const quiet=async f=>{const w=console.warn;k.said=[];console.warn=s=>k.said.push(s);Date.now=()=>realNow()+k.clock;try{return await f();}finally{console.warn=w;Date.now=realNow;}};

test("a refused address stops the script before any request",async()=>{
 for(const env of [{BASE_URL:"https://app.medicuria.com"},{BASE_URL:"https://app.medicuria.com",LOAD_TEST_STACK_HOST:"app.medicuria.com"},{ISSUER_URL:"https://example.com"}]){
  await assert.rejects(load("reads.js",env),/Load test refused/);assert.equal(k.sent.length,0);}
});
test("a demo name that leads to a public address is refused before sign-in",async()=>{
 const s=await load("reads.js",{});k.ip="203.0.113.7";assert.throws(()=>s.setup(),/public address/);assert.equal(k.sent.length,1);
});
test("smoke: one person signs in at every desk and every list is asked",()=>quiet(async()=>{
 const s=await load("reads.js",{});s.setup();s.default();
 assert.equal(k.figures.signin_ms.length,9);assert.equal(sum("signin_failed"),0);assert.equal(sum("errors"),0);assert.equal(k.figures.page_ms.length,9);
 const urls=k.sent.map(x=>x.url);
 for(const part of ["worklists/unpaid?offset=200","names?ids="+P,"board/"+P,"read/"+P,"allergies/proxy/summary/"+P])assert.ok(urls.some(u=>u.includes(part)),part);
 assert.ok(!urls.some(u=>u.includes("unpaid?offset=400")));
 assert.ok(k.sent.every(x=>x.params.redirects===0));
}));
test("a redirect away from the demo during sign-in stops it",()=>quiet(async()=>{
 const s=await load("reads.js",{});k.evil="https://example.com/authorize";assert.throws(()=>s.default(),/Load test refused for example.com/);assert.ok(k.sent.every(x=>!x.url.includes("example.com")));
}));
test("staff number and PIN: the form is sent with its own fields, and nothing secret is printed",()=>quiet(async()=>{
 const s=await load("reads.js",{SIGNIN:"staff",ACCOUNTS_FILE:"x"},Object.keys(DESKS).map(desk=>({desk,staff_id:"T-1",method:"PIN",secret:"not-a-real-pin"})));
 s.default();assert.equal(sum("signin_failed"),0);assert.equal(k.figures.page_ms.length,9);assert.ok(!k.said.join().includes("not-a-real-pin"));
}));
test("refusals are counted apart and never as fast answers; failures are errors",()=>quiet(async()=>{
 const s=await load("reads.js",{});k.status=p=>p.includes("/statistics/")?403:p.includes("/pharmacy/proxy/queue")?500:200;s.default();
 assert.equal(sum("refused"),6);assert.equal(sum("errors"),1);assert.ok(!k.figures.list_ms.some(x=>x.tags.read.includes("/statistics/")));assert.ok(k.said.some(x=>x.startsWith("error: pharmacy")));
}));
test("peak: an open page reads again in its own rhythm, and an ended session signs in again",()=>quiet(async()=>{
 const s=await load("reads.js",{SCENARIO:"peak"});k.vu=8;// the cashier
 s.default();const from=k.clock,before=k.sent.length;while(k.clock-from<60000)s.default();
 const now=k.sent.slice(before).map(x=>x.url),n=part=>now.filter(u=>u.includes(part)).length;
 assert.ok(n("unpaid?offset=0")>=14&&n("unpaid?offset=0")<=16,"unpaid "+n("unpaid?offset=0"));assert.ok(n("M37/inbox")>=1&&n("M37/inbox")<=3);assert.equal(n("payments/totals"),0);
 k.status=()=>401;while(!k.figures.sessions_ended.length)s.default();
 k.status=()=>200;s.default();assert.equal(k.figures.signin_ms.length,2);
}));
test("writes: only with WRITE=TEST, and every patient is named TEST",()=>quiet(async()=>{
 await assert.rejects(load("writes.js",{}),/WRITE=TEST/);assert.equal(k.sent.length,0);
 const s=await load("writes.js",{WRITE:"TEST"});s.setup();s.default();
 const made=JSON.parse(k.sent.find(x=>x.url.endsWith("/register")).body);assert.match(made.legalName,/^TEST /);assert.ok(["male","female"].includes(made.administrativeSex));
 assert.equal(k.figures.write_ms.length,4);assert.equal(sum("errors"),0);
}));
