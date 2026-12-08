// Audit W5-10: the laboratory and imaging settings open from the menu address ?view=settings; the pages never add their own settings tab or button for it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("LabWorkbench and ImagingWorkbench open their settings view from ?view=settings, and the menu links to exactly that address",()=>{
 const lab=read("apps/web/components/lab/LabWorkbench.tsx");
 assert.match(lab,/useSearchParams\(\)/);
 assert.match(lab,/address\?\.get\("view"\)==="settings"\?"settings":undefined/);
 assert.match(lab,/useEffect\(\(\)=>\{setNotice\(null\);setSettings\(view==="settings"\);\},\[screen,view\]\)/,"a later change of the address is followed");
 assert.match(lab,/settings\?<LabSettings /);
 const img=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 assert.match(img,/const settingsView=screen==="M12-S05"&&address\?\.get\("view"\)==="settings";/);
 assert.match(img,/settingsAllowed\?<ImagingSettings lang=\{lang\}\/>:<StateMessage kind="denied"/,"a role without access is refused, not shown the settings");
 const nav=read("apps/web/lib/app-shell/role-nav.json");
 for(const href of ["/workforce/laboratory/laboratory-orders?view=settings","/workforce/radiology/study-viewer-launch?view=settings"])assert.ok(nav.includes('"href": "'+href+'"'),href);
});
