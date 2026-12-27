// Run: node --test apps/web/components/stock-office/count-decision.test.mjs
// Who may decide a stock count, and that both pages offer the form only when there is a count to decide.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {countDecision,countWaits} from "./count-decision.ts";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
const me="0A1B",other={requestedBy:"ffff",state:"PENDING"},own={requestedBy:"0a1b",state:"PENDING"},person={me,mayAdjust:true,oneMay:false};
test("a waiting count is decided by another person who may correct the stock",()=>{
 assert.equal(countDecision(other,person),"decide");assert.equal(countDecision({...other,state:"REVIEWED"},person),"decide");
 assert.equal(countDecision(own,person),"own");assert.equal(countDecision(own,{...person,oneMay:true}),"decide","the hospital lets one person do both");
 assert.equal(countDecision(other,{...person,mayAdjust:false}),"job");
 assert.equal(countDecision(other,{...person,mayAdjust:null}),"decide","rights not known yet: the service decides");
});
test("a signed or refused count has nothing left to decide",()=>{
 for(const row of [{...other,state:"REJECTED"},{...other,state:"REVIEWED",signedBy:"x"}]){assert.equal(countWaits(row),false);assert.equal(countDecision(row,person),"none");}
});
test("the approval form opens with a count: on its sheet, and in the list only for a chosen row",()=>{
 const sheet=read("./StockDetailPages.tsx"),list=read("./StockLivePages.tsx");
 assert.match(sheet,/page="stock-counts" id="countok"[^\n]*row=\{read\.state\.value\}/);assert.match(sheet,/\/review", \{accept: false\}/);
 assert.match(list,/\{sel&&<StockFormBar page=\{page\} lang=\{lang\} record/);
});
test("the link to the older page follows the hospital's setting, on a record as on the lists",()=>{
 const sheet=read("./StockDetailPages.tsx");
 assert.equal((sheet.match(/<OtherScreen>/g)||[]).length,3);assert.match(sheet,/useStockDisplay\(\)\("stock_show_other_screen_links"\)/);
});
