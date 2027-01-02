/** Which version of an imaging report the patient was given, against the verified one in force (V1692). The service decides what may be given out. */
export type ReportHeld={patientReportVersion?:number|null;currentReportVersion?:number|null};
/** The patient was given a version that a correction replaced. */
export const holdsOlderReport=(r:ReportHeld)=>!!r.patientReportVersion&&!!r.currentReportVersion&&r.patientReportVersion<r.currentReportVersion;
/** The sentence every page says, or "" when the patient holds the report in force or none. */
export const olderReportWords=(r:ReportHeld,fr:boolean)=>!holdsOlderReport(r)?"":
 fr?"Le patient détient un ancien compte rendu (version "+r.patientReportVersion+"). La version "+r.currentReportVersion+" est en vigueur : remettez-la au patient."
 :"The patient holds an older report (version "+r.patientReportVersion+"). Version "+r.currentReportVersion+" is in force: give it to the patient.";
/** A released report can be given out again: the corrected version, or to a patient who was not given any. */
export const canHandOver=(r:ReportHeld&{releasedAt?:string|null})=>!!r.releasedAt&&!!r.currentReportVersion&&(!r.patientReportVersion||holdsOlderReport(r));
