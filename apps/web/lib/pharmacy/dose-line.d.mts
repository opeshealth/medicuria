// What the medicine label says: dose, way, how often, how long.
// Types only: the code and the reasons are in dose-line.mjs; a change there is made here too.
type Lang="en"|"fr";
export type DoseParts={dose:string;route:string;frequency:string;duration:string;indication:string;weight:string};
export function doseParts(rx:unknown,lang:Lang):DoseParts;
export function doseLine(rx:unknown,lang:Lang):string|null;
export function ageWords(dateOfBirth:unknown,today:unknown,estimatedYears:unknown,lang:Lang):string;
export function stillToGive(ordered:unknown,supplied:unknown):string;
export function splitOverBatches(quantity:unknown,batches:readonly {locationCode?:unknown;available?:unknown}[]):{location:string;quantity:string}[]|null;
/** patientState of the medication service: null is "not recorded", never "no". */
export type PatientState={ageDays:number|null;ageYears:number|null;sex:string|null;pregnant:boolean|null;dueDate:string|null;daysSinceDelivery:number|null};
export function pregnancyWords(state:unknown,lang:"en"|"fr"):string;
export function weightInKg(value:unknown,unit:unknown):string;
