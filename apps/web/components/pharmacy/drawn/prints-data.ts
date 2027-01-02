/**
 * The pharmacy documents of the owner's drawing (5-pharmacy.html DOCLIST, contracts PH-LBL..PH-C3), as pure table builders:
 * every row comes from a service read handed in by the page; a document with no rows says so and nothing is invented
 * (no prices, no doses, no reasons the record does not carry). Pure, so it is unit tested without a browser.
 */
import {stateLabel} from "../../../lib/clinical/server-message";
import {withMedicineTotals} from "../../../lib/pharmacy/medicine-totals";
import {isExpired} from "../../../lib/pharmacy/expired-stock.mjs";
import {rowName} from "../../../lib/pharmacy/patient-name.mjs";
import {quantityWords} from "../../../lib/pharmacy/quantity-words.mjs";
import {factText} from "./next-step.ts";
import {showDay} from "../../record-detail/medicine-links.mjs";
export type Row=Record<string,unknown>;
export const s=(v:unknown)=>v==null?"":String(v);
/** The drawn part-supply reasons (dispense drawer), in both languages for the bilingual printout; a hospital's own code is shown as recorded. */
const PARTIAL_REASONS:Record<string,string>={ALLERGY_DOCTOR_ASKED:"Allergie, le médecin a demandé · Allergy, doctor asked",LOW_STOCK:"Stock bas · Low stock",PATIENT_ASKED_PART:"Le patient n’en veut qu’une partie · Patient asked for part",DOCTOR_CHANGED:"Le médecin a changé · Doctor changed it"};
const partialReason=(code:unknown)=>{const c=s(code);return c?(PARTIAL_REASONS[c]??c):"Non noté · Not recorded";};
export type DocId="label"|"restock"|"daily"|"partial"|"slip"|"controlled"|"moves"|"expiry"|"problems"|"rxsheet"|"drugsheet"|"countsheet"|"variance"|"shelf"|"calllist"|"destroyed";
export type DocMeta={id:DocId;code:string;fr:string;en:string;paper:"A4"|"A5"|"80mm"|"100x75"};
export const DOCLIST:DocMeta[]=[
 {id:"label",code:"PH-LBL",fr:"Étiquette de dispensation",en:"Dispensing label",paper:"100x75"},
 {id:"restock",code:"PH-RST",fr:"Liste de réapprovisionnement",en:"Restock list",paper:"A4"},
 {id:"daily",code:"PH-R1",fr:"Rapport journalier de dispensation",en:"Daily dispensing report",paper:"A4"},
 {id:"partial",code:"PH-R2",fr:"Délivrances partielles",en:"Not fully given",paper:"A5"},
 {id:"slip",code:"PH-P1",fr:"Conseils de prise",en:"Patient instructions",paper:"80mm"},
 {id:"controlled",code:"PH-R3",fr:"Registre des stupéfiants",en:"Controlled drugs register",paper:"A4"},
 {id:"moves",code:"PH-R4",fr:"Mouvements de stock",en:"Stock movement report",paper:"A4"},
 {id:"expiry",code:"PH-R5",fr:"Péremptions et rappels",en:"Expiry and recall list",paper:"A4"},
 {id:"problems",code:"PH-R6",fr:"Incidents de dispensation",en:"Dispensing problems",paper:"A5"},
 {id:"rxsheet",code:"PH-P2",fr:"Ordonnance",en:"Prescription sheet",paper:"A5"},
 {id:"drugsheet",code:"PH-M1",fr:"Fiche médicament",en:"Medicine sheet",paper:"A5"},
 {id:"countsheet",code:"PH-C1",fr:"Fiche d'inventaire",en:"Stock count sheet",paper:"A4"},
 {id:"variance",code:"PH-C2",fr:"Rapport des écarts",en:"Count variance report",paper:"A4"},
 {id:"shelf",code:"PH-C3",fr:"Étiquette de péremption",en:"Expiry shelf label",paper:"100x75"},
 {id:"calllist",code:"PH-C4",fr:"Liste d'appel du lot",en:"Batch call list",paper:"A4"},
 {id:"destroyed",code:"PH-C5",fr:"Certificat de destruction de médicament",en:"Medicine destruction certificate",paper:"A4"},
];
export const docMeta=(id:DocId):DocMeta=>DOCLIST.find(d=>d.id===id)??DOCLIST[0];

export type DocData={
 dispenses?:Row[];stock?:Row[];moves?:Row[];exceptions?:Row[];summary?:Row|null;
 count?:Row|null;batch?:Row|null;dispense?:Row|null;
 /** The stock movement a destruction certificate is for, and whether the hospital classified its medicine as controlled (absent: not read). */
 move?:Row|null;controlled?:boolean;
 rx?:{/** The prescription this paper belongs to. */orderRef:string;patientLine:string;prescriber:string;allergy:string;items:{medicine:string;dose:string;route:string;frequency:string;duration:string;quantity:string;how?:string}[]}|null;
 /** The instructions of the prescription for the label, in French and English; null when they could not be read. */
 how?:{fr:string;en:string}|null;
 /** The controlled medicines register between two dates, with its balances. */
 register?:Row|null;
 drug?:{code:string;name:string;formulation:string;route:string;permittedUse:string;caution:string}|null;
 med:(code:unknown)=>string;person:(id:unknown)=>string;today:string;/** The hospital's days of warning before an expiry; null: not read. */soonDays?:number|null;
 /** Filled in by the preview: a staff member's name from the directory, and a moment on the hospital's own clock. */
 staff?:(id:unknown)=>string;clock?:(at:unknown,part?:"date"|"time")=>string;
};
/** lead: the line above the table (the patient, the totals). banner: a warning across the paper (a label printed before the hand-over). */
export type DocTable={head:string[];rows:string[][];note?:string;second?:DocTable;lead?:string;banner?:string;/** Heading of a second table. */title?:string;/** The days a report covers. */period?:string;/** The key figures of a report. */figures?:[string,string][];/** Who or what the paper is about. */subject?:[string,string][]};

/** Papers are bilingual whatever the screen's language: the French and the English word of a stored code, never the code itself. */
const WORDS:Record<string,[string,string]>={ACTIVE:["Actif","Active"],QUARANTINED:["En quarantaine","Quarantined"],RECALLED:["Rappelé","Recalled"],EXPIRED:["Périmé","Expired"],
 RECEIPT:["Réception","Receipt"],RETURN:["Retour","Return"],ADJUST_IN:["Ajustement entrant","Adjustment in"],ADJUST_OUT:["Ajustement sortant","Adjustment out"],
 PROPOSED:["Proposé","Proposed"],PENDING:["En attente","Waiting"],APPROVED:["Approuvé","Approved"],REJECTED:["Rejeté","Rejected"],OPEN:["Ouvert","Open"],RESOLVED:["Résolu","Resolved"],
 COUNTING:["En cours","Counting"],NEEDS_REASONS:["Motifs à donner","Needs reasons"],WAITING_APPROVAL:["En attente d’approbation","Waiting approval"],
 STOP_REQUESTED:["Arrêt demandé","Stop requested"],UNCONFIRMED_HANDOVER:["Remise non confirmée","Unconfirmed handover"],OUTCOME_UNKNOWN:["Résultat inconnu","Outcome unknown"],STOCK_DISCREPANCY:["Écart de stock","Stock discrepancy"],
 DISPENSE:["Remise","Handed over"],COUNTER_SALE:["Vente au comptoir","Counter sale"],SALE_RETURN:["Retour d’une vente au comptoir","Return of a counter sale"],WARD_USE:["Dose prise dans le service","Dose taken on the ward"],DEPT_SUPPLY:["Fourni à un service","Supplied to a department"],DEPT_RETURN:["Renvoyé par un service","Sent back by a department"],
 COUNT_VARIANCE:["Écart de comptage","Count difference"],DAMAGED:["Endommagé","Damaged"],EXPIRED_WRITE_OFF:["Sortie pour péremption","Expired write-off"],LOST:["Perdu","Lost"],FOUND:["Retrouvé","Found"],DATA_CORRECTION:["Correction de données","Data correction"]};
export function bilingual(code:unknown):string{
 const k=s(code).trim().toUpperCase();if(!k)return "—";
 const [fr,en]=WORDS[k]??[stateLabel(k,"fr"),stateLabel(k,"en")];
 return fr===en?fr:fr+" · "+en;
}

const num=(v:unknown)=>{const n=Number(s(v)||"0");return Number.isFinite(n)?n:0;};
/** A quantity without the zeros the database keeps after the point. */
const plain=(v:unknown)=>{const t=s(v);return /^-?\d+\.\d+$/.test(t)?t.replace(/\.?0+$/,""):t;};
/** A quantity with its unit in both languages, as the rest of the paper: "13 unités · units", never "13.0000 UNIT". */
const amount=(q:unknown,unit:unknown)=>{const fr=quantityWords(q,unit,"fr"),en=quantityWords(q,unit,"en").replace(/^\S+ ?/,"");return !fr||!en||fr.endsWith(" "+en)?fr:fr+" · "+en;};
/** A date and a place as they are read: 28/02/2027 and Main shelves, never the stored text. */
const day=(v:unknown)=>s(v)?showDay(s(v)):"—",place=(v:unknown)=>bilingual(v);
/** What a stock count covers, in words: the service keeps "All stock", "Shelf: MAIN_SHELVES", "Group: …" and the code of a medicine. No language: both, for a paper. */
export function countScope(c:Row,med:(code:unknown)=>string,lang?:"en"|"fr"):string{
 const say=(fr:string,en:string)=>lang?(lang==="fr"?fr:en):fr+" · "+en,colon=lang==="fr"?" : ":": ",where=(code:string)=>lang?stateLabel(code,lang):place(code);
 const code=s(c.productCode),label=s(c.scopeLabel).trim();
 if(!label)return code?med(code):"—";
 return label.split(" · ").map(part=>part==="All stock"?say("Tout le stock","All stock"):part===code?med(code)
  :part.startsWith("Shelf: ")?say("Rayon","Shelf")+colon+where(part.slice(7)):part.startsWith("Group: ")?say("Groupe","Group")+colon+part.slice(7):part).join(" · ");
}
const dayMs=(d:string)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d);return m?Date.UTC(+m[1],+m[2]-1,+m[3]):NaN;};
export const daysUntil=(expiry:unknown,today:string):number|null=>{const a=dayMs(s(expiry)),b=dayMs(today);return Number.isNaN(a)||Number.isNaN(b)?null:Math.round((a-b)/86400000);};
const handed=(d:DocData)=>(d.dispenses??[]).filter(x=>["HANDED_OVER","RECONCILED"].includes(s(x.status)));
const inPeriod=(d:DocData,rows:Row[],field:string)=>{const from=s(d.summary?.from);if(!from)return rows;return rows.filter(r=>s(r[field])>=from);};
const short=(v:unknown)=>s(v).slice(0,8).toUpperCase();
/** Who did it: the name from the staff directory; the short reference only while no name can be read. */
const by=(d:DocData,id:unknown)=>s(id)?d.staff?.(id)||short(id):"—";
/** A stored moment on the hospital's clock. Without the hospital profile the text is left as recorded, never cut to look like local time. */
const at=(d:DocData,v:unknown,part?:"date"|"time")=>s(v)?d.clock?.(v,part)||s(v):"—";
/** The state of a batch on paper: an active batch is expired from its last day on, as in the pharmacy service. */
const batchState=(r:Row,today:string)=>bilingual(s(r.status)==="ACTIVE"&&isExpired(r,today)?"EXPIRED":r.status);

/** An approved movement that takes a medicine out to be destroyed: a return that is not put back, or expired or damaged stock written off. A lost one is not destroyed. */
export const toDestroy=(m:Row):boolean=>s(m.status)==="APPROVED"&&(s(m.movementType)==="RETURN"?s(m.returnOutcome)==="DESTROY":s(m.movementType)==="ADJUST_OUT"&&/EXPIR|DAMAG|DESTR|BROKEN/.test(s(m.reasonCode).toUpperCase()));
/** The witness of a destruction: only the one named on the movement. Who approved it was not there for that reason, so the approver is never printed as the witness. */
const witnessOf=(m:Row)=>s(m.witnessId);

/** The witness column of the controlled register: the recorded witness, or the plain words that there is none. The approver has a column of their own. */
const witnessWords=(d:DocData,x:Row)=>witnessOf(x)?by(d,witnessOf(x)):"Témoin non enregistré · Witness not recorded";

/** The reference printed on a paper: the batch number, or the reference of a count. A list or a report has none, and none is invented. */
export function docReference(id:DocId,d:DocData):string{
 if(id==="shelf"||id==="calllist")return s(d.batch?.batchNo);
 return id==="destroyed"?short(d.move?.movementId):id==="countsheet"||id==="variance"?short(d.count?.countId):"";
}
/**
 * Which paper this is, for the print record and the DUPLICATA mark: the id of its record (dispense, prescription, batch, count, medicine), or for a
 * list its code, the day and the period. It is stored, so it never holds a patient's name. Not printed.
 */
export function docRecord(id:DocId,d:DocData):string{
 const own=id==="shelf"||id==="calllist"?d.batch?.batchId:id==="countsheet"||id==="variance"?d.count?.countId:id==="label"?(d.dispense??handed(d)[0])?.dispenseId
  :id==="destroyed"?d.move?.movementId:id==="slip"||id==="rxsheet"?d.rx?.orderRef:id==="drugsheet"?d.drug?.code:"";
 const period=id==="controlled"&&d.register?[d.register.from,d.register.to]:id==="daily"||id==="partial"||id==="controlled"?[d.summary?.from]:[];
 return s(own)||[docMeta(id).code,d.today.replaceAll("-",""),...period.map(x=>s(x).slice(0,10)),s(d.drug?.code)].filter(Boolean).join("-");
}

/** The rows of each pharmacy paper, from the records that were read. */
export function docTable(id:DocId,d:DocData):DocTable{
 switch(id){
  case "label":{
   const x=d.dispense??handed(d)[0]??null;
   const hand=(x?.handover as Row[]|undefined)?.[0];
   const when=s(x?.handedOverAt)||s(hand?.occurredAt),given=["HANDED_OVER","RECONCILED"].includes(s(x?.status));
   return {lead:x&&s(x.patientRef)?d.person(x.patientRef):undefined,banner:x&&!given?"NON REMIS · NOT YET HANDED OVER":undefined,head:["Médicament · Medicine","Qté · Qty","Lot · Batch","Exp. · Expiry"],rows:x?[[d.med(x.productCode),amount(x.quantity,x.unit),s(x.batchNo)||"—",day(x.expiryDate)]]:[],second:x&&d.how!==undefined?{head:["Comment prendre · How to take"],rows:d.how?[[d.how.fr],[d.how.en]]:[["Consignes non lues, demandez au pharmacien · Instructions not read, ask the pharmacist"]]}:undefined,note:x?(given?`Délivré · Dispensed ${at(d,when)} par · by ${by(d,x.handedOverBy??hand?.handedOverBy??hand?.actorId)}`:`Préparé · Prepared par · by ${by(d,x.preparedBy)}`)+` · Réf. ${short(x.dispenseId)}`:"Aucune dispensation remise · No handed-over dispense"};}
  case "restock":{
   const stock=withMedicineTotals(d.stock??[],d.today);
   const hasLevel=stock.some(r=>s(r.reorderLevel)!==""&&Number.isFinite(Number(s(r.reorderLevel))));
   const rows=stock.filter(r=>isExpired(r,d.today)||!hasLevel||r.medicineAvailable<=num(r.reorderLevel));
   return {head:["Produit · Product","Lot · Batch","Lieu · Location","Dispo. · Available","Réservé · Reserved","Exp.","Seuil · Level","État · State"],
    rows:rows.map(r=>[d.med(r.productCode),s(r.batchNo),place(r.locationCode),plain(r.available),plain(r.reserved),day(r.expiryDate),plain(r.reorderLevel)||"—",batchState(r,d.today)]),
    note:hasLevel?undefined:"Aucun seuil de réapprovisionnement défini · No reorder level is set. The list shows the stock read."};}
  case "daily":{
   const fromSummary=(d.summary?.handedRows as Row[]|undefined);
   const rows=fromSummary??inPeriod(d,handed(d),"handedOverAt");
   // The service sends at most 500 rows of a period; a figure counted from them then says "or more".
   const patients=new Set(rows.map(x=>s(x.patientRef)).filter(Boolean)).size,more=fromSummary&&rows.length>=500?"+":"";
   const units=(d.summary?.byProduct as Row[]|undefined)??[...rows.reduce((m,x)=>{const k=s(x.productCode)+"|"+s(x.unit),y=m.get(k);m.set(k,{productCode:x.productCode,unit:x.unit,units:num(y?.units)+num(x.quantity)});return m;},new Map<string,Row>()).values()];
   return {period:d.summary?.from?`${at(d,d.summary.from)} – ${d.summary.to?at(d,d.summary.to):day(d.today)}`:undefined,
    figures:[["Médicaments remis · Medicines handed over",s(d.summary?.handedEvents??rows.length)],["Patients",patients+more],["Ordonnances · Prescriptions",s(d.summary?.handedPrescriptions??"—")]],
    head:["Médicament · Medicine","Unités · Units"],rows:units.map(x=>[d.med(x.productCode),amount(x.units,x.unit)]),
    second:{title:"Remises · Handed over",head:["Heure · Time","Patient","Médicament · Medicine","Qté · Qty","Par · By"],
     rows:rows.map(x=>[at(d,x.occurredAt||x.handedOverAt,"time"),d.person(x.patientRef),d.med(x.productCode),amount(x.quantity,x.unit),by(d,x.handedOverBy)])}};}
  case "partial":{
   const rows=(d.summary?.partials as Row[]|undefined)??[];
   // Last column as drawn: the reason recorded with the part supply (reports/summary partials.partialReasonCode); none recorded says so.
   return {head:["Patient","Médicament · Medicine","Remis / demandé · Given / ordered","Motif · Reason"],
    rows:rows.map(r=>[rowName(r,d.person,"both"),d.med(r.productCode),`${plain(r.given)} / ${amount(r.ordered,r.unit)}`,partialReason(r.partialReasonCode)])};}
  case "slip":{
   const items=d.rx?.items??[];
   return {lead:d.rx?.patientLine||undefined,head:["Médicament · Medicine","Comment · How"],rows:items.map(i=>[i.medicine,i.how||[i.dose,i.route,i.frequency,i.duration].filter(Boolean).join(" · ")||"—"]),
    note:"Revenez si un effet gênant apparaît. · Come back if you feel unwell."};}
  case "controlled":{
   if(d.register){
    // Each medicine opens with the balance carried over; each line then says what is left after it.
    const rows=(d.register.medicines as Row[]).flatMap(m=>{
     const name=d.med(m.productCode)+" ("+amount(2,m.unit).replace(/^2 /,"")+")";
     return [[name,day(d.register!.from),"Solde reporté · Balance brought forward","","","","",plain(m.opening)],
      ...(m.lines as Row[]).map(x=>[name+" · "+s(x.batchNo),at(d,x.at),
       s(x.patientRef)?d.person(x.patientRef)+(s(x.recipientName)||s(x.recipientRef)?" → "+(s(x.recipientName)||s(x.recipientRef)):"")+(s(x.givenInErrorAt)?" · Remis par erreur · Given in error":""):bilingual(x.entryType)+(s(x.sourceRef)?" · "+s(x.sourceRef):""),
       (num(x.change)>0?"+ ":"− ")+plain(String(Math.abs(num(x.change)))),
       // A stock movement was made by the person who proposed it; the ledger line itself is written by the one who approved, who is not its witness.
       by(d,x.proposedBy||x.actorId),by(d,x.decidedBy),witnessWords(d,x),plain(x.balance)])];});
    return {period:`${day(d.register.from)} – ${day(d.register.to)}`,head:["Médicament, lot · Medicine, batch","Date","Patient ou mouvement · Patient or movement","Qté · Qty","Par · By","Approuvé par · Approved by","Témoin · Witness","Solde · Balance"],rows,
     second:{title:"Soldes finaux · Closing balances",head:["Médicament · Medicine","Solde final · Closing balance"],rows:(d.register.medicines as Row[]).map(m=>[d.med(m.productCode),amount(m.closing,m.unit)])}};
   }
   const outs=(d.summary?.controlledOuts as Row[]|undefined)??[];
   const bals=(d.summary?.controlled as Row[]|undefined)??[];
   return {head:["Médicament · Medicine","Lot · Batch","Patient","Sortie · Out","Par · By","Approuvé par · Approved by","Témoin · Witness"],
    rows:[...outs.map(x=>[d.med(x.productCode),s(x.batchNo),d.person(x.patientRef),amount(x.quantity,x.unit),by(d,x.handedOverBy),"—",witnessWords(d,x)]),
     // Stock movements of controlled medicines (receipts, returns, adjustments): who wrote them, who approved them, and the witness of a destruction.
     ...((d.summary?.controlledMoves as Row[]|undefined)??[]).map(x=>[d.med(x.productCode),s(x.batchNo),bilingual(x.movementType)+" · "+(s(x.sourceRef)||bilingual(x.reasonCode)),(s(x.movementType)==="ADJUST_OUT"?"− ":"+ ")+amount(x.quantity,x.unit),by(d,x.proposedBy),by(d,x.decidedBy),witnessWords(d,x)])],
    second:{title:"Soldes actuels · Balances now",head:["Médicament · Medicine","Solde actuel · Balance now"],rows:bals.map(b=>[d.med(b.productCode),amount(b.available,b.unit)])}};}
  case "moves":{
   return {head:["N°","Type","Médicament · Medicine","Qté · Qty","Motif · Reason","Par · By","État · State"],
    rows:(d.moves??[]).map(m=>[short(m.movementId),bilingual(m.movementType),d.med(m.productCode),plain(m.quantity),bilingual(m.reasonCode),s(m.proposedByName)||by(d,m.proposedBy),bilingual(m.status)])};}
  case "expiry":{
   const rows=(d.stock??[]).filter(r=>num(r.onHand)>0).map(r=>({r,days:daysUntil(r.expiryDate,d.today)})).filter(x=>x.days!==null&&(x.days<=(d.soonDays??0)||s(x.r.status)!=="ACTIVE")).sort((a,b)=>(a.days??0)-(b.days??0));
   return {head:["Médicament · Medicine","Lot · Batch","Exp.","Jours · Days","Qté · Qty","État · State"],
    rows:rows.map(x=>[d.med(x.r.productCode),s(x.r.batchNo),day(x.r.expiryDate),x.days===null?"—":String(x.days),amount(x.r.onHand,x.r.unit),batchState(x.r,d.today)]),
    // The paper says how far ahead it looks: the hospital's own setting.
    note:(typeof d.soonDays==="number"?`Lots périmés, bloqués ou qui périment dans les ${d.soonDays} jours · Batches expired, held or expiring within ${d.soonDays} days.`
     :"Lots périmés ou bloqués seulement : le délai d’alerte de l’hôpital n’a pas pu être lu · Expired or held batches only: the hospital’s warning period could not be read.")+" Les prix ne sont pas enregistrés pour la pharmacie · Prices are not stored for the pharmacy."};}
  case "problems":{
   // A stop carries a small record instead of words: the paper then says the kind of the problem, as the page does.
   return {head:["N°","Type","Patient","Faits · What","État · State"],
    rows:(d.exceptions??[]).map(e=>[short(e.exceptionId),bilingual(e.kind),d.person(e.patientRef),factText(e.evidence)||bilingual(e.kind),bilingual(e.status)])};}
  case "rxsheet":{
   const items=d.rx?.items??[];
   return {head:["Médicament · Medicine","Dose","Voie · Route","Fréquence · Frequency","Durée · Duration","Qté · Qty"],
    rows:items.map(i=>[i.medicine,i.dose||"—",i.route||"—",i.frequency||"—",i.duration||"—",i.quantity]),
    subject:d.rx?[["Patient",d.rx.patientLine||"—"],["Prescripteur · Prescriber",d.rx.prescriber||"—"],["Allergies",d.rx.allergy||"non lues, à vérifier avec le patient · not read, check with the patient"]]:undefined};}
  case "drugsheet":{
   const code=s(d.drug?.name);
   const rows=(d.stock??[]).filter(b=>d.med(b.productCode)===code||s(b.productCode)===code).map(b=>[s(b.batchNo),day(b.expiryDate),amount(b.available,b.unit),batchState(b,d.today)]);
   return {head:["Lot · Batch","Exp.","Disponible · Available","État · State"],rows,
    subject:d.drug?([["Médicament · Medicine",d.drug.name],["Forme · Form",d.drug.formulation],["Voie · Route",d.drug.route],["Usage · Use",d.drug.permittedUse],["Précaution · Caution",d.drug.caution]] as [string,string][]).filter(x=>x[1]):undefined};}
  case "countsheet":{
   const c=d.count;const lines=(c?.lines as Row[]|undefined)??[];
   return {head:["Médicament · Medicine","Lot · Batch","Lieu · Location","Exp.","Quantité comptée · Counted"],
    rows:lines.map(l=>[d.med(l.productCode),s(l.batchNo),place(l.locationCode),day(l.expiryDate),""]),
    note:c?`${short(c.countId)} · ${countScope(c,d.med)}`:undefined};}
  case "variance":{
   const c=d.count;const lines=(c?.lines as Row[]|undefined)??[];
   if(!c||s(c.status)==="COUNTING")return {head:["Médicament · Medicine","Lot · Batch","Attendu · Expected","Compté · Counted","Écart · Variance","Motif · Reason"],rows:[],note:"Comptage en cours · Count in progress: quantities hidden."};
   return {head:["Médicament · Medicine","Lot · Batch","Attendu · Expected","Compté · Counted","Écart · Variance","Motif · Reason"],
    rows:lines.map(l=>[d.med(l.productCode),s(l.batchNo),plain(l.expectedOnHand),plain(l.countedOnHand),plain(l.variance),s(l.reasonCode)?bilingual(l.reasonCode):"—"]),
    note:`${short(c.countId)} · ${countScope(c,d.med)} · ${bilingual(c.status)}`};}
  // Everybody who received this batch, to be warned after a recall: the caller writes the time and the answer by hand.
  case "calllist":{
   const rows=(d.dispenses??[]).filter(r=>s(r.handedOverAt)&&!s(r.givenInErrorAt));
   return {head:["Patient","Qté · Qty","Remis le · Given on","Retiré par · Collected by","Appelé le · Called on","Réponse · Answer"],
    rows:rows.map(r=>[/* Sold without a prescription: no patient; the customer, when a name was given. */s(r.status)==="COUNTER_SALE"?[bilingual("COUNTER_SALE"),s(r.recipientName)].filter(Boolean).join(" · "):s(r.status)==="DEPT_SUPPLY"?[bilingual("DEPT_SUPPLY"),s(r.recipientRef)].filter(Boolean).join(" · "):d.person(r.patientRef),amount(r.quantity,r.unit),d.clock?.(r.handedOverAt,"date")??s(r.handedOverAt).slice(0,10),[s(r.recipientName),s(r.recipientPhone)].filter(Boolean).join(" · ")||"—","",""]),
    lead:d.batch?`${d.med(d.batch.productCode)} · Lot · Batch ${s(d.batch.batchNo)} · ${bilingual(d.batch.status)} · ${rows.length}`:undefined};}
  // One destroyed medicine: what left the stock, why, who wrote it, who was the witness. Both sign on the paper at the moment of the destruction.
  case "destroyed":{
   const m=d.move,unit=(d.stock??[]).find(r=>s(m?.batchId)?s(r.batchId)===s(m?.batchId):s(r.batchNo)===s(m?.batchNo));
   return {head:["Médicament · Medicine","Lot · Batch","Exp. · Expiry","Qté · Qty","Motif · Reason"],
    rows:m?[[d.med(m.productCode),s(m.batchNo)||"—",day(m.expiryDate??unit?.expiryDate),amount(m.quantity,m.unit??unit?.unit),bilingual(m.reasonCode)]]:[],
    subject:m?[...(d.controlled===undefined?[]:[["Médicament contrôlé · Controlled medicine",d.controlled?"Oui · Yes":"Non · No"]] as [string,string][]),
     ["Écrit par · Written by",[by(d,m.proposedBy),at(d,m.proposedAt)].join(", ")],["Approuvé par · Approved by",[by(d,m.decidedBy),at(d,m.decidedAt)].join(", ")],
     ["Témoin · Witness",witnessOf(m)?[by(d,witnessOf(m)),at(d,m.witnessedAt)].filter(Boolean).join(", "):"Témoin non enregistré · Witness not recorded"]]:undefined,
    note:"À détruire en présence du témoin. Les deux personnes signent au moment de la destruction. · To be destroyed in the presence of the witness. Both people sign at the moment of the destruction."};}
  case "shelf":{
   return {head:[],rows:[]};}
 }
}
/** The shelf label's own lines (PH-C3): expired stock is never presented as usable. */
export function shelfLines(d:DocData):{headline:string;lines:string[]}{
 const b=d.batch;if(!b)return {headline:"—",lines:[]};
 const days=daysUntil(b.expiryDate,d.today);
 const headline=days!==null&&days<0?"PÉRIMÉ · EXPIRED":"À UTILISER EN PREMIER · USE FIRST";
 return {headline,lines:[d.med(b.productCode),`Lot · Batch ${s(b.batchNo)}`,`Exp. ${day(b.expiryDate)}${days!==null&&days>=0?` · ${days} jours · days`:""}`,place(b.locationCode)]};
}
