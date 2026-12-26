/**
 * "Release bed" is about the patient shown when the question opened. The board is read again every 30 seconds, also under the open question:
 * when that patient has left and another one lies in the bed by the time of the last press, nothing is sent.
 * assignmentId is one patient's stay in one bed; the service releases that stay and no other.
 */
export type BedStay={bedId:string;assignmentId:string|null;patientId:string|null;encounterId:string|null};
export type AskedRelease={bedId:string;assignmentId:string;patientId:string|null;encounterId:string|null};
/** The stay the question is about; null for an empty bed. */
export function askedRelease(b:BedStay|null|undefined):AskedRelease|null{
 return b?.assignmentId?{bedId:b.bedId,assignmentId:b.assignmentId,patientId:b.patientId,encounterId:b.encounterId}:null;
}
/** True while the bed still holds that very stay. */
export function stillThere(asked:AskedRelease,beds:readonly BedStay[]):boolean{
 const b=beds.find(x=>x.bedId===asked.bedId);
 return !!b&&b.assignmentId===asked.assignmentId&&b.patientId===asked.patientId&&b.encounterId===asked.encounterId;
}
