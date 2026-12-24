// Dates and times of the patient pages in the hospital's time zone.
// Types only: the code and the reasons are in portal-time.mjs; a change there is made here too.
export function portalZone(body:unknown):string|null;
export function portalTime(value:string|number|Date|null|undefined,lang:"en"|"fr",zone:string|null):string;
export function wallToInstant(value:string,zone:string|null):Date|null;
