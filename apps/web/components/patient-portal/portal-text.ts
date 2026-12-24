/**
 * The words of the patient portal as the owner drew them (20-patient-portal-staff-phone.html), English and French. Menu names, the line under each
 * title, the column words, the form fields and the states are copied from the drawing; a key that no screen reads yet is not kept.
 */
import type {Locale} from "../../lib/patient-portal/patient-i18n";
export type {Locale};
export type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09"|"care"|"family"|"reports"|"notices"|"help"|"profile";
/** The drawn menu of the patient, in order. A family proxy sees the shorter menu the drawing gives them. S06 (the old composer) opens inside Messages. */
export const PATIENT_MENU:Screen[]=["S01","care","S02","S03","S04","S05","family","S08","S09","reports","notices","help"];
export const PROXY_MENU:Screen[]=["S01","care","S02","S04","S05","S08","reports","notices","help"];
export const MENU_ICON:Record<Screen,string>={S01:"home",care:"home",S02:"file-text",S03:"calendar-plus",S04:"calendar",S05:"messages",S06:"messages",family:"users",S08:"receipt",S09:"settings",reports:"chart-bar",notices:"bell",help:"help-circle",profile:"user"};
/** Address of each screen. The first eight keep their catalogue address; the new ones are chosen with ?screen=. */
export const NEW_SCREEN_NAMES:Record<string,Screen>={care:"care",family:"family",reports:"reports",notices:"notices",help:"help",profile:"profile"};

type Pair=readonly [string,string];
const P=(en:string,fr:string):Pair=>[en,fr];
export const SCREEN_TEXT:Record<Screen,{name:Pair;sub:Pair}>={
 S01:{name:P("My work","Mon travail"),sub:P("What waits for you, and where.","Ce qui vous attend, et où.")},
 care:{name:P("My care","Mes soins"),sub:P("What is coming and what waits for you.","À venir et à faire.")},
 S02:{name:P("My health record","Mon dossier"),sub:P("Released notes, allergies, medicines and results.","Notes, allergies, médicaments, résultats publiés.")},
 S03:{name:P("Book an appointment","Prendre rendez-vous"),sub:P("Service, place, time and how to prepare.","Service, lieu, heure, préparation.")},
 S04:{name:P("My appointments","Mes rendez-vous"),sub:P("Status, place, preparation and cancellation.","Statut, lieu, préparation, annulation.")},
 S05:{name:P("Messages to the care team","Messages"),sub:P("For questions, not emergencies.","Pour des questions, pas des urgences.")},
 S06:{name:P("Write a message","Écrire un message"),sub:P("For questions, not emergencies.","Pour des questions, pas des urgences.")},
 family:{name:P("Family access","Accès des proches"),sub:P("Who may see the record, what, and until when.","Qui voit quoi, jusqu’à quand.")},
 S08:{name:P("My bills","Mes factures"),sub:P("Invoices, payments, balance and receipts.","Factures, paiements, solde, reçus.")},
 S09:{name:P("Preferences and corrections","Préférences"),sub:P("Language, how to reach you, privacy and corrections.","Langue, contact, confidentialité, corrections.")},
 reports:{name:P("Reports","Rapports"),sub:P("Each register by state, with a printed copy.","Chaque registre par état, imprimable.")},
 notices:{name:P("Notifications","Notifications"),sub:P("Urgent ones cannot be turned off.","Les urgentes ne peuvent pas être désactivées.")},
 help:{name:P("Help","Aide"),sub:P("How this workspace works.","Fonctionnement.")},
 profile:{name:P("My profile","Mon profil"),sub:P("My details, contacts, documents and requests to the hospital.","Mes informations, contacts, documents et demandes.")},
};
export const screenName=(s:Screen,l:Locale)=>SCREEN_TEXT[s].name[l==="fr"?1:0];
export const screenSub=(s:Screen,l:Locale)=>SCREEN_TEXT[s].sub[l==="fr"?1:0];

const EN={
 // list tools
 all:"All",search:"Search this list",sort:"Sort",asListed:"As listed",byName:"By name",nothing:"Nothing here.",export:"Export",printList:"Print list",open:"Open",print:"Print",close:"Close",
 attach:"Attach",attachNo:"Not connected: the portal has no file upload yet, only references to files.",noFile:"No file.",file:"File",by:"By",
 details:"Details",attachments:"Attachments",history:"History (added to, never edited)",nothingRecorded:"Nothing recorded.",
 notConnected:"Not connected.",rule:"Rule",
 // my work
 welcome:"Welcome back,",roleName:"Patient",roleProxy:"Family proxy",nextItem:"Next item",waitingForMe:"Waiting for me",workWaiting:"Work waiting",waitingByArea:"Waiting by area",latestActivity:"Latest activity",
 what:"What",where:"Where",state:"State",nothingWaiting:"Nothing waiting.",latestNo:"The portal service returns no activity feed yet, so nothing is listed here.",
 // care
 when:"When",actionNeeded:"Action needed",careNo:"The portal service returns no care plan or to-do list for a patient yet, so this page cannot list what is coming.",markSeen:"Mark as seen",onFile:"Checked",notChecked:"Not checked",markReadWhy:"Open the message to mark it read.",
 // record
 item:"Item",kind:"Kind",from:"From",reportMistake:"Report a mistake",reportReason:"Reason or note",releasedOn:"Released on",hospital:"The hospital",kindLab:"Result",kindRx:"Medicine",kindVisit:"Visit summary",kindDoc:"Document",
 recordNote:"Some notes are not released until your clinician has seen you.",active:"Active",summary:"What it says",
 // booking
 askSlot:"Ask for a slot",service:"Service",day:"Day",time:"Time",latest:"Latest time",telephone:"Telephone",reason:"Reason",save:"Save",
 bookingNote:"Not sent: the appointment request has no telephone or reason field yet. Staff reach you through your contact preferences.",
 bookingList:"Your requests",slotsCheck:"Check available slots",slotsFound:"Available slots",
 // appointments
 checkIn:"Check in",checkedThis:"I have checked this",askMove:"Ask to move",cancel:"Cancel",cancelReasonLabel:"Reason or note",place:"Place",preparation:"Preparation",policy:"Cancellation policy",
 apptService:"Service",apptDay:"Day",apptTime:"Time",apptNoHistory:"The appointment service does not return a history yet.",
 // messages
 write:"Write",reply:"Reply",to:"To",subject:"Subject",message:"Message",fileRef:"File",correctDetails:"Correct details",closeThread:"Close",markRead:"Mark as read",
 messageClosedNo:"Not connected: the message service cannot close or correct a conversation yet.",emergency:"Emergency? Come to the emergency department or call now. Messages are read on working days.",
 // family
 person:"Person",relationship:"Relationship",evidence:"Evidence",addProxy:"Add a proxy",actingFor:"People you act for",actFor:"Act for this person",myself:"Myself",
 familyNo:"A patient cannot add a proxy by themselves: the hospital checks the evidence and creates the access. Ask at the registration desk.",
 familyActing:"You are viewing another person's records. You can only see and do what you have been allowed to.",
 // bills
 invoice:"Invoice",date:"Date",total:"Total",yourShare:"Your share",ask:"Ask about this bill",pay:"Start payment",receipt:"Receipt",
 askNo:"Not connected: the billing service has no question about a bill yet. Ask the cashier.",
 // prefs
 request:"Request",newValue:"New value",askChange:"Ask for a change",askCopy:"Ask for a copy of my record",askCopySend:"Send the request",askCopyNote:"Your request goes to the hospital’s privacy officer, who prepares a copy of your medical record and tells you when it is ready.",copyWaiting:"Sending to the hospital",copyOpened:"With the hospital",copyAll:"All my visits",askCopySubject:"Copy of my record",askCopyBody:"Please prepare a copy of my medical record. Period wanted: all my visits. I will collect it at the hospital.",reqLanguage:"Language",reqChannel:"Contact channel",reqPrivacy:"Privacy preference",reqCorrect:"Correct my details",
 recordItem:"Record item",done:"Done",
 // reports / notices / help
 register:"Register",reportsNo:"No data",noticesNo:"The portal service returns no notifications yet, so none are listed. Unread messages and open bills are on My work.",
 noticeSettings:"Settings",markAllRead:"Mark all read",when2:"When",messageCol:"Message",priority:"Priority",commonTasks:"Common tasks",
 // forms
 choose:"Choose",lastMessage:"Last message",unread:"unread",status:"Status",

};
type Words=typeof EN;
const FR:Words={
 all:"Tous",search:"Chercher",sort:"Trier",asListed:"Ordre initial",byName:"Par nom",nothing:"Rien ici.",export:"Exporter",printList:"Imprimer la liste",open:"Ouvrir",print:"Imprimer",close:"Fermer",
 attach:"Joindre",attachNo:"Non connecté : le portail n'a pas encore de dépôt de fichier, seulement des références.",noFile:"Aucun fichier.",file:"Fichier",by:"Par",
 details:"Détails",attachments:"Pièces jointes",history:"Historique (ajouts seulement)",nothingRecorded:"Rien d'enregistré.",
 notConnected:"Non connecté.",rule:"Règle",
 welcome:"Bon retour,",roleName:"Patient",roleProxy:"Proche mandaté",nextItem:"Élément suivant",waitingForMe:"À traiter",workWaiting:"Travail en attente",waitingByArea:"Par rubrique",latestActivity:"Activité récente",
 what:"Objet",where:"Rubrique",state:"État",nothingWaiting:"Rien à traiter.",latestNo:"Le service du portail ne renvoie pas encore de fil d'activité : rien n'est listé ici.",
 when:"Quand",actionNeeded:"À faire",careNo:"Le service du portail ne renvoie pas encore de plan de soins ni de liste de tâches pour un patient : cette page ne peut pas lister ce qui vient.",markSeen:"Marquer vu",onFile:"Vérifié",notChecked:"Non vérifié",markReadWhy:"Ouvrez le message pour le marquer lu.",
 item:"Élément",kind:"Type",from:"Source",reportMistake:"Signaler une erreur",reportReason:"Motif ou note",releasedOn:"Publié le",hospital:"L'hôpital",kindLab:"Résultat",kindRx:"Médicament",kindVisit:"Compte rendu de visite",kindDoc:"Document",
 recordNote:"Certaines notes sont publiées après la consultation.",active:"Actif",summary:"Contenu",
 askSlot:"Demander un créneau",service:"Service",day:"Jour",time:"Heure",latest:"Heure au plus tard",telephone:"Téléphone",reason:"Motif",save:"Enregistrer",
 bookingNote:"Non envoyé : la demande de rendez-vous n'a pas encore de champ téléphone ni motif. Le personnel vous joint selon vos préférences de contact.",
 bookingList:"Vos demandes",slotsCheck:"Voir les créneaux libres",slotsFound:"Créneaux libres",
 checkIn:"Je suis arrivé",checkedThis:"J'ai vérifié",askMove:"Déplacer",cancel:"Annuler",cancelReasonLabel:"Motif ou note",place:"Lieu",preparation:"Préparation",policy:"Règle d'annulation",
 apptService:"Service",apptDay:"Jour",apptTime:"Heure",apptNoHistory:"Le service des rendez-vous ne renvoie pas encore d'historique.",
 write:"Écrire",reply:"Répondre",to:"À",subject:"Objet",message:"Message",fileRef:"Pièce jointe",correctDetails:"Corriger",closeThread:"Clore",markRead:"Marquer comme lu",
 messageClosedNo:"Non connecté : le service des messages ne peut pas encore clore ni corriger une conversation.",emergency:"Urgence ? Venez aux urgences ou appelez. Messages lus les jours ouvrables.",
 person:"Proche",relationship:"Lien",evidence:"Justificatif",addProxy:"Ajouter un proche",actingFor:"Personnes pour lesquelles vous agissez",actFor:"Agir pour cette personne",myself:"Moi-même",
 familyNo:"Un patient ne peut pas ajouter seul un proche : l'hôpital vérifie le justificatif et crée l'accès. Adressez-vous à l'accueil.",
 familyActing:"Vous consultez le dossier d'une autre personne. Vous ne pouvez voir et faire que ce qui vous a été autorisé.",
 invoice:"Facture",date:"Date",total:"Total",yourShare:"Votre part",ask:"Question sur la facture",pay:"Démarrer le paiement",receipt:"Reçu",
 askNo:"Non connecté : le service de facturation n'a pas encore de question sur une facture. Demandez à la caisse.",
 request:"Demande",newValue:"Nouvelle valeur",askChange:"Demander",askCopy:"Demander une copie de mon dossier",askCopySend:"Envoyer la demande",askCopyNote:"Votre demande est transmise au responsable de la confidentialité de l’hôpital, qui prépare une copie de votre dossier médical et vous prévient lorsqu’elle est prête.",copyWaiting:"Envoi à l’hôpital",copyOpened:"Chez l’hôpital",copyAll:"Toutes mes visites",askCopySubject:"Copie de mon dossier",askCopyBody:"Merci de préparer une copie de mon dossier médical. Période souhaitée : toutes mes visites. Je la retirerai à l’hôpital.",reqLanguage:"Langue",reqChannel:"Canal de contact",reqPrivacy:"Confidentialité",reqCorrect:"Corriger mes informations",
 recordItem:"Élément du dossier",done:"Fait",
 register:"Registre",reportsNo:"Aucune donnée",noticesNo:"Le service du portail ne renvoie pas encore de notifications : aucune n'est listée. Les messages non lus et les factures ouvertes sont dans Mon travail.",
 noticeSettings:"Réglages",markAllRead:"Tout marquer lu",when2:"Quand",messageCol:"Message",priority:"Priorité",commonTasks:"Tâches courantes",
 choose:"Choisir",lastMessage:"Dernier message",unread:"non lus",status:"Statut",

};
export const X:Record<Locale,Words>={en:EN,fr:FR};
