/**
 * Reading an attendance file: a wrong heading refuses the whole file, a bad line is named and the good ones are kept.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAttendanceFile} from "./attendance-import.mjs";

const head="staff_number,work_date,clock_in,clock_out,reference\n";
test("a well-formed file gives rows with instants",()=>{
 const r=parseAttendanceFile(head+"s001,2026-12-01,2026-12-01T07:00:00Z,2026-12-01T15:00:00Z,CLK-1\nS002;2026-12-01;2026-12-01T08:00:00Z;;CLK-2\n");
 assert.equal(r.problems.length,0);
 assert.equal(r.rows.length,2);
 assert.equal(r.rows[0].staffNumber,"S001");
 assert.equal(r.rows[0].clockIn,"2026-12-01T07:00:00.000Z");
 assert.equal(r.rows[1].clockOut,null);
});
test("a wrong header is refused as a whole",()=>{
 assert.deepEqual(parseAttendanceFile("a,b\n1,2").problems,[{line:1,field:"header"}]);
 assert.deepEqual(parseAttendanceFile("").problems,[{line:0,field:"empty"}]);
});
test("bad lines are named, good lines kept",()=>{
 const r=parseAttendanceFile(head+"S1,2026-13-40,2026-12-01T07:00:00Z,,R1\nS2,2026-12-01,2026-12-01T09:00:00Z,2026-12-01T08:00:00Z,R2\nS3,2026-12-01,2026-12-01T07:00:00Z,,R1\nS4,2026-12-01,2026-12-01T07:00:00Z,,R1\n");
 assert.deepEqual(r.problems.map(p=>[p.line,p.field]),[[2,"work_date"],[3,"clock_out"],[5,"reference"]]);
 assert.equal(r.rows.length,1);
});
test("quoted cells are read",()=>{
 const r=parseAttendanceFile(head+'"S1","2026-12-01","2026-12-01T07:00:00Z","","R ""1"""\n');
 assert.deepEqual(r.problems,[{line:2,field:"reference"}]);
});
