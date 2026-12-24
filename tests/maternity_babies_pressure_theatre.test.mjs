// The maternity and theatre repairs of 23 December 2026: what the screens may ask for, and that each new rule exists on both sides.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as specialty from "../apps/web/lib/specialty/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const OPS="services/operations-core/",CLI="services/clinical-core/";
const P="11111111-1111-4111-8111-11111111111A";

test("specialty episodes can be asked for one patient, and for nothing that is not a patient number",()=>{
 assert.equal(specialty.scopedQuery("GET",new URLSearchParams("limit=100&patient="+P))?.get("patient"),P.toLowerCase());
 assert.equal(specialty.scopedQuery("GET",new URLSearchParams("patient=x")),null);
 assert.equal(specialty.scopedQuery("GET",new URLSearchParams("patientId="+P)),null);
 assert.match(read("services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java"),/e\.patient_ref=\?/);
});

test("a theatre case can be closed without a ward handover, from the screen to the database",()=>{
 const sql=read(OPS+"db/migration/V1331__m14_emergency_room_exception_and_closing.sql"),java=read(OPS+"src/main/java/org/medicuria/operations/M14Service.java");
 for(const how of ["DIED","INTENSIVE_CARE","TRANSFERRED","ABANDONED"]){assert.ok(sql.includes("'"+how+"'"),how);assert.ok(java.includes('"'+how+'"'),how);}
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/closure/);
 assert.match(read(OPS+"src/main/java/org/medicuria/operations/M14Api.java"),/cases\/\{id\}\/closure/);
});

test("the two emergency rules are settings the service and the database both read",()=>{
 const sql=read(OPS+"db/migration/V1331__m14_emergency_room_exception_and_closing.sql"),java=read(OPS+"src/main/java/org/medicuria/operations/FacilitySettings.java"),reg=read("registers/facility-settings.d/theatre-emergency.json");
 for(const key of ["theatre_exception_before_confirmation","theatre_emergency_may_displace"])for(const [where,text] of [["sql",sql],["java",java],["register",reg]])assert.ok(text.includes(key),key+" "+where);
});

test("a birth of twins is one delivery and an antenatal visit is charged once",()=>{
 const worker=read(OPS+"src/main/java/org/medicuria/operations/billing/ChargeCaptureWorker.java");
 assert.match(worker,/baby_number=1/);assert.match(worker,/ANTENATAL/);
 assert.match(read(OPS+"db/migration/V1332__m19_antenatal_visit_is_a_billable_service.sql"),/ANTENATAL/);
});

test("the locked checksum of the maternity migration is the file's own",async()=>{
 const {createHash}=await import("node:crypto");
 const name="V1242__m10_maternity_babies_pressure_and_closures.sql";
 const sum=createHash("sha256").update(read(CLI+"db/migration/"+name).replace(/\r\n/g,"\n")).digest("hex");
 assert.ok(read("registers/migration-sha256-lock.json").includes('"'+name+'": "'+sum+'"'));
});
