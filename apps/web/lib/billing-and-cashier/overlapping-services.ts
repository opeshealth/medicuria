/** Two automatic services that can both charge for the same thing when the hospital prices both. Pure, unit-tested. */
const PAIRS:readonly (readonly [string,string])[]=[["BED","BED_DAY"],["CONSULTATION","TRIAGE_ARRIVAL"],["DISPENSE","EMAR_DOSE"]];
/** The pairs of which both sides are priced (approved or proposed, never retired): a warning, never a refusal, because a hospital may mean it. */
export function overlappingServices(mappings:readonly Record<string,unknown>[]):(readonly [string,string])[]{
 const priced=new Set(mappings.filter(m=>m.status!=="RETIRED").map(m=>String(m.source_kind??m.sourceKind??"")));
 return PAIRS.filter(([a,b])=>priced.has(a)&&priced.has(b));
}
