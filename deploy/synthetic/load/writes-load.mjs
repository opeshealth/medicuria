// SYNTHETIC demo only. Runs complete front-desk-to-doctor write flows in parallel and reports latency and errors per step.
// Each virtual patient: register -> record arrival (triage queue) -> doctor opens the visit -> doctor orders a lab test.
// Creates real synthetic rows (names start "Zzload"), so keep the count modest on the demo database.
// Usage: node writes-load.mjs [patients=200] [concurrency=20]
import {login,post,http,csrf,uuid,pct} from "./lib.mjs";
const total=Number(process.argv[2]||200),conc=Number(process.argv[3]||20);
const stats=new Map(),firstError=new Map();
const rec=(k,r)=>{const s=stats.get(k)??{ms:[],ok:0,bad:0,codes:{}};s.ms.push(r.ms);(r.status>=200&&r.status<300?s.ok++:s.bad++);s.codes[r.status]=(s.codes[r.status]||0)+1;stats.set(k,s);if(r.status>=300||r.status===0){if(!firstError.has(k))firstError.set(k,r.status+" "+r.body.slice(0,200));}};
const rcp=await login("receptionist"),doc=await login("doctor");
const tests=await http("GET","/api/lab/proxy/config/TEST",{cookies:doc});
const testCodes=(JSON.parse(tests.body).versions??[]).filter(v=>v.status==="ACTIVE"&&Array.isArray(v.requiredAnalytes)&&v.requiredAnalytes.length).map(v=>v.testCode);
console.log("active lab tests:",testCodes.join(",")||"none");
let next=0,done=0,failed=0;
async function flow(n){
 const t0=performance.now();
 const year=1950+(n*7)%55,month=String(1+(n%12)).padStart(2,"0"),day=String(1+(n%28)).padStart(2,"0");
 const reg=await post(rcp,"/api/registry/proxy/register",{commandId:uuid(),legalName:`Zzload Patient${String(n).padStart(4,"0")}`,dateOfBirth:`${year}-${month}-${day}`,estimatedAgeYears:null,birthInformation:"KNOWN",language:n%3?"en":"fr",administrativeSex:["male","female"][n%2],duplicateReviewCleared:true, identityDocumentType: "NONE"});
 rec("1 register",reg);if(reg.status!==201)return false;
 const pid=JSON.parse(reg.body).patientId;
 const arr=await post(rcp,"/api/clinical/triage/intake",{patientId:pid,caseId:uuid(),commandId:uuid()});rec("2 record arrival",arr);
 const eid=uuid();
 const prov=await http("POST",`/api/clinical/longitudinal/${pid}/${eid}/provision`,{cookies:doc,headers:{"x-synq-ops-csrf":csrf(doc)}});rec("3 open visit",prov);if(prov.status!==200)return false;
 if(testCodes.length){const o=await post(doc,"/api/lab/proxy/orders",{commandId:uuid(),patientId:pid,encounterId:eid,priority:"ROUTINE",tests:[testCodes[n%testCodes.length]]});rec("4 lab order",o);if(o.status>=300)return false;}
 rec("whole flow",{status:200,ms:performance.now()-t0});
 return true;
}
async function worker(){while(next<total){const n=next++;const ok=await flow(n);ok?done++:failed++;}}
const t0=Date.now();
await Promise.all(Array.from({length:conc},worker));
const secs=(Date.now()-t0)/1000;
console.log(`\n${done} complete flows, ${failed} failed, ${secs.toFixed(1)} s, ${(done/secs*60).toFixed(0)} flows/minute (one flow = one patient through the front desk and doctor)`);
console.log("step | calls | ok | bad | p50 ms | p95 ms | max ms | codes");
for(const [k,s] of [...stats].sort())console.log(`${k} | ${s.ms.length} | ${s.ok} | ${s.bad} | ${pct(s.ms,.5)} | ${pct(s.ms,.95)} | ${Math.round(Math.max(...s.ms))} | ${JSON.stringify(s.codes)}`);
for(const [k,v] of firstError)console.log("first error",k,"->",v);
