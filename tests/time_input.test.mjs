// 2 January 2027: one time box, the date box with the kind "time" (apps/web/components/ui/DateInput.tsx). The browser's own time box shows 12 or 24
// hours by the language of the PC; this one follows the hospital's setting, and the page always gets "HH:MM".
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const web = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "apps/web");
const d = await import(pathToFileURL(path.join(web, "lib/date-input.ts")).href);
const H24 = {timeFormat: "24H"}, H12 = {timeFormat: "12H"};
const type = (keys, f, from = "") => [...keys].reduce((t, c) => d.typeDateInput(t, t + c, "time", f), from);

test("the time is shown in the hospital's 12 or 24 hours", () => {
  assert.equal(d.dateInputText("14:05", "time", H24), "14:05");
  assert.equal(d.dateInputText("14:05", "time", {}), "14:05", "no setting read yet: 24 hours");
  assert.equal(d.dateInputText("14:05:00", "time", H24), "14:05", "a service may send seconds");
  for (const [v, t] of [["00:05", "12:05 AM"], ["12:00", "12:00 PM"], ["14:05", "2:05 PM"], ["11:59", "11:59 AM"]]) assert.equal(d.dateInputText(v, "time", H12), t);
  for (const v of ["", null, "nonsense", "2026-12-22"]) assert.equal(d.dateInputText(v, "time", H24), "");
});

test("every time of the day is read back as it was, in both settings", () => {
  for (const f of [H24, H12]) for (let m = 0; m < 1440; m++) {
    const v = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    assert.equal(d.readDateInput(d.dateInputText(v, "time", f), "time", f), v);
  }
});

test("what is no time is refused, and 2:05 without AM or PM is never guessed", () => {
  for (const v of ["", "14", "14:", "14:5", "25:00", "14:60", "x"]) assert.equal(d.readDateInput(v, "time", H24), null, v);
  for (const v of ["2:05", "12:05", "02:05", "14:05 PM", "0:05 AM"]) assert.equal(d.readDateInput(v, "time", H12), null, v);
  assert.equal(d.readDateInput("14:05", "time", H12), "14:05", "after twelve it can only be the afternoon");
  assert.equal(d.readDateInput("14h05", "time", H24), "14:05");
  assert.equal(d.readDateInput("2:05 pm", "time", H24), "14:05");
});

test("a date with a time refuses 2:05 without AM or PM in the same way, and keeps the stored form", () => {
  const MDY = {dateFormat: "MM/DD/YYYY", timeFormat: "12H"}, DMY = {dateFormat: "DD/MM/YYYY", timeFormat: "24H"}, K = "datetime-local";
  for (const v of ["12/22/2026 2:05", "12/22/2026 12:05"]) assert.equal(d.readDateInput(v, K, MDY), null, v);
  assert.equal(d.readDateInput("12/22/2026 2:05 PM", K, MDY), "2026-12-22T14:05");
  assert.equal(d.readDateInput("12/22/2026 14:05", K, MDY), "2026-12-22T14:05");
  assert.equal(d.readDateInput("2026-12-22T02:05", K, MDY), "2026-12-22T02:05", "a stored value that is pasted is no guess");
  assert.equal(d.readDateInput("22/12/2026 2:05", K, DMY), "2026-12-22T02:05", "24 hours: nothing to ask");
  assert.equal([..."12222026205p"].reduce((t, c) => d.typeDateInput(t, t + c, K, MDY), ""), "12/22/2026 2:05 PM");
});

test("digits are enough: the colon, AM and PM come by themselves, and deleting is not fought", () => {
  for (const k of ["1405", "14:05", "14057"]) assert.equal(type(k, H24), "14:05", k);
  for (const k of ["905", "0905", "9:05"]) assert.equal(type(k, H24), "09:05", k);
  assert.equal(type("205p", H12), "2:05 PM"); assert.equal(type("2:05 pm", H12), "2:05 PM"); assert.equal(type("1105a", H12), "11:05 AM");
  assert.equal(d.typeDateInput("14:", "14", "time", H24), "14"); assert.equal(type("3", H24, "14"), "14:3");
  assert.equal(d.typeDateInput("", "1405", "time", H24), "14:05", "a paste of digits");
});

test("the words are in English and French, with an example in the hospital's hours", () => {
  assert.match(d.dateProblemWords({why: "format"}, "time", H24, "en"), /not a valid time.*14:30/);
  assert.match(d.dateProblemWords({why: "format"}, "time", H12, "fr"), /heure n’est pas valable.*2:30 PM/);
  assert.deepEqual(d.dateOutside("07:59", "08:00"), {why: "min", limit: "08:00"});
  assert.match(d.dateProblemWords({why: "min", limit: "08:00"}, "time", H24, "fr"), /à partir de 08:00/);
  assert.equal(d.dateInputPlaceholder("time", H12, "en"), "HH:MM AM/PM");
});

test("no screen uses the browser's own time box", () => {
  const bad = [];
  const walk = dir => { for (const e of readdirSync(path.join(web, dir), {withFileTypes: true})) {
    const p = dir + "/" + e.name;
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.name.endsWith(".tsx") || p === "components/ui/DateInput.tsx") continue;
    const text = readFileSync(path.join(web, p), "utf8");
    for (const m of text.matchAll(/<input\b(?:=>|[^>])*?type=(?:"time"|\{[^}]*"time"[^}]*\})/g)) bad.push(p + ":" + text.slice(0, m.index).split("\n").length);
  } };
  walk("components"); walk("app");
  assert.deepEqual(bad, [], "use components/ui/DateInput");
  assert.match(readFileSync(path.join(web, "components/ui/DateInput.tsx"), "utf8"), /props\.type==="time"\?<DateBox/);
});
