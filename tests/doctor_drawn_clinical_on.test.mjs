// Owner order 14 December 2026: every drawn control on the doctor's Results inbox, Orders and prescriptions, Referrals and Clinical documents is on.
// A drawn action with no hospital service runs on screen and its last step says plainly that nothing was saved.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const root=new URL("../apps/web/components/doctor-drawn/",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const pages={results:"results/DrawnResultsInbox.tsx",orders:"orders/DrawnOrders.tsx",referrals:"referrals/DrawnReferrals.tsx",documents:"documents/DrawnClinicalDocuments.tsx"};

test("the not-connected notice is said in English and French",()=>{
 const k=read("results/not-yet.tsx");
 assert.match(k,/Not connected to the hospital system yet: nothing was saved\./);
 assert.match(k,/Pas encore relié au système de l'hôpital : rien n'a été enregistré\./);
 assert.doesNotMatch(k,/\bdisabled\b(?!=)/,"NotYet never renders a plain disabled button");
 assert.match(read("results/kit.tsx"),/export \{NotYet as Disabled\} from "\.\/not-yet"/,"the kit's drawn-but-unconnected button is the enabled one");
});

test("no drawn control is hard-disabled on the four pages",()=>{
 for(const [name,file] of Object.entries(pages)){
  const src=read(file);
  assert.doesNotMatch(src,/\sdisabled\s/,name+": a bare `disabled` attribute keeps a drawn control off");
  assert.doesNotMatch(src,/disabled=\{!author|disabled=\{!!blocked|disabled=\{!!why\}/,name+": a drawn control answers why instead of being off");
 }
});

test("each unconnected drawn flow ends on the notice",()=>{
 assert.match(read(pages.results),/NotYetForm[\s\S]*panelForms/,"Remind, Call, Admit and Follow-up are side forms");
 assert.match(read(pages.results),/chip==="blood"[\s\S]*NOT_CONNECTED_LIST/,"the Blood chip opens and says there is nothing to show");
 assert.match(read(pages.orders),/orderForms\(lang\)\.transfusion/,"Request a transfusion is a side form");
 assert.match(read(pages.orders),/orderForms\(lang\)\.ask/,"Ask the department is a side form");
 assert.match(read(pages.orders),/note:w\.whyBlood/,"the Blood tab is open, not disabled");
 assert.match(read(pages.referrals),/setNc\(NOT_CONNECTED\[lang\]\)/,"reminder, read and close, and full record say nothing was saved");
 assert.match(read(pages.referrals),/setError\(blocked\+" "\+NOT_CONNECTED\[lang\]\)/,"Sign and send says why and that nothing was saved");
 const docs=read(pages.documents);
 for(const k of ["sick","discharge","referral","report","sendPatient"])assert.match(docs,new RegExp('\\b'+k+':\\{title'),"documents: "+k+" form");
 assert.match(docs,/value=\{pin\}/,"the signing PIN field takes input");
});
