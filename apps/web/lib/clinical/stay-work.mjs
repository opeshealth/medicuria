/**
 * Work still open when a stay ends, and the decision for each line: cancel or keep. Laboratory, imaging and nursing tasks come from
 * GET orders/stay-work/{patient}/{visit} (medicuria-m05-doctor-desk-v1.json); theatre and blood from their own services.
 * A list that was not read is a gap in words, never an empty list. Nothing is chosen beforehand.
 */
const KINDS={
 lab:{en:"Laboratory",fr:"Laboratoire"},imaging:{en:"Imaging",fr:"Imagerie"},task:{en:"Nursing task",fr:"Tâche infirmière"},
 theatre:{en:"Operation",fr:"Opération"},blood:{en:"Blood request",fr:"Demande de sang"},
};
const STATES={
 RESULT_AWAITED:{en:"result not back yet",fr:"résultat pas encore rendu"},
 RESULT_NOT_READ:{en:"result back, not marked as read",fr:"résultat rendu, pas marqué comme lu"},
 TASK_OPEN:{en:"not done yet",fr:"pas encore faite"},
 PROPOSED:{en:"asked for, no time yet",fr:"demandée, sans horaire"},BOOKED:{en:"booked",fr:"programmée"},PRE_OP_VERIFIED:{en:"ready to start",fr:"prête à commencer"},
 REQUESTED:{en:"waiting for the blood bank",fr:"en attente de la banque de sang"},ACKNOWLEDGED:{en:"seen by the blood bank",fr:"vue par la banque de sang"},
 CROSSMATCHED:{en:"cross-matched",fr:"compatibilité testée"},RESERVED:{en:"blood reserved",fr:"sang réservé"},
};
const PRODUCTS={PACKED_RED_CELLS:{en:"Packed red cells",fr:"Culot globulaire"},WHOLE_BLOOD:{en:"Whole blood",fr:"Sang total"},PLATELETS:{en:"Platelets",fr:"Plaquettes"},PLASMA:{en:"Plasma",fr:"Plasma"}};
/** Blood not yet given out can still be stopped. */
export const BLOOD_OPEN=["REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED"];
const pick=lang=>lang==="fr"?"fr":"en";

/** The clinical answer, or null when it is not for this patient and visit or has another shape. */
export function parseStayWork(body,patient,encounter){
 if(!body||typeof body!=="object"||body.patientId!==patient.toLowerCase()||body.encounterId!==encounter.toLowerCase())return null;
 if(!Array.isArray(body.items)||!Array.isArray(body.unavailable)||typeof body.truncated!=="boolean")return null;
 if(!body.items.every(i=>i&&KINDS[i.kind]&&typeof i.id==="string"&&typeof i.state==="string"&&typeof i.display==="string"&&typeof i.cancellable==="boolean"))return null;
 return {items:body.items,truncated:body.truncated,unavailable:body.unavailable};
}
/** The operations of the patient that have not started; null when the answer has another shape. */
export function theatreLines(body){
 if(!body||!Array.isArray(body.items)||!body.items.every(i=>i&&typeof i.caseId==="string"&&typeof i.state==="string"))return null;
 return body.items.map(i=>({kind:"theatre",id:i.caseId,state:i.state,names:{en:i.procedureEn||i.procedureCode||"",fr:i.procedureFr||i.procedureCode||""},version:i.version,cancellable:true,mayCancel:true,direct:body.mayCancel===true}));
}
export function bloodLines(body){
 if(!Array.isArray(body)||!body.every(i=>i&&typeof i.requestId==="string"&&typeof i.status==="string"))return null;
 return body.filter(i=>BLOOD_OPEN.includes(i.status)).map(i=>({kind:"blood",id:i.requestId,state:i.status,names:{en:(PRODUCTS[i.product]?.en??"")+" × "+i.units,fr:(PRODUCTS[i.product]?.fr??"")+" × "+i.units},version:i.version,cancellable:true,mayCancel:true}));
}
/** One view of the three answers. Each argument is null when it could not be read. none: true only when everything was read in full and nothing is open. */
export function stayWork(clinical,theatre,blood,lang){
 const l=pick(lang),fr=l==="fr",lines=[...(clinical?.items??[]),...(theatre??[]),...(blood??[])].map(i=>({...i,key:i.kind+i.id,
  text:KINDS[i.kind][l]+": "+(i.names?.[l]||i.display||"—")+" · "+(STATES[i.state]?.[l]??(fr?"toujours en cours":"still open"))+(i.thisVisit===false?" · "+(fr?"d’une autre visite":"from another visit"):"")+(i.keptAt?" · "+(fr?"déjà gardé":"already kept"):""),
  // Why "Cancel" is not offered.
  why:i.mayCancel?null:!i.cancellable?(fr?"Le résultat est rendu : il reste à lire.":"The result is back: it still has to be read."):(fr?"Vous n’avez pas le droit de l’annuler. Demandez au service concerné.":"You may not cancel this. Ask the department.")}));
 const unread=k=>KINDS[k][l]+(fr?" : lecture impossible ici. Vérifiez avec le service.":" could not be read here. Check with the department.");
 // "forbidden": the job may not see this kind of work; nothing failed, and trying again never helps.
 const hidden=k=>KINDS[k][l]+(fr?" : votre poste ne voit pas ces demandes. Vérifiez avec le service.":": your job does not see these orders. Check with the department.");
 const gaps=clinical?clinical.unavailable.map(u=>KINDS[u?.kind]?(u.reason==="forbidden"?hidden:unread)(u.kind):(fr?"Une partie du travail en cours n’a pas pu être lue.":"Part of the open work could not be read.")):["lab","imaging","task"].map(unread);
 if(!theatre)gaps.push(unread("theatre"));
 if(!blood)gaps.push(unread("blood"));
 if(clinical?.truncated)gaps.push(fr?"Il y en a d’autres : ouvrez le dossier complet.":"There are more: open the full record.");
 return {lines,gaps,none:!lines.length&&!gaps.length};
}
/** What was decided, in the order of the list; a line nobody decided is left out and stays open. */
export function decided(lines,choice){
 return lines.filter(x=>choice[x.key]==="KEEP"||choice[x.key]==="CANCEL"&&x.mayCancel).map(x=>({kind:x.kind,id:x.id,decision:choice[x.key]}));
}
/** What happened to one line after saving. */
export function outcomeText(outcome,lang){
 const fr=pick(lang)==="fr";
 return {CANCELLED:fr?"annulé":"cancelled",KEPT:fr?"gardé":"kept",ASKED:fr?"annulé, ou le service a été prévenu":"cancelled, or the department was told",
  STAYS_OPEN:fr?"pas annulé : le travail a déjà commencé. Le résultat ira au médecin.":"not cancelled: the work has started. The result will go to the doctor."}[outcome]
  ??(fr?"pas encore fait : appuyez de nouveau sur Enregistrer":"not done yet: press Save again");
}
