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
/** Duplicate-candidate queue is only offered against routes that exist on main; until the lookup route is merged and added to the BFF allow-list it stays off. */
export const DUPLICATE_CANDIDATE_ROUTE_CONNECTED=false;
export function duplicatePanelMode(connected:boolean):"connected"|"not_connected"{return connected===true?"connected":"not_connected";}
/** Correction is a hand-off to M01-S04; only non-merged patients can be corrected. */
export function canRequestCorrection(identityStatus:string,mergedInto:string|null):boolean{return mergedInto==null&&identityStatus!=="MERGED";}
