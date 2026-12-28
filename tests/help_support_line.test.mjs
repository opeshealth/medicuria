// 22 December 2026: every Help page says whom to call, from the hospital profile's telephone number. Without a number nothing is made up, and only a
// person who may change the hospital settings is told where to enter it. Also: menu entries and calls that a job may not use are not offered or sent.
import test from "node:test";
import assert from "node:assert/strict";
import {PLATFORM_HOME_AREAS,platformHomeEmpty} from "../apps/web/lib/app-shell/navigation-contract.mjs";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=f=>readFileSync(path.join(root,"apps/web",f),"utf8");
const app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript"),React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
const NEUTRAL={values:{phone:null}};let profile=NEUTRAL;
const m={exports:{}};
new Function("require","module","exports",ts.transpileModule(web("components/app-shell/SupportLine.tsx"),{compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>
 name==="next/link"?{__esModule:true,default:p=>React.createElement("a",p)}:name.endsWith(".css")?{__esModule:true,default:{}}
 :name.endsWith("/facility-profile")?{useFacilityProfile:()=>profile}:name.endsWith("/facility-settings")?{NEUTRAL_PROFILE:NEUTRAL}
 :name.endsWith("workforce-routes.mjs")?{screenPath:()=>"/workforce/facility/facility-hierarchy"}:app(name),m,m.exports);
const {SupportLine,isHelpAddress}=m.exports;
const show=(p,maySet,lang="en")=>{profile=p;return renderToStaticMarkup(React.createElement(SupportLine,{lang,maySet}));};

test("the hospital's own number is shown, in both languages",()=>{
 const p={values:{phone:"+237 600 00 00 00"}};
 assert.match(show(p,false),/Call the hospital on .*href="tel:\+237600000000"/);assert.match(show(p,false,"fr"),/Appelez l’hôpital au /);
});
test("no number: staff see nothing, the administrator is told where to enter it, and an unread profile is not an empty one",()=>{
 const empty={values:{phone:null}};
 assert.equal(show(empty,false),"");assert.match(show(empty,true),/No number to call is saved.*facility-hierarchy/);assert.match(show(empty,true,"fr"),/Aucun numéro à appeler/);
 assert.equal(show(NEUTRAL,true),"");
});
test("every Help address of the menus is known, and no other address",()=>{
 const hrefs=[...web("lib/app-shell/role-nav.json").matchAll(/"href": "([^"]+)"/g)].map(x=>x[1]);
 const help=hrefs.filter(isHelpAddress);assert.ok(new Set(help).size>=15,String(new Set(help).size));
 for(const h of ["/workforce/workspace/help-and-support","/workforce?desk=help"])assert.equal(isHelpAddress(h),true);
 for(const h of ["/workforce","/workforce/programmes/universal-health-coverage/waiver-support","/workforce/records?q=help"])assert.equal(isHelpAddress(h),false);
});
test("who may enter it: the right to manage the hospital settings",()=>{
 const st=p=>featureStatuses({operations:{ok:true,permissions:p}})["read.hospitalSettings"];
 assert.equal(st(["m29:settings_manage"]),"available");assert.equal(st(["m29:read"]),"role");
});
test("the shell puts it on the Help pages, and the Platform link only where a platform page can be opened",()=>{
 const shell=web("components/app-shell/AppShell.tsx");
 assert.match(shell,/isHelpAddress\(currentHref\)&&!drawn\?\.total&&<SupportLine lang=\{lang\} maySet=\{state\.statuses\["read\.hospitalSettings"\]==="available"\}\/>/);
 assert.match(shell,/\{platformLink&&<Link href="\/platform"/);
 assert.match(shell,/PLATFORM_HOME_AREAS\.some\(id=>canOpen\(id\)\)/);
 // A job without a starting task there (surgeon: privacy only; pharmacist: clinical content) goes back to its own work instead of an empty page.
 const at=statuses=>platformHomeEmpty({identityReady:true,signedIn:true,statuses});
 assert.equal(at({M32:"available",M30:"available",M38:"available",M40:"role"}),true);
 for(const id of PLATFORM_HOME_AREAS){assert.equal(at({[id]:"available"}),false);assert.equal(at({[id]:"check"}),false);}
 assert.equal(platformHomeEmpty({identityReady:true,signedIn:false,statuses:{}}),false);
 assert.match(web("app/platform/page.tsx"),/if\(platformHomeEmpty\(state\)\)redirect\("\/workforce\?refused=1"\)/);
 const tasks=[...web("components/app-shell/ModuleHome.tsx").matchAll(/^ \{id:"(M\d\d)-S01",icon:/gm)].map(m=>m[1]);
 assert.deepEqual(tasks.sort(),[...PLATFORM_HOME_AREAS].sort(),"the areas are the ones the page lists");
 assert.match(web("components/dashboards/doctor/drawn/DoctorHelp.tsx"),/<SupportLine /);
});
test("the entries waiting for a second person are asked for only by a job that may decide them",()=>{
 assert.match(web("components/profile/ProfileReviews.tsx"),/if\(!may\)return;/);
});
