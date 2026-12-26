/**
 * A bed that is out of service is never shown to the doctor as free, not counted as free and not offered for an admission; the refusal has plain words.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bedKind} from "../apps/web/lib/beds/bed-kind.ts";
import {serverMessage} from "../apps/web/lib/clinical/server-message.ts";
const page=readFileSync(new URL("../apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx",import.meta.url),"utf8");
const bed={status:"IN_SERVICE",assignmentId:null,reserved:false,evs:"CLEAN"};

test("a bed that is not in service is out, whatever else is known of it, but a patient in it stays visible",()=>{
 assert.equal(bedKind(bed),"free");
 assert.equal(bedKind({...bed,status:"OUT_OF_SERVICE"}),"out");
 assert.equal(bedKind({...bed,status:"OUT_OF_SERVICE",evs:"DIRTY"}),"out");
 assert.equal(bedKind({...bed,status:"OUT_OF_SERVICE",reserved:true}),"out");
 assert.equal(bedKind({...bed,status:""}),"out","an unknown state is not offered");
 assert.equal(bedKind({...bed,status:"OUT_OF_SERVICE",assignmentId:"a"}),"occupied");
 assert.equal(bedKind({...bed,reserved:true}),"reserved");
 assert.equal(bedKind({...bed,status:"RESERVED",reserved:true}),"reserved");
 assert.equal(bedKind({...bed,evs:"IN_PROGRESS"}),"cleaning");
});

test("the doctor's ward page uses that rule and offers no admission on a bed out of service",()=>{
 assert.match(page,/const kind=bedKind,/);
 assert.match(page,/kind\(drawer\.b\)==="out"\?<>/);
 assert.match(page,/out:"Out of service"/);assert.match(page,/out:"Hors service"/);
});

test("the refusal says what to do, without a support code",()=>{
 assert.equal(serverMessage("bed_out_of_service","en"),"This bed is out of service. Choose another free bed.");
 assert.equal(serverMessage("bed_out_of_service","fr"),"Ce lit est hors service. Choisissez un autre lit libre.");
});

test("signing a death record shows that it is working and then says that it is saved",()=>{
 assert.match(page,/busy=\{busy\} onClick=\{sign\}>\{t\.signDeath\}/);
 assert.match(page,/setSaved\(t\.deathSaved/);assert.match(page,/\{saved&&<p role="status">\{saved\}<\/p>\}[^\n]*\r?\n  <Acts>.*signDeath/,"the answer stands beside the button, also when the preview is open");
});
