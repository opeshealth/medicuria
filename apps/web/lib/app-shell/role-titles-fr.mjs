import jobCards from "../job-cards.json" with {type:"json"};
/** French display names of the staff job titles that sign-in shows (the identity name with the demo marker and module code removed). Display only: grants nothing. */
const ROLE_TITLES_FR=Object.freeze({
 "clinical staff":"Personnel soignant","registration clerk":"Agent d’enregistrement","identity administrator":"Administrateur des identités","scheduler":"Planificateur des rendez-vous",
 "waitlist coordinator":"Coordonnateur de la liste d’attente","scheduling supervisor":"Superviseur de la planification","triage nurse":"Infirmier ou infirmière de triage",
 "ward clerk":"Secrétaire de service","ward manager":"Responsable de service","admission approver":"Approbateur des admissions","clinician":"Clinicien",
 "credentialing clerk":"Agent des titres professionnels","credentialing officer":"Responsable des titres professionnels","allergy recorder":"Agent d’enregistrement des allergies",
 "reconciliation checker":"Vérificateur de la réconciliation","prescriber":"Prescripteur","order authorizer":"Autorisateur de prescriptions",
 "configuration maker":"Rédacteur de configuration","configuration checker":"Vérificateur de configuration","administering nurse":"Infirmier d’administration",
 "dose witness":"Témoin d’administration","nurse planner":"Planificateur des soins infirmiers","nursing checker":"Vérificateur des soins infirmiers","ward nurse":"Infirmier de service",
 "ordering clinician":"Clinicien prescripteur","laboratory technician":"Technicien de laboratoire","result verifier":"Valideur de résultats","bench technician without facility access":"Technicien de paillasse sans accès à l’établissement",
 "radiographer":"Manipulateur en radiologie","reporting radiologist":"Radiologue rapporteur","report verifier":"Valideur de comptes rendus",
 "pharmacy technician":"Préparateur en pharmacie","pharmacist":"Pharmacien ou pharmacienne","pharmacist without clinical facility access":"Pharmacien sans accès clinique à l’établissement",
 "stock and configuration checker":"Vérificateur des stocks et de la configuration","theatre booking clerk":"Agent de réservation du bloc opératoire","surgeon":"Chirurgien",
 "anaesthetist":"Anesthésiste","receiving ward nurse":"Infirmier du service d’accueil","emergency approver":"Approbateur des urgences",
 "blood bank technician":"Technicien de la banque de sang","screening and return reviewer":"Réviseur du dépistage et des retours","transfusion nurse":"Infirmier de transfusion","reaction reviewer":"Réviseur des réactions",
 "referral clerk":"Agent des références","referral authorizer":"Autorisateur des références","receiving clinician":"Clinicien destinataire",
 "referral evidence requester":"Demandeur de preuves de référence","referral evidence issuer":"Émetteur de preuves de référence","specialty clinician":"Clinicien spécialiste",
 "portal support officer":"Agent d’assistance du portail","identity and release verifier":"Vérificateur d’identité et de remise","portal configuration admin":"Administrateur de la configuration du portail",
 "cashier":"Caissier ou caissière","billing officer":"Agent de facturation","billing supervisor":"Superviseur de la facturation","insurance clerk":"Agent d’assurance","claims adjudicator":"Arbitre des réclamations",
 "adjudication checker":"Vérificateur des arbitrages","payer configuration maker":"Rédacteur de la configuration des payeurs","payer activation checker":"Vérificateur d’activation des payeurs",
 "procurement officer":"Agent des achats","procurement approver":"Approbateur des achats","buyer":"Acheteur","supplier qualifier":"Qualificateur de fournisseurs",
 "storekeeper":"Magasinier","stores supervisor":"Superviseur du magasin","biomedical technician":"Technicien biomédical","asset manager":"Gestionnaire des équipements","maintenance approver":"Approbateur de maintenance",
 "hr officer":"Agent des ressources humaines","hr approver":"Approbateur des ressources humaines","roster planner":"Planificateur des tableaux de service","roster reviewer":"Réviseur des tableaux de service",
 "labour rules maker":"Rédacteur des règles du travail","labour rules checker":"Vérificateur des règles du travail","payroll officer":"Agent de la paie","payroll approver":"Approbateur de paie",
 "transport dispatcher":"Régulateur des transports","transport crew member":"Équipier de transport","transport supervisor":"Superviseur des transports",
 "dietician":"Diététicien ou diététicienne","dietitian":"Diététicien ou diététicienne","nutrition approver":"Approbateur de nutrition","kitchen staff":"Personnel de cuisine","meal delivery porter":"Porteur de repas",
 "mortuary attendant":"Agent de la morgue","mortuary reviewer":"Réviseur de la morgue","handover officer":"Agent de remise","custody receiver and witness":"Réceptionnaire et témoin de garde",
 "mortality reference officer":"Agent de référence de mortalité","mortuary evidence requester":"Demandeur de preuves de la morgue","mortuary evidence issuer":"Émetteur de preuves de la morgue",
 "report viewer":"Lecteur de rapports","analytics engineer (maker)":"Ingénieur analytique (rédacteur)","analytics checker":"Vérificateur analytique","report designer":"Concepteur de rapports",
 "hierarchy editor":"Éditeur de la hiérarchie","hierarchy reviewer":"Réviseur de la hiérarchie","content author":"Auteur de contenu","clinical reviewer":"Réviseur clinique","policy reviewer":"Réviseur des politiques",
 "template author":"Auteur de modèles","template approver":"Approbateur de modèles","privacy intake officer":"Agent de réception des demandes de confidentialité","privacy reviewer":"Réviseur de la confidentialité",
 "directive maker":"Rédacteur de directives","directive checker":"Vérificateur de directives","directive activator":"Activateur de directives","consent clerk":"Agent des consentements",
 "privacy evidence requester":"Demandeur de preuves de confidentialité","privacy evidence issuer":"Émetteur de preuves de confidentialité","identity and grant reviewer":"Réviseur des identités et des droits",
 "audit search clerk":"Agent de recherche d’audit","audit reviewer":"Réviseur d’audit","integration engineer":"Ingénieur d’intégration","integration approver":"Approbateur d’intégration","replay operator":"Opérateur de relecture",
 "device enrolment officer":"Agent d’enrôlement des dispositifs","device reviewer":"Réviseur des dispositifs","notification composer":"Rédacteur de notifications","notification approver":"Approbateur de notifications",
 "notification recipient":"Destinataire de notifications","role route proposer":"Proposeur d’acheminement par rôle","role route activator":"Activateur d’acheminement par rôle",
 "offline clerk":"Agent hors ligne","transfer supervisor":"Superviseur des transferts","contract author":"Auteur de contrats","contract and transfer checker":"Vérificateur des contrats et des transferts",
 "programmes exchange maker":"Rédacteur des échanges de programmes","programmes exchange checker":"Vérificateur des échanges de programmes","programmes feedback owner":"Responsable des retours des programmes",
 "coverage desk officer":"Agent de couverture","coverage reviewer":"Réviseur de couverture","hospital finance officer":"Agent des finances de l’hôpital","hospital finance approver":"Approbateur des finances de l’hôpital",
 "fleet operator":"Opérateur de flotte","fleet approver":"Approbateur de flotte","reliability operator":"Opérateur de fiabilité","reliability approver":"Approbateur de fiabilité",
 "facility administrator":"Administrateur de l’établissement","it administrator":"Administrateur informatique","auditor":"Auditeur","accountant":"Comptable","driver":"Chauffeur","facilities officer":"Agent des installations",
 "staff member":"Membre du personnel",
 // Titles of the staff register that no job card has.
 "general practitioner":"Médecin généraliste","specialist physician":"Médecin spécialiste","triage officer":"Agent de triage","nursing supervisor":"Superviseur des soins infirmiers","appointment officer":"Agent des rendez-vous","blood bank officer":"Agent de la banque de sang","referral coordinator":"Coordonnateur des références","biomedical engineer":"Ingénieur biomédical","ambulance dispatcher":"Régulateur d’ambulances","mortuary officer":"Agent de la morgue","hospital administrator":"Administrateur de l’hôpital","clinical content administrator":"Administrateur du contenu clinique","privacy officer":"Responsable de la protection des données","security administrator":"Administrateur de la sécurité","it/integration officer":"Agent informatique et intégration","infrastructure administrator":"Administrateur de l’infrastructure","platform administrator":"Administrateur de la plateforme","uhc officer":"Agent de la couverture santé universelle","communications officer":"Agent de communication","medical device data verifier":"Vérificateur des données des dispositifs médicaux"
});
/** The job cards name a job first, so the job list, the header and the profile say the same words; the list above has the other titles. */
const CARDS=new Map(jobCards.map(card=>[card.en.toLowerCase(),card.fr]));
/** French title for a displayed English one; null when none is known. Ignores case and a leading module code. */
export function frenchRoleTitle(title){
 if(typeof title!=="string")return null;
 const key=title.trim().replace(/^(?:M\d{2}\s+)+/i,"").toLowerCase();
 return CARDS.get(key)??(Object.hasOwn(ROLE_TITLES_FR,key)?ROLE_TITLES_FR[key]:null);
}
