/**
 * The register engine of drawings 16 and 17 (blood bank and mortuary; insurance, referrals and transport). A screen is data: fields,
 * states, steps. The data in spec16.ts and spec17.ts is the drawing's own (labels, states, steps), without its sample rows.
 */
import type {ReadName} from "../../../lib/app-shell/viewer-access";
export type Bi={en:string;fr:string};
export type Tone="rou"|"ok"|"warn"|"urg"|"crit"|"info"|"off";
export type FieldType="text"|"area"|"number"|"date"|"time"|"tel"|"select"|"check";
export type Field={k:string;l:Bi;t:FieldType;o?:{v:string;l:Bi}[];/** The drawn choices, where the hospital's own list took their place: only to read older records in words. */drawn?:{v:string;l:Bi}[];r:boolean};
export type Step={id:string;l:Bi;icon:string;from:string[];to:string;by:string[];second:boolean;reason:boolean;confirm:boolean};
export type RegScreen={
 id:string;n:Bi;sub:Bi;icon:string;pre:string;start:string;
 create:{l:Bi;by:string[]}|null;f:Field[];acts:Step[];
};
export type Role={id:string;l:Bi;menu:string[]};
export type SettingRow={k:string;type:string;unit?:Bi;label:Bi};
export type SettingSection={id:string;icon:string;name:Bi;desc?:Bi;rows:SettingRow[]};
export type RegSpec={
 dw:16|17;key:string;setters:string[];done:string[];
 states:Record<string,{l:Bi;tone:Tone|string}>;
 roles:Role[];screens:RegScreen[];settings:SettingSection[];
};

/** One row of a register as shown: the reference the staff read, the drawn state, the drawn fields. */
export type RegRow={
 /** The reference printed on the row and the record page (not necessarily the server id). */
 id:string;
 /** What the server calls the record, used for the call; the engine never shows it. */
 key:string;
 st:string;
 v:Record<string,string>;
 /** Who recorded it, and when. */
 by?:string;at?:string|null;
 version?:number;
 log?:{at:string|null;by?:string|Bi;what:Bi;note?:string}[];
 raw?:unknown;
 /** The patient the row is about, when the server gives one: the engine shows the name, never the id. */
 patientRef?:string;
 /** More facts of the row itself, shown on its page and to the second person who decides. */
 facts?:Extra;
 /** A second tag beside the state, when something else holds the record (not paid yet). */
 mark?:Bi;
 /** What the person should know before the next step of this row. It stops nothing. `link`: the page where it is put right. */
 warning?:{text:Bi;link?:{l:Bi;href:string}};
 /** The hospital lets one person finish this row: the drawn "Another person must do this" is not said. */
 onePerson?:boolean;
 /** The holder of the connector's office right decides this record, because nobody with the ordinary right can. */
 officeDecides?:boolean;
};

export type Phase="loading"|"ready"|"login"|"denied"|"off"|"unavailable";
export type ReadResult={phase:"ready";rows:RegRow[];ctx?:unknown;/** Part of the list could not be read: said above the rows. */warn?:Bi;/** The service may hold more records than these: they are never counted as all of them. */cut?:boolean}|{phase:Exclude<Phase,"loading"|"ready">};
export type ActResult={ok:true}|{ok:false;error:string;status:number};
/** More lines of one record: the label, and a value as recorded or in words of both languages. */
export type Extra=[Bi,string|Bi][];
/** Other records that belong to an open one (the trips of a vehicle, the claims of an insurer). rows null: they could not be read. cut: only the newest were read.
 * An amount stays a text of the hospital currency; ref names the record a line opens on its own register. */
export type RelatedList={id:string;title:Bi;columns:Bi[];rows:{cells:(string|Bi)[];ref?:string;/** The register that holds this line, when it is not `screen`. */screen?:string}[]|null;none:Bi;screen:string;cut?:boolean};
/** Values offered for a field of the create form, others allowed. list null: they could not be read. other: what is said about a value outside the list. */
export type Choices=Record<string,{list:{v:string;l:Bi;/** Said under the field once this value is chosen. It stops nothing. */warn?:Bi}[]|null;other:Bi;unread:Bi}>;
export type Input=Record<string,string|boolean>;
export type ActFn=(row:RegRow,input:Input,ctx:unknown)=>Promise<ActResult>;
export type CreateFn=(input:Input,ctx:unknown)=>Promise<ActResult>;
/**
 * How a register screen is joined to what the services already offer. A step with no function is drawn but not connected: it says why
 * (its own reason, or the screen's). Nothing is faked: a disconnected step never changes a row.
 */
export type Connector={
 read?:()=>Promise<ReadResult>;
 act?:Record<string,ActFn|undefined>;
 /** What a step must also ask for this one row (for example a sex the hospital has not recorded). */
 actFields?:(row:RegRow,step:string,ctx?:unknown)=>Field[];
 /** false: this step cannot be done on this row now, although its state is drawn with it (a bag kept for a patient cannot be destroyed). It is then not offered. */
 offers?:(row:RegRow,step:string)=>boolean;
 create?:CreateFn;
 /** Questions the create form asks after the drawn ones (a reason that only some records need). */
 createFields?:Field[];
 /** The right the service asks for each step and for the create form. A step whose right the person lacks is not offered. */
 /** act: the right a step needs; several names: one of them is enough. */
 rights?:{create?:string;act?:Record<string,string|readonly string[]>};
 /** The same question for a service the right list above cannot ask (insurance, referrals): a step this person surely may not take is not offered. */
 may?:{create?:ReadName;act?:Record<string,ReadName>};
 /** An office that takes these steps on a record nobody with the ordinary right can decide (RegRow.officeDecides). */
 office?:{right:string;steps:readonly string[]};
 /** Steps that belong to another job: a person without that right reads who is waited for, and is offered no button. create: the create form belongs to it too. */
 /** ask: which job the hospital chose for these steps, and whether this person has it; no answer = the right above decides. */
 waits?:{may:ReadName;steps:readonly string[];create?:boolean;who:Bi;ask?:()=>Promise<{may:boolean;who:Bi}|null>};
 /** Why the screen's list, or its steps, are not connected. */
 reasonRead?:Bi;reasonAct?:Bi;reasonCreate?:Bi;
 /** More about one open record: its history and extra details (read when a record is opened). */
 /** null: the record could not be read. unread: why its history cannot be shown (not read, or not this job's). */
 detail?:(row:RegRow)=>Promise<{log?:RegRow["log"];extra?:Extra;unread?:Bi;related?:RelatedList[]}|null>;
 /** One record by its key, for an address that names a record the list did not carry. */
 one?:(key:string)=>Promise<RegRow|null>;
 /** The route of the working screen that does what the drawn step cannot yet (keeps every existing action reachable). */
 classic?:string;
 /** "Correct details" on a record: an append-only correction with the reason (input.why); absent = not connected. */
 correct?:ActFn;
 /** Steps that run on their own press: they ask nothing, and pressing again or the next step puts them right (accept, dispatch, arrived). */
 quick?:readonly string[];
 /** Office steps whose tick "I have checked this" only repeated the press: the form shows the record and its one button is the confirmation.
  * Never a step about a patient's safety or identity, a signature, or a second person. */
 plain?:readonly string[];
 /** Fields that are amounts of money: a plain text box, so what was typed reaches the reader of amounts as it stands. The browser's number box gives
  * an empty value for what it does not understand, and an optional amount was then left out without a word. */
 money?:readonly string[];
 /** Fields of the create form most records do not need: behind "More details". */
 later?:readonly string[];
 /** What a new record starts with whoever it is about (today, now). Every value can be changed. */
 start?:()=>Record<string,string>;
 /** The field that names a patient: chosen from the hospital's patients; a number that is not in the hospital can still be written. */
 patientField?:string;
 /** What the hospital already knows about the chosen patient, by field. Empty when nothing, or more than one answer, was found.
  * said_en and said_fr carry a sentence for the person (known-values.ts, SAID). */
 follow?:(patientRef:string,ctx:unknown)=>Promise<Record<string,string>>;
};
export type Connectors=Record<string,Connector>;
