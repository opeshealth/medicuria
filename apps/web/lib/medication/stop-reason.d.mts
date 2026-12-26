/** Types only: the code is in stop-reason.mjs; a change there is made here too. */
export type StopFinding={code:string;severity:string};
export function stopFindings(detail:unknown):StopFinding[];
export function stopLines(findings:readonly StopFinding[],allergies:readonly string[],fr:boolean,word:(code:string)=>string):string[];
