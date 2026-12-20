/**
 * The register engine of drawings 18 (support services and clinics) and 21 (records and corrections). A screen is data: its fields, states and
 * steps come from the drawing (spec-18.ts, spec-21.ts). A connection says where the real rows come from and which steps the services accept.
 * Nothing here holds a sample row.
 */
export type Lang="en"|"fr";
export type Both=readonly [string,string];
export type Tone="rou"|"ok"|"warn"|"urg"|"crit"|"info"|"off";

export type FieldType="text"|"area"|"select"|"date"|"time"|"number"|"check"|"file";
export type FieldDef={k:string;en:string;fr:string;type:FieldType;opts:readonly (readonly [string,string])[];req:boolean};
export type ActDef={id:string;en:string;fr:string;icon:string;from:readonly string[];to:string;by:readonly string[];second:boolean;reason:boolean;confirm:boolean};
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
 /** Values by field key (f0, f1, ...). */
 values:Record<string,string>;
 /** A patient reference whose name the engine looks up for the first field. */
 patientRef?:string;
 version?:number;
 by?:string;
 at?:string;
 urgent?:boolean;
 log?:LogLine[];
};
export type Phase="login"|"denied"|"off"|"unavailable";
export type ListResult={ok:true;rows:Row[]}|{ok:false;phase:Phase};
export type ActResult={ok:true}|{ok:false;status:number;error:string};
/** A settings row of type "toggle" that a service stores: read the value in force, write a new version with a reason. */
export type SettingToggle={
 read:(signal?:AbortSignal)=>Promise<{ok:true;on:boolean;version:number;
  /** A change needs another person (a facility setting, default off): the save proposes instead of applying. */
  secondPerson?:boolean;
  /** The open proposal, decided by someone other than its author. */
  pending?:{id:string;on:boolean;reason:string}|null}|{ok:false;status:number;error:string}>;
 write:(on:boolean,version:number,reason:string,key:string)=>Promise<ActResult>;
 decide?:(proposalId:string,approve:boolean)=>Promise<ActResult>;
 /** A plain statement shown under the row (for example what the setting does not do yet). */
 note?:Both;
};
export type Values=Record<string,string>;
export type Env={signal?:AbortSignal};

export type Conn={
 /** Reads the register from its service. Absent: the register is drawn but not connected. */
 list?:(env:Env)=>Promise<ListResult>;
 history?:(row:Row,env:Env)=>Promise<LogLine[]|null>;
 /** Steps the service accepts, by the drawing's step id (a0, a1, ...). A step without an entry is drawn but not connected. */
 acts?:Record<string,(row:Row,values:Values,key:string)=>Promise<ActResult>>;
 create?:(values:Values,key:string)=>Promise<ActResult>;
 /** The create form's fields when a drawn field needs choices read from the service (for example the planned meals of the batches). Same keys
  * and labels as the drawing; only a field's type and choices change, and service-only fields may follow. Absent or null: the drawn fields. */
 createFields?:(env:Env)=>Promise<readonly FieldDef[]|null>;
 /** Fields a service needs that the drawing does not have, added to a step form (for example a governed reason list). Keyed by step id. */
 actFields?:Record<string,readonly FieldDef[]>;
 /** Why the register cannot be read yet. */
 why:Both;
 /** Why the steps that are not connected are not connected. */
 actWhy:Both;
 /** The existing screen where the whole workflow still runs. */
 link?:string;
};
export type Conns=Record<string,Conn>;


