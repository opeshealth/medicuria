/**
 * The usual entries a theatre starts with, so a new hospital does not type them one by one: rooms, common operations, the WHO Surgical Safety
 * Checklist (2009) in short lines, the counted items, the anaesthesia readings, the recovery checks and where patients go afterwards.
 * They are only proposed: another person approves every entry before a theatre page uses it, and the hospital changes or retires any of them.
 */
export type StandardEntry={kind:string;code:string;phase?:"SIGN_IN"|"TIME_OUT"|"SIGN_OUT";labelEn:string;labelFr:string;requiresLaterality?:boolean;usualMinutes?:number};
const many=(kind:string,rows:[string,string,string][],phase?:StandardEntry["phase"]):StandardEntry[]=>rows.map(([code,labelEn,labelFr])=>({kind,code,labelEn,labelFr,...(phase?{phase}:{})}));
export const STANDARD_LIST:readonly StandardEntry[]=[
 ...many("ROOM",[["ROOM_1","Theatre room 1","Salle d’opération 1"],["ROOM_2","Theatre room 2","Salle d’opération 2"]]),
 {kind:"PROCEDURE",code:"CAESAREAN",labelEn:"Caesarean section",labelFr:"Césarienne",usualMinutes:60},
 {kind:"PROCEDURE",code:"APPENDICECTOMY",labelEn:"Appendicectomy",labelFr:"Appendicectomie",usualMinutes:60},
 {kind:"PROCEDURE",code:"HERNIA_REPAIR",labelEn:"Inguinal hernia repair",labelFr:"Cure de hernie inguinale",usualMinutes:60,requiresLaterality:true},
 {kind:"PROCEDURE",code:"LAPAROTOMY",labelEn:"Exploratory laparotomy",labelFr:"Laparotomie exploratrice",usualMinutes:120},
 ...many("CHECKLIST_ITEM",[["IN_IDENTITY","Identity, site, procedure and consent confirmed","Identité, site, intervention et consentement confirmés"],["IN_SITE","Site marked","Site marqué"],
  ["IN_MACHINE","Anaesthesia machine and medicines checked","Appareil et médicaments d’anesthésie vérifiés"],["IN_OXIMETER","Pulse oximeter on and working","Oxymètre en place et en marche"],
  ["IN_ALLERGY","Known allergy checked","Allergie connue vérifiée"],["IN_AIRWAY","Difficult airway or aspiration risk checked","Risque d’intubation difficile ou d’inhalation vérifié"],["IN_BLOOD_LOSS","Risk of heavy blood loss checked","Risque de saignement important vérifié"]],"SIGN_IN"),
 ...many("CHECKLIST_ITEM",[["TO_TEAM","Team introduced by name and role","Équipe présentée par nom et rôle"],["TO_PATIENT","Patient, site and procedure confirmed aloud","Patient, site et intervention confirmés à voix haute"],
  ["TO_ANTIBIOTIC","Antibiotic given in the last 60 minutes","Antibiotique donné dans les 60 dernières minutes"],["TO_EVENTS","Critical steps and concerns discussed","Étapes critiques et inquiétudes discutées"],["TO_IMAGES","Essential images displayed","Images essentielles affichées"]],"TIME_OUT"),
 ...many("CHECKLIST_ITEM",[["OUT_PROCEDURE","Name of the procedure recorded","Nom de l’intervention noté"],["OUT_COUNTS","Instrument, swab and needle counts correct","Comptes d’instruments, compresses et aiguilles exacts"],
  ["OUT_SPECIMEN","Specimens labelled with the patient's name","Prélèvements étiquetés au nom du patient"],["OUT_EQUIPMENT","Equipment problems reported","Problèmes de matériel signalés"],["OUT_RECOVERY","Concerns for recovery discussed","Points à surveiller au réveil discutés"]],"SIGN_OUT"),
 ...many("COUNT_ITEM",[["SWABS","Swabs","Compresses"],["NEEDLES","Needles","Aiguilles"],["INSTRUMENTS","Instruments","Instruments"]]),
 ...many("MONITORING_FIELD",[["PULSE","Pulse","Pouls"],["BLOOD_PRESSURE","Blood pressure","Tension artérielle"],["SPO2","Oxygen (SpO2)","Oxygène (SpO2)"]]),
 ...many("RECOVERY_CRITERION",[["AWAKE","Awake and answers","Éveillé et répond"],["BREATHING","Breathes well, oxygen stable","Respire bien, oxygène stable"],["CIRCULATION","Pulse and pressure stable","Pouls et tension stables"],["PAIN_CONTROLLED","Pain controlled","Douleur contrôlée"],["NO_BLEEDING","No bleeding","Pas de saignement"]]),
 ...many("DESTINATION",[["SURGICAL_WARD","Surgical ward","Service de chirurgie"],["MATERNITY_WARD","Maternity ward","Service de maternité"],["INTENSIVE_CARE","Intensive care","Soins intensifs"]]),
 ...many("EMERGENCY_REASON",[["LIFE_AT_RISK","Life at risk","Risque vital"],["CANNOT_CONSENT","Patient cannot consent and no relative is present","Patient incapable de consentir, aucun proche présent"]]),
];
/** The standard entries of the kinds the hospital has nothing for yet: a kind it already began is its own, and is left alone. A retired entry counts as begun. */
export function standardToPropose(entries:readonly {kind:string;phase:string|null}[]):StandardEntry[]{
 const has=new Set(entries.map(e=>e.kind+"|"+(e.phase??"")));
 return STANDARD_LIST.filter(e=>!has.has(e.kind+"|"+(e.phase??"")));
}
/** The code of an entry from its English name: "Theatre room 1" gives THEATRE_ROOM_1. */
export function codeFromName(name:string):string{
 return name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[^A-Z]+/,"").slice(0,80).replace(/_+$/,"");
}
