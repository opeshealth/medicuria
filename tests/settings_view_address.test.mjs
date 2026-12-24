// Audit W5-10: the laboratory and imaging settings open from the menu address ?view=settings; the pages never add their own settings tab or button for it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("the laboratory and ImagingWorkbench open their settings from ?view=settings, and the menu links to exactly that address",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 // Since 22 December 2026 the laboratory settings are the drawn test catalog, where every kind is proposed and approved.
 assert.match(page,/if\(screen\.module==="M11"\)\{\s*if\(\(searchParams\?await searchParams:\{\}\)\["view"\]==="settings"\)redirect\(LAB_PAGE_ROUTES\.catalog\);/);
 const catalog=read("apps/web/components/lab/LabDrawnPages.tsx");
 for(const kind of ["TEST","REFERENCE_INTERVAL","CRITICAL_LIMIT","REJECTION_REASON","ESCALATION_TIMER"])assert.ok(catalog.includes('"'+kind+'"'),kind);
 assert.match(catalog,/"config\/versions\/"\+id\+"\/review"/);
 const img=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 assert.match(img,/const settingsView=screen==="M12-S05"&&address\?\.get\("view"\)==="settings";/);
 assert.match(img,/settingsAllowed\?<ImagingSettings lang=\{lang\}\/>:<StateMessage kind="denied"/,"a role without access is refused, not shown the settings");
 const nav=read("apps/web/lib/app-shell/role-nav.json");
 // Since 22 December 2026 (33234cd2b) the imaging settings have their drawn page; the old address above still opens for saved links.
 for(const href of ["/workforce/laboratory/laboratory-orders?view=settings","/workforce/radiology/settings"])assert.ok(nav.includes('"href": "'+href+'"'),href);
});
