// Static guards for UI audit v2 (2026-12-08) section 10: MOB-01..05 (mobile apps and the shared native kit) and
// DM-01..03 (deployment manager). Run from the repository root: node --test tests/mobile_dm_ui_rules.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = p => readFileSync(p, "utf8");

const KIT = "packages/mobile-runtime/ui/kit.tsx";
const MOBILE_FILES = [
  KIT, "packages/mobile-runtime/ui/PatientHome.tsx", "packages/mobile-runtime/ui/StaffHome.tsx", "packages/mobile-runtime/ui/SessionCard.tsx",
  "apps/staff-mobile/App.tsx", "apps/staff-mobile/Root.tsx", "apps/staff-mobile/OfflinePanel.tsx", "apps/staff-mobile/GateAttendance.tsx",
  "apps/staff-mobile/RegistrationPreview.tsx",
  "apps/patient-mobile/App.tsx", "apps/patient-mobile/Root.tsx", "apps/patient-mobile/OfflinePanel.tsx"
];
const numbers = (src, prop) => [...src.matchAll(new RegExp(prop + "\\s*:\\s*(\\d+)", "g"))].map(m => Number(m[1]));

test("MOB-01: the native kit has no palette of its own; every colour comes from the ux-core tokens", () => {
  const kit = read(KIT);
  assert.ok(!/#[0-9A-Fa-f]{3,8}\b/.test(kit), "no hex colour in kit.tsx");
  assert.ok(!/rgba?\(/.test(kit), "no rgb()/rgba() colour in kit.tsx");
  assert.ok(/from '\.\.\/\.\.\/ux-core\/src\/tokens\.ts'/.test(kit), "kit imports the ux-core tokens");
});

test("MOB-02: chips and other touch targets in the mobile apps are at least 48 px (bedside rule)", () => {
  const kit = read(KIT);
  const chip = /\bchip:\s*\{([^}]*)\}/.exec(kit);
  assert.ok(chip, "chip style present");
  assert.ok(/minHeight:\s*(48|TOUCH)\b/.test(chip[1]), "chip minHeight is 48");
  for (const file of MOBILE_FILES) {
    const small = numbers(read(file), "minHeight").filter(n => n < 48);
    assert.deepEqual(small, [], file + " has a touch target under 48 px");
  }
});

test("MOB-03/MOB-04: no 12-13 px type and no radius above the 8 px scale in the mobile apps", () => {
  for (const file of MOBILE_FILES) {
    const src = read(file);
    assert.deepEqual(numbers(src, "fontSize").filter(n => n < 14), [], file + " has type under 14 px");
    assert.deepEqual(numbers(src, "borderRadius").filter(n => n > 8), [], file + " has a radius above 8");
  }
});

test("MOB-05: offline status is in the shared header of both apps, so it shows on every screen", () => {
  for (const app of ["apps/staff-mobile", "apps/patient-mobile"]) {
    const root = read(app + "/Root.tsx");
    const header = /<View style=\{s\.header\}>([\s\S]*?)<ScrollView/.exec(root);
    assert.ok(header, app + ": shared header present");
    assert.ok(header[1].includes("<OfflineStatusLine"), app + ": offline status sits in the shared header");
    const body = root.slice(root.indexOf("<ScrollView"));
    assert.ok(!body.includes("<OfflineStatusLine"), app + ": offline status is not tied to a single tab");
  }
});

test("DM-01: deployment manager CSS has no animation, shimmer or gradient, and honours reduced motion", () => {
  const css = read("apps/deployment-manager/src/styles.css");
  assert.ok(!/@keyframes/.test(css), "no keyframes");
  assert.ok(!/animation(-name)?\s*:\s*(?!none)/.test(css), "no animation other than the reduced-motion reset");
  assert.ok(!/transition\s*:\s*(?!none)/.test(css), "no transition other than the reduced-motion reset");
  assert.ok(!/gradient\(/.test(css), "no gradient");
  assert.ok(!/shimmer/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")), "no shimmer outside comments");
  assert.ok(/@media\s*\(prefers-reduced-motion:\s*reduce\)\{[^}]*animation:none!important/.test(css), "reduced motion stops animation");
});

test("DM-02: deployment manager colour variables use the web app's token names and the ux-core values", () => {
  const css = read("apps/deployment-manager/src/styles.css");
  assert.ok(!/#[0-9A-Fa-f]{3,8}\b|rgba?\(/.test(css), "no local colour value");
  for (const old of ["--button-fill", "--button-label", "var(--control)", "var(--neutral)"]) assert.ok(!css.includes(old), old + " renamed");
  const build = read("apps/deployment-manager/build.cjs");
  const map = /const TOKEN_VARIABLES = \{([\s\S]*?)\};/.exec(build)[1];
  const defined = new Set([...map.matchAll(/"?([a-z-]+)"?\s*:/g)].map(m => m[1]));
  const web = read("apps/web/app/globals.css");
  for (const name of defined) assert.ok(web.includes("--" + name + ":"), "--" + name + " is also a web token name");
  for (const used of new Set([...css.matchAll(/var\(--([a-z-]+)\)/g)].map(m => m[1]))) assert.ok(defined.has(used), "--" + used + " is written by build.cjs");
});

test("DM-03: the config-match button is a 44 px target", () => {
  const css = read("apps/deployment-manager/src/styles.css");
  const rule = /\.config-match-btn\{([^}]*)\}/.exec(css);
  assert.ok(rule && /min-height:44px/.test(rule[1]));
  assert.ok(!/min-height:36px/.test(css));
});
