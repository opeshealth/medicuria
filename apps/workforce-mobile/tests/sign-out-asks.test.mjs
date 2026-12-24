// Every sign-out button a person presses asks first when forms are not sent. Only the listed files may sign out without asking, because nobody can answer there, or the button itself says that what was typed is deleted (SessionCover).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const files = ['app', 'src'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`)).filter((f) => /\.tsx?$/.test(f));
const ALONE = ['app/_layout.tsx', 'app/kiosk.tsx', 'app/lock.tsx', 'src/shell/session.ts', 'src/medicuria/staffSession.ts', 'src/offline/runtime.ts', 'src/shell/SessionCover.tsx', 'src/demo/api.ts', 'src/medicuria/switchRole.ts'];
test('no button signs out without asking about forms not sent', () => {
  const found = files.filter((f) => !ALONE.includes(f) && /(?<!function |\.|\w)(shellSignOut|signOut)\(/.test(readFileSync(new URL(f, root), 'utf8')));
  assert.deepEqual(found, []);
});
test('sign-out empties every memory that holds patient or money data', () => {
  const session = readFileSync(new URL('src/shell/session.ts', root), 'utf8');
  const names = files.flatMap((f) => [...readFileSync(new URL(f, root), 'utf8').matchAll(/export (?:const|function) (forget[A-Z]\w*)/g)].map((m) => m[1])).filter((n) => n !== 'forgetMedicines'); // the hospital's medicine list names no patient
  assert.ok(names.includes('forgetNumbers'));
  for (const n of names) assert.match(session, new RegExp(`${n}\\(\\)`), `${n} is not called at sign-out`);
});
test('Switch role asks about forms not sent before the hospital opens the other job', () => {
  const code = readFileSync(new URL('src/medicuria/switchRole.ts', root), 'utf8');
  assert.ok(code.indexOf('await mayLeaveForms()') > 0 && code.indexOf('await mayLeaveForms()') < code.indexOf('await openWithPass('));
});
