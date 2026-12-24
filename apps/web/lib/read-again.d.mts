// Asks once more when a read got no answer. Never for a command.
// Types only: the code and the reasons are in read-again.mjs; a change there is made here too.
export function readTwice<T extends {status:number}>(read:()=>Promise<T>,options?:{wait?:number;stopped?:()=>boolean}):Promise<T>;
