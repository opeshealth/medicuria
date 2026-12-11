// D45: the prototype screen catalogue (/ui/catalog) is not part of a production deployment, and production pages do not link to it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {prototypeCatalogEnabled} from "../apps/web/lib/app-shell/prototype-catalog.mjs";

const read=path=>readFileSync(path,"utf8");
const files=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==="node_modules"||e.name===".next"?[]:files(join(dir,e.name))):/\.(tsx|ts)$/.test(e.name)?[join(dir,e.name)]:[]);

test("a production build has no prototype catalogue unless it is switched on by name",()=>{
 assert.equal(prototypeCatalogEnabled({NODE_ENV:"production"}),false);
 for(const value of ["1","TRUE","yes",""," true"])assert.equal(prototypeCatalogEnabled({NODE_ENV:"production",MEDICURIA_ENABLE_CATALOG:value}),false,value);
 assert.equal(prototypeCatalogEnabled({NODE_ENV:"production",MEDICURIA_ENABLE_CATALOG:"true"}),true);
 assert.equal(prototypeCatalogEnabled({NODE_ENV:"development"}),true);
 assert.equal(prototypeCatalogEnabled(undefined),true,"only a production build is closed by default");
});
test("the catalogue layout answers not-found from that one rule",()=>{
 const layout=read("apps/web/app/ui/catalog/layout.tsx");
 assert.match(layout,/if\(!prototypeCatalogEnabled\(process\.env\)\)\{?\s*notFound\(\)/);
 assert.ok(!/MEDICURIA_ENABLE_CATALOG!==/.test(layout),"no second copy of the rule");
});
test("no page outside the catalogue links to it unless the link is held back in production",()=>{
 let links=0;
 for(const file of [...files("apps/web/app"),...files("apps/web/components")]){
  if(file.replaceAll("\\","/").includes("/app/ui/catalog/"))continue;
  const source=read(file);
  for(const match of source.matchAll(/<(?:Link|a) href="\/ui\/catalog/g)){
   links++;
   assert.ok(source.slice(0,match.index).endsWith("{PROTOTYPE_CATALOG_LINKS&&"),file+" links to the prototype catalogue without the production guard");
  }
 }
 assert.ok(links>=7,"found "+links);
});
test("the link guard is fixed when the app is built and is off in production",()=>{
 assert.match(read("apps/web/lib/app-shell/prototype-catalog.mjs"),/export const PROTOTYPE_CATALOG_LINKS=process\.env\.NODE_ENV!=="production";/);
});
