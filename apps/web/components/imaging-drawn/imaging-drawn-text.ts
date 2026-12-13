/**
 * Every visible word of the imaging pages drawn in 8-imaging.html (radiology and echography, 13 December 2026), in English and French.
 * The drawing is English only; the French follows the imaging glossary (manipulateur, échographiste, compte rendu, résultat critique,
 * questionnaire de sécurité, valider la demande, vérifier). Labels only: they decide nothing.
 */
import type {Lang,PageText} from "../drawn-work/DrawnWork";

/** The drawn pages, by their plain-word address under /workforce/radiology/. */
export const IMAGING_PAGES=["request-queue","screening-review","arrival-queue","scanning-queue","reporting-queue","verification-queue","critical-findings",
 "results-to-release","schedule","new-order","patients","studies-and-images","radiation-dose-log","repeat-and-reject","registers","reports","help",
 "rooms-and-machines","maintenance-and-qc","staff-dose-badges","contrast-and-consumables","payment-and-cover","tariffs","approvals","audit-trail","settings"] as const;
export type ImagingPage=(typeof IMAGING_PAGES)[number];
export const IMAGING_BASE="/workforce/radiology/";
export const imagingHref=(page:ImagingPage)=>IMAGING_BASE+page;

/** Drawn page titles (menu labels) and their lines. */
export const TITLES:Record<Lang,Record<ImagingPage,[string,string]>>={
 en:{"request-queue":["Request queue","Doctors' orders waiting for vetting and protocol"],
  "screening-review":["Screening review","Safety screenings with a risk, waiting for the radiologist's decision"],
  "arrival-queue":["Arrival queue","To be scheduled, expected today and arrived"],
  "scanning-queue":["Scanning queue","Arrived, identity checked and safety cleared"],
  "reporting-queue":["Reporting queue","Images acquired, report not yet sent for verification"],
  "verification-queue":["Verification queue","Reports waiting for a second reader"],
  "critical-findings":["Critical findings","Telephone the doctor, record read-back, wait for acknowledgement"],
  "results-to-release":["Results to release","Verified reports to give to the doctor and the patient"],
  schedule:["Schedule","One column per room and machine"],
  "new-order":["New order","An order from a doctor, a paper request or a walk-in"],
  patients:["Patients","Patients with imaging orders. Registration stays at reception."],
  "studies-and-images":["Studies and images","Every study with images attached"],
  "radiation-dose-log":["Radiation dose log","Every examination with ionising radiation, as copied from the scanner"],
  "repeat-and-reject":["Repeat and reject","Images that had to be done again, and why"],
  registers:["Registers","The department's books, read from the orders. Print any of them."],
  reports:["Reports","Documents to preview and print come first, charts after"],
  help:["Help","How an order moves through the department"],
  "rooms-and-machines":["Rooms and machines","Each room, its machine and whether it can be booked"],
  "maintenance-and-qc":["Maintenance and QC","Work orders and quality checks"],
  "staff-dose-badges":["Staff dose badges","Personal dosimeter readings in mSv"],
  "contrast-and-consumables":["Contrast and consumables","What the imaging room holds. More is asked from the stock office in Stock requests."],
  "payment-and-cover":["Payment and cover","Read from the cashier. Imaging never takes money; an emergency is never held for payment."],
  tariffs:["Tariffs","View only. Prices are set and approved by finance."],
  approvals:["Approvals","Protocols, templates and screening questions wait for a second person"],
  "audit-trail":["Audit trail","Who did what and when. Entries are only ever added."],
  settings:["Settings","Hospital choices for imaging. Every change is audited."]},
 fr:{"request-queue":["Demandes à valider","Demandes des médecins en attente de validation et de protocole"],
  "screening-review":["Revue des questionnaires de sécurité","Questionnaires de sécurité signalant un risque, en attente de la décision du radiologue"],
  "arrival-queue":["File des arrivées","À programmer, attendus aujourd'hui et arrivés"],
  "scanning-queue":["Examens à réaliser","Arrivés, identité vérifiée et sécurité validée"],
  "reporting-queue":["Comptes rendus à rédiger","Images acquises, compte rendu pas encore envoyé pour vérification"],
  "verification-queue":["Comptes rendus à vérifier","Comptes rendus en attente d'une seconde lecture"],
  "critical-findings":["Résultats critiques","Appeler le médecin, noter la relecture, attendre l'accusé de réception"],
  "results-to-release":["Résultats à remettre","Comptes rendus vérifiés à remettre au médecin et au patient"],
  schedule:["Planning","Une colonne par salle et par appareil"],
  "new-order":["Nouvelle demande","Une demande d'un médecin, un bon papier ou un patient sans rendez-vous"],
  patients:["Patients","Patients ayant des demandes d'imagerie. L'enregistrement reste à l'accueil."],
  "studies-and-images":["Examens et images","Chaque examen avec images jointes"],
  "radiation-dose-log":["Journal des doses de rayonnement","Chaque examen avec rayonnement ionisant, tel que recopié de l'appareil"],
  "repeat-and-reject":["Reprises et rejets","Images à refaire, et pourquoi"],
  registers:["Registres","Les registres du service, tirés des demandes. Chacun peut être imprimé."],
  reports:["Rapports","Les documents à prévisualiser et imprimer d'abord, les graphiques ensuite"],
  help:["Aide","Le parcours d'une demande dans le service"],
  "rooms-and-machines":["Salles et appareils","Chaque salle, son appareil et sa disponibilité à la réservation"],
  "maintenance-and-qc":["Maintenance et contrôle qualité","Bons de travail et contrôles qualité"],
  "staff-dose-badges":["Dosimètres du personnel","Relevés des dosimètres individuels en mSv"],
  "contrast-and-consumables":["Produits de contraste et consommables","Ce que détient le service d'imagerie. Le complément se demande au magasin dans Demandes de stock."],
  "payment-and-cover":["Paiement et prise en charge","Lu depuis la caisse. L'imagerie n'encaisse jamais d'argent ; une urgence n'est jamais retardée pour un paiement."],
  tariffs:["Tarifs","Consultation seulement. Les prix sont fixés et approuvés par les finances."],
  approvals:["Approbations","Les protocoles, modèles et questionnaires de sécurité attendent une seconde personne"],
  "audit-trail":["Journal d'audit","Qui a fait quoi et quand. Les entrées sont uniquement ajoutées."],
  settings:["Paramètres","Choix de l'hôpital pour l'imagerie. Chaque modification est tracée."]},
};

/** Drawn order statuses (TONE of the drawing) and priorities. */
export type Drawn="New"|"Returned"|"To schedule"|"Scheduled"|"Arrived"|"Review"|"Ready"|"To report"|"Draft"|"To verify"|"Verified"|"Released"|"Cancelled"|"No show"|"Declined";
export const STATUS:Record<Lang,Record<Drawn,string>>={
 en:{New:"New",Returned:"Returned","To schedule":"To schedule",Scheduled:"Scheduled",Arrived:"Arrived",Review:"Review",Ready:"Ready","To report":"To report",Draft:"Draft",
  "To verify":"To verify",Verified:"Verified",Released:"Released",Cancelled:"Cancelled","No show":"No show",Declined:"Screening declined"},
 fr:{New:"Nouvelle",Returned:"Renvoyée","To schedule":"À programmer",Scheduled:"Programmée",Arrived:"Arrivé",Review:"En revue",Ready:"Prêt","To report":"À interpréter",Draft:"Brouillon",
  "To verify":"À vérifier",Verified:"Vérifié",Released:"Remis",Cancelled:"Annulée","No show":"Absent",Declined:"Questionnaire refusé"},
};
export const STATUS_TONE:Record<Drawn,"warn"|"info"|"urg"|"ok"|"rou">={New:"warn","To schedule":"warn",Scheduled:"info",Arrived:"warn",Review:"urg",Ready:"info","To report":"warn",Draft:"rou",
 "To verify":"warn",Verified:"ok",Released:"ok",Returned:"urg",Cancelled:"rou","No show":"urg",Declined:"urg"};
export type Pri="Emergency"|"Urgent"|"Routine";
export const PRIORITY:Record<Lang,Record<Pri,string>>={en:{Emergency:"Emergency",Urgent:"Urgent",Routine:"Routine"},fr:{Emergency:"Urgence vitale",Urgent:"Urgent",Routine:"Programmé"}};
export const PRIORITY_TONE:Record<Pri,"urg"|"warn"|"rou">={Emergency:"urg",Urgent:"warn",Routine:"rou"};
export const MODALITY:Record<Lang,Record<"XR"|"CT"|"US"|"OTHER",string>>={en:{XR:"X-ray",CT:"CT scanner",US:"Ultrasound",OTHER:"Other"},fr:{XR:"Radiographie",CT:"Scanner (TDM)",US:"Échographie",OTHER:"Autre"}};
export const CRIT:Record<Lang,Record<"Not communicated"|"Communicated"|"Acknowledged",string>>={
 en:{"Not communicated":"Not communicated",Communicated:"Communicated",Acknowledged:"Acknowledged"},
 fr:{"Not communicated":"Non communiqué",Communicated:"Communiqué",Acknowledged:"Accusé reçu"}};

export const T={
 en:{all:"All",search:"Search this list",sort:"Sort",asReceived:"As received",action:"Action",open:"Open",status:"Status",order:"Order",patient:"Patient",exam:"Examination",
  priority:"Priority",slot:"Slot",images:"Images",communication:"Communication",nextStep:"Next step",question:"Question",orderedBy:"Ordered by",safety:"Safety",payment:"Payment",
  notScheduled:"Not scheduled",notScreened:"Not yet screened",cleared:"Cleared",needsReview:"Needs radiologist review",notRead:"Not read",
  nothingWaiting:"Nothing waiting.",noMatch:"Nothing matches this filter.",selectRow:"Select a row to see it here.",
  byModality:"This queue by modality",byPriority:"By priority",emergency:"Emergency",urgent:"Urgent",routine:"Routine",urgentOrEmergency:"Urgent or emergency",
  new:"New",returnedToDoctor:"Returned to doctor",toSchedule:"To schedule",expected:"Expected",arrived:"Arrived",xray:"X-ray",ct:"CT",ultrasound:"Ultrasound",
  toReport:"To report",myDrafts:"My drafts",xrayAndCt:"X-ray and CT",amendments:"Amendments",notCommunicated:"Not communicated",waitingAck:"Waiting acknowledgement",acknowledged:"Acknowledged",
  paymentSettled:"Payment settled",paymentOutstanding:"Payment outstanding",notYetReported:"Not yet reported",today:"Today",female:"Female",male:"Male",insured:"Insured",
  sex:"Sex",age:"Age",cover:"Cover",orders:"Orders",years:"y",notRecorded:"Not recorded",date:"Date",
  vetOrder:"Vet order",schedule:"Schedule",checkIn:"Check in",screen:"Safety screening",reviewScreening:"Review screening",recordScan:"Record scan",writeReport:"Write report",
  measureDraft:"Measure and draft",verify:"Verify",recordCall:"Record call",release:"Release",acknowledge:"Acknowledge",
  notYet:"Not available yet: ",notBuilt:"Not built yet: no service records this step.",
  welcome:"Welcome back,",imaging:"Imaging",takeNext:"Take next",attendNext:"Attend next",find:"Find",resume:"Resume",critWaiting:"A critical finding is waiting.",
  myQueue:"My work queue",firstInLine:"First in line",allClear:"All clear",nothingForYou:"Nothing is waiting for you.",byStage:"Today's orders by stage",ordersByModality:"Orders by modality",
  latest:"Latest activity",waitingToSchedule:"Waiting to be scheduled",bookedByMachine:"Booked slots by machine",time:"Time",day:"Day",
  howOrdersArrive:"How orders arrive",howOrdersArriveText:"A doctor's order from the consultation reaches the Request queue directly. Register here a paper request or a walk-in (setting: imaging without an appointment is on).",
  registerOrder:"Register an order",printRegister:"Print examination register",registerKinds:["Examination register","Request register","Contrast register","Radiation dose register","Critical findings register","Results release register"],
  register:"Register",documents:"Documents",docNames:["Daily activity sheet","Examination register","Request register","Monthly imaging report"],reportTabs:["Activity","Turnaround","Quality","Safety and dose","Money"],
  reportTiles:["Orders","Scans done","Verified or released","Rejects"],ordersByExam:"Orders by examination",ordersByStatus:"Orders by status",
  chain:"The chain",step:"Step",who:"Who",where:"Where",notBuiltYet:"Not built in the platform yet",
  chainRows:[["Order","Doctor","Consultation, or New order"],["Vet and protocol","Radiologist","Request queue"],["Schedule","Imaging reception","Arrival queue, Schedule"],["Arrival and identity","Reception or technologist","Arrival queue"],["Safety screening","Radiographer or sonographer","Arrival queue"],["Screening review","Radiologist","Screening review"],["Scan and images","Radiographer or sonographer","Scanning queue"],["Preliminary report","Radiologist or sonographer","Reporting queue"],["Verification","A second radiologist","Verification queue"],["Critical call","Radiologist","Critical findings"],["Release","Reception or radiologist","Results to release"],["Receipt","Ordering doctor","My imaging results"]],
  notBuiltList:"Vetting, room scheduling inside imaging, arrival queue, image attach and viewer, echography forms, sonographer and reception jobs, patient release, machines, QC, dose badges, repeat log, and every printed document except the verified radiology report.",
  modalityLabel:"Modality",criticalShort:"Critical finding",printReport:"Print report"},
 fr:{all:"Tout",search:"Rechercher dans cette liste",sort:"Trier",asReceived:"Ordre d'arrivée",action:"Action",open:"Ouvrir",status:"Statut",order:"Demande",patient:"Patient",exam:"Examen",
  priority:"Priorité",slot:"Créneau",images:"Images",communication:"Communication",nextStep:"Étape suivante",question:"Question",orderedBy:"Demandé par",safety:"Sécurité",payment:"Paiement",
  notScheduled:"Non programmé",notScreened:"Questionnaire pas encore fait",cleared:"Validé",needsReview:"À revoir par le radiologue",notRead:"Non lu",
  nothingWaiting:"Rien en attente.",noMatch:"Rien ne correspond à ce filtre.",selectRow:"Sélectionnez une ligne pour l'afficher ici.",
  byModality:"Cette file par modalité",byPriority:"Par priorité",emergency:"Urgence vitale",urgent:"Urgent",routine:"Programmé",urgentOrEmergency:"Urgent ou urgence vitale",
  new:"Nouvelles",returnedToDoctor:"Renvoyées au prescripteur",toSchedule:"À programmer",expected:"Attendus",arrived:"Arrivés",xray:"Radiographie",ct:"Scanner",ultrasound:"Échographie",
  toReport:"À interpréter",myDrafts:"Mes brouillons",xrayAndCt:"Radiographie et scanner",amendments:"Rectificatifs",notCommunicated:"Non communiqué",waitingAck:"En attente d'accusé de réception",acknowledged:"Accusé reçu",
  paymentSettled:"Paiement réglé",paymentOutstanding:"Paiement en attente",notYetReported:"Pas encore interprété",today:"Aujourd'hui",female:"Féminin",male:"Masculin",insured:"Assuré",
  sex:"Sexe",age:"Âge",cover:"Prise en charge",orders:"Demandes",years:"ans",notRecorded:"Non renseigné",date:"Date",
  vetOrder:"Valider la demande",schedule:"Programmer",checkIn:"Enregistrer l'arrivée",screen:"Questionnaire de sécurité",reviewScreening:"Revoir le questionnaire",recordScan:"Enregistrer l'examen réalisé",writeReport:"Rédiger le compte rendu",
  measureDraft:"Mesurer et rédiger",verify:"Vérifier",recordCall:"Noter l'appel",release:"Remettre",acknowledge:"Accuser réception",
  notYet:"Pas encore disponible : ",notBuilt:"Pas encore construit : aucun service n'enregistre cette étape.",
  welcome:"Bon retour,",imaging:"Imagerie",takeNext:"Prendre le suivant",attendNext:"Recevoir le suivant",find:"Rechercher",resume:"Reprendre",critWaiting:"Un résultat critique est en attente.",
  myQueue:"Ma file de travail",firstInLine:"Premier de la file",allClear:"Rien en attente",nothingForYou:"Rien ne vous attend.",byStage:"Demandes du jour par étape",ordersByModality:"Demandes par modalité",
  latest:"Activité récente",waitingToSchedule:"En attente de programmation",bookedByMachine:"Créneaux réservés par appareil",time:"Heure",day:"Jour",
  howOrdersArrive:"Comment arrivent les demandes",howOrdersArriveText:"La demande faite en consultation arrive directement dans les demandes à valider. Enregistrez ici un bon papier ou un patient sans rendez-vous (paramètre : imagerie sans rendez-vous activée).",
  registerOrder:"Enregistrer une demande",printRegister:"Imprimer le registre des examens",registerKinds:["Registre des examens","Registre des demandes","Registre des produits de contraste","Registre des doses","Registre des résultats critiques","Registre des remises de résultats"],
  register:"Registre",documents:"Documents",docNames:["Feuille d'activité journalière","Registre des examens","Registre des demandes","Rapport mensuel d'imagerie"],reportTabs:["Activité","Délais","Qualité","Sécurité et dose","Finances"],
  reportTiles:["Demandes","Examens réalisés","Vérifiés ou remis","Rejets"],ordersByExam:"Demandes par examen",ordersByStatus:"Demandes par statut",
  chain:"Le circuit",step:"Étape",who:"Qui",where:"Où",notBuiltYet:"Pas encore construit dans la plateforme",
  chainRows:[["Demande","Médecin","Consultation, ou Nouvelle demande"],["Validation et protocole","Radiologue","Demandes à valider"],["Programmation","Accueil imagerie","File des arrivées, Planning"],["Arrivée et identité","Accueil ou manipulateur","File des arrivées"],["Questionnaire de sécurité","Manipulateur ou échographiste","File des arrivées"],["Revue du questionnaire","Radiologue","Revue des questionnaires de sécurité"],["Examen et images","Manipulateur ou échographiste","Examens à réaliser"],["Compte rendu préliminaire","Radiologue ou échographiste","Comptes rendus à rédiger"],["Vérification","Un second radiologue","Comptes rendus à vérifier"],["Appel critique","Radiologue","Résultats critiques"],["Remise","Accueil ou radiologue","Résultats à remettre"],["Réception","Médecin prescripteur","Mes résultats d'imagerie"]],
  notBuiltList:"La validation, la programmation par salle dans l'imagerie, la file des arrivées, l'ajout d'images et la visionneuse, les formulaires d'échographie, les fonctions d'échographiste et d'accueil, la remise au patient, les appareils, le contrôle qualité, les dosimètres, le journal des reprises et tous les documents imprimés sauf le compte rendu de radiologie vérifié.",
  modalityLabel:"Modalité",criticalShort:"Résultat critique",printReport:"Imprimer le compte rendu"},
};
export type ImagingText=(typeof T)["en"];

/** What each drawn page lacks, named for the "Not available yet" line (the backend that is missing). */
export const MISSING:Record<Lang,Partial<Record<ImagingPage|"latest"|"rooms"|"payment"|"drafts"|"arrival"|"release",string>>>={
 en:{"request-queue":"there is no vetting step yet (accept with a protocol, or return to the doctor with a reason).",
  rooms:"the room-by-time schedule of imaging rooms and machines is not built.",
  "radiation-dose-log":"dose values are stored on each acquisition, but no list of them exists yet.",
  "repeat-and-reject":"no repeat and reject log exists yet.",
  "rooms-and-machines":"no imaging room and machine register exists yet.",
  "maintenance-and-qc":"no imaging work order or quality check record exists yet.",
  "staff-dose-badges":"no staff dosimeter record exists yet.",
  "contrast-and-consumables":"no imaging room stock exists yet.",
  "payment-and-cover":"payment and cover are not read into imaging yet.",
  tariffs:"the imaging tariff list is not read into imaging yet.",
  approvals:"the list of imaging settings waiting for a second person is not connected to this page yet.",
  "audit-trail":"no imaging audit list exists yet.",
  settings:"imaging workflow rules are not readable here yet.",
  latest:"no activity list exists yet.",payment:"payment is not read into imaging yet.",drafts:"the list does not say which reports are drafts.",
  arrival:"there is no arrival step yet.",release:"there is no release step yet."},
 fr:{"request-queue":"l'étape de validation n'existe pas encore (accepter avec un protocole, ou renvoyer au médecin avec un motif).",
  rooms:"le planning par salle et par appareil d'imagerie n'est pas construit.",
  "radiation-dose-log":"les doses sont enregistrées à chaque acquisition, mais aucune liste n'existe encore.",
  "repeat-and-reject":"aucun journal des reprises et rejets n'existe encore.",
  "rooms-and-machines":"aucun registre des salles et appareils d'imagerie n'existe encore.",
  "maintenance-and-qc":"aucun bon de travail ni contrôle qualité d'imagerie n'existe encore.",
  "staff-dose-badges":"aucun relevé de dosimètre du personnel n'existe encore.",
  "contrast-and-consumables":"aucun stock du service d'imagerie n'existe encore.",
  "payment-and-cover":"le paiement et la prise en charge ne sont pas encore lus dans l'imagerie.",
  tariffs:"la liste des tarifs d'imagerie n'est pas encore lue dans l'imagerie.",
  approvals:"la liste des paramètres d'imagerie en attente d'une seconde personne n'est pas encore reliée à cette page.",
  "audit-trail":"aucune liste d'audit de l'imagerie n'existe encore.",
  settings:"les règles de circuit de l'imagerie ne sont pas encore lisibles ici.",
  latest:"aucune liste d'activité n'existe encore.",payment:"le paiement n'est pas encore lu dans l'imagerie.",drafts:"la liste n'indique pas quels comptes rendus sont des brouillons.",
  arrival:"l'étape d'arrivée n'existe pas encore.",release:"l'étape de remise n'existe pas encore."},
};

/** Drawn pages with no service: their drawn tabs, columns, actions and cards. */
export const SPEC_TEXT:Record<Lang,Partial<Record<ImagingPage,Omit<PageText,"title"|"sub"|"missing">>>>={
 en:{"radiation-dose-log":{actions:["Print dose register"],chips:["All","X-ray","CT","Children"],lists:[{cols:["Order","Patient","Examination","Dose","By","Action"]}],cards:["Examinations by type"]},
  "repeat-and-reject":{actions:["Print analysis"],chips:["All","X-ray","CT","Ultrasound"],lists:[{cols:["Entry","Order","Modality","Reason","By","Action"]}],cards:["By reason","By radiographer"]},
  "rooms-and-machines":{chips:["All","In service","Restricted","Out of service"],lists:[{cols:["Machine","Room","Type","Next service","State","Action"]}]},
  "maintenance-and-qc":{actions:["Report a fault"],chips:["All","Work orders open","QC due","Done","Failed"],lists:[{cols:["Record","Machine","What","Date","State","Action"]}],cards:["Records by state","Records by machine"]},
  "staff-dose-badges":{chips:["All","Worn","Sent for reading"],lists:[{cols:["Badge","Wearer","Job","Last month","This year","State","Action"]}],cards:["Year to date, mSv"]},
  "contrast-and-consumables":{actions:["Record use or count"],chips:["All","Contrast","Consumable","Low"],lists:[{cols:["Item","Kind","On hand","Minimum","Lot and expiry","State","Action"]}],cards:["On hand"]},
  "payment-and-cover":{chips:["All","Paid","Insurance cover","Not paid","Sent to cashier"],lists:[{cols:["Order","Patient","Examination","Price","Payment","Action"]}],cards:["Amount by payment status"]},
  tariffs:{actions:["Print tariff list"],chips:["All","X-ray","CT","Obstetric","Abdominal","Cardiac echo","Small parts","Doppler"],lists:[{cols:["Code","Examination","Group","Cash price","Insurance price","Action"]}]},
  approvals:{actions:["Draft a new version"],chips:["All","Waiting approval","Active","Retired"],lists:[{cols:["Item","Kind","Drafted by","State","Action"]}]},
  "audit-trail":{chips:["All","Orders","Other"],lists:[{cols:["When","Who","Action","Action"]}]},
  settings:{lists:[],cards:["Workflow rules","Image system (PACS) and scanners","Rooms, protocols, templates and screening questions"]}},
 fr:{"radiation-dose-log":{actions:["Imprimer le registre des doses"],chips:["Tout","Radiographie","Scanner","Enfants"],lists:[{cols:["Demande","Patient","Examen","Dose","Par","Action"]}],cards:["Examens par type"]},
  "repeat-and-reject":{actions:["Imprimer l'analyse"],chips:["Tout","Radiographie","Scanner","Échographie"],lists:[{cols:["Entrée","Demande","Modalité","Motif","Par","Action"]}],cards:["Par motif","Par manipulateur"]},
  "rooms-and-machines":{chips:["Tout","En service","Usage restreint","Hors service"],lists:[{cols:["Appareil","Salle","Type","Prochaine maintenance","État","Action"]}]},
  "maintenance-and-qc":{actions:["Signaler une panne"],chips:["Tout","Bons de travail ouverts","Contrôles à faire","Fait","Non conforme"],lists:[{cols:["Enregistrement","Appareil","Objet","Date","État","Action"]}],cards:["Enregistrements par état","Enregistrements par appareil"]},
  "staff-dose-badges":{chips:["Tout","Porté","Envoyé en lecture"],lists:[{cols:["Dosimètre","Porteur","Fonction","Mois dernier","Cette année","État","Action"]}],cards:["Cumul de l'année, mSv"]},
  "contrast-and-consumables":{actions:["Noter une utilisation ou un inventaire"],chips:["Tout","Produit de contraste","Consommable","Bas"],lists:[{cols:["Article","Nature","En stock","Minimum","Lot et péremption","État","Action"]}],cards:["En stock"]},
  "payment-and-cover":{chips:["Tout","Payé","Prise en charge assurance","Non payé","Envoyé à la caisse"],lists:[{cols:["Demande","Patient","Examen","Prix","Paiement","Action"]}],cards:["Montant par statut de paiement"]},
  tariffs:{actions:["Imprimer la liste des tarifs"],chips:["Tout","Radiographie","Scanner","Obstétrique","Abdominale","Échocardiographie","Parties molles","Doppler"],lists:[{cols:["Code","Examen","Groupe","Prix comptant","Prix assurance","Action"]}]},
  approvals:{actions:["Rédiger une nouvelle version"],chips:["Tout","En attente d'approbation","Actif","Retiré"],lists:[{cols:["Rubrique","Nature","Rédigé par","État","Action"]}]},
  "audit-trail":{chips:["Tout","Demandes","Autre"],lists:[{cols:["Quand","Qui","Action","Action"]}]},
  settings:{lists:[],cards:["Règles de circuit","Système d'images (PACS) et appareils","Salles, protocoles, modèles et questionnaires de sécurité"]}},
};
