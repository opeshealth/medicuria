/** One-use patient/encounter handoff within this page runtime; never URL parameters or persistent browser state. */
export type EncounterContext={patient:string;encounter:string};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
let pending:{value:EncounterContext;expires:number}|null=null;
export function isEncounterNavigation(event:{defaultPrevented:boolean;button:number;ctrlKey:boolean;metaKey:boolean;shiftKey:boolean;altKey:boolean}):boolean{return !event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey;}
export function setEncounterContext(value:EncounterContext,now=Date.now()){pending=UUID.test(value.patient)&&UUID.test(value.encounter)?{value:{patient:value.patient.toLowerCase(),encounter:value.encounter.toLowerCase()},expires:now+120000}:null;}
export function takeEncounterContext(now=Date.now()):EncounterContext|null{const context=pending;pending=null;return context&&context.expires>=now?{...context.value}:null;}
