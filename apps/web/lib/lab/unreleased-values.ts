/**
 * What a released laboratory report does not contain. The service names the values of each report (resultIds): a validated value that is not among them,
 * a correction or a late one, still waits for release, even though an earlier version of the report is out. A report that names no values proves nothing.
 */
type Row=Record<string,unknown>;
export function unreleasedIds(values:Row[],report:Row|null|undefined):string[]{
 const sent=new Set(Array.isArray(report?.resultIds)?report.resultIds.map(String):[]);
 return values.filter(v=>v.status==="VERIFIED"&&!sent.has(String(v.resultId))).map(v=>String(v.resultId));
}
/** The outside doctor who was told of a critical value. On a paper request the staff member who entered it stands as recipient for that doctor. Null: a person of this hospital was told. */
export function outsideDoctorTold(n:Row):string|null{
 return typeof n.outsideDoctorName==="string"&&n.outsideDoctorName.trim()&&n.toldStaffId&&n.toldStaffId===n.recipientId?n.outsideDoctorName.trim():null;
}
