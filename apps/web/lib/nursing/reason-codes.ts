/**
 * M10 nursing reason pick lists. These are administrative workflow reasons (why a task, handover or plan step was not carried out or was
 * stopped), not clinical content: no diagnosis, dose or threshold is implied. The server still validates every code (^[A-Z][A-Z0-9_]{2,63}$)
 * and records it with the actor; staff never type a code by hand.
 */
export type ReasonContext="task"|"handover"|"plan";
export type ReasonOption={code:string;en:string;fr:string};

const ENTERED_IN_ERROR:ReasonOption={code:"ENTERED_IN_ERROR",en:"Entered in error",fr:"Saisie erronée"};

export const NURSING_REASONS:Record<ReasonContext,readonly ReasonOption[]>={
 task:[
  {code:"PATIENT_DECLINED",en:"Patient declined",fr:"Refus du patient"},
  {code:"PATIENT_OFF_WARD",en:"Patient off the ward",fr:"Patient hors du service"},
  {code:"ORDER_CHANGED",en:"Order or plan changed",fr:"Prescription ou plan modifié"},
  {code:"RESOURCE_UNAVAILABLE",en:"Equipment or supplies unavailable",fr:"Matériel ou fournitures indisponibles"},
  {code:"DUPLICATE_TASK",en:"Duplicate task",fr:"Tâche en double"},
  ENTERED_IN_ERROR,
 ],
 handover:[
  {code:"HANDOVER_INCOMPLETE",en:"Handover incomplete",fr:"Transmission incomplète"},
  {code:"WRONG_RECIPIENT",en:"Wrong receiving nurse",fr:"Mauvais infirmier destinataire"},
  {code:"HANDOVER_SUPERSEDED",en:"Replaced by a newer handover",fr:"Remplacée par une transmission plus récente"},
  ENTERED_IN_ERROR,
 ],
 plan:[
  {code:"GOALS_MET",en:"Goals met",fr:"Objectifs atteints"},
  {code:"PATIENT_DISCHARGED",en:"Patient discharged or transferred",fr:"Patient sorti ou transféré"},
  {code:"PLAN_SUPERSEDED",en:"Replaced by a new plan",fr:"Remplacé par un nouveau plan"},
  {code:"REVISION_INCOMPLETE",en:"Revision incomplete or unclear",fr:"Révision incomplète ou imprécise"},
  ENTERED_IN_ERROR,
 ],
};

/** The label of a reason code in the chosen language; an unknown code (recorded elsewhere) is shown as recorded. */
export function reasonLabel(code:string,lang:"en"|"fr"):string{
 for(const list of Object.values(NURSING_REASONS)){const hit=list.find(r=>r.code===code);if(hit)return lang==="fr"?hit.fr:hit.en;}
 return code;
}
/** True only for a code offered in the given context, so a stale value from another form is never sent. */
export function isNursingReason(context:ReasonContext,code:string):boolean{return NURSING_REASONS[context].some(r=>r.code===code);}
