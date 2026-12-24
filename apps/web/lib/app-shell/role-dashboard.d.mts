// The cards and quick actions of the general role home page.
// Types only: the code and the reasons are in role-dashboard.mjs; a change there is made here too.
export type DashboardCard={id:string;module:string;api:string;target:string;en:string;fr:string;urgent?:boolean;list?:string;today?:boolean;zone?:string};
export function cardUrl(card:DashboardCard,now?:Date,zone?:string|null):string|null;
export function dayIn(zone:string,now?:Date):{start:Date;end:Date}|null;
export function zoneOf(body:unknown):string|null;
export type CardPhase={phase:"ready"|"empty"|"denied"|"login"|"unavailable";count?:number;more?:boolean};
export const DASHBOARD_CARDS:readonly DashboardCard[];
export const MAX_CARDS:number;
export function selectCards(statuses:Record<string,string|undefined>|undefined,workArea?:string):DashboardCard[];
export function countOf(body:unknown,listKey?:string):{count:number;more:boolean}|null;
export function cardPhase(status:number,body:unknown,listKey?:string):CardPhase;
type Text={title:string;alerts:string;service:string;refresh:string;open:string;loading:string;empty:string;denied:string;login:string;unavailable:string;more:string;alert:string;calm:string;none:string;firstPage:string;listsCalm:string;actions:string};
export type RoleAction={target:string;en:string;fr:string;probe?:string};
export const ROLE_ACTIONS:Readonly<Record<string,readonly RoleAction[]>>;
export function roleActions(statuses:Record<string,string|undefined>|undefined,workArea:string|undefined,loaded:Record<string,{phase:string}|undefined>|undefined):RoleAction[];
export const DASHBOARD_TEXT:{en:Text;fr:Text};
