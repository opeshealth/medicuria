/** M17 package screens P01-P08 (UIUX v1.1 lines 741-764). Field groups are the specification's input groups, nothing more:
 * no protocol, scale, chart, score, threshold or regimen is defined here. Every value is clinician-authored free text. */
export type Stage="ASSESSMENT"|"TREATMENT"|"FOLLOWUP";
export type Group={en:string;fr:string};
export type PackageScreen={id:string;packageCode:string;stage:Stage;groups:Group[];en:string;fr:string};
const g=(en:string,fr:string):Group=>({en,fr});
const pkgs:{p:string;code:string;en:string;fr:string;groups:[Group[],Group[],Group[]]}[]=[
 {p:"P01",code:"OBGYN",en:"Obstetrics and gynecology",fr:"Obstétrique et gynécologie",groups:[
  [g("Pregnancy episode","Épisode de grossesse"),g("Dating source","Source de datation"),g("Obstetric history","Antécédents obstétricaux"),g("Antenatal observations","Observations prénatales"),g("Approved care pathway","Parcours de soins approuvé")],
  [g("Maternal and fetal observations","Observations maternelles et fœtales"),g("Labour events or gynecologic procedure","Événements du travail ou acte gynécologique"),g("Team and timing","Équipe et horaires")],
  [g("Postnatal or gynecologic outcomes","Résultats postnatals ou gynécologiques"),g("Newborn link where applicable","Lien avec le nouveau-né le cas échéant"),g("Follow-up and escalation","Suivi et escalade")]]},
 {p:"P02",code:"PEDIATRICS_NEONATOLOGY",en:"Pediatrics and neonatology",fr:"Pédiatrie et néonatologie",groups:[
  [g("Guardian authority","Autorité du tuteur"),g("Birth history","Antécédents de naissance"),g("Age calculation","Calcul de l'âge"),g("Growth measurements","Mesures de croissance"),g("Approved charts","Courbes approuvées")],
  [g("Weight source and time","Source et heure du poids"),g("Feeding","Alimentation"),g("Development","Développement"),g("Neonatal observations","Observations néonatales"),g("Shared treatment orders","Prescriptions de traitement partagées")],
  [g("Growth trend","Tendance de croissance"),g("Immunization record sources","Sources du carnet de vaccination"),g("Developmental follow-up","Suivi du développement"),g("Guardian instructions","Consignes au tuteur")]]},
 {p:"P03",code:"CARDIOLOGY",en:"Cardiology",fr:"Cardiologie",groups:[
  [g("Cardiac history","Antécédents cardiaques"),g("Symptoms","Symptômes"),g("Observations","Observations"),g("Investigations","Examens"),g("Approved assessments","Évaluations approuvées")],
  [g("ECG or study references","Références d'ECG ou d'examens"),g("Procedure details","Détails de l'acte"),g("Shared orders","Prescriptions partagées"),g("Monitoring","Surveillance")],
  [g("Symptoms","Symptômes"),g("Outcomes","Résultats"),g("Monitoring plan","Plan de surveillance"),g("Follow-up","Suivi")]]},
 {p:"P04",code:"DENTISTRY",en:"Dentistry",fr:"Dentisterie",groups:[
  [g("Tooth notation system","Système de notation dentaire"),g("Odontogram","Odontogramme"),g("History","Antécédents"),g("Findings","Constatations"),g("Consent","Consentement")],
  [g("Tooth or surface","Dent ou surface"),g("Procedure","Acte"),g("Materials","Matériaux"),g("Local anesthesia reference","Référence de l'anesthésie locale"),g("Team","Équipe")],
  [g("Healing","Cicatrisation"),g("Complications","Complications"),g("Hygiene advice","Conseils d'hygiène"),g("Recall","Rappel")]]},
 {p:"P05",code:"DERMATOLOGY",en:"Dermatology",fr:"Dermatologie",groups:[
  [g("Lesion location","Localisation de la lésion"),g("Findings","Constatations"),g("Image consent","Consentement à l'image"),g("History","Antécédents"),g("Diagnosis","Diagnostic")],
  [g("Procedure","Acte"),g("Specimen link","Lien vers le prélèvement"),g("Shared orders","Prescriptions partagées"),g("Treatment record","Dossier de traitement")],
  [g("Lesion changes","Évolution de la lésion"),g("Treatment response","Réponse au traitement"),g("Images with consent","Images avec consentement"),g("Follow-up","Suivi")]]},
 {p:"P06",code:"ENDOCRINOLOGY_CHRONIC",en:"Endocrinology and chronic disease",fr:"Endocrinologie et maladies chroniques",groups:[
  [g("Condition","Affection"),g("Longitudinal markers","Marqueurs longitudinaux"),g("Relevant observations","Observations pertinentes"),g("Risk assessment","Évaluation du risque")],
  [g("Agreed goals","Objectifs convenus"),g("Shared medication orders","Prescriptions médicamenteuses partagées"),g("Education","Éducation"),g("Monitoring","Surveillance")],
  [g("Trends","Tendances"),g("Adherence discussion","Discussion sur l'observance"),g("Complications","Complications"),g("Follow-up","Suivi")]]},
 {p:"P07",code:"ONCOLOGY",en:"Oncology",fr:"Oncologie",groups:[
  [g("Diagnostic evidence","Éléments diagnostiques"),g("Pathology","Anatomopathologie"),g("Stage source","Source du stade"),g("Multidisciplinary decision","Décision multidisciplinaire"),g("Protocol","Protocole")],
  [g("Approved regimen reference","Référence du protocole thérapeutique approuvé"),g("Cycle","Cycle"),g("Prerequisites","Prérequis"),g("Independent checks","Contrôles indépendants"),g("Shared orders","Prescriptions partagées")],
  [g("Response criteria","Critères de réponse"),g("Toxicity assessment","Évaluation de la toxicité"),g("Supportive care","Soins de support"),g("Follow-up","Suivi")]]},
 {p:"P08",code:"REHABILITATION",en:"Rehabilitation",fr:"Réadaptation",groups:[
  [g("Functional status","État fonctionnel"),g("Approved assessment scales","Échelles d'évaluation approuvées"),g("Goals","Objectifs"),g("Precautions","Précautions")],
  [g("Session plan","Plan de séance"),g("Intervention","Intervention"),g("Assistance","Assistance"),g("Tolerance","Tolérance"),g("Therapist","Thérapeute")],
  [g("Functional change","Évolution fonctionnelle"),g("Goals","Objectifs"),g("Aids","Aides techniques"),g("Home plan","Programme à domicile"),g("Discharge readiness","Aptitude à la sortie")]]}
];
const stages:{s:string;stage:Stage;en:string;fr:string}[]=[
 {s:"S01",stage:"ASSESSMENT",en:"assessment",fr:"évaluation"},{s:"S02",stage:"TREATMENT",en:"treatment record",fr:"dossier de traitement"},{s:"S03",stage:"FOLLOWUP",en:"follow-up",fr:"suivi"}];
export const PACKAGE_SCREENS:PackageScreen[]=pkgs.flatMap(p=>stages.map((st,i)=>({
 id:"M17-"+p.p+"-"+st.s,packageCode:p.code,stage:st.stage,groups:p.groups[i],en:p.en+" "+st.en,fr:p.fr+" : "+st.fr})));
/** Staff name of a package code. A code without package screens is shown as words, never hidden. */
export function packageName(code:string,lang:"en"|"fr"){
 const found=pkgs.find(p=>p.code===code);
 return found?found[lang]:code.charAt(0)+code.slice(1).toLowerCase().replaceAll("_"," ");
}
export function packageScreen(id:string){return PACKAGE_SCREENS.find(s=>s.id===id)??null;}
/** Assessment kind stored by the server per stage: a record type, not a clinical classification. */
export const KIND:Record<Stage,string>={ASSESSMENT:"SPECIALTY_ASSESSMENT",TREATMENT:"SPECIALTY_TREATMENT_RECORD",FOLLOWUP:"SPECIALTY_FOLLOWUP_RECORD"};
/** Lines only for fields the clinician filled in; "" when nothing was entered (the action is then refused). */
export function composeRecord(groups:Group[],values:Record<number,string>,lang:"en"|"fr"){
 return groups.map((x,i)=>[x[lang],(values[i]??"").trim()] as const).filter(([,v])=>v).map(([l,v])=>l+": "+v).join("\n");
}
/** Why the primary action is refused, or null. The server re-checks all of it. */
export function refusal(stage:Stage,packageActive:boolean,status:string|null):"no_package"|"no_episode"|"closed"|"treatment_not_started"|null{
 if(!packageActive)return "no_package";
 if(!status)return "no_episode";
 if(status==="CLOSED"||status==="CANCELLED")return "closed";
 if(stage!=="ASSESSMENT"&&status!=="TREATMENT_FOLLOWUP")return "treatment_not_started";
 return null;
}
