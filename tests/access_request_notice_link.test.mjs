// A message about an access request opens the access requests, not Onboarding, which shares their address. The notification service takes only
// ?record=<id> in a link, so the page is chosen from the id; Onboarding itself is opened with a staff ID.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),app=createRequire(path.join(root,"apps/web/package.json"));
const ts=app("typescript"),read=f=>readFileSync(path.join(root,f),"utf8");
const ID="11111111-0000-4000-8000-000000000001";
/** The page the address opens, with every page itself left out. */
function opened(search,screenId="M33-S02"){
 const asked=[],out=ts.transpileModule(read("apps/web/components/identity-and-access/admin-it/AdminItScreen.tsx"),{fileName:"a.tsx",compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const pageFor=(id,view)=>{const page=view||(id==="M33-S02"?"onboarding":"accounts");asked.push(page);return page;};
 const module={exports:{}};
 new Function("require","module","exports",out)(name=>name.startsWith("react")?app(name):name==="next/navigation"?{useSearchParams:()=>new URLSearchParams(search)}
  :name.endsWith("/client")?{uuid:/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i}
  :name.endsWith("/model")?{pageFor,roleForProfile:()=>"admin",canOpen:()=>true}:{__esModule:true,default:{}},module,module.exports);
 module.exports.AdminItFromAddress({screenId,profile:"JOB-ITADMINISTRATOR"});
 return asked[0];
}
test("the link of the message opens the access requests; every other address opens what it did",()=>{
 assert.equal(opened("record="+ID),"requests");
 assert.equal(opened(""),"onboarding");
 assert.equal(opened("record=PPH-0012"),"onboarding");
 assert.equal(opened("view=pharmacy&record="+ID),"pharmacy");
 assert.equal(opened("record="+ID,"M33-S01"),"accounts");
});
test("the notification service accepts the link the sign-in service writes",()=>{
 const link=read("services/staff-signin/src/main/java/org/medicuria/signin/StaffNoticeSender.java").match(/more \? hr \? "[^"]+" : "([^"]+)" \+ n\.account\(\)/)[1]+ID;
 const allowed=read("services/operations-core/src/main/java/org/medicuria/operations/domain/OperationWorkflow.java").match(/STAFF_PAGE=Pattern\.compile\("(.+)"\);/)[1].replaceAll("\\\\","\\");
 assert.match(link,new RegExp("^(?:"+allowed+")$"));assert.ok(link.length<=155);
});
