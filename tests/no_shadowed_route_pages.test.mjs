// A registered screen address is served by the shared screen page through a rewrite. A page file at the same address
// would never run, so editing it would change nothing: none may exist.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {screens,roleHomes} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const app=new URL("../apps/web/app",import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,"$1");
const pageAt=route=>app+route+"/page.tsx";

test("no page file sits at a registered screen address",()=>{
 assert.deepEqual(screens.filter(s=>existsSync(pageAt(s.route))).map(s=>s.route),[]);
});
test("no page file sits at a role home address",()=>{
 assert.deepEqual(Object.values(roleHomes).filter(path=>existsSync(pageAt(path))),[]);
});
test("an old address kept in the catalogue is a redirect, never a second page",()=>{
 const old=screens.flatMap(s=>s.legacyRoute&&!s.legacyRoute.includes("?")?[s.legacyRoute]:[]);
 assert.deepEqual(old.filter(path=>existsSync(pageAt(path))),[]);
});
