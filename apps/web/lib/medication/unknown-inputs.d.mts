// Names the safety information that is missing on a prescription.
// Types only: the code and the reasons are in unknown-inputs.mjs; a change there is made here too.
type Assessment={outcome:string;inputVersions?:readonly {inputId:string;missing:boolean;stale:boolean}[];findings?:readonly {code:string;severity:string}[]};
export function unknownWords(ids:readonly string[],fr:boolean):string;
export function unknownTick(ids:readonly string[],fr:boolean):string;
export function unknownInputs(assessment:Assessment|null|undefined):string[];
export function reasonNeeded(assessment:Assessment|null|undefined):boolean;
