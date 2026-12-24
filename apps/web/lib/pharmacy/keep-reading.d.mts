// Repeats a pharmacy read while the service cannot answer. Never for a command.
// Types only: the code and the reasons are in keep-reading.mjs; a change there is made here too.
export function nextReadDelay(failures:number):number;
export function mayReadAgain(status:number,error:string):boolean;
export function keepReading<X>(read:()=>Promise<X|null>,options:{mayRetry:()=>boolean;onValue:(value:X)=>void;onFailed:()=>void;schedule?:(run:()=>unknown,ms:number)=>ReturnType<typeof setTimeout>;cancel?:(id:ReturnType<typeof setTimeout>)=>void}):()=>void;
