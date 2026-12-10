// Who keeps the hospital medicines list. Owner decision, 11 December 2026: the pharmacist adds and corrects medicines,
// the pharmacy technician can read the list, and approval stays with the medical director.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const lines = f => readFileSync(new URL("../" + f, import.meta.url), "utf8").split(/\r?\n/);
const extra = who => lines("deploy/synthetic/init/pilot-roles.catalog").filter(l => l.startsWith(who + "|content|")).flatMap(l => l.split("|")[3].split(","));
const APPROVAL = ["m30:formulary_approve", "m30:activation_manage", "m30:review_clinical", "m30:review_policy", "m30:approval_revoke", "m30:mapping_approve"];

test("the pharmacist can add and correct medicines and keep the stock list", () => {
  for (const p of ["m30:formulary_read", "m30:formulary_edit", "m30:stocklist_manage", "m30:terminology_import"]) assert.ok(extra("pharmacist").includes(p), p);
});

test("the pharmacy technician can read the list and nothing more", () => {
  assert.deepEqual(extra("pharmtech"), ["m30:formulary_read"]);
});

test("nobody in the pharmacy can approve a medicine or put it in force", () => {
  for (const who of ["pharmacist", "pharmtech", "pharmacychecker", "medconfigmaker", "medconfigchecker"])
    for (const p of APPROVAL) assert.ok(!extra(who).includes(p), who + " " + p);
  const jobs = lines("deploy/synthetic/init/job-accounts.catalog").filter(l => l.startsWith("jobpharm")).join(" ");
  assert.ok(jobs.length > 0);
  assert.doesNotMatch(jobs, /contentclinicalreviewer|contentpolicyreviewer/);
});

test("the service still refuses a person approving their own entry", () => {
  assert.ok(lines("services/clinical-content-core/src/main/java/org/medicuria/content/FormularyService.java").join(" ").includes("approver_must_be_independent"));
});
