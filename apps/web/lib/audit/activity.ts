/**
 * The activity log as a person reads it (GET /api/v1/audit/activity, contract medicuria-m34-audit-v1). The audit service decides which rows a person
 * is given; this file only checks the answer, groups the rows into kinds and gives the words. Pure: no reads.
 */
import {shownPatientNumber} from "../registry/patient-number.mjs";
import {codeOf,speak} from "./activity-words.ts";
export type Lang="en"|"fr";
type Bi=[string,string];
export type ActivityRow={eventId:string;occurredAt:string;actorRef:string;departmentCode:string|null;action:string;outcome:string;subjectRef:string|null;source:string;sourceEventId:string};
export type ActivityPage={items:ActivityRow[];/** null: the whole hospital. */departments:string[]|null;departmentsCurrent:boolean;nextCursor:string|null;truncated:boolean};
export type SourceHealth={source:string;lastEventAt:string|null;waiting:number;blocked:boolean;lastError:string|null;lastPolledAt:string|null;reportedAt:string};

const text=(v:unknown):v is string=>typeof v==="string"&&v.length>0;
const orNull=(v:unknown):string|null=>text(v)?v:null;
/** null when the answer is not a page of the log: it is then said to be unreadable, never shown as an empty log. */
export function parseActivity(body:unknown):ActivityPage|null{
 const b=body as Partial<ActivityPage>|null;
 if(!b||!Array.isArray(b.items)||!(b.departments===null||Array.isArray(b.departments)&&b.departments.every(text)))return null;
 const items:ActivityRow[]=[];
 for(const r of b.items as Partial<ActivityRow>[]){
  if(!r||!text(r.eventId)||!text(r.occurredAt)||Number.isNaN(Date.parse(r.occurredAt))||!text(r.actorRef)||!text(r.action)||!text(r.outcome)||!text(r.source))return null;
  items.push({eventId:r.eventId,occurredAt:r.occurredAt,actorRef:r.actorRef,departmentCode:orNull(r.departmentCode),action:r.action,outcome:r.outcome,subjectRef:orNull(r.subjectRef),source:r.source,sourceEventId:orNull(r.sourceEventId)??""});
 }
 return {items,departments:b.departments,departmentsCurrent:b.departmentsCurrent!==false,nextCursor:orNull(b.nextCursor),truncated:b.truncated===true};
}
export function parseHealth(body:unknown):SourceHealth[]|null{
 if(!Array.isArray(body))return null;
 const out:SourceHealth[]=[];
 for(const s of body as Partial<SourceHealth>[]){
  if(!s||!text(s.source)||!Number.isFinite(s.waiting)||typeof s.blocked!=="boolean")return null;
  out.push({source:s.source,lastEventAt:orNull(s.lastEventAt),waiting:Number(s.waiting),blocked:s.blocked,lastError:orNull(s.lastError),lastPolledAt:orNull(s.lastPolledAt),reportedAt:orNull(s.reportedAt)??""});
 }
 return out;
}

export type Result="done"|"refused"|"failed";
export const RESULTS:Record<Result,Bi>={done:["Done","Fait"],refused:["Refused","Refusé"],failed:["Failed","Échoué"]};
/** The value the service filters by. */
export const OUTCOME:Record<Result,string>={done:"SUCCESS",refused:"DENIED",failed:"ERROR"};
export const resultOf=(outcome:string):Result=>outcome==="SUCCESS"?"done":outcome==="DENIED"?"refused":"failed";

export type Kind="signin"|"record"|"order"|"result"|"medicine"|"money"|"stock"|"staff"|"setting"|"emergency"|"other";
export const KINDS:Record<Kind,Bi>={signin:["Sign-in","Connexions"],record:["Patient record opened","Dossiers de patients ouverts"],order:["Orders","Demandes d’examens"],result:["Results","Résultats"],medicine:["Medicines","Médicaments"],
 money:["Money","Argent"],stock:["Stock","Stock"],staff:["Staff and access","Personnel et accès"],setting:["Settings","Paramètres"],emergency:["Emergency access","Accès d’urgence"],other:["Everything else","Tout le reste"]};
/** Kinds that one source holds entirely: the service filters them itself. */
export const KIND_SOURCE:Partial<Record<Kind,string>>={signin:"m33.signin",emergency:"m33.emergency-access"};
const SETTING_SOURCES=new Set(["m29.facility-profile","m37.settings","ops.facility-settings","m23.procurement-policy","m21.procurement-codes"]);
const RECORD_SOURCES=new Set(["clinical.read","m01.patient-search","m31.former-records","m31.document-reads","m19.bill-reads","m28.statistics-record-read","m05.chart-against-choice"]);
const OPENED=/^(PATIENT|CHART|ENCOUNTER|NOTE|RECORD|TRIAGE|CONSULTATION|ALLERGY|PROBLEM|DOCUMENT)(_[A-Z0-9]+)*_(READ|OPENED|VIEWED)$/;
export function kindOf(row:Pick<ActivityRow,"action"|"source">):Kind{
 const s=row.source.toLowerCase(),a=codeOf(row.action),from=(...m:string[])=>m.some(x=>s.startsWith(x));
 if(s==="m33.signin")return "signin";
 if(s==="m33.emergency-access"||/EMERGENCY_ACCESS|BREAK_GLASS/.test(a))return "emergency";
 if(SETTING_SOURCES.has(s)||/(^|_)(SETTINGS?|CONFIG|CONFIGURE)(_|$)/.test(a))return "setting";
 if(RECORD_SOURCES.has(s))return "record";
 if(from("m24.","m33."))return "staff";
 if(from("m19.","m20."))return "money";
 if(from("m21.","m22.")||/(^|_)(STOCK|GOODS|REORDER|RESTOCK)(_|$)/.test(a))return "stock";
 if(from("m13.")||/(^|_)(MEDICATION|MEDICINE|PRESCRIPTION|PRESCRIBE|DOSE|DISPENSE|RX)(_|$)/.test(a))return "medicine";
 if(from("m11.","m12.")||/(^|_)(LAB|IMAGING)(_|$)/.test(a)){
  if(/RESULT|REPORT|CRITICAL|VERIF|ADDENDUM|FINDING/.test(a))return "result";
  if(/ORDER|REQUEST/.test(a))return "order";
 }
 if(/(^|_)(PAYMENT|INVOICE|REFUND|BILL|CLAIM|CASH)(_|$)/.test(a))return "money";
 if(/(^|_)ORDERS?(_|$)/.test(a)||s==="m15.blood-requests")return "order";
 if(OPENED.test(a))return "record";
 return "other";
}
export const whatOf=(action:string,lang:Lang):string=>speak(action,lang).text;

/** Not people: the two names the sign-in service writes when no member of staff is behind an attempt. */
const NOBODY="4d333300-0000-4000-8000-000000000001",SIGNIN_SERVICE="4d333300-0000-4000-8000-000000000002";
export function specialActor(ref:string,lang:Lang):string|null{
 const i=lang==="fr"?1:0;
 return ref===NOBODY?["Unknown staff ID","Matricule inconnu"][i]:ref===SIGNIN_SERVICE?["The sign-in service","Le service de connexion"][i]:null;
}
/** In the sign-in, access and account records the person concerned is a member of staff, elsewhere a patient. */
export const subjectIsStaff=(source:string):boolean=>/^m(33|24)\./.test(source);
/** The patient concerned: the hospital patient number, or a dash when it is not known to this person. Never a Health ID. */
export const recordNumber=(ref:string):string=>shownPatientNumber(ref);

export type Asked={from:string;to:string;staff:string;patient:string;department:string;kind:""|Kind;result:""|Result};
/** The part of a question the service answers. A kind no single source holds is left to matches(). instants are the bounds in the hospital's time zone. */
export function serviceQuery(f:Asked,instants:{from:string|null;to:string|null}):Record<string,string>{
 const q:Record<string,string>={};
 if(instants.from)q.from=instants.from;if(instants.to)q.to=instants.to;
 if(f.staff)q.staff=f.staff;if(f.patient)q.patient=f.patient;if(f.department)q.department=f.department;
 if(f.result)q.outcome=OUTCOME[f.result];
 const source=f.kind&&KIND_SOURCE[f.kind];if(source)q.source=source;
 return q;
}
/** True while the service cannot narrow the log to this kind itself. */
export const sortedHere=(kind:""|Kind):boolean=>!!kind&&!KIND_SOURCE[kind];
export const plain=(v:string):string=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** Every word looked for is somewhere in the line. */
export function matches(row:ActivityRow,kind:""|Kind,words:string,line:string):boolean{
 if(sortedHere(kind)&&kindOf(row)!==kind)return false;
 const have=plain(line);return plain(words).split(/\s+/).filter(Boolean).every(w=>have.includes(w));
}
/** The day after a YYYY-MM-DD day: the service's end is not included. */
export const dayAfter=(day:string):string=>new Date(Date.parse(day+"T00:00:00Z")+86_400_000).toISOString().slice(0,10);
export const daysBefore=(day:string,n:number):string=>new Date(Date.parse(day+"T00:00:00Z")-n*86_400_000).toISOString().slice(0,10);

const SOURCES:Record<string,Bi>=Object.fromEntries(`
m28.analytics|Reports and figures|Rapports et chiffres;m39.fleet|Devices of the hospital|Appareils de l’hôpital;m30.content|Clinical content|Contenu clinique;m24.hr|Human resources|Ressources humaines;m35.integration|Links with other systems|Liens avec d’autres systèmes;m26.nutrition|Meals and diets|Repas et régimes
m38.offline|Offline work|Travail hors ligne;programmes.exchange|Health programmes|Programmes de santé;ops.audit|Stores, purchasing and support services|Magasins, achats et services de soutien;m27.mortuary|Mortuary|Morgue;m23.procurement-policy|Equipment purchase rules|Règles d’achat des équipements;m29.facility-profile|Hospital profile|Profil de l’hôpital
m37.settings|Message settings|Paramètres des messages;ops.facility-settings|Hospital settings|Paramètres de l’hôpital;m31.signing|Signing of documents|Signature des documents;m21.procurement-codes|Purchase codes|Codes d’achat;m31.document-store|Documents|Documents;m13.pharmacy|Pharmacy|Pharmacie;m14.surgery|Operating theatre|Bloc opératoire
m15.blood|Blood bank|Banque de sang;m19.billing|Billing and cashier|Facturation et caisse;m36.devices|Connected devices|Appareils connectés;ops.governance|Governance|Gouvernance;m20.insurance|Insurance|Assurance;m17.specialty|Specialty clinics|Consultations spécialisées;m18.portal|Patient portal|Portail patient;m32.privacy|Privacy|Confidentialité
m16.referral|Referrals|Références;m40.reliability|Backup and recovery|Sauvegarde et reprise;m02.schedule|Appointments|Rendez-vous;clinical.read|Patient records opened|Dossiers de patients ouverts;m01.registration|Patient registration|Enregistrement des patients;m01.patient-search|Patient searches|Recherches de patients;m01.registration-review|Registration reviews|Vérification des enregistrements
m11.lab-command|Laboratory|Laboratoire;m10.nursing-audit|Nursing|Soins infirmiers;m07.safety-command|Clinical safety|Sécurité clinique;m03.consultation|Consultations|Consultations;m28.statistics-record-read|Records behind the figures|Dossiers derrière les chiffres;m03.triage|Triage|Triage;m05.chart|Patient record|Dossier du patient;m12.imaging|Imaging|Imagerie
m01.identity|Patient identity|Identité des patients;m01.attributes|Patient details|Informations des patients;m18.care-team-choice|Patients’ choice of who may open the record|Choix des patients sur l’accès au dossier;m05.chart-against-choice|Records opened against the patient’s choice|Dossiers ouverts contre le choix du patient;m15.blood-requests|Blood requests|Demandes de sang;m15.blood-donors|Blood donors|Donneurs de sang
m15.blood-emergency-release|Emergency release of blood|Délivrance de sang en urgence;m27.mortuary-register|Mortuary register|Registre de la morgue;m29.casualties|Mass casualties|Afflux de victimes;m19.discharge-releases|Discharges with an unpaid balance|Sorties avec un solde impayé;m31.prints|Printed papers|Papiers imprimés;m31.document-prints|Printed documents|Documents imprimés
m31.document-reads|Stored files opened|Fichiers conservés ouverts;m19.bill-reads|Bills opened|Factures ouvertes;m31.former-records|Former paper records|Anciens dossiers papier;m33.register-steps|Administration steps|Étapes administratives;m31.record-corrections|Corrections of administrative records|Corrections des dossiers administratifs;m37.portal-sms-choice|Patients’ choice for text messages|Choix des patients pour les SMS;m33.signin|Sign-in|Connexion
m33.emergency-access|Emergency access|Accès d’urgence;m33.grants|Access rights|Droits d’accès;m33.accounts|Staff accounts|Comptes du personnel;m34.audit|This activity log|Ce journal d’activité
`.trim().split(/[\n;]/).map(x=>{const [k,en,fr]=x.split("|");return [k,[en,fr] as Bi];}));
/** Where a line comes from, in words. A source without a name yet is shown readable. */
export function sourceWords(source:string,lang:Lang):string{
 const s=SOURCES[source];return s?s[lang==="fr"?1:0]:whatOf(source.replace(/^m\d\d\./,""),lang);
}
