/**
 * The privacy, audit, device and reliability pages can still be reached and keep their safety explanations.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const catalog = JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
const modules = catalog.groups.flatMap(group => group.modules);
const entries = { analytics: "M28", content: "M30", fleet: "M39", hr: "M24", nutrition: "M26", offline: "M38", reliability: "M40", audit: "M34", privacy: "M32" };
for (const [entry, moduleId] of Object.entries(entries)) {
  test(entry + " opens its retained registered first task without a directory or loop", () => {
    const module = modules.find(item => item.id === moduleId);
    const target = module.screens[0].route;
    const source = read("apps/web/app/workforce/" + entry + "/page.tsx");
    assert.match(source, /import \{ redirect \} from "next\/navigation"/);
    assert.ok(source.includes('redirect(screenPath("' + module.screens[0].id + '"))'));
    assert.notEqual(target, "/workforce/" + entry);
    assert.doesNotMatch(source, /<Hub|<nav|<Link|\.map\(/);
    if (target.startsWith("/workforce/")) {
      const renderer = read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
      assert.ok(renderer.includes('"' + module.screens[0].id + '"') || renderer.includes('screen.module==="' + moduleId + '"'));
    } else {
      const path = "apps/web/app" + target + "/page.tsx";
      assert.ok(existsSync(new URL("../" + path, import.meta.url)));
      assert.doesNotMatch(read(path), /redirect\(/);
    }
    for (const screen of module.screens) assert.ok(screen.route, "retained registered task " + screen.id);
  });
}
test("privacy and audit retain independent authority and legal safety explanations", () => {
  const privacy = read("apps/web/components/privacy/PrivacyWorkbench.tsx");
  assert.ok(privacy.includes("Institutional legal acceptance remains outstanding."));
  assert.ok(privacy.includes("La validation juridique institutionnelle reste en attente."));
  assert.ok(privacy.includes("Consent must be verified by an independent authority."));
  assert.ok(privacy.includes("Ce module ne divulgue pas de données cliniques."));
  assert.ok(read("apps/web/components/audit/AuditWorkbench.tsx").includes("original clinical documents are controlled by independent institutional authorities"));
});
test("native fleet configuration and reliability posture tasks remain available", () => {
  for (const [domain, task] of [["fleet", "configuration"], ["reliability", "posture"]]) {
    // UI rules 1.1: the one sidebar lists the task from the catalogue; the component keeps no menu of its own.
    const listed = modules.find(item => item.id === entries[domain]).screens.filter(screen => screen.route === '/workforce/' + domain + '/' + task);
    assert.equal(listed.length, 1, domain + " " + task + " is listed once in the staff menu catalogue");
    // The registered address is served by the shared screen page; a page file here would never run.
    assert.ok(!existsSync(new URL("../apps/web/app/workforce/" + domain + "/" + task + "/page.tsx", import.meta.url)));
  }
});
