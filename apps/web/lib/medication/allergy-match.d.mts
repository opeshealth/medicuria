// Words for a medicine that matches a recorded allergy.
// Types only: the code and the reasons are in allergy-match.mjs; a change there is made here too.
export type AllergyMatch={allergyId:string;substance:string;kind:"SAME_NAME"|"SAME_FAMILY";family:string|null};
export const REASON_MAX:number;
export function matchLines(matches:readonly AllergyMatch[]|null|undefined,fr:boolean):string[];
export function notChecked<A extends {allergyId:string;coded?:boolean}>(allergies:readonly A[]|null|undefined,matches:readonly {allergyId:string}[]|null|undefined):A[];
export function notCheckedWords(fr:boolean):string;
export function matchReasonReady(reason:string|null|undefined):boolean;
