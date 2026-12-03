/** The eight facility pages of the OHN exchange (X-F-P01 to X-F-P08). The service decides who may read or act; the page only hides what it cannot use. */
export type Lang="en"|"fr";
export type Slug="connection"|"policy"|"mapping"|"outbox"|"exceptions"|"inbox"|"reconciliation"|"identity";
export const PAGES:{slug:Slug;id:string;en:string;fr:string;introEn:string;introFr:string}[]=[
 {slug:"connection",id:"X-F-P01",en:"OHN connection",fr:"Connexion OHN",
  introEn:"Address, identity and key names of the OHN connection, the dataset switches and the exchange settings. Two people approve each change. Secrets stay in the secret store.",
  introFr:"Adresse, identité et noms des clés de la connexion OHN, interrupteurs des jeux de données et paramètres d'échange. Deux personnes approuvent chaque changement. Les secrets restent dans le coffre."},
 {slug:"policy",id:"X-F-P02",en:"Sharing policy",fr:"Politique de partage",
  introEn:"Purpose, legal basis and allowed fields of each dataset. Patient consent stays in the privacy module.",
  introFr:"Finalité, base légale et champs autorisés de chaque jeu de données. Le consentement du patient reste dans le module de confidentialité."},
 {slug:"mapping",id:"X-F-P03",en:"Code mappings",fr:"Correspondances de codes",
  introEn:"Local codes and their OHN or DHIS2 codes. A version is tested with known and unknown codes, then approved by another person. An unmapped code is never guessed.",
  introFr:"Codes locaux et leurs codes OHN ou DHIS2. Une version est testée avec des codes connus et inconnus, puis approuvée par une autre personne. Un code sans correspondance n'est jamais deviné."},
 {slug:"outbox",id:"X-F-P04",en:"Outgoing messages",fr:"Messages sortants",
  introEn:"Messages sent automatically to OHN and their receipts. No payload is shown here.",
  introFr:"Messages envoyés automatiquement à OHN et leurs accusés. Aucun contenu n'est affiché ici."},
 {slug:"exceptions",id:"X-F-P05",en:"Exchange errors",fr:"Erreurs d'échange",
  introEn:"Quarantined messages. One person proposes a resolution, another approves it. A payload is never edited: a wrong content needs a new revision from its source.",
  introFr:"Messages en quarantaine. Une personne propose une résolution, une autre l'approuve. Un contenu n'est jamais modifié : une erreur demande une nouvelle révision à la source."},
 {slug:"inbox",id:"X-F-P06",en:"OHN feedback",fr:"Retours d'OHN",
  introEn:"Decisions, tasks and policy updates from OHN. The local owner records whether it applied or refused each one; nothing is written to a chart or a ledger from here.",
  introFr:"Décisions, tâches et mises à jour de politique venant d'OHN. Le responsable local indique s'il a appliqué ou refusé chacune ; rien n'est écrit dans un dossier ou un grand livre depuis cette page."},
 {slug:"reconciliation",id:"X-F-P07",en:"Reconciliation and reporting routes",fr:"Rapprochement et circuits de rapport",
  introEn:"Proof that nothing was lost, and who publishes each report for each period.",
  introFr:"Preuve que rien n'a été perdu, et qui publie chaque rapport pour chaque période."},
 {slug:"identity",id:"X-F-P08",en:"Patient identity links",fr:"Liens d'identité des patients",
  introEn:"Links between a local patient and an external identifier, proposed by one person and approved by another. Merges stay in the patient registry, and care is never blocked for an unlinked patient.",
  introFr:"Liens entre un patient local et un identifiant externe, proposés par une personne et approuvés par une autre. Les fusions restent dans le registre des patients et les soins ne sont jamais bloqués pour un patient sans lien."}
];
export const pageOf=(slug:string)=>PAGES.find(p=>p.slug===slug);

const ERR:Record<string,[string,string]>={
 offline:["You are offline. Nothing was sent.","Vous êtes hors ligne. Rien n'a été envoyé."],
 programmes_unavailable:["The exchange service is not reachable.","Le service d'échange est injoignable."],
 programmes_not_configured:["The exchange service is not set up on this server.","Le service d'échange n'est pas installé sur ce serveur."],
 identity_denied:["Sign in again.","Reconnectez-vous."],grant_expired:["Your session expired. Sign in again.","Votre session a expiré. Reconnectez-vous."],
 permission_denied:["Your role cannot do this.","Votre rôle ne permet pas cette action."],
 second_person_required:["Another person must approve this.","Une autre personne doit approuver."],
 stale_version:["Someone else changed this. Reload and check.","Quelqu'un d'autre a modifié cet élément. Rechargez et vérifiez."],
 invalid_transition:["This step is not possible in the current state.","Cette étape n'est pas possible dans l'état actuel."],
 invalid_field:["Check the fields marked.","Vérifiez les champs indiqués."],
 not_configured:["No active OHN connection. Local work continues.","Aucune connexion OHN active. Le travail local continue."],
 handshake_required:["Run a successful connection test first.","Faites d'abord un test de connexion réussi."],
 profile_disabled:["The destination profile is disabled and cannot be activated.","Le profil de destination est désactivé et ne peut pas être activé."],
 real_data_not_authorized:["Real data exchange is not authorised on this installation.","L'échange de données réelles n'est pas autorisé sur cette installation."],
 gate_evidence_required:["A real connection needs the gate evidence reference.","Une connexion réelle demande la référence de preuve de validation."],
 policy_not_configured:["No active sharing policy for this dataset.","Aucune politique de partage active pour ce jeu de données."],
 dataset_out_of_scope:["This dataset is outside the connection scope.","Ce jeu de données est hors du périmètre de la connexion."],
 fixture_required:["Pass the code test first.","Réussissez d'abord le test des codes."],
 approval_reference_required:["An approval reference is needed.","Une référence d'approbation est nécessaire."],
 ambiguous_code:["A local code appears twice.","Un code local apparaît deux fois."],
 redrive_not_possible:["This message cannot be sent again.","Ce message ne peut pas être renvoyé."],
 redrive_limit_reached:["The resend limit is reached.","La limite de renvois est atteinte."],
 newer_version_exists:["A newer version of the record exists; it replaces this one.","Une version plus récente existe ; elle remplace celle-ci."],
 route_overlap:["Another active route covers this period.","Un autre circuit actif couvre cette période."],
 authority_epoch_conflict:["The authority epoch is lower than the current one.","L'époque d'autorité est inférieure à l'actuelle."],
 assurance_too_weak:["Demographic matching alone cannot link a patient.","Une correspondance démographique seule ne peut pas lier un patient."],
 period_too_large:["The period is too large.","La période est trop longue."],
 idempotency_collision:["This form was already sent with other values. Reload.","Ce formulaire a déjà été envoyé avec d'autres valeurs. Rechargez."],
 invalid_endpoint:["The address is not allowed.","L'adresse n'est pas autorisée."],endpoint_not_allowed:["The address is not allowed.","L'adresse n'est pas autorisée."],
 secret_not_set:["A named secret is not in the secret store.","Un secret nommé n'est pas dans le coffre."],
 csrf_denied:["The request was refused. Reload the page.","La requête a été refusée. Rechargez la page."],
 route_denied:["This action is not available.","Cette action n'est pas disponible."]
};
export function errorText(lang:Lang,code:string){const e=ERR[code];return e?e[lang==="fr"?1:0]:(lang==="fr"?"Refusé : ":"Refused: ")+code;}

const W:Record<string,[string,string]>={
 language:["Language","Langue"],loading:["Loading","Chargement"],retry:["Try again","Réessayer"],empty:["Nothing to show.","Rien à afficher."],
 reason:["Reason (5 to 300 characters)","Motif (5 à 300 caractères)"],save:["Save draft","Enregistrer le brouillon"],approve:["Approve","Approuver"],reject:["Reject","Rejeter"],
 stop:["Stop","Arrêter"],test:["Test connection","Tester la connexion"],refresh:["Refresh","Actualiser"],done:["Done.","Fait."],
 notConfigured:["Not configured. Local work continues and messages wait.","Non configuré. Le travail local continue et les messages attendent."],
 configured:["Connected","Connecté"],realOff:["Real data exchange is not authorised on this installation.","L'échange de données réelles n'est pas autorisé sur cette installation."],
 status:["Status","Statut"],revision:["Revision","Révision"],created:["Created","Créé"],dataset:["Dataset","Jeu de données"],state:["State","État"],
 direction:["Direction","Sens"],newDraft:["New draft","Nouveau brouillon"],secretSet:["set","défini"],secretMissing:["not set","non défini"],
 requestOn:["Ask to turn on","Demander l'activation"],approveOn:["Approve turning on","Approuver l'activation"],off:["Turn off","Désactiver"],
 previous:["Previous","Précédent"],next:["Next","Suivant"],page:["Page","Page"],details:["Details","Détails"],receipts:["Receipts","Accusés"],
 propose:["Propose","Proposer"],returnIt:["Return","Renvoyer"],resolution:["Resolution","Résolution"],applied:["Applied","Appliqué"],refused:["Refused","Refusé"],
 ownerRecord:["Local record reference","Référence de l'enregistrement local"],run:["Compare now","Comparer maintenant"],periodStart:["Period start","Début de période"],
 periodEnd:["Period end","Fin de période"],routes:["Reporting routes","Circuits de rapport"],runs:["Comparisons","Comparaisons"],patient:["Patient","Patient"],
 lines:["Code lines, one per line: local | target","Lignes de codes, une par ligne : local | cible"],known:["Known pairs, one per line: local | target","Paires connues, une par ligne : local | cible"],
 unknown:["Codes that must stay unknown, one per line","Codes qui doivent rester inconnus, un par ligne"],field:["Field","Champ"],
 unlink:["Propose unlink","Proposer la suppression du lien"],settings:["Exchange settings","Paramètres d'échange"],nav:["Exchange pages","Pages d'échange"],
 eyebrow:["Health programmes · OHN exchange","Programmes de santé · échange OHN"],payloadHidden:["Your role cannot see the content.","Votre rôle ne permet pas de voir le contenu."],
 counts:["Messages by state","Messages par état"],paused:["Sending paused after repeated failures until","Envoi suspendu après des échecs répétés jusqu'au"]
};
export function word(lang:Lang,key:keyof typeof W|string){const w=W[key];return w?w[lang==="fr"?1:0]:key;}
export const WORD_KEYS=Object.keys(W);
export const ERROR_KEYS=Object.keys(ERR);
