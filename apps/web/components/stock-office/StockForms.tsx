"use client";
/**
 * The stock office drawing's forms (7-stock-office.html openForm, 13 December 2026), copied field by field into the drawn right-hand drawer.
 * Every drawn head button opens its form and the form runs on screen: fields, the drawing's own checks, then the final button.
 * No stores service records these steps yet, so the final button never saves: it shows the plain bilingual "not connected" notice.
 * Lists that come from hospital records (items, batches, stores, suppliers, departments, staff) are not connected yet and show that
 * instead of drawn sample names. Fixed words of the drawing (reasons, methods, types) are kept. Nothing is made up as a record.
 */
import {createContext,useCallback,useContext,useEffect,useId,useRef,useState,type ReactNode} from "react";
import {Check,Printer,FileDown,X} from "lucide-react";
import {cx,type Lang} from "../drawn-work/DrawnWork";
import fx from "./stock-forms.module.css";

export const NOT_CONNECTED={en:"Not connected to the hospital system yet: nothing was saved.",fr:"Pas encore relié au système de l’hôpital : rien n’a été enregistré."};
const NO_LIST={en:"List not connected yet",fr:"Liste pas encore reliée"};

type T=[string,string];
/** id, [en,fr] label, type, fixed drawn options ([en,fr] each) */
export type Field={id:string;l:T;type:"text"|"num"|"area"|"check"|"date"|"time"|"select"|"data";opts?:T[];must?:boolean};
export type FormDef={title:T;intro?:T;ok?:T;fields:Field[];check?:(v:Record<string,string|boolean>)=>T|null;next?:string;submit?:(v:Record<string,string|boolean>)=>Promise<T|null>};

const f=(id:string,en:string,fr:string,type:Field["type"]="text",opts?:T[],must?:boolean):Field=>({id,l:[en,fr],type,opts,must});
const optional=(x:Field)=>/\(optional\)/.test(x.l[0]);
const tick:T=["Tick the check first","Cochez d’abord la case"];
const atLeast1=(k:string):(v:Record<string,string|boolean>)=>T|null=>v=>Number(v[k]||0)<1?["Quantity must be at least 1","La quantité doit être d’au moins 1"]:null;
const ITEM_FIELDS:Field[]=[f("n","Name in English","Nom en anglais"),f("fr","Name in French","Nom en français"),f("cs","Category and subcategory","Catégorie et sous-catégorie","data"),
 f("unit","Stock and issue unit","Unité de stock et de sortie"),f("pack","Purchase pack","Conditionnement d’achat"),f("factor","Stock units in one purchase pack","Unités de stock par conditionnement","num"),
 f("min","Minimum","Minimum","num"),f("rop","Reorder point","Seuil de commande","num"),f("max","Maximum","Maximum","num"),f("cost","Standard cost per unit, FCFA","Coût standard par unité, FCFA","num"),
 f("ss","Safety stock (optional)","Stock de sécurité (facultatif)","num"),f("lead","Supplier lead time, days (optional)","Délai fournisseur, jours (facultatif)","num"),
 f("cond","Storage condition","Condition de stockage","data"),f("loc","Default store and bin","Magasin et casier par défaut","data"),f("vital","Vital item (stock-out raises a critical alert)","Article vital (une rupture déclenche une alerte critique)","check")];

/** Every drawn head-button form of the stock office, keyed by the drawing's action name. */
export const STOCK_FORMS:Record<string,FormDef>={
 newtr:{title:["New transfer","Nouveau transfert"],ok:["Send","Envoyer"],fields:[f("lot","Batch to move","Lot à déplacer","data"),f("to","To store","Vers le magasin","data"),f("q","Quantity","Quantité","num")],check:atLeast1("q")},
 newret:{title:["Return stock","Retourner du stock"],ok:["Send back","Renvoyer"],fields:[f("lot","Item and batch received","Article et lot reçus","data"),f("q","Quantity","Quantité","num"),
  f("why","Reason","Motif","select",[["Not needed","Pas nécessaire"],["Wrong item","Mauvais article"],["Damaged","Endommagé"],["Near expiry","Proche de la péremption"],["Recall","Rappel"]])],check:atLeast1("q")},
 newitem:{title:["New item","Nouvel article"],fields:[f("code","Item code","Code article"),...ITEM_FIELDS],
  check:v=>Number(v.min||0)>Number(v.max||0)?["Minimum cannot exceed maximum","Le minimum ne peut pas dépasser le maximum"]:null},
 recallpick:{title:["Start a recall","Lancer un rappel"],ok:["Continue","Continuer"],fields:[f("lot","Batch","Lot","data")],next:"recall"},
 recall:{title:["Recall batch","Rappeler le lot"],intro:["Every location of this batch is held at once. Departments that received it are asked to account for it.","Tous les emplacements de ce lot sont bloqués d’un coup. Les services qui l’ont reçu doivent en rendre compte."],
  ok:["Start recall","Lancer le rappel"],fields:[f("source","Who sent the recall","Qui a émis le rappel"),f("why","Reason","Motif","area")]},
 addbin:{title:["Add bin","Ajouter un casier"],fields:[f("s","Store","Magasin","data"),f("b","Bin code","Code du casier")]},
 temp:{title:["Record temperature","Relever la température"],fields:[f("u","Unit","Équipement","select",[["Cold room","Chambre froide"],["Laboratory freezer","Congélateur du laboratoire"]]),f("t","Temperature, °C","Température, °C")],
  check:v=>{const t=Number(String(v.t).replace(",","."));return !Number.isFinite(t)||String(v.t).trim()===""||t<-40||t>60?["Enter a temperature, for example 4.5","Saisissez une température, par exemple 4,5"]:null;}},
 newkit:{title:["New kit","Nouveau kit"],fields:[f("n","Kit name","Nom du kit"),f("a","First item","Premier article","data"),f("qa","Quantity of first item","Quantité du premier article","num"),f("b","Second item","Deuxième article","data"),f("qb","Quantity of second item","Quantité du deuxième article","num")],
  check:v=>!Number(v.qa)||!Number(v.qb)?["Quantities must be at least 1","Les quantités doivent être d’au moins 1"]:null},
 prall:{title:["Create requisition for all","Créer une demande d’achat pour tout"],intro:["Every low item not already being bought goes on one purchase requisition.","Chaque article bas pas encore en cours d’achat va sur une seule demande d’achat."],ok:["Create requisition","Créer la demande d’achat"],fields:[]},
 newpr:{title:["New purchase requisition","Nouvelle demande d’achat"],ok:["Send for approval","Envoyer pour approbation"],fields:[f("item","Item","Article","data"),f("packs","Number of purchase packs","Nombre de conditionnements","num"),f("price","Estimated price per pack, FCFA","Prix estimé par conditionnement, FCFA","num"),
  f("item2","Second item (optional)","Deuxième article (facultatif)","data"),f("packs2","Packs of second item (optional)","Conditionnements du deuxième article (facultatif)","num"),f("price2","Price per pack of second item (optional)","Prix par conditionnement du deuxième article (facultatif)","num"),f("why","Reason","Motif","area")],
  check:v=>!Number(v.packs)||!Number(v.price)?["Packs and price must be at least 1","Conditionnements et prix doivent être d’au moins 1"]:null},
 newinv:{title:["Supplier invoice","Facture fournisseur"],fields:[f("po","Purchase order","Bon de commande","data"),f("no","Invoice number","Numéro de facture"),f("amt","Amount, FCFA","Montant, FCFA","num")],
  check:v=>!Number(v.amt)?["Amount must be above 0","Le montant doit être supérieur à 0"]:null},
 newsret:{title:["Return to supplier","Retour au fournisseur"],ok:["Return","Retourner"],fields:[f("lot","Batch","Lot","data"),f("sup","Supplier","Fournisseur","data"),f("q","Quantity","Quantité","num"),f("why","Reason","Motif","area")],check:atLeast1("q")},
 newsup:{title:["New supplier","Nouveau fournisseur"],fields:[f("n","Name","Nom"),f("kind","Supplies","Fournit"),f("tel","Telephone","Téléphone"),f("docs","Registration documents valid until","Documents d’enregistrement valables jusqu’au","date")]},
 newct:{title:["New contract","Nouveau contrat"],fields:[f("sup","Supplier","Fournisseur","data"),f("what","What it covers","Ce qu’il couvre"),f("from","From","Du","date"),f("to","To","Au","date"),f("value","Value, FCFA","Valeur, FCFA","num")],
  check:v=>String(v.to)<=String(v.from)?["End date must be after the start","La date de fin doit suivre la date de début"]:null},
 setbud:{title:["Set budget","Fixer le budget"],fields:[f("cat","Category","Catégorie","data"),f("amt","Budget, FCFA","Budget, FCFA","num"),f("why","Reason","Motif","area")]},
 newdon:{title:["Receive donation","Recevoir un don"],intro:["Donated goods wait in quarantine until another person releases them.","Les dons attendent en quarantaine jusqu’à leur libération par une autre personne."],fields:[f("donor","Donor","Donateur"),f("item","Item","Article","data"),f("q","Quantity","Quantité","num"),
  f("value","Declared value, FCFA","Valeur déclarée, FCFA","num"),f("batch","Batch (optional)","Lot (facultatif)"),f("exp","Expiry (optional)","Péremption (facultatif)","date"),f("restrict","Restriction (optional)","Restriction (facultatif)"),
  f("prog","Programme (optional)","Programme (facultatif)"),f("short","Reason if less than one year of shelf life (optional)","Motif si moins d’un an de validité (facultatif)","area")],
  check:v=>{if(!Number(v.q))return ["Quantity must be at least 1","La quantité doit être d’au moins 1"];const today=new Date().toISOString().slice(0,10);
   if(v.exp&&String(v.exp)<=today)return ["Expired donations are refused","Les dons périmés sont refusés"];
   if(v.exp&&(Date.parse(String(v.exp))-Date.now())/864e5<365&&!v.short)return ["Less than one year of shelf life: refuse the donation, or give the reason","Moins d’un an de validité : refusez le don ou donnez le motif"];return null;}},
 newcount:{title:["Plan a count","Planifier un inventaire"],ok:["Create count sheet","Créer la feuille d’inventaire"],fields:[f("kind","Type","Type","select",[["Cycle","Tournant"],["Full","Complet"]]),f("store","Store","Magasin","data"),f("scope","Category (ignored for a full count)","Catégorie (ignorée pour un inventaire complet)","data")]},
 newadj:{title:["New adjustment","Nouvel ajustement"],ok:["Send for approval","Envoyer pour approbation"],fields:[f("lot","Batch","Lot","data"),
  f("why","Reason","Motif","select",[["Damaged","Endommagé"],["Lost","Perdu"],["Theft","Vol"],["Found","Retrouvé"],["Data entry error","Erreur de saisie"],["Expired","Périmé"]]),f("q","Quantity","Quantité","num"),
  f("note","What happened","Ce qui s’est passé","area"),f("ev","Evidence reference: report or photo number (optional)","Référence de preuve : numéro de rapport ou de photo (facultatif)")],check:atLeast1("q")},
 newdsp:{title:["New disposal","Nouvelle destruction"],ok:["Send for approval","Envoyer pour approbation"],fields:[f("lot","Batch (held or expired only)","Lot (bloqué ou périmé seulement)","data"),
  f("method","Method","Méthode","select",[["Incineration","Incinération"],["Return to licensed handler","Retour à un opérateur agréé"],["Crushing and landfill","Broyage et enfouissement"]]),
  f("why","Reason","Motif","select",[["Expired","Périmé"],["Damaged","Endommagé"],["Recalled","Rappelé"],["Failed inspection","Inspection échouée"]])]},
 rules:{title:["Change rules","Modifier les règles"],fields:[f("expiryDays","Warn before expiry, days","Alerter avant la péremption, jours","num"),f("minQuotes","Quotations needed","Devis nécessaires","num"),f("tolerance","Invoice tolerance, percent","Tolérance sur facture, pour cent","num"),
  f("poApproval","Director approves orders above, FCFA","Le directeur approuve les commandes au-dessus de, FCFA","num"),f("requestApproval","Request needs approval","La demande doit être approuvée","check"),f("inspection","Goods need inspection","Les marchandises doivent être inspectées","check"),
  f("secondCount","Count differences need a second person","Les écarts d’inventaire demandent une deuxième personne","check"),f("hodApproval","Head of department approves requests","Le chef de service approuve les demandes","check"),
  f("minShelfDays","Minimum shelf life at receipt, days","Validité minimale à la réception, jours","num"),f("costing","Stock value method","Méthode de valorisation du stock","select",[["FIFO (cost of the batch issued, first expiry first)","PEPS (coût du lot servi, premier périmé premier sorti)"],["Weighted average","Coût moyen pondéré"]])],
  check:v=>!Number(v.minQuotes)?["At least 1 quotation","Au moins 1 devis"]:null},
 addcat:{title:["Add category","Ajouter une catégorie"],fields:[f("n","Category","Catégorie"),f("s","First subcategory","Première sous-catégorie")]},
 addsub:{title:["Add subcategory","Ajouter une sous-catégorie"],fields:[f("c","Category","Catégorie","data"),f("s","Subcategory","Sous-catégorie")]},
 addstore:{title:["Add store","Ajouter un magasin"],fields:[f("n","Store name","Nom du magasin"),f("keeper","Keeper","Responsable"),f("b","First bin","Premier casier")]},
 scadd:{title:["Add supplier category","Ajouter une catégorie de fournisseurs"],fields:[f("n","Category name","Nom de la catégorie"),f("covers","Item categories it covers","Catégories d’articles couvertes","data")]},
 loannew:{title:["New loan or consignment","Nouveau prêt ou dépôt"],intro:["Another person approves before stock moves.","Une autre personne approuve avant tout mouvement de stock."],ok:["Send for approval","Envoyer pour approbation"],
  fields:[f("kind","Type","Type","select",[["We lend","Nous prêtons"],["We borrow","Nous empruntons"],["Consignment","Dépôt"]]),f("party","Partner institution or supplier","Établissement partenaire ou fournisseur"),f("item","Item","Article","data"),
   f("q","Quantity","Quantité","num"),f("due","Return or settlement date","Date de retour ou de règlement","date"),f("b","Batch of incoming stock (optional)","Lot du stock entrant (facultatif)"),f("exp","Expiry of incoming stock (optional)","Péremption du stock entrant (facultatif)","date")],
  check:v=>{if(!Number(v.q))return ["Quantity must be at least 1","La quantité doit être d’au moins 1"];return String(v.due)<=new Date().toISOString().slice(0,10)?["The date must be after today","La date doit être postérieure à aujourd’hui"]:null;}},
 cmpnew:{title:["Report a suspect product","Signaler un produit suspect"],ok:["Hold batch and record","Bloquer le lot et enregistrer"],fields:[f("lot","Batch","Lot","data"),f("sup","Supplier","Fournisseur","data"),f("what","What was seen","Ce qui a été constaté","area")]},
 insnew:{title:["Record inspection","Enregistrer une inspection"],fields:[f("store","Store","Magasin","data"),f("kind","Inspection","Inspection","select",[["Housekeeping","Entretien"],["Pest control","Lutte contre les nuisibles"],["Temperature mapping","Cartographie des températures"]]),
  f("result","Result","Résultat","select",[["Passed","Conforme"],["Action needed","Action nécessaire"]]),f("note","What was seen and done","Ce qui a été constaté et fait","area")]},
 rcprep:{title:["Prepare for sign-off","Préparer pour visa"],ok:["Send for sign-off","Envoyer pour visa"],fields:[f("ok","I have checked the figures","J’ai vérifié les chiffres","check",undefined,true)]},
 pclose:{title:["Close month","Clôturer le mois"],ok:["Close","Clôturer"],fields:[f("note","Cut-off note","Note de clôture","area")]},
 psign:{title:["Sign the close","Signer la clôture"],ok:["Sign","Signer"],fields:[f("ok","I have read the checklist","J’ai lu la liste de contrôle","check",undefined,true)]},
 urgissue:{title:["Urgent or after-hours issue","Sortie urgente ou hors heures"],intro:["The stores manager regularises it afterwards. Controlled medicines need a normal request.","Le chef magasinier la régularise ensuite. Les médicaments contrôlés demandent une demande normale."],
  ok:["Issue now","Servir maintenant"],fields:[f("dept","Department","Service","data"),f("item","Item","Article","data"),f("q","Quantity","Quantité","num"),f("who","Collected by","Retiré par"),f("why","Reason","Motif","area")],check:atLeast1("q")},
 addkit:{title:["Add a kit","Ajouter un kit"],ok:["Add","Ajouter"],fields:[f("kit","Kit","Kit","data"),f("n","How many kits","Combien de kits","num")],check:atLeast1("n")},
 addpar:{title:["Add items below par","Ajouter les articles sous le niveau"],intro:["Every item of your ward cupboard below its par level is added with the quantity that brings it back to par.","Chaque article de l’armoire du service sous son niveau est ajouté avec la quantité qui le ramène au niveau."],ok:["Add","Ajouter"],fields:[]},
 scan:{title:["Scan","Scanner"],ok:["Find","Rechercher"],fields:[f("c","Barcode, item code or batch","Code-barres, code article ou lot")]},
 find:{title:["Find","Rechercher"],ok:["Find","Rechercher"],fields:[f("q","Item, request, batch, order or supplier","Article, demande, lot, commande ou fournisseur")]},
 // ---- row and record steps (drawing ACTS) ----
 wcount:{title:["Count the cupboard","Compter l’armoire"],fields:[f("q","Quantity in the cupboard now","Quantité dans l’armoire maintenant","num")]},
 wpar:{title:["Set par level","Fixer le niveau"],fields:[f("q","Par level","Niveau","num")],check:v=>!Number(v.q)?["Par must be at least 1","Le niveau doit être d’au moins 1"]:null},
 accept:{title:["Accept transfer","Accepter le transfert"],intro:["A person other than the sender accepts it.","Une personne autre que l’expéditeur l’accepte."],ok:["Accept","Accepter"],fields:[f("who","Received by","Reçu par","data"),f("bin","Bin","Casier","data")]},
 inspret:{title:["Inspect return","Inspecter le retour"],fields:[f("res","Result","Résultat","select",[["Restock","Remettre en stock"],["Quarantine","Quarantaine"]]),f("note","Condition seen","État constaté","area"),f("cc","Cold chain was kept the whole time","La chaîne du froid a été respectée tout du long","check")]},
 keeper:{title:["Change keeper","Changer de responsable"],fields:[f("keeper","Keeper (staff)","Responsable (personnel)","data")]},
 movebin:{title:["Move to another bin","Déplacer vers un autre casier"],ok:["Move","Déplacer"],fields:[f("bin","New bin","Nouveau casier","data")]},
 kitline:{title:["Kit line","Ligne du kit"],intro:["Quantity 0 removes the item.","La quantité 0 retire l’article."],fields:[f("item","Item","Article","data"),f("q","Quantity per kit","Quantité par kit","num")]},
 prone:{title:["Requisition","Demande d’achat"],intro:["This item goes on a new purchase requisition.","Cet article va sur une nouvelle demande d’achat."],ok:["Create requisition","Créer la demande d’achat"],fields:[]},
 receive:{title:["Receive goods","Recevoir la marchandise"],intro:["Count in stock units. Rejected quantity is not taken into stock.","Comptez en unités de stock. La quantité refusée n’entre pas en stock."],ok:["Receive","Recevoir"],
  fields:[f("note","Delivery note number","Numéro du bon de livraison"),f("who","Delivered by (name)","Livré par (nom)"),f("chk","Packaging, labels and certificate of analysis checked","Emballage, étiquettes et certificat d’analyse vérifiés","check",undefined,true),
   f("freight","Freight and handling, FCFA (optional)","Transport et manutention, FCFA (facultatif)","num"),f("short","Reason for accepting short-dated stock (optional)","Motif d’acceptation d’un stock à courte péremption (facultatif)","area"),f("lines","Order lines","Lignes de la commande","data")]},
 match:{title:["Match invoice","Rapprocher la facture"],ok:["Confirm match","Confirmer le rapprochement"],fields:[f("note","Note (optional)","Note (facultatif)","area"),f("cn","Credit note received, FCFA (optional)","Avoir reçu, FCFA (facultatif)","num")]},
 credit:{title:["Credit note","Avoir"],fields:[f("cn","Credit note number","Numéro de l’avoir")]},
 ctext:{title:["Extend contract","Prolonger le contrat"],fields:[f("to","New end date","Nouvelle date de fin","date"),f("why","Reason","Motif","area")]},
 ctend:{title:["End contract","Mettre fin au contrat"],ok:["End contract","Mettre fin au contrat"],fields:[f("why","Reason","Motif","area")]},
 adjok:{title:["Approve adjustment","Approuver l’ajustement"],ok:["Approve","Approuver"],fields:[f("note","Note (optional)","Note (facultatif)","area")]},
 adjno:{title:["Reject adjustment","Rejeter l’ajustement"],ok:["Reject","Rejeter"],fields:[f("note","Reason","Motif","area")]},
 adjclose:{title:["Close enquiry","Clore l’enquête"],fields:[f("note","What was found","Ce qui a été trouvé","area")]},
 dspok:{title:["Approve disposal","Approuver la destruction"],ok:["Approve","Approuver"],fields:[f("note","Note (optional)","Note (facultatif)","area")]},
 dspdone:{title:["Record destruction","Enregistrer la destruction"],ok:["Stock destroyed","Stock détruit"],fields:[f("wit","Witness (a second person)","Témoin (une deuxième personne)","data"),f("place","Where","Lieu")]},
 recans:{title:["Recall answer","Réponse au rappel"],ok:["Send","Envoyer"],fields:[f("q","Quantity found and set aside","Quantité trouvée et mise de côté","num")]},
 rcwhy:{title:["Reason for difference","Motif de l’écart"],intro:["The stock figure changes only through a count or an adjustment.","Le chiffre du stock ne change que par un inventaire ou un ajustement."],fields:[f("why","Reason","Motif","area")]},
 rcsign:{title:["Sign off","Viser"],ok:["Sign off","Viser"],fields:[f("note","Note (optional)","Note (facultatif)","area")]},
 scedit:{title:["Edit supplier category","Modifier la catégorie de fournisseurs"],fields:[f("n","Category name","Nom de la catégorie"),f("covers","Item categories it covers","Catégories d’articles couvertes","data")]},
 scret:{title:["Retire supplier category","Retirer la catégorie de fournisseurs"],intro:["Move its suppliers to another category first.","Déplacez d’abord ses fournisseurs vers une autre catégorie."],ok:["Retire","Retirer"],fields:[]},
 scres:{title:["Restore supplier category","Rétablir la catégorie de fournisseurs"],ok:["Restore","Rétablir"],fields:[]},
 balchk:{title:["Controlled balance check","Contrôle du solde des produits contrôlés"],intro:["Count the locked cupboard with a pharmacist.","Comptez l’armoire fermée avec un pharmacien."],fields:[f("q","Quantity counted","Quantité comptée","num"),f("ph","Pharmacist witness","Pharmacien témoin","data")]},
 edititem:{title:["Edit item","Modifier l’article"],fields:ITEM_FIELDS},
 toggleitem:{title:["Deactivate item","Désactiver l’article"],intro:["Stock remains? Issue or adjust it to zero first.","Du stock reste ? Servez-le ou ajustez-le à zéro d’abord."],ok:["Deactivate","Désactiver"],fields:[]},
 levels:{title:["Levels per store","Niveaux par magasin"],fields:[f("s","Store","Magasin","data"),f("min","Minimum","Minimum","num"),f("max","Maximum","Maximum","num")],
  check:v=>Number(v.min||0)>Number(v.max||0)?["Minimum cannot exceed maximum","Le minimum ne peut pas dépasser le maximum"]:null},
 opening:{title:["Opening balance","Solde d’ouverture"],intro:["Only for stock found at installation. Another person approves it as an adjustment.","Seulement pour le stock trouvé à l’installation. Une autre personne l’approuve comme ajustement."],ok:["Send for approval","Envoyer pour approbation"],
  fields:[f("b","Batch (- if none)","Lot (- si aucun)"),f("exp","Expiry (optional)","Péremption (facultatif)","date"),f("s","Store and bin","Magasin et casier","data"),f("q","Quantity counted","Quantité comptée","num")]},
 quar:{title:["Quarantine batch","Mettre le lot en quarantaine"],ok:["Quarantine","Mettre en quarantaine"],fields:[f("why","Reason","Motif","area")]},
 release:{title:["Release from quarantine","Libérer de la quarantaine"],ok:["Release","Libérer"],fields:[f("why","Inspection result","Résultat de l’inspection","area")]},
 prok:{title:["Approve requisition","Approuver la demande d’achat"],ok:["Approve","Approuver"],fields:[f("note","Note (optional)","Note (facultatif)","area")]},
 prno:{title:["Reject requisition","Rejeter la demande d’achat"],ok:["Reject","Rejeter"],fields:[f("note","Reason","Motif","area")]},
 addq:{title:["Add quotation","Ajouter un devis"],fields:[f("sup","Supplier","Fournisseur","data"),f("total","Total price, FCFA","Prix total, FCFA","num"),f("days","Delivery days","Délai de livraison, jours","num"),f("coi","I have no personal interest in this supplier","Je n’ai aucun intérêt personnel chez ce fournisseur","check",undefined,true)],
  check:v=>!Number(v.total)?["Total must be above 0","Le total doit être supérieur à 0"]:null},
 choose:{title:["Choose supplier","Choisir le fournisseur"],ok:["Create purchase order","Créer le bon de commande"],fields:[f("why","Reason for this choice","Motif de ce choix","area"),
  f("terms","Payment terms","Conditions de paiement","select",[["30 days after delivery","30 jours après livraison"],["On delivery","À la livraison"],["60 days after delivery","60 jours après livraison"]]),f("tax","Tax, percent","Taxe, pour cent","num"),f("single","Emergency or single source (reason above) (optional)","Urgence ou source unique (motif ci-dessus) (facultatif)","check")]},
 pook:{title:["Approve order","Approuver la commande"],ok:["Approve","Approuver"],fields:[f("note","Note (optional)","Note (facultatif)","area")]},
 pono:{title:["Reject order","Rejeter la commande"],ok:["Reject","Rejeter"],fields:[f("note","Reason","Motif","area")]},
 posend:{title:["Mark as sent to supplier","Marquer comme envoyé au fournisseur"],intro:["Sending by email is to be built.","L’envoi par courriel reste à construire."],ok:["Mark sent","Marquer envoyé"],fields:[]},
 pocancel:{title:["Cancel order","Annuler la commande"],ok:["Cancel order","Annuler la commande"],fields:[f("note","Reason","Motif","area")]},
 grnok:{title:["Inspection passed","Inspection réussie"],ok:["Release to stock","Libérer en stock"],fields:[f("ok","Quantity, batch, expiry and condition checked","Quantité, lot, péremption et état vérifiés","check",undefined,true)]},
 grnno:{title:["Inspection failed","Inspection échouée"],ok:["Keep in quarantine","Garder en quarantaine"],fields:[f("why","What is wrong","Ce qui ne va pas","area")]},
 supapp:{title:["Approve supplier","Approuver le fournisseur"],ok:["Approve","Approuver"],fields:[f("ok","Documents and references checked","Documents et références vérifiés","check",undefined,true)]},
 supno:{title:["Refuse change","Refuser le changement"],ok:["Refuse","Refuser"],fields:[f("note","Reason","Motif","area")]},
 supst:{title:["Change supplier status","Changer le statut du fournisseur"],fields:[f("why","Reason","Motif","area")]},
 supedit:{title:["Edit supplier","Modifier le fournisseur"],fields:[f("n","Name","Nom"),f("kind","Supplies","Fournit"),f("tel","Telephone","Téléphone"),f("docs","Registration documents valid until","Documents d’enregistrement valables jusqu’au","date")]},
 supdoc:{title:["Add or renew document","Ajouter ou renouveler un document"],fields:[f("d","Document","Document","select",[["Business registration","Registre du commerce"],["Tax clearance","Attestation de non-redevance"],["Product authorisation","Autorisation de produit"],["Quality certificate","Certificat de qualité"]]),f("x","Valid until","Valable jusqu’au","date")]},
 rcenter:{title:["Enter statement total","Saisir le total du relevé"],fields:[f("v","Figure","Chiffre","num")]},
 docount:{title:["Enter counted quantities","Saisir les quantités comptées"],intro:["Count what is on the shelf. Do not copy from any screen.","Comptez ce qui est sur l’étagère. Ne recopiez aucun écran."],ok:["Submit count","Envoyer le comptage"],fields:[f("lines","Count lines","Lignes à compter","data")]},
 countok:{title:["Approve difference","Approuver l’écart"],ok:["Approve and adjust","Approuver et ajuster"],fields:[f("code","Reason code","Code de motif","select",[["No difference","Aucun écart"],["Counting error","Erreur de comptage"],["Unrecorded issue","Sortie non enregistrée"],["Damage","Dommage"],["Expiry","Péremption"],["Suspected theft","Vol soupçonné"],["Unexplained","Inexpliqué"]]),f("why","Explanation of the differences","Explication des écarts","area")]},
 recount:{title:["Ask for recount","Demander un recomptage"],intro:["Sent back for a blind recount.","Renvoyé pour un recomptage à l’aveugle."],ok:["Ask for recount","Demander un recomptage"],fields:[]},
 loanok:{title:["Approve loan","Approuver le prêt"],ok:["Approve and move stock","Approuver et déplacer le stock"],fields:[f("ok","Agreement seen","Accord vu","check",undefined,true)]},
 loanback:{title:["Record return","Enregistrer le retour"],ok:["Record return","Enregistrer le retour"],fields:[f("ok","Stock received back and checked","Stock reçu en retour et vérifié","check",undefined,true)]},
 cmprep:{title:["Report to the authority","Signaler à l’autorité"],ok:["Record report","Enregistrer le signalement"],fields:[f("auth","Authority","Autorité"),f("ref","Their reference (optional)","Leur référence (facultatif)")]},
 cmpclose:{title:["Close complaint","Clore la réclamation"],ok:["Close","Clore"],fields:[f("d","Pharmacist decision","Décision du pharmacien","select",[["Release batch","Libérer le lot"],["Keep held for return or disposal","Garder bloqué pour retour ou destruction"]]),f("ph","Decided by","Décidé par","data"),f("note","Finding","Constat","area")]},
};

type Open={key:string;def:FormDef}|null;
const Ctx=createContext<{open:(key:string,extra?:Partial<FormDef>)=>void;toast:(m:string)=>void}>({open:()=>undefined,toast:()=>undefined});
export const useStockForm=()=>useContext(Ctx);

/** Hosts the drawer and the toast for one page. */
export function StockFormHost({lang,children}:{lang:Lang;children:ReactNode}){
 const [cur,setCur]=useState<Open>(null);const [msg,setMsg]=useState("");
 const open=useCallback((key:string,extra?:Partial<FormDef>)=>{const def=STOCK_FORMS[key];if(def)setCur({key,def:{...def,...extra}});},[]);
 const toast=useCallback((m:string)=>{setMsg(m);},[]);
 useEffect(()=>{if(!msg)return;const t=setTimeout(()=>setMsg(""),2600);return ()=>clearTimeout(t);},[msg]);
 return <Ctx.Provider value={{open,toast}}>{children}
  {cur&&<StockFormDrawer key={cur.key} lang={lang} def={cur.def} onClose={()=>setCur(null)} onNext={cur.def.next?()=>open(cur.def.next!):undefined} onDone={m=>toast(m)}/>}
  {msg&&<div className={fx.toast} role="status">{msg}</div>}
 </Ctx.Provider>;
}

/** A drawn head button that opens its form. */
export function FormButton({action,label,icon:I,primary,row}:{action:string;label:string;icon?:React.ComponentType<React.SVGProps<SVGSVGElement>>;primary?:boolean;row?:boolean}){
 const {open}=useStockForm();
 return <button type="button" data-stock-action={action} className={cx(primary?"button-primary":"button-secondary",fx.b)} style={row?{minBlockSize:"var(--control-height-row)"}:undefined} onClick={()=>open(action)}>{I&&<I aria-hidden="true"/>}<span>{label}</span></button>;
}

function StockFormDrawer({def,lang,onClose,onDone,onNext}:{def:FormDef;lang:Lang;onClose:()=>void;onDone:(m:string)=>void;onNext?:()=>void}){
 const i=lang==="fr"?1:0;const id=useId();const box=useRef<HTMLDivElement>(null);
 const [v,setV]=useState<Record<string,string|boolean>>({});const [err,setErr]=useState("");const [done,setDone]=useState(false);const [busy,setBusy]=useState(false);const [saved,setSaved]=useState("");
 useEffect(()=>{box.current?.querySelector<HTMLElement>("input,select,textarea,button[data-run]")?.focus();
  const k=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose();};document.addEventListener("keydown",k);return ()=>document.removeEventListener("keydown",k);},[onClose]);
 const run=()=>{
  for(const x of def.fields){if(x.type==="data"||optional(x))continue;
   if(x.type==="check"){if(x.must&&!v[x.id]){setErr(tick[i]);return;}continue;}
   if(x.type==="select")continue;
   if(String(v[x.id]??"").trim()===""){setErr((lang==="fr"?"Remplissez : ":"Fill in: ")+x.l[i]);return;}}
  const c=def.check?.(v);if(c){setErr(c[i]);return;}
  setErr("");if(onNext){onNext();return;}
  if(def.submit){setBusy(true);def.submit(v).then(e=>{setBusy(false);if(e){setErr(e[i]);return;}const m=lang==="fr"?"Enregistré.":"Saved.";setSaved(m);setDone(true);onDone(m);},()=>{setBusy(false);setErr(lang==="fr"?"La demande a échoué. Rien n’a changé.":"The request failed. Nothing changed.");});return;}
  setDone(true);onDone(NOT_CONNECTED[lang]);
 };
 return <><div className={fx.veil} onClick={onClose} aria-hidden="true"/>
  <div className={fx.box} role="dialog" aria-modal="true" aria-labelledby={id+"t"} ref={box}>
   <div className={fx.form}>
    <div className={fx.ch}><h2 id={id+"t"}>{def.title[i]}</h2><button type="button" className={cx("button-secondary",fx.b)} onClick={onClose}><X aria-hidden="true"/><span>{lang==="fr"?"Fermer":"Close"}</span></button></div>
    {def.intro&&<p className={fx.fnote}>{def.intro[i]}</p>}
    {def.fields.map(x=><label key={x.id} className={cx(fx.ff,x.type==="check"&&fx.chk)}>
     {x.type==="check"?<><input type="checkbox" checked={!!v[x.id]} onChange={e=>setV({...v,[x.id]:e.target.checked})} disabled={done}/>{x.l[i]}</>:<>{x.l[i]}
      {x.type==="area"?<textarea value={String(v[x.id]??"")} onChange={e=>setV({...v,[x.id]:e.target.value})} disabled={done}/>
      :x.type==="select"?<select value={String(v[x.id]??x.opts?.[0]?.[0]??"")} onChange={e=>setV({...v,[x.id]:e.target.value})} disabled={done}>{x.opts!.map(o=><option key={o[0]} value={o[0]}>{o[i]}</option>)}</select>
      :x.type==="data"?<select value="" onChange={()=>undefined} disabled={done}><option value="">{NO_LIST[lang]}</option></select>
      :<input type={x.type==="num"?"number":x.type} inputMode={x.type==="num"?"numeric":undefined} min={x.type==="num"?0:undefined} value={String(v[x.id]??"")} onChange={e=>setV({...v,[x.id]:e.target.value})} disabled={done}/>}</>}
    </label>)}
    <p className={fx.err} role="alert">{err}</p>
    {done?<p className={fx.notice} role="status" data-not-connected={saved?undefined:""}>{saved||NOT_CONNECTED[lang]}</p>
     :<button type="button" data-run="" className={cx("button-primary",fx.b,fx.wide)} onClick={run} disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/><span>{def.ok?.[i]??(lang==="fr"?"Enregistrer":"Save")}</span></button>}
   </div>
  </div></>;
}

/** The drawing's document preview (Report, Expiry list, Reorder list, Supplier list, Finance posting preview): drawn columns, Print, Export CSV, Close. */
export function PreviewButton({label,title,cols,lang,icon:I,note}:{label:string;title:string;cols:string[];lang:Lang;icon?:React.ComponentType<React.SVGProps<SVGSVGElement>>;note?:string}){
 const [on,setOn]=useState(false);const id=useId();
 useEffect(()=>{if(!on)return;const k=(e:KeyboardEvent)=>{if(e.key==="Escape")setOn(false);};document.addEventListener("keydown",k);return ()=>document.removeEventListener("keydown",k);},[on]);
 const csv=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([cols.filter(Boolean).map(c=>`"${c.replace(/"/g,'""')}"`).join(",")+"\n"],{type:"text/csv"}));a.download=title.replace(/[^\w-]+/g,"-")+".csv";a.click();URL.revokeObjectURL(a.href);};
 return <><button type="button" className={cx("button-secondary",fx.b)} onClick={()=>setOn(true)}>{I&&<I aria-hidden="true"/>}<span>{label}</span></button>
  {on&&<><div className={fx.veil} onClick={()=>setOn(false)} aria-hidden="true"/><div className={fx.box} role="dialog" aria-modal="true" aria-labelledby={id}>
   <div className={fx.ch}><h2 id={id}>{title}</h2><span style={{display:"flex",gap:8,flexWrap:"wrap"}}>
    <button type="button" className={cx("button-secondary",fx.b)} onClick={()=>window.print()}><Printer aria-hidden="true"/><span>{lang==="fr"?"Imprimer":"Print"}</span></button>
    <button type="button" className={cx("button-secondary",fx.b)} onClick={csv}><FileDown aria-hidden="true"/><span>{lang==="fr"?"Exporter en CSV":"Export CSV"}</span></button>
    <button type="button" className={cx("button-secondary",fx.b)} onClick={()=>setOn(false)} autoFocus><X aria-hidden="true"/><span>{lang==="fr"?"Fermer":"Close"}</span></button></span></div>
   {note&&<p className={fx.fnote}>{note}</p>}
   <div className="list-rows-wrap"><table className="list-rows"><caption className="visually-hidden">{title}</caption><thead><tr>{cols.map((c,k)=><th key={k} scope="col">{c}</th>)}</tr></thead><tbody/></table></div>
   <p className={fx.fnote} role="status">{lang==="fr"?"Pas encore relié au système de l’hôpital : aucune ligne à afficher.":"Not connected to the hospital system yet: no rows to show."}</p>
  </div></>}</>;
}
