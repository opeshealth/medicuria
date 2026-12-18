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
      if (!a.fields || !a.fields.length || have.has(en(a.label))) continue;
      if (a.only && !a.only.includes(desk)) continue;
      if (a.not && a.not.includes && a.not.includes(desk)) continue;
      const form = { title: a.label, submit: a.label, fields: a.fields.map((f) => ({ l: f.l, ty: f.ty, req: f.req || undefined, o: f.o })) };
      (a.top || !s.hasRows ? page.buttons : page.rowButtons).push({ label: a.label, form, ...(a.danger ? { danger: true } : {}) });
      have.add(en(a.label)); added++;
    }
  }
}
fs.writeFileSync(dest, JSON.stringify(spec) + '\n');
console.log('added', added);
