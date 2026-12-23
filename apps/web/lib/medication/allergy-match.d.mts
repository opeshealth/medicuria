export type AllergyMatch={allergyId:string;substance:string;kind:"SAME_NAME"|"SAME_FAMILY";family:string|null};
export const REASON_MAX:number;
export function matchLines(matches:readonly AllergyMatch[]|null|undefined,fr:boolean):string[];
export function matchReasonReady(reason:string|null|undefined):boolean;
