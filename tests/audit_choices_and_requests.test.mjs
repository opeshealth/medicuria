// Audit search offered ten times "Name not available", and Human Resources got the list of new staff instead of the access requests (browser walk, 25 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {numbered} from "../apps/web/lib/audit/numbered.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("choices that read the same get a number, the others do not",()=>{
 assert.deepEqual(numbered([["a","No name"],["b","Awa"],["c","No name"]]),[["a","No name (1)"],["b","Awa"],["c","No name (2)"]]);
});
test("a job outside the drawing opens the access requests at their address and from a notice",()=>{
 const page=read("apps/web/components/identity-and-access/admin-it/AdminItScreen.tsx");
 assert.match(page,/page==="onboarding"&&asksForRequests\(q\.get\("view"\),record\)\)return .*page="requests"/);
});
test("Escape closes the search window at the first press",()=>{
 assert.match(read("apps/web/components/app-shell/GlobalSearchModal.tsx"),/e\.key === "Escape"\) \{\s+e\.preventDefault\(\);\s+onClose\(\);/);
});
