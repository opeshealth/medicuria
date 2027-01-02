/**
 * Demo sign-in catalogue for the synthetic stack. Each role names one seeded persona of deploy/synthetic; the persona's grants live only in that seed.
 * `menu` is the role menu profile (apps/web/lib/app-shell/role-nav.json) the sign-in is for. It only chooses a menu; every page still re-authorises.
 * Off in hospital mode, and off unless MEDICURIA_DEMO_LOGIN is exactly "true" AND the OIDC issuer is exactly the synthetic one AND no production identity issuer is configured.
 *
 * Every persona of deploy/synthetic/init/personas.catalog has a sign-in here except NO_SIGN_IN below.
 */
import {hospitalMode} from "./deployment-mode.mjs";
export const SYNTHETIC_ISSUER="https://oidc-synthetic.test";
const role=(id,persona,home,menu,en,fr,portal=false)=>Object.freeze({id,persona,home,menu,portal,en,fr});
// The hospital jobs (docs/specs/SPEC-job-roles.md): one sign-in per job and a second person for approvals; built by tools/build_job_menus.mjs.
import jobCards from "./job-cards.json" with {type:"json"};
// Demo sign-ins for hospital titles without a job account of their own; their accounts come from deploy/synthetic/init/demo-titles.catalog.
import titleCards from "./demo-title-cards.json" with {type:"json"};
// The drawn dashboards (docs/drawings/*.html) and the roles that open each; the sign-in page lists only these (owner 2026-12-19).
import drawnSignIn from "./demo-signin-drawn-roles.json" with {type:"json"};
// The departments of the job list, the jobs of each, and the second names a search finds (owner 2026-12-27).
import departmentList from "./demo-signin-departments.json" with {type:"json"};
// Staff land on the role home (G-S04); the area orders that role's own work first.
import {homePath as home} from "./app-shell/workforce-routes.mjs";
export const DEMO_ROLES=Object.freeze([
 // Doctors
 role("doctor","clinician",home("M05"),"R01","Doctor","Médecin"),
 role("emergency-physician","clinician",home("M03"),"R04","Emergency physician","Médecin urgentiste"),
 role("surgeon","surgeon",home("M14"),"R20","Surgeon","Chirurgien"),
 role("anaesthetist","anaesthetist",home("M14"),"R21","Anaesthetist","Anesthésiste"),
 role("theatre-nurse","theatrenurse",home("M14"),"R22","Theatre nurse","Infirmier ou infirmière de bloc opératoire"),
 role("specialty-physician","clinician",home("M17"),"R02","Specialty physician","Médecin spécialiste"),
 role("specialty-clinician","specialtyclinician",home("M17"),"R02","Specialty clinic clinician (episodes only)","Clinicien de consultation spécialisée (épisodes seulement)"),
 role("second-doctor","prescriber",home("M08"),"R01","Second doctor (prescribes and co-signs)","Second médecin (prescrit et contresigne)"),
 role("prescription-authorizer","medauthorizer",home("M08"),"R01","Prescription authorizer","Autorisateur de prescriptions"),
 role("lab-orderer","labordering",home("M11"),"R01","Ordering clinician (laboratory)","Clinicien prescripteur (laboratoire)"),
 role("imaging-orderer","imagingorder",home("M12"),"R01","Ordering clinician (imaging)","Clinicien prescripteur (imagerie)"),
 role("allergy-recorder","allergyrecorder",home("M07"),"R01","Allergy recorder","Saisie des allergies"),
 role("allergy-checker","allergychecker",home("M07"),"R01","Allergy reconciliation checker","Vérificateur du rapprochement des allergies"),
 role("transfusion-physician","transfusionphysician",home("M15"),"R23","Transfusion reaction reviewer","Réviseur des réactions transfusionnelles"),
 role("receiving-clinician","receivingclinician",home("M16"),"R24","Receiving clinician (referrals)","Clinicien destinataire (références)"),
 // Nursing and wards
 role("nurse","wardnurse",home("M10"),"R06","Nurse","Infirmier ou infirmière"),
 role("triage-nurse","triagenurse",home("M03"),"R05","Triage nurse","Infirmier ou infirmière de triage"),
 role("medication-nurse","marnurse",home("M09"),"R06","Medication nurse (gives doses)","Infirmier ou infirmière des médicaments (administre les doses)"),
 role("dose-witness","marwitness",home("M09"),"R06","Medication dose witness","Témoin d’administration des médicaments"),
 role("care-planner","nurseplanner",home("M10"),"R06","Nursing care planner","Planificateur des soins infirmiers"),
 role("care-plan-checker","nursechecker",home("M10"),"R07","Nursing care plan checker","Vérificateur des plans de soins infirmiers"),
 role("theatre-receiver","wardreceiver",home("M14"),"R06","Ward nurse receiving from theatre","Infirmier ou infirmière recevant du bloc"),
 role("transfusion-nurse","transfusionnurse",home("M15"),"R06","Transfusion nurse","Infirmier ou infirmière de transfusion"),
 role("ward-manager","wardmanager",home("M04"),"R07","Ward manager","Responsable de service"),
 role("ward-clerk","wardclerk",home("M04"),"R10","Ward clerk","Secrétaire de service"),
 role("admission-approver","admissionapprover",home("M04"),"R10","Admission approver","Approbateur des admissions"),
 // Theatre
 role("theatre-booker","theatrebooker",home("M14"),"R20B","Theatre booking clerk","Secrétaire de programmation du bloc"),
 role("theatre-emergency-approver","theatreemergencyapprover",home("M14"),"R20E","Theatre emergency approver","Approbateur des urgences du bloc"),
 role("theatre-config-maker","theatreconfigmaker",home("M14"),"R20C","Theatre settings proposer","Proposeur des paramètres du bloc"),
 role("theatre-config-checker","theatreconfigchecker",home("M14"),"R61","Theatre settings approver","Approbateur des paramètres du bloc"),
 role("specialty-config-maker","specialtyconfigmaker",home("M17"),"R02","Specialty settings proposer","Proposeur des paramètres de spécialité"),
 role("specialty-config-checker","specialtyconfigchecker",home("M17"),"R61","Specialty settings approver","Approbateur des paramètres de spécialité"),
 role("medication-config-maker","medconfigmaker",home("M08"),"R01","Medication and triage settings proposer","Proposeur des paramètres des médicaments et du triage"),
 role("medication-config-checker","medconfigchecker",home("M08"),"R61","Medication and triage settings approver","Approbateur des paramètres des médicaments et du triage"),
 // Referrals
 role("referral-clerk","referralclerk",home("M16"),"R24","Referral clerk","Secrétaire des références"),
 role("referral-authorizer","referralauthorizer",home("M16"),"R24","Referral authorizer","Autorisateur des références"),
 role("referral-evidence-requester","referralevidencerequester",home("M16"),"R24","Referral evidence requester","Demandeur de preuves des références"),
 role("referral-evidence-issuer","referralevidenceissuer",home("M16"),"R24","Referral evidence issuer","Émetteur de preuves des références"),
 // Patient portal
 role("patient","patient","/portal/patient","R46","Patient","Patient",true),
 role("portal-support","portalsupport",home("M18"),"R18P","Patient portal support officer (invites accounts)","Agent d’assistance du portail patient (invite les comptes)"),
 role("portal-verifier","portalverifier",home("M18"),"R18P","Patient portal identity verifier","Vérificateur d’identité du portail patient"),
 role("portal-activator","portalactivator",home("M18"),"R18P","Patient portal account activator (third person)","Activateur des comptes du portail patient (troisième personne)"),
 role("portal-admin","portaladmin",home("M18"),"R18P","Patient portal settings administrator","Administrateur des paramètres du portail patient"),
 // Pharmacy
 role("pharmacist","pharmacist",home("M13"),"R11","Pharmacist","Pharmacien"),
 role("pharmacy-technician","pharmtech",home("M13"),"R12","Pharmacy technician","Technicien en pharmacie"),
 role("stock-approver","pharmacychecker",home("M13"),"R12","Pharmacy stock approver","Approbateur du stock de pharmacie"),
 // Laboratory
 role("lab-technician","labtech",home("M11"),"R15","Lab technician","Technicien de laboratoire"),
 role("lab-specimen-receiver","labreceiver",home("M11"),"R15","Laboratory technician (receives specimens)","Technicien de laboratoire (réception des échantillons)"),
 role("lab-verifier","labverifier",home("M11"),"R16","Lab result verifier","Valideur de résultats de laboratoire"),
 role("lab-config-maker","labconfigmaker",home("M11"),"R15","Laboratory settings proposer","Proposeur des paramètres du laboratoire"),
 role("lab-config-checker","labconfigchecker",home("M11"),"R61","Laboratory settings approver","Approbateur des paramètres du laboratoire"),
 // Imaging
 role("radiographer","imagingtech",home("M12"),"R18","Radiographer","Manipulateur en radiologie"),
 role("radiologist","imagingreporter",home("M12"),"R19","Radiologist","Radiologue"),
 role("radiologist-verifier","imagingverifier",home("M12"),"R19","Radiologist (report verifier)","Radiologue (vérificateur de comptes rendus)"),
 role("imaging-config-maker","imagingconfigmaker",home("M12"),"R18","Imaging settings proposer","Proposeur des paramètres d’imagerie"),
 role("imaging-config-checker","imagingconfigchecker",home("M12"),"R61","Imaging settings approver","Approbateur des paramètres d’imagerie"),
 // Blood bank
 role("blood-bank-technician","bloodtech",home("M15"),"R23","Blood bank technician","Technicien de la banque de sang"),
 role("blood-bank-reviewer","bloodscreenreviewer",home("M15"),"R23","Blood bank screening reviewer","Réviseur du dépistage de la banque de sang"),
 role("blood-bank-officer","bloodbanktech",home("M15"),"R23","Blood bank officer (all bench steps)","Agent de la banque de sang (toutes les étapes)"),
 role("blood-bank-senior-reviewer","bloodbankreview",home("M15"),"R23","Blood bank reviewer (screening, returns and reactions)","Réviseur de la banque de sang (dépistage, retours et réactions)"),
 // Reception and scheduling
 role("receptionist","registrar",home("M01"),"R08","Receptionist","Réceptionniste"),
 role("identity-verifier","identityadmin",home("M01"),"R08","Identity verifier (second person)","Vérificateur d’identité (seconde personne)"),
 role("scheduler","scheduler",home("M02"),"R09","Appointment officer","Agent des rendez-vous"),
 role("waitlist-coordinator","waitlistcoordinator",home("M02"),"R09","Waitlist coordinator","Coordinateur de la liste d’attente"),
 role("scheduling-supervisor","schedulingsupervisor",home("M02"),"R09","Scheduling supervisor","Superviseur de la programmation"),
 // Billing and insurance
 role("accountant","billing",home("M19"),"R26","Accountant / Billing","Comptable / Facturation"),
 role("cashier","cashier",home("M19"),"R25","Cashier","Caissier(ère)"),
 role("billing-approver","billingapprover",home("M19"),"R26","Billing approver","Approbateur de facturation"),
 role("billing-supervisor","billingsupervisor",home("M19"),"R26","Billing supervisor","Superviseur de la facturation"),
 role("prices-proposer","billingconfigmaker",home("M19"),"R26","Prices and billing setup proposer","Proposeur des tarifs et de la facturation"),
 role("prices-approver","billingconfigchecker",home("M19"),"R61","Prices and billing setup approver","Approbateur des tarifs et de la facturation"),
 role("insurance-clerk","insuranceclerk",home("M20"),"R27","Insurance clerk","Agent d’assurance"),
 role("claims-officer","claimsofficer",home("M20"),"R27","Claims officer","Agent des demandes de remboursement"),
 role("payer-configurer","payeradmin",home("M20"),"R27","Insurance payer setup","Configuration des assureurs"),
 role("payer-activator","payeractivator",home("M20"),"R27","Insurance payer approver","Approbateur des assureurs"),
 role("claims-adjudicator","claimsadjudicator",home("M20"),"R27","Claims adjudicator","Évaluateur des demandes de remboursement"),
 role("adjudication-checker","adjudicationchecker",home("M20"),"R27","Adjudication checker","Vérificateur des décisions de remboursement"),
 // Human resources
 role("hr-manager","hrmanager",home("M24"),"R31","HR manager","Responsable RH"),
 role("hr-officer","hrofficer",home("M24"),"R31","HR officer","Agent RH"),
 role("hr-approver","hrapprover",home("M24"),"R31","HR approver","Approbateur RH"),
 role("roster-planner","rosterplanner",home("M24"),"R31R","Roster planner","Planificateur des plannings"),
 role("roster-reviewer","rosterreviewer",home("M24"),"R31R","Roster reviewer (publishes the roster)","Relecteur des plannings (publie le planning)"),
 role("payroll-officer","payrollofficer",home("M24"),"R32","Payroll officer","Agent de paie"),
 role("payroll-approver","payrollapprover",home("M24"),"R32","Payroll approver","Approbateur de paie"),
 role("labour-rules-maker","hrrulesmaker",home("M24"),"R32","Labour and pay rules proposer","Proposeur des règles de travail et de paie"),
 role("labour-rules-checker","hrruleschecker",home("M24"),"R32","Labour and pay rules approver","Approbateur des règles de travail et de paie"),
 role("gate-attendant","gateattendant",home("M24"),"R50","Gate attendance clerk","Agent de pointage à l’entrée"),
 role("credential-recorder","credentialrecorder",home("M33"),"R43C","Credentialing clerk (enters licences)","Agent d’accréditation (saisit les autorisations)"),
 role("credential-verifier","credentialverifier",home("M33"),"R43C","Credentialing officer (verifies licences, grants privileges)","Responsable de l’accréditation (vérifie les autorisations, accorde les privilèges)"),
 // Supply chain and facilities
 role("procurement","procurement",home("M21"),"R28","Procurement officer","Responsable des achats"),
 role("procurement-approver","procurementapprover",home("M21"),"R28","Purchase approver","Approbateur des achats"),
 role("buyer","buyer",home("M21"),"R28","Buyer","Acheteur"),
 role("goods-receiver","procurementbuyer",home("M21"),"R28","Buyer and goods receiver","Acheteur et réceptionnaire"),
 role("supplier-qualifier","supplierqualifier",home("M21"),"R28","Supplier qualifier","Qualificateur des fournisseurs"),
 role("stores","storekeeper",home("M22"),"R29","Stores","Magasin"),
 role("stores-clerk","storesclerk",home("M22"),"R29","Stores clerk","Commis du magasin"),
 role("stores-approver","storesapprover",home("M22"),"R29A","Stores approver","Approbateur du magasin"),
 role("stores-supervisor","storessupervisor",home("M22"),"R29M","Stores supervisor","Superviseur du magasin"),
 role("facilities","facilities",home("M23"),"R30","Facilities / Maintenance","Installations / Maintenance"),
 role("asset-officer","assetofficer",home("M23"),"R30","Asset officer","Agent des équipements"),
 role("asset-approver","assetapprover",home("M23"),"R30","Commissioning and retirement approver","Approbateur de mise en service et de retrait"),
 role("biomedical-technician","biomedtech",home("M23"),"R30","Biomedical technician","Technicien biomédical"),
 role("asset-manager","assetmanager",home("M23"),"R30","Asset manager","Gestionnaire des équipements"),
 role("maintenance-approver","maintenanceapprover",home("M23"),"R30","Maintenance plan approver","Approbateur des plans de maintenance"),
 // Transport
 role("driver","transportcrew",home("M25"),"R49","Driver / ambulance crew","Chauffeur / équipage d’ambulance"),
 role("transport-desk","driver",home("M25"),"R33","Transport desk (dispatch and drive)","Bureau du transport (régulation et conduite)"),
 role("dispatcher","dispatcher",home("M25"),"R33","Ambulance dispatcher","Régulateur d’ambulances"),
 role("transport-supervisor","transportsupervisor",home("M25"),"R33","Transport supervisor","Superviseur du transport"),
 // Nutrition
 role("dietitian","dietitian",home("M26"),"R34","Dietitian","Diététicien"),
 role("clinical-dietitian","dietician",home("M26"),"R34","Clinical dietitian","Diététicien clinique"),
 role("diet-planner","dietplanner",home("M26"),"R34","Diet planner","Planificateur des régimes"),
 role("diet-checker","dietchecker",home("M26"),"R34","Diet order checker","Vérificateur des prescriptions diététiques"),
 role("nutrition-approver","nutritionapprover",home("M26"),"R34","Nutrition approver","Approbateur de la nutrition"),
 role("kitchen-staff","kitchenstaff",home("M26"),"R35","Kitchen staff","Personnel de cuisine"),
 role("kitchen","kitchen",home("M26"),"R35","Kitchen and delivery","Cuisine et livraison"),
 role("meal-porter","deliveryporter",home("M26"),"R35","Meal delivery porter","Porteur des repas"),
 // Mortuary
 role("mortuary","mortuary",home("M27"),"R36","Mortuary","Morgue"),
 role("mortuary-attendant","mortuaryattendant",home("M27"),"R36","Mortuary attendant","Agent de la morgue"),
 role("mortuary-intake","mortuaryintake",home("M27"),"R36","Mortuary intake officer","Agent d’admission à la morgue"),
 role("mortuary-reviewer","mortuaryreviewer",home("M27"),"R36","Release reviewer","Réviseur des remises"),
 role("mortuary-authorizer","mortuaryauthorizer",home("M27"),"R36","Release authorizer","Autorisateur des remises"),
 role("mortuary-handover","mortuaryhandover",home("M27"),"R36","Mortuary handover officer","Agent de remise de la morgue"),
 role("mortuary-custody","mortuarycustody",home("M27"),"R36","Custody receiver and witness","Réceptionnaire et témoin de la garde"),
 role("custody-receiver","custodyreceiver",home("M27"),"R36","Custody receiver (second witness)","Réceptionnaire de la garde (second témoin)"),
 role("mortality-reference","mortalityreference",home("M27"),"R36","Mortality reference officer","Agent de référence de la mortalité"),
 role("mortuary-evidence-requester","mortuaryevidencerequester",home("M27"),"R36","Mortuary evidence requester","Demandeur de preuves de la morgue"),
 role("mortuary-evidence-issuer","mortuaryevidenceissuer",home("M27"),"R36","Mortuary evidence issuer","Émetteur de preuves de la morgue"),
 // Records, management and statistics
 role("document-author","docauthor",home("M31"),"R37","Medical records and document author","Agent des dossiers médicaux et des documents"),
 role("template-approver","docapprover",home("M31"),"R61","Document template approver","Approbateur des modèles de documents"),
 role("hospital-director","hospitaldirector",home("management"),"R38","Hospital director","Directeur de l’hôpital"),
 role("statistician","analyticsviewer",home("M28"),"R38S","Statistician","Statisticien"),
 role("statistics-approver","analyticschecker",home("M28"),"R38S","Statistics report approver","Approbateur des rapports statistiques"),
 role("statistics-submitter","statsubmitter",home("M28"),"R38S","Statistics report submitter","Responsable de la transmission des rapports"),
 role("analytics-engineer","analyticsengineer",home("M28"),"R38E","Analytics engineer","Ingénieur analytique"),
 role("report-designer","reportdesigner",home("M28"),"R38","Report designer","Concepteur de rapports"),
 // Administration and governance
 role("facility-admin","orgeditor",home("M29"),"R39","Hospital administrator","Administrateur de l’hôpital"),
 role("facility-approver","orgreviewer",home("M29"),"R61","Facility settings approver","Approbateur des paramètres de l’établissement"),
 role("evidence-requester","evidencerequester",home("M29"),"R39","Change evidence requester (settings)","Demandeur de preuves de changement (paramètres)"),
 role("evidence-issuer","evidenceissuer",home("M29"),"R61","Change evidence issuer (settings)","Émetteur de preuves de changement (paramètres)"),
 role("content-author","contentauthor",home("M30"),"R40","Clinical content author","Auteur du contenu clinique"),
 role("content-clinical-reviewer","contentclinicalreviewer",home("M30"),"R40","Clinical content reviewer","Réviseur clinique du contenu"),
 role("content-policy-reviewer","contentpolicyreviewer",home("M30"),"R40","Content policy reviewer","Réviseur des politiques de contenu"),
 role("privacy-intake","privacyintake",home("M32"),"R41","Privacy intake officer","Agent d’accueil de la protection des données"),
 role("privacy-reviewer","privacyreviewer",home("M32"),"R41","Privacy reviewer","Réviseur de la protection des données"),
 role("consent-clerk","privacyclerk",home("M32"),"R41","Consent clerk","Agent des consentements"),
 role("directive-maker","directivemaker",home("M32"),"R41","Consent directive recorder","Saisie des directives de consentement"),
 role("directive-checker","directivechecker",home("M32"),"R41","Consent directive verifier","Vérificateur des directives de consentement"),
 role("directive-activator","directiveactivator",home("M32"),"R41","Consent directive activator","Activateur des directives de consentement"),
 role("privacy-evidence-requester","privacyevidencerequester",home("M32"),"R41","Privacy evidence requester","Demandeur de preuves de la protection des données"),
 role("privacy-evidence-issuer","privacyevidenceissuer",home("M32"),"R41","Privacy evidence issuer","Émetteur de preuves de la protection des données"),
 role("access-approver","identityreviewer",home("M33"),"R43","Access approver (accounts and grants)","Approbateur des accès (comptes et droits)"),
 role("auditor","auditor",home("M34"),"R42","Auditor","Auditeur"),
 role("audit-reviewer","auditreviewer",home("M34"),"R42","Audit reviewer","Réviseur d’audit"),
 role("audit-clerk","auditclerk",home("M34"),"R42","Audit search clerk","Agent de recherche d’audit"),
 // IT and platform
 role("it-admin","itadmin",home("M40"),"R47","IT / Platform administrator","Administrateur informatique / plateforme"),
 role("reliability-operator","reliabilityoperator",home("M40"),"R45","IT incident and backup operator","Opérateur des incidents et sauvegardes informatiques"),
 role("reliability-approver","reliabilityapprover",home("M40"),"R45","IT incident and backup verifier","Vérificateur des incidents et sauvegardes informatiques"),
 role("fleet-operator","fleetoperator",home("M39"),"R48","Hospital systems operator","Opérateur des systèmes hospitaliers"),
 role("fleet-approver","fleetapprover",home("M39"),"R48","Hospital systems approver","Approbateur des systèmes hospitaliers"),
 role("integration-engineer","integrationengineer",home("M35"),"R44","Integration engineer","Ingénieur d’intégration"),
 role("integration-approver","integrationapprover",home("M35"),"R44","Integration approver","Approbateur des intégrations"),
 role("integration-operator","integrationoperator",home("M35"),"R44","Message replay operator","Opérateur de relance des messages"),
 role("device-enrolment","iomtenrolment",home("M36"),"R60","Medical device enrolment officer","Agent d’enrôlement des dispositifs médicaux"),
 role("device-reviewer","iomtreviewer",home("M36"),"R60","Medical device reviewer","Réviseur des dispositifs médicaux"),
 role("device-technician","devicetech",home("M36"),"R60","Medical device technician","Technicien des dispositifs médicaux"),
 role("device-approver","deviceapprover",home("M36"),"R60","Medical device approver","Approbateur des dispositifs médicaux"),
 role("notification-composer","notificationcomposer",home("M37"),"R59","Notification composer","Rédacteur des notifications"),
 role("notification-approver","notificationapprover",home("M37"),"R59","Notification approver","Approbateur des notifications"),
 role("notification-recipient","notificationrecipient",home("M37"),"R58","Staff member (own notifications)","Membre du personnel (ses notifications)"),
 role("route-proposer","routeproposer",home("M37"),"R59","Notification route proposer","Proposeur des circuits de notification"),
 role("route-activator","routeactivator",home("M37"),"R59","Notification route activator","Activateur des circuits de notification"),
 role("offline-clerk","offlineclerk",home("M38"),"R45","Offline work clerk","Agent du travail hors ligne"),
 role("offline-supervisor","offlinesupervisor",home("M38"),"R45","Record transfer supervisor","Superviseur des transferts de dossiers"),
 role("offline-checker","offlinechecker",home("M38"),"R45","Offline contract and transfer checker","Vérificateur des contrats et transferts hors ligne"),
 role("offline-device-operator","offlineoperator",home("M38"),"R45","Mobile device operator","Opérateur des appareils mobiles"),
 role("offline-device-verifier","deviceverifier",home("M38"),"R45","Mobile device verifier","Vérificateur des appareils mobiles"),
 role("offline-contract-author","contractauthor",home("M38"),"R45","Offline contract author","Auteur des contrats hors ligne"),
 // Health programmes
 role("programmes-coverage","coveragemaker",home("programmes"),"R53","Programmes coverage officer","Agent de couverture des programmes"),
 role("programmes-coverage-checker","coveragechecker",home("programmes"),"R53","Programmes coverage reviewer","Réviseur de la couverture des programmes"),
 role("programmes-finance","financemaker",home("programmes"),"R54","Programmes finance officer","Agent financier des programmes"),
 role("programmes-finance-checker","financechecker",home("programmes"),"R54","Programmes finance approver","Approbateur financier des programmes"),
 role("programmes-surveillance","surveillancemaker",home("programmes"),"R51","Disease surveillance officer","Agent de surveillance épidémiologique"),
 role("programmes-surveillance-checker","surveillancechecker",home("programmes"),"R51","Disease surveillance reviewer","Réviseur de la surveillance épidémiologique"),
 role("programmes-exchange-maker","programmesmaker",home("programmes"),"R55","OHN exchange officer","Agent de l’échange OHN"),
 role("programmes-exchange-checker","programmeschecker",home("programmes"),"R55","OHN exchange approver","Approbateur de l’échange OHN"),
 role("programmes-feedback-owner","programmesowner",home("programmes"),"R55","OHN feedback owner","Responsable des retours d’OHN"),
 // Drawn role menus of 18 December 2026 and HANDOVER-2026-12-18 section 5 (one persona each, deploy/synthetic/init/personas.catalog)
 role("department-requester","storesrequester",home("M22"),"R29D","Department stock requester","Demandeur de stock du service"),
 role("occupational-health","occhealth",home("M24"),"R31OH","Occupational health officer","Agent de santé au travail"),
 role("payroll-accountant","payrollaccountant",home("M24"),"R32A","Payroll accountant","Comptable de paie"),
 role("payroll-director","payrolldirector",home("M24"),"R32D","Hospital director (payroll second signature)","Directeur de l’hôpital (seconde signature de paie)"),
 role("payroll-hr-manager","payrollhrmanager",home("M24"),"R32H","HR manager (payroll)","Responsable RH (paie)"),
 role("payroll-staff-member","payrollstaff",home("M24"),"R32S","Staff member (own pay and leave)","Membre du personnel (sa paie et ses congés)"),
 role("acting-director","actingdirector",home("management"),"R38A","Acting director","Directeur par intérim"),
 role("deputy-director","deputydirector",home("management"),"R38D","Deputy director (second signature)","Directeur adjoint (seconde signature)"),
 role("programme-lead","programmelead",home("programmes"),"R55L","Programme lead","Responsable de programme"),
 role("community-agent","communityagent",home("programmes"),"R51C","Community health agent","Agent de santé communautaire"),
 role("staff-phone","portalstaffphone",home("M18"),"R18S","Staff member (phone app)","Membre du personnel (application mobile)"),
 role("self-check-in","selfcheckin",home("M18"),"R18K","Self check-in and public screens","Enregistrement libre-service et écrans publics"),
 role("midwife","midwife","/workforce/wards/maternity?view=labour","R57","Midwife","Sage-femme"),
 role("recovery-nurse","recoverynurse",home("M14"),"R22R","Recovery nurse","Infirmier ou infirmière de salle de réveil"),
 role("sterilisation-technician","sterilisationtech",home("M14"),"R22S","Sterilisation technician","Technicien de stérilisation"),
 role("imaging-reception","imagingreception",home("M12"),"R18","Imaging reception clerk","Agent d’accueil de l’imagerie"),
 role("staff-self-service","staffselfservice",home("M37"),"R58","Staff self-service","Libre-service du personnel"),
]);
/** One sign-in per hospital job, and a second person of the same job for approvals. Their accounts come from deploy/synthetic/init/job-accounts.catalog. */
export const JOB_ROLES=Object.freeze(jobCards.map(card=>Object.freeze({id:card.id,persona:card.persona,home:home(card.area),menu:card.menu,portal:false,en:card.en,fr:card.fr,job:true,second:card.second,like:card.like})));
/** One sign-in per hospital title that opens something of its own (owner 2026-12-27). The same rights as the account it copies, never a new job. */
export const TITLE_ROLES=Object.freeze(titleCards.map(card=>Object.freeze({id:card.id,persona:card.persona,home:card.home??home(card.area),menu:card.menu,portal:false,en:card.en,fr:card.fr})));
/** Everything the sign-in page offers: the jobs first, then the single-step accounts they replace (kept for testing one step at a time). */
export const SIGN_IN_ROLES=Object.freeze([...JOB_ROLES,...TITLE_ROLES,...DEMO_ROLES]);
/** The patient portal entry: the patient sign-in, not a staff account type. */
export const PORTAL_ROLE=DEMO_ROLES.find(r=>r.portal&&r.id==="patient");
/** The primary job cards and the patient portal (owner 12-18). They all still sign in on the server; the page lists only the drawn ones below. */
const PRIMARY_ROLES=Object.freeze([...JOB_ROLES.filter(r=>!r.second),PORTAL_ROLE]);
const byId=id=>SIGN_IN_ROLES.find(r=>r.id===id)??null;
/** The roles whose dashboard was drawn, by drawing (owner 2026-12-19). With reviewers only, the page lists exactly these and no job added later. */
export const DRAWN_SIGN_IN_GROUPS=Object.freeze(drawnSignIn.drawings.map(d=>Object.freeze({drawing:d.drawing,en:d.en,fr:d.fr,roles:Object.freeze(d.roles.map(byId).filter(Boolean))})));
/** The same roles, each job followed by its second person (an approval needs one). For "Switch account" of the reviewer. */
export const withSecondPerson=roles=>roles.flatMap(r=>[r,JOB_ROLES.find(s=>s.second&&s.id===r.id+"-2")].filter(Boolean));
/** Roles kept as accounts but not listed on the sign-in page, with the reason. */
export const HIDDEN_SIGN_IN=Object.freeze({...drawnSignIn.hidden});
/** What the sign-in page offers a reviewer, in drawing order. */
export const PICKER_ROLES=Object.freeze(DRAWN_SIGN_IN_GROUPS.flatMap(g=>g.roles));
/** What the server accepts: the primary jobs and the drawn roles, plus each job's second person (approvals need one), never shown on the page. Other single-step accounts stay for the OIDC preview only. */
export const DEMO_SIGN_IN_ROLES=Object.freeze([...new Set([...PRIMARY_ROLES,...PICKER_ROLES,...JOB_ROLES.filter(r=>r.second)])]);
/** The jobs of the open list that a reviewers-only installation does not open: they came after it (owner 2026-12-27). */
const OPEN_ONLY_ROLES=Object.freeze(departmentList.departments.flatMap(d=>d.roles).map(byId).filter(r=>r&&!DEMO_SIGN_IN_ROLES.includes(r)));
/**
 * The list of the sign-in page, by department as staff know them. `words` is what a search looks in: the names in both languages, the department
 * and the second names of titles that share the account. With reviewers only it holds the drawn roles and nothing else.
 */
export function signInDepartments({reviewersOnly=false,secondPerson=false}={}){
 return departmentList.departments.map(d=>{
  const roles=d.roles.map(byId).filter(r=>r&&(!reviewersOnly||PICKER_ROLES.includes(r)));
  const entry=r=>({id:r.id,en:r.en,fr:r.fr,words:[r.en,r.fr,departmentList.words[r.id.replace(/-2$/,"")],d.en,d.fr,d.words].filter(Boolean).join(" ")});
  return {id:d.id,en:d.en,fr:d.fr,roles:(secondPerson?withSecondPerson(roles):roles).map(entry)};
 }).filter(d=>d.roles.length>0);
}
/**
 * Personas with no sign-in, and why. Refusal test accounts prove a denial and would only confuse a demo; the legacy
 * configuration personas hold both halves of a maker-checker pair and are kept only for the browser test lanes.
 */
export const NO_SIGN_IN=Object.freeze({
 programmesclinician:"grant-only persona folded into the Doctor and Specialist doctor job accounts (owner 18 Dec: doctors get health programmes)",
 followupcare:"confidential HIV and tuberculosis follow-up right, in no job until the hospital gives it to one",
 labtechbench:"refusal test account (no facility access)",
 pharmacistdenied:"refusal test account (no clinical facility access)",
 portalpatient:"mobile patient portal account (signs in from the patient app)",
 chartclinician:"single-patient clinician minted only for the private charting test",
 surgeryconfig:"legacy browser-lane persona holding m14:configure and m14:configure_approve",
 specialtyconfig:"legacy browser-lane persona holding m17:configure and m17:approve_config",
 claimsreviewer:"legacy browser-lane persona holding m20:adjudicate and m20:adjudicate_confirm",
 departmenthead:"grant-only persona folded into every job that can be head of a department: the activity log of that department",
 queuedisplay:"waiting-room display account (signs in once on the display screen from the issuer account list, then opens /queue-display)",
});
/** The synthetic issuer's address. A stack that phones must reach serves the same synthetic issuer under its own web host
 * (deploy/synthetic/e2e/tls-edge.mjs); only https://<web host>/oidc is accepted then, so a different identity provider never qualifies. */
function syntheticIssuer(env){
 const named=env?.MEDICURIA_SYNTHETIC_ISSUER?.replace(/\/$/,"");
 if(!named||named===SYNTHETIC_ISSUER)return SYNTHETIC_ISSUER;
 try{
  const issuer=new URL(named),web=new URL(env?.MEDICURIA_OPS_WEB_ORIGIN??"");
  return issuer.protocol==="https:"&&web.protocol==="https:"&&issuer.host===web.host&&issuer.pathname==="/oidc"&&!issuer.search&&!issuer.username?named:SYNTHETIC_ISSUER;
 }catch{return SYNTHETIC_ISSUER;}
}
export function demoLoginEnabled(env){
 // An installation with real patients has no job buttons, whatever the other settings say (deployment-mode.mjs).
 return !hospitalMode(env)&&env?.MEDICURIA_DEMO_LOGIN==="true"&&
  env?.MEDICURIA_OPS_OIDC_ISSUER?.replace(/\/$/,"")===syntheticIssuer(env)&&
  !env?.MEDICURIA_OIDC_ISSUER;
}
/**
 * Who may use the one-click job sign-in while it is on (MEDICURIA_DEMO_LOGIN_FOR): "everyone" (also when nothing is set) or only the "reviewers"
 * who signed in with their own password. Any other value counts as "reviewers", so a typing mistake closes the door instead of opening it.
 * The issuer reads the same variable (deploy/synthetic/oidc-issuer/Issuer.java).
 */
export function demoReviewersOnly(env){
 const who=env?.MEDICURIA_DEMO_LOGIN_FOR;
 return who!==undefined&&who!=="everyone";
}
/** The job behind an id the server accepts, or null. The start address passes reviewersOnly, which leaves the jobs of the open list out. */
export function demoRole(id,reviewersOnly=false){return DEMO_SIGN_IN_ROLES.find(r=>r.id===id)??(reviewersOnly?null:OPEN_ONLY_ROLES.find(r=>r.id===id)??null);}
