// Prepares the full route list (medicine-routes.json) for the hospital's review, through the app's own BFF routes, as the content author only:
//   1. publishes a new version of the route names (every code already published is kept);
//   2. writes a new version of the prescribing rule package: the same rules and golden cases, more ROUTE codes, and the route groups
//      ("PARENTERAL" on a medicine lets the prescriber choose a vein, a muscle or under the skin);
//   3. validates it and submits it for review, then STOPS and prints what the clinical lead and the second reviewer must do.
// It never approves and never activates: until people do that on the screens, prescribing keeps the routes in force today.
// Re-runnable. Run: node deploy/synthetic/import/medicine-routes.mjs [--package KEY]   (KEY: the rule package named in the prescribing settings)
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";

export const list = JSON.parse(readFileSync(new URL("./medicine-routes.json", import.meta.url), "utf8"));
const SOURCE = "Route list proposed for the hospital's medicines, for clinical review";

/** The concepts to publish: the hospital's list, plus every code already published that the list does not name, unchanged. */
export function nextConcepts(published) {
  const ours = new Set(list.routes.map(r => r.code));
  return [...list.routes.map(r => ({code: r.code, status: "ACTIVE", displayEn: r.en, displayFr: r.fr})),
    ...published.filter(c => !ours.has(c.code)).map(c => ({code: c.code, status: c.status, displayEn: c.displayEn, displayFr: c.displayFr ?? null, parent: c.parentCode ?? c.parent ?? null}))];
}
/** The same checksum the content service computes (Domain.contentChecksum). */
export function checksum(concepts) {
  const line = c => `${c.code}|${c.status}|${c.displayEn}|${c.displayFr ?? ""}|${c.parent ?? ""}`;
  return createHash("sha256").update([...concepts].sort((a, b) => a.code < b.code ? -1 : 1).map(line).join("\n"), "utf8").digest("hex");
}
/** The rule package in force with the wider route list. Its rules and every other code are left exactly as they are. */
export function nextDefinition(current) {
  const have = new Set((current.codeRefs ?? []).filter(r => r.kind === "ROUTE").map(r => r.system + " " + r.code));
  const add = list.routes.filter(r => !have.has(list.systemUri + " " + r.code)).map(r => ({kind: "ROUTE", system: list.systemUri, code: r.code}));
  return {...current, codeRefs: [...(current.codeRefs ?? []), ...add], routeGroups: {...(current.routeGroups ?? {}), ...list.routeGroups}};
}
const covers = def => nextDefinition(def).codeRefs.length === (def.codeRefs ?? []).length
  && Object.entries(list.routeGroups).every(([k, v]) => JSON.stringify(def.routeGroups?.[k]) === JSON.stringify(v));

async function main() {
  const {signIn} = await import("../e2e/demo-session.mjs");
  const at = process.argv.indexOf("--package"), KEY = at > 0 ? process.argv[at + 1] : "SYNTHETIC-M08-RULES", C = "/api/content/proxy/";
  const must = (r, what) => { if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
  const author = await signIn(process.env.PPH_AUTHOR || "contentauthor");

  // The package in force is the starting point: a route list is added to it, nothing in it is dropped.
  const versions = must(await author.get(`${C}packages?size=100&key=${KEY}`), "packages").items.filter(x => x.packageKey === KEY);
  const active = must(await author.get(`${C}activations?size=100&key=${KEY}`), "activations").items.find(x => x.subjectKey === KEY && x.status === "ACTIVE");
  if (!active) throw new Error(`no rule package ${KEY} is in force: name the one in the prescribing settings with --package`);
  const base = must(await author.get(`${C}packages/${active.subjectId}`), "package in force");
  if (covers(base.definition)) return console.log(`rule package ${KEY} v${base.versionNo} in force already holds the route list: nothing to do`);

  const system = must(await author.get(C + "code-systems?size=100"), "code systems").items.find(x => x.systemUri === list.systemUri);
  if (!system) throw new Error("the route list is not in the terminology yet: load the prescribing reference first");
  const terms = must(await author.get(`${C}code-systems/${system.id}/versions`), "versions");
  if ((terms.items ?? terms).some(x => x.status === "PUBLISHED" && x.versionLabel === list.versionLabel)) console.log("route names: already published");
  else {
    const now = must(await author.get(`${C}concepts?size=100&systemId=${system.id}`), "published routes");
    if ((now.total ?? 0) > now.items.length) throw new Error("the published route list has more than 100 codes: extend it on the Terminology screen instead");
    const concepts = nextConcepts(now.items);
    must(await author.post(`${C}code-systems/${system.id}/imports`, {versionLabel: list.versionLabel, declaredChecksum: checksum(concepts),
      effectiveFrom: new Date(Date.now() - 60000).toISOString(), provenance: SOURCE, concepts}), "import");
    console.log(`route names: published ${concepts.length}`);
  }

  // A version prepared by an earlier run is continued, never written twice.
  let pkg = null;
  for (const v of versions.filter(x => ["DRAFT", "VALIDATED", "IN_REVIEW", "APPROVED"].includes(x.status) && x.versionNo > base.versionNo).sort((a, b) => b.versionNo - a.versionNo)) {
    const full = must(await author.get(`${C}packages/${v.id}`), "package version");
    if (covers(full.definition)) { pkg = full; break; }
  }
  pkg ??= must(await author.post(C + "packages", {packageKey: KEY, definition: nextDefinition(base.definition), sourceAttribution: SOURCE, dependsOn: base.dependsOn,
    effectiveFrom: new Date(Date.now() - 60000).toISOString(), effectiveTo: base.effectiveTo ?? null,
    goldenCases: base.goldenCases.map(g => ({name: g.caseName, facts: g.facts, expected: g.expected}))}), "create");
  if (pkg.status === "DRAFT") pkg = must(await author.post(`${C}packages/${pkg.id}/validate`, {expectedVersion: pkg.version}), "validate");
  if (pkg.status === "VALIDATION_FAILED") throw new Error("validation failed: " + JSON.stringify(pkg.report).slice(0, 300));
  if (pkg.status === "VALIDATED") pkg = must(await author.post(`${C}packages/${pkg.id}/submit`, {expectedVersion: pkg.version}), "submit");

  console.log(`rule package ${KEY} v${pkg.versionNo}: ${pkg.status}. NOT approved and NOT in force. Next, by people:
  1. Clinical lead: "Content validation and approval", select ${KEY} v${pkg.versionNo}, read the route list and the groups, "Review as" Clinical review, "Approve" or "Reject" with a reason, "Record decision".
  2. A second reviewer, neither the author nor the clinical lead: the same screen, "Review as" Policy sign-off.
  3. A person allowed to activate, not the author: "Content activation and rollback", content type Rule package, version reference ${pkg.id}, "Check impact (dry run)", "Activate".`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main().catch(e => { console.error("STOPPED " + e.message); process.exitCode = 1; });
