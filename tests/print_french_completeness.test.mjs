import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";

// Fails when any printed template label or language-switched screen loses its French.
// French here is a draft listed in docs/certification/FRENCH_REVIEW_QUEUE.json; passing is not native-speaker or clinical review.
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(resolve(root,p),"utf8");
const codes=["pat","opd","emr","nur","lab","rad","phm","sur","blo","mat","ped","con","fin","ins","sup","mor","gov","fac","amb","hr","qlt","reh","spc","sys"];
const docs=codes.flatMap(code=>JSON.parse(read("apps/web/app/ui/printables/catalog-"+code+".json")));
const fr=JSON.parse(read("apps/web/components/print-marks/print-fr.json"));

test("every one of the 376 print templates has a French title and domain",()=>{
 assert.equal(docs.length,376);
 const missing=docs.filter(d=>!d.fr?.trim()||!d.domainFr?.trim()).map(d=>d.id);
 assert.deepEqual(missing,[]);
});

test("every section heading and field of every print template has a French draft",()=>{
 const missing=new Map();
 for(const d of docs)for(const s of d.sections)for(const text of [s.heading,...s.fields])if(!fr[text]?.trim())missing.set(text,d.id);
 for(const choice of ["Yes","No","N/A"])if(!fr[choice]?.trim())missing.set(choice,"checklist");
 assert.deepEqual([...missing].slice(0,20),[],missing.size+" printed labels without French");
});

test("French drafts keep every placeholder of the English label",()=>{
 const token=/\{[^}]+\}|%[sd]|\$\{[^}]+\}/g;
 for(const [en,text] of Object.entries(fr)){
  assert.deepEqual((text.match(token)||[]).sort(),(en.match(token)||[]).sort(),"placeholder drift: "+en);
 }
});

test("the five screens with their own language state follow the shared shell language",()=>{
 for(const file of ["apps/web/app/ui/printables/PrintablePreview.tsx","apps/web/app/ui/catalog/IdentityRegistrationPreview.tsx"]){
  const src=read(file);
  assert.match(src,/useShellLanguage\(\)/,file);
  assert.doesNotMatch(src,/useState<Locale>\("en"\)/,file+" keeps a private English-only language");
 }
 // M23-S01/S03/S05 render the maintenance panel beside the workbench, outside its language provider.
 const maint=read("apps/web/components/maintenance/MaintenancePanel.tsx");
 assert.match(maint,/<OpsLangProvider lang=\{lang\}>/);
 assert.match(maint,/useOpsLang\(\)/);
});
