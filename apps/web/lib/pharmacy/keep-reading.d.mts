export function nextReadDelay(failures:number):number;
export function mayReadAgain(status:number,error:string):boolean;
export function keepReading<X>(read:()=>Promise<X|null>,options:{mayRetry:()=>boolean;onValue:(value:X)=>void;onFailed:()=>void;schedule?:(run:()=>unknown,ms:number)=>ReturnType<typeof setTimeout>;cancel?:(id:ReturnType<typeof setTimeout>)=>void}):()=>void;
