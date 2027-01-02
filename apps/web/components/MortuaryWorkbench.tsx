"use client";
/**
 * Mortuary screens M27-S01 to S05, for the mortuary staff (drawings 16 and 17). Goes through /api/operations/proxy; the mortuary service decides
 * every step, and a release needs its checks and an authorisation first.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {stayOpen} from "../lib/ui/forget-on-new-person";
import "./drawn/Dw16";
import "./drawn/Dw17";
import {uuidV4} from "../lib/uuid";
import {answerCode} from "../lib/answer-lost";
import {answerLostText,stateLabel} from "../lib/clinical/server-message";
import {RecordLink} from "./record-detail/RecordDetail";
import {recordPath} from "./record-detail/detail-routes.mjs";
import {screenPath} from "../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "./evidence/EvidencePanel";

import {showTime,useFacilityProfile} from "../lib/facility-profile";
import {ModuleSettingsPanel} from "./settings/ModuleSettingsPanel";
import {useCallback,useEffect,useMemo,useState} from "react";
import {useAutoRefresh} from "../lib/app-shell/auto-refresh";
import Link from "next/link";
import {CATALOGUE_REGISTER,DrawnOrClassic} from "./drawn-support/register/DrawnOrClassic";
import {workspaceNavigationIntent} from "../lib/app-shell/navigation-intent";
import {OutsideShell} from "./app-shell/ShellControls";
import {RefusalState} from "./app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "./app-shell/ListRead";
import styles from "../app/workforce/mortuary/mortuary.module.css";
import {ArrowRightLeft,Check,ClipboardPlus,PackageCheck,Printer,RefreshCw,ShieldCheck,UserCheck,type LucideIcon} from "lucide-react";
import {Field as FormField,FormActions,FormError,FormSection,RequiredNote} from "./dashboards/kit";
import {usePatientNames} from "../lib/app-shell/patient-names";
import {useStaffDirectory} from "../lib/hr/staff-directory";
import {colleague,useStaffNames} from "./notes/use-staff-names";
import actions from "./shared-pickers/actions.module.css";
import {PrintMark} from "./print-marks/PrintMark";
import {PagePaper} from "./print/PagePaper";
import {printDocument} from "./print/PrintPreview";
import type {PrintDoc} from "./print/print-doc";
import {OpsLangSwitch,useOpsLang} from "./OpsLang";
import {hasKey,lookup} from "../lib/ops-lang/i18n";
import mortuaryCatalog from "../lib/mortuary-screen-catalog.json";

type CaseView={
 caseId:string;decedentRef:string;originatingUnitRef:string;belongingsSealRef:string;
 intakeReceivingStaff:string;state:string;version:number;
 currentStorage:string|null;receivedAt:string;releasedAt:string|null
};
type Custody={version:number;eventType:string;fromStorage:string|null;toStorage:string|null;
 actorId:string;receivingStaffId:string|null;evidenceRef:string;occurredAt:string;
 sealRef:string|null;conditionCode:string|null;witnessStaffId:string|null;belongingsRef:string|null};
type Approval={stage:string;actorId:string;caseVersion:number;createdAt:string};
type Audit={version:number;action:string;fromState:string|null;toState:string;actorId:string;occurredAt:string};
type Hold={holdId:string;authorityRef:string;reasonCode:string;active:boolean;
 orderedAt:string;rescindedAt:string|null};
type Summary={generatedAt:string;totalCases:number;byState:Record<string,number>;occupiedBays:number;
 awaitingReleaseAuthorization:number;activeLegalHolds:number;oldestUnreleasedReceivedAt:string|null};
type ReleaseRecord={printId:string;documentStatus:string;watermark:string;issuable:boolean;blockers:string[];
 signatureStatus:string;caseId:string;state:string;version:number;receivedAt:string;releasedAt:string|null;
 custody:Custody[];approvals:Approval[];activeLegalHolds:number;contentSha256:string;generatedAt:string};
type Receiver={staffId:string;shiftUntil:string};
type EvidenceOption={forAction:string;proofKind:string;externalRef:string;authorityIssuer:string;validUntil:string;
 storageCode:string|null;receivingStaffId:string|null;witnessStaffId:string|null;recipientRef:string|null};
type MortalityReference={decedentRef:string;caseId:string;state:string;version:number;receivedAt:string;releasedAt:string|null;
 deathProofCurrent:boolean;identityProofCurrent:boolean};
type Candidate={decedentRef:string;currentProofs:number};
type Pick<T>={rows:T[]|null;failure:ReadFailure|null};
type Screen="M27-S01"|"M27-S02"|"M27-S03"|"M27-S04"|"M27-S05";
type Action="IDENTIFY"|"STORE"|"TRANSFER"|"REVIEW_RELEASE"|"AUTHORIZE_RELEASE"|"HANDOVER";
type FieldKey="evidenceRef"|"storageCode"|"receivingStaffId"|"recipientRef"|"authorityRef"
 |"sealRef"|"conditionCode"|"witnessStaffId"|"belongingsReleaseRef";
type Field={key:FieldKey;label:string;labelFr:string;hint:string;hintFr:string};
type State="loading"|"authorized"|"signin"|"forbidden"|"unavailable";
const taskLabelsFr:Record<Screen,string>={
 "M27-S01":"Ouvrir le dossier de garde",
 "M27-S02":"Enregistrer l’admission",
 "M27-S03":"Enregistrer le transfert de garde",
 "M27-S04":"Autoriser la remise",
 "M27-S05":"Confirmer la remise"
};
// The work waiting on each task screen, by case state. The register shows every case.
const pendingStates:Record<Screen,string[]|null>={
 "M27-S01":null,"M27-S02":["RECEIVED"],"M27-S03":["IDENTIFIED","STORED"],
 "M27-S04":["STORED","RELEASE_REVIEWED"],"M27-S05":["RELEASE_AUTHORIZED"]
};
/** The independently issued proof each reference field names, by step. The officer picks the issued evidence instead of retyping it. */
const EVIDENCE_FOR:Record<string,{kind:string;forAction?:string}>={
 "RECEIVE|intakeRef":{kind:"IDENTITY_ATTESTED"},"RECEIVE|deathRef":{kind:"DEATH_CONFIRMED"},"RECEIVE|authorizationRef":{kind:"INTAKE_AUTHORIZED"},
 "RECEIVE|belongingsSealRef":{kind:"BELONGINGS_SEALED"},"IDENTIFY|evidenceRef":{kind:"IDENTITY_VERIFIED"},"STORE|evidenceRef":{kind:"STORAGE_SAFE"},
 "TRANSFER|evidenceRef":{kind:"CUSTODY_ACCEPTED"},"REVIEW_RELEASE|authorityRef":{kind:"LEGAL_RELEASE"},"REVIEW_RELEASE|recipientRef":{kind:"RECIPIENT_VERIFIED"},
 "AUTHORIZE_RELEASE|authorityRef":{kind:"RELEASE_AUTHORIZATION"},"AUTHORIZE_RELEASE|recipientRef":{kind:"RECIPIENT_VERIFIED"},
 "HANDOVER|authorityRef":{kind:"RELEASE_AUTHORIZATION",forAction:"AUTHORIZE_RELEASE"},"HANDOVER|recipientRef":{kind:"RECIPIENT_VERIFIED"},
 "HANDOVER|evidenceRef":{kind:"HANDOVER_RECEIPT"},"HANDOVER|belongingsReleaseRef":{kind:"BELONGINGS_RELEASED"}
};
const actionIcons:Record<Action,LucideIcon>={IDENTIFY:UserCheck,STORE:PackageCheck,TRANSFER:ArrowRightLeft,REVIEW_RELEASE:ShieldCheck,AUTHORIZE_RELEASE:Check,HANDOVER:Check};
const intakeKeys=["decedentRef","receivingStaffId","intakeRef","deathRef","authorizationRef","originatingUnitRef","belongingsSealRef"];
const apiPrefix="/api/operations/proxy/M27/";
const emailLessCode=/^[A-Za-z0-9_.:/-]{1,160}$/;
const uuid=/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
const fields:Record<Action,Field[]>={
 IDENTIFY:[{key:"evidenceRef",label:"Independent identity verification reference",
  labelFr:"Référence de vérification d'identité",hint:"Must be issued by a trusted identity authority",
  hintFr:"Doit être délivrée par une autorité d'identité reconnue"}],
 STORE:[
  {key:"storageCode",label:"Secure storage code",labelFr:"Emplacement sécurisé",hint:"Validated mortuary bay",hintFr:"Emplacement mortuaire validé"},
  {key:"receivingStaffId",label:"Receiving staff ID",labelFr:"Identifiant de l'agent réceptionnaire",hint:"Staff must have an active custody shift",hintFr:"L'agent doit avoir une garde en cours"},
  {key:"sealRef",label:"Tamper-evident custody seal reference",labelFr:"Référence du scellé de garde",hint:"Verified sealed inventory",hintFr:"Inventaire scellé vérifié"},
  {key:"conditionCode",label:"Recorded custody condition code",labelFr:"Code d'état à la réception",hint:"Authorized controlled code, no free-text narrative",hintFr:"Code contrôlé autorisé, sans texte libre"},
  {key:"evidenceRef",label:"Storage safety evidence reference",labelFr:"Preuve de conformité du stockage",hint:"Independently certified storage record",hintFr:"Relevé de stockage certifié de façon indépendante"}],
 TRANSFER:[
  {key:"storageCode",label:"New storage location",labelFr:"Nouvel emplacement",hint:"Different from current location",hintFr:"Différent de l'emplacement actuel"},
  {key:"receivingStaffId",label:"Receiving staff ID",labelFr:"Identifiant de l'agent réceptionnaire",hint:"Must be a different active employee",hintFr:"Doit être un autre agent en service"},
  {key:"sealRef",label:"New custody seal reference",labelFr:"Nouveau scellé de garde",hint:"Tamper-evident documented seal",hintFr:"Scellé inviolable documenté"},
  {key:"conditionCode",label:"Received condition code",labelFr:"Code de l'état reçu",hint:"Explicit controlled value",hintFr:"Valeur contrôlée explicite"},
  {key:"evidenceRef",label:"Independent custody acceptance",labelFr:"Attestation indépendante de transfert",hint:"Externally verified signed custody evidence",hintFr:"Preuve de garde signée et vérifiée par un tiers"}],
 REVIEW_RELEASE:[
  {key:"authorityRef",label:"Legal release authority reference",labelFr:"Référence de l'autorité légale",hint:"Independently signed release eligibility",hintFr:"Admissibilité à la remise signée de façon indépendante"},
  {key:"recipientRef",label:"Verified recipient reference",labelFr:"Référence du destinataire vérifié",hint:"Recipient identity authority evidence",hintFr:"Preuve d'identité du destinataire délivrée par une autorité"}],
 AUTHORIZE_RELEASE:[
  {key:"authorityRef",label:"Previously reviewed legal authority",labelFr:"Autorité légale déjà examinée",hint:"Must match independent release review",hintFr:"Doit correspondre à l'examen indépendant de la remise"},
  {key:"recipientRef",label:"Previously verified recipient",labelFr:"Destinataire préalablement vérifié",hint:"Must match review and be freshly reverified",hintFr:"Doit correspondre à l'examen et être revérifié"}],
 HANDOVER:[
  {key:"authorityRef",label:"Approved release authority",labelFr:"Autorité de remise approuvée",hint:"Must match both reviewers",hintFr:"Doit correspondre aux deux examens"},
  {key:"recipientRef",label:"Verified handover recipient",labelFr:"Destinataire vérifié",hint:"Fresh identity verification required",hintFr:"Nouvelle vérification d'identité requise"},
  {key:"witnessStaffId",label:"Independent witness staff ID",labelFr:"Identifiant du témoin indépendant",hint:"Currently authorized receiving officer, separate from all release actors",hintFr:"Agent réceptionnaire habilité, distinct de tous les acteurs de la remise"},
  {key:"belongingsReleaseRef",label:"Verified belongings return receipt",labelFr:"Récépissé de remise des effets",hint:"Independently attested belongings release",hintFr:"Remise des effets attestée de façon indépendante"},
  {key:"evidenceRef",label:"Signed handover receipt reference",labelFr:"Référence du récépissé signé",hint:"Externally verified handover acknowledgement",hintFr:"Accusé de remise vérifié par un tiers"}]
};
// Display names only: the action codes sent to the server are unchanged.
const actionTitles:Record<Action,{en:string;fr:string}>={
 IDENTIFY:{en:"Confirm identity",fr:"Confirmer l'identité"},
 STORE:{en:"Record storage",fr:"Enregistrer la mise en conservation"},
 TRANSFER:{en:"Record custody transfer",fr:"Enregistrer le transfert de garde"},
 REVIEW_RELEASE:{en:"Record release review",fr:"Enregistrer l'examen de la remise"},
 AUTHORIZE_RELEASE:{en:"Authorize release",fr:"Autoriser la remise"},
 HANDOVER:{en:"Confirm handover",fr:"Confirmer la remise"}
};
// Field names used in validation messages (intake fields and action fields).
const fieldNames:Record<string,{en:string;fr:string}>={
 decedentRef:{en:"Decedent ID",fr:"Identifiant du défunt"},
 intakeRef:{en:"Intake attestation reference",fr:"Attestation d'admission"},
 deathRef:{en:"Death record reference",fr:"Référence de l'acte de décès"},
 originatingUnitRef:{en:"Originating clinical unit",fr:"Service d'origine"},
 authorizationRef:{en:"Intake authorization document",fr:"Document autorisant l'admission"},
 belongingsSealRef:{en:"Sealed belongings reference",fr:"Référence des effets personnels scellés"},
 receivingStaffId:{en:"Receiving staff ID",fr:"Identifiant de l'agent réceptionnaire"},
 evidenceRef:{en:"Evidence reference",fr:"Référence de la preuve"},
 storageCode:{en:"Storage location",fr:"Emplacement"},
 recipientRef:{en:"Recipient reference",fr:"Référence du destinataire"},
 authorityRef:{en:"Legal authority reference",fr:"Référence de l'autorité légale"},
 sealRef:{en:"Custody seal reference",fr:"Référence du scellé de garde"},
 conditionCode:{en:"Condition code",fr:"Code d'état"},
 witnessStaffId:{en:"Witness staff ID",fr:"Identifiant du témoin"},
 belongingsReleaseRef:{en:"Belongings return receipt",fr:"Récépissé de remise des effets"}
};
const plainErrors:Record<string,{en:string;fr:string}>={
 select_a_case:{en:"Choose a record from the register first.",fr:"Choisissez d'abord un dossier dans le registre."},
 invalid_server_response:{en:"The answer could not be read. Nothing was confirmed; try again.",fr:"La réponse est illisible. Rien n'est confirmé ; réessayez."},
 operation_failed:{en:"The request was not completed.",fr:"La demande n'a pas abouti."},
 "Failed to fetch":{en:"The system could not be reached. Check the connection and try again.",fr:"Le système est injoignable. Vérifiez la connexion et réessayez."}
};
const applicable:Record<Screen,Partial<Record<string,Action[]>>>={
 "M27-S01":{},
 "M27-S02":{RECEIVED:["IDENTIFY"]},
 "M27-S03":{IDENTIFIED:["STORE"],STORED:["TRANSFER"]},
 "M27-S04":{STORED:["REVIEW_RELEASE"],RELEASE_REVIEWED:["AUTHORIZE_RELEASE"]},
 "M27-S05":{RELEASE_AUTHORIZED:["HANDOVER"]}
};
const descriptions:Record<Action,{en:string;fr:string}>={
 IDENTIFY:{en:"Confirm identity using evidence from an independent authority.",
  fr:"Confirmer l'identité à partir d'une preuve émise par une autorité indépendante."},
 STORE:{en:"Move into a verified safe storage location with an authorized receiving custodian.",
  fr:"Enregistrer la mise en conservation avec un agent autorisé."},
 TRANSFER:{en:"Preserve the previous location and append a new custody event.",
  fr:"Conserver l'emplacement précédent et ajouter un événement de garde."},
 REVIEW_RELEASE:{en:"First independent release review; an active legal hold blocks this step.",
  fr:"Premier examen indépendant ; une opposition légale active bloque cette étape."},
 AUTHORIZE_RELEASE:{en:"Second approver must differ from the first reviewer and intake officer.",
  fr:"Le deuxième approbateur doit être distinct du premier et de l'agent d'admission."},
 HANDOVER:{en:"Final handover requires a third independent employee and a verified receipt.",
  fr:"La remise finale exige un troisième agent indépendant et un récépissé vérifié."}
};
const csrf=()=>{
 if(typeof document==="undefined")return "";
 const entry=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return entry?decodeURIComponent(entry.slice("__Host-synq_ops_csrf=".length)):"";
};
const unreadList=(why:ReadFailure|"reading")=><UnreadList failure={why==="reading"?null:why} reading={why==="reading"}/>;
/**
 * One call to the mortuary service through the web proxy. A refusal is thrown as an error whose message is the service's code and whose status is the
 * HTTP status.
 */
async function request<T>(path:string,body?:object):Promise<T>{
 const method=body?"POST":"GET",lost=(code:string)=>answerCode("operations",method,path,code);
 const asked=fetch(apiPrefix+path,{
  method,cache:"no-store",credentials:"same-origin",
  headers:body?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:
   {"Accept":"application/json"},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 // A step whose answer was lost may be recorded: the page says that it is not known yet, and its command id is kept for the next press.
 const response=body?await asked.catch(()=>{throw new Error(lost("operations_unavailable"));}):await asked;
 let value:unknown;
 try{value=await response.json();}catch{throw new Error(body?lost("invalid_response"):"invalid_server_response");}
 if(!response.ok){
  const code=value&&typeof value==="object"&&"error" in value?
   String((value as {error:unknown}).error):"operation_failed";
  const err=new Error(lost(code)) as Error&{status?:number};
  err.status=response.status;throw err;
 }
 return value as T;
}
const gateMessages:Record<string,{en:string;fr:string}>={
 patient_identity_not_verified:{en:"Release blocked: the patient identity in the patient register is still provisional and must be verified first.",
  fr:"Remise bloquée : l'identité du patient au registre des patients est encore provisoire et doit d'abord être vérifiée."},
 patient_identity_merged:{en:"Release blocked: the patient record was merged in the patient register. Resolve the identity with the registry before release.",
  fr:"Remise bloquée : le dossier patient a été fusionné au registre des patients. Résolvez l'identité auprès du registre avant la remise."},
 patient_identity_absent:{en:"Release blocked: no matching patient record in the patient register is visible to this facility.",
  fr:"Remise bloquée : aucun dossier correspondant du registre des patients n'est visible pour cet établissement."},
 patient_identity_unavailable:{en:"Release blocked: the patient register identity check could not be completed. Nothing was recorded; try again later.",
  fr:"Remise bloquée : la vérification d'identité au registre des patients n'a pas pu aboutir. Rien n'a été enregistré ; réessayez plus tard."},
 patient_identity_stale:{en:"Release blocked: the patient register identity answer was too old by the time it was used. Nothing was recorded; submit again.",
  fr:"Remise bloquée : la réponse d'identité du registre des patients était trop ancienne au moment de son utilisation. Rien n'a été enregistré ; soumettez à nouveau."},
 patient_identity_gate_not_configured:{en:"Release blocked: the patient register identity check is not configured for this environment.",
  fr:"Remise bloquée : la vérification d'identité au registre des patients n'est pas configurée pour cet environnement."}
};
// Plain text for every refusal code the mortuary service returns (services/operations-core, mortuary package, plus the shared
// permission and session refusals). Display only: the codes and the rules behind them are unchanged.
const refusalMessages:Record<string,{en:string;fr:string}>={
 capability_denied:{en:"Your role does not allow this action. Nothing was saved.",fr:"Votre rôle ne permet pas cette action. Rien n'a été enregistré."},
 scope_denied:{en:"This record belongs to another facility or unit. Nothing was saved.",fr:"Ce dossier relève d'un autre établissement ou service. Rien n'a été enregistré."},
 database_role_denied:{en:"The mortuary service is not set up correctly. Nothing was saved; tell the system administrator.",fr:"Le service mortuaire n'est pas configuré correctement. Rien n'a été enregistré ; prévenez l'administrateur du système."},
 workforce_shift_inactive:{en:"You are not on an active shift. Nothing was saved.",fr:"Vous n'êtes pas en garde active. Rien n'a été enregistré."},
 csrf_denied:{en:"Your session could not be confirmed. Reload the page and try again. Nothing was saved.",fr:"Votre session n'a pas pu être confirmée. Rechargez la page et réessayez. Rien n'a été enregistré."},
 operations_unavailable:{en:"The mortuary service is not available at the moment. Nothing was saved; try again later.",fr:"Le service mortuaire est indisponible pour le moment. Rien n'a été enregistré ; réessayez plus tard."},
 operations_identity_unavailable:{en:"Your hospital sign-in could not be checked. Sign in again.",fr:"Votre connexion hospitalière n'a pas pu être vérifiée. Reconnectez-vous."},
 not_found:{en:"This record was not found. Refresh the register.",fr:"Ce dossier est introuvable. Actualisez le registre."},
 stale_version:{en:"This record was changed by someone else. Refresh, check it, then try again. Nothing was saved.",fr:"Ce dossier a été modifié par une autre personne. Actualisez, vérifiez-le, puis réessayez. Rien n'a été enregistré."},
 invalid_state_transition:{en:"This step is not allowed from the record's current state. Nothing was saved.",fr:"Cette étape n'est pas permise depuis l'état actuel du dossier. Rien n'a été enregistré."},
 invalid_mortuary_action:{en:"This action is not valid for this record. Nothing was saved.",fr:"Cette action n'est pas valide pour ce dossier. Rien n'a été enregistré."},
 invalid_mortuary_intake:{en:"The intake details are incomplete or not valid. Check every field. Nothing was saved.",fr:"Les informations d'admission sont incomplètes ou non valides. Vérifiez chaque champ. Rien n'a été enregistré."},
 invalid_mortuary_reference:{en:"One of the references is not in the expected format. Nothing was saved.",fr:"L'une des références n'a pas le format attendu. Rien n'a été enregistré."},
 missing_required_identifier:{en:"A required identifier is missing. Nothing was saved.",fr:"Un identifiant obligatoire est manquant. Rien n'a été enregistré."},
 invalid_limit:{en:"The list could not be loaded with this number of rows.",fr:"La liste n'a pas pu être chargée avec ce nombre de lignes."},
 idempotency_key_required:{en:"The request was incomplete. Nothing was saved; try again.",fr:"La demande était incomplète. Rien n'a été enregistré ; réessayez."},
 idempotency_collision:{en:"This request was already sent with different details. Nothing new was saved. Refresh and check the record.",fr:"Cette demande a déjà été envoyée avec d'autres informations. Rien de nouveau n'a été enregistré. Actualisez et vérifiez le dossier."},
 idempotency_result_superseded:{en:"This request was already handled and the record has changed since. Refresh and check the record.",fr:"Cette demande a déjà été traitée et le dossier a changé depuis. Actualisez et vérifiez le dossier."},
 independent_mortuary_evidence_required:{en:"The evidence reference was not confirmed by its independent source, or a paper is no longer valid. Nothing was saved. Look under Mortality reference: it says whether the death or identity paper must be renewed. If the legal release or the release authorization has expired: record it again on the Mortuary register page, under Authority evidence, with the same step, case version, reference and recipient as the first one. Another person issues it; then repeat this step.",fr:"La référence de preuve n'a pas été confirmée par sa source indépendante, ou un document n'est plus valable. Rien n'a été enregistré. Voyez sous Référence de décès si le document de décès ou d'identité est à renouveler. Si l'autorisation légale ou l'autorisation de remise a expiré : enregistrez-la de nouveau sur la page Registre de la morgue, sous Preuves d'autorité, avec la même étape, la même version du dossier, la même référence et le même destinataire que la première. Une autre personne l'émet ; refaites ensuite cette étape."},
 mortuary_identity_proof_revoked:{en:"The paper that proves who this person is has expired or was taken back. Nothing was saved, and the body stays here. Ask the office that issued it whether it still stands. If it does, record it again on the Mortuary register page, under Authority evidence: step Identify, this case, case version 1. Another person issues it; then repeat this step.",fr:"Le document qui prouve l'identité de cette personne a expiré ou a été retiré. Rien n'a été enregistré et le corps reste ici. Demandez au service qui l'a délivré s'il est toujours valable. Si oui, enregistrez-le de nouveau sur la page Registre de la morgue, sous Preuves d'autorité : étape Identifier, ce dossier, version du dossier 1. Une autre personne l'émet ; refaites ensuite cette étape."},
 independent_intake_receiver_required:{en:"The receiving officer must be a different person from the one recording the intake. Nothing was saved.",fr:"L'agent réceptionnaire doit être une autre personne que celle qui enregistre l'admission. Rien n'a été enregistré."},
 custody_receiver_not_on_shift:{en:"The receiving staff member is not on an active shift. Nothing was saved.",fr:"L'agent réceptionnaire n'est pas en garde active. Rien n'a été enregistré."},
 custody_receiver_must_be_independent:{en:"The receiving staff member must be a different person from you. Nothing was saved.",fr:"L'agent réceptionnaire doit être une autre personne que vous. Rien n'a été enregistré."},
 custody_transfer_requires_independent_receiver:{en:"A custody transfer needs a different receiving staff member. Nothing was saved.",fr:"Un transfert de garde exige un autre agent réceptionnaire. Rien n'a été enregistré."},
 mortuary_legal_hold_active:{en:"Release blocked: a legal hold is active on this record. Nothing was saved.",fr:"Remise bloquée : une opposition légale est active sur ce dossier. Rien n'a été enregistré."},
 release_review_missing:{en:"Release blocked: the first release review has not been recorded.",fr:"Remise bloquée : le premier examen de la remise n'est pas enregistré."},
 release_scope_mismatch:{en:"Release blocked: the legal authority or recipient does not match the one already reviewed. Nothing was saved.",fr:"Remise bloquée : l'autorité légale ou le destinataire ne correspond pas à ce qui a déjà été examiné. Rien n'a été enregistré."},
 dual_release_approval_required:{en:"Release blocked: two different people must review and authorize the release. Nothing was saved.",fr:"Remise bloquée : deux personnes différentes doivent examiner et autoriser la remise. Rien n'a été enregistré."},
 independent_release_authorization_required:{en:"Release blocked: the person who reviewed the release cannot also authorize it. Nothing was saved.",fr:"Remise bloquée : la personne qui a examiné la remise ne peut pas aussi l'autoriser. Rien n'a été enregistré."},
 intake_maker_cannot_authorize_release:{en:"Release blocked: the person who recorded the intake cannot authorize the release. Nothing was saved.",fr:"Remise bloquée : la personne qui a enregistré l'admission ne peut pas autoriser la remise. Rien n'a été enregistré."},
 maker_checker_denied:{en:"This step must be done by a different person from the one who did the previous step. Nothing was saved.",fr:"Cette étape doit être faite par une autre personne que celle qui a fait l'étape précédente. Rien n'a été enregistré."},
 release_handover_separation_required:{en:"Handover blocked: the person handing over must not be one of the people who approved the release. Nothing was saved.",fr:"Remise bloquée : la personne qui remet ne doit pas être l'une de celles qui ont approuvé la remise. Rien n'a été enregistré."},
 independent_handover_witness_required:{en:"Handover blocked: the witness must be an authorized staff member who took no other part in this release. Nothing was saved.",fr:"Remise bloquée : le témoin doit être un agent habilité qui n'a pris aucune autre part à cette remise. Rien n'a été enregistré."}
};
// Unknown codes get one safe sentence; the code follows on its own line and is shown small, as a reference for support.
const referenceCode=/^[A-Za-z0-9_.:-]{1,80}$/;
function unknownRefusal(code:string,language:"en"|"fr"){
 const text=language==="fr"?"Cette action a été refusée. Rien n'a été enregistré.":"This action was refused. Nothing was saved.";
 // Not a code at all (a browser or network message): say only that the request was not completed.
 if(!referenceCode.test(code))return plainErrors.operation_failed[language];
 return text+"\n"+(language==="fr"?"Référence pour l'assistance : ":"Reference for support: ")+code;
}
/** The words shown for a refusal: release blocks first, then known refusals, then the name of the missing or wrong field. */
function message(error:unknown,language:"en"|"fr"="en"){
 if(error instanceof Error&&gateMessages[error.message])return gateMessages[error.message][language];
 if(error instanceof Error){
  const code=error.message;
  if(code==="operations_answer_lost")return answerLostText(language);
  if(plainErrors[code])return plainErrors[code][language];
  if(refusalMessages[code])return refusalMessages[code][language];
  const missing=code.startsWith("required_"),invalid=code.startsWith("invalid_");
  if(missing||invalid){
   const key=code.slice(code.indexOf("_")+1),known=fieldNames[key];
   if(known)return missing?
    (language==="fr"?"Renseignez le champ « "+known.fr+" ».":"Fill in “"+known.en+"”."):
    (language==="fr"?"Le champ « "+known.fr+" » n'a pas le format attendu.":"“"+known.en+"” is not in the expected format.");
  }
  return unknownRefusal(code,language);
 }
 return plainErrors.operation_failed[language];
}
function readableDate(value:string|null){
 if(!value)return "—";
 const date=new Date(value);
 return showTime(date);
}
/** The drawn register of the drawing (16-blood-bank-mortuary); the working screen below stays at ?classic=1 for the steps the drawn forms cannot carry yet. */
export function MortuaryWorkbench(props:{screenId:string;name:string;nameFr:string;primaryAction:string}){
 return <DrawnOrClassic id={CATALOGUE_REGISTER[props.screenId]}><ClassicMortuaryWorkbench {...props}/></DrawnOrClassic>;
}
/**
 * The mortuary screens M27: intake, storage, custody, release and audit. Each step carries the version of the case and a command id, so two people
 * cannot overwrite each other and a repeat is not recorded twice.
 */
function ClassicMortuaryWorkbench({screenId,name,nameFr,primaryAction}:{
 screenId:string;name:string;nameFr:string;primaryAction:string
}){
 useFacilityProfile();
 const screen=screenId as Screen;
 const {lang:language,change:setLanguage}=useOpsLang();
 const [state,setState]=useState<State>("loading");
 const [readRefusal,setReadRefusal]=useState<{status?:number;code?:string}>({});
 const [records,setRecords]=useState<CaseView[]>([]);
 const [selectedId,setSelectedId]=useState("");
 const [custody,setCustody]=useState<Custody[]>([]);
 // Why a linked list of the open case holds no rows. An absent key means that the read succeeded.
 const [unread,setUnread]=useState<Partial<Record<"custody"|"holds"|"approvals"|"audits",ReadFailure|"reading">>>({});
 const [approvals,setApprovals]=useState<Approval[]>([]);
 const [holds,setHolds]=useState<Hold[]|null>(null);
 const [audits,setAudits]=useState<Audit[]>([]);
 const [summary,setSummary]=useState<Summary|null>(null);
 const [record,setRecord]=useState<ReleaseRecord|null>(null);
 const [query,setQuery]=useState("");
 const [form,setForm]=useState<Record<string,string>>({});
 const [pendingCommand,setPendingCommand]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const [invalid,setInvalid]=useState("");
 const [showAll,setShowAll]=useState(false);
 const [receivers,setReceivers]=useState<Pick<Receiver>>({rows:null,failure:null});
 const [candidates,setCandidates]=useState<Pick<Candidate>>({rows:null,failure:null});
 const [evidence,setEvidence]=useState<Pick<EvidenceOption>>({rows:null,failure:null});
 const [intakeEvidence,setIntakeEvidence]=useState<Pick<EvidenceOption>>({rows:null,failure:null});
 const [mortality,setMortality]=useState<MortalityReference|null|"unavailable">(null);
 const directory=useStaffDirectory(),practitioners=useStaffNames();
 /** A person by name from the staff directory or the practitioner registry; null when neither knows them. Never an identifier. */
 const personName=(id:string|null|undefined)=>!id?null:directory.find(id)?.displayName??
  colleague(practitioners,id)?.displayName??null;
 const [summaryFailure,setSummaryFailure]=useState<ReadFailure|null>(null);
 const [recordFailure,setRecordFailure]=useState<ReadFailure|null>(null);
 const selected=records.find(x=>x.caseId===selectedId)||null;
 const available=selected?(applicable[screen][selected.state]||[]):[];
 const say=(en:string,fr:string)=>language==="fr"?fr:en;
 const codeText=(code:string)=>{const key="code."+code;return hasKey(key)?lookup(language,key).text:stateLabel(code,language);};
 /** The custody and release record in words, on the page and on paper. */
 const recordFacts=(r:ReleaseRecord):[string,string][]=>[[say("Document status","Statut du document"),codeText(r.documentStatus)],[say("Signatures","Signatures"),codeText(r.signatureStatus)],
  [say("Case state","État du dossier"),codeText(r.state)+" · v"+r.version],[say("Custody events","Événements de garde"),String(r.custody.length)],[say("Release approvals","Approbations de remise"),String(r.approvals.length)],
  [say("Active legal holds","Oppositions légales actives"),String(r.activeLegalHolds)],[say("Content digest (SHA-256)","Empreinte du contenu (SHA-256)"),r.contentSha256],[say("Prepared","Préparé le"),readableDate(r.generatedAt)]];
 const notUntil=(r:ReleaseRecord)=>say("Cannot be issued until: ","Ne peut pas être émis tant que : ")+r.blockers.map(b=>codeText(b).toLowerCase()).join(", ")+".";
 /** The same record for the one print preview, with the custody events and the approvals it holds. It stays a sample: nothing here is issued or signed. */
 const custodyDoc=(r:ReleaseRecord):PrintDoc=>({kind:"document",title:say("Custody and release record","Registre de garde et de remise"),number:r.caseId+" v"+r.version,
  warnings:[say("SAMPLE ONLY - not an issued or signed document","EXEMPLE UNIQUEMENT - document ni émis ni signé"),notUntil(r)],mark:say("SAMPLE ONLY","EXEMPLE UNIQUEMENT"),
  sections:[{type:"facts",rows:recordFacts(r)},
   {type:"table",title:say("Custody events","Événements de garde"),columns:["N°",say("Event","Événement"),say("From","De"),say("To","Vers"),say("Seal / belongings","Scellé / effets"),say("Condition","État"),say("Recorded by","Enregistré par"),say("Receiver / witness","Destinataire / témoin"),say("Time","Heure")],
    rows:r.custody.map(e=>[e.version,codeText(e.eventType),e.fromStorage,e.toStorage,e.sealRef||e.belongingsRef,e.conditionCode?codeText(e.conditionCode):null,person(e.actorId),e.receivingStaffId||e.witnessStaffId?person(e.receivingStaffId||e.witnessStaffId):null,readableDate(e.occurredAt)])},
   {type:"table",title:say("Release approvals","Approbations de remise"),columns:[say("Step","Étape"),say("Approved by","Approuvé par"),"Version",say("Time","Heure")],rows:r.approvals.map(a=>[codeText(a.stage),person(a.actorId),"v"+a.caseVersion,readableDate(a.createdAt)])}],
  record:{kind:"MORTUARY_CUSTODY_RECORD",ref:r.caseId,version:r.version,title:"Custody and release record"}});
 const load=useCallback(async()=>{
  const data=await request<CaseView[]>("cases?limit=100");
  setRecords(data);setState("authorized");
 },[]);
 useEffect(()=>{
  let alive=true;
  request<CaseView[]>("cases?limit=100")
   .then(data=>{if(alive){setRecords(data);setState("authorized");}})
   .catch(err=>{if(alive){
    setReadRefusal({status:(err as {status?:number}).status,code:err instanceof Error?err.message:undefined});
    setState((err as {status?:number}).status===401?stayOpen("authorized","signin"):
      (err as {status?:number}).status===403?"forbidden":"unavailable");
    setNotice(message(err));
   }});
  return ()=>{alive=false;};
 },[]);
 // Read again every half minute, but never while something is typed or sent: the version the person looked at is the one the step is checked against.
 useAutoRefresh(()=>load().catch(err=>{const status=(err as {status?:number}).status;
  // A read without an answer keeps the list; a refusal takes it away.
  if(status===401||status===403){setReadRefusal({status,code:err instanceof Error?err.message:undefined});setState(status===401?stayOpen("authorized","signin"):"forbidden");setNotice(message(err,language));}
 }),state==="authorized"&&!busy&&!Object.values(form).some(Boolean));
 const failureOf=(err:unknown):ReadFailure=>({status:(err as {status?:number}).status,code:(err as Error).message});
 // Pick lists for the forms, read again after each recorded step. A failed read is shown as failed, never as an empty list.
 useEffect(()=>{
  if(state!=="authorized")return;
  let alive=true;
  function read<T>(path:string,set:(value:Pick<T>|((was:Pick<T>)=>Pick<T>))=>void){
   request<T[]>(path).then(rows=>{if(!Array.isArray(rows))throw new Error("invalid_server_response");if(alive)set({rows,failure:null});})
    .catch(err=>{if(alive)set(was=>was.rows?was:{rows:null,failure:failureOf(err)});});// what was read before stays
  }
  if(screen==="M27-S02")read<Candidate>("intake-candidates",setCandidates);
  if(screen==="M27-S02"||screen==="M27-S03"||screen==="M27-S05")read<Receiver>("custody-receivers",setReceivers);
  return ()=>{alive=false;};
 },[state,screen,records]);
 useEffect(()=>{
  if(state!=="authorized"||screen!=="M27-S01")return;
  let alive=true;
  request<Summary>("cases/reports/summary")
   .then(row=>{if(alive){setSummary(row);setSummaryFailure(null);}})
   .catch(err=>{if(alive){setSummary(null);setSummaryFailure(failureOf(err));}});
  return ()=>{alive=false;};
 },[state,screen,records]);
 useEffect(()=>{
  if(!selectedId){setCustody([]);setApprovals([]);setHolds(null);setAudits([]);setRecord(null);return;}
  let active=true;
  const failed=(key:keyof typeof unread)=>(err:unknown)=>{if(active)setUnread(u=>({...u,[key]:{status:(err as {status?:number}).status,code:(err as Error).message}}));};
  const read=(key:keyof typeof unread)=>{if(active)setUnread(u=>({...u,[key]:undefined}));};
  setUnread({custody:"reading",holds:"reading",approvals:"reading",audits:"reading"});
  request<Custody[]>(`cases/${selectedId}/custody`)
   .then(rows=>{if(active)setCustody(rows);read("custody");})
   .catch(err=>{if(active)setCustody([]);failed("custody")(err);});
  if(screen==="M27-S04"||screen==="M27-S05"){
   setHolds(null);
   request<Hold[]>(`cases/${selectedId}/holds`)
    .then(rows=>{if(active)setHolds(rows);read("holds");})
    .catch(err=>{if(active)setHolds(null);failed("holds")(err);});
   request<Approval[]>(`cases/${selectedId}/approvals`)
    .then(rows=>{if(active)setApprovals(rows);read("approvals");})
    .catch(err=>{if(active)setApprovals([]);failed("approvals")(err);});
  }
  if(screen==="M27-S05"){
   request<Audit[]>(`cases/${selectedId}/audit`)
    .then(rows=>{if(active)setAudits(rows);read("audits");})
    .catch(err=>{if(active)setAudits([]);failed("audits")(err);});
   setRecord(null);setRecordFailure(null);
   request<ReleaseRecord>(`cases/${selectedId}/release-record`)
    .then(row=>{if(active)setRecord(row);})
    .catch(err=>{if(active){setRecord(null);setRecordFailure(failureOf(err));}});
  }
  return ()=>{active=false;};
 },[selectedId,screen,selected?.version]);
 // Issued evidence the next step of the open case can use, and for the decedent chosen on the intake form.
 useEffect(()=>{
  if(state!=="authorized"||!selectedId||screen==="M27-S01"){setEvidence({rows:null,failure:null});return;}
  let alive=true;
  setEvidence({rows:null,failure:null});
  request<EvidenceOption[]>(`cases/${selectedId}/evidence-options`)
   .then(rows=>{if(!Array.isArray(rows))throw new Error("invalid_server_response");if(alive)setEvidence({rows,failure:null});})
   .catch(err=>{if(alive)setEvidence({rows:null,failure:failureOf(err)});});
  return ()=>{alive=false;};
 },[state,selectedId,screen,selected?.version]);
 const intakeDecedent=screen==="M27-S02"&&uuid.test(form.decedentRef||"")?form.decedentRef:"";
 useEffect(()=>{
  if(state!=="authorized"||!intakeDecedent){setIntakeEvidence({rows:null,failure:null});return;}
  let alive=true;
  setIntakeEvidence({rows:null,failure:null});
  request<EvidenceOption[]>(`decedents/${intakeDecedent}/intake-evidence`)
   .then(rows=>{if(!Array.isArray(rows))throw new Error("invalid_server_response");if(alive)setIntakeEvidence({rows,failure:null});})
   .catch(err=>{if(alive)setIntakeEvidence({rows:null,failure:failureOf(err)});});
  return ()=>{alive=false;};
 },[state,intakeDecedent]);
 // The non-clinical mortality reference of the open case's decedent (whether the death and identity proofs are still current).
 const openDecedent=selected?.decedentRef??"";
 useEffect(()=>{setMortality(null);},[state,openDecedent,selected?.version]);
 // Read again with the list (records), so that a paper issued anew lifts the notice by itself.
 useEffect(()=>{
  if(state!=="authorized"||!openDecedent)return;
  let alive=true;
  request<MortalityReference>(`decedents/${openDecedent}/mortality-reference`)
   .then(row=>{if(alive)setMortality(row);})
   .catch(()=>{if(alive)setMortality(was=>was&&was!=="unavailable"?was:"unavailable");});
  return ()=>{alive=false;};
 },[state,openDecedent,selected?.version,records]);
 const nameOf=usePatientNames([...records.map(c=>c.decedentRef),...(candidates.rows??[]).map(c=>c.decedentRef)]);
 const pending=pendingStates[screen];
 const needle=query.trim().toLowerCase();
 const filtered=useMemo(()=>records.filter(c=>(showAll||!pending||pending.includes(c.state)||c.caseId===selectedId)&&
  [c.caseId,nameOf(c.decedentRef),c.decedentRef,c.state,c.currentStorage||""].some(s=>s.toLowerCase().includes(needle))),
  [records,needle,showAll,pending,selectedId,nameOf]);
 const choose=(id:string)=>{setSelectedId(id);setForm({});setPendingCommand(null);setNotice("");setInvalid("");};
 const onChange=(key:string,value:string)=>{setForm(current=>({...current,[key]:value}));setPendingCommand(null);setInvalid("");};
 async function execute(action:Action|"RECEIVE"){
  if(busy)return;
  const data=form;
  try{
   const required=action==="RECEIVE"?
    ["decedentRef","intakeRef","deathRef","originatingUnitRef","authorizationRef",
     "belongingsSealRef","receivingStaffId"]:fields[action].map(f=>f.key);
   setInvalid("");
   for(const key of required){
    const value=data[key]?.trim();
    if(!value)throw new Error("required_"+key);
    if(key==="decedentRef"||key==="receivingStaffId"||key==="witnessStaffId"){
     if(!uuid.test(value))throw new Error("invalid_"+key);
    }else if(!emailLessCode.test(value))throw new Error("invalid_"+key);
   }
   if(action!=="RECEIVE"&&!selected)throw new Error("select_a_case");
   setBusy(true);setNotice("");
   // The kept command id belongs to one action on the same inputs; another action is another intent and gets its own id.
   const kept=pendingCommand?.startsWith(action+"|")?pendingCommand.slice(action.length+1):null;
   const cmd=kept||uuidV4();
   setPendingCommand(action+"|"+cmd);
   let updated:CaseView;
   if(action==="RECEIVE"){
    updated=await request<CaseView>("cases",{decedentRef:data.decedentRef.trim(),
     intakeRef:data.intakeRef.trim(),deathRef:data.deathRef.trim(),
     originatingUnitRef:data.originatingUnitRef.trim(),
     authorizationRef:data.authorizationRef.trim(),
     belongingsSealRef:data.belongingsSealRef.trim(),
     receivingStaffId:data.receivingStaffId.trim(),commandId:cmd});
   }else{
    updated=await request<CaseView>(`cases/${selected!.caseId}/actions`,{
     action,expectedVersion:selected!.version,commandId:cmd,
     evidenceRef:data.evidenceRef?.trim()||null,
     storageCode:data.storageCode?.trim()||null,
     receivingStaffId:data.receivingStaffId?.trim()||null,
     recipientRef:data.recipientRef?.trim()||null,
     authorityRef:data.authorityRef?.trim()||null,
     sealRef:data.sealRef?.trim()||null,
     conditionCode:data.conditionCode?.trim()||null,
     witnessStaffId:data.witnessStaffId?.trim()||null,
     belongingsReleaseRef:data.belongingsReleaseRef?.trim()||null
    });
   }
   setForm({});setPendingCommand(null);
   // The step is recorded once the service confirmed it; a failed re-read is reported on its own, so nobody repeats a recorded custody step.
   setSelectedId(updated.caseId);
   setNotice(say("The authorized transition was recorded. Confirm the new state and custody history.",
    "L'opération autorisée est enregistrée. Vérifiez le nouvel état et la chaîne de garde."));
   try{await load();}catch{
    setNotice(say("The authorized transition was recorded, but the list could not be refreshed. Refresh before any further step.",
     "L'opération autorisée est enregistrée, mais la liste n'a pas pu être actualisée. Actualisez avant toute autre étape."));
   }
  }catch(err){
   const code=err instanceof Error?err.message:"";
   const field=/^(?:required|invalid)_(.+)$/.exec(code)?.[1];
   if(field&&fieldNames[field]){setInvalid(code);setNotice("");}
   else setNotice(say("Action denied or not completed: ","Action refusée ou non achevée : ")+message(err,language));
  }
  finally{setBusy(false);}
 }
 const errorFor=(key:string)=>invalid&&invalid.slice(invalid.indexOf("_")+1)===key?message(new Error(invalid),language):null;
 const staffLabel=(row:Receiver,index:number)=>(personName(row.staffId)??say("Custody officer ","Agent de garde ")+(index+1))+
  " · "+say("on shift until ","en service jusqu'au ")+readableDate(row.shiftUntil);
 const person=(id:string|null|undefined)=>personName(id)??say("Staff member","Membre du personnel");
 const kindText=(kind:string)=>codeText(kind);
 /** Picking an issued proof also fills what it is bound to: the bay, the receiver, the witness and the recipient. */
 const chooseEvidence=(key:string,value:string,options:EvidenceOption[])=>{
  const o=options.find(x=>x.externalRef===value);
  setForm(current=>({...current,[key]:value,
   ...(o?.storageCode?{storageCode:o.storageCode}:{}),...(o?.receivingStaffId?{receivingStaffId:o.receivingStaffId}:{}),
   ...(o?.witnessStaffId?{witnessStaffId:o.witnessStaffId}:{}),...(o?.recipientRef&&key!=="recipientRef"?{recipientRef:o.recipientRef}:{})}));
  setPendingCommand(null);setInvalid("");
 };
 const picker=(key:string,label:string,hint:string,source:Pick<unknown>,options:{value:string;text:string}[],empty:string)=>
  <div key={key}>
   <FormField label={label} lang={language} required hint={hint} error={errorFor(key)}>
    <select name={key} value={options.some(o=>o.value===form[key])?form[key]:""} disabled={!source.rows} onChange={e=>onChange(key,e.target.value)}>
     <option value="">{say("Select","Choisir")}</option>
     {options.map(o=><option key={o.value} value={o.value}>{o.text}</option>)}
    </select>
   </FormField>
   {!source.rows?<UnreadList failure={source.failure} reading={!source.failure}/>:options.length===0&&<p role="status" className={styles.hint}>{empty}</p>}
  </div>;
 const fieldInput=(key:string,label:string,hint:string,action:Action|"RECEIVE"="RECEIVE")=>{
  const need=EVIDENCE_FOR[action+"|"+key];
  const source=action==="RECEIVE"?intakeEvidence:evidence;
  if(need&&source.rows){
   const options=source.rows.filter(o=>o.proofKind===need.kind&&o.forAction===(need.forAction??action));
   return <div key={key}>
    <FormField label={label} lang={language} required hint={hint} error={errorFor(key)}>
     <select name={key} value={options.some(o=>o.externalRef===form[key])?form[key]:""} onChange={e=>chooseEvidence(key,e.target.value,options)}>
      <option value="">{say("Select issued evidence","Choisir une preuve délivrée")}</option>
      {[...new Map(options.map(o=>[o.externalRef,o])).values()].map(o=><option key={o.externalRef} value={o.externalRef}>
       {o.externalRef} · {o.authorityIssuer} · {say("valid until ","valable jusqu'au ")}{readableDate(o.validUntil)}</option>)}
     </select>
    </FormField>
    {options.length===0&&<p role="status" className={styles.hint}>{say("No current evidence of this kind has been issued for this step. Ask for it to be issued (register screen), then refresh.",
     "Aucune preuve en cours de ce type n'a été délivrée pour cette étape. Demandez sa délivrance (écran du registre), puis actualisez.")} · {kindText(need.kind)}</p>}
   </div>;
  }
  if(key==="receivingStaffId"||key==="witnessStaffId")return picker(key,label,hint,receivers,
   (receivers.rows??[]).map((row,i)=>({value:row.staffId,text:staffLabel(row,i)})),
   say("No other custody officer is on shift.","Aucun autre agent de garde n'est en service."));
  if(key==="decedentRef")return picker(key,label,hint,candidates,
   (candidates.rows??[]).map(row=>({value:row.decedentRef,text:nameOf(row.decedentRef)+" · "+row.currentProofs+say(" current intake proofs"," preuves d'admission en cours")})),
   say("No decedent with current intake evidence is waiting for intake.","Aucun défunt doté de preuves d'admission en cours n'attend son admission."));
  return <FormField key={key} label={label} lang={language} required hint={hint} error={errorFor(key)}>
   <input type="text" name={key} maxLength={160} autoComplete="off" value={form[key]||""} onChange={e=>onChange(key,e.target.value)}/>
  </FormField>;
 };
 const intakeText:Record<string,[string,string]>={
  decedentRef:[say("Decedent","Défunt"),say("Verified registry identity with issued evidence","Identité vérifiée au registre, avec preuves délivrées")],
  receivingStaffId:[say("Receiving mortuary officer","Agent mortuaire réceptionnaire"),say("On shift and different from you","En service et différent de vous")],
  intakeRef:[say("Identity intake attestation reference","Attestation d'admission"),say("Registered incoming custody evidence","Preuve enregistrée de prise en garde")],
  deathRef:[say("Verified death record reference","Référence de l'acte de décès"),say("Death confirmation from independent authority","Constat de décès établi par une autorité indépendante")],
  authorizationRef:[say("Intake authorization document","Document autorisant l'admission"),say("Independent institutional intake authorization","Autorisation d'admission établie de façon indépendante")],
  originatingUnitRef:[say("Originating clinical unit","Service d'origine"),say("Verified origin unit code","Code vérifié du service d'origine")],
  belongingsSealRef:[say("Sealed belongings reference","Référence des effets personnels scellés"),say("Independent sealed-belongings inventory","Inventaire indépendant des effets scellés")]
 };
 const intakeFields=(keys:string[])=>keys.map(key=>fieldInput(key,intakeText[key][0],intakeText[key][1],"RECEIVE"));
 const invalidText=invalid?message(new Error(invalid),language):null;
 const activeAction=available[0]||null;
 // The first failed read stored its message before the language was known here: show it in the current language.
 const shownNotice=state!=="authorized"&&state!=="loading"&&readRefusal.code&&notice===message(new Error(readRefusal.code))?
  message(new Error(readRefusal.code),language):notice;
 const noticeLines=shownNotice.split("\n");
 const intakeScreen=mortuaryCatalog.screens.find(s=>s.id==="M27-S02");
 return <section className={styles.root} lang={language} aria-labelledby="mortuary-workstation" data-module-id="M27" data-screen-id={screenId}>
  <header className={styles.intro}>
   <div>
    <h1 id="mortuary-workstation">{say(name,nameFr)}</h1>
    <p className={styles.subtitle}>{language==="fr"?taskLabelsFr[screen]:primaryAction}</p>
    <p className={styles.hint}>
     {say("No free-text patient names are collected. Every action requires a current staff shift and independently issued evidence.",
      "Aucun nom libre n'est recueilli. Chaque action nécessite une habilitation en cours et des preuves indépendantes.")}
    </p>
   </div>
   <div className={styles.controls}>
    <OutsideShell><OpsLangSwitch lang={language} change={setLanguage}/></OutsideShell>
    <button type="button" onClick={()=>load().catch(err=>setNotice(message(err,language)))}
     disabled={busy} className={actions.secondary+" "+styles.quiet}><RefreshCw size={18} aria-hidden="true"/>{say("Refresh","Actualiser")}</button>
   </div>
  </header>
  {notice&&!(state==="forbidden"&&readRefusal.code==="workforce_shift_inactive")&&<p role="alert" className={styles.notice}>{noticeLines[0]}{noticeLines.length>1&&<><br/><small>{noticeLines.slice(1).join(" ")}</small></>}</p>}
  {state==="loading"&&<p role="status">{say("Verifying hospital identity and loading records…",
   "Vérification des autorisations et chargement…")}</p>}
  {state==="signin"&&<section className={styles.gate}>
   <h2>{say("Verified hospital sign-in required","Connexion hospitalière vérifiée requise")}</h2>
   <p>{say("Access is blocked until you are signed in.",
    "L'accès reste bloqué sans une session institutionnelle valide.")}</p>
   <a className={styles.primaryLink} href="/login?workspace=operations">
    {say("Sign in with hospital identity","Se connecter avec l'identité institutionnelle")}</a>
  </section>}
  {(state==="unavailable"||state==="forbidden")&&<section className={styles.gate}>
   {state==="forbidden"&&readRefusal.code==="workforce_shift_inactive"?<RefusalState status={readRefusal.status} code={readRefusal.code}/>:<>
   <h2>{say("Access not available","Accès indisponible")}</h2>
   <p>{say("Hospital identity, roster revision, shift, operational grants and registry evidence must be configured and verified.",
    "L'identité, les habilitations, les gardes et les justificatifs institutionnels doivent être vérifiés.")}</p>
   {state==="unavailable"&&<button type="button" className={styles.quiet} disabled={busy}
    onClick={()=>load().catch(err=>setNotice(message(err,language)))}>{say("Try again","Réessayer")}</button>}</> }
  </section>}
  {state==="authorized"&&<div className={styles.columns}>
   <section className={styles.panel} aria-label={say("Case register","Registre des dossiers")}>
    <h2>{say("Case register","Registre des dossiers")}</h2>
    <FormField label={say("Find case","Rechercher un dossier")} lang={language}>
     <input type="search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={160}
      placeholder={say("Name, reference or state","Nom, référence ou état")}/>
    </FormField>
    {pending&&<button type="button" aria-pressed={showAll} className={actions.secondary} onClick={()=>setShowAll(v=>!v)}>
     {showAll?say("Show waiting work only","Afficher le travail en attente"):say("Show all records","Afficher tous les dossiers")}</button>}
    <p className={styles.hint}>{filtered.length} {say("authorized records","dossiers autorisés")}</p>
    {filtered.length===0?<p>{records.length===0?say("No authorized records in this facility.",
     "Aucun dossier autorisé dans cet établissement."):needle?say("No record matches this search.","Aucun dossier ne correspond à cette recherche."):
     say("No record is waiting on this screen.","Aucun dossier n'est en attente sur cet écran.")}</p>:
     <ul className={styles.list}>{filtered.map(c=><li key={c.caseId}>
      <button type="button" aria-pressed={selectedId===c.caseId}
       className={styles.caseButton} onClick={()=>choose(c.caseId)}>
       <strong>{say("Decedent","Défunt")} {nameOf(c.decedentRef)}</strong>
       <span>{codeText(c.state)} · v{c.version}</span>
       <small>{say("Received","Reçu")} {readableDate(c.receivedAt)} · {c.currentStorage||say("Not in storage","Hors stockage")}</small>
       <small>{c.state==="RECEIVED"?say("Identification: pending","Identification : en attente"):say("Identification: recorded","Identification : enregistrée")} · {c.state==="RELEASED"?say("Released","Remis"):c.state==="RELEASE_AUTHORIZED"?say("Release: authorized","Remise : autorisée"):c.state==="RELEASE_REVIEWED"?say("Release: reviewed","Remise : examinée"):say("Not released","Non remis")}</small>
      </button>
      <RecordLink href={recordPath("mortuaryCase",c.caseId)} label={say("Open record","Ouvrir la fiche")}/>
     </li>)}</ul>}
   </section>
   <div className={styles.mainColumn}>
    {screen==="M27-S01"&&!summary&&summaryFailure&&<section className={styles.panel}><h2>{say("Register summary","Synthèse du registre")}</h2><UnreadList failure={summaryFailure}/></section>}
    {screen==="M27-S01"&&summary&&<section className={styles.panel} aria-label={say("Register summary","Synthèse du registre")}>
     <h2>{say("Register summary","Synthèse du registre")}</h2>
     <dl className={styles.facts}>
      <div><dt>{say("Cases","Dossiers")}</dt><dd>{summary.totalCases}</dd></div>
      <div><dt>{say("Occupied bays","Emplacements occupés")}</dt><dd>{summary.occupiedBays}</dd></div>
      <div><dt>{say("Awaiting release authorization","En attente d'autorisation de remise")}</dt><dd>{summary.awaitingReleaseAuthorization}</dd></div>
      <div><dt>{say("Active legal holds","Oppositions légales actives")}</dt><dd>{summary.activeLegalHolds}</dd></div>
      <div><dt>{say("Oldest unreleased received","Plus ancien non remis, reçu le")}</dt><dd>{readableDate(summary.oldestUnreleasedReceivedAt)}</dd></div>
      {Object.entries(summary.byState).map(([k,v])=><div key={k}><dt>{codeText(k)}</dt><dd>{v}</dd></div>)}
     </dl>
     <p className={styles.hint}>{say("Counts only; no identifiers.","Comptages uniquement ; aucun identifiant.")}</p>
    </section>}
    {screen==="M27-S02"&&<section className={styles.panel}>
     <h2>{say("Verified intake","Admission avec preuves vérifiées")}</h2>
     <p className={styles.hint}>{say("The death record and identity attestations must already exist in the independent authority source.",
      "L'acte de décès et les preuves d'identité doivent déjà figurer dans le registre compétent.")}</p>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void execute("RECEIVE");}}>
      <RequiredNote lang={language}/>
      <FormSection legend={say("Decedent and receiving staff","Défunt et agent réceptionnaire")} columns={2}>{intakeFields(intakeKeys.slice(0,2))}</FormSection>
      <FormSection legend={say("Identity and authorizing documents","Identité et documents d'autorisation")} columns={2}>{intakeFields(intakeKeys.slice(2,5))}</FormSection>
      <FormSection legend={say("Origin and belongings","Provenance et effets personnels")} columns={2}>{intakeFields(intakeKeys.slice(5))}</FormSection>
      <FormError message={invalidText}/>
      <FormActions primary={say("Record independently verified intake","Enregistrer l'admission vérifiée")} icon={<ClipboardPlus size={18} aria-hidden="true"/>}
       primaryClassName={styles.primary} busy={busy} busyLabel={say("Submitting…","Enregistrement…")}/>
     </form>
    </section>}
    {selected?<section className={styles.panel}>
      <div className={styles.cardHeading}>
       <h2>{say("Case status and custody","État du dossier et chaîne de garde")}</h2>
       <span className={styles.state}>{codeText(selected.state)}</span>
      </div>
      <dl className={styles.facts}>
       <div><dt>{say("Decedent","Défunt")}</dt><dd>{nameOf(selected.decedentRef)}</dd></div>
       <div><dt>{say("Originating unit","Service d'origine")}</dt><dd>{selected.originatingUnitRef}</dd></div>
       <div><dt>{say("Sealed belongings","Effets personnels scellés")}</dt><dd>{selected.belongingsSealRef}</dd></div>
       <div><dt>{say("Receiving officer","Agent réceptionnaire")}</dt><dd>{selected.intakeReceivingStaff?person(selected.intakeReceivingStaff):"—"}</dd></div>
       <div><dt>{say("Current storage","Emplacement actuel")}</dt><dd>{selected.currentStorage||"—"}</dd></div>
       <div><dt>{say("Version","Version")}</dt><dd>{selected.version}</dd></div>
       <div><dt>{say("Received","Date de réception")}</dt><dd>{readableDate(selected.receivedAt)}</dd></div>
       <div><dt>{say("Released","Date de remise")}</dt><dd>{readableDate(selected.releasedAt)}</dd></div>
      </dl>
      {mortality&&<section aria-labelledby="mortality-reference">
       <h3 id="mortality-reference">{say("Mortality reference","Référence de décès")}</h3>
       {mortality==="unavailable"?<p className={styles.hint}>{say("The mortality reference is not available to your role.","La référence de décès n'est pas accessible à votre rôle.")}</p>:
        <><dl className={styles.facts}>
         <div><dt>{say("Death confirmation evidence","Preuve de constat de décès")}</dt><dd>{mortality.deathProofCurrent?say("Current","En cours de validité"):say("Not current — withdrawn or expired","Non valide — retirée ou expirée")}</dd></div>
         <div><dt>{say("Identity attestation evidence","Attestation d'identité")}</dt><dd>{mortality.identityProofCurrent?say("Current","En cours de validité"):say("Not current — withdrawn or expired","Non valide — retirée ou expirée")}</dd></div>
         <div><dt>{say("Case state","État du dossier")}</dt><dd>{codeText(mortality.state)}</dd></div>
        </dl>
        <p className={styles.hint}>{say("This reference does not confirm a death; it only says whether the independently issued proofs are still current.",
         "Cette référence ne confirme pas un décès ; elle indique seulement si les preuves délivrées de façon indépendante sont toujours valides.")}</p>
        {!selected.releasedAt&&!(mortality.deathProofCurrent&&mortality.identityProofCurrent)&&<p role="alert" className={styles.notice} data-proof-to-renew="">
         {say("The body cannot be released while this is so. What to do: 1. Ask the office that issued the paper whether it still stands. 2. If it does, record it again on the Mortuary register page, under Authority evidence, for the same person, the step of reception and with the same reference as at reception. 3. Another person checks and issues it. Then come back to this step. If the office took the paper back, the body stays here until a new decision.",
          "Le corps ne peut pas être remis dans cet état. Que faire : 1. Demandez au service qui a délivré le document s'il est toujours valable. 2. Si oui, enregistrez-le de nouveau sur la page Registre de la morgue, sous Preuves d'autorité, pour la même personne, l'étape de réception et avec la même référence qu'à la réception. 3. Une autre personne le vérifie et l'émet. Revenez ensuite à cette étape. Si le service a retiré le document, le corps reste ici jusqu'à une nouvelle décision.")}</p>}</>}
      </section>}
      <details className={styles.refs}>
       <summary>{say("Technical details","Détails techniques")}</summary>
       <p className={styles.hint}>{say("Only needed when the issuing authority or support asks for the system reference of this case.","Utile seulement si l'autorité émettrice ou le support demande la référence système de ce dossier.")}</p>
       <p>{say("Case","Dossier")}: <code>{selected.caseId}</code></p>
       <p>{say("Decedent","Défunt")}: <code>{selected.decedentRef}</code></p>
      </details>
      {screen!=="M27-S01"&&activeAction&&(()=>{
       const Icon=actionIcons[activeAction],title=say(actionTitles[activeAction].en,actionTitles[activeAction].fr);
       return <section className={styles.actionPanel}>
       <h3>{title}</h3>
       <p className={styles.hint}>{say(descriptions[activeAction].en,descriptions[activeAction].fr)}</p>
       <form className="form-stack" noValidate key={selected.caseId+"-"+activeAction} onSubmit={e=>{
        e.preventDefault();void execute(activeAction);
       }}>
        <RequiredNote lang={language}/>
        <FormSection legend={say("Details to record","Informations à enregistrer")} columns={2}>
         {fields[activeAction].map(f=>fieldInput(f.key,say(f.label,f.labelFr),say(f.hint,f.hintFr),activeAction))}
         {evidence.failure&&<p role="status" className={styles.hint}>{say("Issued evidence could not be listed for your role: type each reference exactly as it appears on the issued document.",
          "Les preuves délivrées n'ont pas pu être listées pour votre rôle : saisissez chaque référence exactement comme sur le document délivré.")}</p>}
        </FormSection>
        <FormError message={invalidText}/>
        <FormActions primary={title} icon={<Icon size={18} aria-hidden="true"/>} primaryClassName={styles.primary}
         busy={busy} busyLabel={say("Validating…","Vérification…")}/>
       </form>
      </section>;})()}
      {screen!=="M27-S01"&&!activeAction&&<p role="status" className={styles.hint}>
       {say("No action on this screen is permitted from the current state.",
        "Aucune action n'est autorisée sur cet écran depuis l'état actuel.")}</p>}
      <h3>{say("Immutable custody timeline","Historique de garde non modifiable")}</h3>
      {unread.custody?unreadList(unread.custody):custody.length===0?<p className={styles.hint}>{say("No custody records visible.",
       "Aucun événement de garde visible.")}</p>:
       <div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th>{say("Version","Version")}</th><th>{say("Event","Événement")}</th>
         <th>{say("From","Origine")}</th><th>{say("To","Destination")}</th>
         <th>{say("Seal","Scellé")}</th><th>{say("Condition","État")}</th>
         <th>{say("Recorded by","Enregistré par")}</th><th>{say("Received or witnessed by","Reçu ou attesté par")}</th>
         <th>{say("Time","Date")}</th></tr></thead>
        <tbody>{custody.map(e=><tr key={e.version}><td>{e.version}</td>
         <td>{codeText(e.eventType)}</td><td>{e.fromStorage||"—"}</td><td>{e.toStorage||"—"}</td>
         <td>{e.sealRef||e.belongingsRef||"—"}</td>
         <td>{e.conditionCode?codeText(e.conditionCode):"—"}</td>
         <td>{person(e.actorId)}</td><td>{(e.receivingStaffId||e.witnessStaffId)?person(e.receivingStaffId||e.witnessStaffId):"—"}</td>
         <td>{readableDate(e.occurredAt)}</td></tr>)}</tbody></table></div>}
      {(screen==="M27-S04"||screen==="M27-S05")&&<>
       <h3>{say("Legal release holds","Oppositions légales à la remise")}</h3>
       {holds===null&&unread.holds?unreadList(unread.holds):holds===null?<p className={styles.hint}>
         {say("Legal hold information unavailable for this role. Release is checked again when submitted.",
          "Informations indisponibles pour ce rôle. La remise reste soumise aux contrôles indépendants.")}</p>:
        holds.length===0?<p className={styles.hint}>
         {say("No recorded legal holds in this authorized record.","Aucune opposition légale enregistrée dans ce dossier.")}</p>:
        <ul className={styles.eventList}>{holds.map(x=><li key={x.holdId}>
         {x.active?say("ACTIVE HOLD","OPPOSITION ACTIVE"):say("Rescinded","Levée")} ·
         {codeText(x.reasonCode)} · {x.authorityRef} · {readableDate(x.orderedAt)}
        </li>)}</ul>}
       {screen==="M27-S04"&&(()=>{
        const review=approvals.find(x=>x.stage==="REVIEW"),authorize=approvals.find(x=>x.stage==="AUTHORIZE");
        const distinct=!!review&&!!authorize&&review.actorId!==authorize.actorId;
        const noHold=holds!==null&&holds.every(x=>!x.active);
        const row=(ok:boolean|null,en:string,fr:string)=><li key={en}>{ok===null?say("Unknown","Inconnu"):ok?say("Done","Fait"):say("Pending","En attente")} · {say(en,fr)}</li>;
        return <>
         <h3>{say("Release dual-check status","État du double contrôle de remise")}</h3>
         <ul className={styles.eventList} aria-label={say("Release checklist","Liste de contrôle de la remise")}>
          {row(!!review,"First independent review recorded","Premier examen indépendant enregistré")}
          {row(!!authorize,"Second authorization recorded","Seconde autorisation enregistrée")}
          {row(review&&authorize?distinct:false,"Reviewer and authorizer are different people","Examinateur et autorisateur sont deux personnes différentes")}
          {row(holds===null?null:noHold,"No active legal hold","Aucune opposition légale active")}
         </ul>
         <p className={styles.hint}>{say("This list only reflects stored approvals. Every condition, the identity evidence and the patient register identity are checked again when you submit.",
          "Cette liste reflète seulement les approbations enregistrées. Chaque condition est vérifiée à nouveau, ainsi que les preuves d'identité et l'identité au registre des patients à la soumission.")}</p>
        </>;
       })()}
       <h3>{say("Independent release approvals","Approbations indépendantes")}</h3>
       {unread.approvals?unreadList(unread.approvals):approvals.length===0?<p className={styles.hint}>
        {say("No approved release reviews visible to this role.","Aucune approbation accessible à ce rôle.")}</p>:
        <ul className={styles.eventList}>{approvals.map(x=><li key={x.stage}>
         {codeText(x.stage)} · {person(x.actorId)} · v{x.caseVersion} · {readableDate(x.createdAt)}</li>)}</ul>}
      </>}
      {screen==="M27-S05"&&<>
       <h3>{say("Authorized audit history","Historique d'audit autorisé")}</h3>
       {unread.audits?unreadList(unread.audits):audits.length===0?<p className={styles.hint}>{say("No audit events are recorded for this case.",
        "Aucun événement d'audit n'est enregistré pour ce dossier.")}</p>:
        <ul className={styles.eventList}>{audits.map(x=><li key={x.version}>
         v{x.version} · {codeText(x.action)} · {readableDate(x.occurredAt)}</li>)}</ul>}
       {!record&&recordFailure&&<><h3>{say("Custody and release record (preview)","Registre de garde et de remise (aperçu)")}</h3><UnreadList failure={recordFailure}/></>}
       {record&&<section className={styles.record+" print-marked"} aria-label={say("Custody and release record (sample)","Registre de garde et de remise (exemple)")}>
        <PrintMark id="P17" title="Custody and release record" titleFr="Registre de garde et de remise" locale={language} reference={record.caseId+" v"+record.version}/><PagePaper doc={custodyDoc(record)} lang={language}/>
        <p className={styles.watermark} role="note">{say("SAMPLE ONLY - not an issued or signed document","EXEMPLE UNIQUEMENT - document ni émis ni signé")}</p>
        <h3>{say("Custody and release record (preview)","Registre de garde et de remise (aperçu)")}</h3>
        <dl className={styles.facts}>{recordFacts(record).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className={styles.hint}>{notUntil(record)}</p>
        <button type="button" className={actions.secondary+" "+styles.quiet} aria-haspopup="dialog" onClick={()=>printDocument(custodyDoc(record),language)}><Printer size={18} aria-hidden="true"/>{say("Print sample preview","Imprimer l'aperçu (exemple)")}</button>
       </section>}
       {selected.state==="RELEASED"&&<p className={styles.legal}>
        {say("Release recorded with immutable custody and two independent approvals. A legally signed printable certificate remains subject to the approved hospital document/signature integration.",
         "Remise enregistrée avec historique de garde et double approbation. Le certificat officiel signé dépend de l'intégration documentaire autorisée.")}
       </p>}
      </>}
     </section>:<section className={styles.panel}>
      <h2>{say("Choose a record","Sélectionner un dossier")}</h2>
      <p>{say("Open a verified case from the register.","Ouvrez un dossier vérifié dans le registre.")}</p>
      {screen!=="M27-S02"&&intakeScreen&&<p>{say("New arrivals are recorded on this screen: ","Les nouvelles admissions s'enregistrent sur cet écran : ")}
       <Link href={screenPath(intakeScreen.id)+"#app-content"} onClick={event=>workspaceNavigationIntent(event,screenPath(intakeScreen.id))}>{say(intakeScreen.name,intakeScreen.nameFr)}</Link></p>}
     </section>}
   </div>
  </div>}
  {state==="authorized"&&screen==="M27-S01"&&<EvidencePanel module="M27" lang={language}/>}
  {state==="authorized"&&screen==="M27-S01"&&<ModuleSettingsPanel base="/api/operations/proxy/M27/facility-settings" lang={language}/>}
 </section>;
}
