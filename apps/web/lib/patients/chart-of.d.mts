// Whether a row belongs to this patient's chart, records merged into it included.
// Types only: the code and the reasons are in chart-of.mjs; a change there is made here too.
export function inChart(row:{patientId?:unknown;chartPatientId?:unknown}|null|undefined,patient:string):boolean;
