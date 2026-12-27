/** A diet order and the patient's allergies: what was not read is never "no allergy", and a refusal names the allergy in words. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allergyRefusal,allergyWords,codesOfWords,excludedOf,recordedAllergies} from "../apps/web/lib/nutrition/allergens.ts";
const day=s=>s.slice(0,10);

test("only a verified 'none' is no allergy; missing, withdrawn or unread is unknown",()=>{
 assert.equal(recordedAllergies(null).state,"unknown");
 assert.equal(recordedAllergies({allergenCodes:null}).state,"unknown");
 assert.equal(recordedAllergies({allergenCodes:[],noKnownAllergies:null}).state,"unknown");
 assert.equal(recordedAllergies({allergies:[]}).state,"unknown");
 assert.equal(recordedAllergies({allergenCodes:[],noKnownAllergies:true}).state,"none");
 for(const lang of ["en","fr"])for(const r of [null,{state:"unknown"}]){
  const w=allergyWords(r,lang,day);
  assert.ok(w.warn);assert.equal(w.notes.length,0);assert.doesNotMatch(w.warn,/no known|aucune allergie connue/i);
 }
});
test("the line of the worklist and the patient's detail read the same",()=>{
 const line=recordedAllergies({allergenCodes:["PEANUT"],noKnownAllergies:false,allergyVerifiedAt:"2026-12-24T08:00:00Z"});
 assert.deepEqual(recordedAllergies({allergies:[{allergenCodes:["PEANUT"],noKnownAllergies:false,verifiedAt:"2026-12-24T08:00:00Z"}]}),line);
 assert.match(allergyWords(line,"fr",day).notes[0],/Arachide \(vérifié le 2026-12-24\)/);
});
test("a recorded allergy is always left out, and typed words become codes",()=>{
 assert.deepEqual(codesOfWords("lait, Œuf\ndried fish; "),["MILK","EGG","DRIED_FISH"]);
 assert.deepEqual(excludedOf({state:"listed",codes:["PEANUT","EGG"],at:null},codesOfWords("egg")),["PEANUT","EGG"]);
});
test("an allergy without a code is shown in words, to be compared by the person who approves",()=>{
 const line=recordedAllergies({allergenCodes:null,allergyWords:["Yam","Red pepper"],allergyWordsVersion:4});
 assert.deepEqual([line.state,line.words,line.version],["words",["Yam","Red pepper"],4]);
 assert.equal(recordedAllergies({allergies:[],allergiesInWords:[{allergyWords:["Yam"],sourceVersion:4,verifiedAt:"2026-12-24T08:00:00Z"}]}).version,4);
 assert.equal(recordedAllergies({allergyWords:["Yam"]}).state,"unknown","words nobody can confirm are not readable");
 for(const [lang,re] of [["en",/you confirm/],["fr",/vous confirmez/]]){const w=allergyWords(line,lang,day);assert.match(w.warn,/Yam, Red pepper/);assert.match(w.warn,re);}
 assert.deepEqual(excludedOf(line,["MILK"]),["MILK"]);assert.match(allergyRefusal("allergy_words_confirmation_required",["Yam"],"fr"),/Yam/);
 const c=readFileSync("apps/web/components/support-clinics/connections-18.ts","utf8");
 assert.match(c,/wordsShown\.set\(row\.id,known\.version\)/);assert.match(c,/confirmedAllergyVersion:wordsShown\.get\(row\.id\)/);
});
test("the refusal names the allergy in both languages",()=>{
 assert.match(allergyRefusal("allergen_not_excluded",["PEANUT","TREE_NUT"],"en"),/Peanut, Tree nuts/);
 assert.match(allergyRefusal("allergen_not_excluded",["PEANUT"],"fr"),/Arachide/);
 assert.match(allergyRefusal("allergy_reconciliation_required",["ALLERGY_UNKNOWN"],"en"),/not verified/);
 assert.equal(allergyRefusal("stale_version",[],"en"),null);
 // A replacement food refused because the allergies have no code does not say that it contains one of them.
 assert.match(allergyRefusal("substitution_allergen_conflict",["ALLERGY_UNKNOWN"],"en"),/only written in words/);assert.match(allergyRefusal("substitution_allergen_conflict",["ALLERGY_UNKNOWN"],"fr"),/seulement écrites en mots/);
 assert.equal(allergyRefusal("substitution_allergen_conflict",["PEANUT"],"en"),null);
});
test("the drawn diet form ticks the meals, asks no code and carries the service's details to the refusal",()=>{
 const c=readFileSync("apps/web/components/support-clinics/connections-18.ts","utf8"),f=c.slice(c.indexOf("const orders:Conn"),c.indexOf("const production:Conn"));
 assert.doesNotMatch(f,/codes?:|\(codes|parseCodes/);
 assert.match(f,/mealTicks\(\)/);assert.match(f,/createAbout/);assert.match(f,/allergies_not_read/);
 assert.match(readFileSync("apps/web/components/support-clinics/register/Workspace.tsx","utf8"),/refusal\(r\.error,lang,r\.details\)/);
});
