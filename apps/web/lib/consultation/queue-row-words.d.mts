// Words of one row of the doctor's queue.
// Types only: the code and the reasons are in queue-row-words.mjs; a change there is made here too.
export function waitParts(minutes:number|null|undefined,lang?:"en"|"fr"):{value:number;unit:string}[];
export function waitPhrase(minutes:number|null|undefined,lang?:"en"|"fr"):string;
export function rowFacts(entry:{administrativeSex?:string|null;ageYears?:number|null;ageEstimated?:boolean;queueNumber?:number|string|null}|null|undefined,lang?:"en"|"fr"):string;
