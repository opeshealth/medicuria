// Runs jobs a few at a time.
// Types only: the code and the reasons are in few-at-once.mjs; a change there is made here too.
export function fewAtOnce(most:number):<T>(job:()=>Promise<T>)=>Promise<T>;
