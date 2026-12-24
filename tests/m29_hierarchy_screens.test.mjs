/**
 * The tree of departments and units: keyboard use, damaged data that still ends, and what blocks publishing or going back.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

const lib=await import(pathToFileURL(resolve("apps/web/lib/facility-configuration/hierarchy.ts")).href);
const n=(key,children=[],parentKey=null)=>({id:key,key,recordType:"CONFIGURATION",status:"PUBLISHED",version:1,title:key,parentRef:parentKey||"",parentKey,departmentRef:"",effectiveAt:"",versions:1,parentMissing:false,inCycle:false,children});
const tree={nodes:[n("A",["B","C"]),n("B",["D"],"A"),n("C",[],"A"),n("D",[],"B")],roots:["A"],truncated:false};
const keys=r=>r.map(x=>x.node.key);
const impact=(o={})=>({itemId:"i",key:"K",recordType:"CONFIGURATION",status:"REVIEWED",version:3,proposedEffectiveAt:"",changes:[],inForce:null,dependents:[],descendantKeys:[],history:[],approval:null,publishBlockers:[],rollbackAvailable:false,...o});

test("expanded tree is depth first with levels; collapsed subtree is hidden",()=>{
 assert.deepEqual(keys(lib.visibleRows(tree,new Set(["A","B"]))),["A","B","D","C"]);
 assert.deepEqual(lib.visibleRows(tree,new Set(["A","B"])).map(r=>r.level),[1,2,3,2]);
 assert.deepEqual(keys(lib.visibleRows(tree,new Set())),["A"]);
});
test("a node reached twice renders once and the walk terminates",()=>{
 const bad={nodes:[n("A",["B"]),n("B",["A"],"A")],roots:["A"],truncated:false};
 assert.deepEqual(keys(lib.visibleRows(bad,new Set(["A","B"]))),["A","B"]);
});
test("tree keyboard model",()=>{
 const rows=lib.visibleRows(tree,new Set(["A","B"]));
 assert.deepEqual(lib.treeKey(rows,"A","ArrowDown"),{focus:"B"});
 assert.deepEqual(lib.treeKey(rows,"B","ArrowUp"),{focus:"A"});
 assert.deepEqual(lib.treeKey(rows,"A","End"),{focus:"C"});
 assert.deepEqual(lib.treeKey(rows,"C","Home"),{focus:"A"});
 assert.deepEqual(lib.treeKey(rows,"A","ArrowRight"),{focus:"B"});
 assert.deepEqual(lib.treeKey(rows,"A","ArrowLeft"),{toggle:"A"});
 assert.deepEqual(lib.treeKey(rows,"D","ArrowLeft"),{focus:"B"});
 const closed=lib.visibleRows(tree,new Set(["A"]));
 assert.deepEqual(lib.treeKey(closed,"B","ArrowRight"),{toggle:"B"});
 assert.equal(lib.treeKey(rows,"A","x"),null);
});
test("actions follow the backend catalogue",()=>{
 assert.deepEqual(lib.actionsFor("REVIEWED"),["PUBLISH"]);
 assert.deepEqual(lib.actionsFor("SERVICE_REVIEWED"),["PUBLISH_SERVICE"]);
 assert.deepEqual(lib.actionsFor("PUBLISHED"),["SUPERSEDE"]);
 assert.deepEqual(lib.actionsFor("SERVICE_PUBLISHED"),["DEPRECATE_SERVICE"]);
 assert.deepEqual(lib.actionsFor("SUPERSEDED"),["ROLLBACK"]);
 assert.deepEqual(lib.actionsFor("DRAFT"),[]);
 const catalog=readFileSync("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java","utf8");
 for(const [from,action] of [["REVIEWED","PUBLISH"],["SERVICE_REVIEWED","PUBLISH_SERVICE"],["PUBLISHED","SUPERSEDE"],["SERVICE_PUBLISHED","DEPRECATE_SERVICE"],["SUPERSEDED","ROLLBACK"]])
  assert.match(catalog,new RegExp(`"${from}","${action}"`));
});
test("blockers stop publish and rollback but not withdrawal",()=>{
 const blocked=impact({publishBlockers:["impact_approval_missing"]});
 assert.equal(lib.actionBlocked("PUBLISH",blocked),true);
 assert.equal(lib.actionBlocked("SUPERSEDE",blocked),false);
 assert.equal(lib.actionBlocked("ROLLBACK",impact()),true);
 assert.equal(lib.actionBlocked("ROLLBACK",impact({rollbackAvailable:true})),false);
 assert.equal(lib.actionBlocked("PUBLISH",impact()),false);
});
test("publish names the holder it supersedes, only when different",()=>{
 const inForce={itemId:"old"};
 assert.deepEqual(lib.transitionBody("PUBLISH",impact({inForce}),"c"),{action:"PUBLISH",expectedVersion:3,commandId:"c",fields:{supersedesRef:"old"}});
 assert.deepEqual(lib.transitionBody("PUBLISH",impact({inForce:{itemId:"i"}}),"c").fields,{});
 assert.deepEqual(lib.transitionBody("SUPERSEDE",impact({inForce}),"c").fields,{});
});
test("EN and FR strings have the same keys and no empty values",()=>{
 assert.deepEqual(Object.keys(lib.STRINGS.fr).sort(),Object.keys(lib.STRINGS.en).sort());
 for(const l of ["en","fr"])for(const [k,v] of Object.entries(lib.STRINGS[l]))assert.ok(v.length>0,l+":"+k);
});
test("screens are mounted on the canonical routes and proxied read-only",()=>{
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 assert.match(page,/screenId==="M29-S01"\)return <M29Hierarchy/);
 assert.match(page,/screenId==="M29-S04"\)return <M29ImpactScreen/);
 const proxy=readFileSync("apps/web/app/api/operations/proxy/[...segments]/route.ts","utf8");
 const slot=proxy.slice(proxy.indexOf("proxy slot M29 begin"),proxy.indexOf("proxy slot M29 end"));
 assert.match(slot,/M29\\\/hierarchy/);assert.match(slot,/impact/);
 // The hierarchy and impact routes stay read-only; the only write of the slot is the hospital areas list (tests/hospital_areas.test.mjs).
 // Updated 2026-12-19: the emergency status and casualty commands of the drawn emergency screens are also posted here (6ab07df7d).
 // Updated 2026-12-24: a change of the hospital profile that waits for another person, and the M29 settings, are also posted here; the service checks who may.
 assert.deepEqual(slot.match(/extraPost\.push\([^)]*\)/g),[String.raw`extraPost.push(m29ProfileChanges,new RegExp("^M29/facility-profile/changes/"+uuid+"/decision$")`,String.raw`extraPost.push(/^M29\/facility-settings\/[a-z][a-z0-9_]{2,59}$/)`,"extraPost.push(m29Areas)",String.raw`extraPost.push(/^M29\/emergency-status$/,/^M29\/casualties$/,new RegExp("^M29/casualties/"+uuid+"/commands$")`]);
});

test("the settings screens leave navigation to the shell and use the shared state messages",()=>{
 const frame=readFileSync(resolve("apps/web/components/facility-configuration/M29ScreenFrame.tsx"),"utf8");
 assert.ok(!frame.includes("opsBack")&&!frame.includes("/workforce#app-content"),"no link back to the workspace: the shell breadcrumb does that");
 for(const kind of ["loading","login","denied","error"])assert.ok(frame.includes('<StateMessage kind="'+kind+'"'),kind);
 assert.equal(frame.split("<Title ").length-1,1,"one title");
 assert.match(frame,/Title=useContext\(UnderSettings\)\?"h2":"h1"/,"the page title, or the second heading under the drawn Settings page");
});
