export type PlaceAnswer={ok:boolean;status:number;code:string};
export type ReserveAnswer={why:string;revision?:number};
export type PlaceOutcome=PlaceAnswer&{why:string;reservation:""|"released"|"kept"};
export function placeInBed(steps:{held:()=>Promise<boolean>;place:()=>Promise<PlaceAnswer>;reserve:()=>Promise<ReserveAnswer>;release:(revision:number|undefined)=>Promise<string>}):Promise<PlaceOutcome>;
export function heldForAnother(bed:{reservation?:{encounterId:string}|null}|null|undefined,encounter:string):boolean;
export function oneAtATime():(job:()=>Promise<void>)=>Promise<void>;
