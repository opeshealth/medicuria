// Types only: the code and the reasons are in dispense-sheet.mjs; a change there is made here too.
type Row=Record<string,unknown>;
export function sheetFits(row:unknown):boolean;
export function plainDose(rx:unknown,medicineName:unknown,lang:"en"|"fr"):string;
export function writtenDose(rx:unknown,lang:"en"|"fr"):string;
export function treatmentNeeds(rx:unknown,medicineName:unknown,formulation:unknown,lang:"en"|"fr"):string;
export function batchesFor(stock:unknown,productCode:unknown,unit:unknown,today:string):Row[];
export function onlyUnchecked(screen:unknown):boolean;
export type LineFacts={nameHold?:unknown;technicianOff?:boolean;technician?:boolean;allergy?:{status:string;why?:string};allergyHold?:boolean|null;
 screen?:unknown;rulesRead?:boolean;controlled?:boolean;secondForAll?:boolean;unclassified?:boolean;otherRule?:boolean;stock?:unknown;batches?:Row[];rxRead?:boolean|"failed"};
export function lineBlock(f:LineFacts):string;
export function isWaiting(code:unknown):boolean;
export function quantityProblem(x:{quantity:unknown;owed:unknown;batches:Row[];partialReason?:unknown;partialReasonRequired?:boolean}):string;
export function sheetWords(code:unknown,lang:"en"|"fr"):string;
export type GiveIo={get:(route:string)=>Promise<unknown>;post:(route:string,body:Record<string,unknown>)=>Promise<{ok:boolean;error:string;data?:Row|null}>;review?:()=>Promise<string>};
export type GiveInput={dispenseId?:string;orderRef:string;productCode:string;quantity:string;unit:string;locationCode:string;partialReasonCode?:string|null;releaseBody?:Record<string,unknown>;checks:string[];handover:Record<string,unknown>};
export type GiveResult={done:true;dispenseId:string}|{done:false;dispenseId:string;stoppedAt:string;reason:string};
export function giveLine(io:GiveIo,x:GiveInput):Promise<GiveResult>;
export function pressesFor(x:{lines:number;preparationChecks:number;uncheckedTick?:boolean;receiverKnown?:boolean}):{before:number;after:number;formsBefore:number;formsAfter:number};
