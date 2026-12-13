export function waitParts(minutes:number|null|undefined,lang?:"en"|"fr"):{value:number;unit:string}[];
export function waitPhrase(minutes:number|null|undefined,lang?:"en"|"fr"):string;
export function rowFacts(entry:{administrativeSex?:string|null;ageYears?:number|null;ageEstimated?:boolean;queueNumber?:number|string|null}|null|undefined,lang?:"en"|"fr"):string;
