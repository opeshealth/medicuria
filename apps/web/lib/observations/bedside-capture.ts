/**
 * Turns the vital signs a nurse types at the bedside into commands for clinical-core and sends them one after another.
 * Each reading is recorded, linked to its source and put up for verification, in that order. The list is prepared once and kept, so a
 * retry after a lost answer sends the same commands and no reading is recorded twice.
 */
import {uuidV4} from "../uuid.ts";
export type VitalEntry=[code:string,value:string,unit:string];
type Command={operation:string;inputs:Record<string,string>;expectedRevision:number;commandId:string};
export type BedsideCapture={commands:Command[];next:number;boundary:string|null};

/**
 * Turns the vital signs of one round into commands: record, name the source, ask for verification. The revisions count up from the one
 * shown, and the command numbers are made once, so that a retry sends the same commands.
 */
export function prepareBedsideCapture(entries:VitalEntry[],revision:number,source:string,boundary:string|null):BedsideCapture{
 const commands:Command[]=[];
 const measuredAt=new Date().toISOString();
 function add(operation:string,inputs:Record<string,string>){
  commands.push({operation,inputs,commandId:uuidV4(),expectedRevision:revision+commands.length});
 }
 for(const [code,value,unit] of entries){
  const observationId=uuidV4();
  add(code==="CONSCIOUSNESS_AVPU"?"observation.capture_categorical":"observation.capture_numeric",{observationId,code,value,unit,measuredAt});
  add("observation.attach_source",{observationId,source});
  add("observation.request_verification",{observationId});
 }
 return {commands,next:0,boundary};
}

/** A missing acknowledgement can replay exactly the same command with its original revision. */
export async function sendBedsideCapture(draft:BedsideCapture,send:(cmd:Command)=>Promise<Response>,current:()=>boolean){
 while(draft.next<draft.commands.length&&current()){
  const cmd=draft.commands[draft.next];
  const response=await send(cmd);
  if(!current())return "interrupted";
  if(!response.ok)return response.status;
  const ack=await response.json();
  if(ack.revision!==cmd.expectedRevision+1)return "uncertain";
  draft.next++;
 }
 return draft.next===draft.commands.length?"complete":"interrupted";
}
