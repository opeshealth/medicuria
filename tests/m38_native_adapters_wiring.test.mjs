import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const pins={"expo-secure-store":"15.0.7","expo-crypto":"15.0.7","@react-native-async-storage/async-storage":"2.2.0","@noble/ciphers":"1.3.0"};
test("both mobile apps pin the same exact native adapter dependencies, and the lockfile resolves them",()=>{
 const lock=JSON.parse(read("package-lock.json"));
 for(const app of ["staff-mobile","patient-mobile"]){
  const d=JSON.parse(read(`apps/${app}/package.json`)).dependencies;
  for(const [n,v] of Object.entries(pins)){assert.equal(d[n],v,app+" "+n);assert.equal(lock.packages["node_modules/"+n].version,v,"lock "+n);}
  assert.equal(lock.packages[`apps/${app}`].dependencies[Object.keys(pins)[0]],"15.0.7");
 }
});
test("composition files are identical, import the injected modules, and reach the shells only through Root.tsx after sign-in",()=>{
 const a=read("apps/staff-mobile/nativeOffline.ts"),b=read("apps/patient-mobile/nativeOffline.ts");
 assert.equal(a,b);
 for(const m of ["expo-secure-store","@react-native-async-storage/async-storage","expo-crypto","@noble/ciphers/aes"])assert.ok(a.includes(`'${m}'`),m);
 for(const app of ["staff-mobile","patient-mobile"]){
  for(const f of ["App.tsx","OfflinePanel.tsx","index.js"]){
   const t=read(`apps/${app}/${f}`);
   assert.ok(!t.includes("./nativeOffline")&&!t.includes("createNativeOfflineDevice"),app+"/"+f+" must not wire the adapters");
   assert.ok(!/configureOfflineRuntime\(\s*[^n)]/.test(t.replace("export function configureOfflineRuntime(r: MobileOfflineDevice | null)","")),app+"/"+f+" must not call configureOfflineRuntime");
  }
 assert.ok(read(`apps/${app}/Root.tsx`).includes("createController(")&&read(`apps/${app}/index.js`).includes("./Root"),app+" Root is the entry and the only wiring point");
 }
});
test("the SDK stays dependency-free: native.ts imports nothing but sibling SDK files",()=>{
 const s=read("packages/offline-device-sdk/src/native.ts");
 for(const m of s.matchAll(/^import .* from "([^"]+)"/gm))assert.ok(m[1].startsWith("./"),m[1]);
 assert.ok(!("dependencies" in JSON.parse(read("packages/offline-device-sdk/package.json"))));
});
