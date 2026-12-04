export type DashboardCard={id:string;module:string;api:string;target:string;en:string;fr:string;urgent?:boolean;list?:string};
export type CardPhase={phase:"ready"|"empty"|"denied"|"login"|"unavailable";count?:number;more?:boolean};
export const DASHBOARD_CARDS:readonly DashboardCard[];
export const MAX_CARDS:number;
export function selectCards(statuses:Record<string,string|undefined>|undefined,workArea?:string):DashboardCard[];
export function countOf(body:unknown,listKey?:string):{count:number;more:boolean}|null;
export function cardPhase(status:number,body:unknown,listKey?:string):CardPhase;
type Text={title:string;refresh:string;open:string;loading:string;empty:string;denied:string;login:string;unavailable:string;more:string;alert:string;none:string;firstPage:string};
export const DASHBOARD_TEXT:{en:Text;fr:Text};
