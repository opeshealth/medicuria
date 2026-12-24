// Turns what is typed at the laboratory bench into the form the service keeps. An unclear number is refused.
// Types only: the code and the reasons are in specimen-input.mjs; a change there is made here too.
export function asKeptCode(typed:unknown):string;
export const CONTAINERS:[string,string][];
export function readNumber(typed:unknown):{ok:true;value:string}|{ok:false;why:"ambiguous"|"number"};
export function keptUnit(typed:unknown):string;
