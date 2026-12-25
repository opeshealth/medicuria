// Run: node --test apps/web/components/stock-office/stock-forms-reach-service.test.mjs
// Every address a stock or buying form saves to must pass the web proxy; one that does not answers "route_denied" and nothing is saved.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {loadProxies,ID} from "../../../../tests/helpers/web_proxy_routes.mjs";
const here=dirname(fileURLToPath(import.meta.url)),web=resolve(here,"../..");
test("every address a form of the stock pages saves to reaches the service",async()=>{
 const {operations}=await loadProxies(web);
 const source=readFileSync(resolve(here,"StockDrawnPages.tsx"),"utf8");
 const base={OFFICE:"M22/stores/office/",BUY:"M21/procurement/office/"};
 const paths=[...source.matchAll(/\{path: ([^,{}]+), body:/g)].map(m=>m[1].split(" + ").map(x=>base[x]??(x.startsWith('"')?x.slice(1,-1):ID)).join(""));
 assert.ok(paths.length>10,"the forms were not found: "+paths.length);
 const denied=[];for(const p of new Set(paths)){const r=await operations("POST",p);if(!r.ok)denied.push(p+" "+r.error);}
 assert.deepEqual(denied,[]);
});
