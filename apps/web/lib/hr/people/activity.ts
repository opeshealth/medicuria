/** Words for "Latest activity" (9-hr.html, home()): the record, what was done, when and by whom. The service sends no name of the person concerned and no value. */
export type Activity={id:string;type:string;kind:string|null;reference:string;change:string;at:string;byName:string|null};
type Words=readonly [string,string];
const TYPES:Record<string,Words>={STAFF:["Staff file","Dossier du personnel"],STAFFCHANGE:["Staff change","Changement de situation"],CONTRACT:["Contract","Contrat"],DEPARTMENT:["Department","Service"],
 POSITION:["Position","Poste"],HEADCOUNT_PLAN:["Establishment","Tableau des emplois"],LEAVE:["Leave request","Demande de congé"],LEAVETYPE:["Leave type","Type de congé"],HOLIDAY:["Public holiday","Jour férié"],
 ROSTER:["Roster","Planning"],ROSTERSWAP:["Shift swap","Échange de garde"],SHIFT_TEMPLATE:["Shift","Horaire"],CREDENTIAL:["Licence or diploma","Autorisation ou diplôme"],ACCOUNTLINK:["Sign-in account link","Lien du compte de connexion"],
 ONBOARDING:["Onboarding","Intégration"],STAFF_CARD:["Staff card","Carte du personnel"],STAFF_BADGE:["Badge","Badge"],LEAVING:["Leaving","Départ"]};
const CHANGES:Record<string,Words>={ADDED:["Added","Ajout"],CHANGED:["Changed","Modification"],APPROVED:["Approved","Approbation"],REFUSED:["Refused","Refus"],CANCELLED:["Cancelled","Annulation"]};
/** listName: the drawn name of the list a staff record belongs to; a word that is not known here stays general rather than showing a code. */
export function activityLine(x:Activity,fr:boolean,time:(at:string)=>string,listName:(kind:string)=>string|undefined):{title:string;sub:string}{
 const i=fr?1:0,what=(x.type==="STAFFRECORD"&&x.kind?listName(x.kind):TYPES[x.type]?.[i])??(fr?"Dossier RH":"HR record");
 // A record without a name of its own answers with the first eight signs of its internal number: that says nothing to a person and is left out.
 const ref=/^[0-9a-f]{8}$/i.test(x.reference??"")?"":" "+x.reference;
 return {title:`${what}${ref} · ${(CHANGES[x.change]??CHANGES.CHANGED)[i]}`,sub:`${time(x.at)} · ${x.byName||(fr?"un membre du personnel":"a member of staff")}`};
}
