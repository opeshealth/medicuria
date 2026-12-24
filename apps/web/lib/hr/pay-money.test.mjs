/**
 * Pay amounts are compared and added exactly, a missing amount gives no total, and an exported cell cannot run as a formula.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {compareAmounts,csvCell,sumAmounts,toCsv} from "./pay-money.ts";

test("amounts are compared exactly",()=>{
 assert.equal(compareAmounts("0.10","0.1"),0);
 assert.equal(compareAmounts("1000000.01","1000000"),1);
 assert.equal(compareAmounts("-1","0"),-1);
 assert.equal(compareAmounts("x","0"),null);
});

test("amounts are added exactly, never as floats",()=>{
 assert.equal(sumAmounts(["0.1","0.2"]),"0.3");
 assert.equal(sumAmounts(["1000000.50","2.5","0"]),"1000003");
 assert.equal(sumAmounts(["-5","2.25"]),"-2.75");
 assert.equal(sumAmounts([]),"0");
});
test("a missing or malformed amount gives no total",()=>{
 assert.equal(sumAmounts(["10",null]),null);
 assert.equal(sumAmounts(["10","1e3"]),null);
 assert.equal(sumAmounts(["10","abc"]),null);
});
test("a cell that could run as a formula is quoted, and quotes are doubled",()=>{
 assert.equal(csvCell("=SUM(A1)"),`"'=SUM(A1)"`);
 assert.equal(csvCell('say "hi"'),'"say ""hi"""');
 assert.equal(csvCell("<b>Ngo</b>"),'"Ngo"');
 assert.equal(toCsv([["a","b"],[1,2]]),"\uFEFF\"a\";\"b\"\r\n\"1\";\"2\"");
});
