/**
 * Every clinical route that changes something checks that the request came from our own page.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {writeEncounterStateCommand} from "../apps/web/lib/encounter-state-commands.mjs";
import {writeEncounterProvisioning} from "../apps/web/lib/encounter-provisioning.mjs";
import {writeAdtEncounterCommand,writeWardPrivilegeGrant} from "../apps/web/lib/adt-commands.mjs";
import {writeEmergencyIntake} from "../apps/web/lib/triage-emergency-intake.mjs";
import {writeTriageCommand} from "../apps/web/lib/triage-connected.mjs";
import {writeNoteCommand} from "../apps/web/lib/longitudinal-note-commands.mjs";
import {writeObservationCommand} from "../apps/web/lib/longitudinal-observation-commands.mjs";
import {writeLifecycleCommand} from "../apps/web/lib/longitudinal-observation-lifecycle.mjs";
import {proposePolicy,decidePolicy,reenterQuarantine,resolveQuarantine} from "../apps/web/lib/observation-governance.mjs";
import {handleAllergyRequest} from "../apps/web/lib/allergies/allergy-bff.mjs";

const WEB="https://web.hospital.internal",A="a4444444-4444-4444-8444-444444444444",B="b5555555-5555-4555-8555-555555555555";
const env={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.hospital.internal",MEDICURIA_M07_ENABLED:"true",MEDICURIA_M07_AUTHORIZATION_REF:"SYNTHETIC-AUTH-REF-0001"};
const routes={
 "encounter-commands":(r,o)=>writeEncounterStateCommand(r,A,B,o),
 provision:(r,o)=>writeEncounterProvisioning(r,A,B,o),
 "adt-commands":(r,o)=>writeAdtEncounterCommand(r,A,B,o),
 "staff-grants":(r,o)=>writeWardPrivilegeGrant(r,A,o),
 "emergency-intake":(r,o)=>writeEmergencyIntake(r,o),
 "triage-commands":(r,o)=>writeTriageCommand(r,A,B,o),
 "note-commands":(r,o)=>writeNoteCommand(r,A,B,o),
 "observation-commands":(r,o)=>writeObservationCommand(r,A,B,o),
 "observation-lifecycle":(r,o)=>writeLifecycleCommand(r,A,B,o),
 "policy-propose":(r,o)=>proposePolicy(r,o),
 "policy-decide":(r,o)=>decidePolicy(r,A,"activate",o),
 "quarantine-reenter":(r,o)=>reenterQuarantine(r,A,o),
 "quarantine-resolve":(r,o)=>resolveQuarantine(r,A,o),
 allergies:(r,o)=>handleAllergyRequest(r,"record",A,"{}",o)
};
const TOKEN="c".repeat(40),GOOD="__Host-synq_ops_csrf="+TOKEN;
const cases=[
 ["no token at all",{}],
 ["cookie without header",{cookie:GOOD}],
 ["header without cookie",{"x-synq-ops-csrf":TOKEN}],
 ["header differs from cookie",{cookie:GOOD,"x-synq-ops-csrf":"d".repeat(40)}],
 ["a short matching token",{cookie:"__Host-synq_ops_csrf=abc","x-synq-ops-csrf":"abc"}],
 ["two cookies",{cookie:GOOD+"; __Host-synq_ops_csrf="+"d".repeat(40),"x-synq-ops-csrf":TOKEN}]
];
for(const [name,route] of Object.entries(routes))for(const [label,headers] of cases)test(`${name}: ${label} is refused before any upstream call`,async()=>{
 let calls=0;
 const r=new Request(WEB+"/x",{method:"POST",headers:{origin:WEB,"content-type":"application/json",...headers},body:"{}"});
 const res=await route(r,{env,fetcher:async()=>{calls++;throw new Error("unreachable");},sessionResolver:async()=>{calls++;throw new Error("unreachable");}});
 assert.equal(res.status,403);
 assert.equal((await res.json()).code,"csrf_denied");
 assert.equal(calls,0);
});

// Read-only POST routes carry search criteria in the body. They keep their Origin check and change no state.
const READ_ONLY=new Set(["patient-lookup","triage/annotations/[patientId]","triage/views/[patientId]"]);
const CHECKED=/csrfMatches|mutationPreflight/;
function routeFiles(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?routeFiles(path.join(dir,e.name)):e.name==="route.ts"?[path.join(dir,e.name)]:[]);}
test("every state-changing clinical route uses a writer that checks CSRF",()=>{
 const root="apps/web/app/api/clinical";let writers=0;
 for(const file of routeFiles(root)){
  const source=fs.readFileSync(file,"utf8");
  if(!/function POST|function PUT|function PATCH|function DELETE/.test(source))continue;
  const relative=path.relative(root,path.dirname(file)).replaceAll("\\","/");
  if(READ_ONLY.has(relative))continue;
  const lib=source.match(/from "([^"]*lib\/[^"]+\.mjs)"/);
  assert.ok(lib,"no writer module: "+file);
  assert.match(fs.readFileSync(path.resolve(path.dirname(file),lib[1]),"utf8"),CHECKED,file);
  writers++;
 }
 assert.ok(writers>=13,"found "+writers);
});
