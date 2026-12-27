/** A screen that shows several settings of one module asks the service once, not once for each: the server page asked six times at the same moment. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readSettings,sharedSettings} from "../apps/web/lib/settings/client.ts";

test("reads of one module at the same moment share one answer, and nothing is kept afterwards",async()=>{
 const asked=[];let fail=false;
 globalThis.fetch=async url=>{asked.push(url);if(fail)throw new Error("offline");return new Response(JSON.stringify({settings:[],canEdit:false}),{status:200});};
 const all=await Promise.all([sharedSettings("/a"),sharedSettings("/a"),sharedSettings("/b")]);
 assert.deepEqual(asked,["/a","/b"]);assert.ok(all.every(x=>x.ok));
 fail=true;assert.equal((await sharedSettings("/a")).ok,false);
 fail=false;assert.equal((await sharedSettings("/a")).ok,true,"a failed read is asked again");
 asked.length=0;await Promise.all([readSettings("/a"),readSettings("/a")]);
 assert.equal(asked.length,2,"a screen that saves always gets a fresh answer");
});
test("the hooks use the shared read",()=>{
 const hooks=readFileSync(new URL("../apps/web/lib/settings/use-facility-codes.ts",import.meta.url),"utf8");
 assert.doesNotMatch(hooks,/readSettings/);assert.equal(hooks.match(/void sharedSettings\(base\)|if\(base\)void sharedSettings/g).length,3);
});
