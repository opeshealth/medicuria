// A write whose answer never came back.
// Types only: the code and the reasons are in lost-reply.mjs; a change there is made here too.
import type {NursingResult} from "./client";
export function lostReply(result:NursingResult):boolean;
export function sendSurely(put:()=>Promise<NursingResult>,options?:{look?:()=>Promise<Record<string,unknown>|null>;pause?:()=>Promise<unknown>}):Promise<NursingResult>;
export function openHandoverLike(rows:unknown,body:Record<string,unknown>):Record<string,unknown>|null;
