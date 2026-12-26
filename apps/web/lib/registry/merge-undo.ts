/** Which merges of a patient can be undone. The patient search leaves a closed record out, so the undo starts from the record that was kept. */
type Merge={requestId:string;sourcePatientId:string;targetPatientId:string;status:string};
type Unmerge={mergeRequestId:string;status:string};
/** The approved merges in which this record is one of the two and that nobody has undone yet: the newest first. */
export function mergesToUndo<M extends Merge>(patient:string,lineage:{merges:readonly M[];unmerges:readonly Unmerge[]}|null):M[]{
 if(!patient||!lineage)return [];
 const undone=new Set(lineage.unmerges.filter(u=>u.status==="APPROVED").map(u=>u.mergeRequestId));
 return lineage.merges.filter(m=>m.status==="APPROVED"&&!undone.has(m.requestId)&&(m.sourcePatientId===patient||m.targetPatientId===patient)).reverse();
}
/** The closed record that the undo gives back: the one the person chose, or the only one. "" while several are possible and none is chosen. */
export function closedRecord(open:readonly Merge[],chosen:string):string{
 return (open.find(m=>m.requestId===chosen)??(open.length===1?open[0]:null))?.sourcePatientId??"";
}
