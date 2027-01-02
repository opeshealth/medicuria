import test from "node:test";
import assert from "node:assert/strict";
import { watchList } from "./watch-list.ts";
import { isAllowed } from "./proxy-policy.ts";

function desk() {
 const s = { mark: "1.a" as string | null, reading: false, reads: 0, asked: 0 };
 const w = watchList(async () => { s.asked++; return s.mark === null ? { ok: false } : { ok: true, data: { mark: s.mark } }; }, () => s.reading);
 return { s, w, look: () => w.look(() => { s.reads++; }) };
}
test("the list is read once, then only when the bills changed", async () => {
 const d = desk();
 await d.look(); await d.look(); await d.look();
 assert.equal(d.s.reads, 1);
 d.s.mark = "2.b"; await d.look(); await d.look();
 assert.equal(d.s.reads, 2); assert.equal(d.s.asked, 5);
});
test("a change seen while the list is being read is not lost", async () => {
 const d = desk(); await d.look();
 d.s.mark = "2.b"; d.s.reading = true; await d.look();
 assert.equal(d.s.asked, 1, "nothing starts while the list is read");
 d.s.reading = false; await d.look();
 assert.equal(d.s.reads, 2);
});
test("a list that began while the mark was asked is left to finish, and compared again", async () => {
 let reading = false, reads = 0;
 const w = watchList(async () => { reading = true; return { ok: true, data: { mark: "x" } }; }, () => reading);
 await w.look(() => { reads++; }); assert.equal(reads, 0);
 reading = false; const again = watchList(async () => ({ ok: true, data: { mark: "x" } }), () => reading);
 await again.look(() => { reads++; }); assert.equal(reads, 1);
});
test("without a mark the list itself is read each time, and a failed list is read again", async () => {
 const d = desk(); d.s.mark = null; await d.look(); await d.look();
 assert.equal(d.s.reads, 2);
 d.s.mark = "1.a"; await d.look(); d.w.forget(); await d.look();
 assert.equal(d.s.reads, 4);
});
test("the browser may ask for the mark, and for nothing else under it", () => {
 assert.equal(isAllowed("GET", "worklists/unpaid/mark"), true); assert.equal(isAllowed("GET", "worklists/unpaid"), true);
 assert.equal(isAllowed("POST", "worklists/unpaid/mark"), false); assert.equal(isAllowed("GET", "worklists/unpaid/marks"), false);
});
