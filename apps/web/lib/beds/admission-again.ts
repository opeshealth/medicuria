/**
 * "Request an admission" for a patient whose admission is already requested: what is written now, and what sending again would change.
 * Said before anything is saved, so that nobody replaces the ward, the reason or the doctor without knowing. No React: tested without a browser.
 */
import {resultsDoctor} from "./stay-reason.ts";
type L="en"|"fr";
export type AdmissionNow={/** null: not known, or no ward was asked. */wardId:string|null;ward:string|null;reason:string|null;doctorId:string|null;/** The doctor who gets the results, when the ward named another one beside the visit. */resultsDoctorId?:string;/** Ward and bed when the patient lies in one. */bed:string|null};
/** Reads one address of the bed service. */
export type ReadBeds=(route:string)=>Promise<{ok:true;data:unknown}|{ok:false;status:number}>;
type Row={encounterId?:string;wardAskedId?:string|null;wardAsked?:string|null;reason?:string|null};
type Details={admissionReason?:string|null;responsibleDoctorId?:string|null;visitDoctorId?:string|null};

/** What the hospital has written for this admission; "unread" when a part could not be read: it is never taken for "nothing there". */
export async function admissionNow(read:ReadBeds,encounter:string):Promise<AdmissionNow|"unread">{
 const id=encounter.toLowerCase();
 const [list,stay,place]=await Promise.all([read("admission-requests"),read("stay-details/"+id),read("placement/"+id)]);
 const rows=list.ok?(list.data as {items?:Row[]}|null)?.items:undefined;
 if(!Array.isArray(rows)||(!stay.ok&&stay.status!==404)||(!place.ok&&place.status!==404))return "unread";
 const row=rows.find(x=>x.encounterId?.toLowerCase()===id);
 const known=stay.ok?stay.data as {details?:Details|null;requestedReason?:string|null}|null:null,d=known?.details,results=resultsDoctor(d);
 const at=place.ok?place.data as {ward?:string;bed?:string}|null:null;
 return {wardId:row?.wardAskedId?.toLowerCase()??null,ward:row?.wardAsked??null,reason:d?.admissionReason||row?.reason||known?.requestedReason||null,
  doctorId:d?.responsibleDoctorId?.toLowerCase()??null,bed:at?[at.ward,at.bed].filter(Boolean).join(" · ")||"—":null,...(results?{resultsDoctorId:results.toLowerCase()}:{})};
}

/** The sentences shown before a second request is sent. */
export function admissionAgain(was:AdmissionNow,now:{wardId:string;ward:string;reason:string;doctorId:string},l:L):string{
 const fr=l==="fr",say=(en:string,f:string)=>fr?f:en,q=(s:string)=>fr?"« "+s+" »":"“"+s+"”";
 const out=[was.bed?say("Nothing is sent yet. This patient already has a bed: ","Rien n’est encore envoyé. Ce patient a déjà un lit : ")+was.bed+"."
  :say("Nothing is sent yet. An admission is already requested for this patient.","Rien n’est encore envoyé. Une hospitalisation est déjà demandée pour ce patient.")];
 if(was.wardId!==now.wardId)out.push(was.ward?say("The ward asked changes from ","Le service demandé passe de ")+q(was.ward)+say(" to "," à ")+q(now.ward)+"."
  :say("The ward asked becomes ","Le service demandé devient ")+q(now.ward)+".");
 if((was.reason??"").trim()!==now.reason.trim())out.push(was.reason?say("The reason changes from ","Le motif passe de ")+q(was.reason)+say(" to "," à ")+q(now.reason)+"."
  :say("The reason becomes ","Le motif devient ")+q(now.reason)+".");
 if(was.doctorId)out.push(now.doctorId&&now.doctorId.toLowerCase()!==was.doctorId?say("The responsible doctor is replaced by the one you chose.","Le médecin responsable est remplacé par celui que vous avez choisi.")
  :say("The responsible doctor stays the same.","Le médecin responsable reste le même."));
 if(was.resultsDoctorId&&now.doctorId&&now.doctorId.toLowerCase()!==was.resultsDoctorId)out.push(say("Results go to another doctor now. They will go to the one you chose if your job may assign doctors.","Les résultats vont actuellement à un autre médecin. Ils iront à celui que vous avez choisi si votre poste permet d’affecter les médecins."));
 out.push(say("Press Send request again to do this, or Close to change nothing.","Appuyez de nouveau sur Envoyer pour le faire, ou sur Fermer pour ne rien changer."));
 return out.join(" ");
}
