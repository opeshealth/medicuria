/**
 * The vital signs a nurse types at the bedside, as one command for clinical-core (see vital-set.mjs): saved together or not at all. The command is
 * prepared once and kept, so a retry after a lost answer sends it again and no reading is recorded twice.
 */
import {uuidV4} from "../uuid.ts";
import {vitalSetDraft,type VitalSetDraft} from "./vital-set.mjs";
export {sendVitalSet as sendBedsideCapture} from "./vital-set.mjs";
export type VitalEntry=[code:string,value:string,unit:string];
export type BedsideCapture=VitalSetDraft;

export function prepareBedsideCapture(entries:VitalEntry[],revision:number,source:string,boundary:string|null):BedsideCapture{
 return vitalSetDraft({entries:entries.map(([code,value,unit])=>({code,value,unit,categorical:code==="CONSCIOUSNESS_AVPU"})),
  measuredAt:new Date().toISOString(),source,revision,boundary,newId:()=>uuidV4()});
}
