// On a new hospital the maternity and programme pages say what is missing in plain words; one list that fails does not close the others.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
// The browser clients name their neighbours without an ending; Node wants the file.
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(name.startsWith("."))return next(name+".ts",context);throw e;}}});
const {readRefusal,refusal}=await import("../apps/web/lib/maternity/client.ts");
const {errorText}=await import("../apps/web/lib/programmes/pages.ts");
const page=readFileSync(new URL("../apps/web/components/wards-maternity/MaternityDrawn.tsx",import.meta.url),"utf8");

test("a list that could not be read never talks about saving, and says when the module is off",()=>{
 for(const l of ["en","fr"])for(const r of [{error:"maternity_unavailable",status:503},{error:"permission_denied",status:403},{error:"offline",status:0}])
  assert.doesNotMatch(readRefusal(l,r),/saved|enregistré|_/);
 assert.equal(readRefusal("en",{error:"module_not_authorized",status:503}),refusal("en",{error:"module_not_authorized",status:503}));
});

test("a refused save is not told as a service that did not answer",()=>{
 assert.match(refusal("en",{error:"unknown_code",status:403}),/permission/);assert.match(refusal("en",{error:"csrf_denied",status:403}),/Reload/);
});

test("a programme answer without words of its own shows no code",()=>{
 for(const l of ["en","fr"])for(const code of ["response_too_large","some_new_code","programmes_unavailable"])assert.doesNotMatch(errorText(l,code),/_/);
});

test("each maternity page stands on its own list, and an unread number is not a zero",()=>{
 assert.match(page,/const matErr=listErr\[LIST_OF\[view\]\]/);assert.doesNotMatch(page,/if\(a\.ok&&b\.ok&&c\.ok&&d\.ok\)/);
 assert.match(page,/bedsFailed\?"—":n/);
});

test("a form with nobody to choose names the step that comes first, and its page is known before the form is drawn",()=>{
 for(const k of ["labstart","notify","pncheck","tag"])assert.ok(page.includes('if(k==="'+k+'"'),k);
 assert.match(page,/:firstStep\(form\)\}/);
 assert.ok(page.indexOf("const headFor")<page.indexOf("const formDialog"));assert.ok(page.indexOf("const tab=")<page.indexOf("const formDialog"));
});

test("a bed board that cannot be read never closes the midwife's page",()=>{
 const home=readFileSync(new URL("../apps/web/components/wards-maternity/WardsHome.tsx",import.meta.url),"utf8");
 assert.match(home,/goesOn=role==="midwife"/);for(const p of ["loading","denied","unavailable"])assert.ok(home.includes('phase==="'+p+'"&&!goesOn'),p);
});
