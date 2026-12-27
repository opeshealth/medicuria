// Job menus (docs/specs/SPEC-job-roles.md): a job's menu holds everything the menus of the accounts it replaces held.
// Owner rule, 2026-12-10: no screen, tab, report or document may go missing when accounts and dashboards are merged.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { DEMO_ROLES, JOB_ROLES, PICKER_ROLES, SIGN_IN_ROLES, demoRole } from "../apps/web/lib/demo-login.mjs";
import roleNav, { dashboardProfile } from "../apps/web/lib/app-shell/role-nav.mjs";
import { profileFromPersona, profileHome } from "../apps/web/lib/app-shell/role-profile.mjs";
import { roleHomes, screens } from "../apps/web/lib/app-shell/workforce-routes.mjs";

const designed = JSON.parse(readFileSync("apps/web/lib/app-shell/role-nav.json", "utf8"));
const rows = readFileSync("deploy/synthetic/init/job-accounts.catalog", "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => {
  const [key, label, members] = l.split("|"); const [own, head] = members.split(";");
  return { key, label, own: own.split(",").filter(Boolean), head: head.split(",").filter(Boolean) };
});
const oldCards = DEMO_ROLES, jobCards = JOB_ROLES;
const entries = (profile) => new Set(roleNav.roles[profile].groups.flatMap((g) => [...g.ids, ...(g.links ?? []).map((l) => l.href)]));
const menusOf = (persona) => [...new Set([...oldCards.filter((c) => c.persona === persona).map((c) => c.menu), designed.personas[persona]].filter((m) => m && designed.roles[m]))];

test("the generated files are up to date", () => {
  execFileSync(process.execPath, ["tools/build_job_menus.mjs", "--check"], { stdio: "pipe" });
});

test("nothing is lost: every entry of every member's menu is in the job's menu", () => {
  for (const row of rows) {
    for (const [suffix, members] of [["", row.own], ["2", [...row.own, ...row.head]]]) {
      const profile = roleNav.personas[row.key + suffix]; assert.ok(roleNav.roles[profile], row.key + suffix);
      const have = entries(profile);
      for (const member of members) for (const menu of menusOf(member)) for (const entry of entries(menu))
        assert.ok(have.has(entry), `${row.key}${suffix} lost ${entry} (from ${member}, menu ${menu})`);
    }
    // The ordinary job never shows what only the department head tick adds... unless a member's own menu already did.
    const base = entries(roleNav.personas[row.key]), allowed = new Set(row.own.flatMap(menusOf).flatMap((m) => [...entries(m)]));
    for (const entry of base) assert.ok(allowed.has(entry), `${row.key} shows ${entry}, which no member's menu has`);
  }
});

test("every screen a staff sign-in could reach from its menu before is on some job's menu", () => {
  // identityreviewer: the approver of the access administrator job, retired on 22 December 2026 (0ddaa5e5a); kept for the browser checks only.
  const NOT_STAFF = new Set(["patient", "portalpatient", "queuedisplay", "revoked", "pharmacistdenied", "identityreviewer"]);
  const before = new Set(oldCards.filter((c) => !c.portal && !NOT_STAFF.has(c.persona)).flatMap((c) => [...entries(c.menu)]));
  const after = new Set(jobCards.flatMap((c) => [...entries(c.menu)]));
  const members = new Set(rows.flatMap((r) => [...r.own, ...r.head]));
  // A card whose account is in no job (legacy browser-lane accounts) is the only way an entry could drop out; none may.
  const dropped = [...before].filter((entry) => !after.has(entry));
  const orphanCards = oldCards.filter((c) => !c.portal && !NOT_STAFF.has(c.persona) && !members.has(c.persona)).map((c) => c.id);
  assert.deepEqual(orphanCards, [], "sign-in cards whose account is in no job");
  assert.deepEqual(dropped, []);
  // Every catalogue screen that was on a designed menu at all is still on a job menu.
  const onDesigned = new Set(Object.values(designed.roles).flatMap((r) => r.groups.flatMap((g) => g.ids)));
  const unlisted = screens.map((s) => s.id).filter((id) => onDesigned.has(id) && !after.has(id));
  // Menus no staff sign-in uses (patient and display menus) are the only allowed difference.
  const used = new Set(oldCards.filter((c) => !c.portal && !NOT_STAFF.has(c.persona)).map((c) => c.menu));
  const onlyUnused = unlisted.filter((id) => [...used].some((m) => entries(m).has(id)));
  assert.deepEqual(onlyUnused, []);
});

test("each job has one home, one menu, a card for the job and one for a second person", () => {
  assert.equal(jobCards.length, rows.length * 2);
  for (const row of rows) {
    const [first, second] = [jobCards.find((c) => c.persona === row.key), jobCards.find((c) => c.persona === row.key + "2")];
    assert.ok(first && second, row.key); assert.equal(first.second, false); assert.equal(second.second, true);
    assert.equal(first.en, row.label); assert.ok(first.fr && first.fr !== first.en || /^(Radiologue)$/.test(first.fr), row.key + " French name");
    for (const card of [first, second]) {
      assert.equal(profileFromPersona({ medicuria_persona: card.persona }), card.menu, card.id);
      assert.ok(Object.values(roleHomes).includes(card.home), card.id + " home");
      assert.equal(roleHomes[profileHome(card.menu)], card.home, card.id + " lands on its profile's home");
      assert.equal(first.home, second.home);
      const like = oldCards.find((c) => c.id === card.like); assert.ok(like && row.own.includes(like.persona), card.id + " takes its home from a member");
      assert.equal(dashboardProfile(card.menu), like.menu); assert.ok(designed.roles[dashboardProfile(card.menu)]);
    }
  }
  assert.equal(dashboardProfile("R01"), "R01"); assert.equal(dashboardProfile(null), null);
  assert.equal(new Set(SIGN_IN_ROLES.map((c) => c.id)).size, SIGN_IN_ROLES.length);
  assert.equal(demoRole("job-doctor").persona, "jobdoctor"); assert.equal(demoRole("doctor"), null);
  assert.ok(jobCards.filter((c) => c.second).every((c) => demoRole(c.id)?.second), "second persons still sign in on the server");
});

test("a reviewers-only sign-in page offers only the drawn roles (owner 2026-12-19); the open list is in signin_departments.test.mjs", () => {
  const ui = readFileSync("apps/web/app/login/LoginRolePicker.tsx", "utf8");
  assert.doesNotMatch(ui, /isExtra|<details/);
  const drawn = JSON.parse(readFileSync("apps/web/lib/demo-signin-drawn-roles.json", "utf8"));
  const listed = drawn.drawings.flatMap((d) => d.roles);
  assert.equal(new Set(listed).size, listed.length, "each role is listed once");
  for (const id of listed) assert.ok(SIGN_IN_ROLES.some((r) => r.id === id), id + " is a real sign-in role");
  for (const d of drawn.drawings) assert.ok(existsSync("docs/drawings/" + d.drawing), d.drawing);
  assert.deepEqual(PICKER_ROLES.map((r) => r.id), listed);
  for (const c of jobCards.filter((c) => !c.second)) assert.ok(listed.includes(c.id) || drawn.hidden[c.id], c.id + " is listed or hidden with a reason");
  for (const c of jobCards) assert.ok(demoRole(c.id), c.id + " still signs in on the server");
});
