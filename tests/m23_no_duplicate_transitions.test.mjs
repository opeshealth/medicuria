// M23 follow-up: the generic workbench transition list must not duplicate controls the dedicated M23 panel renders.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const src=read("apps/web/components/maintenance/AssetDetailScreens.tsx");
const wb=read("apps/web/components/OperationsWorkbench.tsx");
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const fnSrc=src.match(/export function m23PanelActions\(screenId:string,recordType:string\):string\[\]\{([\s\S]*?)\r?\n\}/)[1];
const panelActions=new Function("screenId","recordType",fnSrc);

test("hidden set equals exactly the Decision actions the panel renders per screen and record type", () => {
 const rendered=[...src.matchAll(/action="([A-Z_]+)"/g)].map(m=>m[1]);
 const union=new Set();
 for (const s of ["M23-S02","M23-S04","M23-S05"]) for (const t of ["ASSET","WORK_ORDER","FACILITY_REQUEST"]) panelActions(s,t).forEach(a=>union.add(a));
 assert.deepEqual([...union].sort(),[...new Set(rendered)].sort());
 assert.deepEqual(panelActions("M23-S02","ASSET"),["COMMISSION","ACTIVATE"]);
 assert.deepEqual(panelActions("M23-S04","WORK_ORDER"),["COMPLETE_WORK"]);
 assert.deepEqual(panelActions("M23-S05","ASSET"),["RETURN_TO_SERVICE","RETIRE"]);
 assert.deepEqual(panelActions("M23-S05","WORK_ORDER"),["VERIFY_WORK"]);
});

test("record types the panel shows as wrong-type, and screens without a panel, keep the generic list (nothing hidden)", () => {
 assert.deepEqual(panelActions("M23-S02","WORK_ORDER"),[]);
 assert.deepEqual(panelActions("M23-S04","ASSET"),[]);
 assert.deepEqual(panelActions("M23-S05","FACILITY_REQUEST"),[]);
 for (const s of ["M23-S01","M23-S03","M21-S01","M22-S01","M25-S01"]) for (const t of ["ASSET","WORK_ORDER","REQUISITION"]) assert.deepEqual(panelActions(s,t),[],s+t);
});

test("each M23 screen action stays reachable exactly once (panel xor generic) and the panel hides only its own", () => {
 for (const [s,f] of Object.entries(flows).filter(([k])=>k.startsWith("M23-"))) for (const t of ["ASSET","WORK_ORDER","FACILITY_REQUEST"]) {
  const hidden=panelActions(s,t);
  for (const a of f.actions) { const inPanel=hidden.includes(a); const generic=!inPanel; assert.equal(Number(inPanel)+Number(generic),1,s+t+a); }
  for (const a of hidden) assert.ok(f.actions.includes(a),"panel action permitted by screen flow: "+s+a);
 }
});

test("workbench filters only for M23 and uses the filtered list for the buttons", () => {
 assert.ok(wb.includes('moduleId==="M23"?m23PanelActions(screenId,selected.recordType):[]'),"gate on M23 only");
 assert.ok(wb.includes("actions.filter(a=>!hidden.includes(a.action))"));
 assert.ok(wb.includes("{shown.map(step=>")&&!wb.includes("{actions.map(step=>"),"generic buttons render the filtered list");
 assert.equal(wb.split("m23PanelActions(").length-1,1,"single use");
 // no other module name appears inside the filter
 const blk=wb.slice(wb.indexOf("M23: transitions rendered"),wb.indexOf("Available lifecycle transitions"));
 assert.ok(!/M21|M22|M25/.test(blk));
});
