/**
 * The register engine of drawings 18 (support services and clinics) and 21 (records and corrections). A screen is data: its fields, states and
 * steps come from the drawing (spec-18.ts, spec-21.ts). A connection says where the real rows come from and which steps the services accept.
 * Nothing here holds a sample row.
 */
export type Lang="en"|"fr";
export type Both=readonly [string,string];
export type Tone="rou"|"ok"|"warn"|"urg"|"crit"|"info"|"off";

export type FieldType="text"|"area"|"select"|"date"|"time"|"number"|"check"|"ticks"|"file"|"patient";
export type FieldDef={k:string;en:string;fr:string;type:FieldType;opts:readonly (readonly [string,string])[];req:boolean;
 /** What each choice sends, in the order of opts; without it the English word is sent. */
 vals?:readonly string[];
 /** The usual answer, already written and free to change. Never a finding, a measured value, a reason or a confirmation. */
 init?:string|(()=>string);
 /** Said under a list that has nothing to choose, so the person knows what must come first. */
 none?:Both;
 /** A person is named (who does the work): a list of one name stays a question and is never written by itself, so nobody is put on a record without being chosen. */
 ask?:boolean;
 /** Optional and seldom used: shown behind "More details". */
 later?:boolean};
export type ActDef={id:string;en:string;fr:string;icon:string;from:readonly string[];to:string;by:readonly string[];second:boolean;reason:boolean;confirm:boolean;
 /** Something that may be added on the record's page; never the work that waits, nor the button of a line. */
 aside?:boolean;
 /** The card of the page (Part.id) that carries the button, in place of the head. */
 part?:string};
export type ScreenDef={
 icon:string;n:Both;sub:Both;pre:string;start:string;
 create:{en:string;fr:string;by:readonly string[]}|null;
 f:readonly FieldDef[];acts:readonly ActDef[];note?:Both;
};
export type SettingRow={k:string;type:string;label:Both;unit?:Both;chips?:readonly (readonly [string,string])[]};
export type SettingSection={id:string;icon:string;name:Both;desc?:null;rows:readonly SettingRow[]};
export type PersonDef={id:string;en:string;fr:string;menu:readonly string[]};
export type DrawnSpec={
 key:string;setters:readonly string[];done:readonly string[];st:Record<string,readonly [string,string,Tone]>;
 people:readonly PersonDef[];screens:Record<string,ScreenDef>;settings:readonly SettingSection[];
};

/** One line of a record's history (added to, never edited). */
export type LogLine={at:string;by:string;what:string;note?:string};
export type Row={
 id:string;
 /** What is shown as the reference when the id is not readable (a long unique id). */
 ref?:string;
 /** A state key of the drawing (spec.st). The tone comes from it, never from a word. */
 state:string;
 /** The state whose steps are offered, when the state shown is a warning put over it. */
 stepsOf?:string;
 /** Steps of this record that the service says this person may not take: not offered. */
 without?:readonly string[];
 /** Why this reader is offered no step on this record, said on its page. */
 waits?:Both;
 /** Values by field key (f0, f1, ...). */
 values:Record<string,string>;
 /** A patient reference whose name the engine looks up for the first field. */
 patientRef?:string;
 /** Other patients of the row, by field key: the engine shows their names there. */
 refs?:Record<string,string>;
 /** Work still open on a record that a step would close, by kind. */
 openWork?:Record<string,number>;
 version?:number;
 by?:string;
 at?:string;
 urgent?:boolean;
 log?:LogLine[];
};
export type Phase="login"|"denied"|"off"|"unavailable";
export type ListResult={ok:true;rows:Row[];/** The list is longer than what is given: "more" can be asked for (Env.more), "end" is all the service gives. */cut?:"more"|"end";/** How many lines the service says there are. */total?:number;/** false: the service says this person may not add one, so the button is not offered. */mayCreate?:boolean}|{ok:false;phase:Phase;/** What the hospital still has to set up, said instead of "could not be read". */why?:Both};
export type ActResult={ok:true}|{ok:false;status:number;error:string;/** What the service names in its refusal, as codes. */details?:readonly string[]};
/** A settings row of type "toggle" that a service stores: read the value in force, write a new version with a reason. */
export type SettingToggle={
 read:(signal?:AbortSignal)=>Promise<{ok:true;on:boolean;version:number;
  /** A change needs another person (a facility setting, default off): the save proposes instead of applying. */
  secondPerson?:boolean;
  /** The open proposal, decided by someone other than its author. */
  pending?:{id:string;on:boolean;reason:string}|null}|{ok:false;status:number;error:string}>;
 write:(on:boolean,version:number,reason:string,key:string)=>Promise<ActResult>;
 decide?:(proposalId:string,approve:boolean)=>Promise<ActResult>;
 /** Shown here, changed in the control panel. */
 readOnly?:boolean;
 /** A plain statement shown under the row (for example what the setting does not do yet). */
 note?:Both;
};
export type Values=Record<string,string>;
/** More of a record on its own page, read from the service: label and value, or a table whose lines may open another record. */
export type Part={id:string;title:Both;rows?:readonly (readonly [Both,string])[];
 table?:{columns:readonly Both[];rows:readonly (readonly string[])[];go?:readonly ({screen:string;record:string}|null)[]};none?:Both;note?:Both};
/** A button on a record's page that leads to the form or the record of another register. right: not offered to who is known not to hold it. */
export type GoTo={label:Both;icon:string;screen:string;record?:string;about?:string;right?:string;
 /** A page of its own that shows this record in full, in place of a register of the drawing. */
 href?:string;
 /** The card of the page (Part.id) that carries the button, in place of the head. */
 part?:string};
/** more: how many times the usual length the person asked for (1 at first). */
export type Env={signal?:AbortSignal;more?:number};
/** What a step shows before it is sent. stop: why it cannot be sent now. */
export type ActCheck={notes:string[];fields?:readonly FieldDef[];stop?:string;/** A caution that does not stop the step. */warn?:string};
/** What a form says about the answers chosen so far (for example the allergies of the patient). */
export type FormAbout=(values:Values,lang:Lang)=>{notes:string[];warn?:string}|null;

export type Conn={
 /** The rest of the record's file, shown on its page after the drawn details and printed with it. null: it could not be read. */
 parts?:(row:Row,env:Env)=>Promise<readonly Part[]|null>;
 /** The next things to do from this record on another register. */
 goTo?:(row:Row)=>readonly GoTo[];
 /** Reads the register from its service. Absent: the register is drawn but not connected. */
 list?:(env:Env)=>Promise<ListResult>;
 history?:(row:Row,env:Env)=>Promise<LogLine[]|null>;
 /** Steps the service accepts, by the drawing's step id (a0, a1, ...). A step without an entry is drawn but not connected. */
 acts?:Record<string,(row:Row,values:Values,key:string)=>Promise<ActResult>>;
 create?:(values:Values,key:string)=>Promise<ActResult>;
 /** The create form's fields when a drawn field needs choices read from the service (for example the planned meals of the batches). Same keys
  * and labels as the drawing; only a field's type and choices change, and service-only fields may follow. Absent or null: the drawn fields. */
 createFields?:(env:Env)=>Promise<readonly FieldDef[]|null>;
 /** Said above the create form as soon as the answers are known, and again when they change. */
 createAbout?:FormAbout;
 /** Fields a service needs that the drawing does not have, added to a step form (for example a governed reason list). Keyed by step id. */
 actFields?:Record<string,readonly FieldDef[]>;
 /** Read when the step's form opens: the facts to decide on, extra fields, or why the step cannot go on. */
 actCheck?:Record<string,(row:Row,lang:Lang,env:Env)=>Promise<ActCheck>>;
 /** By step id: a refusal of a quick step that more answers can settle. The step then opens as a form that asks them, instead of only failing. */
 askWhen?:Record<string,{error:string;check:(row:Row,lang:Lang,env:Env)=>Promise<ActCheck>}>;
 /** States in which a record is as it should be although a step is still possible (a machine in service, an approved diet): not work that waits. */
 settled?:readonly string[];
 /** Steps whose free reason no service keeps: it is not asked. */
 noReason?:readonly string[];
 /** Steps whose own press is the whole of it: they run at once when they ask nothing. */
 quick?:readonly string[];
 /** Steps drawn for a second person that the hospital may let one person do. True only when its setting was read and says so; the form then drops the
  * sentence about another person. Keyed by step id. */
 alone?:Record<string,()=>Promise<boolean>>;
 /** Office steps whose button is itself the confirmation: no extra tick. Never a safety, signature, identity or second-person step. */
 plain?:readonly string[];
 /** Steps that need a second person only where the hospital chose it (control panel): the form says so instead of promising a refusal. */
 secondBySetting?:readonly string[];
 /** Where a new record is really made, when that is a page of its own and not the drawn form. */
 createHref?:string;
 /** Steps the service has and the drawing lacks; they follow the drawn ones. */
 moreActs?:readonly ActDef[];
 /** Present: a step is offered only to the jobs that may take it, from the drawing's "by" list or, by step id, from here. Without it every step is
  * offered and the service decides. */
 jobs?:Record<string,readonly string[]>;
 /** By step id: the right of the operations service a step needs. A step the person is known not to hold is not offered to them; while that is not
  * known it is, and the service decides. */
 rights?:Record<string,string>;
 /** The jobs offered the new-record button: the others would be refused when they save. Without it, or without a job in the address, it is offered. */
 createJobs?:readonly string[];
 /** Another page of the same work, always offered on the list. */
 also?:{label:Both;href:string};
 /** Why the register cannot be read yet. */
 why:Both;
 /** Why the steps that are not connected are not connected. */
 actWhy:Both;
 /** The existing screen where the whole workflow still runs. */
 link?:string;
 /** The same screen with this very record open at its step: used for a step that runs there, so the record is not searched for a second time. */
 openAt?:(row:Row,step?:string)=>string|null;
 /** The steps put forward first on a row, when the drawn order starts with a side step (waiting for parts before finishing). */
 main?:readonly string[];
 /** The answers of the new-record form for one item named by a link (?for=): asked after createFields. */
 createFor?:(about:string)=>Values;
 /** The row that already answers such a link: its own step is opened instead of a new record. */
 rowFor?:(about:string,rows:readonly Row[])=>Row|undefined;
};
export type Conns=Record<string,Conn>;


