import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync("apps/web/"+p,"utf8");
// Staff screens that showed the browser clock now show the facility time zone (M02) in the hospital format (M29) through showTime.
const SCREENS=["components/hr/GateAttendance.tsx","components/m31/DocumentPrintPanel.tsx","components/m31/DocumentSigningPanel.tsx","components/signing/PractitionerRegistry.tsx",
 "components/signing/SigningSettings.tsx","app/workforce/clinical/ClinicalReadWorkspace.tsx","components/app-shell/WorkspaceOverview.tsx","components/beds/BedBoard.tsx","components/m36/M36Workbench.tsx"];
test("staff screens use showTime with the facility zone, not the browser clock",()=>{
 for(const f of SCREENS){const s=read(f);assert.ok(s.includes("showTime(")&&s.includes("useFacilityProfile()"),f);assert.ok(!/toLocale(Date|Time)?String\(/.test(s),f);}
 assert.ok(read("components/signing/Signatures.tsx").includes("showTime(v)"));
});
