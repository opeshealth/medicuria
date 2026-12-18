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
  loading:"Reading…",unread:"This could not be read, so it is not shown as empty.",denied:"Your job does not include this list.",off:"This area is not switched on for this hospital.",
  login:"Sign in again to continue.",retry:"Try again",notRead:"Not read",saved:"Saved",secondPerson:"A second person completes this step; the service refuses the person who started it.",
  stepNote:"This will be recorded.",preview:"Preview",printPreview:"Print preview",onScreen:"On screen",missing:"Not recorded",
  attachOff:"Attachments are not connected to a file store for this register yet.",
  prepared:"Prepared by",checkedBy:"Checked by",record:"Record",copyOf:"Register",
  openRecord:"Open the existing screen",toDo:"Waiting for a step",count:(a:number,b:number)=>a+" / "+b,
  roleLine:(role:string,date:string)=>role+" · "+date,
  offlineBanner:"You are offline.",
  chipsOff:"Switching a clinic off is a hospital setting: it is not connected here.",
 },
 fr:{
  search:"Chercher",searchLabel:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",all:"Tous",export:"Exporter",printList:"Imprimer la liste",open:"Ouvrir",state:"État",
  nothingHere:"Rien ici.",details:"Détails",attachments:"Pièces jointes",history:"Historique (ajouts seulement)",recorded:"Saisi à chaque étape",
  correct:"Corriger",print:"Imprimer",attach:"Joindre",noFile:"Aucun fichier.",file:"Fichier",by:"Par",reasonOrNote:"Motif ou note",checked:"J'ai vérifié",save:"Enregistrer",close:"Fermer",
  fillIn:"Renseignez : ",tick:"Cochez la confirmation.",zeroOrMore:"Zéro ou plus.",correctionReason:"Motif",nothingChanged:"Aucun changement.",
  welcome:"Bon retour,",next:"Élément suivant",waitingForMe:"À traiter",work:"Travail en attente",what:"Objet",where:"Rubrique",byArea:"Par rubrique",latest:"Activité récente",
  nothingWaiting:"Rien à traiter.",reports:"Rapports",reportsSub:"Chaque registre par état, imprimable.",register:"Registre",
  notifications:"Notifications",notificationsSub:"Les urgentes ne peuvent pas être désactivées.",settingsWord:"Réglages",markAllRead:"Tout marquer lu",when:"Quand",message:"Message",priority:"Priorité",
  urgent:"Urgent",newWord:"Nouveau",read:"Lu",noNotification:"Aucune notification.",
  help:"Aide",helpSub:"Fonctionnement.",common:"Tâches courantes",
  notConnected:"Non connecté",notConnectedStep:"Non connecté : ",rule:"Règle",
  discard:"Annuler",sendForApproval:"Envoyer pour approbation",alwaysOn:"Toujours actif",reasonForChange:"Motif du changement",
  settingsSub:"Choisis à l'installation ; un changement exige une seconde personne.",settingsNone:"Non lu",
  loading:"Lecture…",unread:"Cette liste n'a pas pu être lue ; elle n'est donc pas présentée comme vide.",denied:"Votre fonction ne donne pas accès à cette liste.",off:"Cette rubrique n'est pas activée pour cet hôpital.",
  login:"Reconnectez-vous pour continuer.",retry:"Réessayer",notRead:"Non lu",saved:"Enregistré",secondPerson:"Une seconde personne termine cette étape ; le service refuse la personne qui l'a commencée.",
  stepNote:"Ceci sera enregistré.",preview:"Aperçu",printPreview:"Aperçu avant impression",onScreen:"À l'écran",missing:"Non renseigné",
  attachOff:"Les pièces jointes ne sont pas encore reliées à un stockage de fichiers pour ce registre.",
  prepared:"Établi par",checkedBy:"Vérifié par",record:"Dossier",copyOf:"Registre",
  openRecord:"Ouvrir l'écran existant",toDo:"En attente d'une étape",count:(a:number,b:number)=>a+" / "+b,
  roleLine:(role:string,date:string)=>role+" · "+date,
  offlineBanner:"Vous êtes hors connexion.",
  chipsOff:"Désactiver une clinique est un réglage de l'hôpital : il n'est pas relié ici.",
 },
} as const;
export const wordsFor=(lang:Lang)=>W[lang==="fr"?"fr":"en"];
export type Words=(typeof W)["en"]|(typeof W)["fr"];
export const pick=(b:readonly [string,string],lang:Lang)=>b[lang==="fr"?1:0];

