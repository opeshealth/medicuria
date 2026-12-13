/**
 * The laboratory pages of the owner's approved laboratory drawing (6-laboratory.html, 13 December 2026) that are not one of the nine
 * laboratory screens: test catalog, quality control, equipment, reagents and inventory, reports, team and tasks, laboratory settings and
 * stock requests. Addresses and words only, English and French. Nothing clinical is written here: tests, ranges, limits and reasons come
 * from the hospital's laboratory settings through the laboratory service.
 */
import type {Lang} from "./lab-text";

export type LabPage="results"|"patients"|"catalog"|"qc"|"equipment"|"reagents"|"reports"|"team"|"settings"|"stock";
/** Plain-word staff addresses under the laboratory work area (M11), so the drawn sidebar offers them to every laboratory job. */
export const LAB_PAGE_ROUTES:Record<LabPage,string>={
 results:"/workforce/laboratory/results",patients:"/workforce/laboratory/patients",
 catalog:"/workforce/laboratory/test-catalog",qc:"/workforce/laboratory/quality-control",equipment:"/workforce/laboratory/equipment",
 reagents:"/workforce/laboratory/reagents-and-inventory",reports:"/workforce/laboratory/reports",team:"/workforce/laboratory/team-and-tasks",
 settings:"/workforce/laboratory/settings",stock:"/workforce/laboratory/stock-requests",
};
/** Where tests, ranges, limits, reasons and the timer are proposed and approved today (the existing laboratory settings screen). */
export const LAB_CONFIG_ROUTE="/workforce/laboratory/laboratory-orders?view=settings";

const en={
 title:{results:"Results",patients:"Patients",catalog:"Test catalog",qc:"Quality control",equipment:"Equipment",reagents:"Reagents and inventory",reports:"Reports",team:"Team and tasks",settings:"Laboratory settings",stock:"Stock requests"} as Record<LabPage,string>,
 sub:{results:"Validate, release, call critical values and correct a report.",patients:"Find a patient to see their requests, samples and results.",
  catalog:"Tests the laboratory offers, the sample needed, price and expected time.",
  qc:"Run the daily controls before patient samples; a failed control stops that analyzer.",
  equipment:"State of each machine, faults and planned maintenance.",
  reagents:"Laboratory stock with lot and expiry. Requests go to the hospital store.",
  reports:"What the laboratory did, by section, priority and time taken.",
  team:"Seen by the laboratory Major: who works when, and who does what. Each technician sees their own tasks and hours.",
  settings:"Each hospital sets these; nothing is fixed in the program.",
  stock:"Laboratory requests to the stock office, and where each one stands."} as Record<LabPage,string>,
 notBuilt:"Not built yet",dash:"—",
 // Test catalog
 catalogTabs:{tests:"Tests",sampleTypes:"Sample types",ranges:"Reference ranges",critical:"Critical limits",reasons:"Rejection reasons",timer:"Escalation timer",waiting:"Waiting for approval"},
 findTest:"Find by code, name or terminology code",proposeTest:"Propose new test",addTest:"Add test",edit:"Edit",criticalPrefix:"Critical:",proposeChange:"Propose change",open:"Open",
 cols:{code:"Code",test:"Test",section:"Section",sample:"Sample",analytes:"Analytes",price:"Price",readyIn:"Ready in",state:"State",analyte:"Analyte",unit:"Unit",
  range:"Reference range",criticalWhen:"Critical when",source:"Source",reason:"Reason shown to staff",after:"Critical result not acknowledged after",escalateTo:"Escalate to",
  what:"What",change:"Proposed change",by:"Proposed by",action:"Action"},
 kinds:{TEST:"Test",REFERENCE_INTERVAL:"Reference range",CRITICAL_LIMIT:"Critical limit",REJECTION_REASON:"Rejection reason",ESCALATION_TIMER:"Escalation timer"} as Record<string,string>,
 below:"below",above:"above",or:"or",minutes:"min",active:"Active",proposed:"Waiting",you:"You",staff:"Another staff member",
 ownProposal:"Another person must approve your own proposal",approve:"Approve",reject:"Reject",rejectNote:"Reason for rejecting",needNote:"Give the reason for rejecting.",
 approveConfirm:"Approve this change? It applies to the laboratory at once.",rejectConfirm:"Reject this proposal?",
 noTests:"No test is set up yet.",noRows:"Nothing here.",noMatch:"No test matches.",
 details:"Test details",version:"Version",howToCollect:"How to collect",history:"History",proposeRange:"Propose new range",proposeRetire:"Propose to retire",close:"Close",
 // Drawn blocks with no source yet: the drawn place stays and says so in one quiet line.
 qcTiles:["Controls run today","Due now","Failed today","Warnings this week"],
 qcEmpty:"Not available yet: quality control runs are not recorded in the laboratory service.",
 eqTiles:["Online","In use","Out of service","Maintenance today"],
 eqEmpty:"Not available yet: the laboratory analyzers are not linked to the maintenance records.",
 stockCount:"Stock count",receiveDelivery:"Receive delivery",requestFromStore:"Request from store",
 reagentsEmpty:"Not available yet: laboratory stock is not read from the stores.",
 periods:{today:"Today",week:"This week",month:"This month"},from:"From",to:"To",print:"Print",pdf:"PDF",excel:"Excel",export:"Export",
 reportTiles:["Samples received","Results released","Median time, receipt to release","Samples rejected"],
 sectionsEmpty:"Not available yet: the laboratory service gives no figures by section.",
 reportNames:["Daily summary","Tests done","Time taken","Rejected samples","Critical results","Still pending","Staff activity","Quality control","Reagent use","Money"],
 reportEmpty:"Not available yet: this report has no read in the laboratory service.",
 pendingCols:{specimen:"Specimen",patient:"Patient",tests:"Tests",priority:"Priority",step:"Step",waiting:"Waiting"},since:"since",
 steps:{REQUESTED:"Requested",ACCEPTED:"To collect",RECOLLECT_REQUIRED:"Collect again",COLLECTED:"Collected",RECEIVED:"Received",PROCESSED:"Entered"} as Record<string,string>,
 preparedFor:"Laboratory",
 // Results: the drawn chips, from the order steps and the open critical notifications the laboratory service returns
 resultTabs:{validate:"To validate",release:"To release",released:"Released",critical:"Critical"},
 resultCols:{patient:"Patient",tests:"Tests",result:"Result",step:"Step",action:"Action"},
 resultSteps:{validate:"Entered",release:"Validated",released:"Released",critical:"Critical"},due:"Call before",
 callDoctor:"Call doctor",checkingReports:"Checking which reports are released…",
 // Patients: the patients of the latest laboratory orders
 findPatient:"Name or patient number",openHistory:"Open history",lastRequest:"Last request",ordersCount:"Orders",
 patientsScope:"Patients of the latest laboratory orders. To find any other patient, use the hospital search at the top.",noPatients:"No patient has a laboratory order.",
 teamTabs:{tasks:"Tasks",timetable:"Timetable",technicians:"Technicians"},assignTask:"Assign a task",setShift:"Set a shift",sendApproval:"Send for approval",
 teamEmpty:"Not available yet: laboratory tasks and the laboratory timetable are not recorded on the server.",
 settingsRows:[
  ["Second person must receive a sample","Someone other than the collector"],
  ["Second person must validate a result","Someone other than who entered it"],
  ["Allow one-person laboratory","Small sites: record the reason instead"],
  ["Critical result must be acknowledged within","Then escalate to the department head"],
  ["Turnaround target for STAT","Colours a late sample red"],
  ["Stop patient results when a control fails","Per analyzer"],
  ["Report header, stamp and signature","From document templates"]] as [string,string][],
 on:"On",notSet:"Not set",change:"Change",alwaysOn:"Always on in the laboratory service; not a hospital choice yet",
 stockTabs:["All","Draft","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"],newRequest:"New request",
 stockEmpty:"Not available yet: department stock requests are not recorded on the server.",searchRequests:"Search number, item or reason",
};
const fr:typeof en={
 title:{results:"Résultats",patients:"Patients",catalog:"Catalogue des analyses",qc:"Contrôle qualité",equipment:"Équipements",reagents:"Réactifs et stock",reports:"Rapports",team:"Équipe et tâches",settings:"Paramètres du laboratoire",stock:"Demandes de stock"},
 sub:{results:"Valider, libérer, appeler pour les valeurs critiques et rectifier un rapport.",patients:"Trouver un patient pour voir ses demandes, ses échantillons et ses résultats.",
  catalog:"Examens proposés par le laboratoire, l’échantillon demandé, le prix et le délai prévu.",
  qc:"Passez les contrôles du jour avant les échantillons des patients ; un contrôle en échec arrête cet analyseur.",
  equipment:"État de chaque appareil, pannes et maintenance prévue.",
  reagents:"Stock du laboratoire avec lot et péremption. Les demandes partent au magasin de l’hôpital.",
  reports:"Ce que le laboratoire a fait, par section, priorité et délai.",
  team:"Vu par le Major du laboratoire : qui travaille quand, et qui fait quoi. Chaque technicien voit ses propres tâches et horaires.",
  settings:"Chaque hôpital les règle ; rien n’est figé dans le programme.",
  stock:"Demandes du laboratoire au magasin, et où en est chacune."},
 notBuilt:"Pas encore disponible",dash:"—",
 catalogTabs:{tests:"Examens",sampleTypes:"Types d’échantillon",ranges:"Intervalles de référence",critical:"Limites critiques",reasons:"Motifs de rejet",timer:"Délai d’escalade",waiting:"En attente d’approbation"},
 findTest:"Chercher par code, nom ou code terminologique",proposeTest:"Proposer un examen",addTest:"Ajouter un examen",edit:"Modifier",criticalPrefix:"Critique :",proposeChange:"Proposer une modification",open:"Ouvrir",
 cols:{code:"Code",test:"Examen",section:"Section",sample:"Échantillon",analytes:"Analytes",price:"Prix",readyIn:"Délai",state:"État",analyte:"Analyte",unit:"Unité",
  range:"Intervalle de référence",criticalWhen:"Critique si",source:"Source",reason:"Motif affiché au personnel",after:"Résultat critique non acquitté après",escalateTo:"Escalader vers",
  what:"Objet",change:"Modification proposée",by:"Proposé par",action:"Action"},
 kinds:{TEST:"Examen",REFERENCE_INTERVAL:"Intervalle de référence",CRITICAL_LIMIT:"Limite critique",REJECTION_REASON:"Motif de rejet",ESCALATION_TIMER:"Délai d’escalade"},
 below:"sous",above:"au-dessus de",or:"ou",minutes:"min",active:"Actif",proposed:"En attente",you:"Vous",staff:"Autre membre du personnel",
 ownProposal:"Une autre personne doit approuver votre propre proposition",approve:"Approuver",reject:"Rejeter",rejectNote:"Motif du rejet",needNote:"Indiquez le motif du rejet.",
 approveConfirm:"Approuver cette modification ? Elle s’applique aussitôt au laboratoire.",rejectConfirm:"Rejeter cette proposition ?",
 noTests:"Aucun examen n’est encore configuré.",noRows:"Rien ici.",noMatch:"Aucun examen ne correspond.",
 details:"Détails de l’examen",version:"Version",howToCollect:"Prélèvement",history:"Historique",proposeRange:"Proposer un intervalle",proposeRetire:"Proposer le retrait",close:"Fermer",
 qcTiles:["Contrôles passés aujourd’hui","À faire maintenant","En échec aujourd’hui","Alertes cette semaine"],
 qcEmpty:"Pas encore disponible : les contrôles qualité ne sont pas enregistrés dans le service du laboratoire.",
 eqTiles:["En service","En cours d’utilisation","Hors service","Maintenance aujourd’hui"],
 eqEmpty:"Pas encore disponible : les analyseurs du laboratoire ne sont pas reliés à la maintenance.",
 stockCount:"Inventaire",receiveDelivery:"Réceptionner une livraison",requestFromStore:"Demander au magasin",
 reagentsEmpty:"Pas encore disponible : le stock du laboratoire n’est pas lu depuis le magasin.",
 periods:{today:"Aujourd’hui",week:"Cette semaine",month:"Ce mois"},from:"Du",to:"Au",print:"Imprimer",pdf:"PDF",excel:"Excel",export:"Exporter",
 reportTiles:["Échantillons reçus","Résultats libérés","Délai médian, de la réception à la libération","Échantillons rejetés"],
 sectionsEmpty:"Pas encore disponible : le service du laboratoire ne donne pas de chiffres par section.",
 reportNames:["Résumé du jour","Examens réalisés","Délais","Échantillons rejetés","Résultats critiques","En attente","Activité du personnel","Contrôle qualité","Consommation de réactifs","Recettes"],
 reportEmpty:"Pas encore disponible : ce rapport n’a pas de lecture dans le service du laboratoire.",
 pendingCols:{specimen:"Échantillon",patient:"Patient",tests:"Examens",priority:"Priorité",step:"Étape",waiting:"Attente"},since:"depuis",
 steps:{REQUESTED:"Demandé",ACCEPTED:"À prélever",RECOLLECT_REQUIRED:"À reprélever",COLLECTED:"Prélevé",RECEIVED:"Reçu",PROCESSED:"Saisi"},
 preparedFor:"Laboratoire",
 resultTabs:{validate:"À valider",release:"À libérer",released:"Libérés",critical:"Critiques"},
 resultCols:{patient:"Patient",tests:"Examens",result:"Résultat",step:"Étape",action:"Action"},
 resultSteps:{validate:"Saisi",release:"Validé",released:"Libéré",critical:"Critique"},due:"Appeler avant",
 callDoctor:"Appeler le médecin",checkingReports:"Vérification des rapports libérés…",
 findPatient:"Nom ou numéro du patient",openHistory:"Ouvrir l’historique",lastRequest:"Dernière demande",ordersCount:"Demandes",
 patientsScope:"Patients des dernières demandes de laboratoire. Pour tout autre patient, utilisez la recherche de l’hôpital en haut.",noPatients:"Aucun patient n’a de demande de laboratoire.",
 teamTabs:{tasks:"Tâches",timetable:"Planning",technicians:"Techniciens"},assignTask:"Attribuer une tâche",setShift:"Fixer un horaire",sendApproval:"Envoyer pour approbation",
 teamEmpty:"Pas encore disponible : les tâches et le planning du laboratoire ne sont pas enregistrés sur le serveur.",
 settingsRows:[
  ["Une deuxième personne réceptionne l’échantillon","Une autre personne que celle qui a prélevé"],
  ["Une deuxième personne valide le résultat","Une autre personne que celle qui a saisi"],
  ["Autoriser un laboratoire à une personne","Petits sites : noter le motif à la place"],
  ["Un résultat critique doit être acquitté dans les","Puis escalade vers le chef de service"],
  ["Délai cible pour un STAT","Un échantillon en retard passe en rouge"],
  ["Bloquer les résultats quand un contrôle échoue","Par analyseur"],
  ["En-tête, cachet et signature du compte rendu","Depuis les modèles de documents"]],
 on:"Oui",notSet:"Non réglé",change:"Modifier",alwaysOn:"Toujours actif dans le service du laboratoire ; pas encore un choix de l’hôpital",
 stockTabs:["Toutes","Brouillon","Envoyée","Approuvée","En préparation","Délivrée","Délivrée en partie","Reçue","Rejetée","Annulée"],newRequest:"Nouvelle demande",
 stockEmpty:"Pas encore disponible : les demandes de stock des services ne sont pas enregistrées sur le serveur.",searchRequests:"Chercher un numéro, un article ou un motif",
};
export const LAB_PAGE_TEXT:Record<Lang,typeof en>={en,fr};
export type LabPageText=typeof en;
