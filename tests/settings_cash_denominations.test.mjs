// The M19 cash denominations setting (AMOUNTS): different whole amounts in minor units, no shipped default, edited in the shared settings panel in EN and FR.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseAmounts,showWholeNumbers} from "../apps/web/lib/settings/client.ts";
const s={min:1,max:1_000_000_000_000,maxEntries:12};

test("amounts are 1 to 12 different whole numbers in range, any order, sent largest first",()=>{
 assert.deepEqual(parseAmounts(s,"100, 2500 1000000;500000"),[1000000,500000,2500,100]);
 assert.deepEqual(parseAmounts(s,"1"),[1]);
 for(const bad of ["","0","-5","100,100","1.5","abc",Array.from({length:13},(_,i)=>String(i+1)).join(","),"10000000000001"])assert.equal(parseAmounts(s,bad),null,bad);
});
test("a setting the hospital has not set yet shows as empty, not as a guessed value",()=>{
 assert.equal(showWholeNumbers(null),"");
 const panel=readFileSync(new URL("../apps/web/components/settings/ModuleSettingsPanel.tsx",import.meta.url),"utf8");
 assert.match(panel,/s\.type==="AMOUNTS"/);
 assert.match(panel,/amountsRule:"1 to \{n\} different amounts/);assert.match(panel,/amountsRule:"De 1 à \{n\} montants différents/);
 const spec=readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java",import.meta.url),"utf8");
 assert.match(spec,/SettingSpec\.amounts\("cash_denominations"/);
});
