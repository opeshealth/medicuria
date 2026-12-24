export type PatientName={state:"reading"|"known"|"unrecorded"|"refused"|"failed";name:string};
export function patientNameOf(record:{legalName?:unknown}|null|undefined):PatientName;
export function patientTitle(name:PatientName,ref:unknown,lang:"en"|"fr"):string;
export function holdForName(state:PatientName["state"],lang:"en"|"fr"):string;
