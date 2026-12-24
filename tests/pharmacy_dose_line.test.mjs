/**
 * The words on a medicine label: dose, way, times and days as prescribed. What is missing is said to be missing, and an unknown pregnancy
 * is never "no".
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {ageWords,doseLine,doseParts,pregnancyWords,splitOverBatches,stillToGive,weightInKg} from "../apps/web/lib/pharmacy/dose-line.mjs";

const rx={dose:"500 MG",route:"ORAL",frequency:"TDS",asNeeded:false,duration:"5 DAY",indication:"Malaria",weight:"12.5 KG"};
test("the label says dose, way, times and days in the patient's language",()=>{
 assert.equal(doseLine(rx,"en"),"500 mg, by mouth, three times a day, for 5 days");
 assert.equal(doseLine(rx,"fr"),"500 mg, par voie orale, 3 fois par jour, pendant 5 jours");
});
test("a part the prescription lacks is said to be missing, never filled in",()=>{
 assert.match(doseLine({...rx,duration:null},"en"),/how long not stated on the prescription$/);
 assert.match(doseLine({...rx,dose:""},"fr"),/^dose non précisée sur l’ordonnance/);
 assert.equal(doseLine(null,"en"),null);
 assert.equal(doseParts({...rx,asNeeded:true},"fr").frequency,"3 fois par jour si besoin");
});
test("a child under two has the age in months",()=>{
 assert.equal(ageWords("2025-10-23","2026-12-22",null,"en"),"13 months");
 assert.equal(ageWords("2026-11-10","2026-12-22",null,"fr"),"1 mois");
 assert.equal(ageWords("1990-12-23","2026-12-22",null,"en"),"35 years");
 assert.equal(ageWords("","2026-12-22",40,"fr"),"environ 40 ans");
 assert.equal(ageWords("","2026-12-22",null,"en"),"");
});
test("a part supply leaves the rest to give",()=>{
 assert.equal(stillToGive("30","10.0000"),"20");
 assert.equal(stillToGive("30",undefined),"30");
 assert.equal(stillToGive("30","0"),"30");
});
test("a quantity larger than the first batch is taken from the next one too",()=>{
 const b=[{locationCode:"A",available:"6"},{locationCode:"A",available:"10"}];
 assert.deepEqual(splitOverBatches("10",b),[{location:"A",quantity:"6"},{location:"A",quantity:"4"}]);
 assert.deepEqual(splitOverBatches("5",b),[{location:"A",quantity:"5"}]);
 assert.equal(splitOverBatches("17",b),null);
});
test("pregnancy is said as recorded, and unknown is never shown as no",()=>{
 const woman={ageDays:10000,ageYears:27,sex:"female",pregnant:null,dueDate:null,daysSinceDelivery:null};
 assert.match(pregnancyWords(woman,"en"),/not recorded/);
 assert.match(pregnancyWords({...woman,pregnant:true,dueDate:"2027-03-01"},"fr"),/^Enceinte, terme prévu le 2027-03-01$/);
 assert.match(pregnancyWords({...woman,daysSinceDelivery:10},"en"),/breastfeeding/);
 assert.equal(pregnancyWords({...woman,sex:"male",pregnant:false},"en"),"");
 assert.equal(pregnancyWords({...woman,ageYears:4},"en"),"");
 assert.equal(pregnancyWords(null,"en"),"");
});
test("only a weight in kilograms is proposed",()=>{
 assert.equal(weightInKg("9,5","kg"),"9.5");
 assert.equal(weightInKg("20","[lb_av]"),"");
 assert.equal(weightInKg("","kg"),"");
});
