// The clinical content a new hospital must approve before allergies, prescriptions, doses and imaging work.
// Types only: the code and the reasons are in first-day-setup.mjs; a change there is made here too.
export type Words={en:string;fr:string};
export type SetupField={name:string;label:Words;hint:Words;value?:string;least?:number;code?:boolean};
export type SetupContext={units:string|null;routes:string|null;rulesKey:string|null};
export type SetupCall={path:string;body:Record<string,unknown>;command:boolean};
export type SetupItem={id:string;group:string;service:"safety"|"policy"|"medication"|"pharmacy"|"imaging"|"lab";kind:string;key?:string;title:Words;stops:Words;proposer:Words;approver:Words;propose:string;approve:string;fields?:SetupField[];/** A list that comes with Medicuria counts while the hospital has none: it is not proposed here. */comesWith?:Words;/** What the reader of a version of the hospital must know. */narrows?:Words};
export type SetupVersion={id:string;state:"inForce"|"waiting"|"past";mine:boolean;by:string|null;content:unknown};
export type FormularyEntry={id:string;productCode:string;productDisplayEn?:string;productDisplayFr?:string;formulation:string;route:string;status:string;version:number};
export const EVIDENCE:string;export const SOURCE:string;export const RULES_KEY:string;
export const GROUPS:{id:string;title:Words}[];
export const ITEMS:SetupItem[];
/** A set-up that has its own page. */
export const LINKS:{id:string;kind?:string;module:string;href:string;title:Words;text:Words;proposer:Words;approver:Words}[];
export function listPath(item:SetupItem):string;
export function versionsOf(item:SetupItem,answer:unknown):SetupVersion[]|null;
export function stateOf(versions:SetupVersion[]):{state:"missing"|"waiting"|"inForce";waiting:SetupVersion[];inForce:SetupVersion|null};
export function settled(item:SetupItem,s:{state:string}|null|undefined):boolean;
export function proposal(item:SetupItem,form:Record<string,string>,ctx:SetupContext):Partial<SetupCall>&{content?:unknown;missing?:string[];waitsFor?:string};
export function decision(item:SetupItem,id:string,approve:boolean,note:string):SetupCall|null;
export function canRefuse(item:SetupItem):boolean;
export function listSystem(systems:{systemUri:string;effectiveVersion:unknown}[],end:string):string|null;
export function withoutControl(entries:FormularyEntry[],controls:{configKey:string;status:string}[]):FormularyEntry[];
export function controlProposal(entry:FormularyEntry,choice:{controlled:boolean;maxQty:string}):SetupCall|null;
