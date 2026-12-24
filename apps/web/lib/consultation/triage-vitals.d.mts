export type VitalReading={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
export function withTriageReadings(own:Record<string,VitalReading[]>,triage:readonly {code:string;value:string|number;unit:string|null;takenAt:string}[]|null|undefined):Record<string,VitalReading[]>;
