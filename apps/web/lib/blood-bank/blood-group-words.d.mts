// The words for a patient's blood group.
// Types only: the code and the reasons are in blood-group-words.mjs; a change there is made here too.
import type {BloodGroup} from "../consultation/patient-card.mjs";
type Read={phase:"ready";value:BloodGroup}|{phase:string};
export type GroupWords={text:string;warn:boolean};
export function groupWords(read:Read|null|undefined,lang:"en"|"fr"):GroupWords;
export function toldGroupWords(told:string|null|undefined,read:Read|null|undefined,lang:"en"|"fr",empty:string):GroupWords;
export const TOLD_LABEL:readonly [string,string];
