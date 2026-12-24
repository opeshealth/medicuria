// Asks for a reason when a restricted record is opened, then reads again.
// Types only: the code and the reasons are in record-reason.mjs; a change there is made here too.
export declare const ASK_HEADER:Readonly<{"X-Record-Reason":"ask"}>;
export declare const QUIET_MS:number;
export declare function reasonPatient(status:number,body:unknown):string|null;
export declare function createReasonReads(options:{fetch:typeof fetch;origin:string;ask:(patient:string)=>Promise<boolean>;place?:()=>string;pressed?:()=>boolean;now?:()=>number;fresh?:()=>AbortSignal;onRecorded?:(gone:boolean)=>void}):{fetch:typeof fetch};
