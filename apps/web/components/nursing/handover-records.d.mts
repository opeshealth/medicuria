type Row=Record<string,unknown>;
export type StayRecords={reason:string|null;allergy:string|null;rounds:Row[]|null;doses:Row[]|null;tasks:Row[]|null};
export function isWrittenNote(note:unknown):boolean;
export function ownTodo(old:unknown):string;
export function handoverRefusal(code:string,lang:string):string;
export function openHandover(list:unknown):Row|null;
export function ownWords(old:unknown):string;
export function fillFromRecords(old:{s?:string;b?:string;a?:string;r?:string},records:StayRecords,lang:string,at:(iso:string)=>string):{s:string;b:string;a:string;td:string;pd:string;unread:string[]};
