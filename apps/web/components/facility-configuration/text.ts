// Words of the hospital settings area and the publication screens, in English and French.
import type {ProfileValues} from "../../lib/facility-configuration/facility-settings";

export type Locale="en"|"fr";
export type SectionKey="overview"|"modules"|"server"|"backups"|"links"|"workflows"|"history"|"profile"|"identity"|"clinical"|"billing"|"documents"|"users"|"support"|"approvals"|"access"|"system";

export const AREA={
 en:{
  // sections of the control panel (drawing 23)
  overview:"Overview",modules:"Modules",server:"Server and services",backups:"Backups",links:"Links between services",workflows:"Workflows",monitor:"Monitor",decide:"Decide",moduleOff:"This module is switched off. Its settings are kept and apply when it is switched on again.",openModules:"Open Modules",
  pageTitle:"Control panel",index:"Control panel sections",intro:"Everything the hospital decides, and the state of the platform.",
  find:"Find a setting",results:"Settings found",noResults:"No setting matches this search.",moreResults:"Show {n} more",listFailed:"The list of settings could not be opened. Check the connection and try again.",worksIn:"Takes effect in",wholeHospital:"the whole hospital",counts:"counts",clearSearch:"Clear search",
  refresh:"Refresh",retry:"Try again",
  loadingPage:"Loading the hospital settings…",signin:"Sign in again to see the hospital settings.",signinLink:"Sign in",
  denied:"Your role cannot see this.",unavailable:"The hospital settings could not be loaded.",unavailableNote:"Nothing was changed. Try again in a moment.",
  changed:"Changed, not saved",waiting:"waiting",
  profile:"Hospital profile and structure",profileNote:"Name, language and formats, departments, wards, rooms and consultation points.",
  structure:"Departments, wards and consultation points",structureNote:"The hospital's departments, wards and rooms, the points where patients queue, and appointment rules.",
  identity:"Patients and reception",identityNote:"How patients are registered, appointments, identity proofs and the patient portal.",
  clinical:"Care and safety",clinicalNote:"Triage, observations, laboratory, imaging, pharmacy, wards and theatre. Some values need a second person before they are used.",
  billing:"Billing and insurance",billingNote:"Currency, prices, payment before service and insurance rules.",
  documents:"Documents and printing",documentsNote:"Logo, seal and contact details on prints, and document rules.",
  users:"Staff and privacy",usersNote:"Human resources, payroll and privacy.",
  support:"Stores and support",supportNote:"Stores, purchasing, equipment, kitchen, transport, mortuary and health programmes.",
  approvals:"Awaiting approval",approvalsNote:"Changes that need a second person before they take effect.",
  // one settings page (27 December 2026)
  searchHint:"For example: payment, PIN, discount",sectionPick:"Section",areaPick:"Area",access:"Access and sign-in",accessNote:"Sign-in, screen lock and who may open what.",
  system:"System",systemNote:"Alerts and messages, reports, connections, devices and backup.",
  areaProfile:"Name, language and formats",areaCurrency:"Currency",areaPrints:"Logo, seal and contact details",areaPrinting:"Printing",areaTree:"Departments and wards",areaPoints:"Consultation points",areaQuestions:"Arrival questions",areaRooms:"Wards and beds list",areaGovernance:"Clinical review rules",programmes:"Health programmes",
  show:"Show",all:"All",mineShort:"Can change",differentShort:"Changed",otherTopic:"Other rules",moreRows:"Show {n} more",mine:"I can change",different:"Not standard",noneInFilter:"No setting here matches this choice.",showAll:"Show all",
  on:"On",off:"Off",whenOff:"When off",whenOn:"When on",risk:"What to mind",secondAsk:"Second person",secondYes:"Another person must approve the change before it is used. Nobody approves their own change.",secondNo:"No second person: the change is used once it is saved, and stays in the history with your name.",secondThere:"The page where it is changed says whether another person must approve.",secondUnread:"Not known until the value is read.",
  holdersUnchecked:"Medicuria cannot check here whether somebody holds a ticked job. Check it in the staff list before you save: if nobody holds one of these jobs, no result can be validated.",
  standardUnread:"Standard: {v}, not read from the hospital yet",unread:"Not read from the hospital yet",entriesHere:"Entries",notKnownYet:"Not offered yet",moduleList:"Modules of this section",modulePick:"Module",standardShort:"Standard",allowedShort:"Allowed",openShort:"Open",failedShort:"Not loaded",notSetUp:"Not set up on this server",entry1:"1 entry",switches:"On or off",values:"Values and choices",lists:"Lists and longer forms",elsewhere:"Kept on another page",areaMore:"More hospital rules",areaCodes:"Recovery codes and other access rules",hiddenShort:"Not shown to your job",restore:"Use the standard value",
  whyShort:"Reason for the change",whyHint:"At least {n} characters. It is recorded with your name.",whyNeed:"Write the reason, in at least {n} characters.",whyPick:"Choose the reason.",valueNeed:"Check the value.",was:"Now",willBe:"New",
  withoutCheck:"With this, work goes on without a check that protects patients.",
  withoutCheckNames:"Warning: with this, work goes on without a check that protects patients: {names}. It is recorded with your name and reason.",
  safetyNow:"This switches off an automatic safety check that protects patients.",waitsNow:"A second person must approve it before it is used.",atOnce:"It applies as soon as you save it.",
  leaveTitle:"Leave without saving?",leaveBody:"The change you started is not saved.",leave:"Leave",stay:"Stay",
  areaDenied:"Your job cannot read the values of this area.",areaFailed:"The departments could not be read. Refresh the page to try again.",
  // profile forms
  profileLegend:"Name, language and formats",currencyLegend:"Currency",printLegend:"Contact details on prints",brandLegend:"Logo and seal",
  reason:"Reason for the change",reasonHint:"At least 3 characters. It is kept with the change.",
  save:"Save",saving:"Saving…",discard:"Discard changes",
  confirmSave:"Save these changes?",confirmSaveBody:"{section}: {changes}. The change applies at once and is recorded with your name and reason.",
  savedNote:"Saved. The change applies now.",stale:"Someone else changed these values. The latest values are shown; check them and save again.",
  notSaved:"Not saved. Check the values and try again.",cannotSave:"Your role cannot change these settings.",
  needName:"Enter the hospital name in Hospital profile first.",needCurrency:"Enter the currency in Billing and currency first.",needReason:"Give a reason of at least 3 characters.",
  required:"This field is required.",currencyBad:"Use the 3-letter code, for example XAF or EUR.",
  firstSetup:"The hospital profile has not been saved yet. The first save records the name, the currency and every value entered in the profile, billing and documents sections.",
  lastChange:"Last changed by {who} on {when}.",
  history:"Change history",historyEmpty:"No change has been recorded yet.",historyFailed:"The change history could not be loaded.",
  hWhat:"What changed",hReason:"Reason",hWho:"Changed by",hWhen:"When",
  staff:"Staff member",none:"None",empty:"Empty",imageSet:"Image chosen",imageNone:"No image",
  logoCurrent:"Current logo",
  // settings list
  current:"Current value",standard:"Standard value",allowed:"Allowed values",whereChanged:"Changed on",openPage:"Open {page}",
  entries:"{n} entries",noEntries:"No entry yet.",showEntries:"Show the entries",
  valueLoading:"Loading the current value…",valueFailed:"The current value could not be loaded.",valueDenied:"Your role cannot see the current value.",
  valueElsewhere:"Shown on the page where it is changed.",secret:"Hidden",
  colValue:"Value",colState:"State",colWho:"Changed by",colWhen:"When",notSaid:"Not recorded",
  secondPerson:"Needs a second person",
  notReady:"Not available yet",basis:"Reason for the rule",permission:"Who can change it",
  propose:"Propose a change",proposeFor:"Propose a change: {name}",send:"Send for approval",cancel:"Cancel",
  confirmSend:"Send this change for approval?",confirmSendBody:"{name}. A second person must approve it before it is used.",
  change:"Change",lookApprove:"Look and approve",changeFor:"Change: {name}",saveNow:"Save",sureTitle:"Are you sure?",confirmNow:"Save this change?",confirmNowBody:"{name}. It is recorded with your name and reason.",savedChange:"Saved.",
  safetyOff:"Warning: this switches off an automatic safety check that protects patients: {names}. It is recorded with your name and reason.",yes:"Yes",no:"No",choose:"Choose",
  installation:"Set at installation",installationValue:"Not shown here. The server keeps it.",installationWhere:"Where it is changed",noRight:"Your job can see this value, not change it.",
  notOffered:"The service does not offer this setting yet. Nothing can be changed here.",linesHint:"One per line.",waitsFor:"A change waits for a second person.",
  sent:"Sent for approval.",badField:"Check this field: {name}.",
  listHint:"Separate the values with commas.",groupSettings:"{n} settings",noSettings:"This section has no further setting.",
  // structure
  tree:"Departments, wards and rooms",treeFilter:"Find a department, ward or room",expandAll:"Expand all",collapseAll:"Collapse all",expand:"Expand",collapse:"Collapse",
  treeEmpty:"No department, ward or room has been recorded yet.",inUse:"In use now",inUseNote:"What the hospital works with today. Each list is kept on its own page.",inUseDepartments:"Departments",inUseWards:"Wards",inUsePoints:"Consultation points",inUseNone:"None yet",inUseFailed:"This list could not be read.",inUseLoading:"Loading",planEmpty:"The plan of the site is not drawn yet.",treeEmptyNote:"Add the first one in the location and service editor.",treeNoMatch:"Nothing matches this search.",
  truncated:"Only the 500 most recently changed entries are shown.",parentMissing:"Parent not found",cycle:"Parent loops back to itself",
  details:"Details",noSelection:"Choose a department, ward or room to see its details.",
  code:"Code",type:"Type",status:"Status",version:"Version",versions:"Recorded versions",parent:"Belongs to",department:"Department",effective:"In effect from",
  edit:"Edit in {page}",
  // approvals
  aWhat:"Change",aWho:"Asked by",aWhen:"When",aValues:"Current value → new value",aState:"State",
  approve:"Approve",
  approveAsk:"Approve this change?",approveBody:"{what}, asked by {who}. It takes effect once approved and your name is recorded.",
  
  approved:"Approved.",approveFailed:"Not approved. Try again.",
  refuse:"Refuse",refused:"Refused.",refuseFailed:"Not refused. Try again.",refuseAsk:"Refuse this change?",refuseBody:"{what}, asked by {who}. It is not used, and your name is recorded.",
  approveLaterBody:"{what}, asked by {who}. It can then be published, and your name is recorded.",
  directorDecides:"The hospital director decides.",otherDecides:"You asked for this change: another person decides.",sameChange:"To agree, make the same change in the settings.",
  signInSettings:"Sign-in and access settings",templateChange:"Document template: {name}",
  profileReadOnly:"You can read these values. The administrator changes them.",
  
  blocked:"Cannot be approved yet",noneWaiting:"Nothing is waiting for approval.",
  approvalsLoading:"Loading the changes awaiting approval…",approvalsFailed:"The changes awaiting approval could not all be loaded.",
  awaitingReview:"Awaiting review",awaitingPublication:"Awaiting publication",awaitingSecond:"Awaiting a second person",
  nothingBefore:"Nothing before",
  cfgChange:"Departments and services: {name}",cfgReview:"Departments: {name} waits for review.",cfgPublish:"Departments: {name} waits for publication.",waitsSecond:"{name}: a change waits for a second person.",waitsPublish:"{name} waits for publication.",
 },
 fr:{
  // sections of the control panel (drawing 23)
  overview:"Vue d’ensemble",modules:"Modules",server:"Serveur et services",backups:"Sauvegardes",links:"Liens entre services",workflows:"Parcours",monitor:"Surveiller",decide:"Décider",moduleOff:"Ce module est désactivé. Ses paramètres sont conservés et s’appliquent dès sa réactivation.",openModules:"Ouvrir Modules",
  pageTitle:"Panneau de contrôle",index:"Rubriques du panneau de contrôle",intro:"Tout ce que l’hôpital décide, et l’état de la plateforme.",
  find:"Chercher un paramètre",results:"Paramètres trouvés",noResults:"Aucun paramètre ne correspond à cette recherche.",moreResults:"Afficher {n} de plus",listFailed:"La liste des paramètres n’a pas pu s’ouvrir. Vérifiez la connexion et réessayez.",worksIn:"Prend effet dans",wholeHospital:"tout l’hôpital",counts:"compte",clearSearch:"Effacer la recherche",
  refresh:"Actualiser",retry:"Réessayer",
  loadingPage:"Chargement des paramètres de l'hôpital…",signin:"Reconnectez-vous pour voir les paramètres de l'hôpital.",signinLink:"Se connecter",
  denied:"Votre rôle ne permet pas de voir ceci.",unavailable:"Les paramètres de l'hôpital n'ont pas pu être chargés.",unavailableNote:"Rien n'a été modifié. Réessayez dans un instant.",
  changed:"Modifié, non enregistré",waiting:"en attente",
  profile:"Profil et structure de l’hôpital",profileNote:"Nom, langue et formats, services, unités, salles et points de consultation.",
  structure:"Services, unités et points de consultation",structureNote:"Les services, unités et salles de l'hôpital, les points où les patients font la file et les règles de rendez-vous.",
  identity:"Patients et accueil",identityNote:"Enregistrement des patients, rendez-vous, preuves d’identité et portail patient.",
  clinical:"Soins et sécurité",clinicalNote:"Tri, observations, laboratoire, imagerie, pharmacie, unités et bloc opératoire. Certaines valeurs demandent une deuxième personne avant leur utilisation.",
  billing:"Facturation et assurance",billingNote:"Devise, prix, paiement avant service et règles d’assurance.",
  documents:"Documents et impression",documentsNote:"Logo, sceau et coordonnées sur les impressions, et règles des documents.",
  users:"Personnel et confidentialité",usersNote:"Ressources humaines, paie et confidentialité.",
  support:"Stocks et services de soutien",supportNote:"Stocks, achats, équipements, cuisine, transport, morgue et programmes de santé.",
  approvals:"En attente d'approbation",approvalsNote:"Modifications qui exigent une seconde personne avant de prendre effet.",
  searchHint:"Par exemple : paiement, code PIN, remise",sectionPick:"Rubrique",areaPick:"Domaine",access:"Accès et connexion",accessNote:"Connexion, verrouillage de l’écran et droits d’accès.",
  system:"Système",systemNote:"Alertes et messages, rapports, connexions, appareils et sauvegarde.",
  areaProfile:"Nom, langue et formats",areaCurrency:"Devise",areaPrints:"Logo, sceau et coordonnées",areaPrinting:"Impression",areaTree:"Services et unités",areaPoints:"Points de consultation",areaQuestions:"Questions à l’arrivée",areaRooms:"Liste des unités et des lits",areaGovernance:"Règles de revue clinique",programmes:"Programmes de santé",
  show:"Afficher",all:"Tous",mineShort:"Modifiables",differentShort:"Changés",otherTopic:"Autres règles",moreRows:"Afficher {n} de plus",mine:"Je peux modifier",different:"Hors standard",noneInFilter:"Aucun paramètre ne correspond à ce choix.",showAll:"Tout afficher",
  on:"Activé",off:"Désactivé",whenOff:"Si désactivé",whenOn:"Si activé",risk:"À savoir avant de modifier",secondAsk:"Seconde personne",secondYes:"Une autre personne doit approuver la modification avant son utilisation. Personne n’approuve sa propre modification.",secondNo:"Pas de seconde personne : la modification s’applique dès l’enregistrement et reste dans l’historique avec votre nom.",secondThere:"La page où il se modifie indique si une autre personne doit approuver.",secondUnread:"Inconnu tant que la valeur n’est pas lue.",
  holdersUnchecked:"Medicuria ne peut pas vérifier ici si quelqu’un occupe un poste coché. Vérifiez-le dans la liste du personnel avant d’enregistrer : si personne n’occupe un de ces postes, aucun résultat ne pourra être validé.",
  standardUnread:"Standard : {v}, pas encore lu à l’hôpital",unread:"Pas encore lu à l’hôpital",entriesHere:"Entrées",notKnownYet:"Pas encore proposé",moduleList:"Modules de cette section",modulePick:"Module",standardShort:"Standard",allowedShort:"Autorisé",openShort:"Ouvrir",failedShort:"Non chargé",notSetUp:"Pas installé sur ce serveur",entry1:"1 entrée",switches:"Activé ou désactivé",values:"Valeurs et choix",lists:"Listes et formulaires",elsewhere:"Gérés sur une autre page",areaMore:"Autres règles de l’hôpital",areaCodes:"Codes de récupération et autres règles d’accès",hiddenShort:"Non visible pour votre poste",restore:"Reprendre la valeur standard",
  whyShort:"Motif de la modification",whyHint:"Au moins {n} caractères. Il est enregistré avec votre nom.",whyNeed:"Écrivez le motif, en au moins {n} caractères.",whyPick:"Choisissez le motif.",valueNeed:"Vérifiez la valeur.",was:"Actuel",willBe:"Nouveau",
  withoutCheck:"Avec ce choix, le travail continue sans un contrôle qui protège les patients.",
  withoutCheckNames:"Attention : avec ce choix, le travail continue sans un contrôle qui protège les patients : {names}. La modification est enregistrée avec votre nom et le motif.",
  safetyNow:"Ceci désactive un contrôle de sécurité automatique qui protège les patients.",waitsNow:"Une seconde personne doit l’approuver avant son utilisation.",atOnce:"La modification s’applique dès l’enregistrement.",
  leaveTitle:"Quitter sans enregistrer ?",leaveBody:"La modification commencée n’est pas enregistrée.",leave:"Quitter",stay:"Rester",
  areaDenied:"Votre poste ne permet pas de lire les valeurs de ce domaine.",areaFailed:"Les services n’ont pas pu être lus. Actualisez la page pour réessayer.",
  profileLegend:"Nom, langue et formats",currencyLegend:"Devise",printLegend:"Coordonnées sur les impressions",brandLegend:"Logo et sceau",
  reason:"Motif de la modification",reasonHint:"Au moins 3 caractères. Il est conservé avec la modification.",
  save:"Enregistrer",saving:"Enregistrement…",discard:"Annuler les modifications",
  confirmSave:"Enregistrer ces modifications ?",confirmSaveBody:"{section} : {changes}. La modification s'applique aussitôt et est enregistrée avec votre nom et le motif.",
  savedNote:"Enregistré. La modification s'applique maintenant.",stale:"Une autre personne a modifié ces valeurs. Les dernières valeurs sont affichées ; vérifiez-les puis enregistrez.",
  notSaved:"Non enregistré. Vérifiez les valeurs et réessayez.",cannotSave:"Votre rôle ne permet pas de modifier ces paramètres.",
  needName:"Saisissez d'abord le nom de l'hôpital dans Profil de l'hôpital.",needCurrency:"Saisissez d'abord la devise dans Facturation et devise.",needReason:"Indiquez un motif d'au moins 3 caractères.",
  required:"Ce champ est obligatoire.",currencyBad:"Utilisez le code à 3 lettres, par exemple XAF ou EUR.",
  firstSetup:"Le profil de l'hôpital n'a pas encore été enregistré. Le premier enregistrement retient le nom, la devise et toutes les valeurs saisies dans les sections profil, facturation et documents.",
  lastChange:"Dernière modification par {who} le {when}.",
  history:"Historique",historyEmpty:"Aucune modification n'a encore été enregistrée.",historyFailed:"L'historique des modifications n'a pas pu être chargé.",
  hWhat:"Ce qui a changé",hReason:"Motif",hWho:"Modifié par",hWhen:"Quand",
  staff:"Membre du personnel",none:"Aucun",empty:"Vide",imageSet:"Image choisie",imageNone:"Aucune image",
  logoCurrent:"Logo actuel",
  current:"Valeur actuelle",standard:"Valeur standard",allowed:"Valeurs autorisées",whereChanged:"Se modifie sur",openPage:"Ouvrir {page}",
  entries:"{n} entrées",noEntries:"Aucune entrée pour le moment.",showEntries:"Afficher les entrées",
  valueLoading:"Chargement de la valeur actuelle…",valueFailed:"La valeur actuelle n'a pas pu être chargée.",valueDenied:"Votre rôle ne permet pas de voir la valeur actuelle.",
  valueElsewhere:"Affichée sur la page où elle se modifie.",secret:"Masqué",
  colValue:"Valeur",colState:"État",colWho:"Modifié par",colWhen:"Quand",notSaid:"Non enregistré",
  secondPerson:"Exige une seconde personne",
  notReady:"Pas encore disponible",basis:"Raison de la règle",permission:"Qui peut le modifier",
  propose:"Proposer une modification",proposeFor:"Proposer une modification : {name}",send:"Envoyer pour approbation",cancel:"Annuler",
  confirmSend:"Envoyer cette modification pour approbation ?",confirmSendBody:"{name}. Une seconde personne doit l'approuver avant qu'elle soit utilisée.",
  change:"Modifier",lookApprove:"Voir et approuver",changeFor:"Modifier : {name}",saveNow:"Enregistrer",sureTitle:"Êtes-vous sûr ?",confirmNow:"Enregistrer cette modification ?",confirmNowBody:"{name}. La modification est enregistrée avec votre nom et le motif.",savedChange:"Enregistré.",
  safetyOff:"Attention : ceci désactive un contrôle de sécurité automatique qui protège les patients : {names}. La modification est enregistrée avec votre nom et le motif.",yes:"Oui",no:"Non",choose:"Choisir",
  installation:"Défini à l’installation",installationValue:"Non affichée ici. Le serveur la conserve.",installationWhere:"Où elle se modifie",noRight:"Votre poste peut voir cette valeur, pas la modifier.",
  notOffered:"Le service ne propose pas encore ce paramètre. Rien ne peut être modifié ici.",linesHint:"Un par ligne.",waitsFor:"Une modification attend une seconde personne.",
  sent:"Envoyé pour approbation.",badField:"Vérifiez ce champ : {name}.",
  listHint:"Séparez les valeurs par des virgules.",groupSettings:"{n} paramètres",noSettings:"Cette section n'a pas d'autre paramètre.",
  tree:"Services, unités et salles",treeFilter:"Chercher un service, une unité ou une salle",expandAll:"Tout développer",collapseAll:"Tout réduire",expand:"Développer",collapse:"Réduire",
  treeEmpty:"Aucun service, unité ou salle n'a encore été enregistré.",inUse:"En service actuellement",inUseNote:"Ce avec quoi l’hôpital travaille aujourd’hui. Chaque liste est tenue sur sa propre page.",inUseDepartments:"Services",inUseWards:"Unités d’hospitalisation",inUsePoints:"Points de consultation",inUseNone:"Aucun pour l’instant",inUseFailed:"Cette liste n’a pas pu être lue.",inUseLoading:"Chargement",planEmpty:"Le plan du site n’est pas encore établi.",treeEmptyNote:"Ajoutez le premier dans l'éditeur des lieux et services.",treeNoMatch:"Rien ne correspond à cette recherche.",
  truncated:"Seules les 500 entrées modifiées le plus récemment sont affichées.",parentMissing:"Parent introuvable",cycle:"Le parent renvoie à lui-même",
  details:"Détails",noSelection:"Choisissez un service, une unité ou une salle pour voir ses détails.",
  code:"Code",type:"Type",status:"Statut",version:"Version",versions:"Versions enregistrées",parent:"Rattaché à",department:"Service",effective:"En vigueur depuis",
  edit:"Modifier dans {page}",
  aWhat:"Modification",aWho:"Demandé par",aWhen:"Quand",aValues:"Valeur actuelle → nouvelle valeur",aState:"État",
  approve:"Approuver",
  approveAsk:"Approuver cette modification ?",approveBody:"{what}, demandé par {who}. Elle prend effet dès l'approbation et votre nom est enregistré.",
  
  approved:"Approuvé.",approveFailed:"Non approuvé. Réessayez.",
  refuse:"Refuser",refused:"Refusé.",refuseFailed:"Non refusé. Réessayez.",refuseAsk:"Refuser cette modification ?",refuseBody:"{what}, demandé par {who}. Elle n’est pas appliquée et votre nom est enregistré.",
  approveLaterBody:"{what}, demandé par {who}. Il pourra ensuite être publié et votre nom est enregistré.",
  directorDecides:"La direction de l’hôpital décide.",otherDecides:"Vous avez demandé cette modification : une autre personne décide.",sameChange:"Pour accepter, faites la même modification dans les paramètres.",
  signInSettings:"Paramètres de connexion et d’accès",templateChange:"Modèle de document : {name}",
  profileReadOnly:"Vous pouvez lire ces valeurs. L’administrateur les modifie.",
  
  blocked:"Ne peut pas encore être approuvé",noneWaiting:"Rien n'attend d'approbation.",
  approvalsLoading:"Chargement des modifications en attente d'approbation…",approvalsFailed:"Les modifications en attente n'ont pas toutes pu être chargées.",
  awaitingReview:"En attente de revue",awaitingPublication:"En attente de publication",awaitingSecond:"En attente d'une seconde personne",
  nothingBefore:"Rien auparavant",
  cfgChange:"Services et prestations : {name}",cfgReview:"Services : {name} attend une revue.",cfgPublish:"Services : {name} attend sa publication.",waitsSecond:"{name} : un changement attend une seconde personne.",waitsPublish:"{name} attend sa publication.",
 }
} satisfies Record<Locale,Record<string,string>>;

/** Which section of the settings area holds the settings of each work area. Anything not listed goes to Stores and support services. */
export const SECTION_OF:Record<string,SectionKey>={
 M01:"identity",M18:"identity",M02:"identity",
 M03:"clinical",M04:"clinical",M05:"clinical",M06:"clinical",M07:"clinical",M08:"clinical",M09:"clinical",M10:"clinical",M11:"clinical",M12:"clinical",M13:"clinical",M14:"clinical",M15:"clinical",M16:"clinical",M17:"clinical",M26:"clinical",M30:"clinical",
 M19:"billing",M20:"billing",M31:"documents",M33:"access",M24:"users",M32:"users",M29:"profile",
 M28:"system",M34:"system",M35:"system",M36:"system",M37:"system",M38:"system",M40:"system"
};
/** What the platform does now: read only, except the module switches and "Back up now". */
export const MONITOR:SectionKey[]=["overview","modules","server","backups","links"];
/** The categories of settings, in the drawn order. */
export const SECTIONS:SectionKey[]=["identity","clinical","billing","support","users","access","profile","documents","system"];
/** Everything a person decides on this page. */
export const DECIDE:SectionKey[]=["approvals","workflows",...SECTIONS,"history"];
/** The fields of the shared hospital profile, by the section that saves them. */
export const PROFILE_FIELDS:Partial<Record<SectionKey,(keyof ProfileValues)[]>>={
 profile:["hospitalName","defaultLanguage","dateFormat","timeFormat"],
 billing:["defaultCurrency"],
 documents:["address","phone","email","city","logoMediaType","logoBase64","sealMediaType","sealBase64","taxNumber","authorisationNumber","openingHours","confidentialityLine","sealWatermark"]
};

/** Plain names of the stored fields of a department, ward, room or service. */
const FIELD_WORDS:Record<string,[string,string]>={
 title:["Name","Nom"],locationRef:["Location","Lieu"],departmentRef:["Department","Service"],serviceCode:["Service code","Code de la prestation"],
 schemaVersion:["Format version","Version du format"],changeImpact:["Effect of the change","Effet de la modification"],parentRef:["Belongs to","Rattaché à"],
 effectiveAt:["In effect from","En vigueur depuis"],retiredReason:["Reason for retiring","Motif du retrait"],description:["Notes","Notes"],supersedesRef:["Replaces","Remplace"],
 hospitalName:["Hospital name","Nom de l'hôpital"],defaultCurrency:["Currency","Devise"],defaultLanguage:["Language","Langue"],dateFormat:["Date format","Format de date"],timeFormat:["Time format","Format de l'heure"],
 address:["Address on prints","Adresse sur les impressions"],phone:["Telephone on prints and in Help","Téléphone sur les impressions et dans l’aide"],email:["Email on prints","E-mail sur les impressions"],city:["City on the seal","Ville sur le sceau"],taxNumber:["Tax number (NIU)","Numéro fiscal (NIU)"],authorisationNumber:["Authorisation number","Numéro d'autorisation"],
 openingHours:["Opening hours on prints","Heures d’ouverture sur les impressions"],confidentialityLine:["Confidentiality line on prints","Mention de confidentialité sur les impressions"],sealWatermark:["Pale seal behind printed pages","Sceau pâle derrière les pages imprimées"],
 logoMediaType:["Logo","Logo"],logoBase64:["Logo","Logo"],sealMediaType:["Seal","Sceau"],sealBase64:["Seal","Sceau"]
};
export function fieldWord(name:string,locale:Locale):string{
 const hit=FIELD_WORDS[name];
 if(hit)return hit[locale==="fr"?1:0];
 const words=name.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/[_.\-]+/g," ").trim().toLowerCase();
 return words?words.charAt(0).toUpperCase()+words.slice(1):name;
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId=(v:unknown)=>typeof v==="string"&&UUID.test(v);
/** People are shown by name; an identifier is never shown to staff. */
export const person=(v:string|null|undefined,t:{staff:string})=>!v?"":isId(v)?t.staff:v;
export const fill=(text:string,values:Record<string,string|number>)=>text.replace(/\{(\w+)\}/g,(_,k:string)=>String(values[k]??""));
