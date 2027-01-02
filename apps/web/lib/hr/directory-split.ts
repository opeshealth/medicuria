// Who of the staff directory is offered for new work, and whose name is looked up. No screen code here, so the checks can run it alone.
// Somebody who left the hospital keeps their name on what they wrote (findIn) and is no longer offered for new work (entries).
export type DirectoryEntry={id:string;userRef:string|null;displayName:string;role:string;department:string;/** Work telephone, when the hospital shows it (staff_work_phone_in_directory). */workPhone?:string|null;/** The employment has ended (HR status "Left"). */left?:boolean};
/** Splits the directory's answer: `entries` leaves out who left, `everyone` keeps them; a person who came back (rehire) is in both again. */
export function splitDirectory(items:readonly DirectoryEntry[]):{entries:DirectoryEntry[];everyone:DirectoryEntry[]}{
 return {entries:items.filter(e=>e.left!==true),everyone:[...items]};
}
/** The name lookup over everybody: somebody still at work first, so a second file of the same account that has ended never hides the current one. */
export function findIn(everyone:readonly DirectoryEntry[],ref:string|null|undefined):DirectoryEntry|null{
 if(!ref)return null;
 const hits=everyone.filter(e=>e.userRef===ref||e.id===ref);
 return hits.find(e=>e.left!==true)??hits[0]??null;
}
