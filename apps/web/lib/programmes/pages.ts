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
 route_denied:["This action is not available.","Cette action n'est pas disponible."],
 condition_not_approved:["This condition has no approved definition. Nothing is counted for it.","Cette affection n'a pas de définition approuvée. Rien n'est compté pour elle."],
 rule_not_approved:["An automatic signal needs an approved rule.","Un signal automatique demande une règle approuvée."],
 classification_required:["Classify the case before notifying it.","Classez le cas avant de le notifier."],
 already_notified:["This revision was already notified.","Cette révision a déjà été notifiée."],
 unknown_code:["This classification is not in the approved definition.","Cette classification n'est pas dans la définition approuvée."],
 roster_exists:["This report is already expected for this period.","Ce rapport est déjà attendu pour cette période."],
 draft_exists:["A draft already waits for approval.","Un brouillon attend déjà l'approbation."],
 zero_not_allowed:["A zero report needs a complete period with no case.","Un rapport zéro demande une période complète sans cas."],
 zero_attestation_required:["No case was found: confirm the zero report explicitly.","Aucun cas trouvé : confirmez explicitement le rapport zéro."],
 source_changed:["Cases changed since the draft. Draft again.","Les cas ont changé depuis le brouillon. Refaites le brouillon."],
 health_id_off:["OHN Health ID search is off for this hospital. Registration and care continue.","La recherche d'identifiant de santé OHN est désactivée pour cet hôpital. L'enregistrement et les soins continuent."],
 ohn_unavailable:["OHN is not reachable. Care continues; link the Health ID later.","OHN est injoignable. Les soins continuent ; liez l'identifiant de santé plus tard."],
 health_id_not_found:["OHN does not know this Health ID or it is not active.","OHN ne connaît pas cet identifiant de santé ou il n'est pas actif."],
 ohn_refused:["OHN refused the request.","OHN a refusé la demande."],
 health_id_already_linked:["This patient already has an OHN Health ID link.","Ce patient a déjà un lien d'identifiant de santé OHN."],
 request_pending:["A Health ID request already waits for this patient.","Une demande d'identifiant de santé attend déjà pour ce patient."],
 report_route_required:["No active reporting route covers this unit and period.","Aucun circuit de rapport actif ne couvre cette unité et cette période."]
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
 counts:["Messages by state","Messages par état"],
 healthId:["OHN Health ID","Identifiant de santé OHN"],findHealthId:["Find at OHN","Rechercher auprès d'OHN"],linkHealthId:["Propose this link","Proposer ce lien"],
 requestHealthId:["Request a new Health ID from OHN","Demander un nouvel identifiant de santé à OHN"],matchDemo:["Search OHN by name and birth date","Rechercher auprès d'OHN par nom et date de naissance"],
 uncertain:["Possible matches only. Resolve a candidate's Health ID before linking; a second person approves.","Correspondances possibles seulement. Vérifiez l'identifiant de santé d'un candidat avant de lier ; une seconde personne approuve."],
 uhcEyebrow:["Health programmes · Universal health coverage","Programmes de santé · Couverture sanitaire universelle"],uhcNav:["Coverage pages","Pages de couverture"],
 ohnLink:["OHN Health ID link","Lien d'identifiant de santé OHN"],noLink:["No OHN Health ID is linked. Care is not blocked.","Aucun identifiant de santé OHN n'est lié. Les soins ne sont pas bloqués."],
 coverage:["Coverage on record (M20)","Couverture enregistrée (M20)"],pickPatient:["Choose a patient first.","Choisissez d'abord un patient."],
 malEyebrow:["Health programmes · Malaria","Programmes de santé · Paludisme"],malNav:["Malaria pages","Pages du paludisme"],
 surEyebrow:["Health programmes · Surveillance","Programmes de santé · Surveillance"],surNav:["Surveillance pages","Pages de surveillance"],
 conditions:["Approved conditions","Affections approuvées"],condition:["Condition","Affection"],accept:["Route to a case","Rattacher à un cas"],dismiss:["Dismiss","Écarter"],
 raise:["Record a signal","Enregistrer un signal"],classify:["Classify","Classer"],correct:["Correct","Corriger"],retract:["Retract","Retirer"],reopen:["Reopen","Rouvrir"],
 notify:["Notify","Notifier"],overdue:["Notification overdue","Notification en retard"],history:["History","Historique"],roster:["Expected reports","Rapports attendus"],
 draft:["Prepare draft","Préparer le brouillon"],submit:["Approve and submit","Approuver et soumettre"],zero:["I confirm there was no case (zero report)","Je confirme qu'il n'y a eu aucun cas (rapport zéro)"],
 stale:["Cases changed after submission: a revision is needed.","Des cas ont changé après la soumission : une révision est nécessaire."],noCondition:["No condition is approved yet. The facility ships with none.","Aucune affection n'est encore approuvée. L'établissement n'en a aucune à l'installation."],paused:["Sending paused after repeated failures until","Envoi suspendu après des échecs répétés jusqu'au"]
};
export function word(lang:Lang,key:keyof typeof W|string){const w=W[key];return w?w[lang==="fr"?1:0]:key;}
export const WORD_KEYS=Object.keys(W);
export const ERROR_KEYS=Object.keys(ERR);

/** The first four surveillance pages: the shared case kernel of the facility. Malaria and other programmes read these records. */
export type SurSlug="signals"|"notification"|"line-list"|"zero-report";
export const SUR_PAGES:{slug:SurSlug;id:string;en:string;fr:string;introEn:string;introFr:string}[]=[
 {slug:"signals",id:"SUR-F-P02",en:"Case signals",fr:"Signaux de cas",
  introEn:"Signals from approved diagnosis and laboratory rules, and manual signals. Each is routed to the one open case of the patient for the condition, or dismissed with a reason.",
  introFr:"Signaux issus des règles approuvées de diagnostic et de laboratoire, et signaux manuels. Chacun est rattaché au seul cas ouvert du patient pour l'affection, ou écarté avec un motif."},
 {slug:"notification",id:"SUR-F-P03",en:"Case notification",fr:"Notification des cas",
  introEn:"Classified cases waiting for notification, and their deadline. Notification leaves through the exchange outbox; when it cannot wait, record the approved fallback reference.",
  introFr:"Cas classés en attente de notification, avec leur échéance. La notification part par la file d'échange ; si elle ne peut attendre, notez la référence de la voie de secours approuvée."},
 {slug:"line-list",id:"SUR-F-P04",en:"Case list and correction",fr:"Liste des cas et correction",
  introEn:"The one case record of the hospital. Classification, correction and retraction add a revision; history is never edited. A notified case sends its correction at once.",
  introFr:"Le seul dossier de cas de l'hôpital. Classement, correction et retrait ajoutent une révision ; l'historique n'est jamais modifié. Un cas notifié envoie sa correction aussitôt."},
 {slug:"zero-report",id:"SUR-F-P10",en:"Routine, zero and missing reports",fr:"Rapports courants, zéro et manquants",
  introEn:"Expected reports by period. A zero is explicit and possible only for a complete period; a late correction supersedes the earlier report after a second person approves.",
  introFr:"Rapports attendus par période. Un zéro est explicite et possible seulement pour une période complète ; une correction tardive remplace le rapport précédent après l'approbation d'une seconde personne."}
];
export const surPageOf=(slug:string)=>SUR_PAGES.find(p=>p.slug===slug);

/** Malaria pages over the surveillance kernel. Malaria keeps no case or report of its own; an approved condition lists MAL among its programmes. */
export type MalSlug="cases"|"case-review"|"report";
export const MAL_PAGES:{slug:MalSlug;id:string;en:string;fr:string;introEn:string;introFr:string}[]=[
 {slug:"cases",id:"MAL-F-P05",en:"Malaria case and episode register",fr:"Registre des cas et épisodes de paludisme",
  introEn:"Malaria cases of the facility, read from the shared surveillance case record. Nothing is listed until a condition approved for MAL exists.",
  introFr:"Cas de paludisme de l'établissement, lus dans le dossier de cas partagé de la surveillance. Rien n'apparaît tant qu'aucune affection approuvée pour MAL n'existe."},
 {slug:"case-review",id:"MAL-F-P06",en:"Malaria case classification and correction",fr:"Classement et correction des cas de paludisme",
  introEn:"Classify, correct or retract a malaria case with the approved classifications. Each change is a new revision; a notified case sends its correction at once.",
  introFr:"Classez, corrigez ou retirez un cas de paludisme avec les classifications approuvées. Chaque changement est une nouvelle révision ; un cas notifié envoie sa correction aussitôt."},
 {slug:"report",id:"MAL-F-P14",en:"Facility malaria report and correction",fr:"Rapport de paludisme de l'établissement et correction",
  introEn:"Malaria reports of the facility from the shared report kernel: explicit zero, completeness, two-person submission and superseding corrections through the reporting route.",
  introFr:"Rapports de paludisme de l'établissement issus du noyau de rapports partagé : zéro explicite, complétude, soumission à deux personnes et corrections qui remplacent la version précédente par le circuit de rapport."}
];
export const malPageOf=(slug:string)=>MAL_PAGES.find(p=>p.slug===slug);

/** Coverage pages. UHC-F-P02 reads the local patient (M01), its OHN Health ID link (X-F-P08) and its coverage (M20); it keeps no copy of either. */
export type UhcSlug="beneficiary-search";
export const UHC_PAGES:{slug:UhcSlug;id:string;en:string;fr:string;introEn:string;introFr:string}[]=[
 {slug:"beneficiary-search",id:"UHC-F-P02",en:"Health ID and coverage lookup",fr:"Recherche d'identifiant de santé et de couverture",
  introEn:"Find the patient, check the OHN Health ID link and the coverage on record. Linking a Health ID needs a second person; coverage is managed in M20. Eligibility never blocks emergency care.",
  introFr:"Trouvez le patient, vérifiez le lien d'identifiant de santé OHN et la couverture enregistrée. Lier un identifiant de santé demande une seconde personne ; la couverture se gère dans M20. L'éligibilité ne bloque jamais les soins d'urgence."}
];
export const uhcPageOf=(slug:string)=>UHC_PAGES.find(p=>p.slug===slug);
