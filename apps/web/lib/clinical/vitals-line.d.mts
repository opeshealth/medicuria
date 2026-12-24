export type VitalRead={ok:false}|{ok:true;v:string|null;u:string};
export function vitalsLine(reads:readonly VitalRead[],lang:"en"|"fr"):string;
