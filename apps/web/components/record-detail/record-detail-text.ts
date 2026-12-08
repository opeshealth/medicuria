/** Words shared by every one-record page, in English and French. Record-specific words live with each record page. */
export type Lang="en"|"fr";
export const DETAIL_TEXT={
 en:{
  backTo:"Back to",loading:"Loading this record…",retry:"Try again",
  notFoundTitle:"Record not found",notFound:"No record with this reference exists in this hospital, or it was removed. Go back to the list and open it from there.",
  deniedTitle:"Your role cannot open this record",denied:"You are signed in, but your role has no permission to read this record. Ask your administrator if you need it.",
  signinTitle:"Sign-in required",signin:"Your session is missing or has expired. Sign in with your hospital account, then open the record again.",
  offTitle:"This function is not switched on",off:"This hospital has not switched this function on yet. An administrator can switch it on in the hospital settings.",
  unavailableTitle:"This record cannot be read just now",unavailable:"The service did not answer. Nothing was changed. Try again, and contact support if it continues.",
  setupTitle:"This function is not set up",setup:"A required service is not connected on this installation yet. An administrator must finish the setup.",
  offlineTitle:"You are offline",offline:"This device has no connection. Reconnect, then try again.",
  summary:"Summary",history:"History",related:"Related",noHistory:"No history is recorded for this record.",
  notRecorded:"Not recorded",yes:"Yes",no:"No",openChart:"Open patient chart",patient:"Patient",status:"Status",
  version:"Version",when:"When",by:"By",change:"Change",staffMember:"Staff member",sectionFailed:"This part could not be read. The rest of the record is shown.",
  openRecord:"Open record",
 },
 fr:{
  backTo:"Retour à",loading:"Chargement de cet enregistrement…",retry:"Réessayer",
  notFoundTitle:"Enregistrement introuvable",notFound:"Aucun enregistrement avec cette référence n’existe dans cet établissement, ou il a été retiré. Revenez à la liste et ouvrez-le depuis celle-ci.",
  deniedTitle:"Votre rôle ne peut pas ouvrir cet enregistrement",denied:"Vous êtes connecté, mais votre rôle n’a pas la permission de lire cet enregistrement. Demandez-la à votre administrateur si nécessaire.",
  signinTitle:"Connexion requise",signin:"Votre session est absente ou a expiré. Connectez-vous avec votre compte hospitalier, puis rouvrez l’enregistrement.",
  offTitle:"Cette fonction n’est pas activée",off:"Cet établissement n’a pas encore activé cette fonction. Un administrateur peut l’activer dans les paramètres de l’établissement.",
  unavailableTitle:"Cet enregistrement ne peut pas être lu pour le moment",unavailable:"Le service n’a pas répondu. Rien n’a été modifié. Réessayez et contactez l’assistance si le problème persiste.",
  setupTitle:"Cette fonction n’est pas configurée",setup:"Un service requis n’est pas encore connecté sur cette installation. Un administrateur doit terminer la configuration.",
  offlineTitle:"Vous êtes hors ligne",offline:"Cet appareil n’a pas de connexion. Reconnectez-vous, puis réessayez.",
  summary:"Résumé",history:"Historique",related:"Liens utiles",noHistory:"Aucun historique n’est enregistré pour cet enregistrement.",
  notRecorded:"Non renseigné",yes:"Oui",no:"Non",openChart:"Ouvrir le dossier du patient",patient:"Patient",status:"Statut",
  version:"Version",when:"Quand",by:"Par",change:"Changement",staffMember:"Membre du personnel",sectionFailed:"Cette partie n’a pas pu être lue. Le reste de l’enregistrement est affiché.",
  openRecord:"Ouvrir la fiche",
 },
} as const satisfies Record<Lang,Record<string,string>>;
export type DetailText=Record<keyof typeof DETAIL_TEXT.en,string>;
