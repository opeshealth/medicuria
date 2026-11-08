import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const proxy=read(root+"app/api/operations/proxy/[...segments]/route.ts");
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

function patterns(){
 const start=proxy.indexOf("const m37Queue="),end=proxy.indexOf("const mortuaryList=");
 assert.ok(start>0&&end>start,"M37 route patterns present");
 const uuid=proxy.match(/const uuid="([^"]+)";/)[1];
 return new Function("uuid",proxy.slice(start,end)+";return {m37Queue,m37Item,m37Ack,m37Writes,m37Preferences,m37Redrive,m37Settings};")(uuid);
}

test("the operations proxy allows exactly the documented M37 connector routes", () => {
 const p=patterns();
 assert.ok(p.m37Queue.test("connectors/M37/queue"));
 assert.ok(p.m37Item.test("connectors/M37/"+ID+"/attempts")&&p.m37Item.test("connectors/M37/"+ID+"/receipts"));
 assert.ok(p.m37Ack.test("connectors/M37/"+ID+"/acknowledge"));
 for (const w of ["templates","templates/activate","escalations/sweep","unconfirmed/sweep","dispatch"]) assert.ok(p.m37Writes.test("connectors/M37/"+w), w);
 assert.ok(p.m37Preferences.test("connectors/M37/preferences"));
 assert.ok(p.m37Redrive.test("connectors/M37/"+ID+"/redrive")&&p.m37Settings.test("connectors/M37/settings"));
 // the HMAC-authenticated provider callback and anything else must never be reachable from the browser
 for (const bad of ["provider-callbacks/M37/p/c/f","connectors/M37/","connectors/M37/queue/x","connectors/M38/queue","connectors/M37/"+ID,"connectors/M37/not-a-uuid/attempts","connectors/M37/templates/../x","connectors/M37/preferences/x","connectors/M37/"+ID+"/schedule","connectors/M37/settings/x","connectors/M37/"+ID+"/redrive/x","connectors/M37/not-a-uuid/redrive"]) {
  for (const re of Object.values(p)) assert.ok(!re.test(bad), bad);
 }
});

test("methods are bound to the routes: PUT only for preferences, 204 handled, CSRF and origin on every write", () => {
 assert.ok(proxy.includes('if(method==="PUT")return m37Preferences.test(path)||m37Settings.test(path);'));
 // redrive is POST only, settings are GET/PUT only; neither is reachable by the wrong verb
 const p=patterns();
 assert.ok(proxy.includes("m37Redrive.test(path)||m37Writes.test(path)")&&!/if\(method==="GET"\)return[^\n]*m37Redrive/.test(proxy));
 assert.ok(proxy.includes("export async function PUT"));
 assert.ok(proxy.includes('method!=="GET"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))'));
 assert.ok(proxy.includes("upstream.status===204"));
 assert.ok(proxy.includes('redirect:"error"')&&proxy.includes("Cache-Control"));
 // queue filters are validated before they are forwarded
 for (const needle of ['"invalid_state"','"invalid_cursor"',"isoInstant.test(afterAt)"]) assert.ok(proxy.includes(needle), needle);
 // the existing module list/transition routes were not widened
 assert.ok(proxy.includes('const moduleIds="M(?:21|22|23|25|29|31|37)"'));
});

test("all four canonical M37 screens render the live bilingual workstation", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register.filter(s=>s.module==="M37").map(s=>s.id).sort();
 assert.deepEqual(canon,["M37-S01","M37-S02","M37-S03","M37-S04"]);
 for (const id of canon) assert.ok(ui.includes('"'+id+'"'), id);
 assert.ok(page.includes('screen.module==="M37"')&&page.includes("<NotificationWorkbench"));
 assert.ok(page.indexOf('screen.module==="M37"')<page.indexOf("opsCatalog.modules.find"),"M37 is routed before the generic workbench");
 for (const marker of ["Français","aria-current",'aria-live="polite"','role="status"','role="alert"',"htmlFor=","aria-pressed","lang={lang}","Loading / Chargement"]) assert.ok(ui.includes(marker), marker);
 for (const call of ['"connectors/M37/queue"',"/attempts","/receipts","/acknowledge",'"connectors/M37/templates"','"connectors/M37/templates/activate"','"connectors/M37/preferences"','"connectors/M37/escalations/sweep"','"connectors/M37/unconfirmed/sweep"','"connectors/M37/dispatch"','"connectors/M37/settings"',"/redrive"]) assert.ok(ui.includes(call), call);
});

test("the UI keeps delivery states honest and sends no scope or clinical content", () => {
 const ui=read(root+"components/notifications/NotificationWorkbench.tsx");
 assert.ok(!ui.includes("localStorage")&&!ui.includes("sessionStorage"));
 assert.ok(!/tenantId|facilityId|cellId|actorId/.test(ui));
 assert.ok(ui.includes("SENT means a provider accepted")&&ui.includes("None of these is clinical review"));
 assert.ok(ui.includes('x-synq-ops-csrf')&&ui.includes('credentials:"same-origin"'));
 // acknowledgement is offered only for delivered or escalated notifications (the server enforces the same rule)
 assert.ok(ui.includes('["DELIVERED","ESCALATED"].includes(sel.state)'));
 // dead-lettered events are called out for a person, never shown as delivered
 assert.ok(ui.includes("t.dead")&&ui.includes("DEAD_LETTERED"));
 // a restricted-content consent cannot be set without an opt-in
 assert.ok(ui.includes("optedIn:f.opted,allowRestricted:f.opted&&f.restricted"));
});
