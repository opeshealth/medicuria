import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
// Static wiring checks of the synthetic M06 service principals, the seeded M37 template and the chart's shared-actor refusal. It runs no stack.
const read=p=>readFileSync(p,"utf8").replace(/\r\n/g,"\n");
const secrets=read("deploy/synthetic/init/secrets.sh"),seed=read("deploy/synthetic/init/seed.sh"),compose=read("deploy/synthetic/compose.e2e.yaml");
const helpers=read("deploy/production/chart/medicuria/templates/_helpers.tpl");
const CLIENTS={"m06-content":["medicuria-synthetic-content","m30:activation_read,m30:package_read","M06CONTENT"],
 "m06-devices":["medicuria-synthetic-operations","m36:read","M06DEVICES"],"m06-alerts":["medicuria-synthetic-operations","m37:create","M06ALERTS"]};

test("each M06 connection is its own issuer client with only its own permissions and actor",()=>{
 const actors=new Set();
 for(const [slug,[aud,perms,actor]] of Object.entries(CLIENTS)){
  const line=secrets.split("\n").find(l=>l.includes(`'medicuria-synthetic-${slug}|`));
  assert.ok(line,slug);
  assert.ok(line.includes(`|${aud}|%s|%s|${perms}|%s\\n'`),slug+" audience and permissions");
  assert.ok(line.trimEnd().endsWith(`"$${actor}" >> "$OUT/issuer/service_clients"`),slug+" actor");
  assert.match(secrets,new RegExp(`${actor}=\\$\\(uuid\\)`));actors.add(actor);
  const prefix=`MEDICURIA_${slug.replace("-","_").toUpperCase()}_`;
  for(const k of ["ORIGIN","ISSUER","AUDIENCE","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE"])assert.ok(compose.includes(`      ${prefix}${k}: `),prefix+k);
  assert.ok(compose.includes(`${prefix}AUDIENCE: ${aud}`));assert.ok(compose.includes(`${prefix}CLIENT_ID: medicuria-synthetic-${slug}`));
  assert.ok(secrets.includes(`${prefix}SERVICE_ACTOR_ID='%s'`),prefix+"SERVICE_ACTOR_ID");
  assert.ok(secrets.includes(`"$OUT/clinical-core/${slug.replace("-","_")}_client_secret"`));
 }
 assert.equal(actors.size,3);
 assert.ok(secrets.includes("$M06DEVICES|m36:read\n$M06ALERTS|m37:create\n"),"operations-core admits exactly these grants");
 assert.ok(!/\$M06CONTENT\|/.test(secrets),"clinical-content-core reads permissions from the token; no operations grant");
});

test("the synthetic M37 template exists in English and French, carries identifiers only and is activated through M37 by two people",async()=>{
 const {TEMPLATES,TEMPLATE}=await import("../deploy/synthetic/init/seed-m37-routing.mjs");
 assert.equal(TEMPLATE,"M06_CRITICAL_OBSERVATION");
 assert.deepEqual(Object.keys(TEMPLATES).sort(),["en","fr"]);
 for(const b of Object.values(TEMPLATES)){assert.ok(b.includes("{{reference}}"),b);assert.ok(!/patient|\d{6,}|value|mmol|bpm/i.test(b),b);}
 assert.ok(!seed.includes("notification_templates"),"the template is no longer written already active with SQL");
});

test("the chart refuses two optional connections that share a service actor id",()=>{
 assert.ok(helpers.includes("share serviceActorId: each connection needs its own service principal"));
 assert.match(helpers,/\$id := lower \(toString \(index \$v \$key\)\.serviceActorId\)/);
});
