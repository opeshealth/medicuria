/**
 * Clinical work does not start in production when a patient, visit, audit or session guard is missing, or when a demonstration bypass is
 * set.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {requireClinicalIdentitySafety,ClinicalIdentitySafetyError} from "../apps/web/lib/clinical-identity-safety.mjs";
const env={
 MEDICURIA_RUNTIME_MODE:"production",
 MEDICURIA_ROLE_POLICY_JSON:JSON.stringify({tenantId:"11111111-1111-4111-8111-111111111111",version:1,roles:{nurse:["patient:view"]}}),
 MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.medicuria.org/",
 MEDICURIA_EXPECTED_TENANT_ID:"11111111-1111-4111-8111-111111111111",
 MEDICURIA_EXPECTED_FACILITY_ID:"22222222-2222-4222-8222-222222222222",
 MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION:"1",
 MEDICURIA_REQUIRE_PATIENT_DISCLOSURE:"1",
 MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1",
 MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN:"1",
 MEDICURIA_REQUIRE_UPSTREAM_NO_STORE:"1",
 MEDICURIA_AUDIT_DENIED_PATIENT_DISCLOSURE:"1",
 MEDICURIA_AUDIT_DENIED_ENCOUNTER_DISCLOSURE:"1"
};
const deny=obj=>assert.throws(()=>requireClinicalIdentitySafety(obj),ClinicalIdentitySafetyError);
test("B0054 explicitly enabled clinical identity security gates are immutable",()=>{
 const r=requireClinicalIdentitySafety(env);
 assert.deepEqual(r,{mode:"production",patientDisclosureRequired:true,
  encounterDisclosureRequired:true,opaqueStaffReauthorizationRequired:true,denialAuditingRequired:true});
 assert.equal(Object.isFrozen(r),true);
 assert.equal(requireClinicalIdentitySafety({...env,MEDICURIA_RUNTIME_MODE:"staging"}).mode,"staging");
});
test("B0054 any missing/disabled patient, encounter, audit or opaque session guard prevents production startup",()=>{
 for(const name of [
 "MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION","MEDICURIA_REQUIRE_PATIENT_DISCLOSURE",
 "MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE","MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN","MEDICURIA_REQUIRE_UPSTREAM_NO_STORE","MEDICURIA_AUDIT_DENIED_PATIENT_DISCLOSURE",
 "MEDICURIA_AUDIT_DENIED_ENCOUNTER_DISCLOSURE"
 ])for(const state of ["0",undefined,"true","false"])deny({...env,[name]:state});
});
test("B0054 demo and legacy cookie bypass flags are rejected even if set to false",()=>{
 for(const name of ["MEDICURIA_ALLOW_DEMO_SESSIONS","MEDICURIA_ALLOW_LEGACY_STAFF_COOKIE",
  "MEDICURIA_ALLOW_UNVERIFIED_STAFF"])
  for(const value of ["0","1","false"])deny({...env,[name]:value});
});
test("B0054 no guessed mode, local HTTP cell or swapped tenant/facility can start",()=>{
 for(const val of ["dev","test",undefined,"demo"])deny({...env,MEDICURIA_RUNTIME_MODE:val});
 for(const url of ["http://clinical.medicuria.org/","https://localhost/",
   "https://clinical.medicuria.org:8443/","https://clinical.medicuria.org/internal",
   "https://127.0.0.1/","https://evil.example/"])deny({...env,MEDICURIA_TRUSTED_CELL_ORIGIN:url});
 deny({...env,MEDICURIA_EXPECTED_TENANT_ID:"fake"});
 deny({...env,MEDICURIA_EXPECTED_FACILITY_ID:"fake"});
});
