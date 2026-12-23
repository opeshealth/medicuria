/**
 * Second pass of the phone drawing extract: adds every drawn action (form) of each page that the page crawl did not
 * reach (actions shown only on a sample record, or only after a sample list is filtered).
 *   PHONE_DRAWING=<22-staff-phone-app.html> node tools/merge-phone-acts.cjs
 */
const fs = require('fs');
const path = require('path');
const acts = require('./phone-drawing-acts.cjs');
const dest = path.join(__dirname, '..', 'src', 'drawn', 'spec.generated.json');
const spec = JSON.parse(fs.readFileSync(dest, 'utf8'));
const en = (s) => String(s || '').split('|')[0].trim().toLowerCase();
let added = 0;
for (const [desk, d] of Object.entries(acts.desks)) {
  for (const s of d.screens) {
    const page = spec.screens[`${desk}:${s.id}`];
    if (!page) continue;
    const have = new Set([...page.buttons, ...page.rowButtons].map((b) => en(b.label)));
    for (const a of s.acts) {
      // Confirm-only actions (no fields, e.g. "Start work", "Release payslips") are drawn actions too: kept as a form with no fields.
      if (!a.fields || have.has(en(a.label))) continue;
      if (a.only && !a.only.includes(desk)) continue;
      if (a.not && a.not.includes && a.not.includes(desk)) continue;
      const form = { title: a.label, submit: a.label, fields: a.fields.map((f) => ({ l: f.l, ty: f.ty, req: f.req || undefined, o: f.o })) };
      (a.top || !s.hasRows ? page.buttons : page.rowButtons).push({ label: a.label, act: -1, form, ...(a.danger ? { danger: true } : {}) });
      have.add(en(a.label)); added++;
    }
  }
}
// Actions of the personal pages that every desk shares ("My performance", "My certifications"), drawn with more()/S() outside DESKS.
const SHARED = {
  perf: { buttons: [{ label: 'Ask for a review meeting|Demander un entretien', fields: [{ l: 'What to discuss|À discuter', ty: 'textarea', req: true }] }] },
  cert: { buttons: [{ label: 'Add a certificate|Ajouter', fields: [{ l: 'Name|Intitulé', ty: 'text', req: true }, { l: 'Expires|Expiration', ty: 'date', req: true }, { l: 'File|Fichier', ty: 'file', req: true }] }] },
};
// "Staff profile" (w-staff360) is added to every desk by a late script in the drawing, after the page crawl: add its page.
for (const [desk, d] of Object.entries(spec.desks)) {
  if (!(d.screens || []).includes('w-staff360') || spec.screens[`${desk}:w-staff360`]) continue;
  spec.screens[`${desk}:w-staff360`] = { title: 'Staff profile|Profil du personnel', sub: 'Staff|Personnel', steps: [], tabs: [], listed: true, buttons: [], rowButtons: [] };
  added++;
}
for (const [key, page] of Object.entries(spec.screens)) {
  const extra = SHARED[key.split(':')[1]];
  if (!extra) continue;
  const have = new Set([...page.buttons, ...page.rowButtons].map((b) => en(b.label)));
  for (const a of extra.buttons) {
    if (have.has(en(a.label))) continue;
    page.buttons.unshift({ label: a.label, act: -1, form: { title: a.label, submit: a.label, fields: a.fields } });
    added++;
  }
}
fs.writeFileSync(dest, JSON.stringify(spec) + '\n');
console.log('added', added);
