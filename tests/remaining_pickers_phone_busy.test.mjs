// Launch test, 28 December 2026. (1) The patient look-ups that still waited for a button search while the name is typed. (2) The last telephone
// fields are the one phone box. (3) The Sign button of a clinical note keeps its words and a turning mark while the signature is under way.
// Read from the sources; line ends are made plain (CI is Linux).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");

test("the box of a search while typing: combobox with a list box, keys, and the marks the browser tests hold",()=>{
 const s=web("components/shared-pickers/LiveBox.tsx");
 for(const part of ['role="combobox"','aria-autocomplete="list"','aria-expanded={shown}','aria-controls={list}','aria-activedescendant={current?id+"-hit-"+current:undefined}',
  'role="listbox" aria-label={listLabel}','role="option" data-patient-id={o.v}','data-live-search=""','data-patients-found=""','aria-disabled={o.wait||undefined}'])assert.ok(s.includes(part),part);
 assert.match(s,/e\.key==="ArrowDown"\|\|e\.key==="ArrowUp"/);
 assert.match(s,/e\.key==="Enter"\)\{e\.preventDefault\(\);if\(current\)pick\(current\);else\{setOpen\(true\);onAsk\(\);\}\}/,"Enter chooses the entry in view, or asks at once");
 assert.match(s,/e\.key==="Escape"&&shown\)\{e\.preventDefault\(\);e\.stopPropagation\(\);/,"Escape closes the list, not the drawer around it");
 assert.match(s,/if\(e\.nativeEvent\.isComposing\)return;/);
 assert.match(s,/onMouseDown=\{e=>e\.preventDefault\(\)\}/,"a click on an entry does not take the box's focus away first");
 assert.match(s,/import css from "\.\/pickers\.module\.css";/,"the styles of the shared picker, no second set");
});

test("laboratory, register a sample: the patients show under the box while typing; the Search button and the ids stay",()=>{
 const s=web("components/lab/drawn/LabFlow.tsx"),form=s.slice(s.indexOf("function RegisterForm("));
 assert.match(form,/const finder=useMemo\(\(\)=>liveSearch\(/);
 assert.match(form,/finder\.type\(q,asked\?0:LIVE_SEARCH_WAIT_MS\)/);
 assert.match(form,/if\(q\.kind==="empty"\|\|q\.kind==="short"\)\{finder\.type\(null\);if\(asked\)setSearchErr\(/,"typing one letter shows no error; the button does");
 assert.match(form,/<LiveBox id="rg-q" className=\{f\.in\} style=\{\{flex:"1 1 0"\}\} value=\{query\} busy=\{searching\}/);
 assert.match(form,/onType=\{words=>\{setQuery\(words\);runSearch\(words,false\);\}\} onAsk=\{\(\)=>runSearch\(query,true\)\}/);
 assert.match(form,/onPick=\{id=>\{const h=hits\?\.find\(x=>x\.patientId===id\);if\(!h\)return;finder\.cancel\(\);setChosenPatient\(h\);/);
 assert.match(form,/useEffect\(\(\)=>\(\)=>finder\.cancel\(\),\[finder\]\)/);
 for(const hook of ['id="rg-p"','<label htmlFor="rg-q">','{say("Search","Rechercher")}</button>','id="rg-q-status"','"Searching…","Recherche en cours…"','if(!r.ok&&r.status===403)return "denied";'])assert.ok(form.includes(hook),hook);
 assert.doesNotMatch(form,/className=\{pages\.chip\} disabled=\{[^}]*searching/,"the Search button is never locked by the search under way");
});

test("doctor, register a patient: the duplicate check runs while the name or the birth date is typed; the button stays",()=>{
 const s=web("components/dashboards/doctor/drawn/PatientActions.tsx"),drawer=s.slice(s.indexOf("export function RegisterDrawer("));
 assert.match(drawer,/const dupSearch=useMemo\(\(\)=>liveSearch\(/);
 assert.match(drawer,/if\(identity\)check\(false,\{\.\.\.v,\[k\]:value\}\);/);
 assert.match(drawer,/dupSearch\.type\(dob\?\{legalName:name,dateOfBirth:dob\}:\{legalName:name\},asked\?0:LIVE_SEARCH_WAIT_MS\)/);
 assert.match(drawer,/\{dupSearch\.cancel\(\);setDup\(asked\?"noName":null\);return;\}/,"typing stays quiet; the button says when the name cannot be searched");
 assert.match(drawer,/answer:found=>setDup\(found\?\?"failed"\),failed:\(\)=>setDup\("failed"\)/,"a failed search never counts as no duplicate");
 assert.match(drawer,/<Btn icon=\{Search\} onClick=\{\(\)=>check\(true\)\} busy=\{dup==="checking"\}>/);
 assert.match(drawer,/\(!unknown&&\(!Array\.isArray\(dup\)\|\|!v\.cleared\)\)\)return;/,"registering still needs the check answered and ticked");
 assert.doesNotMatch(drawer,/run\.current/);
});

test("the patient look-up of the shared work page searches while typing; Search, Enter and Clear stay",()=>{
 const s=web("app/workforce/clinical/SharedOps001Workspace.tsx"),look=s.slice(s.indexOf("function PatientLookup("),s.indexOf("type BrowserSessions="));
 assert.match(look,/const live=useMemo\(\(\)=>liveSearch\(/);
 assert.match(look,/onChange=\{e=>\{setQuery\(e\.target\.value\);search\(false,e\.target\.value,dob\);\}\}/);
 assert.match(look,/\(!asked&&!numbered&&!born&&q\.length<2\)\)\{live\.type\(null\);setStatus\(asked\?"invalid":"idle"\);return;\}/,"from two letters; one letter says nothing");
 assert.match(look,/live\.type\(numbered\?\?\{[^;]*\},asked\?0:LIVE_SEARCH_WAIT_MS\)/);
 assert.match(look,/onSubmit=\{\(e:FormEvent<HTMLFormElement>\)=>\{e\.preventDefault\(\);search\(true\);\}\}/);
 assert.match(look,/const erase=useCallback\(\(\)=>\{live\.cancel\(\);setMatches\(\[\]\);/);
 assert.ok(look.includes('fetch("/api/registry/proxy/search",{method:"POST"')&&look.includes("signal,"),"the same route, and the search before it is cancelled");
});

test("cashier, billing and insurance: the one patient search lists the patients under the box; the list field stays as the second way",()=>{
 const find=web("components/billing-and-cashier/cx/patient-find.tsx");
 assert.match(find,/const live=useMemo\(\(\)=>liveSearch\(/);assert.match(find,/live\.type\(\{body,run\},LIVE_SEARCH_WAIT_MS\)/);
 assert.match(find,/\{k:"p",label:w\("Patient name or number"\),type:"text",pick:\{k:pick,options,busy:state==="busy"\}\}/);
 assert.match(find,/\{k:pick,label:w\("Patient"\),type:"select" as const,options,def:options\.length===1\?options\[0\]\.v:undefined\}/,"the list field and its one-match default stay");
 assert.match(find,/if\(!body\|\|!may\)\{live\.type\(null\);setFound\(\{state:body\?"denied":"idle",ids:\[\],run\}\);return;\}/);
 const kit=web("components/billing-and-cashier/cx/Kit.tsx");
 assert.match(kit,/if\(f\.type==="text"&&f\.pick\)\{const found=f\.pick;return <label key=\{f\.k\}[^\n]*<LiveBox id=\{id\(f\.k\)\} className="in" label=\{f\.label\}/);
 assert.match(kit,/onPick=\{x=>set\(found\.k,x\)\}/,"the patient chosen is written in the list field the forms already read");
 assert.match(web("components/billing-and-cashier/cx/Insurance.tsx"),/\.\.\.\(x\.pick\?\{pick:\{\.\.\.x\.pick,k:"old-"\+x\.pick\.k\}\}:\{\}\)/,"a renamed search keeps its list field");
 const words=web("components/billing-and-cashier/cx/words.ts");assert.ok(words.includes('"Patients":'));
});

test("the last telephone fields are the one phone box",()=>{
 for(const file of ["components/pharmacy/drawn/dispense.tsx","components/pharmacy/drawn/DispenseSheet.tsx"]){
  const s=web(file);
  assert.match(s,/import \{PhoneInput\} from "\.\.\/\.\.\/ui\/PhoneInput";/,file);
  assert.match(s,/<Field label=\{say\("Phone \(if any\)","Téléphone \(le cas échéant\)"\)\}><PhoneInput value=\{phone\} onValueChange=\{setPhone\} maxLength=\{40\}\/><\/Field>/,file);
  assert.ok(!/<input\b[^>]*type="tel"/.test(s),file+" has no plain tel input");
  assert.ok(s.includes("recipientPhone:other?phone.trim()||null:null"),file+" sends the same field");
 }
 const self=web("components/check-in/SelfRegistration.tsx");
 assert.match(self,/<PhoneInput id="self-phone" lang=\{lang\} autoComplete="tel" maxLength=\{20\} value=\{phone\} onValueChange=\{v=>\{setPhone\(v\);changed\(\);\}\}\/>/);
 assert.ok(!/<input\b[^>]*type="tel"/.test(self));
 assert.ok(self.includes("choose Other and write it with its country code")&&self.includes("choisissez Autre et écrivez-le avec l’indicatif du pays"));
 // The supplier's telephone: the drawn form is generated, so the field type is given where the form is made, and the dialog draws the phone box.
 assert.match(web("components/stock-office/StockDrawnForms.tsx"),/f\.type==="date"\?"date":f\.k==="tel"\?"tel":"text"/);
 const kit=web("components/drawn-work/DrawnKit.tsx");
 assert.match(kit,/:f\.type==="tel"\?<TelField name=\{f\.name\} value=\{f\.value\} lang=\{p\.lang==="fr"\?"fr":"en"\} \{\.\.\.dis\}\/>/);
 assert.match(kit,/return <PhoneInput name=\{name\} lang=\{lang\} value=\{v\} onValueChange=\{setV\} disabled=\{disabled\} maxLength=\{40\}\/>;/,"the form still reads the value by its name");
 const generated=web("components/stock-office/stock-forms-generated.ts");
 assert.match(generated,/"k": "tel",\n\s+"en": "Telephone",\n\s+"fr": "Téléphone",\n\s+"type": "text"/,"the generated file is not edited by hand");
});
test("a number typed at the public registration is kept with the hospital's code and passes the form's own check",async()=>{
 const {typedPhone,joinPhone}=await import("../apps/web/lib/phone-number.mjs"),{selfAnswers}=await import("../apps/web/lib/consultation/arrivals.mjs");
 const typed=typedPhone("677 000 001","237"),kept=joinPhone(typed.other,typed.national,"237");
 assert.equal(kept,"+237 677000001");
 assert.equal(selfAnswers([],{},"Somebody",kept).error??null,null);
 assert.equal(selfAnswers([],{},"Somebody",joinPhone(true,"+33 612345678","237")).error??null,null);
});

test("signing a note: the pressed button keeps its words beside a turning mark, and a second press does nothing",()=>{
 const own=web("components/clinical-documents/SignOwnDraft.tsx");
 assert.ok(own.includes('signing:"Signing…"')&&own.includes('signing:"Signature en cours…"'));
 assert.match(own,/if\(busy\|\|pressed\.current\)return;\n\s*pressed\.current=true;setBusy\(true\);/);
 assert.match(own,/finally\{pressed\.current=false;if\(alive\.current\)/);
 assert.match(own,/aria-busy=\{busy\|\|undefined\} onClick=\{\(\)=>void sign\(\)\} data-sign-own-draft="">\{busy\?<Loader2 className=\{"icon-md "\+styles\.spin\} aria-hidden="true" data-busy-mark=""\/>:<FileSignature className="icon-md" aria-hidden="true"\/>\}\{busy\?t\.signing:t\.sign\}<\/button>/);
 assert.doesNotMatch(own,/<button[^>]*disabled=\{busy\}/,"busy is not disabled: the button keeps its colour");
 const nurse=web("components/clinical-documents/NurseDocumentCreate.tsx");
 assert.ok(nurse.includes('signing:"Signing…"')&&nurse.includes('signing:"Signature en cours…"'));
 assert.match(nurse,/if\(busy\|\|under\.current\)return;/);assert.match(nurse,/under\.current=true;setSigning\(sign\);setBusy\(true\);/);assert.match(nurse,/finally\{under\.current=false;/);
 assert.match(nurse,/<button type="submit" className="button-primary" disabled=\{busy&&!signing\} aria-busy=\{\(busy&&signing\)\|\|undefined\}>\{busy&&signing\?turning:<FileSignature aria-hidden="true"\/>\}\{busy&&signing\?t\.signing:t\.sign\}<\/button>/);
 assert.match(nurse,/disabled=\{busy&&signing\} aria-busy=\{\(busy&&!signing\)\|\|undefined\} onClick=\{\(\)=>void save\(false\)\}>\{busy&&!signing\?turning:<Check aria-hidden="true"\/>\}\{busy&&!signing\?t\.saving:t\.save\}/);
 const css=web("components/clinical-documents/clinical-documents.module.css");
 assert.match(css,/\.spin\{animation:cd-spin \.8s linear infinite\}/);assert.match(css,/@keyframes cd-spin\{to\{transform:rotate\(360deg\)\}\}/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.spin\{animation:none\}\}/,"the mark stands still for a person who asked for less motion");
});

test("the phone box of a labelled field: the number box takes the form's own marks, and a browser test never fills the country-code list",()=>{
 const box=web("components/ui/PhoneInput.tsx");
 // The number box stands before the list of codes and takes the caller's id, aria-* and data-* (rest), so <label> and a test hook reach the number.
 assert.match(box,/<input \{\.\.\.rest\} id=\{id\} form=\{form\} type="tel"[\s\S]*?<select className=\{styles\.code\} aria-label=\{t\.code\}[^>]*data-phone-code=""/);
 assert.match(web("components/dashboards/office/ReceptionPages.tsx"),/<Field label=\{t\.phoneOpt\}[^\n]*<PhoneInput className="in" lang=\{lang\} value=\{phone\} onValueChange=\{setPhone\} data-reception-field="phone"\/>/,
  "the walk-in form marks its phone field for the arrivals browser test");
 const helper=readFileSync(new URL("./helpers/field-by-label.cjs",import.meta.url),"utf8");
 assert.ok(helper.includes(`.locator('select:not([data-phone-code]), [data-phone-input] > input[type="tel"]')`),"a field found by its label is the number box, never the code list");
});
