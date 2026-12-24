"use strict";
// The drawn forms wrap each control in its own <label>. Playwright counts the options of a wrapped <select> as part of the label's
// text, so getByLabel("Service", {exact:true}) never finds that select. This finds the control whose label starts with the words.
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fieldByLabel = (scope, label) => scope.getByLabel(label, { exact: true })
  .or(scope.locator("label", { hasText: new RegExp("^\\s*" + escapeRe(label)) }).locator("select"));
module.exports = { fieldByLabel };
