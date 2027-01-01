"use strict";
// The drawn forms wrap each control in its own <label>. Playwright counts the options of a wrapped <select> as part of the label's
// text, so getByLabel("Service", {exact:true}) never finds that select. This finds the control whose label starts with the words.
// The phone box (components/ui/PhoneInput.tsx) holds the number and a country-code list in one label: the field is the number box, never the list.
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fieldByLabel = (scope, label) => scope.getByLabel(label, { exact: true })
  .or(scope.locator("label", { hasText: new RegExp("^\\s*" + escapeRe(label)) }).locator('select:not([data-phone-code]), [data-phone-input] > input[type="tel"]'));
module.exports = { fieldByLabel };
