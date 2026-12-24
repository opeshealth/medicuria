// Adds the readings taken at triage to those of the consultation.
// Types only: the code and the reasons are in triage-vitals.mjs; a change there is made here too.
export type VitalReading={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
export function withTriageReadings(own:Record<string,VitalReading[]>,triage:readonly {code:string;value:string|number;unit:string|null;takenAt:string}[]|null|undefined):Record<string,VitalReading[]>;
