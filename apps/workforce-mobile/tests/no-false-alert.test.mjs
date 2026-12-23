// The app cannot know that a doctor has read a message, so no screen may say that one was told or alerted by it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const files = ['src', 'app'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`)).filter((f) => /\.tsx?$/.test(f));
test('no screen says a doctor was told or alerted', () => {
  const claim = /doctors?( on duty)? (has been|have been|was|were|is|are|will be) (told|alerted|notified|informed)|and the doctor alerted|alert goes to the doctor|l’alerte part au médecin|médecins?( de garde)? (est|sont|a été|ont été|sera) (prévenu|alerté|averti|informé)|et médecin alerté/i;
  const said = files.flatMap((f) => readFileSync(new URL(f, root), 'utf8').split('\n').flatMap((l, n) => (claim.test(l) ? [`${f}:${n + 1}`] : [])));
  assert.deepEqual(said, []);
});
test('no screen says a team, a nurse or the whole hospital was told by the app', () => {
  const claim = /(hospital|staff phone|blood bank|nurse in charge|kitchen team|security) (is|was|has been|are|were) (told|alerted|notified|informed)|(hôpital|personnel|banque de sang|infirmier responsable) (est|sont|a été|ont été) (prévenue?s?|alertée?s?|avertie?s?)/i;
  const said = files.flatMap((f) => readFileSync(new URL(f, root), 'utf8').split('\n').flatMap((l, n) => (claim.test(l) ? [`${f}:${n + 1} ${l.match(claim)[0]}`] : [])));
  assert.deepEqual(said, []);
});
