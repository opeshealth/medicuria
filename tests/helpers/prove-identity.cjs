"use strict";
// SYNTHETIC stacks only. "Identity checked with" in the reception's booking forms: the fourth drawn choice, "Known patient, date of birth asked"
// (DEMOGRAPHICS), then the date of birth. Used by e2e_nav_m02_browser and e2e_reception_queue_browser.
/** form: the form's locator. t: the labels proof and proofDob in the page language. dob: yyyy-mm-dd. */
async function proveIdentity(form, t, dob) {
  // A choice made before the page has started its scripts is put back to "Choose": it is made again until the field it opens is there.
  const field = form.getByLabel(t.proofDob, { exact: true });
  for (let i = 0; i < 10 && !(await field.isVisible()); i++) {
    await form.getByLabel(t.proof, { exact: true }).selectOption("3");
    await field.waitFor({ timeout: 2000 }).catch(() => {});
  }
  await field.fill(dob);
}
module.exports = { proveIdentity };
