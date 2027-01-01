// Owner's order O1: wherever staff look up a patient, the patients found show while the name is typed. No Search button has to be pressed.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../apps/web/lib/registry/live-search.ts";

const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
/** A clock moved by hand, and questions answered by hand, so the order of the answers is the test's choice. */
function bench(wait){
 let now=0,next=1;const timers=new Map(),asked=[],busy=[],answers=[],failed=[];
 const clock={set:(run,ms)=>{const id=next++;timers.set(id,{at:now+ms,run});return id;},clear:id=>{timers.delete(id);}};
 const live=liveSearch((query,signal)=>new Promise((resolve,reject)=>asked.push({query,signal,resolve,reject})),
  {searching:b=>busy.push(b),answer:(a,q)=>answers.push([a,q]),failed:q=>failed.push(q)},wait,clock);
 const pass=ms=>{now+=ms;for(const [id,t] of [...timers])if(t.at<=now){timers.delete(id);t.run();}};
 const settle=()=>new Promise(r=>setImmediate(r));
 return {live,pass,settle,asked,busy,answers,failed};
}

test("the pause is a quarter of a second",()=>{assert.equal(LIVE_SEARCH_WAIT_MS,250);});
test("letters typed quickly make one search, for the last words, after the pause",async()=>{
 const b=bench();
 b.live.type("am");b.pass(100);b.live.type("ama");b.pass(100);b.live.type("amad");
 b.pass(249);assert.equal(b.asked.length,0,"nothing is asked during the pause");
 b.pass(1);assert.deepEqual(b.asked.map(a=>a.query),["amad"]);
 assert.equal(b.busy.at(-1),true,"searching is shown from the first letter until the answer");
 b.asked[0].resolve(["one"]);await b.settle();
 assert.deepEqual(b.answers,[[["one"],"amad"]]);assert.equal(b.busy.at(-1),false);
});
test("a late answer to earlier words is dropped and its request is cancelled",async()=>{
 const b=bench();
 b.live.type("ama");b.pass(250);b.live.type("amadou");
 assert.equal(b.asked[0].signal.aborted,true,"the search before is cancelled");
 b.pass(250);assert.equal(b.asked.length,2);
 b.asked[1].resolve(["new"]);await b.settle();
 b.asked[0].resolve(["old"]);await b.settle();
 assert.deepEqual(b.answers,[[["new"],"amadou"]],"only the answer for the words now in the box");
 assert.equal(b.busy.at(-1),false);
});
test("the late answer is dropped also when it comes first, and while the newer search is still under way the box keeps saying searching",async()=>{
 const b=bench();
 b.live.type("ama");b.pass(250);b.live.type("amadou");b.pass(250);
 b.asked[0].resolve(["old"]);await b.settle();
 assert.deepEqual(b.answers,[]);assert.equal(b.busy.at(-1),true);
 b.asked[1].resolve(["new"]);await b.settle();
 assert.deepEqual(b.answers,[[["new"],"amadou"]]);
});
test("words too short ask nothing and end the search under way; Enter or the button asks at once",async()=>{
 const b=bench();
 b.live.type("ama");b.pass(250);b.live.type(null);
 assert.equal(b.busy.at(-1),false);assert.equal(b.asked[0].signal.aborted,true);
 b.asked[0].resolve(["old"]);await b.settle();assert.deepEqual(b.answers,[]);
 b.live.type("ama",0);b.pass(0);assert.equal(b.asked.length,2,"wait 0 does not pause");
});
test("cancel stops the pause and the answer on its way; a failed read is told apart from a cancelled one",async()=>{
 const b=bench();
 b.live.type("ama");b.live.cancel();b.pass(1000);assert.equal(b.asked.length,0);assert.equal(b.busy.at(-1),false);
 b.live.type("ama");b.pass(250);b.asked[0].reject(new Error("network"));await b.settle();
 assert.deepEqual(b.failed,["ama"]);assert.equal(b.busy.at(-1),false);
 b.live.type("amad");b.pass(250);b.live.cancel();b.asked[1].reject(new Error("aborted"));await b.settle();
 assert.deepEqual(b.failed,["ama"],"a cancelled search reports nothing");
});

test("the shared patient picker searches while typing and lists the patients under the box",()=>{
 const src=web("components/shared-pickers/pickers.tsx"),picker=src.slice(src.indexOf("export function PatientPicker("),src.indexOf("export function PatientCombobox("));
 assert.match(picker,/const live=useMemo\(\(\)=>liveSearch\(/);
 assert.match(picker,/onChange=\{e=>\{setName\(e\.target\.value\);search\(e\.target\.value,dob,false\);\}\}/,"typing searches, no button needed");
 assert.match(picker,/live\.type\(body,asked\?0:LIVE_SEARCH_WAIT_MS\)/);
 assert.match(picker,/setNote\(""\);setActive\(""\);setFound\(null\);/,"the patients of earlier words leave when the words change");
 // Combobox with a list box: the roles, the active entry, the label and the state line.
 for(const part of ['role="combobox"','aria-autocomplete="list"','aria-expanded={shown}','aria-controls={list}','aria-activedescendant={current?id+"-hit-"+current:undefined}','aria-describedby={id+"-status"}',
  '<label htmlFor={id+"-name"}>{t.name}</label>','role="listbox" aria-label={t.list}','role="option" data-patient-id={r.patientId}','role="status" aria-live="polite"'])assert.ok(picker.includes(part),part);
 // Keys: Down and Up move, Enter chooses or searches at once, Escape closes the list without closing the dialog around it.
 assert.match(picker,/e\.key==="ArrowDown"\|\|e\.key==="ArrowUp"/);assert.match(picker,/e\.key==="Enter"\)\{e\.preventDefault\(\);if\(current\)pick\(current\);else search\(name,dob,true\);\}/);
 assert.match(picker,/e\.key==="Escape"&&shown\)\{e\.preventDefault\(\);e\.stopPropagation\(\);/);
 // An entry: the name, then sex, age and record number.
 assert.match(picker,/\[sexShort\(d\?\.sex,lang\),identityAge\(d,lang\),recordNumber\(patient\)\]/);
 // Searching, nobody found, too many searches: each is said, in both languages.
 assert.match(picker,/const status=busy\?t\.searching:note\|\|/);
 for(const words of ["Searching…","Recherche en cours…","No patient matched.","Aucun patient trouvé.","Too many searches in a short time.","Trop de recherches en peu de temps.","Type at least 2 letters of the name","Saisissez au moins 2 lettres du nom","Or choose from the list","Ou choisissez dans la liste"])assert.ok(src.includes(words),words);
 // What the browser tests hold on to stays: the picker mark, the box, the Search button as the second way, the list field.
 for(const hook of ['data-patient-picker={id}','id={id+"-name"}','<select id={id} value={value}','data-more-patients=""','{t.search}</button>'])assert.ok(picker.includes(hook),hook);
 assert.doesNotMatch(picker,/disabled=\{[^}]*busy/,"the Search button is never locked by the search under way");
 // The same data source and the same right as before: the registry search through the proxy, asked only when this job may search.
 assert.match(picker,/bff<Search>\("registry","POST","search",\{body\}\)/);assert.match(picker,/const words=noRight\?null:compactSearch\(raw\)/);
});
test("the reception pick field waits the same quarter of a second",()=>{
 const src=web("components/shared-pickers/pickers.tsx"),combo=src.slice(src.indexOf("export function PatientCombobox("),src.indexOf("export function EncounterPicker("));
 assert.match(combo,/search\(next\.split\(" · "\)\[0\],LIVE_SEARCH_WAIT_MS\)/);
});
test("every page that chooses a patient with the shared picker gets the search while typing; clinical documents is one of them",()=>{
 assert.match(web("components/encounters/PatientContext.tsx"),/<PatientPicker id=\{idPrefix\+"-patient"\}/);
 assert.match(web("components/clinical-documents/ClinicalDocuments.tsx"),/<PatientContextBar idPrefix="cd"/);
});
test("the patient search page searches while typing; the button and Enter stay",()=>{
 const src=web("components/registry/PatientSearch.tsx");
 assert.match(src,/const live=useMemo\(\(\)=>liveSearch\(/);
 assert.match(src,/onChange=\{e=>\{setQuery\(e\.target\.value\);live\.type\(\{words:e\.target\.value,born:dob\}\);\}\}/);
 assert.match(src,/onSubmit=\{e=>\{e\.preventDefault\(\);live\.cancel\(\);void run\(\);\}\}/);
 assert.match(src,/if\(asked\)setInputError\(t\.short\);/,"typing one letter shows no error; the button does");
 assert.match(src,/if\(epoch!==generation\.current\)return;/,"an answer to earlier words is dropped");
 assert.doesNotMatch(src,/type="submit"[^>]*disabled=\{busy\}/);
 for(const hook of ['data-m01-search=""','id="m01-q"','id="m01-dob"'])assert.ok(src.includes(hook),hook);
});
test("the styles of the list under the box are flat and from the shared tokens",()=>{
 const css=web("components/shared-pickers/pickers.module.css");
 assert.match(css,/\.live\{position:relative;/);assert.match(css,/\.found>li>span\{[^}]*color:var\(--muted\)\}/);
 assert.doesNotMatch(css,/box-shadow|gradient/);
});
