/** Every page shows and sends the hospital's time. The one place that turns an instant into words is src/drawn/wire/util.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from './bench.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = ['app', 'src'].flatMap((d) => readdirSync(join(root, d), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f)));
/** What reads the phone's own clock setting. */
const PHONE = [
  [/\.toLocale(Time|Date)String\(/, 'use showDate, showTime or showAs'],
  [/\.to(Date|Time)String\(/, 'use hospitalToday'],
  [/\.(get|set)(Hours|Minutes|Date|Day|Month|FullYear|TimezoneOffset)\(/, 'use hospitalHour, hospitalToday or daysAfter'],
  [/\bDate\.now\(\)[^;]*\.toISOString\(\)\.(slice|split|substring)\(|new Date\(\)\.toISOString\(\)\.(slice|split|substring)\(/, 'the date in London: use hospitalToday'],
  [/T\d\d:\d\d(:\d\d)?[`'"]|T\$\{[^}]*\}:\d\d(:\d\d)?[`'"]/, 'a time without a zone: use hospitalInstant'],
  [/(At|_at)\)?\.slice\((0, ?10|11, ?16)\)/, 'cuts an instant in London: use showTime or hospitalToday'],
  [/new Date\(\w+, \w+/, 'use hospitalInstant'],
];
const wrong = (line) => {
  if (/^\s*(\/\/|\/?\*)/.test(line)) return null;
  // Numbers are written with toLocaleString too: those divide a sum of money.
  if (/\.toLocaleString\(/.test(line) && !/\/ 10(0| \*\* d)\)/.test(line) && !/timeZone:/.test(line)) return 'use showDateTime or showAs';
  if (/DateTimeFormat\(/.test(line) && !/timeZone/.test(line) && !/DateTimeFormat\(\)\.resolvedOptions\(\)\.locale/.test(line)) return 'name the hospital’s timeZone';
  return PHONE.find(([is]) => is.test(line))?.[1] ?? null;
};
test('no page uses the phone’s own clock setting', () => {
  assert.ok(files.length > 200, 'the pages were found');
  const found = files.flatMap((f) => readFileSync(join(root, f), 'utf8').split(/\r?\n/).map((l, i) => [wrong(l), f, i + 1]).filter(([w]) => w).map(([w, ...at]) => `${at.join(':')} ${w}`));
  assert.deepEqual(found, []);
});
test('the check sees each way of reading the phone’s clock', () => {
  for (const bad of ["d.toLocaleTimeString([], {})", 'new Date(x).toLocaleString(language)', 'd.toDateString()', 'd.getHours() >= 14', 'd.setHours(0, 0, 0, 0)', 'new Date().toISOString().slice(0, 10)', 'new Date(`${day}T12:00:00`)', 'row.createdAt.slice(11, 16)', "new Intl.DateTimeFormat('fr-FR', { hour: '2-digit' })", 'new Date(y, m, d)']) assert.ok(wrong(bad), bad);
  for (const good of ['(minor / 100).toLocaleString(l)', 'd.getUTCHours()', 'new Date(`${day}T12:00:00Z`)', '// d.getHours()']) assert.equal(wrong(good), null, good);
});
test('the shapes used by the pages follow the hospital’s zone', async () => {
  const u = await app('src/drawn/wire/util.ts'), late = '2026-12-23T23:30:00Z';
  assert.deepEqual([u.showTime(late, 'en'), u.hospitalToday(new Date(late)), u.hospitalHour(late), u.showAs(late, { day: 'numeric', month: 'short' }, 'fr')], ['00:30', '2026-12-24', 0, '24 déc.']);
  u.setWireZone('Africa/Nairobi'); assert.equal(u.showTime(late, 'fr'), '02:30'); u.setWireZone('Africa/Douala');
  assert.deepEqual([u.showAs('2026-12-24', { weekday: 'short' }, 'en'), u.daysAfter('2026-12-30', 3)], ['Thu', '2027-01-02']);
});
