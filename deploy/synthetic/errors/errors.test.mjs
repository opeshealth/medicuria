// What the failure watch keeps and, above all, what it never keeps. No container: node --test deploy/synthetic/errors/errors.test.mjs (needs bash and awk).
import test from "node:test";
import assert from "node:assert/strict";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
import {createServer} from "node:http";
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const here=fileURLToPath(new URL(".",import.meta.url));
const T="2027-01-02T10:00:00.123456789Z ";
const awk=(file,vars,input)=>{
  const r=spawnSync("awk",[...Object.entries(vars).flatMap(([k,v])=>["-v",k+"="+v]),"-f",here+file],{input,encoding:"utf8"});
  assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout.replaceAll("\r","");
};
const find=(svc,lines)=>awk("find-errors.awk",{svc,ver:"2adff959c0017a66"},lines.map((l)=>T+l).join("\n")+"\n").trim().split("\n").filter(Boolean).map((l)=>l.split("\t"));
// Everything a message could hold.
const SECRETS=["Jean Dupont","Dupont","P-00041234","41234","677123456","j.dupont@example.org","10.0.0.17","hunter2","eyJhbGci","1984-03-01"];
const MESSAGE="patient Jean Dupont P-00041234 tel 677123456 j.dupont@example.org from 10.0.0.17 password=hunter2 Bearer eyJhbGci born 1984-03-01";
const clean=(out)=>{const s=JSON.stringify(out);for(const x of SECRETS)assert.ok(!s.includes(x),x+" in "+s);};

test("a Spring failure keeps its class, its cause and our own place, never a message",()=>{
  const out=find("operations-core",[
    "2027-01-02T10:00:00.123Z ERROR 1 --- [medicuria-operations-core] [nio-8094-exec-3] o.m.o.OperationsErrors : unhandled_exception","",
    "java.lang.IllegalStateException: "+MESSAGE,MESSAGE,"Dupont: Jean","\tat java.base/java.util.Objects.requireNonNull(Objects.java:220)",
    "\tat org.medicuria.operations.billing.BillingApi.open(BillingApi.java:42) ~[classes!/:na]","\tat org.medicuria.operations.Other.x(Other.java:1)",
    "Caused by: java.lang.NullPointerException: "+MESSAGE,"\t... 40 common frames omitted",
    "2027-01-02T10:00:01.000Z  INFO 1 --- [app] [main] o.m.X : "+MESSAGE]);
  assert.deepEqual(out,[["2027-01-02T10:00:00Z","operations-core","2adff959c001","IllegalStateException < NullPointerException","BillingApi.open(BillingApi.java:42)"]]);
  clean(out);
});
test("a database failure keeps its SQLSTATE; clinical-core and the workers have their own way of writing",()=>{
  assert.deepEqual(find("reliability-core",["2027-01-02T10:00:00.1Z ERROR 1 --- [a] [b] o.m.r.Platform$Errors : database_failure org.springframework.dao.QueryTimeoutException SQLSTATE 57014"])[0].slice(3),["QueryTimeoutException SQLSTATE 57014","Platform$Errors"]);
  const clinical=find("clinical-core",["2027-01-02T10:00:00.123+01:00 ERROR [http-3] o.m.lab.LabOrderService : "+MESSAGE]);
  assert.deepEqual(clinical[0].slice(3),["logged_error","LabOrderService"]);clean(clinical);
  const relay=find("audit-relay",['{"level":"ERROR","event":"audit_relay","code":"SOURCE_UNAVAILABLE","source":"Dupont","facility":"41234"}','{"level":"WARN","event":"x","code":"Y"}','{"level":"ERROR","event":"audit_relay","code":"'+MESSAGE+'"}']);
  assert.deepEqual(relay.map((r)=>r.slice(3)),[["SOURCE_UNAVAILABLE","audit_relay"],["logged_error","audit_relay"]]);clean(relay);
});
test("a stack trace below a warning is no failure, a plain one is, and so is a lack of memory",()=>{
  assert.deepEqual(find("portal-core",["2027-01-02T10:00:00.1Z  WARN 1 --- [a] [b] x.Y : z","java.io.IOException: Broken pipe","\tat java.base/a.B.c(B.java:1)"]),[]);
  const out=find("tls-edge",["TypeError: "+MESSAGE,"    at go (file:///app/e2e/tls-edge.mjs:12:5)","Exception in thread \"main\" java.lang.IllegalArgumentException: "+MESSAGE,"\tat org.medicuria.A.main(A.java:3)","Terminating due to java.lang.OutOfMemoryError: Java heap space"]);
  assert.deepEqual(out.map((r)=>r.slice(3)),[["TypeError","tls-edge.mjs:12"],["IllegalArgumentException","A.main(A.java:3)"],["OutOfMemoryError","-"]]);clean(out);
});
test("the web server: its own line once, slow answers, and nothing of the line Next.js prints for the same failure",()=>{
  const out=find("web",[" ⨯ TypeError: "+MESSAGE,"    at x (.next/server/chunks/1.js:1:2)",
    'medicuria.error {"where":"server","type":"TypeError","route":"/workforce/patients/[id]","at":"123.js:1:2345"}','medicuria.error {"where":"browser","type":"RangeError","route":"/workforce/:id","at":"abc.js:1:9"}',
    'medicuria.speed_alarm {"p95":2100,"limit":1000,"count":40,"slowest":"GET /api/v1/beds/:id p95 2100 ms; GET /x p95 1 ms"}','medicuria.error {"where":"server","type":"'+MESSAGE+'","route":"/p/41234"}']);
  assert.deepEqual(out.map((r)=>r.slice(3)),[["TypeError","/workforce/patients/[id] 123.js:1:2345"],["browser RangeError","/workforce/:id abc.js:1:9"],["slow_answers","GET /api/v1/beds/:id"],["Error","-"]]);clean(out);
});
test("a refused row is no failure of the database; a full disk is, without its details",()=>{
  const out=find("postgres",["ERROR:  duplicate key value violates unique constraint \"x\"","FATAL:  password authentication failed for user \"Dupont\"","PANIC:  could not write to file: No space left on device"]);
  assert.deepEqual(out.map((r)=>r.slice(3)),[["database_panic","-"]]);
});
test("the list counts by hour, forgets after its time and never grows without end",()=>{
  const row=(t,type)=>[t,"web","v1",type,"-"].join("\t")+"\n";
  const first=awk("add-up.awk",{oldest:"2027-01-01T10"},row("2027-01-02T10:00:00Z","A")+row("2027-01-02T10:05:00Z","A")+row("2027-01-01T09:59:00Z","A"));
  assert.equal(first,"2027-01-02T10\tweb\tv1\tA\t-\t2\t2027-01-02T10:00:00Z\t2027-01-02T10:05:00Z\n");
  assert.match(awk("add-up.awk",{oldest:"2027-01-01T10"},first+row("2027-01-02T10:06:00Z","A")),/\t3\t2027-01-02T10:00:00Z\t2027-01-02T10:06:00Z\n$/);
  const many=awk("add-up.awk",{oldest:"2027",most:5},Array.from({length:50},(_,i)=>row("2027-01-02T10:00:00Z","T"+i)).join("")).trim().split("\n").map((l)=>l.split("\t"));
  assert.equal(many.length,6);assert.equal(many.reduce((a,l)=>a+Number(l[5]),0),50);
});

/** A computer with a pretended docker: one service that failed once. */
function server(dsn,restarts=0){
  const dir=mkdtempSync(join(tmpdir(),"medicuria-errors-"));mkdirSync(join(dir,"bin"));mkdirSync(join(dir,"backups"));
  const docker=join(dir,"bin","docker");
  const write=(n)=>writeFileSync(docker,`#!/usr/bin/env bash
case "$1" in
 ps) echo "abc123 operations-core" ;;
 inspect) echo "2adff959c0017a66|${n}|false" ;;
 logs) t="$(date -u +%Y-%m-%dT%H:%M:%S.000000000Z)"; echo "$t java.lang.IllegalStateException: ${MESSAGE}"; printf '%s\\tat org.medicuria.A.b(A.java:7)\\n' "$t " ;;
esac
`);
  write(restarts);chmodSync(docker,0o755);
  const posix=(p)=>p.replaceAll("\\","/");
  const env={...process.env,HOME:posix(dir),MEDICURIA_HOSPITAL_ENV:"/none",MEDICURIA_ERROR_STATE_DIR:posix(join(dir,"state")),MEDICURIA_BACKUP_HOST_DIR:posix(join(dir,"backups")),MEDICURIA_ERROR_RECEIVER_DSN:dsn,BIN:posix(join(dir,"bin"))};
  const run=async(...args)=>{
    const p=spawn("bash",["-c",'command -v cygpath >/dev/null && BIN="$(cygpath "$BIN")"; PATH="$BIN:$PATH"; exec bash "$@"',"x",here.replaceAll("\\","/")+"../error-watch.sh",...args],{env});
    let out="";p.stdout.on("data",(d)=>out+=d);p.stderr.on("data",(d)=>out+=d);
    const [code]=await once(p,"close");return {code,out};
  };
  return {dir,run,write,status:()=>readFileSync(join(dir,"backups","status","medicuria-errors.status"),"utf8"),end:()=>rmSync(dir,{recursive:true,force:true})};
}
test("one look: the list for the platform and the event for the receiver, both without patient data",async()=>{
  const got=[];
  const receiver=createServer((q,s)=>{let b="";q.on("data",(d)=>b+=d);q.on("end",()=>{got.push({url:q.url,headers:q.headers,body:b});s.end("{}");});});
  receiver.listen(0,"127.0.0.1");await once(receiver,"listening");
  const s=server(`http://abcdef0123@127.0.0.1:${receiver.address().port}/7`);
  try{
    const r=await s.run();assert.equal(r.code,0,r.out);
    assert.match(s.status(),/^checked=2[0-9T:-]+Z\n\S+\toperations-core\t2adff959c001\tIllegalStateException\tA\.b\(A\.java:7\)\t1\t/);clean(s.status());
    assert.equal(got.length,1);assert.equal(got[0].url,"/api/7/envelope/");assert.match(got[0].headers["x-sentry-auth"],/sentry_key=abcdef0123/);
    const [head,item,event]=got[0].body.split("\n").slice(0,3).map((l)=>JSON.parse(l));
    assert.match(head.event_id,/^[0-9a-f]{32}$/);assert.equal(item.type,"event");assert.equal(event.release,"2adff959c001");assert.equal(event.exception.values[0].type,"IllegalStateException");
    assert.deepEqual(Object.keys(event).filter((k)=>["request","user","contexts","breadcrumbs","server_name"].includes(k)),[]);clean(got);
    s.write(2);assert.equal((await s.run()).code,0);assert.match(s.status(),/service_ended_and_was_restarted/);
    assert.equal((await s.run("--test")).code,0);
  }finally{receiver.close();s.end();}
});
test("a receiver that is down or outside the hospital: the list is still written and nothing is sent outside",async()=>{
  for(const [dsn,why] of [["http://abc@127.0.0.1:9/1","did not take"],["https://abc@8.8.8.8/1","outside the hospital"],["nonsense","not understood"]]){
    const s=server(dsn);
    try{const r=await s.run();assert.equal(r.code,1);assert.match(r.out,new RegExp(why));assert.match(s.status(),/IllegalStateException/);}finally{s.end();}
  }
});
test("without an address nothing is sent, and the optional receiver is never part of the hospital's own stack",async()=>{
  const s=server("");try{assert.equal((await s.run()).code,0);assert.ok(existsSync(join(s.dir,"backups","status")));}finally{s.end();}
  assert.match(readFileSync(here+"../compose.errors.yaml","utf8"),/^name: medicuria-errors$/m);
  assert.match(readFileSync(here+"../compose.errors.yaml","utf8"),/127\.0\.0\.1:8089:8000/);
});
