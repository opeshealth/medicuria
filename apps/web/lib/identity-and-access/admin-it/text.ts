/** Words of the drawn administration and IT screens that are not part of a register (the register's own words are in spec.ts). English and French. */
import type {Lang} from "./model.ts";

type Words={
 open:string;close:string;confirm:string;save:string;cancel:string;print:string;printList:string;export:string;exportDone:string;all:string;search:string;searchLabel:string;sort:string;asListed:string;byName:string;
 nothing:string;nothingWaiting:string;nothingYet:string;nothingRecorded:string;noFile:string;noNotice:string;file:string;by:string;state:string;
 details:string;attachments:string;attach:string;attachAFile:string;history:string;correct:string;correctReason:string;reasonOrNote:string;rule:string;
 welcome:string;nextItem:string;waitingForMe:string;workWaiting:string;what:string;where:string;byArea:string;latest:string;
 reports:string;reportsSub:string;register:string;registerPaper:string;settings:string;notices:string;help:string;
 when:string;message:string;priority:string;urgent:string;newOne:string;readOne:string;markAllRead:string;noticeSettings:string;noticesSub:string;
 helpSub:string;commonTasks:string;
 loading:string;offline:string;offlineNote:string;signedOut:string;signedOutNote:string;denied:string;deniedNote:string;failed:string;failedNote:string;retry:string;backToWork:string;
 notConnected:string;notConnectedWhy:string;notConnectedStep:string;notConnectedList:string;notConnectedCreate:string;notRead:string;someNotRead:(n:number)=>string;notYours:string;notYoursLine:(items:string)=>string;
 fillIn:string;fillNumber:string;fillDate:string;fillTime:string;tickConfirm:string;secondPerson:string;recordOnly:string;recordOnlyWhy:string;createNote:string;noted:string;correctNote:string;whoTakes:(who:string,steps:string)=>string;listsLoading:string;saved:string;refused:string;done:string;
 required:string;optional:string;chooseOne:string;sending:string;
 showing:(a:number,b:number)=>string;records:(n:number)=>string;
 printPreviewTitle:string;paperList:string;
 hierarchyNote:string;
 settingsSub:string;settingsNote:string;settingsOpen:string;sectionsLabel:string;discard:string;sendForApproval:string;alwaysOn:string;on:string;off:string;
 breadcrumb:string;back:string;
 verifyIntegrity:string;verifyResult:(ok:number,bad:number,n:number)=>string;verifyNone:string;
 codeOnce:string;codeNote:string;
 areaOf:string;
};
const EN:Words={
 open:"Open",close:"Close",confirm:"Confirm",save:"Save",cancel:"Cancel",print:"Print",printList:"Print list",export:"Export",exportDone:"File downloaded",all:"All",
 search:"Search this list",searchLabel:"Search",sort:"Sort",asListed:"As listed",byName:"By name",
 nothing:"Nothing here.",nothingWaiting:"Nothing waiting.",nothingYet:"Nothing yet.",nothingRecorded:"Nothing recorded.",noFile:"No file.",noNotice:"No notification.",file:"File",by:"By",state:"State",
 details:"Details",attachments:"Attachments",attach:"Attach",attachAFile:"Attach a file",history:"History (added to, never edited)",correct:"Add a correction note",correctReason:"Reason for the correction",
 reasonOrNote:"Reason or note",rule:"Rule",
 welcome:"Welcome back,",nextItem:"Next item",waitingForMe:"Waiting for me",workWaiting:"Work waiting",what:"What",where:"Where",byArea:"Waiting by area",latest:"Latest activity",
 reports:"Reports",reportsSub:"Each register by state, with a printed copy.",register:"Register",registerPaper:"REGISTER",settings:"Settings",notices:"Notifications",help:"Help",
 when:"When",message:"Message",priority:"Priority",urgent:"Urgent",newOne:"New",readOne:"Read",markAllRead:"Mark all read",noticeSettings:"Settings",noticesSub:"Urgent ones cannot be turned off.",
 helpSub:"How this workspace works.",commonTasks:"Common tasks",
 loading:"Loading…",offline:"You are offline",offlineNote:"The list is not read while offline; nothing is shown as current.",signedOut:"You are signed out",signedOutNote:"Sign in with your staff ID and PIN or password.",
 denied:"Not allowed",deniedNote:"Your job cannot open this page.",failed:"This could not be read",failedNote:"Nothing is shown as current. Check the connection, then try again.",retry:"Try again",backToWork:"Back to work",
 notConnected:"Not connected",notConnectedWhy:"Why: ",notConnectedStep:"Not connected: this step is not sent to a service yet, so it cannot be saved here.",
 notConnectedList:"Not connected: no list is read for this page yet, so none is shown.",notConnectedCreate:"Not connected: nothing is saved from this form yet.",
 notRead:"Not read",notYours:"Not part of your job",notYoursLine:items=>"Not part of your job, so not counted: "+items+".",someNotRead:n=>n===1?"1 list could not be read, so it is not counted.":n+" lists could not be read, so they are not counted.",
 fillIn:"Fill in: ",recordOnly:"Record only — not carried out by the system",recordOnlyWhy:"Record only — not carried out by the system. This step is written in the record’s history with who, when and why; the system does not perform it. Carry it out by the hospital’s own procedure.",fillNumber:"Zero or more: ",fillDate:"Give a date: ",fillTime:"Give a time (hh:mm): ",tickConfirm:"Tick the confirmation.",secondPerson:"A second person decides this: the service refuses your own request.",
 createNote:"Record only: this form writes a note in this list. Nothing is created in the hospital.",noted:"Note written. Nothing else was changed.",
 correctNote:"This adds a line to the history. The details shown stay as they are. Fill in only what was wrong.",
 whoTakes:(who,steps)=>"Next step for "+who+": "+steps+".",listsLoading:"Reading the lists of this form…",
 saved:"Saved",refused:"The action was refused. Check the details, then try again.",done:"Done.",
 required:"required",optional:"optional",chooseOne:"—",sending:"Sending…",
 showing:(a,b)=>a+" / "+b,records:n=>n===1?"1 record":n+" records",
 printPreviewTitle:"HÔPITAL PADRE PIO",paperList:"List",
 hierarchyNote:"",
 settingsSub:"Chosen at installation; a change needs a second person.",settingsNote:"These settings are read and changed in Hospital settings. This drawn page has no setting store of its own, so no value is shown and nothing is saved from it.",
 settingsOpen:"Open Hospital settings",sectionsLabel:"Settings sections",discard:"Discard",sendForApproval:"Send for approval",alwaysOn:"Always on",on:"On",off:"Off",
 breadcrumb:"Path",back:"Back",
 verifyIntegrity:"Verify integrity",verifyResult:(ok,bad,n)=>bad?"The audit trail is not intact ("+bad+" of "+n+" parts).":"The audit trail is intact ("+ok+" checked).",verifyNone:"No stream is listed to check.",
 codeOnce:"Give this code to the person. It is shown once, works once and expires at",codeNote:"The person opens Recover your account on the sign-in page and types their staff ID, this code and a new PIN or password.",
 areaOf:"Area"
};
const FR:Words={
 open:"Ouvrir",close:"Fermer",confirm:"Confirmer",save:"Enregistrer",cancel:"Annuler",print:"Imprimer",printList:"Imprimer la liste",export:"Exporter",exportDone:"Fichier téléchargé",all:"Tous",
 search:"Chercher",searchLabel:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",
 nothing:"Rien ici.",nothingWaiting:"Rien à traiter.",nothingYet:"Rien pour le moment.",nothingRecorded:"Rien d’enregistré.",noFile:"Aucun fichier.",noNotice:"Aucune notification.",file:"Fichier",by:"Par",state:"État",
 details:"Détails",attachments:"Pièces jointes",attach:"Joindre",attachAFile:"Joindre",history:"Historique (ajouts seulement)",correct:"Ajouter une note de correction",correctReason:"Motif",
 reasonOrNote:"Motif ou note",rule:"Règle",
 welcome:"Bon retour,",nextItem:"Élément suivant",waitingForMe:"À traiter",workWaiting:"Travail en attente",what:"Objet",where:"Rubrique",byArea:"Par rubrique",latest:"Activité récente",
 reports:"Rapports",reportsSub:"Chaque registre par état, imprimable.",register:"Registre",registerPaper:"REGISTRE",settings:"Paramètres",notices:"Notifications",help:"Aide",
 when:"Quand",message:"Message",priority:"Priorité",urgent:"Urgent",newOne:"Nouveau",readOne:"Lu",markAllRead:"Tout marquer lu",noticeSettings:"Réglages",noticesSub:"Les urgentes ne peuvent pas être désactivées.",
 helpSub:"Fonctionnement.",commonTasks:"Tâches courantes",
 loading:"Chargement…",offline:"Hors connexion",offlineNote:"La liste n’est pas lue hors connexion ; rien n’est présenté comme à jour.",signedOut:"Déconnecté",signedOutNote:"Connectez-vous avec votre matricule et votre code ou mot de passe.",
 denied:"Non autorisé",deniedNote:"Votre poste ne permet pas d’ouvrir cette page.",failed:"Lecture impossible",failedNote:"Rien n’est présenté comme à jour. Vérifiez la connexion, puis réessayez.",retry:"Réessayer",backToWork:"Revenir",
 notConnected:"Non connecté",notConnectedWhy:"Pourquoi : ",notConnectedStep:"Non connecté : cette étape n’est pas encore envoyée à un service, elle ne peut donc pas être enregistrée ici.",
 notConnectedList:"Non connecté : aucune liste n’est encore lue pour cette page, donc aucune n’est affichée.",notConnectedCreate:"Non connecté : rien n’est enregistré à partir de ce formulaire pour le moment.",
 notRead:"Non lu",notYours:"Hors de votre poste",notYoursLine:items=>"Hors de votre poste, donc non compté : "+items+".",someNotRead:n=>n===1?"1 liste n’a pas pu être lue ; elle n’est pas comptée.":n+" listes n’ont pas pu être lues ; elles ne sont pas comptées.",
 fillIn:"Renseignez : ",recordOnly:"Enregistrement seulement — non exécuté par le système",recordOnlyWhy:"Enregistrement seulement — non exécuté par le système. Cette étape est inscrite dans l’historique avec qui, quand et pourquoi ; le système ne l’exécute pas. Réalisez-la selon la procédure de l’hôpital.",fillNumber:"Zéro ou plus : ",fillDate:"Indiquez une date : ",fillTime:"Indiquez une heure (hh:mm) : ",tickConfirm:"Cochez la confirmation.",secondPerson:"Une seconde personne décide : le service refuse votre propre demande.",
 createNote:"Enregistrement seulement : ce formulaire écrit une note dans cette liste. Rien n’est créé dans l’hôpital.",noted:"Note écrite. Rien d’autre n’a changé.",
 correctNote:"Ceci ajoute une ligne à l’historique. Les détails affichés restent tels quels. Remplissez seulement ce qui était faux.",
 whoTakes:(who,steps)=>"Prochaine étape pour "+who+" : "+steps+".",listsLoading:"Lecture des listes du formulaire…",
 saved:"Enregistré",refused:"L’action a été refusée. Vérifiez les informations, puis réessayez.",done:"Terminé.",
 required:"obligatoire",optional:"facultatif",chooseOne:"—",sending:"Envoi…",
 showing:(a,b)=>a+" / "+b,records:n=>n===1?"1 enregistrement":n+" enregistrements",
 printPreviewTitle:"HÔPITAL PADRE PIO",paperList:"Liste",
 hierarchyNote:"",
 settingsSub:"Choisis à l’installation ; un changement exige une seconde personne.",settingsNote:"Ces paramètres se lisent et se changent dans Paramètres de l’hôpital. Cette page dessinée n’a pas de réserve de paramètres : aucune valeur n’est affichée et rien n’y est enregistré.",
 settingsOpen:"Ouvrir les paramètres de l’hôpital",sectionsLabel:"Sections des paramètres",discard:"Annuler",sendForApproval:"Envoyer pour approbation",alwaysOn:"Toujours actif",on:"Activé",off:"Désactivé",
 breadcrumb:"Chemin",back:"Retour",
 verifyIntegrity:"Vérifier l’intégrité",verifyResult:(ok,bad,n)=>bad?"Le journal d’audit n’est pas intact ("+bad+" partie(s) sur "+n+").":"Le journal d’audit est intact (contrôlé : "+ok+").",verifyNone:"Aucun flux à vérifier.",
 codeOnce:"Donnez ce code à la personne. Il s’affiche une seule fois, sert une fois et expire à",codeNote:"La personne ouvre Récupérer votre compte sur la page de connexion et saisit son matricule, ce code et un nouveau code PIN ou mot de passe.",
 areaOf:"Rubrique"
};
export const TEXT:Record<Lang,Words>={en:EN,fr:FR};
