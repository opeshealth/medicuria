// Types only: the code and the reasons are in start-lookup.mjs; a change there is made here too.
import type {OwnConsultation,QueueOutcome} from "./queue-commands.mjs";
export type StartProblem="not-started"|"unknown"|"unread";
export declare function confirmStart<T extends OwnConsultation>(entryId:string,outcome:QueueOutcome,readOwn:()=>Promise<T[]|null>,
 options?:{tries?:number;pauseMs?:number;live?:()=>boolean;wait?:(ms:number)=>Promise<unknown>}):Promise<{kind:"started";ticket:T}|{kind:"not-started"}|{kind:"unknown"}>;
export declare function startWords(kind:StartProblem,lang:"en"|"fr"):string;
