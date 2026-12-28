// Clinic slots of the reception desk (launch test of 28 December 2026, R13): one slot held one patient and the form had no length of a visit, so a
// four-hour clinic of 15-minute visits meant filling in the form sixteen times. One entry now names the length of each visit and the scheduling
// service makes every time; the booking form says how many times are free, what is booked on the day, and names the next free day.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {VISIT_LENGTHS,visitPart,visitTimes} from "../apps/web/lib/scheduling/visit-times.ts";

// Sources are read with Unix line ends, whatever the checkout wrote.
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const between = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a + from.length); assert.ok(a >= 0 && b > a, "found: " + from); return text.slice(a, b); };

test("a clinic time is cut into visits; a rest shorter than one visit is left out", () => {
  assert.equal(visitTimes("08:00", "12:00", 15).length, 16);
  assert.deepEqual(visitTimes("08:00", "09:00", 20), ["08:00", "08:20", "08:40"]);
  assert.deepEqual(visitTimes("08:00", "08:50", 20), ["08:00", "08:20"], "10 minutes are left: no shorter visit");
  assert.deepEqual(visitTimes("23:00", "23:59", 30), ["23:00"]);
  for (const [a, b, n] of [["08:00", "08:10", 15], ["09:00", "08:00", 15], ["", "09:00", 15], ["08:00", "09:00", 4], ["08:00", "20:00", 241], ["08:00", "09:00", 12.5], ["8:00", "09:00", 15]]) assert.deepEqual(visitTimes(a, b, n), [], [a, b, n].join(" "));
  // What the command carries: nothing more for one visit over the whole time, the length otherwise, and nothing is sent when it cannot be cut.
  assert.deepEqual(visitPart("0", "08:00", "12:00"), {});
  assert.deepEqual(visitPart("15", "08:00", "12:00"), {visitMinutes: 15});
  assert.equal(visitPart("", "08:00", "12:00"), null);
  assert.equal(visitPart("30", "08:00", "08:20"), null);
  assert.ok(VISIT_LENGTHS.every(n => n >= 5 && n <= 240), "every offered length is one the service accepts");
});

test("the service cuts the same way, in the command's own transaction, and an overlap is skipped by the database", () => {
  const store = read("services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java");
  assert.match(store, /public record Slot\(UUID resourceId,Instant startsAt,Instant endsAt,Integer visitMinutes\)\{\s*public Slot\(UUID resourceId,Instant startsAt,Instant endsAt\)\{this\(resourceId,startsAt,endsAt,null\);\}/);
  assert.match(store, /java\.time\.LocalDate validUntil,Integer visitMinutes\)\{/);
  assert.match(store, /static final int VISIT_MIN=5,VISIT_MAX=240,SLOTS_PER_ENTRY=3000;/);
  const cut = between(store, "static List<Instant[]> visits(Instant from,Instant to,Integer visitMinutes){", "\n }");
  assert.match(cut, /if\(visitMinutes==null\)return List\.<Instant\[\]>of\(new Instant\[\]\{from,to\}\);/, "without a length: one slot, as before");
  assert.match(cut, /for\(Instant at=from;!at\.plus\(visit\)\.isAfter\(to\);at=at\.plus\(visit\)\)/);
  assert.match(cut, /throw new Denied\("invalid_visit_minutes"\)/);
  const slot = between(store, "public Reply slot(Actor a,UUID key,Slot req){", "/** Books a slot");
  assert.match(slot, /requirePublisher\(a\);/);assert.match(slot, /return command\(a,key,"SLOT",req,\(\)->\{/, "one idempotent command: a repeated request makes nothing twice");
  const series = between(slot, "if(req.visitMinutes()!=null){", "UUID uuid=UUID.randomUUID();");
  assert.match(series, /for\(Instant\[\] w:visits\(req\.startsAt\(\),req\.endsAt\(\),req\.visitMinutes\(\)\)\)\{/);
  assert.match(series, /ON CONFLICT DO NOTHING/);
  assert.match(series, /created\+\+;audit\(a,key,"slot",id,"PUBLISH",1\);/, "audit and outbox for every visit, in the same transaction");
  assert.match(series, /published_by_reception,reception_setting_version/, "a reception publish keeps its stamp on every visit");
  assert.match(series, /out\.put\("slotsCreated",created\);out\.put\("slotsSkipped",skipped\);/);
  const rule = between(store, "public Reply recurrence(Actor a,UUID key,Recurrence req){", "private static final java.util.regex.Pattern QUALIFICATION");
  assert.match(rule, /windows\.addAll\(visits\(startsAt,startsAt\.plus\(Duration\.ofMinutes\(req\.durationMinutes\(\)\)\),req\.visitMinutes\(\)\)\);/);
  assert.match(rule, /if\(windows\.size\(\)>\(req\.visitMinutes\(\)==null\?200:SLOTS_PER_ENTRY\)\)throw new Denied\("invalid_recurrence"\);/);
  // The capacity is the database's: no two slots of a service overlap, and one slot holds one live appointment.
  const sql = read("services/scheduling-core/db/migration/V001__m02_resource_appointments.sql");
  assert.match(sql, /EXCLUDE USING gist\(cell_id WITH =,facility_id WITH =,resource_id WITH =,\s*tstzrange\(starts_at,ends_at,'\[\)'\) WITH &&\)/);
  assert.match(sql, /CREATE UNIQUE INDEX m02_one_live_appointment_per_slot\s+ON medicuria_schedule\.appointments\(cell_id,facility_id,slot_id\)\s+WHERE status IN\('REQUESTED','CONFIRMED','ARRIVED'\)/);
});

test("the contract names the length of a visit on a slot and on a weekly rule", () => {
  const spec = read("contracts/openapi/medicuria-m02-scheduling-v1.yaml");
  const slot = between(spec, "\n    Slot:\n", "\n    Booking:\n"), rule = between(spec, "\n    Recurrence:\n", "\n    RosterShift:\n");
  for (const part of [slot, rule]) assert.match(part, /visitMinutes: \{type: integer, minimum: 5, maximum: 240, description: '/);
  assert.match(slot, /required: \[resourceId, startsAt, endsAt\]/, "the length stays optional: an older caller publishes one slot as before");
  assert.match(slot, /slotsCreated and slotsSkipped/);assert.match(slot, /invalid_visit_minutes/);
});

test("the publish form asks the length of each visit and sends it with the one entry", () => {
  const flows = read("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
  const form = between(flows, "export function SlotForm(", "const minutesOf=");
  assert.match(form, /\["len",t\.visitLen\]\]\.find\(/, "the length is asked: nothing is published without it");
  assert.match(form, /<Sel t=\{t\} label=\{t\.visitLen\} need value=\{f\.len\}/);
  assert.match(form, /\["0",t\.visitWhole\]/, "one visit for the whole time is still a choice");
  assert.match(form, /const visits=visitPart\(f\.len,f\.from,f\.to\);if\(!visits\)\{setError\(t\.visitShort\);return;\}/);
  assert.match(form, /cmd\("slots",\{resourceId:f\.as,startsAt:instantAt\(f\.d,f\.from,timeZone\),endsAt:instantAt\(f\.d,f\.to,timeZone\),\.\.\.visits\}\)/);
  assert.match(form, /validFrom:f\.d,validUntil:f\.until,\.\.\.visits\}\)/);
  assert.match(form, /slotsCreated===0\)\{setError\(t\.noneMade\);return;\}/);
  assert.match(form, /t\.visitCount\.replace\("\{n\}",String\(each\.length\)\)/, "the form says how many visits the entry makes");
  // Only the number of minutes is remembered in the browser.
  assert.match(flows, /const VISIT_KEPT="medicuria\.reception\.visit-minutes";/);
  assert.match(form, /window\.localStorage\.setItem\(VISIT_KEPT,f\.len\)/);
});

test("the booking form describes the day and names the next free day; a failed read is never shown as an empty day", () => {
  const flows = read("apps/web/components/dashboards/office/ReceptionWorkflows.tsx");
  const times = between(flows, "function FreeTimes(", "type Run=");
  assert.match(times, /"appointments\/diary",\{query:\{from,to,resourceId\}\}/);
  assert.match(times, /if\(!live\|\|!r\.ok\|\|!Array\.isArray\(r\.data\?\.items\)\)return;/, "a diary that was not read shows nothing");
  assert.match(times, /\["REQUESTED","CONFIRMED","ARRIVED"\]\.includes\(String\(x\.status\)\)/);
  assert.match(times, /const describe=!!onDate&&ready,full=describe&&Array\.isArray\(times\)&&!times\.length;/, "only a day that was read and has no free time is full");
  assert.match(times, /\/availability",\{query:\{from,to,limit:1\}\}/);
  assert.match(times, /31\*86400000/, "the next free day is looked for in the 31 days the service serves");
  assert.match(times, /onClick=\{\(\)=>onDate\(next\.day\)\} data-times-next>/);
  assert.match(times, /data-times-free>\{t\.freeCount\.replace/);assert.match(times, /data-times-booked>/);
  assert.match(flows, /<FreeTimes id="rx-book-time" [^>]*onDate=\{set\("ad"\)\}\/>/, "the booking form; moving an appointment keeps its plain list");
  // English and French for every new word.
  const words = between(flows, "const W={", "export type WT=");
  for (const key of ["freeCount", "bookedDay", "nextFree", "goNext", "visitLen", "visitWhole", "visitMin", "visitCount", "visitShort"])
    assert.equal(words.split(key + ':"').length - 1, 2, key + " in English and in French");
  assert.match(words, /visitLen:"Durée de chaque visite"/);
});
