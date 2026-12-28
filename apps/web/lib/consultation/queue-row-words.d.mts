// Words of one row of the doctor's queue.
// Types only: the code and the reasons are in queue-row-words.mjs; a change there is made here too.
export function waitParts(minutes:number|null|undefined,lang?:"en"|"fr"):{value:number;unit:string}[];
export function waitPhrase(minutes:number|null|undefined,lang?:"en"|"fr"):string;
export function ageLine(is:{ageYears?:number|null;ageMonths?:number|null;ageEstimated?:boolean}|null|undefined,lang?:"en"|"fr"):string;
export function identityAge(who:{age?:number|null;ageMonths?:number|null;ageEstimated?:boolean;loading?:boolean}|null|undefined,lang?:"en"|"fr"):string;
export function rowFacts(entry:{administrativeSex?:string|null;ageYears?:number|null;/** Only under 24 months, from the birth date. */ageMonths?:number|null;ageEstimated?:boolean;queueNumber?:number|string|null}|null|undefined,lang?:"en"|"fr"):string;
