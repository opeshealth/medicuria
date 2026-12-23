// Staff shell, 22 December 2026: one form of tab title in both languages, one seal size, the kit's dialogs, and words that say what is known.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";

const web = "apps/web/", read = p => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const files = (dir, ok) => readdirSync(web + dir, {recursive: true, withFileTypes: true}).filter(f => f.isFile() && ok(f.name)).map(f => (f.parentPath ?? f.path).replaceAll("\\", "/") + "/" + f.name);
const pages = files("app/workforce", n => n === "page.tsx" || n === "layout.tsx");

test("a staff tab title reads 'Page · Medicuria' and is given in the language of the request", () => {
  assert.ok(pages.length > 50);
  for (const p of pages) {
    const s = read(p);
    assert.doesNotMatch(s, /export const metadata\b/, p);
    assert.doesNotMatch(s, /(?: - | — | \| )Medicuria"/, p);
  }
  for (const p of pages.filter(p => /app\/workforce\/(?:programmes|records|support-clinics)\//.test(p) && p.endsWith("page.tsx") && !/\bredirect\(/.test(read(p)))) assert.match(read(p), /export const generateMetadata=/, p);
});

test("the hospital seal has one size on a desktop and one on a phone", () => {
  assert.deepEqual([...read(web + "components/app-shell/app-shell.module.css").matchAll(/\.placeSeal\{[^}]*width:(\d+)px/g)].map(m => m[1]), ["48", "36"]);
});

test("no screen asks through the browser's own box", () => {
  for (const f of files("components", n => n.endsWith(".tsx"))) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ""), /window\.confirm\(/, f);
});

test("a licence counts as active only when its original is on file", () => {
  const src = read(web + "lib/hr/client.ts"), body = src.match(/export function hasActiveLicence\([\s\S]*?boolean \{\n([\s\S]*?)\n\}/)[1];
  const active = new Function("items", "today", body), licence = {kind: "LICENCE", status: "VERIFIED", expiresOn: "2030-12-31"};
  assert.equal(active([{...licence, documentRef: "Cabinet 2"}], "2026-12-22"), true);
  assert.equal(active([{...licence, documentRef: " "}], "2026-12-22"), false);
  assert.equal(active([{...licence, documentRef: null}], "2026-12-22"), false);
  assert.equal(active([{...licence, documentRef: "Cabinet 2", expiresOn: "2026-12-21"}], "2026-12-22"), false);
  assert.doesNotMatch(read("deploy/synthetic/e2e/seed-demo-profiles.mjs"), /approve: true/);
});
