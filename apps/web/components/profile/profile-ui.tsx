"use client";
/** Words, badges and states shared by the "My profile" pages and the profile that human resources sees. */
import {StateMessage,Badge} from "../dashboards/kit";
import type {Tone} from "../dashboards/kit";
import type {Failure} from "../../lib/hr/client";
import {showTime,facilityToday} from "../../lib/facility-profile";
import styles from "./profile.module.css";

export type Lang="en"|"fr";
export type Contacts={preferredName?:string|null;workPhone?:string|null;personalPhone?:string|null;workEmail?:string|null;personalEmail?:string|null;
 addressLine?:string|null;city?:string|null;region?:string|null;country?:string|null;emergencyName?:string|null;emergencyRelationship?:string|null;
 emergencyPhone?:string|null;languages?:string[];consultationPoints?:string[];version:number};
export type Credential={id:string;kind:string;title:string;number:string|null;issuer:string|null;issuedOn:string|null;expiresOn:string|null;
 documentRef:string|null;status:string;decisionNote?:string|null;version:number};
export type Employment={staffId?:string|null;staffNumber:string;givenName:string;familyName:string;status:string;departmentName?:string;positionTitle?:string;hireDate:string;/** false: not known yet (lib/hr/hire-date.ts) */hireDateKnown?:boolean;terminationDate:string|null};

const en={
 employment:"Employment",changeWorkspace:"Change job or shift",staffNumber:"Staff ID",name:"Name",department:"Department",position:"Position",status:"Employment status",hired:"Hire date",
 changeHr:"To correct these details, contact human resources.",
 oldNumber:"Previous staff number",signin:"Signing in",signinNote:"You sign in with your staff ID and your password or PIN. Changing your PIN needs your password.",changePin:"Change my PIN",
 contacts:"Contacts and address",preferredName:"Preferred name",workPhone:"Work phone",personalPhone:"Personal phone",workEmail:"Work email",personalEmail:"Personal email",
 address:"Address",addressLine:"Street address",city:"City or town",region:"Region",country:"Country",emergency:"Emergency contact",emergencyName:"Contact name",
 relationship:"Relationship",emergencyPhone:"Contact phone",practice:"Languages and practice",languages:"Languages",languagesHint:"Separate with commas. Up to 10.",
 points:"Consultation points",pointsHint:"Rooms or clinics where you consult, separated by commas.",
 credentials:"Licences, registrations, certificates, qualifications and speciality",
 credentialsNote:"A new entry stays pending until a second authorised person verifies it. It never grants a clinical privilege by itself. Photos and document files are not stored: record where the original is filed.",
 addCredential:"Add an entry",kind:"Type",title:"Title",number:"Number",issuer:"Issued by",issuedOn:"Issue date",expiresOn:"Expiry date",documentRef:"Where the original is filed",
 noCredentials:"No entry recorded yet.",expired:"Expired",withdraw:"Withdraw",note:"Reviewer note",
 pay:"Salary and pay account",payNote:"Only you and authorised human resources and payroll staff can see this. Only human resources can change it, with a second person's approval.",
 noContract:"No active contract is recorded.",employer:"Employer",basis:"Pay basis",amount:"Base amount",from:"Effective from",to:"Effective to",account:"Pay account",noAccount:"No approved pay account.",
 save:"Save my details",saving:"Saving…",saved:"Your details were saved.",added:"Entry added. It is pending verification.",
 retry:"Try again",loading:"Loading…",failed:"This could not be loaded. Nothing is shown because the read failed.",
 denied:"Your account does not have access to this.",signIn:"Your session has ended. Sign in again.",notconfigured:"The human resources service is not set up here.",
 required:"Fill in this field.",notRecorded:"Not recorded",
};
const fr:typeof en={
 employment:"Emploi",changeWorkspace:"Changer de poste ou d’équipe",staffNumber:"Matricule",name:"Nom",department:"Service",position:"Poste",status:"Statut d’emploi",hired:"Date d’embauche",
 changeHr:"Pour corriger ces informations, contactez les ressources humaines.",
 oldNumber:"Ancien matricule",signin:"Connexion",signinNote:"Vous vous connectez avec votre matricule et votre mot de passe ou votre code PIN. Changer le code PIN demande votre mot de passe.",changePin:"Changer mon PIN",
 contacts:"Coordonnées et adresse",preferredName:"Nom d’usage",workPhone:"Téléphone professionnel",personalPhone:"Téléphone personnel",workEmail:"Courriel professionnel",personalEmail:"Courriel personnel",
 address:"Adresse",addressLine:"Rue",city:"Ville",region:"Région",country:"Pays",emergency:"Personne à prévenir",emergencyName:"Nom du contact",
 relationship:"Lien",emergencyPhone:"Téléphone du contact",practice:"Langues et pratique",languages:"Langues",languagesHint:"Séparez par des virgules. 10 au maximum.",
 points:"Lieux de consultation",pointsHint:"Salles ou consultations où vous recevez, séparées par des virgules.",
 credentials:"Autorisations d’exercer, inscriptions, certificats, diplômes et spécialité",
 credentialsNote:"Une nouvelle entrée reste en attente jusqu’à sa vérification par une seconde personne autorisée. Elle n’accorde jamais à elle seule un privilège clinique. Les photos et fichiers ne sont pas conservés : indiquez où l’original est classé.",
 addCredential:"Ajouter une entrée",kind:"Type",title:"Intitulé",number:"Numéro",issuer:"Délivré par",issuedOn:"Date de délivrance",expiresOn:"Date d’expiration",documentRef:"Classement de l’original",
 noCredentials:"Aucune entrée enregistrée.",expired:"Expiré",withdraw:"Retirer",note:"Note du vérificateur",
 pay:"Salaire et compte de paie",payNote:"Visible uniquement par vous et le personnel habilité des ressources humaines et de la paie. Seules les ressources humaines peuvent le modifier, avec l’approbation d’une seconde personne.",
 noContract:"Aucun contrat actif enregistré.",employer:"Employeur",basis:"Base de paie",amount:"Montant de base",from:"Effet à partir du",to:"Fin d’effet",account:"Compte de paie",noAccount:"Aucun compte de paie approuvé.",
 save:"Enregistrer mes informations",saving:"Enregistrement…",saved:"Vos informations ont été enregistrées.",added:"Entrée ajoutée, en attente de vérification.",
 retry:"Réessayer",loading:"Chargement…",failed:"Chargement impossible. Rien n’est affiché car la lecture a échoué.",
 denied:"Votre compte n’a pas accès à ceci.",signIn:"Votre session est terminée. Reconnectez-vous.",notconfigured:"Le service des ressources humaines n’est pas configuré ici.",
 required:"Renseignez ce champ.",notRecorded:"Non renseigné",
};
export const COPY={en,fr};

export const KIND_LABEL:Record<string,Record<Lang,string>>={
 LICENCE:{en:"Licence to practise",fr:"Autorisation d’exercer"},REGISTRATION:{en:"Practitioner registration",fr:"Inscription à l’ordre"},
 CERTIFICATE:{en:"Certificate",fr:"Certificat"},QUALIFICATION:{en:"Qualification",fr:"Diplôme"},SPECIALITY:{en:"Speciality",fr:"Spécialité"}};
const STATUS:Record<string,Record<Lang,string>>={
 PENDING:{en:"Pending verification",fr:"En attente de vérification"},VERIFIED:{en:"Verified",fr:"Vérifié"},REJECTED:{en:"Rejected",fr:"Refusé"},
 WITHDRAWN:{en:"Withdrawn",fr:"Retiré"},ONBOARDING:{en:"Onboarding",fr:"En cours d’intégration"},ACTIVE:{en:"Active",fr:"Actif"},
 SUSPENDED:{en:"Suspended",fr:"Suspendu"},TERMINATED:{en:"Ended",fr:"Terminé"},MONTHLY:{en:"Monthly",fr:"Mensuel"},HOURLY:{en:"Hourly",fr:"Horaire"},
 ISSUED:{en:"Issued",fr:"Délivré"},SERVING:{en:"Signed, in force",fr:"Signé, en vigueur"},ACK:{en:"Acknowledged",fr:"Pris en compte"},DONE:{en:"Done",fr:"Effectué"},
 CLEARED:{en:"Cleared",fr:"Soldé"},RECOVERING:{en:"Being recovered",fr:"En recouvrement"},ARCHIVED:{en:"Archived",fr:"Archivé"},SUPERSEDED:{en:"Replaced",fr:"Remplacé"},ENDED:{en:"Ended",fr:"Terminé"},CLOSED:{en:"Closed",fr:"Clôturé"}};
export const label=(value:string,lang:Lang)=>STATUS[value]?.[lang]??value;
const TONE:Record<string,Tone>={PENDING:"warning",VERIFIED:"good",REJECTED:"urgent"};
/** Kinds that rest on a paper somebody can look at; a speciality does not. */
const ON_PAPER=new Set(["LICENCE","REGISTRATION","CERTIFICATE","QUALIFICATION"]);
/** Accepted by Human Resources, but the entry does not name the original that was seen. */
export const noOriginal=(c:{kind:string;status:string;documentRef:string|null})=>c.status==="VERIFIED"&&ON_PAPER.has(c.kind)&&!c.documentRef?.trim();
/** The state of a licence or certificate. "Verified" alone is said only when the entry names the original that was seen. */
export function CredentialBadge({c,lang}:{c:{kind:string;status:string;documentRef:string|null};lang:Lang}){
 return noOriginal(c)
  ?<Badge tone="warning">{lang==="fr"?"Accepté, aucun original enregistré":"Accepted, no original on file"}</Badge>:<StatusBadge status={c.status} lang={lang}/>;
}
export function StatusBadge({status,lang}:{status:string;lang:Lang}){return <Badge tone={TONE[status]??"info"}>{label(status,lang)}</Badge>;}
export const day=(value:string|null|undefined)=>value?showTime(value+"T12:00:00Z",{utc:true}).split(" ")[0]:"—";
export const expired=(c:Credential)=>!!c.expiresOn&&c.expiresOn<facilityToday();

const ERRORS:Record<string,Record<Lang,string>>={
 stale_version:{en:"This changed since you opened it. Reload and try again.",fr:"Ces données ont changé depuis leur ouverture. Rechargez puis réessayez."},
 invalid_profile:{en:"Check the phone numbers, email addresses and text length.",fr:"Vérifiez les téléphones, les courriels et la longueur des textes."},
 invalid_credential:{en:"Check the required fields and dates.",fr:"Vérifiez les champs obligatoires et les dates."},
 invalid_staff:{en:"Enter a valid staff ID.",fr:"Saisissez un matricule valide."},
 duplicate_record:{en:"A request or record already exists.",fr:"Une demande ou un dossier existe déjà."},
 approver_must_be_independent:{en:"Another person must decide this: you cannot decide your own entry.",fr:"Une autre personne doit décider : vous ne pouvez pas statuer sur votre propre entrée."},
 reason_required:{en:"Give a reason when refusing.",fr:"Indiquez un motif en cas de refus."},
 not_found:{en:"No matching record was found.",fr:"Aucun dossier correspondant."},
 invalid_transition:{en:"This can no longer be done: check whether the record is already linked, decided or ended.",fr:"Action impossible : vérifiez si le dossier est déjà associé, traité ou terminé."},
 staff_record_not_linked:{en:"Your account is not linked to a staff record.",fr:"Votre compte n’est associé à aucun dossier du personnel."},
 permission_denied:{en:"Your account does not have permission for this.",fr:"Votre compte n’a pas cette autorisation."},
};
export function errorText(f:Failure,lang:Lang):string{
 if(ERRORS[f.code])return ERRORS[f.code][lang];
 if(f.kind==="unauthorized")return COPY[lang].signIn;
 if(f.kind==="forbidden")return COPY[lang].denied;
 return lang==="fr"?"L’action a échoué. Rien n’a été enregistré ou le résultat est inconnu : rechargez avant de recommencer.":"The action failed or its result is unknown. Reload before trying again.";
}
/** A failed read in words: not allowed, signed out, not set up, or try again. */
export function LoadFailure({failure,lang,onRetry}:{failure:Failure;lang:Lang;onRetry:()=>void}){
 const t=COPY[lang];
 const denied=failure.kind==="forbidden"||failure.code==="permission_denied";
 return <StateMessage kind={denied?"denied":failure.kind==="unauthorized"?"login":"error"}
  message={denied?t.denied:failure.kind==="unauthorized"?t.signIn:failure.kind==="notconfigured"?t.notconfigured:t.failed}
  action={<button type="button" className={styles.secondary} onClick={onRetry}>{t.retry}</button>}/>;
}
export function Facts({rows}:{rows:[string,string|null|undefined][]}){
 return <dl className={styles.facts}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl>;
}
/** A part of the profile no service provides yet: said plainly, never shown as empty or zero. */
export function NotYet({lang,what}:{lang:Lang;what:string}){
 return <StateMessage kind="unavailable" title={lang==="fr"?"Pas encore disponible":"Not available yet"} message={what}/>;
}
