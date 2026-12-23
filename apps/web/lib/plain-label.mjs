/**
 * Approved content and charge codes can never be edited, so an installation made before 22 December 2026 still stores names with the set-up marker.
 * Staff read them without it (owner, 22 December 2026). Only the exact wordings the set-up scripts wrote are changed, only in the named fields of an
 * answer that is read, never in what is saved, and never in a patient's name.
 */
const KNOWN = [[/^SYNTHETIC-DEMO invented tariff - not.*$/, "Price to be confirmed by the hospital"], [/ \(SYNTHETIC-DEMO tariff\)$/, ""], [/(?<=\S) *\(SYNTHETIC\)$/, ""],
  // The set-up never claims an approval: these values stand until the hospital confirms or replaces them.
  [/^(?:SYNTHETIC(?:-DEMO)? demo (?:value|use only) - not|Demo use only - not|Not) clinically approved/, "Standard default, to be confirmed by the hospital"],
  [/^SYNTHETIC(?:-DEMO)?[ :]+(?=\S)/, ""]];
export function plainLabel(text) {
  for (const [old, words] of KNOWN) if (old.test(text)) { const out = text.replace(old, words); return out && out[0].toUpperCase() + out.slice(1); }
  return text;
}
/** Laboratory settings (M11): test names in plain words. Where a name changed, the stored one stays beside it, so the set-up can tell which are left. */
export function plainLabNames(value) {
  if (Array.isArray(value)) return value.map(plainLabNames);
  if (!value || typeof value !== "object") return value;
  const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plainLabNames(v)]));
  if (typeof value.display === "string" && plainLabel(value.display) !== value.display) Object.assign(out, {display: plainLabel(value.display), storedDisplay: value.display});
  return out;
}
/** The same answer with the named text fields in plain words; everything else is returned as it came. */
export function plainFields(value, fields) {
  if (Array.isArray(value)) return value.map(v => plainFields(v, fields));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k,
    !fields.includes(k) ? plainFields(v, fields) : typeof v === "string" ? plainLabel(v) : Array.isArray(v) ? v.map(x => typeof x === "string" ? plainLabel(x) : plainFields(x, fields)) : plainFields(v, fields)]));
}
/** Names of tests, analysers and controls in the laboratory's lists. None of these fields ever holds a patient's name or a result. */
export const LAB_FIELDS = ["display", "testName", "testNames", "analyzerName", "controlName"];
/** Names of medicines, units and code lists (M30), and of charges (M19; the proxy adds "name" for its own configuration lists, where no patient is named). */
export const CONTENT_FIELDS = ["displayEn", "displayFr", "formulation", "permittedUse"];
export const BILLING_FIELDS = ["description", "chargeDescription", "basisRef"];
