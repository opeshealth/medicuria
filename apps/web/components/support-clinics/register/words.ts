import type {Lang} from "./types";

/** The words of the register screens that are not in a drawing's data: taken from the drawings' shared shell (English and French). */
export const W={
 en:{
  search:"Search this list",searchLabel:"Search",sort:"Sort",asListed:"As listed",byName:"By name",all:"All",export:"Export",printList:"Print list",open:"Open",state:"State",
  nothingHere:"Nothing here.",details:"Details",attachments:"Attachments",history:"History (added to, never edited)",recorded:"Recorded at each step",
  correct:"Correct details",print:"Print",attach:"Attach",noFile:"No file.",file:"File",by:"By",reasonOrNote:"Reason or note",checked:"I have checked this",save:"Save",close:"Close",
  fillIn:"Fill in: ",tick:"Tick the confirmation.",zeroOrMore:"Zero or more.",correctionReason:"Reason for the correction",nothingChanged:"Nothing was changed.",
  welcome:"Welcome back,",next:"Next item",waitingForMe:"Waiting for me",work:"Work waiting",what:"What",where:"Where",byArea:"Waiting by area",latest:"Latest activity",
  nothingWaiting:"Nothing waiting.",reports:"Reports",reportsSub:"Each register by state, with a printed copy.",register:"Register",
  notifications:"Notifications",notificationsSub:"Urgent ones cannot be turned off.",settingsWord:"Settings",markAllRead:"Mark all read",when:"When",message:"Message",priority:"Priority",
  urgent:"Urgent",newWord:"New",read:"Read",noNotification:"No notification.",
  help:"Help",helpSub:"How this workspace works.",common:"Common tasks",
  notConnected:"Not connected",notConnectedStep:"Not connected: ",rule:"Rule",
  discard:"Discard",sendForApproval:"Send for approval",alwaysOn:"Always on",reasonForChange:"Reason for the change",
  settingsSub:"Chosen at installation; a change needs a second person.",settingsNone:"Not read",
  loading:"Readingâ€¦",unread:"This could not be read, so it is not shown as empty.",denied:"Your job does not include this list.",off:"This area is not switched on for this hospital.",
  login:"Sign in again to continue.",retry:"Try again",notRead:"Not read",saved:"Saved",secondPerson:"A second person completes this step; the service refuses the person who started it.",
  stepNote:"This will be recorded.",preview:"Preview",printPreview:"Print preview",onScreen:"On screen",missing:"Not recorded",
  attachOff:"Attachments are not connected to a file store for this register yet.",
  prepared:"Prepared by",checkedBy:"Checked by",record:"Record",copyOf:"Register",
  openRecord:"Open the existing screen",toDo:"Waiting for a step",count:(a:number,b:number)=>a+" / "+b,
  roleLine:(role:string,date:string)=>role+" Â· "+date,
  offlineBanner:"You are offline.",
  chipsOff:"Switching a clinic off is a hospital setting: it is not connected here.",
 },
 fr:{
  search:"Chercher",searchLabel:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",all:"Tous",export:"Exporter",printList:"Imprimer la liste",open:"Ouvrir",state:"Ã‰tat",
  nothingHere:"Rien ici.",details:"DÃ©tails",attachments:"PiÃ¨ces jointes",history:"Historique (ajouts seulement)",recorded:"Saisi Ã  chaque Ã©tape",
  correct:"Corriger",print:"Imprimer",attach:"Joindre",noFile:"Aucun fichier.",file:"Fichier",by:"Par",reasonOrNote:"Motif ou note",checked:"J'ai vÃ©rifiÃ©",save:"Enregistrer",close:"Fermer",
  fillIn:"Renseignez : ",tick:"Cochez la confirmation.",zeroOrMore:"ZÃ©ro ou plus.",correctionReason:"Motif",nothingChanged:"Aucun changement.",
  welcome:"Bon retour,",next:"Ã‰lÃ©ment suivant",waitingForMe:"Ã€ traiter",work:"Travail en attente",what:"Objet",where:"Rubrique",byArea:"Par rubrique",latest:"ActivitÃ© rÃ©cente",
  nothingWaiting:"Rien Ã  traiter.",reports:"Rapports",reportsSub:"Chaque registre par Ã©tat, imprimable.",register:"Registre",
  notifications:"Notifications",notificationsSub:"Les urgentes ne peuvent pas Ãªtre dÃ©sactivÃ©es.",settingsWord:"RÃ©glages",markAllRead:"Tout marquer lu",when:"Quand",message:"Message",priority:"PrioritÃ©",
  urgent:"Urgent",newWord:"Nouveau",read:"Lu",noNotification:"Aucune notification.",
  help:"Aide",helpSub:"Fonctionnement.",common:"TÃ¢ches courantes",
  notConnected:"Non connectÃ©",notConnectedStep:"Non connectÃ© : ",rule:"RÃ¨gle",
  discard:"Annuler",sendForApproval:"Envoyer pour approbation",alwaysOn:"Toujours actif",reasonForChange:"Motif du changement",
  settingsSub:"Choisis Ã  l'installation ; un changement exige une seconde personne.",settingsNone:"Non lu",
  loading:"Lectureâ€¦",unread:"Cette liste n'a pas pu Ãªtre lue ; elle n'est donc pas prÃ©sentÃ©e comme vide.",denied:"Votre fonction ne donne pas accÃ¨s Ã  cette liste.",off:"Cette rubrique n'est pas activÃ©e pour cet hÃ´pital.",
  login:"Reconnectez-vous pour continuer.",retry:"RÃ©essayer",notRead:"Non lu",saved:"EnregistrÃ©",secondPerson:"Une seconde personne termine cette Ã©tape ; le service refuse la personne qui l'a commencÃ©e.",
  stepNote:"Ceci sera enregistrÃ©.",preview:"AperÃ§u",printPreview:"AperÃ§u avant impression",onScreen:"Ã€ l'Ã©cran",missing:"Non renseignÃ©",
  attachOff:"Les piÃ¨ces jointes ne sont pas encore reliÃ©es Ã  un stockage de fichiers pour ce registre.",
  prepared:"Ã‰tabli par",checkedBy:"VÃ©rifiÃ© par",record:"Dossier",copyOf:"Registre",
  openRecord:"Ouvrir l'Ã©cran existant",toDo:"En attente d'une Ã©tape",count:(a:number,b:number)=>a+" / "+b,
  roleLine:(role:string,date:string)=>role+" Â· "+date,
  offlineBanner:"Vous Ãªtes hors connexion.",
  chipsOff:"DÃ©sactiver une clinique est un rÃ©glage de l'hÃ´pital : il n'est pas reliÃ© ici.",
 },
} as const;
export const wordsFor=(lang:Lang)=>W[lang==="fr"?"fr":"en"];
export type Words=(typeof W)["en"]|(typeof W)["fr"];
export const pick=(b:readonly [string,string],lang:Lang)=>b[lang==="fr"?1:0];

