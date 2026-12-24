// The patient's name on a dispense. No medicine is given before the name is known.
// Types only: the code and the reasons are in patient-name.mjs; a change there is made here too.
export type PatientName={state:"reading"|"known"|"unrecorded"|"refused"|"failed"|"copied";name:string};
export function patientNameOf(record:{legalName?:unknown}|null|undefined):PatientName;
export function copiedName(row:Record<string,unknown>|null|undefined):string;
export function withCopy(who:PatientName,copy:string):PatientName;
export function rowName(row:Record<string,unknown>,names:(id:unknown)=>string,lang:"en"|"fr"|"both"):string;
export function patientTitle(name:PatientName,ref:unknown,lang:"en"|"fr"):string;
export function holdForName(state:PatientName["state"],lang:"en"|"fr"):string;
