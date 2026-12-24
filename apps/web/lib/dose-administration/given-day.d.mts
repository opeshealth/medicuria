// Which day a dose was given when the nurse types only the time.
// Types only: the code and the reasons are in given-day.mjs; a change there is made here too.
export function givenDay(hhmm:string,due:string|null|undefined,now:number,today:string,dayOf:(value:number)=>string|null,instantAt:(day:string,hhmm:string)=>string|null):string;
