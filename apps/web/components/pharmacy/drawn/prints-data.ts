/**
 * The pharmacy documents of the owner's drawing (5-pharmacy.html DOCLIST, contracts PH-LBL..PH-C3), as pure table builders:
 * every row comes from a service read handed in by the page; a document with no rows says so and nothing is invented
 * (no prices, no doses, no reasons the record does not carry). Pure, so it is unit tested without a browser.
 */
export type Row=Record<string,unknown>;
export const s=(v:unknown)=>v==null?"":String(v);
export type DocId="label"|"restock"|"daily"|"partial"|"slip"|"controlled"|"moves"|"expiry"|"problems"|"rxsheet"|"drugsheet"|"countsheet"|"variance"|"shelf";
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
];
export const docMeta=(id:DocId):DocMeta=>DOCLIST.find(d=>d.id===id)??DOCLIST[0];

export type DocData={
 dispenses?:Row[];stock?:Row[];moves?:Row[];exceptions?:Row[];summary?:Row|null;
 count?:Row|null;batch?:Row|null;dispense?:Row|null;
 rx?:{patientLine:string;prescriber:string;allergy:string;items:{medicine:string;dose:string;route:string;frequency:string;duration:string;quantity:string}[]}|null;
 drug?:{name:string;formulation:string;route:string;permittedUse:string;caution:string}|null;
 med:(code:unknown)=>string;person:(id:unknown)=>string;today:string;
};
export type DocTable={head:string[];rows:string[][];note?:string;second?:DocTable};

const num=(v:unknown)=>{const n=Number(s(v)||"0");return Number.isFinite(n)?n:0;};
const dayMs=(d:string)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(d);return m?Date.UTC(+m[1],+m[2]-1,+m[3]):NaN;};
export const daysUntil=(expiry:unknown,today:string):number|null=>{const a=dayMs(s(expiry)),b=dayMs(today);return Number.isNaN(a)||Number.isNaN(b)?null:Math.round((a-b)/86400000);};
const handed=(d:DocData)=>(d.dispenses??[]).filter(x=>["HANDED_OVER","RECONCILED"].includes(s(x.status)));
const inPeriod=(d:DocData,rows:Row[],field:string)=>{const from=s(d.summary?.from);if(!from)return rows;return rows.filter(r=>s(r[field])>=from);};
const short=(v:unknown)=>s(v).slice(0,8).toUpperCase();

export function docTable(id:DocId,d:DocData):DocTable{
 switch(id){
  case "label":{
   const x=d.dispense??handed(d)[0]??null;
    const when=s(x?.handedOverAt)||s((x?.handover as Row[]|undefined)?.[0]?.occurredAt);
   return {head:["Médicament · Medicine","Qté · Qty","Lot · Batch","Exp. · Expiry"],rows:x?[[d.med(x.productCode),s(x.quantity)+" "+s(x.unit),s(x.batchNo)||"—",s(x.expiryDate)||"—"]]:[],note:x?`Délivré · Dispensed ${s(x.handedOverAt)} · Réf. ${short(x.dispenseId)}`:"Aucune dispensation remise · No handed-over dispense"};}
  case "restock":{
   const stock=d.stock??[];
   const hasLevel=stock.some(r=>s(r.reorderLevel)!==""&&Number.isFinite(Number(s(r.reorderLevel))));
   const rows=stock.filter(r=>{const days=daysUntil(r.expiryDate,d.today);const expired=days!==null&&days<0;return expired||!hasLevel||num(r.available)<=num(r.reorderLevel);});
   return {head:["Produit · Product","Lot · Batch","Lieu · Location","Dispo. · Available","Réservé · Reserved","Exp.","Seuil · Level","État · State"],
    rows:rows.map(r=>[d.med(r.productCode),s(r.batchNo),s(r.locationCode)||"—",s(r.available),s(r.reserved),s(r.expiryDate)||"—",s(r.reorderLevel)||"—",s(r.status)]),
    note:hasLevel?undefined:"Aucun seuil de réapprovisionnement défini · No reorder level is set. The list shows the stock read."};}
  case "daily":{
   const fromSummary=(d.summary?.handedRows as Row[]|undefined);
   const rows=fromSummary??inPeriod(d,handed(d),"handedOverAt");
   return {head:["Heure · Time","Patient","Médicament · Medicine","Qté · Qty","Par · By"],
    rows:rows.map(x=>[s(x.occurredAt||x.handedOverAt).slice(11,16),d.person(x.patientRef),d.med(x.productCode),s(x.quantity)+" "+s(x.unit),s(x.handedOverBy)?short(x.handedOverBy):"—"]),
    note:`Médicaments remis · Medicines handed over: ${s(d.summary?.handedEvents??rows.length)} · Ordonnances · Prescriptions: ${s(d.summary?.handedPrescriptions??"—")}`};}
  case "partial":{
   const rows=(d.summary?.partials as Row[]|undefined)??[];
   return {head:["Patient","Médicament · Medicine","Remis / demandé · Given / ordered","État · State"],
    rows:rows.map(r=>[s(r.patientLabel)&&!/^[0-9a-f-]{36}$/i.test(s(r.patientLabel))?s(r.patientLabel):d.person(r.patientRef),d.med(r.productCode),`${s(r.given)} / ${s(r.ordered)} ${s(r.unit)}`,"Partiel · Given in part"])};}
  case "slip":{
   const items=d.rx?.items??[];
   return {head:["Médicament · Medicine","Comment · How"],rows:items.map(i=>[i.medicine,[i.dose,i.route,i.frequency,i.duration].filter(Boolean).join(" · ")||"—"]),
    note:"Revenez si un effet gênant apparaît. · Come back if you feel unwell."};}
  case "controlled":{
   const outs=(d.summary?.controlledOuts as Row[]|undefined)??[];
   const bals=(d.summary?.controlled as Row[]|undefined)??[];
   return {head:["Médicament · Medicine","Lot · Batch","Patient","Sortie · Out","Par · By","Témoin · Witness"],
    rows:[...outs.map(x=>[d.med(x.productCode),s(x.batchNo),d.person(x.patientRef),s(x.quantity)+" "+s(x.unit),s(x.handedOverBy)?short(x.handedOverBy):"—",s(x.witnessId)?short(x.witnessId):"—"]),
     // Stock movements of controlled medicines (receipts, returns, adjustments) with the second person who approved them.
     ...((d.summary?.controlledMoves as Row[]|undefined)??[]).map(x=>[d.med(x.productCode),s(x.batchNo),s(x.movementType)+" · "+(s(x.sourceRef)||s(x.reasonCode)||"—"),(s(x.movementType)==="ADJUST_OUT"?"− ":"+ ")+s(x.quantity)+" "+s(x.unit),s(x.proposedBy)?short(x.proposedBy):"—",s(x.witnessId)?short(x.witnessId):"—"])],
    second:{head:["Médicament · Medicine","Solde actuel · Balance now"],rows:bals.map(b=>[d.med(b.productCode),`${s(b.available)} ${s(b.unit)}`])}};}
  case "moves":{
   return {head:["N°","Type","Médicament · Medicine","Qté · Qty","Motif · Reason","Par · By","État · State"],
    rows:(d.moves??[]).map(m=>[short(m.movementId),s(m.movementType),d.med(m.productCode),s(m.quantity),s(m.reasonCode)||"—",s(m.proposedByName)||(s(m.proposedBy)?short(m.proposedBy):"—"),s(m.status)])};}
  case "expiry":{
   const rows=(d.stock??[]).filter(r=>num(r.onHand)>0).map(r=>({r,days:daysUntil(r.expiryDate,d.today)})).filter(x=>x.days!==null&&(x.days<=90||s(x.r.status)!=="ACTIVE")).sort((a,b)=>(a.days??0)-(b.days??0));
   return {head:["Médicament · Medicine","Lot · Batch","Exp.","Jours · Days","Qté · Qty","État · State"],
    rows:rows.map(x=>[d.med(x.r.productCode),s(x.r.batchNo),s(x.r.expiryDate),x.days===null?"—":String(x.days),s(x.r.onHand)+" "+s(x.r.unit),s(x.r.status)]),
    note:"Les prix ne sont pas enregistrés pour la pharmacie · Prices are not stored for the pharmacy."};}
  case "problems":{
   return {head:["N°","Type","Patient","Faits · What","État · State"],
    rows:(d.exceptions??[]).map(e=>[short(e.exceptionId),s(e.kind),d.person(e.patientRef),s(e.evidence)||s(e.kind),s(e.status)])};}
  case "rxsheet":{
   const items=d.rx?.items??[];
   return {head:["Médicament · Medicine","Dose","Voie · Route","Fréquence · Frequency","Durée · Duration","Qté · Qty"],
    rows:items.map(i=>[i.medicine,i.dose||"—",i.route||"—",i.frequency||"—",i.duration||"—",i.quantity]),
    note:d.rx?`${d.rx.patientLine} · Prescripteur · Prescriber: ${d.rx.prescriber||"—"} · Allergies: ${d.rx.allergy||"—"}`:undefined};}
  case "drugsheet":{
   const code=s(d.drug?.name);
   const rows=(d.stock??[]).filter(b=>d.med(b.productCode)===code||s(b.productCode)===code).map(b=>[s(b.batchNo),s(b.expiryDate)||"—",s(b.available)+" "+s(b.unit),s(b.status)]);
   return {head:["Lot · Batch","Exp.","Disponible · Available","État · State"],rows,
    note:d.drug?`${d.drug.formulation} · ${d.drug.route} · ${d.drug.permittedUse} · ${d.drug.caution}`.replace(/ · $/,""):undefined};}
  case "countsheet":{
   const c=d.count;const lines=(c?.lines as Row[]|undefined)??[];
   return {head:["Médicament · Medicine","Lot · Batch","Lieu · Location","Exp.","Quantité comptée · Counted"],
    rows:lines.map(l=>[d.med(l.productCode),s(l.batchNo),s(l.locationCode),s(l.expiryDate),""]),
    note:c?`${short(c.countId)} · ${s(c.scopeLabel)}`:undefined};}
  case "variance":{
   const c=d.count;const lines=(c?.lines as Row[]|undefined)??[];
   if(!c||s(c.status)==="COUNTING")return {head:["Médicament · Medicine","Lot · Batch","Attendu · Expected","Compté · Counted","Écart · Variance","Motif · Reason"],rows:[],note:"Comptage en cours · Count in progress: quantities hidden."};
   return {head:["Médicament · Medicine","Lot · Batch","Attendu · Expected","Compté · Counted","Écart · Variance","Motif · Reason"],
    rows:lines.map(l=>[d.med(l.productCode),s(l.batchNo),s(l.expectedOnHand),s(l.countedOnHand),s(l.variance),s(l.reasonCode)||"—"]),
    note:`${short(c.countId)} · ${s(c.scopeLabel)} · ${s(c.status)}`};}
  case "shelf":{
   return {head:[],rows:[]};}
 }
}
/** The shelf label's own lines (PH-C3): expired stock is never presented as usable. */
export function shelfLines(d:DocData):{headline:string;lines:string[]}{
 const b=d.batch;if(!b)return {headline:"—",lines:[]};
 const days=daysUntil(b.expiryDate,d.today);
 const headline=days!==null&&days<0?"PÉRIMÉ · EXPIRED":"À UTILISER EN PREMIER · USE FIRST";
 return {headline,lines:[d.med(b.productCode),`Lot · Batch ${s(b.batchNo)}`,`Exp. ${s(b.expiryDate)}${days!==null&&days>=0?` · ${days} jours · days`:""}`,s(b.locationCode)||"—"]};
}
