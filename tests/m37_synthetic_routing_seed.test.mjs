// The SYNTHETIC M37 role routing seed: shifts cover now, everything goes through the APIs, and the two-person rule is met by two people.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {readFileSync} from "node:fs";
import {seed,shiftWindows,ROLE,TEMPLATE} from "../deploy/synthetic/init/seed-m37-routing.mjs";

const P="11111111-1111-4111-8111-111111111111",A="22222222-2222-4222-8222-222222222222",S="33333333-3333-4333-8333-333333333333";
const STAFF="44444444-4444-4444-8444-444444444444",ESC="55555555-5555-4555-8555-555555555555",FAC="66666666-6666-4666-8666-666666666666";

test("shift windows: the first covers now, none is longer than 24 hours, and they are consecutive", () => {
 const now=Date.parse("2026-12-04T10:00:00Z"),w=shiftWindows(now,7);
 assert.equal(w.length,7);
 assert.ok(Date.parse(w[0].startsAt)<=now&&Date.parse(w[0].endsAt)>now);
 for(let i=0;i<w.length;i++){
  const d=Date.parse(w[i].endsAt)-Date.parse(w[i].startsAt);assert.ok(d>0&&d<=86400_000);
  if(i)assert.equal(w[i].startsAt,w[i-1].endsAt);
 }
 assert.ok(Date.parse(w[6].endsAt)>now+6*86400_000);
});

function fakeStack(){
 const state={resources:[],map:[],shifts:[],templates:[],routes:[],calls:[]};
 const server=http.createServer(async(req,res)=>{
  let raw="";for await(const c of req)raw+=c;
  const url=new URL(req.url,"http://x"),send=(st,b)=>{res.writeHead(st,{"Content-Type":"application/json"});res.end(b===undefined?"":JSON.stringify(b));};
  if(url.pathname==="/token"){const f=new URLSearchParams(raw);assert.equal(f.get("medicuria_facility"),FAC);
   const who={"seed-p":P,"seed-a":A,"seed-s":S}[f.get("client_id")];return who?send(200,{access_token:"t."+who+".x"}):send(401,{error:"invalid_client"});}
  const actor=(req.headers.authorization??"").split(".")[1],body=raw?JSON.parse(raw):undefined;
  state.calls.push({actor,method:req.method,path:url.pathname});
  if(req.method!=="GET")assert.ok(req.headers["idempotency-key"],"every write carries an idempotency key");
  const m2="/api/v1/scheduling",m37="/api/v1/operations/connectors/M37";
  if(url.pathname===m2+"/staff-resources"&&req.method==="GET")return send(200,{items:state.map});
  if(url.pathname===m2+"/resources"){assert.equal(actor,S);const id="77777777-7777-4777-8777-77777777777"+state.resources.length;state.resources.push({id,...body});return send(201,{id,status:"ACTIVE",version:1});}
  if(url.pathname===m2+"/staff-resources"){state.map.push({staffRef:body.staffRef,resourceId:body.resourceId,active:true,version:1});return send(201,{id:body.staffRef});}
  if(url.pathname===m2+"/roster/shifts"&&req.method==="GET"){const at=Date.parse(url.searchParams.get("from"));
   return send(200,{resourceId:url.searchParams.get("resourceId"),shifts:state.shifts.filter(s=>s.resourceId===url.searchParams.get("resourceId")&&Date.parse(s.startsAt)<=at&&Date.parse(s.endsAt)>at)});}
  if(url.pathname===m2+"/roster/shifts"){state.shifts.push(body);return send(201,{id:body.sourceEventId});}
  if(url.pathname===m37+"/templates"){assert.equal(actor,P);state.templates.push({...body,version:1,by:actor,active:false});return send(200,{version:1});}
  if(url.pathname===m37+"/templates/activate"){const t=state.templates.find(x=>x.locale===body.locale);if(t.by===actor)return send(409,{error:"maker_checker_required"});t.active=true;return send(204);}
  if(url.pathname===m37+"/role-routes"&&req.method==="GET")return send(200,state.routes);
  if(url.pathname===m37+"/role-routes"){const version=state.routes.length+1;state.routes.push({roleKey:body.roleKey,version,resourceIds:body.resourceIds,escalationRef:body.escalationRef,status:"PROPOSED",proposedBy:actor,approvedBy:null});return send(200,{version});}
  if(url.pathname===m37+"/role-routes/activate"){const r=state.routes.find(x=>x.version===body.version);if(r.proposedBy===actor)return send(409,{error:"maker_checker_required"});r.status="ACTIVE";r.approvedBy=actor;return send(204);}
  send(404,{error:"not_found"});
 });
 return {state,server};
}

test("the seed goes through the M02 and M37 APIs with two different people and is safe to run again", async () => {
 const {state,server}=fakeStack();
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port;
 const cfg={issuer:base,facility:FAC,proposer:{client:"seed-p",secret:"x",actor:P},activator:{client:"seed-a",secret:"x",actor:A},scheduler:{client:"seed-s",secret:"x",actor:S},onDuty:[STAFF],escalation:ESC};
 try{
  const now=Date.now(),out=await seed(cfg,{schedulingBase:base,operationsBase:base,now,log:()=>{}});
  assert.equal(state.resources.length,1);assert.equal(state.resources[0].resourceType,"PROVIDER");
  assert.deepEqual(state.map,[{staffRef:STAFF,resourceId:out.resourceId,active:true,version:1}]);
  assert.equal(state.shifts.length,45);assert.ok(state.shifts.every(s=>s.staffRef===STAFF&&s.source==="synthetic-seed"));
  assert.ok(state.shifts.some(s=>Date.parse(s.startsAt)<=now&&Date.parse(s.endsAt)>now),"a shift covers now");
  assert.deepEqual(state.templates.map(t=>[t.templateRef,t.locale,t.active]),[[TEMPLATE,"en",true],[TEMPLATE,"fr",true]]);
  assert.equal(state.routes.length,1);
  const r=state.routes[0];
  assert.equal(r.roleKey,ROLE);assert.equal(r.status,"ACTIVE");assert.deepEqual(r.resourceIds,[out.resourceId]);assert.equal(r.escalationRef,"staff:"+ESC);
  assert.equal(r.proposedBy,P);assert.equal(r.approvedBy,A);
  // the proposer tried to activate its own proposal first and was refused
  assert.ok(state.calls.some(c=>c.actor===P&&c.path.endsWith("/role-routes/activate")));
  // a second run adds no resource, map, shift or route
  await seed(cfg,{schedulingBase:base,operationsBase:base,now:now+60_000,log:()=>{}});
  assert.equal(state.resources.length,1);assert.equal(state.map.length,1);assert.equal(state.shifts.length,45);assert.equal(state.routes.length,1);
 }finally{server.close();}
});

test("the synthetic stack wires the seed, the roster token and no SQL shortcut for M37", () => {
 const seedSh=readFileSync("deploy/synthetic/init/seed.sh","utf8"),secrets=readFileSync("deploy/synthetic/init/secrets.sh","utf8");
 const e2e=readFileSync("deploy/synthetic/compose.e2e.yaml","utf8"),up=readFileSync("deploy/synthetic/e2e/up-e2e.sh","utf8"),cat=readFileSync("deploy/synthetic/init/personas.catalog","utf8");
 assert.ok(!/notification_templates|notification_role_routes/.test(seedSh),"no M37 template or route is written with SQL");
 assert.ok(/^M37\|routeproposer\|[^|]+\|operations\|[^\n]*m37:approve/m.test(cat)&&/^M37\|routeactivator\|[^|]+\|operations\|[^\n]*m37:activate/m.test(cat));
 const prop=cat.match(/^M37\|routeproposer\|.*$/m)[0],act=cat.match(/^M37\|routeactivator\|.*$/m)[0];
 assert.ok(!prop.includes("m37:activate")&&!act.includes("m37:approve"),"neither persona holds both halves");
 assert.ok(secrets.includes("persona_sub routeproposer")&&secrets.includes("persona_sub routeactivator"));
 assert.ok(/medicuria-synthetic-m37-roster\|%s\|medicuria-synthetic-scheduling\|%s\|%s\|m02:read\|/.test(secrets),"the roster reader holds m02:read only");
 assert.ok(e2e.includes("MEDICURIA_OPS_NOTIFY_ROSTERURL: https://scheduling-api-synthetic.test:8443")&&e2e.includes("MEDICURIA_OPS_NOTIFY_ROSTERTOKENDIR: /run/medicuria-roster"));
 assert.ok(/target: \/run\/medicuria-roster, read_only: true/.test(e2e));
 assert.ok(up.includes("run --rm --no-deps m37-seed")&&up.indexOf("m37-seed")>up.indexOf("--no-deps seed"));
 assert.ok(up.includes("up -d --no-build m37-roster-token"));
});
