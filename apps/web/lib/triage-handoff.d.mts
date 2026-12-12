export type Reply={status:number;json():Promise<unknown>};
export type Post=(text:string)=>Promise<Reply>;
export type KeptCommand={commandId:string;text:string};
export type CommandLedger={
 has(key:string):boolean;
 take(key:string,build:(commandId:string)=>unknown):KeptCommand;
 settle(key:string):void;
 forget(caseId:string):void;
 size():number;
};
export function commandLedger(make:()=>string):CommandLedger;
export function lostReply(status:number):boolean;

export type TriageStep<Tag=unknown>={action:string;extra?:Record<string,unknown>;tag?:Tag};
/** `handoff` is present on the answer to ASSESSMENT_ATTEST only, and may be absent even there. */
export type TriageReceipt={revision:number;replay?:boolean;eventDigest?:string;handoff?:unknown};
export type StepsResult<Tag=unknown>=
 |{kind:"done";revision:number;sent:number;receipts:TriageReceipt[]}
 |{kind:"stale";sent:number;step:TriageStep<Tag>}
 |{kind:"refused";status:number;code:string|null;sent:number;step:TriageStep<Tag>}
 |{kind:"unreachable";sent:number;step:TriageStep<Tag>};
export function sendTriageSteps<Tag=unknown>(options:{ledger:CommandLedger;caseId:string;revision:number;screen:string;steps:TriageStep<Tag>[];post:Post;attempts?:number;
 onStepDone?:(step:TriageStep<Tag>,receipt:TriageReceipt)=>void}):Promise<StepsResult<Tag>>;

export type HandoffKind="queued"|"heldPayment"|"heldVitals"|"heldTriage"|"none"|"unknown";
export function readHandoff(receipt:unknown):{kind:HandoffKind;pointId:string|null};

export function arrivalPoint(arrivals:unknown,patientId:string):string|null;
export function defaultPoint(points:readonly {pointId:string;active:boolean}[]|null|undefined,arrivalPointId:string|null|undefined):string;

export type SendRefusal="signin"|"denied"|"inConsultation"|"alreadyConsulted"|"pointClosed"|"refused";
export function sendRefusal(status:number,code:string|null):SendRefusal;
export type SignRefusal="pointClosed"|"e401"|"e404"|"e409"|"e412"|"e422"|"e503";
export function signRefusal(status:number,withPoint:boolean):SignRefusal;
export type SendResult=
 |{kind:"queued"|"moved"|"already"|"inConsultation"|"heldPayment"|"heldVitals"|"heldTriage"|"held"|"unreachable"}
 |{kind:"refused";reason:SendRefusal};
export function sendToPoint(body:unknown,post:Post,options?:{attempts?:number}):Promise<SendResult>;

export function staleChange(before:{stage:string},after:{stage:string}|null|undefined):"gone"|"stage"|"edited";
export type TriageNextStep="firstLook"|"enqueue"|"call"|"start"|"continue"|"held"|"none";
export function triageNextStep(row:{stage:string;firstLook:string|null;emergency:boolean;safetyHold:boolean;paused:boolean},canAssess:boolean|null):TriageNextStep;
export type SignedPlacement={kind:"notSent"}|{kind:"sent"|"withDoctor";pointId:string;nameEn:string;nameFr:string};
export function signedPlacement(caseId:string,entries:readonly {triageCaseId?:string|null;pointId:string;pointNameEn:string;pointNameFr:string;state:string}[]):SignedPlacement;
export function fill(template:string,values:Record<string,string>):string;
