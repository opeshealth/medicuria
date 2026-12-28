// One prescription line of the consultation, worked out from what the prescriber chose and typed.
// Types only: the code and the reasons are in rx-line.mjs; a change there is made here too.
export type Strength={value:string;unit:string;codes:string[];words:string};
export type RxField="medicine"|"dose"|"unit"|"route"|"frequency"|"duration"|"durationUnit"|"quantity"|"dispenseUnit"|"indication";
export function strengthOf(name:unknown):Strength|null;
export const TIMES_CODES:Readonly<Record<number,string[]>>;
export function timesADay(code:unknown):number|null;
export function daysOf(duration:unknown,unitCode:unknown):number|null;
export function singlesPerDose(dose:unknown,doseUnit:unknown,strength:Strength|null):number|null;
export function singlesNeeded(line:{dose:unknown;doseUnit:unknown;strength:Strength|null;frequency:unknown;duration:unknown;durationUnit:unknown;asNeeded?:boolean}):number|null;
export function packsFor(singles:unknown,formulation:unknown):{packs:number;size:number;inAll:number}|null;
export function askedInSingles(formulation:unknown,dispenseUnit:unknown):boolean;
export function dayBoxes(boxes:readonly string[]):{times:number;each:number|null;uneven:boolean;invalid:boolean};
export function doseOfBoxes(each:number|null,strength:Strength|null):string;
export function boxesOf(dose:unknown,doseUnit:unknown,strength:Strength|null,frequency:unknown):string[];
export function missingFields(rx:Record<string,unknown>):RxField[];
export function boxesFor(typed:string[],dose:unknown,doseUnit:unknown,strength:Strength|null,frequency:unknown):string[];
export function heldCode(listed:readonly string[],wanted:readonly string[]|undefined):string;
export function fieldWords(field:RxField,fr:boolean):{name:string;ask:string};
export function missingWords(missing:readonly RxField[],fr:boolean):string;
