/**
 * Every visible word of the stock request pages, in English and French. Two status vocabularies, as drawn:
 * the department pages (drawings 1 to 6, "Stock requests") and the stock office (7-stock-office.html). Both name the same server status;
 * the server status is the only truth, a label never decides anything.
 */
import type {Priority,RefusalCode,RequestStatus} from "./api";
import {serverMessage,unlessLost} from "../clinical/server-message";

export type Lang="en"|"fr";
export type Tone="critical"|"neutral"|"info"|"warning"|"good"|"urgent";

/** Department vocabulary (drawing tabs: All, Draft, Submitted, Approved, Picking, Issued, Part issued, Received, Rejected, Cancelled). */
export const DEPT_STATUS:Record<Lang,Record<RequestStatus,string>>={
 en:{DRAFT:"Draft",HEAD_APPROVAL:"Head approval",SUBMITTED:"Submitted",APPROVED:"Approved",PICKED:"Picking",ISSUED:"Issued",PART_ISSUED:"Part issued",
  RECEIVED:"Received",REJECTED:"Rejected",CANCELLED:"Cancelled"},
 // The French words are the drawings' own dictionary, the same in every department drawing.
 fr:{DRAFT:"Brouillon",HEAD_APPROVAL:"Validation du chef",SUBMITTED:"Transmis",APPROVED:"Approuvé",PICKED:"Prélèvement en stock",ISSUED:"Délivré",PART_ISSUED:"Servi en partie",
  RECEIVED:"Reçu",REJECTED:"Rejeté",CANCELLED:"Annulé"},
};
/** Department tones (the one list of lib/status-colours.ts; goods issued still wait to be received). */
export const DEPT_TONE:Record<RequestStatus,Tone>={DRAFT:"neutral",HEAD_APPROVAL:"warning",SUBMITTED:"warning",APPROVED:"good",PICKED:"info",ISSUED:"warning",
 PART_ISSUED:"warning",RECEIVED:"good",REJECTED:"urgent",CANCELLED:"neutral"};
/** Drawn order of the department status tabs. HEAD_APPROVAL only shows when a request of the list is in it (the setting is off by default). */
export const DEPT_TABS:RequestStatus[]=["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED","PICKED","ISSUED","PART_ISSUED","RECEIVED","REJECTED","CANCELLED"];

/** Stock office vocabulary (drawing STC: Head approval, Draft, Submitted, Approved, Picked, Issued, Received, Rejected, Cancelled). A part issue is drawn as
 * "Issued" with its "Back-order n" pill beside it, so PART_ISSUED reads "Issued" here. */
export const OFFICE_STATUS:Record<Lang,Record<RequestStatus,string>>={
 en:{DRAFT:"Draft",HEAD_APPROVAL:"Head approval",SUBMITTED:"Submitted",APPROVED:"Approved",PICKED:"Picked",ISSUED:"Issued",PART_ISSUED:"Issued",
  RECEIVED:"Received",REJECTED:"Rejected",CANCELLED:"Cancelled"},
 fr:{DRAFT:"Brouillon",HEAD_APPROVAL:"Validation du chef",SUBMITTED:"Transmis",APPROVED:"Approuvé",PICKED:"Prélevé",ISSUED:"Délivré",PART_ISSUED:"Délivré",
  RECEIVED:"Reçu",REJECTED:"Rejeté",CANCELLED:"Annulé"},
};
export const OFFICE_TONE:Record<RequestStatus,Tone>={DRAFT:"neutral",HEAD_APPROVAL:"warning",SUBMITTED:"warning",APPROVED:"good",PICKED:"info",ISSUED:"warning",
 PART_ISSUED:"warning",RECEIVED:"good",REJECTED:"urgent",CANCELLED:"neutral"};
/** Drawn order of the stock office chips (Urgent and Back-order are views of the same rows, not statuses). */
/** The drawn chips of the stock office request lists, in the drawn order: All, Urgent, Draft, Submitted, Approved, Picked, Issued, Part received,
 * Received, Rejected, Back-order. "Issued" holds full and part issues (the drawing shows both as Issued). "Part received" is a received request
 * of which less arrived than was approved (partReceived in the list summary). */
export type OfficeChip="ALL"|"URGENT"|"DRAFT"|"SUBMITTED"|"APPROVED"|"PICKED"|"ISSUED"|"PART_RECEIVED"|"RECEIVED"|"REJECTED"|"BACK_ORDER";
export const OFFICE_CHIPS:OfficeChip[]=["ALL","URGENT","DRAFT","SUBMITTED","APPROVED","PICKED","ISSUED","PART_RECEIVED","RECEIVED","REJECTED","BACK_ORDER"];
export const OFFICE_CHIP_LABEL:Record<Lang,Record<OfficeChip,string>>={
 en:{ALL:"All",URGENT:"Urgent",DRAFT:"Draft",SUBMITTED:"Submitted",APPROVED:"Approved",PICKED:"Picked",ISSUED:"Issued",PART_RECEIVED:"Part received",RECEIVED:"Received",REJECTED:"Rejected",BACK_ORDER:"Back-order"},
 fr:{ALL:"Tout",URGENT:"Urgent",DRAFT:"Brouillon",SUBMITTED:"Transmis",APPROVED:"Approuvé",PICKED:"Prélevé",ISSUED:"Délivré",PART_RECEIVED:"Reçu en partie",RECEIVED:"Reçu",REJECTED:"Rejeté",BACK_ORDER:"Reliquat"},
};

export const PRIORITY:Record<Lang,Record<Priority,string>>={
 en:{ROUTINE:"Routine",URGENT:"Urgent",EMERGENCY:"Emergency"},
 fr:{ROUTINE:"Normal",URGENT:"Urgent",EMERGENCY:"Urgence"},
};
export const PRIORITY_TONE:Record<Priority,Tone>={ROUTINE:"info",URGENT:"urgent",EMERGENCY:"critical"};

/** The server's refusal codes, in words. A code not listed is shown as it came, never hidden. */
export const REFUSAL:Record<Lang,Record<RefusalCode|"module_not_authorized"|"csrf_denied"|"route_denied"|"unsupported_filter"|"invalid_limit",string>>={
 en:{back_order_exists:"The back-order for this request already exists.",
  self_membership_denied:"You cannot add yourself. Another person must add you.",
  cancel_after_picking_denied:"This request can no longer be cancelled: picking has started.",
  idempotency_collision:"This action was already sent with other details. Reload the request and try again.",
  insufficient_available_stock:"The store does not have enough usable stock for this.",
  insufficient_department_stock:"The stock book of the department holds less than this. Count the article first, then record it.",
  internal_error:"The stock service could not complete this. Nothing was changed.",
  invalid_reference:"This request number is not valid.",
  invalid_stock_request:"Some details are missing or not valid. Check the items, quantities, date and reason.",
  invalid_transition:"This step is not possible at the request's current status. Reload to see what changed.",
  laboratory_stock_requests_off:"This hospital has switched off stock requests from the laboratory. Ask the stores manager.",
  lot_expired:"A batch has expired. Undo the pick and pick again.",
  batch_recalled:"This batch is recalled and stays held until the recall is closed. Undo the pick and pick another batch.",
  m22_medication_item_refused:"Medicines are not requested here. Ask the pharmacy.",
  mortuary_or_resource_integrity_conflict:"The stock record refused this change. Reload and check the request.",
  not_found:"This request was not found, or you cannot see it.",
  not_unit_member:"You are not a member of this department's requesting unit. Ask the stores manager to add you.",
  operations_unavailable:"The stock service is not reachable. Your request was kept; try again.",
  receipt_by_issuer_denied:"The person who issued the stock cannot also confirm its receipt.",
  self_approval_denied:"At this hospital another person must approve or reject your request.",
  short_reason_required:"Less arrived than was issued: say what is missing or damaged.",
  stale_stock_balance:"The stock balance changed meanwhile. Reload and try again.",
  stale_version:"Someone changed this request meanwhile. Reload it, then try again.",
  stock_not_released:"This item is not released for use (for example quarantined).",
  module_not_authorized:"Stores is not switched on for this hospital.",
  csrf_denied:"Your session check failed. Reload the page and try again.",
  route_denied:"Not available yet.",unsupported_filter:"Not available yet.",invalid_limit:"Not available yet."},
 fr:{back_order_exists:"Le reliquat de cette demande existe déjà.",
  self_membership_denied:"Vous ne pouvez pas vous ajouter vous-même. Une autre personne doit le faire.",
  cancel_after_picking_denied:"Cette demande ne peut plus être annulée : la préparation a commencé.",
  idempotency_collision:"Cette action a déjà été envoyée avec d’autres détails. Rechargez la demande et réessayez.",
  insufficient_available_stock:"Le magasin n’a pas assez de stock utilisable pour cela.",
  insufficient_department_stock:"Le livre de stock du service en contient moins. Comptez d’abord l’article, puis enregistrez.",
  internal_error:"Le service des stocks n’a pas pu terminer. Rien n’a été modifié.",
  invalid_reference:"Ce numéro de demande n’est pas valide.",
  invalid_stock_request:"Des informations manquent ou ne sont pas valides. Vérifiez les articles, les quantités, la date et le motif.",
  invalid_transition:"Cette étape n’est pas possible au statut actuel de la demande. Rechargez pour voir ce qui a changé.",
  laboratory_stock_requests_off:"Cet hôpital a désactivé les demandes de stock du laboratoire. Adressez-vous au responsable du magasin.",
  lot_expired:"Un lot a expiré. Annulez la préparation et préparez à nouveau.",
  batch_recalled:"Ce lot est rappelé et reste bloqué jusqu’à la clôture du rappel. Annulez la préparation et choisissez un autre lot.",
  m22_medication_item_refused:"Les médicaments ne se demandent pas ici. Adressez-vous à la pharmacie.",
  mortuary_or_resource_integrity_conflict:"Le registre des stocks a refusé cette modification. Rechargez et vérifiez la demande.",
  not_found:"Cette demande est introuvable, ou vous ne pouvez pas la voir.",
  not_unit_member:"Vous n’êtes pas membre de l’unité demandeuse de ce service. Demandez au responsable du magasin de vous ajouter.",
  operations_unavailable:"Le service des stocks est injoignable. Votre saisie est conservée ; réessayez.",
  receipt_by_issuer_denied:"La personne qui a servi le stock ne peut pas en confirmer la réception.",
  self_approval_denied:"Dans cet hôpital, une autre personne doit approuver ou refuser votre demande.",
  short_reason_required:"Il est arrivé moins que ce qui a été servi : indiquez ce qui manque ou est abîmé.",
  stale_stock_balance:"Le solde du stock a changé entre-temps. Rechargez et réessayez.",
  stale_version:"Quelqu’un a modifié cette demande entre-temps. Rechargez-la puis réessayez.",
  stock_not_released:"Cet article n’est pas libéré pour l’usage (par exemple en quarantaine).",
  module_not_authorized:"Le magasin n’est pas activé pour cet hôpital.",
  csrf_denied:"La vérification de votre session a échoué. Rechargez la page et réessayez.",
  route_denied:"Pas encore disponible.",unsupported_filter:"Pas encore disponible.",invalid_limit:"Pas encore disponible."},
};
export const refusalText=(lang:Lang,code:string)=>(REFUSAL[lang] as Record<string,string>)[code]??unlessLost(code,lang,(lang==="fr"?"Refusé par le serveur : ":"Refused by the server: ")+code);

/** Stock office refusals: one plain sentence per code in the screen's language. A text that is not a code (already a sentence) is shown as it is. */
const OFFICE:Record<string,[string,string]>={
 maker_checker_denied:["A second, different person must confirm this.","Une seconde personne, différente, doit confirmer."],
 second_person_required:["A second, different person must confirm this.","Une seconde personne, différente, doit confirmer."],
 witness_required:["A witness is needed for this step.","Un témoin est nécessaire pour cette étape."],
 witness_not_staff:["The witness must be a member of staff.","Le témoin doit être un membre du personnel."],
 reason_required:["Give a reason.","Indiquez un motif."],
 adjustment_reason_required:["Give a reason for the adjustment.","Indiquez le motif de l’ajustement."],
 adjustment_narrative_required:["Explain what happened.","Expliquez ce qui s’est passé."],
 subject_required:["Write the subject.","Indiquez l’objet."],
 adjustment_would_breach_quarantine:["This batch is on hold (recall, quarantine or returns to check). Decide the hold first, or record a disposal.","Ce lot est bloqué (rappel, quarantaine ou retours à contrôler). Décidez d’abord du blocage, ou enregistrez une élimination."],
 adjustment_would_breach_reservations:["Part of this batch is reserved for a request. Take out less, or cancel the reservation first.","Une partie de ce lot est réservée pour une demande. Retirez-en moins, ou annulez d’abord la réservation."],
 stock_changed_since_count:["Stock of this batch has changed since the count. Count it again.","Le stock de ce lot a changé depuis le comptage. Comptez-le de nouveau."],
 stock_changed_since_adjustment_request:["Stock of this batch has changed since the request. Reject it and ask again.","Le stock de ce lot a changé depuis la demande. Refusez-la et refaites-la."],
 count_already_reviewed:["This count was already decided. Reload the page.","Cet inventaire a déjà été décidé. Rechargez la page."],
 adjustment_exceeds_on_hand:["This takes out more than is in stock.","Cela retire plus que la quantité en stock."],
 held_quantity_mismatch:["The quantity held has changed. Reload and check.","La quantité détenue a changé. Rechargez et vérifiez."],
 stock_count_frozen:["Stock is frozen for a count. Wait until the count ends.","Le stock est gelé pour un inventaire. Attendez la fin de l’inventaire."],
 count_review_required:["The count must be reviewed first.","L’inventaire doit d’abord être revu."],
 count_already_signed:["This count is already signed.","Cet inventaire est déjà signé."],
 count_already_adjusted:["This count is already adjusted.","Cet inventaire est déjà ajusté."],
 count_freeze_already_active:["A count freeze is already in place.","Un gel d’inventaire est déjà en cours."],
 count_freeze_already_ended:["This count freeze has already ended.","Ce gel d’inventaire est déjà terminé."],
 period_not_closed:["The month is not closed yet. Close it first.","Le mois n’est pas encore clôturé. Clôturez-le d’abord."],
 period_not_signed:["The month is not signed yet.","Le mois n’est pas encore signé."],
 custody_movement_denied:["Your job cannot move this stock.","Votre poste ne permet pas de déplacer ce stock."],
 record_type_denied:["Your job cannot record this.","Votre poste ne permet pas d’enregistrer ceci."],
 unfit_return_restock_refused:["A returned item that is not fit for use cannot go back into stock.","Un article retourné impropre à l’usage ne peut pas revenir en stock."],
 cold_return_restock_refused:["A cold-chain item that left its temperature range cannot go back into stock.","Un article de la chaîne du froid sorti de sa plage de température ne peut pas revenir en stock."],
 return_inspection_required:["Inspect the returned item first.","Inspectez d’abord l’article retourné."],
 disposal_not_approved:["This disposal is not approved yet.","Cette élimination n’est pas encore approuvée."],
 stock_balance_not_found:["No stock of this item in that store.","Aucun stock de cet article dans ce magasin."],
 transfer_more_than_sent:["More than was sent cannot be received.","On ne peut pas recevoir plus que ce qui a été envoyé."],
 transfer_already_received:["This transfer was already received.","Ce transfert a déjà été réceptionné."],
 not_an_excursion:["The reading is within range: there is no excursion to record.","La mesure est dans la plage : aucun écart à enregistrer."],
 complaint_not_open:["This complaint is not open.","Cette réclamation n’est pas ouverte."],
 loan_not_open:["This loan is not open.","Ce prêt n’est pas ouvert."],
 recall_already_open:["A recall is already open for this lot.","Un rappel est déjà ouvert pour ce lot."],
 recall_answers_waiting:["A department that received this batch has not answered yet. Record its answer first.","Un service qui a reçu ce lot n’a pas encore répondu. Enregistrez d’abord sa réponse."],
 recall_stock_still_held:["Recalled stock is still held here. Destroy it or return it to the supplier first.","Du stock rappelé est encore bloqué ici. Détruisez-le ou retournez-le d’abord au fournisseur."],
 recall_already_answered:["This department has already answered. Reload the page.","Ce service a déjà répondu. Rechargez la page."],
 recall_answer_above_received:["This is more than the department received.","C’est plus que ce que le service a reçu."],
 disposal_already_open:["A disposal of this batch is still open. Finish it first.","Une élimination de ce lot est encore en cours. Terminez-la d’abord."],
 pharmacist_decision_required:["The pharmacist's decision must be recorded first.","La décision du pharmacien doit d’abord être enregistrée."],
 short_dated_receipt_refused:["Short expiry: write the reason (5 letters or more). If your hospital asks for another person, choose who accepted it.","Péremption courte : écrivez le motif (5 lettres ou plus). Si votre hôpital demande une autre personne, choisissez qui l’a acceptée."],
 short_dated_person_not_allowed:["This person may not accept a delivery that expires soon. Choose someone from the list.","Cette personne ne peut pas accepter une livraison qui périme bientôt. Choisissez quelqu’un dans la liste."],
 short_dated_confirmation_needed:["Only the person named on the receipt can release these goods: they expire soon.","Seule la personne nommée sur la réception peut libérer ces marchandises : elles périment bientôt."],
 item_retired:["This item is out of use: it cannot be ordered, requested or received.","Cet article est inactif : il ne peut être ni commandé, ni demandé, ni réceptionné."],
 bin_retired:["This store or bin is out of use.","Ce magasin ou ce casier est inactif."],
 item_stock_remains:["Stock remains. Issue or adjust it to zero first.","Il reste du stock. Sortez-le ou ajustez-le à zéro d’abord."],
 open_work_confirm_required:["Stock, requests or purchases are still open: confirm that you have seen them.","Du stock, des demandes ou des achats sont encore en cours : confirmez que vous les avez vus."],
 already_retired:["Already out of use. Reload the page.","Déjà inactif. Rechargez la page."],not_retired:["Already in use. Reload the page.","Déjà en service. Rechargez la page."],
 stores_journal_already_posted:["This journal is already posted.","Ce journal est déjà comptabilisé."],
};
export function officeRefusal(lang:Lang,problem:string):string{
 if(!/^[a-z][a-z0-9_.]*$/.test(problem))return problem;
 const known=(REFUSAL[lang] as Record<string,string>)[problem];if(known)return known;
 const o=OFFICE[problem]
  ??(/_already_(decided|closed|recorded)$/.test(problem)?["This was already done. Reload the page.","Cela a déjà été fait. Rechargez la page."] as [string,string]:undefined)
  ??(problem.startsWith("invalid_")||problem.startsWith("stores_journal_")?["Some details are missing or not valid. Check them and try again.","Des informations manquent ou ne sont pas valides. Vérifiez-les et réessayez."] as [string,string]:undefined);
 return o?o[lang==="fr"?1:0]:serverMessage(problem,lang);
}

export const TEXT={
 en:{
  // shared
  stockRequests:"Stock requests",deptSub:(unit:string)=>`${unit} · requests sent to the stock office`,allUnits:"All my units",unit:"Department",
  all:"All",search:"Search number, item or reason",searchList:"Search this list",of:(a:number,b:number)=>`${a} of ${b}`,
  request:"Request",items:"Items",itemsCount:(n:number)=>n===1?"1 item":`${n} items`,moreItems:(n:number)=>`and ${n} more`,noItems:"No items",neededBy:"Needed by",priority:"Priority",status:"Status",reason:"Reason",
  open:"Open",previous:"Previous",next:"Next",page:(a:number,b:number)=>`Page ${a} of ${b}`,loading:"Loading…",reload:"Reload",tryAgain:"Try again",
  notYet:"Not available yet",notYetList:"Not available yet: the stock request service is not connected.",
  notYetAction:"Not available yet: this step is not connected.",
  unavailable:"The stock service is not reachable.",denied:"You do not have access to stock requests.",login:"Sign in again to continue.",
  noUnitTitle:"Your department is not set yet",
  noUnit:"Requests are made for a department, and your account is not linked to one yet.",
  noUnitHow:["Human resources or an administrator writes your department in your staff record. You can then ask the stores at once.",
   "Or the stores manager adds you: Stock office, Request queue, \"Who may ask the stores\"."],
  noUnitOpen:"Who may ask the stores",noUnitAgain:"Check again",
  noRequests:"No stock requests yet. Use New request to ask the stock office for items.",noMatch:"No request matches this filter.",
  newRequest:"New request",backToRequests:"Back to requests",raisedBy:(who:string,on:string)=>`raised by ${who} on ${on}`,unknownPerson:"—",
  // form
  newTitle:"New stock request",editTitle:(no:string)=>`Edit draft ${no}`,chooseItems:"Choose items",searchItems:"Search items",add:"Add",added:"Added",
  remove:(name:string)=>`Remove ${name}`,inStock:(n:number)=>`${n} in stock`,noItem:"No item matches.",addFromList:"Add items from the list.",
  requestCount:(n:number)=>`Request (${n})`,quantityOf:(name:string)=>`Quantity of ${name}`,
  submitToOffice:"Submit to stock office",saveDraft:"Save draft",reorderOf:(no:string)=>`Copied from ${no}. Check the quantities and the date.`,
  needUnit:"Choose the department.",needLine:"Add at least one item.",needQty:(name:string)=>`Enter a whole quantity above zero for ${name}.`,
  needDate:"Choose a needed-by date from today.",needReason:"Give the reason for this request.",onlyDraft:"Only a draft can be edited.",
  // detail
  editDraft:"Edit draft",submit:"Submit",confirmReceipt:"Confirm receipt",reorder:"Reorder",print:"Print",cancelRequest:"Cancel request",
  cancelTitle:(no:string)=>`Cancel ${no}`,whyCancel:"Why is it cancelled?",confirmCancel:"Confirm cancellation",keep:"Keep the request",
  receiptTitle:"Confirm receipt",receiptLead:"Count what arrived. If less than issued, give the reason.",
  issuedNotReceived:(n:number,unit:string)=>`${n} ${unit} issued, not yet received`,receivedOf:(name:string)=>`Received quantity of ${name}`,
  shortReason:"Reason for short delivery",recordReceipt:"Record receipt",notYetBtn:"Not yet",
  headTitle:"Head of department decision",headLead:"Approve to send it to the stock office, or reject it with a reason.",
  headApprove:"Approve",headReject:"Reject",
  facts:{neededBy:"Needed by",priority:"Priority",reason:"Reason"},
  lineCols:["Item","Unit","Asked","Approved","Issued","Received"],timeline:"Timeline",noHistory:"Nothing recorded yet.",
  // stock office
  requestQueue:"Request queue",requestQueueSub:"Approved requests are picked first-expiry-first-out, then issued",
  approvalQueue:"Approval queue",approvalQueueSub:"A requester can never approve their own request",
  queueCols:["Request","Department","Needed by","Lines","Status",""],noQueue:"No requests",
  urgent:"Urgent",backOrder:"Back-order",backOrderQty:(n:number)=>`Back-order ${n}`,
  rowApprove:"Approve",rowPick:"Pick",rowIssue:"Issue",rowBackOrder:"Back-order",
  approve:"Approve",reject:"Reject",pickFefo:"Pick (first expiry first)",issueToDept:"Issue to department",undoPick:"Undo pick",
  createBackOrder:"Create back-order",requisition:"Requisition",pickList:"Pick list",issueNote:"Issue note",
  steps:["Submitted","Approved","Picked","Issued","Receipt confirmed"],
  officeLineCols:["Item","Asked","Approved","Available","Batches picked","Issued","Received"],linesTitle:"Lines",recordTitle:"Record",
  kv:{reason:"Reason",head:"Head of department",approvedBy:"Approved by",approvalNote:"Note",issueNote:"Issue note",issuedBy:"Issued by",carriedBy:"Carried by",
   receivedBy:"Received by",shortReason:"Short delivery",backOrder:"Back-order",rejection:"Rejection reason",cancelled:"Cancellation reason",
   notRequired:"Not required by setting"},
  approveTitle:(no:string)=>`Approve ${no}`,approveLead:"Change a quantity to approve less than asked.",
  approveLine:(name:string,asked:number,avail:number|null)=>`${name} (asked ${asked}${avail===null?"":`, store has ${avail}`})`,
  lineNote:"Note for this line (optional)",approveNote:"Reason (optional, give it when you reduce a quantity)",
  rejectTitle:(no:string)=>`Reject ${no}`,rejectReason:"Reason (the department sees it)",
  pickTitle:(no:string)=>`Pick ${no}`,pickLead:"Batches are chosen first-expiry-first-out. Expired, quarantined and recalled stock is never offered. A short line becomes a back-order.",
  pickCols:["Item","Batch","Bin","Expires","Quantity"],noExpiry:"No expiry",nothingToPick:"Nothing usable to pick.",confirmPick:"Confirm pick",
  backOrderLead:"The back-order stays on this record: pick what is still owed, then issue it.",
  issueTitle:(no:string)=>`Issue ${no}`,issueLead:"Stock leaves the store now. The department then confirms what arrived.",carriedByField:"Carried by",issueBtn:"Issue",
  undoTitle:"Undo the pick? The reserved batches go back to the shelf.",undoConfirm:"Undo pick",close:"Close",
  done:{saved:"Draft saved",sent:"Request sent",cancelled:"Request cancelled",received:"Receipt confirmed",approved:"Approved",rejected:"Rejected",picked:"Picked",
   undone:"Pick undone",issued:"Issued",head:"Decision recorded"},
  // print
  printTitle:"Stock request",pickTitlePrint:"Pick list",issueTitlePrint:"Issue note",printBack:"Back",printNow:"Print",
  printFacts:{no:"Number",unit:"Department",by:"Requested by",date:"Date",needed:"Needed by",priority:"Priority",status:"Status",reason:"Reason",issueRef:"Issue note",carried:"Carried by"},
  printCols:["Code","Item","Unit","Asked","Issued","Received"],pickPrintCols:["Code","Item","Batch","Bin","Expires","Quantity"],
  signs:["Requester","Storekeeper","Received by"],
 },
 fr:{
  stockRequests:"Demandes de stock",deptSub:(unit:string)=>`${unit} · demandes envoyées au magasin`,allUnits:"Toutes mes unités",unit:"Département",
  all:"Tout",search:"Chercher un numéro, article ou motif",searchList:"Chercher dans la liste",of:(a:number,b:number)=>`${a} sur ${b}`,
  request:"Demande",items:"Articles",itemsCount:(n:number)=>n===1?"1 article":`${n} articles`,moreItems:(n:number)=>`et ${n} de plus`,noItems:"Aucun article",neededBy:"Requis pour le",priority:"Priorité",status:"État",reason:"Motif",
  open:"Ouvrir",previous:"Précédent",next:"Suivant",page:(a:number,b:number)=>`Page ${a} sur ${b}`,loading:"Chargement…",reload:"Recharger",tryAgain:"Réessayer",
  notYet:"Pas encore disponible",notYetList:"Pas encore disponible : le service des demandes de stock n’est pas connecté.",
  notYetAction:"Pas encore disponible : cette étape n’est pas connectée.",
  unavailable:"Le service des stocks est injoignable.",denied:"Vous n’avez pas accès aux demandes de stock.",login:"Reconnectez-vous pour continuer.",
  noUnitTitle:"Votre service n’est pas encore indiqué",
  noUnit:"Les demandes sont faites pour un service, et votre compte n’est encore lié à aucun.",
  noUnitHow:["Les ressources humaines ou un administrateur notent votre service dans votre dossier du personnel. Vous pouvez alors demander au magasin aussitôt.",
   "Ou le responsable du magasin vous ajoute : Magasin, File des demandes, « Qui peut demander au magasin »."],
  noUnitOpen:"Qui peut demander au magasin",noUnitAgain:"Vérifier à nouveau",
  noRequests:"Aucune demande de stock. Utilisez Nouvelle demande pour commander au magasin.",noMatch:"Aucune demande ne correspond à ce filtre.",
  newRequest:"Nouvelle demande",backToRequests:"Retour aux demandes",raisedBy:(who:string,on:string)=>`faite par ${who} le ${on}`,unknownPerson:"—",
  newTitle:"Nouvelle demande de stock",editTitle:(no:string)=>`Modifier le brouillon ${no}`,chooseItems:"Choisir des articles",searchItems:"Chercher des articles",add:"Ajouter",added:"Ajouté",
  remove:(name:string)=>`Retirer ${name}`,inStock:(n:number)=>`${n} en stock`,noItem:"Aucun article ne correspond.",addFromList:"Ajoutez des articles depuis la liste.",
  requestCount:(n:number)=>`Demande (${n})`,quantityOf:(name:string)=>`Quantité de ${name}`,
  submitToOffice:"Envoyer au magasin",saveDraft:"Enregistrer le brouillon",reorderOf:(no:string)=>`Copiée de ${no}. Vérifiez les quantités et la date.`,
  needUnit:"Choisissez le service.",needLine:"Ajoutez au moins un article.",needQty:(name:string)=>`Saisissez une quantité entière supérieure à zéro pour ${name}.`,
  needDate:"Choisissez une date à partir d’aujourd’hui.",needReason:"Indiquez le motif de cette demande.",onlyDraft:"Seul un brouillon peut être modifié.",
  editDraft:"Modifier le brouillon",submit:"Envoyer",confirmReceipt:"Confirmer la réception",reorder:"Réapprovisionner",print:"Imprimer",cancelRequest:"Annuler la demande",
  cancelTitle:(no:string)=>`Annuler ${no}`,whyCancel:"Pourquoi est-elle annulée ?",confirmCancel:"Confirmer l’annulation",keep:"Garder la demande",
  receiptTitle:"Confirmer la réception",receiptLead:"Comptez ce qui est arrivé. S’il en manque, donnez le motif.",
  issuedNotReceived:(n:number,unit:string)=>`${n} ${unit} délivrés, pas encore reçus`,receivedOf:(name:string)=>`Quantité reçue de ${name}`,
  shortReason:"Motif de la livraison incomplète",recordReceipt:"Enregistrer la réception",notYetBtn:"Pas encore",
  headTitle:"Décision du chef de service",headLead:"Approuvez pour l’envoyer au magasin, ou refusez-la avec un motif.",
  headApprove:"Approuver",headReject:"Rejeter",
  facts:{neededBy:"Requis pour le",priority:"Priorité",reason:"Motif"},
  lineCols:["Article","Unité","Demandé","Approuvé","Délivré","Reçu"],timeline:"Historique",noHistory:"Rien d’enregistré pour l’instant.",
  requestQueue:"File des demandes",requestQueueSub:"Les demandes approuvées sont prélevées au premier périmé, puis sorties",
  approvalQueue:"Demandes à approuver",approvalQueueSub:"Un demandeur ne peut jamais approuver sa propre demande",
  queueCols:["Demande","Département","Requis pour le","Lignes","État",""],noQueue:"Aucune demande",
  urgent:"Urgent",backOrder:"Reliquat",backOrderQty:(n:number)=>`Reliquat ${n}`,
  rowApprove:"Approuver",rowPick:"Prélever",rowIssue:"Sortie",rowBackOrder:"Reliquat",
  approve:"Approuver",reject:"Rejeter",pickFefo:"Préparer (premier périmé d’abord)",issueToDept:"Servir le service",undoPick:"Annuler la préparation",
  createBackOrder:"Créer le reliquat",requisition:"Bon de demande",pickList:"Liste de prélèvement",issueNote:"Bon de sortie",
  steps:["Transmis","Approuvé","Prélevé","Délivré","Réception confirmée"],
  officeLineCols:["Article","Demandé","Approuvé","Disponible","Lots préparés","Délivré","Reçu"],linesTitle:"Lignes",recordTitle:"Dossier",
  kv:{reason:"Motif",head:"Chef de service",approvedBy:"Approuvée par",approvalNote:"Note",issueNote:"Bon de sortie",issuedBy:"Délivré par",carriedBy:"Transportée par",
   receivedBy:"Reçu par",shortReason:"Livraison incomplète",backOrder:"Reliquat",rejection:"Motif du refus",cancelled:"Motif de l’annulation",
   notRequired:"Non exigé par le paramètre"},
  approveTitle:(no:string)=>`Approuver ${no}`,approveLead:"Modifiez une quantité pour approuver moins que demandé.",
  approveLine:(name:string,asked:number,avail:number|null)=>`${name} (demandé ${asked}${avail===null?"":`, magasin ${avail}`})`,
  lineNote:"Note pour cette ligne (facultatif)",approveNote:"Motif (facultatif, à donner si vous réduisez une quantité)",
  rejectTitle:(no:string)=>`Refuser ${no}`,rejectReason:"Motif (le service le verra)",
  pickTitle:(no:string)=>`Préparer ${no}`,pickLead:"Les lots sont choisis premier périmé, premier sorti. Le stock périmé, en quarantaine ou rappelé n’est jamais proposé. Une ligne incomplète devient un reliquat.",
  pickCols:["Article","Lot","Casier","Expire","Quantité"],noExpiry:"Sans péremption",nothingToPick:"Rien d’utilisable à préparer.",confirmPick:"Confirmer la préparation",
  backOrderLead:"Le reliquat reste sur ce dossier : préparez ce qui est encore dû, puis servez-le.",
  issueTitle:(no:string)=>`Servir ${no}`,issueLead:"Le stock quitte le magasin maintenant. Le service confirme ensuite ce qui est arrivé.",carriedByField:"Transporté par",issueBtn:"Sortie",
  undoTitle:"Annuler la préparation ? Les lots réservés retournent en rayon.",undoConfirm:"Annuler la préparation",close:"Fermer",
  done:{saved:"Brouillon enregistré",sent:"Demande envoyée",cancelled:"Demande annulée",received:"Réception confirmée",approved:"Approuvé",rejected:"Rejeté",picked:"Prélevé",
   undone:"Préparation annulée",issued:"Délivré",head:"Décision enregistrée"},
  printTitle:"Demande de stock",pickTitlePrint:"Liste de prélèvement",issueTitlePrint:"Bon de sortie",printBack:"Retour",printNow:"Imprimer",
  printFacts:{no:"Numéro",unit:"Service",by:"Demandé par",date:"Date",needed:"Requis pour le",priority:"Priorité",status:"Statut",reason:"Motif",issueRef:"Bon de sortie",carried:"Transporté par"},
  printCols:["Code","Article","Unité","Demandé","Délivré","Reçu"],pickPrintCols:["Code","Article","Lot","Casier","Expire","Quantité"],
  signs:["Demandeur","Magasinier","Reçu par"],
 },
};
/** The department's printed request, as drawn: every label in French and English on the same sheet, whatever the screen's language. */
export const REQUEST_SHEET={title:"Demande de stock / Stock request",reason:"Motif / Reason",
 facts:{no:"N° / Number",unit:"Service / Department",by:"Demandeur / Requested by",date:"Date",needed:"Pour le / Needed by",priority:"Priorité / Priority",status:"Statut / Status"},
 cols:["Code","Article / Item","Unité / Unit","Demandé / Asked","Servi / Issued","Reçu / Received"],
 signs:["Demandeur / Requester","Magasinier / Storekeeper","Réceptionnaire / Received by"]} as const;
export type Text=(typeof TEXT)["en"];
export const text=(lang:Lang):Text=>TEXT[lang];
