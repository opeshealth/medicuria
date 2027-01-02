/**
 * Opening stock from Excel: every word of the page in English and French, the sentence of each answer the service can give
 * (OpeningStockService, OpeningStockFile), and the small pure steps of the page. No React here, so the words can be checked on their own.
 */
export type Lang="en"|"fr";
export type Bi=[string,string];
export const pick=(b:Bi,l:Lang)=>b[l==="fr"?1:0];

/** What is wrong with one line of the file. */
export const LINE_ERRORS:Record<string,Bi>={
 missing_item_code:["The item code is missing","Le code de l’article manque"],
 invalid_item_code:["The item code may hold only letters, figures and . _ : / - (no spaces)","Le code de l’article ne peut contenir que des lettres, des chiffres et . _ : / - (sans espace)"],
 missing_item_name:["The item name is missing","Le nom de l’article manque"],
 name_too_long:["The name is longer than 240 characters","Le nom dépasse 240 caractères"],
 missing_category:["The category is missing","La catégorie manque"],
 unknown_category:["This category is not in the list of the sheet “Allowed values”","Cette catégorie ne figure pas dans la liste de la feuille « Valeurs autorisées »"],
 medicine_belongs_to_pharmacy:["Medicines are loaded on the pharmacy’s page. Remove this line","Les médicaments sont chargés sur la page de la pharmacie. Retirez cette ligne"],
 category_differs_from_item:["The item already exists with another category","L’article existe déjà avec une autre catégorie"],
 missing_unit:["The unit is missing","L’unité manque"],
 unit_too_long:["The unit is longer than 40 characters","L’unité dépasse 40 caractères"],
 unit_differs_from_item:["The item already exists with another unit","L’article existe déjà avec une autre unité"],
 invalid_pack_size:["The pack size must be a number above zero","La taille du conditionnement doit être un nombre supérieur à zéro"],
 missing_location:["The store location is missing","L’emplacement manque"],
 invalid_location:["The location may hold only letters, figures and . _ : / - (no spaces)","L’emplacement ne peut contenir que des lettres, des chiffres et . _ : / - (sans espace)"],
 unknown_location:["The stores do not know this location. Add it in “Stores and bins” first","Le magasin ne connaît pas cet emplacement. Ajoutez-le d’abord dans « Magasins et rayons »"],
 location_retired:["This location is no longer in use","Cet emplacement n’est plus utilisé"],
 item_retired:["This item is no longer in use","Cet article n’est plus utilisé"],
 invalid_batch:["The batch number may hold only letters, figures and . _ : / - (no spaces)","Le numéro de lot ne peut contenir que des lettres, des chiffres et . _ : / - (sans espace)"],
 batch_recalled:["This batch is under recall","Ce lot fait l’objet d’un rappel"],
 invalid_expiry_date:["The expiry date is not a date. Write it as DD/MM/YYYY","La date de péremption n’est pas une date. Écrivez-la au format JJ/MM/AAAA"],
 batch_expired:["This batch has already expired","Ce lot est déjà périmé"],
 expiry_differs_from_batch:["The stores already hold this batch with another expiry date","Le magasin détient déjà ce lot avec une autre date de péremption"],
 expiry_differs_in_file:["The same batch has another expiry date on another line","Le même lot a une autre date de péremption sur une autre ligne"],
 missing_quantity:["The quantity is missing","La quantité manque"],
 invalid_quantity:["The quantity must be a whole number above zero","La quantité doit être un nombre entier supérieur à zéro"],
 quantity_too_large:["The quantity is above 1,000,000. Split the line","La quantité dépasse 1 000 000. Répartissez la ligne"],
 invalid_unit_cost:["The unit cost is not an amount that can be read. Write figures only, without a thousands separator","Le coût unitaire n’est pas un montant lisible. Écrivez uniquement des chiffres, sans séparateur de milliers"],
 invalid_level:["Reorder level, minimum and maximum must be whole numbers","Le seuil de commande, le minimum et le maximum doivent être des nombres entiers"],
 level_order:["The minimum must not be above the reorder level, and the maximum not below it","Le minimum ne doit pas dépasser le seuil de commande, ni le maximum lui être inférieur"],
 invalid_controlled:["Write yes or no in the controlled column","Écrivez oui ou non dans la colonne « contrôlé »"],
 note_too_long:["The note is longer than 500 characters","La remarque dépasse 500 caractères"],
 duplicate_line:["The same item, batch and location is on another line. Add the quantities into one line","Le même article, lot et emplacement figure sur une autre ligne. Réunissez les quantités sur une seule ligne"],
 already_loaded:["An earlier file already loaded this item, batch and location. Remove this line; correct the figure by a count or an adjustment","Un fichier précédent a déjà chargé cet article, ce lot et cet emplacement. Retirez cette ligne ; corrigez le chiffre par un comptage ou un ajustement"],
 item_differs_in_file:["The same new item has another category or unit on another line","Le même nouvel article a une autre catégorie ou une autre unité sur une autre ligne"],
};
/** Why the whole file, or the step, was refused. */
export const FILE_ERRORS:Record<string,Bi>={
 opening_file_empty:["The file holds no stock line. Fill it from the third line of the sheet “Opening stock”.","Le fichier ne contient aucune ligne de stock. Remplissez-le à partir de la troisième ligne de la feuille « Stock d’ouverture »."],
 opening_file_type_refused:["Only the template saved as Excel workbook (.xlsx) or as CSV is accepted. Old .xls files and password-protected files are refused.","Seul le modèle enregistré comme classeur Excel (.xlsx) ou en CSV est accepté. Les anciens fichiers .xls et les fichiers protégés par mot de passe sont refusés."],
 opening_file_macros_refused:["Files with macros are refused. Save the file as “Excel workbook (.xlsx)”.","Les fichiers contenant des macros sont refusés. Enregistrez le fichier comme « Classeur Excel (.xlsx) »."],
 opening_file_unreadable:["The file could not be read. Download the template again and copy your lines into it.","Le fichier n’a pas pu être lu. Téléchargez de nouveau le modèle et copiez-y vos lignes."],
 opening_file_too_large:["The file is larger than this hospital allows. Split it into several files.","Le fichier dépasse la taille autorisée par cet hôpital. Répartissez-le sur plusieurs fichiers."],
 payload_too_large:["The file is larger than this hospital allows. Split it into several files.","Le fichier dépasse la taille autorisée par cet hôpital. Répartissez-le sur plusieurs fichiers."],
 opening_file_too_many_rows:["The file holds more lines than this hospital allows in one file. Split it into several files.","Le fichier contient plus de lignes que cet hôpital n’en autorise par fichier. Répartissez-le sur plusieurs fichiers."],
 opening_file_headings_missing:["The headings of the template are missing. Keep the first two lines of the template as they are.","Les en-têtes du modèle manquent. Gardez les deux premières lignes du modèle telles quelles."],
 opening_file_has_errors:["The file still holds lines with an error. Correct them and upload it again.","Le fichier contient encore des lignes en erreur. Corrigez-les et envoyez-le de nouveau."],
 opening_stock_already_decided:["This file was already applied or refused. The list was reloaded.","Ce fichier a déjà été appliqué ou refusé. La liste a été rechargée."],
 opening_stock_no_longer_valid:["The stores changed since this file was checked: an item was created or taken out of use, or an earlier file loaded one of its lines, or a batch expired or was recalled. Refuse this file and upload a corrected one.","Le magasin a changé depuis la vérification de ce fichier : un article a été créé ou retiré, ou un fichier précédent a chargé une de ses lignes, ou un lot a expiré ou a été rappelé. Refusez ce fichier et envoyez-en un corrigé."],
 opening_stock_currency_unknown:["The currency set for opening stock files is not a known currency. An administrator corrects it in the stores settings.","La devise réglée pour les fichiers de stock d’ouverture n’est pas une devise connue. Un administrateur la corrige dans les réglages du magasin."],
 opening_evidence_required:["The file could not be applied. Nothing was changed.","Le fichier n’a pas pu être appliqué. Rien n’a été modifié."],
 self_approval_denied:["At this hospital another person applies the file you sent in.","Dans cet hôpital, une autre personne applique le fichier que vous avez envoyé."],
 capability_denied:["Your job may not do this step.","Votre poste ne permet pas cette étape."],
 short_reason_required:["Write the reason for refusing, in at least 5 characters.","Écrivez le motif du refus, en 5 caractères au moins."],
 concurrent_conflict:["Somebody changed the stores at the same moment. Nothing was changed. Try again.","Quelqu’un a modifié le magasin au même moment. Rien n’a été modifié. Réessayez."],
 stale_stock_balance:["The stock changed at the same moment. Nothing was changed. Try again.","Le stock a changé au même moment. Rien n’a été modifié. Réessayez."],
 stock_count_frozen:["Stock is frozen for a count. Apply the file when the count has ended.","Le stock est gelé pour un inventaire. Appliquez le fichier à la fin de l’inventaire."],
 idempotency_collision:["This step was already sent with another file. Choose the file again.","Cette étape a déjà été envoyée avec un autre fichier. Choisissez de nouveau le fichier."],
 not_found:["This file is no longer in the list. The list was reloaded.","Ce fichier ne figure plus dans la liste. La liste a été rechargée."],
 file_not_read:["The file could not be read from this computer. Choose it again.","Le fichier n’a pas pu être lu sur cet ordinateur. Choisissez-le de nouveau."],
 operations_unavailable:["The service did not answer. Nothing was lost: try again.","Le service n’a pas répondu. Rien n’est perdu : réessayez."],
 operations_answer_lost:["The answer was lost on the way. Reload the list to see whether the file was taken, then try again.","La réponse s’est perdue en route. Rechargez la liste pour voir si le fichier a été pris, puis réessayez."],
};
/** The leader jobs a hospital may pick (setting opening_stock_approvers). */
export const JOBS:Record<string,Bi>={
 UPLOADER:["the person who sent it","la personne qui l’a envoyé"],
 STORES_MANAGER:["the head of the stores","le responsable du magasin"],
 FINANCE_MANAGER:["the finance manager","le responsable financier"],
 HOSPITAL_DIRECTOR:["the hospital director","le directeur de l’hôpital"],
 ADMINISTRATOR:["the administrator","l’administrateur"],
};
/** Where a line refused as a medicine is loaded instead: the pharmacy's own opening stock page. */
export const PHARMACY_OPENING_PAGE="/workforce/pharmacy/opening-stock";
export const PHARMACY_LINK:Bi=["Open the pharmacy’s opening stock page","Ouvrir la page de stock d’ouverture de la pharmacie"];
export const STATES:Record<string,Bi>={WAITING:["Waiting for approval","En attente d’approbation"],APPLIED:["Applied","Appliqué"],REFUSED:["Refused","Refusé"]};
export const ACTIONS:Record<string,Bi>={CREATE_ITEM:["New item","Nouvel article"],ADD_STOCK:["Adds stock","Ajoute du stock"]};

const number=(n:number,l:Lang)=>new Intl.NumberFormat(l==="fr"?"fr-FR":"en-GB").format(n);
export const WORDS={
 en:{title:"Opening stock from Excel",sub:"Download the template, write one line for each item, batch and location, and upload it. Nothing enters the stores until the file is checked and applied",
  download:"Download template",upload:"Upload filled file",choose:"Choose the filled file (.xlsx or .csv)",
  checking:"Checking the file. Nothing is written…",reading:"Reading the files…",unread:"The opening stock files could not be read. This does not mean there are none.",
  checkTitle:"Check of",clean:"No line has an error.",
  hasErrors:(n:number)=>n===1?"1 line has an error. Correct it in Excel and upload the file again.":number(n,"en")+" lines have an error. Correct them in Excel and upload the file again.",
  summary:(c:{rows:number;create:number;add:number;batches:number;quantity:number;value:string;unvalued:number})=>
   [number(c.rows,"en")+(c.rows===1?" line":" lines"),number(c.create,"en")+(c.create===1?" new item":" new items"),number(c.add,"en")+(c.add===1?" existing item":" existing items"),
    number(c.batches,"en")+(c.batches===1?" batch":" batches"),"total quantity "+number(c.quantity,"en"),"total value "+c.value,...(c.unvalued?[number(c.unvalued,"en")+(c.unvalued===1?" line without a cost":" lines without a cost")]:[])].join(" · "),
  firstShown:(shown:number,all:number)=>"The first "+number(shown,"en")+" of "+number(all,"en")+" lines are shown, those with an error first. The totals cover the whole file.",
  already:(state:string)=>state==="APPLIED"?"This same file was already applied. It cannot be applied twice.":"This same file was already sent in and waits for approval.",
  loadedBefore:(n:number)=>n===1?"1 line was already loaded by an earlier file (same item, batch and location). Applying this file adds its quantity again.":number(n,"en")+" lines were already loaded by an earlier file (same item, batch and location). Applying this file adds their quantities again.",
  loadedMark:"Loaded before",
  apply:"Apply to the stores",send:"Send for approval",cancel:"Cancel",
  whoApplies:(jobs:string)=>"Another person applies it: "+jobs+".",oneMay:"It is applied as soon as you confirm.",
  applied:(ref:string)=>"Applied. The stock is in the stores under the reference "+ref+".",sent:(jobs:string)=>"Sent in. It waits for "+jobs+".",
  refusedDone:"Refused. Nothing entered the stores.",
  search:"Search these lines",of:(a:number,b:number)=>number(a,"en")+" of "+number(b,"en"),noMatch:"No line matches",
  cols:["Line","Result","Code","Item","Location","Batch","Expiry","Quantity","Value"],error:"Error",previous:"Previous",next:"Next",page:(a:number,b:number)=>"Page "+a+" of "+b,
  pastTitle:"Files sent in",none:"No opening stock file has been sent in yet",
  pastCols:["Reference","File","State","Sent in by","Decided by","Lines","Quantity","Value",""],
  as:(job:string)=>"as "+job,lines:"Lines",hideLines:"Hide lines",applyRow:"Apply",refuseRow:"Refuse",withdrawRow:"Withdraw",print:"Print",
  confirmApply:(ref:string,rows:number,value:string)=>"Apply "+ref+" to the stores: "+number(rows,"en")+(rows===1?" line":" lines")+", value "+value+"? The quantities enter the stock ledger. They are corrected afterwards only by a stock adjustment.",
  confirmRefuse:(ref:string)=>"Refuse "+ref+"? Nothing of it enters the stores.",confirmWithdraw:(ref:string)=>"Withdraw "+ref+"? Nothing of it enters the stores, and you can send a corrected file.",
  reason:"Reason for refusing",reasonOwn:"Reason (optional)",yesApply:"Apply to the stores",yesRefuse:"Refuse this file",yesWithdraw:"Withdraw this file",someone:"Staff member",
  linesOf:"Lines of",lineCols:["Line","Result","Code","Item","Category","Unit","Location","Batch","Expiry","Quantity","Unit cost","Value"],
  noRight:"Your job may read these files but not upload one.",desktop:"This page is made for a computer screen."},
 fr:{title:"Stock d’ouverture depuis Excel",sub:"Téléchargez le modèle, écrivez une ligne par article, lot et emplacement, puis envoyez-le. Rien n’entre au magasin tant que le fichier n’est pas vérifié et appliqué",
  download:"Télécharger le modèle",upload:"Envoyer le fichier rempli",choose:"Choisir le fichier rempli (.xlsx ou .csv)",
  checking:"Vérification du fichier. Rien n’est enregistré…",reading:"Lecture des fichiers…",unread:"Les fichiers de stock d’ouverture n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",
  checkTitle:"Vérification de",clean:"Aucune ligne n’est en erreur.",
  hasErrors:(n:number)=>n===1?"1 ligne est en erreur. Corrigez-la dans Excel et envoyez de nouveau le fichier.":number(n,"fr")+" lignes sont en erreur. Corrigez-les dans Excel et envoyez de nouveau le fichier.",
  summary:(c:{rows:number;create:number;add:number;batches:number;quantity:number;value:string;unvalued:number})=>
   [number(c.rows,"fr")+(c.rows===1?" ligne":" lignes"),number(c.create,"fr")+(c.create===1?" nouvel article":" nouveaux articles"),number(c.add,"fr")+(c.add===1?" article existant":" articles existants"),
    number(c.batches,"fr")+(c.batches===1?" lot":" lots"),"quantité totale "+number(c.quantity,"fr"),"valeur totale "+c.value,...(c.unvalued?[number(c.unvalued,"fr")+(c.unvalued===1?" ligne sans coût":" lignes sans coût")]:[])].join(" · "),
  firstShown:(shown:number,all:number)=>"Les "+number(shown,"fr")+" premières lignes sur "+number(all,"fr")+" sont affichées, celles en erreur d’abord. Les totaux couvrent tout le fichier.",
  already:(state:string)=>state==="APPLIED"?"Ce même fichier a déjà été appliqué. Il ne peut pas l’être deux fois.":"Ce même fichier a déjà été envoyé et attend son approbation.",
  loadedBefore:(n:number)=>n===1?"1 ligne a déjà été chargée par un fichier précédent (même article, lot et emplacement). Appliquer ce fichier ajoute de nouveau sa quantité.":number(n,"fr")+" lignes ont déjà été chargées par un fichier précédent (mêmes article, lot et emplacement). Appliquer ce fichier ajoute de nouveau leurs quantités.",
  loadedMark:"Déjà chargée",
  apply:"Appliquer au magasin",send:"Envoyer pour approbation",cancel:"Annuler",
  whoApplies:(jobs:string)=>"Une autre personne l’applique : "+jobs+".",oneMay:"Il est appliqué dès que vous confirmez.",
  applied:(ref:string)=>"Appliqué. Le stock est au magasin sous la référence "+ref+".",sent:(jobs:string)=>"Envoyé. Il attend "+jobs+".",
  refusedDone:"Refusé. Rien n’est entré au magasin.",
  search:"Rechercher dans ces lignes",of:(a:number,b:number)=>number(a,"fr")+" sur "+number(b,"fr"),noMatch:"Aucune ligne ne correspond",
  cols:["Ligne","Résultat","Code","Article","Emplacement","Lot","Péremption","Quantité","Valeur"],error:"Erreur",previous:"Précédent",next:"Suivant",page:(a:number,b:number)=>"Page "+a+" sur "+b,
  pastTitle:"Fichiers envoyés",none:"Aucun fichier de stock d’ouverture n’a encore été envoyé",
  pastCols:["Référence","Fichier","État","Envoyé par","Décidé par","Lignes","Quantité","Valeur",""],
  as:(job:string)=>"en tant que "+job,lines:"Lignes",hideLines:"Masquer les lignes",applyRow:"Appliquer",refuseRow:"Refuser",withdrawRow:"Retirer",print:"Imprimer",
  confirmApply:(ref:string,rows:number,value:string)=>"Appliquer "+ref+" au magasin : "+number(rows,"fr")+(rows===1?" ligne":" lignes")+", valeur "+value+" ? Les quantités entrent dans le registre de stock. Elles ne sont corrigées ensuite que par un ajustement de stock.",
  confirmRefuse:(ref:string)=>"Refuser "+ref+" ? Rien n’en entre au magasin.",confirmWithdraw:(ref:string)=>"Retirer "+ref+" ? Rien n’en entre au magasin, et vous pouvez envoyer un fichier corrigé.",
  reason:"Motif du refus",reasonOwn:"Motif (facultatif)",yesApply:"Appliquer au magasin",yesRefuse:"Refuser ce fichier",yesWithdraw:"Retirer ce fichier",someone:"Membre du personnel",
  linesOf:"Lignes de",lineCols:["Ligne","Résultat","Code","Article","Catégorie","Unité","Emplacement","Lot","Péremption","Quantité","Coût unitaire","Valeur"],
  noRight:"Votre poste peut lire ces fichiers mais pas en envoyer.",desktop:"Cette page est faite pour un écran d’ordinateur."},
};

/** The sentence of a refusal: the page's own words, or null when another list knows it. */
export function fileError(code:string,l:Lang):string|null{const b=FILE_ERRORS[code];return b?pick(b,l):null;}
/** The sentences of the errors of one line; an answer this page does not know yet is shown as the service named it, never hidden. */
export function lineErrors(codes:unknown,l:Lang):string[]{return Array.isArray(codes)?codes.map(c=>{const b=LINE_ERRORS[String(c)];return b?pick(b,l):String(c);}):[];}
/** "the head of the stores or the finance manager". */
export function jobsText(jobs:unknown,l:Lang):string{
 const names=(Array.isArray(jobs)?jobs:[]).map(j=>JOBS[String(j)]).filter(Boolean).map(b=>pick(b,l));
 if(names.length<2)return names[0]??"";
 return names.slice(0,-1).join(", ")+(l==="fr"?" ou ":" or ")+names[names.length-1];
}
/** Search as you type: every word typed must stand somewhere in the line (code, name, location, batch, line number, the words of its errors). */
export function matches(haystack:string[],typed:string):boolean{
 const fold=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const text=fold(haystack.join(" "));
 return fold(typed).split(/\s+/).filter(Boolean).every(word=>text.includes(word));
}
/** The bytes of a chosen file as base64, in pieces so a large file does not overflow the call stack. */
export function toBase64(bytes:Uint8Array):string{
 let text="";
 for(let i=0;i<bytes.length;i+=0x8000)text+=String.fromCharCode.apply(null,Array.from(bytes.subarray(i,i+0x8000)));
 return btoa(text);
}
/** The bytes of the template the service answered. */
export function fromBase64(text:string):ArrayBuffer{
 const raw=atob(text),buffer=new ArrayBuffer(raw.length),out=new Uint8Array(buffer);
 for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
 return buffer;
}
/** Only what Excel saves: a workbook or a CSV. The service checks the content itself. */
export const ACCEPT=".xlsx,.csv";
export const acceptable=(name:string)=>/\.(xlsx|csv)$/i.test(name.trim());
/** The web door lets at most this much through (route.ts); the hospital's own limit is lower and is checked by the service. */
export const HARD_LIMIT_BYTES=8*1024*1024;
