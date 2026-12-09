/**
 * Readable addresses of the one-record pages. Each sits under its work area's existing address family; no module or screen code
 * appears in an address. The record reference is the only variable part and is checked before any page renders or any read starts.
 */
const RECORD_ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** The record pages, by kind: the address base, the module that owns the record and the list it is opened from (`modules`: every work area that may open it). */
export const RECORD_PAGES=Object.freeze({
 labOrder:{base:"/workforce/laboratory/orders",module:"M11",list:"M11-S01"},
 imagingRequest:{base:"/workforce/radiology/requests",module:"M12",list:"M12-S01"},
 prescription:{base:"/workforce/prescriptions/orders",module:"M08",list:"M08-S01"},
 referral:{base:"/workforce/referrals/records",module:"M16",list:"M16-S01"},
 invoice:{base:"/workforce/billing/invoices",module:"M19",list:"M19-S03"},
 payment:{base:"/workforce/billing/payments",module:"M19",list:"M19-S05"},
 mortuaryCase:{base:"/workforce/mortuary/cases",module:"M27",list:"M27-S01"},
 workOrder:{base:"/workforce/maintenance/work-orders",module:"M23",list:"M23-S03"},
 stockItem:{base:"/workforce/stores/items",module:"M22",list:"M22-S01"},
 // One medicine of the formulary. Prescribers, the pharmacy and the formulary editors all open it, so any of the three work areas lets the page render.
 medicine:{base:"/workforce/prescriptions/medicines",module:"M08",list:"M08-S01",modules:["M08","M13","M30"]},
});

/** True for a well-formed record reference (a version 1 to 8 UUID). */
export function validRecordId(value){return typeof value==="string"&&RECORD_ID.test(value);}

/** The page of one record, or null when the reference is not well formed. */
export function recordPath(kind,id){
 const page=RECORD_PAGES[kind];
 if(!page||!validRecordId(id))return null;
 return page.base+"/"+id.toLowerCase();
}
