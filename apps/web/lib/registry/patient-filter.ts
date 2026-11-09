/** M01-S01/S03 client-side helpers. Search is over the already-authorized, facility-scoped page only: no name/DOB/phone is sent to the server and no upstream search route is assumed. */
export type Row={patientId:string;identityStatus:string;revision:number};
export const STATUSES=["ALL","PROVISIONAL","VERIFIED","MERGED"] as const;
export type StatusFilter=typeof STATUSES[number];
/** Identifier prefix (hex/dash only, 2..36 chars) and exact status filter. Anything else matches nothing (fail closed). */
export function filterRows(rows:readonly Row[],query:string,status:StatusFilter):Row[]{
 const q=query.trim().toLowerCase();
 if(q&&!/^[a-f0-9-]{2,36}$/.test(q))return [];
 if(!(STATUSES as readonly string[]).includes(status))return [];
 return rows.filter(r=>(!q||r.patientId.toLowerCase().startsWith(q))&&(status==="ALL"||r.identityStatus===status));
}
/** The reviewer-only duplicate-candidate route (GET candidates/<id>) is on main and in the BFF allow-list; the profile reads it for the duplicate flag (M01-S03). */
export const DUPLICATE_CANDIDATE_ROUTE_CONNECTED=true;
/** Duplicate flag shown on the profile: a lead count only. Absence is never proof of uniqueness; a denied or failed read says so instead of showing zero. */
export type DuplicateFlag={state:"unknown"}|{state:"unavailable"}|{state:"none"}|{state:"leads";count:number};
export function duplicateFlag(items:unknown):DuplicateFlag{
 if(!Array.isArray(items))return {state:"unavailable"};
 return items.length===0?{state:"none"}:{state:"leads",count:items.length};
}
export function duplicatePanelMode(connected:boolean):"connected"|"not_connected"{return connected===true?"connected":"not_connected";}
/** Correction is a hand-off to M01-S04; only non-merged patients can be corrected. */
export function canRequestCorrection(identityStatus:string,mergedInto:string|null):boolean{return mergedInto==null&&identityStatus!=="MERGED";}
