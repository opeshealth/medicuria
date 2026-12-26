// Words and small readings of the setting authority.workByJobAllowed, kept apart from the panel so that they are tested without a browser.
type Lang="en"|"fr";
export type WorkByJob={version:number;workByJobAllowed:boolean;changedBy:string|null;changedAt:string|null;reasonCode?:string|null;
 /** Said by the clinical service about the reader; absent from an older service, which then shows no switch. */
 mayChange?:boolean;mayTurnOn?:boolean;registrationNotVerified:{practitionerId:string;operation:string;acts:string;lastAt:string}[]};
export const WORK_BY_JOB_REASONS=["HOSPITAL_POLICY","SAFETY_REVIEW","CORRECTION"] as const;
const REASON:Record<string,Record<Lang,string>>={
 HOSPITAL_POLICY:{en:"Decision of the hospital",fr:"Décision de l’hôpital"},
 SAFETY_REVIEW:{en:"After a safety review",fr:"À la suite d’une revue de sécurité"},
 CORRECTION:{en:"Correction of a mistake",fr:"Correction d’une erreur"}};
export const reasonWord=(code:string,lang:Lang)=>REASON[code]?.[lang]??(lang==="fr"?"Autre motif":"Another reason");
/** The service counts acts as whole numbers written as text. */
export const actsToCheck=(d:Pick<WorkByJob,"registrationNotVerified">)=>d.registrationNotVerified.reduce((n,u)=>n+(Number(u.acts)||0),0);
export const WORK_BY_JOB_TEXT={
 en:{title:"Work by approved job",loading:"Reading the setting…",failed:"The setting could not be read. Nothing was changed.",denied:"Your job cannot read this setting. The hospital director can see and change it.",
  on:"On",off:"Off",onMeans:"Staff may sign notes, validate results and give medicines by their approved job, even when their professional registration is not recorded yet. Nobody’s licence is checked by this.",
  offMeans:"Only staff with a recorded and checked registration sign notes, validate results and give medicines.",
  never:"Nobody has changed this setting yet.",changed:"Changed by {who}, {when}.",unknown:"a person whose name is not available",reason:"Reason",
  toCheck:"Acts done by job, registration still to be checked",why:"Reason for the change",choose:"Choose a reason",needReason:"Choose a reason first.",
  turnOn:"Turn on",turnOff:"Turn off",cancel:"Cancel",
  confirmOn:"Staff will be able to sign notes, validate results and give medicines by their approved job before their registration is checked. Each act is listed until Human Resources record the registration. Your name and the time are recorded.",
  confirmOff:"From the next act, staff without a checked registration can no longer sign notes, validate results or give medicines. Your name and the time are recorded.",
  stopsTitle:"This stops work at once",stops:"Staff whose registration is not yet recorded and checked in the register can no longer:",
  stopped:["give medicines: no dose can be recorded by them, nor witnessed","sign as doctors: their notes and consultations stay unsigned","validate laboratory results"],
  stopsBefore:"Before you turn it off, ask Human Resources to record and check the registration of the doctors, nurses and laboratory staff on duty.",
  goOn:"Continue",secondTitle:"Are you sure?",secondAsk:"Doses and doctors’ signatures stop now for everybody without a checked registration. Turn it off all the same?",yesOff:"Yes, turn it off",
  savedOn:"The setting is on.",savedOff:"The setting is off.",
  whoMay:"You can see this setting but not change it. It is changed by the hospital director, or by the person in Human Resources who grants clinical privileges."},
 fr:{title:"Exercice selon le poste approuvé",loading:"Lecture du paramètre…",failed:"Le paramètre n’a pas pu être lu. Rien n’a été modifié.",denied:"Votre poste ne peut pas lire ce paramètre. La direction de l’hôpital peut le voir et le modifier.",
  on:"Activé",off:"Désactivé",onMeans:"Le personnel peut signer les notes, valider les résultats et administrer les médicaments selon son poste approuvé, même si son inscription professionnelle n’est pas encore enregistrée. Aucune autorisation d’exercer n’est vérifiée pour autant.",
  offMeans:"Seul le personnel dont l’inscription est enregistrée et vérifiée signe les notes, valide les résultats et administre les médicaments.",
  never:"Personne n’a encore modifié ce paramètre.",changed:"Modifié par {who}, {when}.",unknown:"une personne dont le nom n’est pas disponible",reason:"Motif",
  toCheck:"Actes faits selon le poste, inscription restant à vérifier",why:"Motif de la modification",choose:"Choisir un motif",needReason:"Choisissez d’abord un motif.",
  turnOn:"Activer",turnOff:"Désactiver",cancel:"Annuler",
  confirmOn:"Le personnel pourra signer les notes, valider les résultats et administrer les médicaments selon son poste approuvé avant la vérification de son inscription. Chaque acte est listé jusqu’à ce que les ressources humaines enregistrent l’inscription. Votre nom et l’heure sont enregistrés.",
  confirmOff:"Dès le prochain acte, le personnel sans inscription vérifiée ne pourra plus signer les notes, valider les résultats ni administrer les médicaments. Votre nom et l’heure sont enregistrés.",
  stopsTitle:"Cela arrête le travail aussitôt",stops:"Le personnel dont l’inscription n’est pas encore enregistrée et vérifiée au registre ne pourra plus :",
  stopped:["administrer les médicaments : aucune dose ne peut être enregistrée par lui, ni attestée comme témoin","signer comme médecin : ses notes et consultations restent non signées","valider les résultats de laboratoire"],
  stopsBefore:"Avant de désactiver, demandez aux ressources humaines d’enregistrer et de vérifier l’inscription des médecins, des infirmiers et du personnel de laboratoire en service.",
  goOn:"Continuer",secondTitle:"Êtes-vous sûr ?",secondAsk:"Les doses et les signatures des médecins s’arrêtent maintenant pour toute personne sans inscription vérifiée. Désactiver quand même ?",yesOff:"Oui, désactiver",
  savedOn:"Le paramètre est activé.",savedOff:"Le paramètre est désactivé.",
  whoMay:"Vous pouvez voir ce paramètre mais pas le modifier. Il est modifié par la direction de l’hôpital, ou par la personne des ressources humaines qui accorde les privilèges cliniques."}
} as const;
/** The question before a change, and for turning it off a second one: doses and doctors' signatures stop at once, which one press must never do. */
export function questions(turnsOn:boolean,lang:Lang):{title:string;message:string;confirm:string;tone:"danger"|"primary"}[]{
 const c=WORK_BY_JOB_TEXT[lang];
 return turnsOn?[{title:c.turnOn,message:c.confirmOn,confirm:c.turnOn,tone:"danger"}]
  :[{title:c.turnOff,message:c.confirmOff,confirm:c.goOn,tone:"danger"},{title:c.secondTitle,message:c.secondAsk,confirm:c.yesOff,tone:"danger"}];
}
const REFUSAL:Record<string,Record<Lang,string>>={
 self_grant_refused:{en:"Your own job would gain rights from this setting, so you cannot turn it on. Another person must decide.",fr:"Votre propre poste gagnerait des droits avec ce paramètre : vous ne pouvez pas l’activer. Une autre personne doit décider."},
 permission_denied:{en:"Your job may not change this setting. Nothing was changed.",fr:"Votre poste ne peut pas modifier ce paramètre. Rien n’a été modifié."},
 conflict:{en:"Somebody else changed this setting meanwhile. Their choice is shown now; decide again if needed.",fr:"Une autre personne a modifié ce paramètre entre-temps. Son choix est affiché ; décidez à nouveau si nécessaire."}};
export const refusalWord=(code:string,lang:Lang)=>REFUSAL[code]?.[lang]??(lang==="fr"?"La modification n’a pas pu être confirmée. Réessayez : elle ne sera pas enregistrée deux fois.":"The change could not be confirmed. Try again: it will not be recorded twice.");
