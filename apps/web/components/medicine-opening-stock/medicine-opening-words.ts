/**
 * Opening stock of medicines from Excel: every word of the pharmacy's page in English and French, and the sentence of each answer the service can
 * give (pharmacy-core MedicineOpeningService, MedicineOpeningFile). No React here, so the words can be checked on their own. What is the same as on
 * the general stores' page (reading a file in the browser, the states, the search) comes from that page's words.
 */
import type {Bi,Lang} from "../stores/opening-stock/opening-stock-words";
import {FILE_ERRORS as STORE_FILE_ERRORS,pick} from "../stores/opening-stock/opening-stock-words";
import {JOB_WORDS} from "../../lib/facility-configuration/job-words";

export const MEDICINES_LIST_PAGE="/workforce/clinical-content/formulary-editor";
/** What is wrong with one line of the file. */
export const LINE_ERRORS:Record<string,Bi>={
 code_missing:["The medicine code is missing","Le code du médicament manque"],
 code_invalid:["The medicine code may hold only capital letters, figures and . _ - (no spaces)","Le code du médicament ne peut contenir que des majuscules, des chiffres et . _ - (sans espace)"],
 medicine_not_on_list:["This medicine is not on the approved medicines list. Add it to the medicines list first, then upload the file again","Ce médicament ne figure pas sur la liste approuvée. Ajoutez-le d’abord à la liste des médicaments, puis envoyez de nouveau le fichier"],
 medicine_code_ambiguous:["This code names more than one medicine of the list. Download the template again: it carries the right code for each","Ce code désigne plusieurs médicaments de la liste. Téléchargez de nouveau le modèle : il porte le bon code pour chacun"],
 unit_missing:["The unit is missing","L’unité manque"],
 unit_invalid:["The unit may hold only letters, figures and . _ - (no spaces), 20 characters at most","L’unité ne peut contenir que des lettres, des chiffres et . _ - (sans espace), 20 caractères au plus"],
 batch_missing:["The batch number is missing","Le numéro de lot manque"],
 batch_too_long:["The batch number is longer than 60 characters","Le numéro de lot dépasse 60 caractères"],
 expiry_missing:["The expiry date is missing","La date de péremption manque"],
 expiry_not_a_date:["The expiry date is not a date. Write it as DD/MM/YYYY","La date de péremption n’est pas une date. Écrivez-la au format JJ/MM/AAAA"],
 batch_expired:["This batch has expired, or expires today","Ce lot est périmé, ou expire aujourd’hui"],
 quantity_missing:["The quantity is missing","La quantité manque"],
 quantity_invalid:["The quantity must be a number above zero, with at most 4 decimals","La quantité doit être un nombre supérieur à zéro, avec 4 décimales au plus"],
 cost_invalid:["The unit cost is not an amount that can be read. Write figures only, without a thousands separator","Le coût unitaire n’est pas un montant lisible. Écrivez uniquement des chiffres, sans séparateur de milliers"],
 location_missing:["The location is missing","L’emplacement manque"],
 location_invalid:["The location may hold only capital letters, figures and . _ - (no spaces), 40 characters at most","L’emplacement ne peut contenir que des majuscules, des chiffres et . _ - (sans espace), 40 caractères au plus"],
 note_too_long:["The note is longer than 300 characters","La remarque dépasse 300 caractères"],
 batch_exists_other_expiry:["The pharmacy already holds this batch with another expiry date","La pharmacie détient déjà ce lot avec une autre date de péremption"],
 batch_exists_other_unit:["The pharmacy already holds this batch in another unit","La pharmacie détient déjà ce lot dans une autre unité"],
 loaded_before:["This batch was already loaded at this location by an earlier file. Remove the line: applied again, its quantity would count twice","Ce lot a déjà été chargé à cet emplacement par un fichier précédent. Retirez la ligne : appliquée de nouveau, sa quantité compterait deux fois"],
 batch_not_in_use:["The pharmacy holds this batch in quarantine or under recall. Nothing is added to it","La pharmacie détient ce lot en quarantaine ou sous rappel. Rien n’y est ajouté"],
 batch_differs_in_file:["The same batch has another expiry date or unit on another line","Le même lot a une autre date de péremption ou une autre unité sur une autre ligne"],
 duplicate_line:["The same medicine, batch and location is on another line. Add the quantities into one line","Le même médicament, lot et emplacement figure sur une autre ligne. Réunissez les quantités sur une seule ligne"],
};
/** Why the whole file, or the step, was refused. The refusals about the file itself are worded as on the stores' page. */
export const FILE_ERRORS:Record<string,Bi>={
 ...Object.fromEntries(["opening_file_type_refused","opening_file_macros_refused","opening_file_unreadable","opening_file_too_large","payload_too_large","opening_file_too_many_rows",
  "opening_file_headings_missing","opening_file_has_errors","idempotency_collision","not_found","file_not_read"].map(code=>[code,STORE_FILE_ERRORS[code]])),
 opening_file_empty:["No line of the file is filled in. Type the batch, expiry date, quantity and location on the line of each medicine you hold.","Aucune ligne du fichier n’est remplie. Saisissez le lot, la date de péremption, la quantité et l’emplacement sur la ligne de chaque médicament que vous avez."],
 medicines_list_unavailable:["The hospital’s medicines list could not be read, so no line can be matched. Nothing was changed: try again in a moment.","La liste des médicaments de l’hôpital n’a pas pu être lue ; aucune ligne ne peut donc être rapprochée. Rien n’a été modifié : réessayez dans un instant."],
 opening_reason_not_configured:["The pharmacy’s list of reasons for a receipt does not name Opening stock. Add it in the pharmacy settings (reasons for stock movements, receipt), then send the file in.","La liste des motifs de réception de la pharmacie ne contient pas Stock d’ouverture. Ajoutez-le dans les réglages de la pharmacie (motifs des mouvements de stock, réception), puis envoyez le fichier."],
 opening_stock_changed_since_check:["The pharmacy’s stock changed since this file was checked: a batch of the file was registered by hand, or put in quarantine or under recall. Refuse this file and upload a corrected one.","Le stock de la pharmacie a changé depuis la vérification de ce fichier : un lot du fichier a été enregistré à la main, ou mis en quarantaine ou sous rappel. Refusez ce fichier et envoyez-en un corrigé."],
 opening_stock_loaded_before:["Another file already loaded some of these batches at the same location. Refuse this file and upload one with the remaining lines.","Un autre fichier a déjà chargé certains de ces lots au même emplacement. Refusez ce fichier et envoyez-en un avec les lignes restantes."],
 approver_must_be_independent:["At this hospital another person applies the file you sent in.","Dans cet hôpital, une autre personne applique le fichier que vous avez envoyé."],
 controlled_needs_two_people:["This file holds a controlled medicine: a second person always applies it, and is written in the controlled medicines register.","Ce fichier contient un médicament contrôlé : une seconde personne l’applique toujours, et elle est inscrite au registre des médicaments contrôlés."],
 permission_denied:["Your job may not do this step.","Votre poste ne permet pas cette étape."],
 refusal_reason_required:["Write the reason for refusing, in at least 5 characters.","Écrivez le motif du refus, en 5 caractères au moins."],
 invalid_transition:["This file was already applied or refused. The list was reloaded.","Ce fichier a déjà été appliqué ou refusé. La liste a été rechargée."],
 list_too_long:["This file is too long to be shown whole. Open its lines page by page.","Ce fichier est trop long pour être affiché en entier. Ouvrez ses lignes page par page."],
 facility_zone_not_configured:["The hospital’s time zone is not set, so “today” is not known and no expiry date can be checked. An administrator sets it in the hospital settings.","Le fuseau horaire de l’hôpital n’est pas réglé ; « aujourd’hui » n’est donc pas connu et aucune date de péremption ne peut être vérifiée. Un administrateur le règle dans les réglages de l’hôpital."],
 module_not_authorized:["The pharmacy is not switched on at this hospital.","La pharmacie n’est pas activée dans cet hôpital."],
 offline:["This computer is not connected. Nothing was sent.","Cet ordinateur n’est pas connecté. Rien n’a été envoyé."],
 pharmacy_unavailable:["The pharmacy service did not answer. Nothing was lost: try again.","Le service de la pharmacie n’a pas répondu. Rien n’est perdu : réessayez."],
 pharmacy_answer_lost:["The answer was lost on the way. Reload the list to see whether the file was taken, then try again.","La réponse s’est perdue en route. Rechargez la liste pour voir si le fichier a été pris, puis réessayez."],
};
/** The leader jobs a hospital may pick (setting m13.openingStock.approvers). */
export const JOBS:Record<string,Bi>={
 UPLOADER:["the person who sent it","la personne qui l’a envoyé"],
 HEAD_PHARMACIST:["the head pharmacist","le pharmacien responsable"],
 PHARMACIST:["a pharmacist who approves stock","un pharmacien qui approuve le stock"],
 HOSPITAL_DIRECTOR:["the hospital director","le directeur de l’hôpital"],
 ADMINISTRATOR:["the administrator","l’administrateur"],
};
export const ACTIONS:Record<string,Bi>={NEW_BATCH:["New batch","Nouveau lot"],ADD_TO_BATCH:["Adds to a batch","Ajoute à un lot"]};
const number=(n:number,l:Lang)=>new Intl.NumberFormat(l==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:4}).format(n);
export const figure=number;
const many=(n:number,l:Lang,one:string,more:string)=>number(n,l)+" "+(n===1?one:more);
export type Totals={rows:number;medicines:number;newBatches:number;controlled:number;quantity:number;value:string;unvalued:number;notFilled:number};
export const WORDS={
 en:{title:"Opening stock of medicines from Excel",sub:"Download the template: it lists the hospital’s approved medicines. Type the batch, expiry date, quantity, cost and location of what you hold, and upload it. Nothing enters the pharmacy’s stock until the file is checked and applied",
  download:"Download template",upload:"Upload filled file",choose:"Choose the filled file (.xlsx or .csv)",
  checking:"Checking the file. Nothing is written…",reading:"Reading the files…",unread:"The opening stock files could not be read. This does not mean there are none.",
  checkTitle:"Check of",clean:"No line has an error.",
  hasErrors:(n:number)=>n===1?"1 line has an error. Correct it in Excel and upload the file again.":number(n,"en")+" lines have an error. Correct them in Excel and upload the file again.",
  summary:(c:Totals)=>[many(c.rows,"en","filled line","filled lines"),many(c.medicines,"en","medicine","medicines"),many(c.newBatches,"en","new batch","new batches"),
   ...(c.controlled?[many(c.controlled,"en","line of a controlled medicine","lines of controlled medicines")]:[]),"total quantity "+number(c.quantity,"en"),...(c.value?["total cost "+c.value]:[]),
   ...(c.unvalued?[many(c.unvalued,"en","line without a cost","lines without a cost")]:[]),...(c.notFilled?[many(c.notFilled,"en","medicine left empty, not loaded","medicines left empty, not loaded")]:[])].join(" · "),
  firstShown:(shown:number,all:number)=>"The first "+number(shown,"en")+" of "+number(all,"en")+" lines are shown, those with an error first. The totals cover the whole file.",
  loadedBefore:(n:number)=>many(n,"en","line was already loaded by an earlier file: its quantity is added again.","lines were already loaded by an earlier file: their quantities are added again."),
  already:(state:string)=>state==="APPLIED"?"This same file was already applied. It cannot be applied twice.":"This same file was already sent in and waits for approval.",
  addFirst:"A medicine that is not on the approved list is never created from a file.",openList:"Open the medicines list",
  apply:"Apply to the pharmacy’s stock",send:"Send for approval",cancel:"Cancel",
  whoApplies:(jobs:string)=>"Another person applies it: "+jobs+".",controlledSecond:"The file holds a controlled medicine: a second person always applies it, and is written in the controlled medicines register with you.",
  oneMay:"It is applied as soon as you confirm.",
  applied:(ref:string)=>"Applied. The stock is in the pharmacy under the reference "+ref+".",sent:(jobs:string)=>"Sent in. It waits for "+jobs+".",
  refusedDone:"Refused. Nothing entered the pharmacy’s stock.",
  search:"Search these lines",of:(a:number,b:number)=>number(a,"en")+" of "+number(b,"en"),noMatch:"No line matches",
  cols:["Line","Result","Code","Medicine","Unit","Batch","Expiry","Quantity","Location","Cost"],error:"Error",controlled:"Controlled",previous:"Previous",next:"Next",page:(a:number,b:number)=>"Page "+a+" of "+b,
  pastTitle:"Files sent in",none:"No opening stock file has been sent in yet",
  pastCols:["Reference","File","State","Sent in by","Decided by","Lines","Quantity","Cost",""],
  as:(job:string)=>"as "+job,lines:"Lines",hideLines:"Hide lines",applyRow:"Apply",refuseRow:"Refuse",withdrawRow:"Withdraw",print:"Print",
  confirmApply:(ref:string,rows:number)=>"Apply "+ref+" to the pharmacy’s stock: "+many(rows,"en","line","lines")+"? Each line becomes an approved receipt in the stock register under your name. It is corrected afterwards only by a stock correction.",
  confirmRefuse:(ref:string)=>"Refuse "+ref+"? Nothing of it enters the pharmacy’s stock.",confirmWithdraw:(ref:string)=>"Withdraw "+ref+"? Nothing of it enters the pharmacy’s stock, and you can send a corrected file.",
  reason:"Reason for refusing",reasonOwn:"Reason (optional)",yesApply:"Apply to the pharmacy’s stock",yesRefuse:"Refuse this file",yesWithdraw:"Withdraw this file",someone:"Staff member",
  linesOf:"Lines of",lineCols:["Line","Result","Code","Medicine","Unit","Batch","Expiry","Quantity","Location","Unit cost","Cost"],
  noRight:"Your job may read these files but not upload one.",desktop:"This page is made for a computer screen.",
  printTitle:"Opening stock of medicines",printSub:(ref:string,file:string)=>ref+" · "+file,sentBy:"Sent in by",appliedBy:"Applied by",yes:"Yes",
  printCols:["Line","Code","Medicine","Unit","Batch","Expiry","Quantity","Location","Unit cost","Cost","Controlled"],printFailed:"The list could not be read for printing.",close:"Close",printNow:"Print this list"},
 fr:{title:"Stock d’ouverture des médicaments depuis Excel",sub:"Téléchargez le modèle : il liste les médicaments approuvés de l’hôpital. Saisissez le lot, la date de péremption, la quantité, le coût et l’emplacement de ce que vous avez, puis envoyez-le. Rien n’entre dans le stock de la pharmacie tant que le fichier n’est pas vérifié et appliqué",
  download:"Télécharger le modèle",upload:"Envoyer le fichier rempli",choose:"Choisir le fichier rempli (.xlsx ou .csv)",
  checking:"Vérification du fichier. Rien n’est enregistré…",reading:"Lecture des fichiers…",unread:"Les fichiers de stock d’ouverture n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",
  checkTitle:"Vérification de",clean:"Aucune ligne n’est en erreur.",
  hasErrors:(n:number)=>n===1?"1 ligne est en erreur. Corrigez-la dans Excel et envoyez de nouveau le fichier.":number(n,"fr")+" lignes sont en erreur. Corrigez-les dans Excel et envoyez de nouveau le fichier.",
  summary:(c:Totals)=>[many(c.rows,"fr","ligne remplie","lignes remplies"),many(c.medicines,"fr","médicament","médicaments"),many(c.newBatches,"fr","nouveau lot","nouveaux lots"),
   ...(c.controlled?[many(c.controlled,"fr","ligne de médicament contrôlé","lignes de médicaments contrôlés")]:[]),"quantité totale "+number(c.quantity,"fr"),...(c.value?["coût total "+c.value]:[]),
   ...(c.unvalued?[many(c.unvalued,"fr","ligne sans coût","lignes sans coût")]:[]),...(c.notFilled?[many(c.notFilled,"fr","médicament laissé vide, non chargé","médicaments laissés vides, non chargés")]:[])].join(" · "),
  firstShown:(shown:number,all:number)=>"Les "+number(shown,"fr")+" premières lignes sur "+number(all,"fr")+" sont affichées, celles en erreur d’abord. Les totaux couvrent tout le fichier.",
  loadedBefore:(n:number)=>many(n,"fr","ligne a déjà été chargée par un fichier précédent : sa quantité est ajoutée une deuxième fois.","lignes ont déjà été chargées par un fichier précédent : leurs quantités sont ajoutées une deuxième fois."),
  already:(state:string)=>state==="APPLIED"?"Ce même fichier a déjà été appliqué. Il ne peut pas l’être deux fois.":"Ce même fichier a déjà été envoyé et attend son approbation.",
  addFirst:"Un médicament absent de la liste approuvée n’est jamais créé à partir d’un fichier.",openList:"Ouvrir la liste des médicaments",
  apply:"Appliquer au stock de la pharmacie",send:"Envoyer pour approbation",cancel:"Annuler",
  whoApplies:(jobs:string)=>"Une autre personne l’applique : "+jobs+".",controlledSecond:"Le fichier contient un médicament contrôlé : une seconde personne l’applique toujours, et elle est inscrite avec vous au registre des médicaments contrôlés.",
  oneMay:"Il est appliqué dès que vous confirmez.",
  applied:(ref:string)=>"Appliqué. Le stock est à la pharmacie sous la référence "+ref+".",sent:(jobs:string)=>"Envoyé. Il attend "+jobs+".",
  refusedDone:"Refusé. Rien n’est entré dans le stock de la pharmacie.",
  search:"Rechercher dans ces lignes",of:(a:number,b:number)=>number(a,"fr")+" sur "+number(b,"fr"),noMatch:"Aucune ligne ne correspond",
  cols:["Ligne","Résultat","Code","Médicament","Unité","Lot","Péremption","Quantité","Emplacement","Coût"],error:"Erreur",controlled:"Contrôlé",previous:"Précédent",next:"Suivant",page:(a:number,b:number)=>"Page "+a+" sur "+b,
  pastTitle:"Fichiers envoyés",none:"Aucun fichier de stock d’ouverture n’a encore été envoyé",
  pastCols:["Référence","Fichier","État","Envoyé par","Décidé par","Lignes","Quantité","Coût",""],
  as:(job:string)=>"en tant que "+job,lines:"Lignes",hideLines:"Masquer les lignes",applyRow:"Appliquer",refuseRow:"Refuser",withdrawRow:"Retirer",print:"Imprimer",
  confirmApply:(ref:string,rows:number)=>"Appliquer "+ref+" au stock de la pharmacie : "+many(rows,"fr","ligne","lignes")+" ? Chaque ligne devient une réception approuvée au registre de stock, sous votre nom. Elle n’est corrigée ensuite que par une correction de stock.",
  confirmRefuse:(ref:string)=>"Refuser "+ref+" ? Rien n’en entre dans le stock de la pharmacie.",confirmWithdraw:(ref:string)=>"Retirer "+ref+" ? Rien n’en entre dans le stock de la pharmacie, et vous pouvez envoyer un fichier corrigé.",
  reason:"Motif du refus",reasonOwn:"Motif (facultatif)",yesApply:"Appliquer au stock de la pharmacie",yesRefuse:"Refuser ce fichier",yesWithdraw:"Retirer ce fichier",someone:"Membre du personnel",
  linesOf:"Lignes de",lineCols:["Ligne","Résultat","Code","Médicament","Unité","Lot","Péremption","Quantité","Emplacement","Coût unitaire","Coût"],
  noRight:"Votre poste peut lire ces fichiers mais pas en envoyer.",desktop:"Cette page est faite pour un écran d’ordinateur.",
  printTitle:"Stock d’ouverture des médicaments",printSub:(ref:string,file:string)=>ref+" · "+file,sentBy:"Envoyé par",appliedBy:"Appliqué par",yes:"Oui",
  printCols:["Ligne","Code","Médicament","Unité","Lot","Péremption","Quantité","Emplacement","Coût unitaire","Coût","Contrôlé"],printFailed:"La liste n’a pas pu être lue pour l’impression.",close:"Fermer",printNow:"Imprimer cette liste"},
};
/** The sentence of a refusal: the page's own words; an answer this page does not know yet is shown as the service named it, never hidden. */
export function fileError(code:string,l:Lang):string{const b=FILE_ERRORS[code];return b?pick(b,l):code;}
/** The sentences of the errors of one line. */
export function lineErrors(codes:unknown,l:Lang):string[]{return Array.isArray(codes)?codes.map(c=>{const b=LINE_ERRORS[String(c)];return b?pick(b,l):String(c);}):[];}
/** "the head pharmacist or the hospital director". */
export function jobsText(jobs:unknown,l:Lang):string{
 const names=(Array.isArray(jobs)?jobs:[]).map(j=>JOBS[String(j)]??JOB_WORDS[String(j)]).filter(Boolean).map(b=>pick(b,l));
 if(names.length<2)return names[0]??"";
 return names.slice(0,-1).join(", ")+(l==="fr"?" ou ":" or ")+names[names.length-1];
}
