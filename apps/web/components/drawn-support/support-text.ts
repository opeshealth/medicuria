/** Words shared by the drawn homes, lists and previews of drawings 16 to 20 (English and French, taken from the drawings). */
export type Lang="en"|"fr";
export const W={
 en:{
  welcome:"Welcome back,",next:"Next item",waitingForMe:"Waiting for me",work:"Work waiting",what:"What",where:"Where",state:"State",open:"Open",
  nothing:"Nothing waiting.",byArea:"Waiting by area",latest:"Latest activity",loading:"Reading your work…",
  unread:"This could not be read, so it is not shown as empty.",denied:"Your job does not include this list.",off:"This area is not switched on for this hospital.",
  login:"Sign in again to continue.",retry:"Try again",notRead:"Not read",notConnected:"Not connected",
  printList:"Print list",printPreview:"Print preview",onScreen:"On screen",print:"Print",close:"Close",printedAt:"Printed",
  searchList:"Search this list",all:"All",records:(n:number)=>n===1?"1 record":n+" records",showing:(a:number,b:number,n:number)=>"Showing "+a+"–"+b+" of "+n,
  missing:"Not recorded",workingCopy:"WORKING COPY - NOT A SIGNED OR RELEASED DOCUMENT",register:"Register",
  noService:"Not available yet: no service records this step.",
  urgent:"Urgent",newState:"New",inProgress:"In progress",done:"Done",
 },
 fr:{
  welcome:"Bon retour,",next:"Élément suivant",waitingForMe:"À traiter",work:"Travail en attente",what:"Objet",where:"Rubrique",state:"État",open:"Ouvrir",
  nothing:"Rien à traiter.",byArea:"Par rubrique",latest:"Activité récente",loading:"Lecture de votre travail…",
  unread:"Cette liste n’a pas pu être lue ; elle n’est donc pas présentée comme vide.",denied:"Votre fonction ne donne pas accès à cette liste.",off:"Cette rubrique n’est pas activée pour cet hôpital.",
  login:"Reconnectez-vous pour continuer.",retry:"Réessayer",notRead:"Non lu",notConnected:"Non connecté",
  printList:"Imprimer la liste",printPreview:"Aperçu avant impression",onScreen:"À l’écran",print:"Imprimer",close:"Fermer",printedAt:"Imprimé le",
  searchList:"Rechercher dans cette liste",all:"Tous",records:(n:number)=>n===1?"1 enregistrement":n+" enregistrements",showing:(a:number,b:number,n:number)=>"Affichage "+a+"–"+b+" sur "+n,
  missing:"Non renseigné",workingCopy:"COPIE DE TRAVAIL - DOCUMENT NI SIGNÉ NI DÉLIVRÉ",register:"Registre",
  noService:"Pas encore disponible : aucun service n’enregistre cette étape.",
  urgent:"Urgent",newState:"Nouveau",inProgress:"En cours",done:"Terminé",
 },
} as const;
export type Words=(typeof W)["en"];
