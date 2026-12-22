/** Shapes of the register spec taken from drawing 15-administration-it.html (spec.ts is generated from it). */
export type Bi=readonly [string,string];
export type FieldDef={k:string;en:string;fr:string;type:string;opts:string;req:boolean;money?:boolean};
export type ActDef={id:string;en:string;fr:string;icon:string;from:string[];to:string;by:string[];second:boolean;reason:boolean;confirm?:Bi;fields?:FieldDef[]};
export type ToolDef={id:string;en:string;fr:string;icon:string;fields:FieldDef[]};
export type ScreenDef={key:string;icon:string;n:Bi;sub:Bi;pre:string;start:string;create:{en:string;fr:string;by:string[]}|null;
 f:FieldDef[];acts:ActDef[];show:number;note:Bi|null;tools:ToolDef[]};
export type SettingRow={k:string;type:string;label:Bi;unit?:string|Bi;opts?:[value:string,en:string,fr?:string][];help?:Bi};
export type SettingSection={id:string;icon:string;name:Bi;rows:SettingRow[]};
export type Person={id:string;en:string;fr:string;menu:string[]};
export type Spec={setters:string[];done:string[];st:Record<string,[string,string,string]>;people:Person[];settings:SettingSection[];screens:Record<string,ScreenDef>};
