// Owner, 28 December 2026. (1) The reception forms stand on one grid that fits every screen width. (2) Every phone field of the staff pages is the
// one phone box, with the hospital's dialling code (setting m29.phone.countryCode). Read from the sources; line ends are made plain (CI is Linux).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const web="apps/web/";

test("the reception field grid: one auto-fill grid for every form, no fixed number of columns",()=>{
 const css=read(web+"components/dashboards/office/reception-overrides.css");
 assert.ok(!/cx-fields[^{}]*\{[^}]*repeat\(\s*\d+\s*,/.test(css.replace(/\/\*[\s\S]*?\*\//g,"")),"no grid of fields has a fixed number of columns");
 assert.match(css,/\.dw-4 \.cx-fields\.cx-fields\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,var\(--field-min\)\),1fr\)\);[^}]*align-items:start/);
 assert.match(css,/\.dw-4 \.cx-fields\.cx-fields>:is\(label\.w,label\.c,:not\(label\)\)\{grid-column:1\/-1\}/,"a tick box, a wide field and a note take a whole row");
 assert.match(css,/\.dw-4 \.cx-fields \.rc-lab\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/,"one line of label above every control");
 assert.match(css,/\.dw-4 \.cx-fields\.cx-fields :is\(input:not\(\[type="checkbox"\],\[type="radio"\]\),select\)\.in\{block-size:var\(--control-height\);min-block-size:var\(--control-height\)\}/,"every control 44px");
 const plain=css.replace(/\/\*[\s\S]*?\*\//g,"");
 assert.ok(!/\b\d+px\b/.test(plain.slice(plain.indexOf(".dw-4 .cx-fields.cx-fields{"))),"tokens only in the new rules");
 const kit=read(web+"components/dashboards/office/reception-kit.tsx");
 assert.match(kit,/<span className="rc-lab" title=\{typeof label==="string"\?label:undefined\}>\{label\}<\/span>\{children\}/);
});

test("register a patient: every id and hook stays, the next of kin has its own heading, both phones are the phone box",()=>{
 const page=read(web+"components/dashboards/office/ReceptionPages.tsx");
 for(const hook of ['data="who"','data="contact"','data="identity"','data="visit-today"',"data-reception-register-result","data-reception-register-wrong","data-reception-consent-ask","data-reception-consent","data-reception-id-type","data-reception-save-patient","data-reception-save-send",'id="rx-reg-bk"','id="rx-reg-sex"','id="rx-reg-lg"','id="rx-reg-idt"','id="rx-reg-cs"','id="rx-reg-parent"'])assert.ok(page.includes(hook),hook);
 assert.match(page,/<PhoneInput id=\{"rx-reg-"\+k\} className="in" lang=\{lang\} value=\{v\[k\]\} onValueChange=\{set\(k\)\} aria-invalid=\{isBad\("rx-reg-"\+k\)\}\/>/);
 assert.match(page,/\{phone\("ph",t\.phone\)\}\{text\("addr",t\.town\)\}/);
 assert.match(page,/<h3 className="rc-group">\{t\.kin\}<\/h3><div className="cx-fields">\s*\{text\("kin",t\.kin\)\}\{text\("rel",t\.relation\)\}\{phone\("kph",t\.kinPhone\)\}/);
 assert.match(page,/if\(phoneProblem\(v\.ph\)\)wrong\.push\(\["rx-reg-ph",rw\.badPhone\]\);\s*if\(phoneProblem\(v\.kph\)\)wrong\.push\(\["rx-reg-kph",rw\.badKinPhone\]\);/,"R4 stays");
});

const BOXES=[
 ["components/dashboards/office/ReceptionPages.tsx",3],["components/dashboards/office/ReceptionWorkflows.tsx",1],["components/consultation/ArrivalDesk.tsx",1],
 ["components/encounters/FollowUpDrawer.tsx",1],["components/dashboards/doctor/drawn/DoctorFollowUps.tsx",1],["components/dashboards/doctor/drawn/ResultReviewDrawer.tsx",1],
 ["components/lab/drawn/LabFlow.tsx",1],["components/lab/drawn/LabAnalyserSendout.tsx",1],["components/referrals/ReceivingHospitals.tsx",1],["components/profile/MyProfile.tsx",1],
 ["app/workforce/clinical/SharedOps001Workspace.tsx",1],["components/hr/people/Frame.tsx",1],["components/identity-and-access/admin-it/ui.tsx",1],["components/drawn-support/register/RegisterApp.tsx",1],["components/facility-configuration/ProfileSection.tsx",1],
];
test("every converted form uses the one phone box and has no plain telephone input left",()=>{
 for(const [file,least] of BOXES){
  const s=read(web+file);
  assert.match(s,/import \{PhoneInput\} from "[./]+(components\/)?ui\/PhoneInput";/,file);
  assert.ok((s.match(/<PhoneInput\b/g)||[]).length>=least,file+" has its phone boxes");
  assert.ok(!/<input\b[^>]*type="tel"/.test(s),file+" has no plain tel input");
 }
});
test("the ids that tests and labels use stay on the number box",()=>{
 for(const [file,id] of [["components/consultation/ArrivalDesk.tsx",'id="arrival-phone"'],["components/encounters/FollowUpDrawer.tsx",'id="cw-fu-phone"'],["components/dashboards/doctor/drawn/DoctorFollowUps.tsx",'id="bf-ph"'],
  ["components/dashboards/doctor/drawn/ResultReviewDrawer.tsx",'id="rr-ph"'],["components/lab/drawn/LabFlow.tsx",'id="rg-dp"'],["components/lab/drawn/LabAnalyserSendout.tsx",'id="so-lab-t"'],["components/referrals/ReceivingHospitals.tsx",'id={id+"-phone"}']])
  assert.ok(new RegExp("<PhoneInput "+id.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).test(read(web+file)),file+" "+id);
});
test("forms drawn from a list of fields: a telephone field is the phone box",()=>{
 assert.match(read(web+"components/hr/people/Frame.tsx"),/f\.type==="tel"\?<PhoneInput value=\{values\[f\.k\]\?\?""\} onValueChange=\{v=>set\(f\.k,v\)\}/);
 const forms=read(web+"components/hr/people/forms.ts");
 assert.ok(forms.includes('f("phone",t("Telephone","Téléphone"),"tel",true)'));assert.ok(forms.includes('type:f.k==="phone"?"tel":"text"'));
 assert.match(read(web+"components/identity-and-access/admin-it/ui.tsx"),/if\(f\.type==="tel"\)return <label><span>\{label\}\{star\}<\/span><PhoneInput /);
 const reg=read(web+"components/drawn-support/register/RegisterApp.tsx");
 assert.match(reg,/if\(f\.t==="tel"\)return <label>\{label\}<TelInput name=\{f\.k\} lang=\{lang\} value=\{value\?\?""\}\/><\/label>;/);
 assert.match(reg,/return <PhoneInput name=\{name\} lang=\{lang\} value=\{v\} onValueChange=\{setV\}\/>;/,"the form still reads the value by its name");
});

test("the phone box: number first in the page, code inside the same box, hidden value for a form read by name, a remark that never blocks",()=>{
 const s=read(web+"components/ui/PhoneInput.tsx");
 assert.ok(s.indexOf("<input {...rest} id={id}")<s.indexOf("<select className={styles.code}"),"the number box is first: a label around the field names it");
 assert.match(s,/type="tel" inputMode="tel"/);assert.match(s,/aria-label=\{t\.code\}/);
 assert.match(s,/\{name&&<input type="hidden" name=\{name\} form=\{form\} value=\{stored\}\/>\}/);
 assert.match(s,/if\(sent!==stored\)onValueChange\(sent\);/,"nothing is written back that the person did not change");
 assert.ok(!/setCustomValidity|aria-invalid=\{/.test(s),"the remark refuses nothing");
 for(const words of ["Country code","Indicatif du pays","Other","Autre","Please check it.","Veuillez le vérifier."])assert.ok(s.includes(words),words);
 const css=read(web+"components/ui/phone-input.module.css");
 assert.match(css,/select\.code\.code\{order:-1;/,"the code is drawn before the number");
 assert.ok(!/#[0-9a-fA-F]{3,6}\b|box-shadow|gradient/.test(css),"tokens only, flat");
});

test("the dialling code is a hospital setting: register, service, contract and the profile every page reads",()=>{
 const entry=JSON.parse(read("registers/facility-settings.d/phone-country-code.json"))[0];
 assert.equal(entry.key,"m29.phone.countryCode");assert.equal(entry.default,"237");assert.equal(entry.serviceKey,"phone_country_code");assert.equal(entry.state,"working");
 assert.ok(JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")).some(x=>x.key==="m29.phone.countryCode"),"the built register has it");
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 assert.match(java,/SettingSpec\.text\("phone_country_code",[^;]*"237",3,PHONE_COUNTRY_CODE\)/);assert.ok(java.includes('PHONE_COUNTRY_CODE="[1-9][0-9]{0,2}"'));
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/FacilityDisplayApi.java"),/settings\.pausedFormHours\(member\),settings\.phoneCountryCode\(member\)\)/);
 const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m29-facility-profile-v1.json"));
 assert.equal(contract.components.schemas.DisplayProfile.properties.phoneCountryCode.pattern,"^[1-9][0-9]{0,2}$");
 const profile=read(web+"lib/facility-configuration/facility-settings.ts");
 assert.ok(profile.includes('...(typeof value.phoneCountryCode==="string"&&/^[1-9]\\d{0,2}$/.test(value.phoneCountryCode)?{phoneCountryCode:value.phoneCountryCode}:{})'));
 assert.match(read(web+"components/ui/PhoneInput.tsx"),/export function useDiallingCode\(\):string\{return diallingCode\(useFacilityProfile\(\)\.phoneCountryCode\);\}/);
});
