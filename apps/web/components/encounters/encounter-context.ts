/** Patient and encounter chosen on the M04-S01 worklist, handed to the next screen in memory only: never in a URL or browser storage, and read once. */
export type EncounterContext={patient:string;encounter:string};
let pending:EncounterContext|null=null;
export function setEncounterContext(value:EncounterContext){pending=value;}
export function takeEncounterContext():EncounterContext|null{const value=pending;pending=null;return value;}
