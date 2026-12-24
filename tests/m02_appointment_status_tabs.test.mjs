/**
 * The status filters of the appointment list use only states the service has, and their counts add up.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {APPOINTMENT_FILTERS,APPOINTMENT_FILTER_LABELS,appointmentCounts,appointmentFilterOf,appointmentMatches} from "../apps/web/components/scheduling/appointment-status.mjs";

const now=Date.parse("2026-12-09T10:00:00Z");
const future="2026-12-10T09:00:00Z",past="2026-12-08T09:00:00Z";

test("appointment filters use only the states the scheduling service has",()=>{
 const sql=readFileSync("services/scheduling-core/db/migration/V001__m02_resource_appointments.sql","utf8");
 for(const s of ["REQUESTED","CONFIRMED","ARRIVED","FULFILLED","CANCELLED","NO_SHOW"])assert.ok(sql.includes("'"+s+"'"),s);
 assert.deepEqual([...APPOINTMENT_FILTERS],["all","upcoming","confirmed","arrived","missed","cancelled","completed"]);
 for(const k of APPOINTMENT_FILTERS){assert.ok(APPOINTMENT_FILTER_LABELS.en[k]);assert.ok(APPOINTMENT_FILTER_LABELS.fr[k]);}
});

test("upcoming is requested or confirmed with a known start not yet past; missed is the service's no-show",()=>{
 assert.equal(appointmentMatches("upcoming",{status:"CONFIRMED"},future,now),true);
 assert.equal(appointmentMatches("upcoming",{status:"REQUESTED"},future,now),true);
 assert.equal(appointmentMatches("upcoming",{status:"CONFIRMED"},past,now),false);
 assert.equal(appointmentMatches("upcoming",{status:"CONFIRMED"},undefined,now),false);
 assert.equal(appointmentMatches("upcoming",{status:"ARRIVED"},future,now),false);
 assert.equal(appointmentMatches("missed",{status:"NO_SHOW"},past,now),true);
 assert.equal(appointmentMatches("missed",{status:"CONFIRMED"},past,now),false,"a past booking is not called missed until staff record the no-show");
 assert.equal(appointmentMatches("completed",{status:"FULFILLED"},past,now),true);
 assert.equal(appointmentMatches("cancelled",{status:"CANCELLED"},past,now),true);
 assert.equal(appointmentMatches("arrived",{status:"ARRIVED"},past,now),true);
});

test("counts cover every tab and unknown URL values fall back to all",()=>{
 const rows=[{status:"CONFIRMED",at:future},{status:"CONFIRMED",at:past},{status:"NO_SHOW",at:past},{status:"FULFILLED",at:past}];
 const c=appointmentCounts(rows,r=>r.at,now);
 assert.deepEqual(c,{all:4,upcoming:1,confirmed:2,arrived:0,missed:1,cancelled:0,completed:1});
 assert.equal(appointmentFilterOf("Missed"),"missed");
 assert.equal(appointmentFilterOf("<script>"),"all");
 assert.equal(appointmentFilterOf(null),"all");
});

test("appointment rows and new-record forms open in the DetailPanel, the filter lives in the URL",()=>{
 const ui=readFileSync("apps/web/components/scheduling/SchedulingWorkbench.tsx","utf8");
 assert.ok(ui.includes('import {DetailPanel} from "../ui/DetailPanel"'));
 assert.ok(ui.includes("<DetailPanel open={panelShown}"));
 assert.ok(ui.includes("APPOINTMENT_FILTER_PARAM")&&ui.includes("window.history.replaceState"));
 assert.ok(!ui.includes('location.pathname);'),"removing the patient from the address keeps the status filter");
});
