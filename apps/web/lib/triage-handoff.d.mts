// Sends the triage steps in order and hands the patient to the doctor's queue.
// Types only: the code and the reasons are in triage-handoff.mjs; a change there is made here too.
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
/** The step that records the vital signs of one press (OBSERVATION_SET), or none when nothing was measured. */
export function observationSteps(observations:readonly Record<string,string>[]):TriageStep<never>[];
export function sendTriageSteps<Tag=unknown>(options:{ledger:CommandLedger;caseId:string;revision:number;screen:string;steps:TriageStep<Tag>[];post:Post;attempts?:number;
 onStepDone?:(step:TriageStep<Tag>,receipt:TriageReceipt)=>void}):Promise<StepsResult<Tag>>;

export type HandoffKind="queued"|"heldPayment"|"heldVitals"|"heldTriage"|"consulted"|"none"|"unknown";
export function readHandoff(receipt:unknown):{kind:HandoffKind;pointId:string|null};

export function arrivalPoint(arrivals:unknown,patientId:string):string|null;
export function defaultPoint(points:readonly {pointId:string;active:boolean}[]|null|undefined,arrivalPointId:string|null|undefined):string;

export type SendRefusal="signin"|"denied"|"inConsultation"|"alreadyConsulted"|"deceased"|"pointClosed"|"refused";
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
export function countText(n:number,one:string,many:string):string;
export function readOrder():{start():number;newest(n:number):boolean};

export type TicketState="WAITING"|"CALLED"|"IN_CONSULTATION";
export type HeldKind="heldPayment"|"heldVitals"|"heldTriage";
/** The handoff read: where the patient of a triage case stands at this moment. */
export type HandoffState={kind:"queued";pointId:string;ticket:TicketState}|{kind:HeldKind|"consulted";pointId:string}|{kind:"none"};
export function readHandoffState(body:unknown):HandoffState|null;
/** `nameEn`/`nameFr` are empty when the point is not in the list of points that was read. */
export type SignedStanding={kind:"waiting"|"withDoctor"|"consulted"|HeldKind;pointId:string;nameEn:string;nameFr:string}|{kind:"notSent"|"notInQueue"};
export function signedStanding(placement:SignedPlacement|undefined,state:HandoffState|null|undefined,points:readonly {pointId:string;nameEn:string;nameFr:string}[]):SignedStanding|undefined;
export type SignedRowStep="send"|"sendUnsure"|"check"|"noRight"|"none";
export function signedRowStep(kind:SignedStanding["kind"]|undefined,canSend:boolean):SignedRowStep;
export function signedCounts(rows:readonly {caseId:string}[],standings:Partial<Record<string,SignedStanding>>):{notInQueue:number;unchecked:number};
export function outcomeTone(kind:HandoffKind,standingKind:SignedStanding["kind"]|undefined):"ok"|"warning";
export function moveAction(chosen:boolean,standingKind:SignedStanding["kind"]|undefined):"choose"|"move"|"send";
export function bringStep(state:{wanted:{caseId:string;token:number}|null|undefined;appliedToken:number;inList:boolean;ready:boolean;loads:number;askedAt:number|null|undefined}):"none"|"apply"|"read"|"absent"|"wait";

export type RecordedObservation={id:string;code:string;value:string;unit:string;takenAt:string;replaces:string|null;replacedBy:string|null};
export type RecordedVital<O extends RecordedObservation=RecordedObservation>={sign:string;latest:O|null;earlier:(O&{corrected:boolean})[]};
export function recordedVitals<O extends RecordedObservation>(observations:readonly O[]|null|undefined):RecordedVital<O>[];
