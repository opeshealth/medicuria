import {isControlledName} from "../pharmacy/controlled-names.mjs";
/**
 * First-day clinical set-up: what a new hospital must have in force before allergies, prescriptions, dispensing, doses and imaging work, and the starting
 * content a person may propose for it. The content is the ordinary structure the services ask for (it comes from deploy/synthetic/e2e and init, without the
 * demonstration markers). Nothing here is approved: every item goes through the existing two-person commands of its service, which decide who may do what.
 * A number only the hospital can choose is an open field, never a suggestion.
 */
const w=(en,fr)=>({en,fr});
export const EVIDENCE="STANDARD-DEFAULT-TO-BE-CONFIRMED-BY-THE-HOSPITAL",SOURCE="Standard default, to be confirmed by the hospital";
export const RULES_KEY="HOSPITAL-MEDICINE-RULES";
const PHARMACIST=w("Pharmacist","Pharmacien"),HEAD_PHARMACIST=w("Head pharmacist","Pharmacien responsable du service"),OTHER_PHARMACIST=w("Another pharmacist","Un autre pharmacien");
const RADIOLOGIST=w("Radiologist","Radiologue"),HEAD_RADIOLOGIST=w("Head radiologist","Radiologue responsable du service");

const input=(inputId,sourceModule,sourceField,affectsDecisions)=>({inputId,sourceModule,sourceField,affectsDecisions,freshnessRuleRef:null,asyncAllowed:false});
/** Only inputs the services themselves write; no age limit is stated. */
const SAFETY_INPUTS={inputs:[
 input("m07.allergy_status","M07","allergy_list.state",["prescribing_check","dose_administration_check"]),
 input("medication.active_orders","M08","medication_order.status",["prescribing_check","dose_administration_check"]),
 input("medication.reconciled_history","M08","medication_reconciliation.status",["prescribing_check"]),
 input("m09.dose_event","M09","medication_dose.outcome",["dose_administration_check"])]};
const LABELS={
 WRISTBAND_SCANNED:w("Wristband scanned","Bracelet scanné"),NAME_AND_BIRTH_DATE_CHECKED:w("Name and date of birth checked","Nom et date de naissance vérifiés"),
 MEDICINE_NOT_AVAILABLE:w("Medicine not available","Médicament non disponible"),PATIENT_AWAY_FROM_WARD:w("Patient away from the ward","Patient absent du service"),
 OTHER_REASON_NOT_GIVEN:w("Another reason","Autre motif"),PATIENT_REFUSED_DOSE:w("Patient refused","Refus du patient"),FAMILY_REFUSED_DOSE:w("Parent or family refused","Refus du parent ou de la famille"),
 HELD_ON_PRESCRIBER_ADVICE:w("Held on the prescriber’s advice","Suspendu sur avis du prescripteur"),HELD_FOR_PATIENT_CONDITION:w("Held because of the patient’s condition","Suspendu en raison de l’état du patient"),
 PATIENT_NIL_BY_MOUTH:w("Patient is nil by mouth","Patient à jeun"),ENTRY_ERROR:w("Entry error","Erreur de saisie"),MEDICINE_ARRIVED_LATE:w("Medicine arrived late","Médicament arrivé en retard"),
 PATIENT_WAS_AWAY:w("Patient was away","Patient absent à l’heure prévue"),NURSE_WITH_ANOTHER_PATIENT:w("Nurse was with another patient","Infirmier auprès d’un autre patient")};
const REASONS={OMITTED:["MEDICINE_NOT_AVAILABLE","PATIENT_AWAY_FROM_WARD","OTHER_REASON_NOT_GIVEN"],REFUSED:["PATIENT_REFUSED_DOSE","FAMILY_REFUSED_DOSE"],
 HELD:["HELD_ON_PRESCRIBER_ADVICE","HELD_FOR_PATIENT_CONDITION","PATIENT_NIL_BY_MOUTH"],CORRECTION:["ENTRY_ERROR"],LATE:["MEDICINE_ARRIVED_LATE","PATIENT_WAS_AWAY","NURSE_WITH_ANOTHER_PATIENT"]};

const minutes=(v,min)=>/^\d{1,5}$/.test(String(v??"").trim())&&Number(v)>=min?Number(v)*60:null;
const ASK_HOSPITAL=w("The hospital decides this number; none is suggested.","L’hôpital décide de ce nombre ; aucun n’est proposé.");
const min=(name,en,fr,least)=>({name,label:w(en,fr),hint:ASK_HOSPITAL,least});
const POLICY_FIELDS=[
 min("early","Minutes a dose may be given early","Minutes d’avance permises pour une dose",0),min("late","Minutes a dose may be given late","Minutes de retard permises pour une dose",0),
 min("lateReason","Minutes after the dose was given when a reason for recording late is asked","Minutes après l’administration où un motif de saisie tardive est demandé",1),min("checkValid","Minutes a bedside check stays valid","Minutes de validité d’un contrôle au chevet",1),
 {name:"privilege",label:w("Code of the privilege that allows a person to give medicines","Code du privilège qui autorise une personne à donner les médicaments"),hint:w("The code your hospital writes in the register of practitioners, in capital letters, for example the one already granted to the nurses.","Le code que votre hôpital inscrit au registre des praticiens, en majuscules, par exemple celui déjà accordé aux infirmiers."),code:true}];
/** The dose policy, or the names of the fields still to fill in. Two-person checks are on. */
function dosePolicy(form,ctx){
 const early=minutes(form.early,0),late=minutes(form.late,0),lateEntry=minutes(form.lateReason,1),valid=minutes(form.checkValid,1),privilege=String(form.privilege??"").trim();
 const missing=[["early",early],["late",late],["lateReason",lateEntry],["checkValid",valid],["privilege",/^[A-Z][A-Z0-9_]{2,63}$/.test(privilege)?1:null]].filter(([,v])=>v===null).map(([k])=>k);
 if(missing.length)return {missing};
 return {body:{requiredSafetyInputIds:["m07.allergy_status"],identityMethods:["WRISTBAND_SCANNED","NAME_AND_BIRTH_DATE_CHECKED"],manualIdentityMethods:["NAME_AND_BIRTH_DATE_CHECKED"],
  doseUnitSystems:[ctx.units],routeSystems:[ctx.routes],siteSystems:[],checkValidSeconds:valid,earlyToleranceSeconds:early,lateToleranceSeconds:late,lateEntryAfterSeconds:lateEntry,
  witnessRequiredFlags:["HIGH_ALERT"],correctionWitnessRequired:true,requiredPrivilegeCodes:[privilege],labels:LABELS,reasonCodes:REASONS,escalationRequiredOutcomes:[],downtimeProcedureRef:null}};
}

const safety=(id,kind,title,stops,body)=>({id,service:"safety",kind,title,stops,proposer:PHARMACIST,approver:HEAD_PHARMACIST,propose:"safety:config:propose",approve:"safety:config:approve",content:()=>({body})});
const pharmacy=(id,kind,key,title,stops,body)=>({id,service:"pharmacy",kind,key,title,stops,proposer:PHARMACIST,approver:OTHER_PHARMACIST,propose:"pharmacy.config.propose",approve:"pharmacy.config.review",content:()=>({body})});
const imaging=(id,kind,key,title,stops,body)=>({id,service:"imaging",kind,key,title,stops,proposer:RADIOLOGIST,approver:HEAD_RADIOLOGIST,propose:"imaging:config-draft",approve:"imaging:config-approve",content:()=>({body})});
const TIMING_HINT=w("Standard default. It is a working limit, not a dose rule; change it if needed.","Valeur standard. C’est un délai de travail, pas une règle de dose ; modifiez-la au besoin.");
const STOCK=w("Recording this kind of stock movement","L’enregistrement de ce type de mouvement de stock");
export const GROUPS=[
 {id:"allergy",title:w("Allergies and safety information","Allergies et informations de sécurité")},{id:"prescribing",title:w("Prescribing","Prescription")},{id:"pharmacy",title:w("Pharmacy","Pharmacie")},
 {id:"doses",title:w("Giving medicines","Administration des médicaments")},{id:"imaging",title:w("Imaging","Imagerie")},{id:"laboratory",title:w("Laboratory","Laboratoire")}];
/**
 * What a first day also needs and is written on its own page, because only the hospital knows the content. module: the link is for the jobs that open
 * that part. kind: the state is read like the items above.
 */
export const LINKS=[
 {id:"kitchen-codes",kind:"M07_FEED_CODE_MAP",module:"M07",href:"/workforce/allergies/allergy-status-correction?part=config",title:w("Allergy names translated for the kitchen","Noms d’allergies traduits pour la cuisine"),
  text:w("The hospital writes which kitchen code stands for each allergy of its list. Until then the kitchen reads the allergy in words and a person confirms the diet.","L’hôpital écrit quel code de cuisine correspond à chaque allergie de sa liste. D’ici là, la cuisine lit l’allergie en toutes lettres et une personne confirme le régime."),proposer:PHARMACIST,approver:HEAD_PHARMACIST},
 {id:"blood-bank",module:"M15",href:"/workforce/blood-bank/blood-unit-intake-and-screening?classic=1&section=rules",title:w("Blood bank rules","Règles de la banque de sang"),
  text:w("Storage places, screening tests and blood groups. No unit can be received or given before they are in force.","Lieux de stockage, tests de dépistage et groupes sanguins. Aucune poche ne peut être reçue ni donnée avant leur entrée en vigueur."),
  proposer:w("Blood bank scientist","Technicien de la banque de sang"),approver:w("Head of the blood bank","Responsable de la banque de sang")},
 {id:"theatre",module:"M14",href:"/workforce/surgery/theatre-schedule?view=settings",title:w("Theatre settings","Paramètres du bloc opératoire"),
  text:w("Theatres, procedures and the safety checklist. No operation can be booked before they are in force.","Salles, actes et liste de contrôle de sécurité. Aucune opération ne peut être programmée avant leur entrée en vigueur."),
  proposer:w("Theatre nurse","Infirmier de bloc"),approver:w("Surgeon, head of department","Chirurgien, responsable du service")}];
export const ITEMS=[
 {group:"allergy",...safety("safety-inputs","SAFETY_INPUT_REGISTRY",w("List of required safety information","Liste des informations de sécurité exigées"),w("Recording an allergy status, sending a prescription and giving a dose","L’enregistrement des allergies, l’envoi d’une prescription et l’administration d’une dose"),SAFETY_INPUTS)},
 // The list that comes with Medicuria (V1402) accepts every list published in this hospital. A list of its own must name each one, so a proposal from here would
 // only make it narrower, and an allergy to a medicine of the hospital's list would be refused. It is therefore never proposed here.
 {group:"allergy",...safety("allergy-terms","M07_TERMINOLOGY_BINDINGS",w("Accepted allergy names","Noms d’allergies acceptés"),w("Recording an allergy","L’enregistrement d’une allergie"),null),content:()=>({waitsFor:"nothing"}),
  comesWith:w("It comes with Medicuria and is in force: every allergy, medicine and reaction list published in this hospital is accepted. There is nothing to propose.","Elle est fournie avec Medicuria et en vigueur : toutes les listes d’allergies, de médicaments et de réactions publiées dans cet hôpital sont acceptées. Il n’y a rien à proposer."),
  narrows:w("Only the lists named here are accepted once this is in force. An allergy to a medicine of another list is then refused. Without it, every list published in this hospital is accepted.","Une fois en vigueur, seules les listes nommées ici sont acceptées. Une allergie à un médicament d’une autre liste est alors refusée. Sans elle, toutes les listes publiées dans cet hôpital sont acceptées.")},
 // Every current allergy and intolerance goes to the kitchen, also one that is not confirmed yet: leaving one out is the dangerous side.
 {group:"allergy",...safety("kitchen-feed","M07_FEED_POLICY",w("Allergies sent to the kitchen","Allergies transmises à la cuisine"),w("The automatic comparison of a meal with the patient’s allergies; the kitchen reads the words of the record meanwhile","La comparaison automatique d’un repas avec les allergies du patient ; la cuisine lit entre-temps les mots du dossier"),
  {consumer:"M26",includeTypes:["allergy","intolerance"],includeClinicalStatuses:["active"],includeVerificationStatuses:["unconfirmed","presumed","confirmed"]})},
 {group:"prescribing",id:"rule-package",service:"medication",kind:"M08_RULE_PACKAGE",title:w("Prescribing safety rules in use","Règles de sécurité de prescription utilisées"),stops:w("Authorising a prescription","L’autorisation d’une prescription"),
  proposer:PHARMACIST,approver:HEAD_PHARMACIST,propose:"medication:config:propose",approve:"medication:config:approve",
  content:(_,ctx)=>ctx.rulesKey?{body:{requiredInputIds:["m07.allergy_status"],rules:[{m30PackageKey:ctx.rulesKey}],overrideReasonCodes:["BENEFIT_OUTWEIGHS_RISK","NO_SUITABLE_ALTERNATIVE","TOLERATED_BEFORE"]}}:{waitsFor:"rules-content"}},
 {group:"prescribing",id:"release-policy",service:"medication",kind:"M08_RELEASE_POLICY",title:w("Time a release request stays valid","Durée de validité d’une demande de délivrance"),stops:w("Dispensing a prescription","La délivrance d’une prescription"),
  proposer:PHARMACIST,approver:HEAD_PHARMACIST,propose:"medication:config:propose",approve:"medication:config:approve",
  fields:[{name:"ttl",label:w("Minutes the request stays valid (1 to 1440)","Minutes de validité de la demande (1 à 1440)"),hint:w("Standard default 60 minutes. It is a technical limit, not a dose rule; change it if needed.","Valeur standard 60 minutes. C’est une limite technique, pas une règle de dose ; modifiez-la au besoin."),value:"60",least:1}],
  content:form=>{const s=minutes(form.ttl,1);return s===null||s>86400?{missing:["ttl"]}:{body:{ticketTtlSeconds:s}};}},
 {group:"pharmacy",...pharmacy("recipient-checks","RECIPIENT_CHECKS","DEFAULT",w("Checks on the person who receives","Contrôles de la personne qui reçoit"),w("Handing a medicine over","La remise d’un médicament"),{codes:["NAME_CHECKED","BIRTH_DATE_CHECKED"]})},
 {group:"pharmacy",...pharmacy("preparation-checks","PREPARATION_CHECKS","DEFAULT",w("Pharmacist’s preparation checks","Contrôles de préparation du pharmacien"),w("Checking a prepared medicine","Le contrôle d’un médicament préparé"),{codes:["PRODUCT_CHECKED","LABEL_CHECKED"]})},
 {group:"pharmacy",...pharmacy("release-timing","RELEASE_TIMING","DEFAULT",w("Time before an unconfirmed release is reported","Délai avant de signaler une délivrance non confirmée"),w("Following up a release that was not confirmed","Le suivi d’une délivrance non confirmée"),null),
  fields:[{name:"report",label:w("Minutes before it is reported","Minutes avant le signalement"),hint:TIMING_HINT,value:"60",least:1},{name:"escalate",label:w("Minutes before it is passed on to the person in charge","Minutes avant la transmission au responsable"),hint:TIMING_HINT,value:"120",least:1}],
  content:form=>{const a=minutes(form.report,1),b=minutes(form.escalate,1);return a===null||b===null||b<a?{missing:["report","escalate"]}:{body:{unconfirmedExceptionSeconds:a,escalationSeconds:b}};}},
 {group:"pharmacy",...pharmacy("reasons-receipt","MOVEMENT_REASONS","RECEIPT",w("Reasons: receipt","Motifs : réception"),STOCK,{codes:["SUPPLIER_DELIVERY","OPENING_STOCK","TRANSFER_IN"]})},
 {group:"pharmacy",...pharmacy("reasons-return","MOVEMENT_REASONS","RETURN",w("Reasons: return","Motifs : retour"),STOCK,{codes:["WARD_RETURN","RETURN"]})},
 {group:"pharmacy",...pharmacy("reasons-in","MOVEMENT_REASONS","ADJUST_IN",w("Reasons: stock corrected upwards","Motifs : stock corrigé à la hausse"),STOCK,{codes:["COUNT_GAIN","STOCK_CORRECTION"]})},
 {group:"pharmacy",...pharmacy("reasons-out","MOVEMENT_REASONS","ADJUST_OUT",w("Reasons: stock corrected downwards","Motifs : stock corrigé à la baisse"),STOCK,{codes:["COUNT_LOSS","EXPIRED","DAMAGED","LOST","RETURN_TO_SUPPLIER","TRANSFER_OUT","STOCK_CORRECTION"]})},
 {group:"doses",id:"dose-policy",service:"policy",kind:"POLICY",title:w("Rules for giving medicines","Règles d’administration des médicaments"),stops:w("Checking and giving any dose","Le contrôle et l’administration de toute dose"),
  proposer:PHARMACIST,approver:HEAD_PHARMACIST,propose:"medication:policy:propose",approve:"medication:policy:approve",fields:POLICY_FIELDS,content:(form,ctx)=>!ctx.units||!ctx.routes?{waitsFor:"rules-content"}:dosePolicy(form,ctx)},
 {group:"imaging",...imaging("screening-dx","SCREENING_PROTOCOL","DX",w("X-ray: questions before the examination","Radiographie : questions avant l’examen"),w("Requesting an X-ray","La demande d’une radiographie"),{title:"X-ray screening",source:SOURCE,questions:[{code:"PREGNANCY",en:"Could the patient be pregnant?",fr:"La patiente pourrait-elle être enceinte ?"}]})},
 {group:"imaging",...imaging("screening-us","SCREENING_PROTOCOL","US",w("Ultrasound: questions before the examination","Échographie : questions avant l’examen"),w("Requesting an ultrasound","La demande d’une échographie"),{title:"Ultrasound screening",source:SOURCE,questions:[{code:"PREPARATION",en:"Preparation instructions followed?",fr:"Consignes de préparation suivies ?"}]})},
 {group:"imaging",...imaging("report-dx","REPORT_TEMPLATE","DX",w("X-ray: report template","Radiographie : modèle de compte rendu"),w("Writing an X-ray report","La rédaction d’un compte rendu de radiographie"),{title:"X-ray report",sections:"Findings, Impression, Comparison",source:SOURCE})},
 {group:"imaging",...imaging("report-us","REPORT_TEMPLATE","US",w("Ultrasound: report template","Échographie : modèle de compte rendu"),w("Writing an ultrasound report","La rédaction d’un compte rendu d’échographie"),{title:"Ultrasound report",sections:"Findings, Impression, Comparison",source:SOURCE})},
 ...[["HAEMOLYSED",w("Haemolysed specimen","Échantillon hémolysé")],["INSUFFICIENT_VOLUME",w("Insufficient volume","Volume insuffisant")]].map(([code,title])=>({group:"laboratory",id:"reject-"+code.toLowerCase(),service:"lab",kind:"REJECTION_REASON",key:code,
  title:w("Rejection reason: "+title.en.toLowerCase(),"Motif de rejet : "+title.fr.toLowerCase()),stops:w("Rejecting a specimen for this reason","Le rejet d’un échantillon pour ce motif"),proposer:w("Laboratory manager or scientist","Responsable ou technicien du laboratoire"),approver:w("Laboratory manager, another person","Responsable du laboratoire, une autre personne"),
  propose:"lab:config_propose",approve:"lab:config_review",content:()=>({body:{reasonCode:code,display:title.en,sourceRef:SOURCE}})})),
];
const LISTS={safety:()=>"/api/allergies/config/versions",policy:()=>"/api/dose-administration/config/policies/versions",medication:()=>"/api/medication/proxy/configList",
 pharmacy:i=>"/api/pharmacy/proxy/config/"+i.kind,imaging:i=>i.kind==="REPORT_TEMPLATE"?"/api/imaging/proxy/config/report-templates":"/api/imaging/proxy/config/screening-protocols",lab:i=>"/api/lab/proxy/config/"+i.kind};
/** Where the versions of an item are read. */
export const listPath=item=>LISTS[item.service](item);

const parsed=v=>{if(typeof v!=="string")return v??null;try{return JSON.parse(v);}catch{return null;}};
/** The versions of one item, in one shape. null when the answer is not the list the service promises: an unreadable state is never "missing". */
export function versionsOf(item,answer){
 const rows=Array.isArray(answer)?answer:answer?.items??answer?.versions;
 if(!Array.isArray(rows))return null;
 const mine=rows.filter(r=>item.service==="policy"||(item.service==="safety"||item.service==="medication"?r.kind===item.kind:item.service==="lab"?r.reasonCode===item.key:r.configKey===item.key));
 return mine.map(r=>({id:String(r.configId??r.version??r.policyVersion),state:r.status==="ACTIVE"?"inForce":["DRAFT","PROPOSED"].includes(r.status)?"waiting":"past",
  mine:(r.proposedByMe===true||r.draftedByMe===true)&&r.ownProposalAllowed!==true,by:r.proposedBy??r.draftedBy??null,content:parsed(r.payload??r.body??r.content)??(item.service==="lab"?{reasonCode:r.reasonCode,display:r.display,sourceRef:r.sourceRef}:null)}));
}
/** Whether an item is settled: a version of the hospital is in force, or none is and the one that comes with Medicuria counts. */
export const settled=(item,s)=>!!s&&(s.state==="inForce"||!!item.comesWith);
/** missing, waiting or inForce; a proposal that would replace what is in force is still shown as waiting. */
export function stateOf(versions){
 const waiting=versions.filter(v=>v.state==="waiting"),inForce=versions.find(v=>v.state==="inForce")??null;
 return {state:inForce?"inForce":waiting.length?"waiting":"missing",waiting,inForce};
}
/** The proposal of one item: {path,body,command} or what is still needed. command: the body carries the command id. */
export function proposal(item,form,ctx){
 const c=item.content(form,ctx);
 if(!c.body)return c;
 switch(item.service){
  case "safety":return {path:"/api/allergies/config/"+item.kind,body:{evidenceRef:EVIDENCE,payload:c.body},command:true,content:c.body};
  case "policy":return {path:"/api/dose-administration/config/policies",body:{evidenceRef:EVIDENCE,payload:c.body},command:true,content:c.body};
  case "medication":return {path:"/api/medication/proxy/configPropose",body:{kind:item.kind,payload:c.body,evidenceRef:EVIDENCE},command:false,content:c.body};
  case "pharmacy":return {path:"/api/pharmacy/proxy/config/"+item.kind,body:{key:item.key,body:c.body,sourceCitation:SOURCE},command:false,content:c.body};
  case "imaging":return {path:"/api/imaging/proxy/config",body:{kind:item.kind,key:item.key,content:c.body},command:true,content:c.body};
  default:return {path:"/api/lab/proxy/config/"+item.kind,body:c.body,command:true,content:c.body};
 }
}
/** The decision on one waiting version. null: this service has no refusal; the proposal then simply stays unapproved. */
export function decision(item,id,approve,note){
 switch(item.service){
  case "safety":return approve?{path:`/api/allergies/config/${item.kind}/${id}/approve`,body:{},command:true}:null;
  case "policy":return approve?{path:`/api/dose-administration/config/policies/${id}/approve`,body:{},command:true}:null;
  case "medication":return approve?{path:`/api/medication/proxy/configApprove/${item.kind==="M08_RULE_PACKAGE"?"rules":"policy"}-${id}`,body:{},command:false}:null;
  case "pharmacy":return {path:`/api/pharmacy/proxy/config/versions/${id}/review`,body:{approve,note:approve?null:note},command:false};
  case "imaging":return {path:approve?`/api/imaging/proxy/config/${id}/approve`:`/api/imaging/proxy/config/${id}/retire`,body:{},command:false};
  default:return {path:`/api/lab/proxy/config/versions/${id}/review`,body:{decision:approve?"ACTIVATE":"REJECT",...(approve?{}:{note})},command:true};
 }
}
export const canRefuse=item=>decision(item,"0",false,"")!==null;
/** The published list the hospital already uses for units or routes (the one named so), or null when there is none yet. */
export function listSystem(systems,end){return systems.find(s=>s.effectiveVersion&&new RegExp("[:/]"+end+"$").test(s.systemUri))?.systemUri??null;}

/** Medicines on the hospital's list that the pharmacy cannot give yet: approved, and with no control rule in force or waiting. Names and forms exactly as loaded. */
export function withoutControl(entries,controls){
 const known=new Set(controls.filter(c=>["ACTIVE","PROPOSED"].includes(c.status)).map(c=>String(c.configKey).toUpperCase()));
 return entries.filter(e=>e.status==="APPROVED"&&!known.has(e.id.toUpperCase())&&!known.has(e.productCode.toUpperCase()));
}
/** One rule for one medicine. The largest quantity comes from the hospital; a controlled medicine always needs a witness. */
export function controlProposal(entry,{controlled:ticked,maxQty}){
 // A name on the fixed list is always controlled, also when nobody ticked it.
 const controlled=typeof ticked==="boolean"?ticked||isControlledName(entry.productDisplayEn,entry.productDisplayFr):ticked;
 const q=String(maxQty??"").trim();
 if(typeof controlled!=="boolean"||!/^\d{1,9}(\.\d{1,4})?$/.test(q)||Number(q)<=0)return null;
 return {path:"/api/pharmacy/proxy/config/PRODUCT_CONTROL",body:{key:entry.id.toUpperCase(),body:{controlled,witnessRequired:controlled,maxDispenseQuantity:q,unit:"UNIT"},sourceCitation:SOURCE},command:false};
}
