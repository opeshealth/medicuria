// The latest vital signs of a stay in one line.
// Types only: the code and the reasons are in vitals-line.mjs; a change there is made here too.
export type VitalRead={ok:false}|{ok:true;v:string|null;u:string};
export function vitalsLine(reads:readonly VitalRead[],lang:"en"|"fr"):string;
