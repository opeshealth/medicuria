// M25 dispatch board / trip timeline - web integration guards. Static + behavioural checks of the proxy allow-list and the read-only panel
// mounted on the EXISTING canonical screens (no new route).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const panel=read("apps/web/components/transport/TransportBoardPanel.tsx");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const uuidSrc=proxy.match(/const uuid="(.*)";/)[1];

test("proxy exposes only the two M25 transport READ routes and no transport write",()=>{
 const m=proxy.match(/const m25Reads=new RegExp\("(.*?)"\+uuid\+"(.*?)"\);/);
 assert.ok(m);
 const re=new RegExp(m[1]+uuidSrc+m[2]);
 const id="11111111-1111-4111-8111-111111111111";
 assert.ok(re.test("M25/transport/board")&&re.test("M25/transport/trips/"+id+"/timeline"));
 for(const bad of ["M25/transport/trips/"+id+"/costs","M25/transport/trips/"+id+"/events","M25/transport/trips/"+id+"/dispatch-response",
  "M25/transport/reports/utilization","M25/transport/board/x","M25/transport/trips/x/timeline","M21/transport/board","m25/transport/board"])
  assert.ok(!re.test(bad),bad);
 // M25 registers its routes in its own extension slot of the shared proxy (read list only, never the POST list)
 const slot=proxy.slice(proxy.indexOf("// ===== proxy slot M25 begin ====="),proxy.indexOf("// ===== proxy slot M25 end ====="));
 assert.ok(slot.includes("extraGet.push(m25Reads)")&&!slot.includes("extraPost"));
 const getLine=proxy.split("\n").find(l=>l.includes('if(method==="GET")return'));
 assert.ok(getLine.includes("extraGet.some(r=>r.test(path))"));
 const postLine=proxy.split("\n").find(l=>l.trim().startsWith("return listing.test(path)||transitions.test(path)"));
 assert.ok(postLine&&!postLine.includes("m25"),"no M25 transport route is writable through the browser proxy");
 assert.ok(slot.includes('p==="M25/transport/board"')&&slot.includes('keys:["staleAfterMinutes"]'));
});
test("the panel is read-only, sends no client-side scope and states loading, denied and unavailable",()=>{
 assert.ok(!/method\s*:\s*["']POST|["']PUT["']|["']PATCH["']|["']DELETE["']/.test(panel));
 assert.ok(!panel.includes("dangerouslySetInnerHTML")&&!panel.includes("innerHTML"));
 assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(panel));
 assert.ok(!/cell|facility/i.test(panel.replace(/Facility|facility acceptance|receiving-facility|facility proof|établissement/g,"")),"tenant scope never comes from the browser");
 for(const s of ["loading","denied","unavailable"])assert.ok(panel.includes('"'+s+'"'));
 assert.ok(panel.includes('credentials:"same-origin"')&&panel.includes('cache:"no-store"')&&panel.includes("/api/operations/proxy/M25/transport/"));
 for(const t of ["NO_FIX","STALE","CURRENT","NOT_CONFIGURED"])assert.ok(panel.includes(t),t);
 assert.ok(panel.includes("uuid.test(input.trim())"),"trip id is validated before it is requested");
});
test("the panel is mounted on the existing M25 screens only and the proof fields are on the existing forms",()=>{
 assert.ok(page.includes("TransportBoardPanel screenId={opsScreen.id}")&&page.includes('operationsModule.id==="M25"'));
 assert.ok(panel.includes('"M25-S01"')&&panel.includes('"M25-S04"')&&panel.includes('"M25-S05"'));
 assert.ok(flows["M25-S01"].fields.includes("transferKind"));
 assert.ok(flows["M25-S04"].fields.includes("consentRef")&&flows["M25-S04"].fields.includes("receivingFacilityRef"));
});
