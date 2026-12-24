/**
 * Staff screens show times in the hospital's time zone, not in that of the browser.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("apps/web/"+p,"utf8");
// Staff screens that showed the browser clock now show the facility time zone (M02) in the hospital format (M29) through showTime.
const SCREENS=["components/hr/GateAttendance.tsx","components/forms-and-documents/DocumentPrintPanel.tsx","components/forms-and-documents/DocumentSigningPanel.tsx","components/signing/PractitionerRegistry.tsx",
 "components/signing/SigningSettings.tsx","app/workforce/clinical/ClinicalReadWorkspace.tsx","components/beds/BedBoard.tsx","components/devices-and-gateways/M36Workbench.tsx",
 "components/consultation/ArrivalDesk.tsx","components/triage/EmergencyIntakeWorkbench.tsx","app/workforce/clinical/TriageQueueWorkspace.tsx"];
test("staff screens use showTime with the facility zone, not the browser clock",()=>{
 for(const f of SCREENS){const s=read(f);assert.ok(s.includes("showTime(")&&s.includes("useFacilityProfile()"),f);assert.ok(!/toLocale(Date|Time)?String\(/.test(s),f);}
 assert.ok(read("components/signing/Signatures.tsx").includes("showTime(v)"));
});
// 22 Dec 2026, training: the triage nurse's home kept the server's UTC time (one hour behind in Douala), because its greeting is never corrected on the first picture.
test("the emergency home is drawn on the hospital clock once it runs in the browser",()=>{
 const s=read("components/dashboards/triage/emergency/EmergencyWorkspace.tsx");
 assert.ok(s.includes("useFacilityProfile()"));assert.match(s,/<HomeView key=\{inBrowser\?"browser":"server"\}\/>/);assert.match(s,/names,now,zone,/);
});
