/**
 * The change history of the control panel (drawing 23): lines of the activity log that say a setting or a module was changed, in words, with the part of
 * the panel each belongs to. The log keeps who, when and which kind of change; the values before and after and the reason stay with the service that owns
 * the setting. Where such a service lets them be read, detailOf() finds the change behind a line. Pure: no reads.
 */
import {whatOf,type ActivityRow} from "../audit/activity.ts";
import {settingCode} from "../audit/activity-words.ts";
type Lang="en"|"fr";
/** Where a line belongs: a work area of the settings (its module), a section of the panel, or neither when the log does not say. */
export type Subject={module:string|null;section:string|null;name:string};

/** "source|ACTION" (first match) → module (a key, never shown), or @section, or nothing; the name in both languages. */
const SUBJECTS=`
m33[.]signin[|]MODULE_SWITCHED|@modules|Module switched on or off|Module activé ou désactivé
m33[.]signin[|]|m33|Sign-in settings|Paramètres de connexion
m29[.]facility-profile[|]|m29|Hospital profile|Profil de l’hôpital
ops[.]facility-settings[|]||Hospital setting|Paramètre de l’hôpital
m37[.]settings[|]M37_LIMITS|m37|Limits on messages|Limites des messages
m37[.]settings[|]M37_ROLE_ROUTE|m37|Who receives a message|Destinataires des messages
m37[.]settings[|]|m37|Message settings|Paramètres des messages
m23[.]procurement-policy[|]|m21|Number of quotations for a purchase|Nombre de devis pour un achat
m21[.]procurement-codes[|]|m21|Purchase codes|Codes d’achat
m24[.]hr[|]|m24|Human resources setting|Paramètre des ressources humaines
m26[.]nutrition[|]|m26|Meals and diets setting|Paramètre des repas et régimes
m28[.]analytics[|]|m28|Reports and figures setting|Paramètre des rapports et chiffres
m30[.]content[|]|m30|Clinical review settings|Paramètres de la validation clinique
m35[.]integration[|]|m35|Setting of the links with other systems|Paramètre des liens avec d’autres systèmes
m38[.]offline[|]|m38|Offline work setting|Paramètre du travail hors ligne
m39[.]|@system|Settings of the hospital’s devices|Paramètres des appareils de l’hôpital
m40[.]reliability[|]|m40|Server and backup setting|Paramètre du serveur et des sauvegardes
programmes[.]exchange[|]|programmes|Health programmes setting|Paramètre des programmes de santé
m32[.]privacy[|]SET$|m32|Consent settings|Paramètres du consentement
m18[.]portal[|]APPLY$|m18|Patient portal setting|Paramètre du portail patient
m02[.]schedule[|]TIME_ZONE_SET|m02|Time zone of the hospital|Fuseau horaire de l’hôpital
m02[.]schedule[|]RECEPTION_PUBLISH|m02|Reception publishes appointment times|Publication des créneaux par l’accueil
m02[.]schedule[|]DOCTOR_APPOINTMENTS|m02|Doctors manage their appointments|Gestion des rendez-vous par les médecins
[|]SETTINGS_WORKFLOW_RULE|@workflows|Workflow rule|Règle du parcours
[|]SETTINGS_WARD_LIST|m04|Ward list settings|Paramètres de la liste du service
[|]SETTINGS_WARD_OBSERVATION|m04|Ward observation settings|Paramètres de surveillance du service
[|]SETTINGS_WARD_TASK_RULE|m04|Rules of the ward tasks|Règles des tâches du service
[|]SETTINGS_ACUITY_POLICY|m03|Triage priority rules|Règles de priorité du triage
[|]SETTINGS_IDENTITY_PROOF|m01|Identity check settings|Paramètres du contrôle d’identité
[|]SETTINGS_RECEPTION|m01|Reception settings|Paramètres de l’accueil
[|]SETTINGS_ORDER_FLOW|m11|Path of the orders|Circuit des demandes
[|]SETTINGS_ROUND_TIMES|m08|Times of the medicine rounds|Heures des tournées de médicaments
[|]SETTINGS_DEVICE_VERIFICATION|m06|Check of device readings|Vérification des mesures d’appareils
m07[.]safety-command[|]SETTINGS_CHANGE|m06|Clinical safety settings|Paramètres de sécurité clinique
[|]MEDICATION_POLICY|m09|Rules for giving medicines|Règles d’administration des médicaments
[|]MEDICATION_CONFIG|m08|Prescribing rules|Règles de prescription
[|]SAFETY_CONFIG|m07|Allergy check rules|Règles du contrôle des allergies
[|]RESTRICTED_RECORD_SETTINGS|m32|Restricted record settings|Paramètres des dossiers restreints
[|]AUTHORITY_WORK_BY_JOB|m33|Staff work by their job|Exercice selon le poste
m07[.]safety-command[|].*DESK|m05|Doctor’s desk settings|Paramètres du bureau du médecin
m03[.]consultation[|]HOME_SETTINGS|m03|Consultation page settings|Paramètres de la page de consultation
m03[.]consultation[|]DISPLAY_SETTINGS|m03|Waiting room screen settings|Paramètres de l’écran de la salle d’attente
m03[.]consultation[|]ARRIVAL_SETTINGS|m03|Arrival settings|Paramètres des arrivées
m03[.]consultation[|]EMERGENCY_SETTINGS|m03|Emergency department settings|Paramètres des urgences
m10[.]nursing-audit[|]NURSING_INCIDENT|m10|Incident settings|Paramètres des incidents
m10[.]nursing-audit[|]NURSING_MATERNITY|m10|Maternity settings|Paramètres de la maternité
m10[.]nursing-audit[|]NURSING_POLICY|m10|Rules of the nursing tasks|Règles des tâches infirmières
m10[.]nursing-audit[|]|m10|Nursing settings|Paramètres des soins infirmiers
m11[.]lab-command[|]LAB_SETTINGS|m11|Laboratory settings|Paramètres du laboratoire
m11[.]lab-command[|]|m11|Laboratory tests and limits|Analyses et limites du laboratoire
m12[.]imaging[|]|m12|Imaging settings|Paramètres de l’imagerie
ops[.]audit[|]PM_POLICY|m23|Maintenance intervals|Intervalles de maintenance
`.trim().split("\n").map(line=>{const parts=line.split("|"),[fr,en,to]=[parts.pop()!,parts.pop()!,parts.pop()!];return {test:new RegExp(parts.join("|")),to:to.startsWith("@")?to:to.toUpperCase(),en,fr};});
export const codeOf=(action:string)=>action.trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_");

/** What a line of the log is about. An unknown code keeps readable words and the work area of its source. */
export function subjectOf(row:Pick<ActivityRow,"action"|"source">,lang:Lang):Subject{
 const key=row.source.toLowerCase()+"|"+codeOf(row.action),hit=SUBJECTS.find(s=>s.test.test(key));
 if(hit)return {module:hit.to&&!hit.to.startsWith("@")?hit.to:null,section:hit.to.startsWith("@")?hit.to.slice(1):null,name:lang==="fr"?hit.fr:hit.en};
 const own=/^m(\d\d)\./.exec(row.source.toLowerCase());
 return {module:own?"M"+own[1]:null,section:null,name:whatOf(row.action,lang)};
}

export type Step="changed"|"asked"|"approved"|"declined"|"withdrawn"|"retired"|"stopped";
export const STEPS:Record<Step,[string,string]>={changed:["Changed","Modifié"],asked:["Asked for, not in use","Demandé, pas en vigueur"],approved:["Approved","Approuvé"],declined:["Not approved","Non approuvé"],
 withdrawn:["Taken back","Retiré par son auteur"],retired:["No longer used","Plus utilisé"],stopped:["Refused by the system","Refusé par le système"]};
/** What happened to the setting. An attempt the service refused changed nothing, whatever its code says. */
export function stepOf(row:Pick<ActivityRow,"action"|"outcome">):Step{
 // The name of a setting may hold any word ("approval_max_days"), so only what was done is looked at.
 const a=settingCode(row.action)?.done??codeOf(row.action);
 if(row.outcome!=="SUCCESS")return "stopped";
 return /WITHDR/.test(a)?"withdrawn":/REJECT|REFUS|DECLIN/.test(a)?"declined":/APPROV|ACTIVAT/.test(a)?"approved":/PROPOS|REQUEST/.test(a)?"asked":/RETIRE|SUPERSEDE/.test(a)?"retired":"changed";
}

/** A change as its own service tells it, ready to show. test: the "source|ACTION" lines it can stand behind; by: who may be named on that line. */
export type Known={at:string;by:(string|null|undefined)[];test:RegExp;module?:string;name?:string;lines:string[];why:string};
/** A service writes its own row and its log row in one transaction; the two clocks differ by far less than this. */
export const SAME_MS=2000;
/** The change behind a line: the same person at the same moment, the nearest one. Null when no service tells more; it is then said, never guessed. */
export function detailOf(row:Pick<ActivityRow,"action"|"source"|"outcome"|"occurredAt"|"actorRef">,known:readonly Known[]):Known|null{
 if(row.outcome!=="SUCCESS")return null;
 const key=row.source.toLowerCase()+"|"+codeOf(row.action),at=Date.parse(row.occurredAt),who=row.actorRef.toLowerCase();
 let best:Known|null=null,least=SAME_MS+1;
 for(const k of known){
  const far=Math.abs(Date.parse(k.at)-at);
  if(far<least&&k.test.test(key)&&k.by.some(b=>b?.toLowerCase()===who)){best=k;least=far;}
 }
 return best;
}
/** The question for the log: only changes of settings and modules, in these days, by this person. */
export function historyQuery(staff:string,instants:{from:string|null;to:string|null}):Record<string,string>{
 return {settings:"true",...(instants.from?{from:instants.from}:{}),...(instants.to?{to:instants.to}:{}),...(staff?{staff}:{})};
}
