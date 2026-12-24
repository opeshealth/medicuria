/**
 * Whether a row of a chart read belongs to this patient's chart: it was filed under the patient, or under a record that was merged into the patient's.
 * The service answers for the merged records and says so on the row (chartPatientId); patientId stays the record the row was filed under. A row that names
 * another patient without that statement is never shown.
 */
const id=v=>typeof v==="string"?v.trim().toLowerCase():"";
export function inChart(row,patient){const p=id(patient);return p!==""&&!!row&&(id(row.patientId)===p||id(row.chartPatientId)===p);}
