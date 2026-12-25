/**
 * The signed-in person's own recent actions (V614, GET /api/v1/clinical/nursing/my-activity through the nursing BFF): parse and words.
 * The server reads only the caller's own command audit rows; this file holds no rule, only the plain words for each machine operation.
 */
export const OWN_ACTIVITY_URL="/api/nursing/proxy/my-activity";
export type ActivityItem={id:string;at:string;source:string;operation:string;recordType:string|null;recordId:string|null;patientId:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"?v:"";
export function parseOwnActivity(body:unknown):ActivityItem[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&typeof (x as Record<string,unknown>).occurredAt==="string"&&typeof (x as Record<string,unknown>).operation==="string")
  .map(x=>({id:str(x.entryId),at:str(x.occurredAt),source:str(x.source),operation:str(x.operation),recordType:str(x.recordType)||null,
   recordId:UUID.test(str(x.recordId))?str(x.recordId).toLowerCase():null,patientId:UUID.test(str(x.patientId))?str(x.patientId).toLowerCase():null}));
}
const WORDS:Record<string,{en:string;fr:string}>={
 "nursing_task.created":{en:"Task created",fr:"Tâche créée"},
 "nursing_task.assigned":{en:"Task given",fr:"Tâche confiée"},
 "nursing_task.reassigned":{en:"Task passed on",fr:"Tâche transmise"},
 "nursing_task.accepted":{en:"Task accepted",fr:"Tâche acceptée"},
 "nursing_task.performed":{en:"Task done",fr:"Tâche faite"},
 "nursing_task.not_done":{en:"Task not done",fr:"Tâche non faite"},
 "nursing_task.verified":{en:"Task checked",fr:"Tâche vérifiée"},
 "nursing_task.cancelled":{en:"Task cancelled",fr:"Tâche annulée"},
 "nursing_task.commented":{en:"Comment on a task",fr:"Commentaire sur une tâche"},
 "nursing_task.reminder_due":{en:"Task reminder",fr:"Rappel de tâche"},
 "ward.privilege_granted":{en:"Ward right given",fr:"Droit de service accordé"},
 "ward.privilege_revoked":{en:"Ward right withdrawn",fr:"Droit de service retiré"},
 "ward.created":{en:"Ward created",fr:"Service créé"},
 "ward.doctor_round_recorded":{en:"Ward round recorded",fr:"Visite enregistrée"},
 "admission.consent_recorded":{en:"Consent to admission recorded",fr:"Consentement à l'hospitalisation enregistré"},
 "admission.request_recorded":{en:"Admission asked for",fr:"Hospitalisation demandée"},
 "outcome.proposed":{en:"End of stay entered",fr:"Fin de séjour saisie"},
 "outcome.confirmed":{en:"End of stay confirmed",fr:"Fin de séjour confirmée"},
 "outcome.withdrawn":{en:"End of stay withdrawn",fr:"Fin de séjour retirée"},
 "death.confirmation_recorded":{en:"Death confirmed",fr:"Décès constaté"},
 "bed.created":{en:"Bed created",fr:"Lit créé"},
 "bed.assigned":{en:"Patient placed in a bed",fr:"Patient installé dans un lit"},
 "bed.transferred":{en:"Patient moved to another bed",fr:"Patient changé de lit"},
 "bed.released":{en:"Bed freed",fr:"Lit libéré"},
 "bed.in_service":{en:"Bed back in service",fr:"Lit remis en service"},
 "bed.out_of_service":{en:"Bed out of service",fr:"Lit hors service"},
 "diagnosis.recorded":{en:"Diagnosis recorded",fr:"Diagnostic enregistré"},
 "diagnosis.corrected":{en:"Diagnosis corrected",fr:"Diagnostic corrigé"},
 "diagnosis.entered_in_error":{en:"Diagnosis marked as an error",fr:"Diagnostic marqué comme erreur"},
 "medication.draft":{en:"Prescription prepared",fr:"Ordonnance préparée"},
 "medication.revise":{en:"Prescription changed",fr:"Ordonnance modifiée"},
 "medication.assess":{en:"Prescription safety checked",fr:"Sécurité de l'ordonnance vérifiée"},
 "medication.authorize":{en:"Prescription signed",fr:"Ordonnance signée"},
 "medication.reconcile.prepare":{en:"Medicines at home written down",fr:"Traitement habituel noté"},
 "medication.reconcile.decide":{en:"Medicines at home reviewed",fr:"Traitement habituel examiné"},
 "lab.order.request":{en:"Laboratory test requested",fr:"Analyse demandée"},
 "lab.order.cancel":{en:"Laboratory request cancelled",fr:"Demande d'analyse annulée"},
 "lab.report.acknowledge":{en:"Laboratory result reviewed",fr:"Résultat d'analyse examiné"},
 "lab.critical.attempt":{en:"Critical result: call noted",fr:"Résultat critique : appel noté"},
 "lab.critical.acknowledge":{en:"Critical result seen",fr:"Résultat critique vu"},
 "authority.granted":{en:"Professional right given",fr:"Droit professionnel accordé"},
 "authority.revoked":{en:"Professional right withdrawn",fr:"Droit professionnel retiré"},
};
const SOURCE:Record<string,{en:string;fr:string}>={M10:{en:"Nursing",fr:"Soins"},M11:{en:"Laboratory",fr:"Laboratoire"}};
/** Reads that several areas share, by their last words. */
const TAIL:Record<string,{en:string;fr:string}>={
 "read summary":{en:"Summary opened",fr:"Résumé ouvert"},"read witness requests":{en:"Witness requests opened",fr:"Demandes de témoin ouvertes"},
};
/** Plain words for an operation; an unknown one keeps its module and its own words (never an invented meaning). */
export function activityWords(item:Pick<ActivityItem,"source"|"operation">,lang:"en"|"fr"):string{
 const w=WORDS[item.operation];if(w)return w[lang];
 // An area without a name here is left out: a module code says nothing to a nurse.
 const src=SOURCE[item.source]?.[lang]??(/^M\d+$/i.test(item.source)?"":item.source);
 const op=item.operation.replace(/^[a-z0-9]+[._]/,"").replace(/[._:-]+/g," ").trim();
 const said=TAIL[op.toLowerCase()];if(said)return (src?src+" · ":"")+said[lang];
 return (src?src+" · ":"")+(op?op.charAt(0).toUpperCase()+op.slice(1):"—");
}
/** The audit also keeps what a person only looked at ("medication.read.worklist"). That is no news on a home page: those lines are left out there. */
export const isReading=(item:Pick<ActivityItem,"operation">)=>/(^|[._])read([._]|$)/.test(item.operation);
export function startOfToday(now=new Date()):number{return new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();}
/** Distinct patients the caller recorded an action for since the start of today. */
export function patientsActedOnToday(items:ActivityItem[],now=new Date()):number{
 const from=startOfToday(now);return new Set(items.filter(x=>x.patientId&&Date.parse(x.at)>=from).map(x=>x.patientId)).size;
}
