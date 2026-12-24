/** The registers of the hospital, by department, for the page that leads the hospital director to each of them. Links only: no figure and no read. */
type Pair=readonly [en:string,fr:string];
export type Group={id:string;name:Pair;icon:string};
export type Register={
 href:string;group:string;icon:string;name:Pair;line:Pair;
 /** The key of the shell's statuses that opens the page: a line whose area is refused or switched off is not shown. */
 area:string;
};

export const GROUPS:readonly Group[]=[
 {id:"theatre",name:["Theatre","Bloc opératoire"],icon:"Scissors"},
 {id:"blood",name:["Blood bank","Banque de sang"],icon:"Droplet"},
 {id:"clinics",name:["Specialty clinics and referrals","Consultations spécialisées et références"],icon:"Stethoscope"},
 {id:"support",name:["Transport, meals and mortuary","Transport, repas et morgue"],icon:"Truck"},
 {id:"equipment",name:["Equipment and devices","Équipements et appareils"],icon:"Wrench"},
 {id:"insurance",name:["Insurance and prices","Assurances et tarifs"],icon:"Banknote"},
 {id:"programmes",name:["Health programmes and national exchange","Programmes de santé et échanges nationaux"],icon:"HeartPulse"},
 {id:"staff",name:["Practitioners, staff and visitors","Praticiens, personnel et visiteurs"],icon:"Users"},
 {id:"rules",name:["Medicines and clinical rules","Médicaments et règles cliniques"],icon:"BookOpen"},
 {id:"digital",name:["Patient portal and offline work","Portail patient et travail hors ligne"],icon:"MonitorSmartphone"},
];

const r=(group:string,area:string,icon:string,href:string,name:Pair,line:Pair):Register=>({group,area,icon,href:"/workforce/"+href,name,line});
export const REGISTERS:readonly Register[]=[
 r("theatre","M14","CalendarDays","surgery/theatre-schedule",["Theatre schedule","Planning du bloc"],["Every operation planned, in progress and done.","Toutes les opérations prévues, en cours et terminées."]),
 r("theatre","M14","ClipboardList","surgery/registers",["Theatre registers","Registres du bloc"],["Operations, sterilisation, implants and incidents, to read and print.","Opérations, stérilisation, implants et incidents, à lire et à imprimer."]),

 r("blood","M15","Droplet","blood-bank/blood-unit-inventory",["Blood units","Poches de sang"],["The units in stock, their group and expiry date.","Les poches en stock, leur groupe et leur date de péremption."]),
 r("blood","M15","HeartHandshake","blood-bank/donors-and-collection",["Blood donors","Donneurs de sang"],["Donors and the blood they gave.","Les donneurs et leurs dons."]),
 r("blood","M15","ClipboardList","blood-bank/blood-requests",["Blood requests","Demandes de sang"],["What the departments asked for and what was reserved.","Ce que les services ont demandé et ce qui est réservé."]),
 r("blood","M15","PackageCheck","blood-bank/blood-unit-issue-and-return",["Blood issued and returned","Sang délivré et retourné"],["Units handed to the departments and brought back.","Les poches remises aux services et rapportées."]),
 r("blood","M15","TriangleAlert","blood-bank/transfusion-reactions",["Transfusion reactions","Réactions transfusionnelles"],["Reactions reported during or after a transfusion.","Les réactions signalées pendant ou après une transfusion."]),
 r("blood","M15","Trash2","blood-bank/discard-register",["Discarded blood","Sang éliminé"],["Units that were destroyed, with the reason.","Les poches détruites, avec le motif."]),

 r("clinics","M17","Baby","specialties/obstetrics-and-gynaecology",["Obstetrics and gynaecology","Obstétrique et gynécologie"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","Smile","specialties/paediatrics-and-neonatology",["Paediatrics and newborns","Pédiatrie et nouveau-nés"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","HeartPulse","specialties/cardiology",["Heart clinic","Consultation de cardiologie"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","Stethoscope","specialties/dentistry",["Dental clinic","Consultation dentaire"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","Hand","specialties/dermatology",["Skin clinic","Consultation de dermatologie"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","Activity","specialties/chronic-disease-and-endocrinology",["Long-term illness clinic","Consultation des maladies chroniques"],["Diabetes and other long-term illnesses.","Diabète et autres maladies de longue durée."]),
 r("clinics","M17","Ribbon","specialties/oncology",["Cancer clinic","Consultation d’oncologie"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M17","Accessibility","specialties/rehabilitation",["Rehabilitation","Rééducation"],["The records of this clinic.","Les dossiers de cette consultation."]),
 r("clinics","M16","ArrowRightLeft","referrals/referral-worklist",["Referrals","Références"],["Patients sent to and received from other hospitals.","Les patients adressés à d’autres hôpitaux et reçus d’eux."]),
 r("clinics","M16","CircleCheck","referrals/referral-follow-up-and-closure",["Referral follow-up","Suivi des références"],["What became of each patient who was referred.","Ce que devient chaque patient adressé."]),

 r("support","M25","Ambulance","transport/dispatch-board",["Vehicles on duty","Véhicules en service"],["Each vehicle and what it is doing now.","Chaque véhicule et sa course en cours."]),
 r("support","M25","ClipboardList","transport/transport-requests",["Transport requests","Demandes de transport"],["Who asked for a vehicle, and for whom.","Qui a demandé un véhicule, et pour qui."]),
 r("support","M25","Route","transport/trips-and-handover",["Trips","Courses"],["The trips made and the handover at arrival.","Les courses effectuées et la remise à l’arrivée."]),
 r("support","M25","Banknote","transport/trip-costs",["Trip costs","Coûts des courses"],["Fuel and other costs of each trip.","Le carburant et les autres frais de chaque course."]),
 r("support","M25","Clock","transport/delays-and-exceptions",["Transport delays","Retards de transport"],["Trips that were late or did not go as planned.","Les courses en retard ou qui ne se sont pas passées comme prévu."]),
 r("support","M25","Car","transport/fleet",["Vehicles","Parc de véhicules"],["The vehicles of the hospital and their insurance.","Les véhicules de l’hôpital et leur assurance."]),
 r("support","M26","Users","nutrition/patients-and-diets",["Patients and diets","Patients et régimes"],["Who eats what, by ward.","Qui mange quoi, par service."]),
 r("support","M26","ClipboardList","nutrition/diet-orders",["Diet orders","Prescriptions de régime"],["The diets ordered for the patients.","Les régimes prescrits aux patients."]),
 r("support","M26","ChefHat","nutrition/meal-production",["Meals prepared","Repas préparés"],["What the kitchen prepares, by ward and day.","Ce que la cuisine prépare, par service et par jour."]),
 r("support","M26","Utensils","nutrition/meal-delivery",["Meals delivered","Repas servis"],["The trays that reached the patients.","Les plateaux remis aux patients."]),
 r("support","M26","TriangleAlert","nutrition/kitchen-incidents",["Kitchen incidents","Incidents de cuisine"],["Problems reported about meals and food safety.","Les problèmes signalés sur les repas et l’hygiène alimentaire."]),
 r("support","M27","BookOpen","mortuary/mortuary-register",["Mortuary register","Registre de la morgue"],["The deceased in the care of the hospital.","Les défunts confiés à l’hôpital."]),
 r("support","M27","ArrowLeftRight","mortuary/storage-and-custody-transfer",["Mortuary storage","Conservation des corps"],["Where each body is kept and who moved it.","Où chaque corps est conservé et qui l’a déplacé."]),
 r("support","M27","FileCheck","mortuary/decedent-release-review",["Release of the deceased","Autorisations de remise"],["Releases asked for, approved and refused.","Les remises demandées, autorisées et refusées."]),
 r("support","M27","HeartHandshake","mortuary/decedent-handover-record",["Handover to the family","Remise à la famille"],["Who received the deceased, and when.","Qui a reçu le défunt, et quand."]),

 r("equipment","M23","Wrench","maintenance/equipment-register",["Equipment register","Registre des équipements"],["Every machine of the hospital and its state.","Chaque appareil de l’hôpital et son état."]),
 r("equipment","M23","ClipboardList","maintenance/work-orders",["Repairs","Réparations"],["Faults reported and the repairs under way.","Les pannes signalées et les réparations en cours."]),
 r("equipment","M23","History","maintenance/maintenance-records",["Maintenance history","Historique de maintenance"],["The work done on each machine.","Les travaux effectués sur chaque appareil."]),
 r("equipment","M23","CircleCheck","maintenance/return-to-service",["Out of service","Hors service"],["Machines stopped, and those put back to use.","Les appareils arrêtés et ceux remis en service."]),
 r("equipment","M36","MonitorSmartphone","devices/device-and-gateway-fleet",["Connected devices","Appareils connectés"],["Monitors and other devices that send readings.","Les moniteurs et autres appareils qui envoient des mesures."]),
 r("equipment","M36","ShieldAlert","devices/device-data-review-and-quarantine",["Device readings to check","Mesures à vérifier"],["Readings held back until someone checks them.","Les mesures retenues jusqu’à leur vérification."]),
 r("equipment","M36","Activity","devices/gateway-diagnostics",["Device connections","Connexion des appareils"],["Whether the devices reach the hospital’s system.","L’état de la liaison entre les appareils et le système."]),

 r("insurance","M20","Building2","insurance/desk/payers-and-plans",["Insurers","Assureurs"],["The insurers and plans the hospital works with.","Les assureurs et les formules acceptés par l’hôpital."]),
 r("insurance","M20","ShieldCheck","insurance/desk/eligibility",["Insurance cover","Prises en charge"],["Which patients are covered, and until when.","Quels patients sont couverts, et jusqu’à quand."]),
 r("insurance","M20","FileCheck","insurance/desk/authorisation-requests",["Insurer approvals","Accords préalables"],["Approvals asked from the insurers.","Les accords demandés aux assureurs."]),
 r("insurance","M20","FileText","insurance/desk/claim-preparation",["Claims","Demandes de remboursement"],["Claims being prepared for the insurers.","Les demandes en préparation pour les assureurs."]),
 r("insurance","M20","Send","insurance/desk/submission-and-answers",["Claims sent and answers","Envois et réponses"],["Claims sent and what the insurer answered.","Les demandes envoyées et la réponse de l’assureur."]),
 r("insurance","M20","Banknote","insurance/desk/appeals-and-settlement",["Appeals and payments","Recours et règlements"],["Refused claims, appeals and what was paid.","Les refus, les recours et ce qui a été payé."]),
 r("insurance","M19","Tags","billing/prices-and-billing-setup",["Prices","Tarifs"],["The prices of the hospital and the billing rules.","Les tarifs de l’hôpital et les règles de facturation."]),

 r("programmes","programmes","ChartColumn","programmes/malaria/malaria-overview",["Malaria","Paludisme"],["Tests, cases and results of the malaria programme.","Les tests, les cas et les résultats du programme paludisme."]),
 r("programmes","programmes","Radar","programmes/surveillance/disease-surveillance",["Disease surveillance","Surveillance des maladies"],["Diseases watched, week by week.","Les maladies suivies, semaine par semaine."]),
 r("programmes","programmes","CalendarDays","programmes/surveillance/weekly-reporting",["Weekly reports to the district","Rapports hebdomadaires au district"],["Reports sent each week and those missing.","Les rapports envoyés chaque semaine et ceux qui manquent."]),
 r("programmes","programmes","Umbrella","programmes/universal-health-coverage/coverage-dashboard",["Health coverage","Couverture santé"],["Patients with national health coverage.","Les patients bénéficiant de la couverture santé."]),
 r("programmes","programmes","HeartHandshake","programmes/universal-health-coverage/waiver-support",["Fee waivers and support","Exonérations et aides"],["Patients helped with their fees.","Les patients aidés pour leurs frais."]),
 r("programmes","programmes","Banknote","programmes/health-financing/receivables-ageing",["Money owed by programmes","Créances des programmes"],["What the payers owe, and for how long.","Ce que les payeurs doivent, et depuis quand."]),
 r("programmes","programmes","Link2","programmes/exchange/national-connection",["National connection","Connexion nationale"],["The link with the national health platform.","La liaison avec la plateforme nationale de santé."]),
 r("programmes","programmes","Send","programmes/exchange/outgoing-messages",["Messages sent","Messages envoyés"],["What was sent to the national platform and its receipts.","Ce qui a été envoyé à la plateforme nationale et les accusés."]),
 r("programmes","programmes","TriangleAlert","programmes/exchange/exchange-errors",["Exchange errors","Erreurs d’échange"],["Messages the national platform did not accept.","Les messages que la plateforme nationale n’a pas acceptés."]),
 r("programmes","programmes","Inbox","programmes/exchange/national-feedback",["National answers","Réponses nationales"],["What the national platform sent back.","Ce que la plateforme nationale a renvoyé."]),
 r("programmes","programmes","Share2","programmes/exchange/data-sharing",["Data sharing","Partage des données"],["What the hospital shares, and with whom.","Ce que l’hôpital partage, et avec qui."]),
 r("programmes","programmes","Fingerprint","programmes/exchange/patient-linkage",["Health ID links","Liens d’identifiant santé"],["Patients linked to their national health ID.","Les patients reliés à leur identifiant national de santé."]),

 r("staff","M24","BadgeCheck","hr/list/licences",["Licences to practise","Autorisations d’exercer"],["Registration and licence of each practitioner.","L’inscription et l’autorisation de chaque praticien."]),
 r("staff","M24","GraduationCap","hr/list/qualifications",["Qualifications","Diplômes"],["Diplomas and training on file.","Les diplômes et formations au dossier."]),
 r("staff","M24","Award","hr/list/privileges",["Clinical privileges","Privilèges cliniques"],["What each practitioner is allowed to do.","Ce que chaque praticien est autorisé à faire."]),
 r("staff","M24","FileText","hr/list/contracts",["Contracts","Contrats"],["The contracts of the staff and their end dates.","Les contrats du personnel et leurs échéances."]),
 r("staff","M24","DoorOpen","hr/list/visitors",["Visitors","Visiteurs"],["Who visits the hospital, and whom they see.","Qui visite l’hôpital, et qui il vient voir."]),
 r("staff","M24","Users","hr/area/people",["Staff files","Dossiers du personnel"],["Assignments, documents, cards and changes.","Affectations, documents, cartes et changements."]),
 r("staff","M24","UserPlus","hr/area/recruit",["Recruitment registers","Registres du recrutement"],["Posts, applications, interviews and offers.","Postes, candidatures, entretiens et offres."]),
 r("staff","M24","CalendarClock","hr/area/time",["Time and rosters","Temps et plannings"],["Shifts, on-call, attendance and overtime.","Gardes, astreintes, présences et heures supplémentaires."]),
 r("staff","M24","CalendarDays","hr/area/leave",["Leave registers","Registres des congés"],["Leave asked for, planned and taken.","Les congés demandés, prévus et pris."]),
 r("staff","M24","Banknote","hr/area/pay",["Pay registers","Registres de la paie"],["Advances, bonuses, missions and claims.","Avances, primes, missions et remboursements."]),
 r("staff","M24","BookOpen","hr/area/develop",["Training and appraisals","Formation et évaluations"],["Training, appraisals, promotions and transfers.","Formations, évaluations, promotions et mutations."]),
 r("staff","M24","Gavel","hr/area/conduct",["Conduct and relations","Discipline et relations"],["Discipline, grievances and meetings with delegates.","Discipline, réclamations et réunions avec les délégués."]),
 r("staff","M24","LogOut","hr/area/exit",["People leaving","Départs du personnel"],["Exits, retirements and what is still to settle.","Les départs, les retraites et ce qui reste à régler."]),

 r("rules","M30","Pill","clinical-content/formulary-editor",["Medicine list","Liste des médicaments"],["The medicines approved for this hospital.","Les médicaments approuvés pour cet hôpital."]),
 r("rules","M30","ShieldCheck","clinical-content/clinical-rule-package-workbench",["Clinical rules","Règles cliniques"],["The safety rules the system checks.","Les règles de sécurité que le système vérifie."]),
 r("rules","M30","Search","clinical-content/terminology-browser",["Diagnosis and act codes","Codes des diagnostics et des actes"],["The code lists used in the records.","Les listes de codes utilisées dans les dossiers."]),

 r("digital","M18.read","Users","patient-portal/proxy-access-management",["Patient portal","Portail patient"],["Accounts, family access, bookings and released results.","Comptes, accès des proches, rendez-vous et résultats communiqués."]),
 r("digital","M38","CloudOff","offline/offline-synchronization-status",["Offline work","Travail hors ligne"],["Devices that work without a connection.","Les appareils qui travaillent sans connexion."]),
 r("digital","M38","History","offline/reconciliation-history",["Offline work history","Historique du travail hors ligne"],["What became of the changes made offline.","Ce que sont devenus les changements faits hors ligne."]),
];

/** The lines this person's rights open. */
export const visible=(statuses:Readonly<Record<string,string>>,open:(status:string)=>boolean):Register[]=>REGISTERS.filter(x=>open(statuses[x.area]));

const plain=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** Lines that hold every typed word in their name, sentence or department, in the language on screen. */
export function find(list:readonly Register[],typed:string,lang:"en"|"fr"):Register[]{
 const i=lang==="fr"?1:0,words=plain(typed).split(/\s+/).filter(Boolean);
 return list.filter(x=>{const text=plain([x.name[i],x.line[i],GROUPS.find(g=>g.id===x.group)?.name[i]??""].join(" "));return words.every(w=>text.includes(w));});
}
