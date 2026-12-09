// M25 dispatch board / trip timeline - web integration guards. Static + behavioural checks of the proxy allow-list and the read-only panel
// mounted on the EXISTING canonical screens (no new route).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {langText} from "./helpers/ops_lang_text.mjs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
const panel=read("apps/web/components/transport/TransportBoardPanel.tsx");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const uuidSrc=proxy.match(/const uuid="(.*)";/)[1];

test("proxy M25 slot allow-list: board/timeline reads, event/exception reads, and only the documented writes (no costs, utilization or provider callback)",()=>{
 const slot=proxy.slice(proxy.indexOf("// ===== proxy slot M25 begin ====="),proxy.indexOf("// ===== proxy slot M25 end ====="));
 const grab=name=>{const m=slot.match(new RegExp("const "+name+"=new RegExp\((.*?)\);"));assert.ok(m,name);return new Function("uuid","m25Trip","return new RegExp("+m[1]+")")(uuidSrc,"^M25/transport/trips/"+uuidSrc+"/");};
 const reads=grab("m25Reads"),extraReads=grab("m25ExtraReads"),writes=grab("m25Writes");
 const id="11111111-1111-4111-8111-111111111111";
 assert.ok(reads.test("M25/transport/board")&&reads.test("M25/transport/trips/"+id+"/timeline"));
 for(const bad of ["M25/transport/trips/"+id+"/events","M25/transport/board/x","M25/transport/trips/x/timeline","M21/transport/board","m25/transport/board"])
  assert.ok(!reads.test(bad),bad);
 assert.ok(extraReads.test("M25/transport/trips/"+id+"/events")&&extraReads.test("M25/transport/exceptions"));
 for(const t of ["dispatch-response","events","exceptions"])assert.ok(writes.test("M25/transport/trips/"+id+"/"+t),t);
 assert.ok(writes.test("M25/transport/exceptions/"+id+"/resolve")&&!writes.test("M25/transport/exceptions"),"the exception list is read-only");
 for(const bad of ["M25/transport/trips/"+id+"/costs","M25/transport/reports/utilization","M25/transport/exceptions/x/resolve",
  "M25/transport/trips/"+id+"/exceptions/x","M25/transport/trips/x/events","M21/transport/trips/"+id+"/events","m25/transport/trips/"+id+"/events",
  "provider-callbacks/M25/p/c/f","connectors/M25/vehicles/positions"])
  assert.ok(!writes.test(bad)&&!extraReads.test(bad)&&!reads.test(bad),bad);
 assert.ok(slot.includes("extraGet.push(m25Reads)")&&slot.includes("extraGet.push(m25ExtraReads)")&&slot.includes("extraPost.push(m25Writes)"));
 assert.ok(slot.includes('keys:["staleAfterMinutes"]')&&slot.includes('keys:["state","tripId"]'));
 assert.ok(slot.includes("invalid_state")&&slot.includes("invalid_filter"),"exception list filters are validated before forwarding");
 const postLine=proxy.split("\n").find(l=>l.trim().startsWith("return listing.test(path)||transitions.test(path)"));
 assert.ok(postLine&&!postLine.includes("m25"),"M25 writes are registered only through the slot extension list");
});
test("the panel is read-only, sends no client-side scope and states loading, denied and unavailable",()=>{
 assert.ok(!/method\s*:\s*["']POST|["']PUT["']|["']PATCH["']|["']DELETE["']/.test(panel));
 assert.ok(!panel.includes("dangerouslySetInnerHTML")&&!panel.includes("innerHTML"));
 assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(panel));
 // "cell" must start a word: the status code CANCELLED (board column "Completed / Closed") contains the letters but is not a scope.
 assert.ok(!/(?<![a-z])cell|facility/i.test(panel.replace(/lib\/facility-profile|Facility|facility acceptance|receiving-facility|facility proof|établissement/g,"")),"tenant scope never comes from the browser");
 for(const s of ["loading","denied","unavailable"])assert.ok(panel.includes('"'+s+'"'));
 assert.ok(panel.includes('credentials:"same-origin"')&&panel.includes('cache:"no-store"')&&panel.includes("/api/operations/proxy/M25/transport/"));
 for(const t of ["NO_FIX","STALE","CURRENT","NOT_CONFIGURED"])assert.ok(panel.includes(t),t);
 assert.ok(panel.includes("onClick={()=>setTrip(id)}")&&!panel.includes('name="tripId"'),"the trip is chosen from the board list, never typed");
});
test("the panel is mounted on the existing M25 screens only and the proof fields are on the existing forms",()=>{
 assert.ok(page.includes("TransportBoardPanel screenId={opsScreen.id}")&&page.includes('operationsModule.id==="M25"'));
 assert.ok(panel.includes('"M25-S01"')&&panel.includes('"M25-S04"')&&panel.includes('"M25-S05"'));
 assert.ok(flows["M25-S01"].fields.includes("transferKind"));
 assert.ok(flows["M25-S04"].fields.includes("consentRef")&&flows["M25-S04"].fields.includes("receivingFacilityRef"));
});
test("the write forms live in a separate component, mounted from the board panel on S02/S03/S04/S05 only, and send no scope",()=>{
 const actions=read("apps/web/components/transport/TransportActionsPanel.tsx");
 assert.ok(panel.includes('import {TransportActionsPanel} from "./TransportActionsPanel"'));
 assert.ok(panel.includes('screenId==="M25-S03"')&&panel.includes("<TransportActionsPanel screenId={screenId}/>"));
 for(const s of ['"M25-S03"','"M25-S04"','"M25-S05"'])assert.ok(actions.includes(s),s);
 assert.ok(!actions.includes('screenId==="M25-S01"'),"no write form on the board screen");
 assert.ok(!actions.includes("dangerouslySetInnerHTML")&&!/localStorage|sessionStorage|document\.cookie\s*=/.test(actions));
 assert.ok(actions.includes('credentials:"same-origin"')&&actions.includes('cache:"no-store"')&&actions.includes("x-synq-ops-csrf"));
 assert.ok(actions.includes("/api/operations/proxy/M25/transport/"));
 assert.ok(!/(cellId|facilityId|actorId|actor_id|tenant)/.test(actions),"tenant, facility and actor come from the verified session only");
 assert.ok(actions.includes("uuid.test(trip.trim())"),"trip id validated before it is sent");
 // The key is kept per intent (same inputs) so a retry after a lost answer is a replay, not a second exception (saves_are_real).
 assert.ok(/idempotencyKey:p\.id/.test(actions)&&/keep\(pendingException,/.test(actions),"each exception submission carries an idempotency key kept per intent");
 // PA-13 / PA-15: trip costs and the utilisation report are on the transport request screen (S02); the GPS callback is never browser-reachable.
 assert.ok(!/provider-callbacks/.test(actions));
 assert.ok(actions.includes('if(screenId==="M25-S02")return <><TripCosts/><Utilisation/></>;')&&panel.includes('if(screenId==="M25-S02")return <TransportActionsPanel screenId={screenId}/>;'));
 assert.ok(actions.includes("defaultCurrency")&&actions.includes("noCurrency"),"the currency comes from the facility profile; without it nothing is sent");
 for(const s of ["aria-invalid","role=\"alert\"","role=\"status\"","htmlFor="])assert.ok(actions.includes(s),s);
 assert.ok(langText.includes("Résolue")&&langText.includes("Réponse du conducteur"),"EN/FR labels");
});
