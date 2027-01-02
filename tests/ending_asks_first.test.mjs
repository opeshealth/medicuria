// 2 January 2027: what no button brings back (retire, withdraw, cancel, close) is asked again in the existing confirmation box, with its name and what
// stops working. Source-text checks: they read the sources, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read = p => readFileSync(new URL("../apps/web/components/" + p, import.meta.url), "utf8").replaceAll("\r\n", "\n");
// file, the command that ends something
const ENDINGS = [["billing-and-cashier/cx/Insurance.tsx", 'post("rule-retire/"'], ["content/Formulary.tsx", 'step("withdraw"'],
  ["dashboards/doctor/drawn/ProfileTabs.tsx", '"/withdraw",{expectedVersion'], ["profile/MyProfile.tsx", '"/withdraw",{expectedVersion'],
  ["dashboards/triage/emergency/EdScreens.tsx", 'preCmd.close(p.alertId,"CANCELLED")'], ["observations/ObservationGovernance.tsx", 'decide(p.policyId,"retire")'],
  ["pharmacy/PharmacySettings.tsx", '"/retire",{}'], ["registry/PatientAttributes.tsx", 'post("attribute-code-retire/"'], ["nutrition/Production.tsx", 'step("cancel")'],
  ["dashboards/doctor/ReturnedWork.tsx", '"/cancel",{reasonCode'], ["stock-office/StockDrawnPages.tsx", 'act(OFFICE + "periods/close"']];

test("every ending asks first, and the command stands behind the answer", () => {
  for (const [file, command] of ENDINGS) {
    const src = read(file), at = src.indexOf(command);
    assert.ok(at > 0, file + " " + command);
    assert.equal(src.indexOf(command, at + 1), -1, file + ": one place sends it");
    assert.match(src.slice(Math.max(0, at - 620), at), /confirmEnding\(/, file);
  }
});

test("imaging: retiring names the setting or the room, and says what stops for each kind", () => {
  const src = read("imaging-drawn/ImagingDrawnPages.tsx");
  assert.match(src, /if\(op==="retire"&&!await confirmEnding\(lang,t\.retireBtn,await nameOf\(x\),stops\(x\)\)\)return;\n {2}setBusyId/);
  const kinds = [...read("imaging-drawn/ImagingDrawnForms.tsx").match(/export const CONFIG_KINDS=[\s\S]*?as const;/)[0].matchAll(/kind:"([A-Z_]+)"/g)].map(m => m[1]);
  const words = src.slice(src.indexOf("const stops=(x:ConfigRowT)"), src.indexOf("const nameOf=async"));
  assert.equal(kinds.length, 5);
  for (const k of kinds) assert.match(words, new RegExp(k + ':\\["[^"]+","[^"]+"\\]'), k);
});

test("a blood request has no reason to fill in, so cancelling it is asked again", () => {
  assert.match(read("dashboards/doctor/drawn/OrderPanel.tsx"), /if\(kind==="blood"&&!await confirmEnding\(/);
});

test("closing a recall says that the batch goes back on the shelf", () => {
  assert.match(read("stock-office/StockDrawnPages.tsx"), /async function free\(\) \{\n {2}if \(!await confirmEnding\([^\n]*goes back on the shelf[^\n]*\)\) return;/);
  assert.match(read("stock-office/StockDrawnPages.tsx"), /confirmEnding\(lang, L\.close, str\(r\.lot\)[^\n]*goes back on the shelf and can be issued again/);
});

test("the question uses the existing box, with words for both buttons in both languages", () => {
  const src = read("ui/confirm-ending.ts");
  assert.match(src, /import \{confirmAccessible\} from "\.\.\/dashboards\/kit"/);
  assert.match(src, /cancelLabel:lang==="fr"\?"Ne rien changer":"Change nothing"/);
});
