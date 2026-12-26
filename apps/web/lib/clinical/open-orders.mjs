/**
 * What is still open before a discharge is signed (GET orders/open/{patient}/{visit}, contract medicuria-m05-doctor-desk-v1.json), in words.
 * Information only. An answer that is not for this patient and visit, or that has another shape, counts as not read, never as nothing open.
 */
const KINDS={lab:{en:"Laboratory orders",fr:"Demandes de laboratoire"},imaging:{en:"Imaging orders",fr:"Demandes d’imagerie"},medication:{en:"Medicines",fr:"Médicaments"}};
const STATES={
 RESULT_AWAITED:{en:"result not back yet",fr:"résultat pas encore rendu"},
 RESULT_NOT_READ:{en:"result back, not marked as read",fr:"résultat rendu, pas marqué comme lu"},
 MEDICINE_NOT_SIGNED:{en:"prescription not signed",fr:"ordonnance non signée"},
 MEDICINE_ACTIVE:{en:"medicine still running",fr:"médicament toujours en cours"},
};
export function parseOpenOrders(body,patient,encounter){
 if(!body||typeof body!=="object"||body.patientId!==patient.toLowerCase()||body.encounterId!==encounter.toLowerCase())return null;
 if(!Array.isArray(body.items)||!Array.isArray(body.unavailable)||typeof body.truncated!=="boolean")return null;
 if(!body.items.every(i=>i&&KINDS[i.kind]&&typeof i.orderId==="string"&&typeof i.state==="string"&&typeof i.display==="string"))return null;
 return {items:body.items,truncated:body.truncated,unavailable:body.unavailable};
}
/** lines: what is open. gaps: what was not read. none: true only when every kind was read in full and nothing is open. */
export function openOrderLines(open,lang){
 const l=lang==="fr"?"fr":"en",fr=l==="fr";
 const lines=open.items.map(i=>({key:i.kind+i.orderId,text:(i.display||KINDS[i.kind][l])+" · "+(STATES[i.state]?.[l]??(fr?"toujours ouvert":"still open"))+(i.thisVisit===false?" · "+(fr?"d’une autre visite":"from another visit"):"")}));
 // A list the person's job may not see ("forbidden") is not a failure: trying again never helps, so it says who can look.
 const gaps=open.unavailable.map(u=>(KINDS[u?.kind]?.[l]??(fr?"Certaines demandes":"Some orders"))+(u?.reason==="forbidden"?(fr?" : votre poste ne les voit pas. Vérifiez avec le médecin.":": your job does not see them. Check with the doctor."):fr?" : lecture impossible ici.":" could not be read here."));
 if(open.truncated)gaps.push(fr?"Il y en a d’autres : ouvrez le dossier complet.":"There are more: open the full record.");
 return {lines,gaps,none:!lines.length&&!gaps.length};
}
