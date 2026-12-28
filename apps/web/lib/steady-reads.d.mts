// Repeats a read that failed for a moment and keeps the last good list on the screen, with its time.
// Types only: the code and the reasons are in steady-reads.mjs; a change there is made here too.
export declare const PAUSES_MS:readonly number[];
export declare const LONGEST_WAIT_MS:number;
export declare const KEEP_LAST_MS:number;
export declare const READS_BACK:"medicuria-reads-back";
export declare const SLOW_MS:number;
export type ReadsState={waiting:number;slow:number;lost:number};
export declare function createSteadyReads(options:{fetch:typeof fetch;origin:string;now?:()=>number;random?:()=>number;sleep?:(ms:number,signal?:AbortSignal|null)=>Promise<void>;later?:(run:()=>Promise<void>,ms:number)=>unknown;online?:()=>boolean;visible?:()=>boolean;onBack?:()=>void;onChange?:(state:ReadsState)=>void;place?:()=>string;slowMs?:number}):{fetch:typeof fetch;state:()=>ReadsState};
export declare function keepLast<T extends {phase:string}>(last:T|undefined,next:T,goodAt:number|undefined,now:number):T&{oldFrom?:number};
export declare function readingNote(lang:"en"|"fr",state:{waiting:number;slow?:number;oldFrom:number|null},time:(at:number)=>string):string|null;
