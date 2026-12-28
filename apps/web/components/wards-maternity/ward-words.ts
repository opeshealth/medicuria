/** The words of the states and kinds the ward pages get from their services, in English and French: a code never stands on the screen. */
type Bi=[string,string];
/** A new hospital has no ward yet: what to do and who does it, not "Nobody here". */
export const NO_WARDS={en:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",fr:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits."} as const;
export const ROUND_WORD:Record<string,Bi>={PHYSICIAN_ROUND:["Doctor's round","Visite du médecin"],MULTIDISCIPLINARY:["Round or note","Visite ou note"],SHIFT_SAFETY:["Safety round","Tournée de sécurité"],NURSING_HOURLY:["Nursing round","Tournée infirmière"]};
export const DOSE_WORD:Record<string,Bi>={DUE:["Due","À donner"],CHECKED:["Checked, not given yet","Vérifiée, pas encore donnée"],ADMINISTERED:["Given","Donnée"],HELD:["Held","Suspendue"],REFUSED:["Refused by the patient","Refusée par le patient"],OMITTED:["Not given","Non donnée"],STOPPED:["Stopped","Arrêtée"],REPLACED:["Replaced","Remplacée"]};
export const TASK_WORD:Record<string,Bi>={PLANNED:["To give to a nurse","À confier"],ASSIGNED:["To do","À faire"],ACCEPTED:["Accepted","Acceptée"],IN_PROGRESS:["In progress","En cours"],PERFORMED:["Done, to verify","Faite, à vérifier"],COMPLETED:["Done","Faite"],VERIFIED:["Done and verified","Faite et vérifiée"],NOT_DONE:["Not done","Non faite"],CANCELLED:["Cancelled","Annulée"],OVERDUE:["Late","En retard"]};
export const PLAN_WORD:Record<string,Bi>={DRAFT:["Draft","Brouillon"],ACTIVE:["In force","En vigueur"],REVISED:["Change waiting","Modification en attente"],COMPLETED:["Finished","Terminé"],CANCELLED:["Cancelled","Annulé"]};
export const ORDER_WORD:Record<string,Bi>={DRAFT:["Draft","Brouillon"],REQUESTED:["Asked","Demandé"],ORDERED:["Asked","Demandé"],PLACED:["Asked","Demandé"],PENDING:["Waiting","En attente"],SUBMITTED:["Sent","Envoyé"],ACCEPTED:["Accepted","Accepté"],SCHEDULED:["Planned","Planifié"],COLLECTED:["Sample taken","Prélevé"],RECEIVED:["Received","Reçu"],IN_PROGRESS:["In progress","En cours"],RESULTED:["Result ready","Résultat prêt"],REPORTED:["Result ready","Résultat prêt"],VERIFIED:["Result verified","Résultat validé"],RELEASED:["Result released","Résultat rendu"],COMPLETED:["Finished","Terminé"],ISSUED:["Issued","Délivré"],RESERVED:["Reserved","Réservé"],CROSSMATCHED:["Matched","Compatible"],FULFILLED:["Issued","Délivré"],REJECTED:["Refused","Refusé"],CANCELLED:["Cancelled","Annulé"]};
/** The word of a state; one this page has no word for is shown in small letters, never dropped and never guessed. */
export function word(l:"en"|"fr",words:Record<string,Bi>,code:unknown):string{
 if(typeof code!=="string"||!code)return "—";
 const w=words[code.toUpperCase()];
 return w?w[l==="fr"?1:0]:code.toLowerCase().replace(/_/g," ");
}
