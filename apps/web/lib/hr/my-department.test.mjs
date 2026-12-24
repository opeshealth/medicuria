/**
 * The department page of a head or assistant: the newest roster of the week is shown and nobody on it is lost.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {ledDepartments,rosterDays,rosterOfWeek,weekLines} from "./my-department.ts";
const week=["2026-12-21","2026-12-22","2026-12-23","2026-12-24","2026-12-25","2026-12-26","2026-12-27"];
const r=(id,revision,status,from=week[0],to=week[6],departmentId="d1")=>({id,departmentId,periodStart:from,periodEnd:to,revision,status,reviewNote:null,version:1});
test("only a head or an assistant has a department page",()=>{
 const items=[{id:"a",role:"MEMBER"},{id:"b",role:"HEAD"},{id:"c",role:"ASSISTANT"}];
 assert.deepEqual(ledDepartments({items,canApproveRosters:true}).map(x=>x.id),["b","c"]);
 assert.deepEqual(ledDepartments(null),[]);
});
test("the newest revision covering the week is shown, never a replaced copy or another department",()=>{
 assert.equal(rosterOfWeek([r("a",1,"PUBLISHED"),r("b",2,"DRAFT")],"d1",week).id,"b");
 assert.equal(rosterOfWeek([r("a",1,"SUPERSEDED")],"d1",week),null);
 assert.equal(rosterOfWeek([r("a",1,"PUBLISHED",week[0],week[6],"d2")],"d1",week),null);
 assert.equal(rosterOfWeek([r("a",1,"PUBLISHED","2026-12-01","2026-12-20")],"d1",week),null);
 assert.equal(rosterOfWeek([r("a",1,"PUBLISHED")],"d1",[]),null);
});
test("each person has a line; a guest and an open shift are not lost",()=>{
 const s=(id,staffId,day)=>({id,templateCode:"DAY",startsAt:day+"T07:00:00Z",endsAt:day+"T15:00:00Z",staffId,familyName:"F"+id,staffNumber:"N"+id,overtime:false});
 const lines=weekLines([{id:"p1",name:"One",sub:""},{id:"p2",name:"Two",sub:""}],[s("1","p1",week[1]),s("2","x9",week[0]),s("3",null,week[6])],week,iso=>iso.slice(0,10));
 assert.deepEqual(lines.map(l=>l.key),["p1","p2","x9","vacant"]);
 assert.equal(lines[0].days[1][0].id,"1");assert.equal(lines[1].days.flat().length,0);assert.equal(lines[3].person,null);assert.equal(lines[3].days[6].length,1);
});
test("days outside the roster period are not offered",()=>assert.deepEqual(rosterDays(r("a",1,"DRAFT","2026-12-23","2026-12-24"),week),["2026-12-23","2026-12-24"]));
