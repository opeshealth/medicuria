#!/usr/bin/env node
// Fills missing French into apps/workforce-mobile/src/drawn/spec.generated.json
// from the staff phone drawing's own dictionary (its 'English|Français' strings
// and the FRT/FRN 'English=Français;...' tables). Re-runnable: values that
// already carry '|' are left alone; words that are the same in both languages
// (Date, Patient, SMS, batch codes...) stay as they are.
// Usage: node tools/phone-drawing-fr.cjs [drawing.html] [spec.json]
'use strict';
const fs = require('fs');
const path = require('path');

const drawing = process.argv[2] || 'D:/Medicuria-drawings/mobile/22-staff-phone-app.html';
const specPath = process.argv[3] || path.join(__dirname, '..', 'apps', 'workforce-mobile', 'src', 'drawn', 'spec.generated.json');

const html = fs.readFileSync(drawing, 'utf8');
const dict = new Map();
for (const m of html.matchAll(/(['"`])([^'"`\n|]{1,200})\|([^'"`\n|]{1,200})\1/g)) {
  const en = m[2].trim();
  if (!dict.has(en)) dict.set(en, m[3].trim());
}
for (const m of html.matchAll(/'([^']*=[^']*;[^']*)'\.split\(';'\)/g)) {
  for (const pair of m[1].split(';')) {
    const [en, fr] = pair.split('=');
    if (en && fr && !dict.has(en)) dict.set(en, fr);
  }
}

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
let filled = 0;
const still = new Set();
const fix = (s) => {
  if (s.includes('|')) return s;
  const fr = dict.get(s);
  if (fr && fr !== s) { filled++; return `${s}|${fr}`; }
  still.add(s);
  return s;
};
(function walk(v) {
  if (Array.isArray(v)) return v.forEach(walk);
  if (!v || typeof v !== 'object') return;
  for (const k of Object.keys(v)) {
    if (k === 'label' && typeof v[k] === 'string') v[k] = fix(v[k]);
    else if (k === 'o' && Array.isArray(v[k])) v[k] = v[k].map((x) => (typeof x === 'string' ? fix(x) : x));
    else walk(v[k]);
  }
})(spec);

fs.writeFileSync(specPath, JSON.stringify(spec) + '\n');
console.log(`filled ${filled}; unchanged (same in both languages) ${still.size}: ${[...still].join(', ')}`);
