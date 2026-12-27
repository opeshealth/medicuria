// The hospitals patients are referred to.
// Types only: the code and the reasons are in hospitals.mjs; a change there is made here too.
export type Hospital={id:string;name:string;town:string;phone:string;active:boolean;version:number;/** V569: it uses Medicuria and answers here itself. False: it receives nothing by itself. */onMedicuria:boolean};
export type HospitalForm={name:string;town:string;phone:string};
export function parseHospitals(body:unknown):Hospital[]|null;
export function hospitalName(h:{name:string;town:string}):string;
export function hospitalNameOf(hospitals:Hospital[]|null|undefined,recorded:string|null|undefined):string;
export function hospitalBody(form:HospitalForm):HospitalForm|null;
