// Staff accounts and Onboarding have the list tools every other register has (audit 08-22, 08-23), and the forms say what they really do.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TEXT} from "./text.ts";
import {stepLabel} from "./model.ts";

const read = f => readFileSync(new URL("../../../components/identity-and-access/admin-it/" + f, import.meta.url), "utf8");

test("the accounts list is sorted by name on request and shown page by page; the file and the paper take all of it", () => {
  const list = read("StaffAccounts.tsx");
  assert.match(list, /<option value="name">/); assert.match(list, /pageOf\(shown,/); assert.match(list, /<Pages at=\{at\} total=\{shown\.length\}/);
  assert.match(list, /at\.rows\.map\(a=>/); assert.match(list, /rows:shown\.map\(a=>/);
  assert.match(list, /pickable=at\.rows\.filter\(useful\)/, "nobody is selected on a page that is not shown");
});
test("the onboarding list is exported and printed whole", () => {
  const list = read("StaffOnboarding.tsx");
  assert.match(list, /csvText\(/); assert.match(list, /preview\.open\(/); assert.match(list, /rows:shown\.map\(p=>/);
});
test("a correction is called a note, and the lower Reset PIN says that it gives a recovery code", () => {
  assert.deepEqual([TEXT.en.correct, TEXT.fr.correct], ["Add a correction note", "Ajouter une note de correction"]);
  const pin = {id: "pin", en: "Reset PIN", fr: "Réinitialiser"};
  assert.deepEqual([stepLabel("accounts", pin, "en"), stepLabel("accounts", pin, "fr"), stepLabel("roles", pin, "en")], ["Give a recovery code", "Donner un code de récupération", "Reset PIN"]);
});
