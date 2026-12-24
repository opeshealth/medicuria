// The patient's name on a dispense. No medicine is given before the name is known.
// Types only: the code and the reasons are in patient-name.mjs; a change there is made here too.
export type PatientName={state:"reading"|"known"|"unrecorded"|"refused"|"failed";name:string};
export function patientNameOf(record:{legalName?:unknown}|null|undefined):PatientName;
export function patientTitle(name:PatientName,ref:unknown,lang:"en"|"fr"):string;
export function holdForName(state:PatientName["state"],lang:"en"|"fr"):string;
