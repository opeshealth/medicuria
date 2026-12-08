// Office role homes (G-S04): reception, finance, HR, stores, hospital management and system administration.
// Every figure and row comes from an existing authorised BFF read; each read is re-authorised by its owning service.
// A source whose module the server does not let this session open is never requested and its panels are not shown.
// A failed read is never shown as zero or "nothing waiting". No hospital value is hardcoded here.

/** Work area (from the role home URL) -> office dashboard. Clinical areas are owned by sibling dashboards. */
export const OFFICE_AREAS=Object.freeze({M01:"reception",M02:"reception",M19:"finance",M20:"finance",M24:"hr",M21:"stores",M22:"stores",M23:"stores",
 management:"management",M29:"sysadmin",M33:"sysadmin",M39:"sysadmin",M40:"sysadmin"});
export function officeRoleFor(workArea){return (workArea&&Object.hasOwn(OFFICE_AREAS,workArea))?OFFICE_AREAS[workArea]:null;}

// ------------------------------------------------------------------ time
const iso=d=>d.toISOString().replace(/\.\d{3}Z$/,"Z");
/** Local calendar day [start,end) of the browser, as ISO instants. */
export function dayWindow(now=new Date()){
 const start=new Date(now.getFullYear(),now.getMonth(),now.getDate()),end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
 return {start,end,from:iso(start),to:iso(end)};
}
const time=v=>{const t=typeof v==="string"?Date.parse(v):NaN;return Number.isFinite(t)?t:null;};
const isToday=(v,now)=>{const t=time(v),w=dayWindow(now);return t!==null&&t>=w.start.getTime()&&t<w.end.getTime();};
const todayDate=now=>{const p=n=>String(n).padStart(2,"0");return now.getFullYear()+"-"+p(now.getMonth()+1)+"-"+p(now.getDate());};

// ------------------------------------------------------------------ reads
/** login | denied | unavailable | ready. Only a 2xx JSON body is data; 404 from a BFF allow-list means this role cannot use the route. */
export function readPhase(status,body){
 if(status===401)return "login";
 if(status===403||status===404)return "denied";
 if(status<200||status>=300||body===null||body===undefined||typeof body!=="object")return "unavailable";
 return "ready";
}
const LIST_KEYS=["items","wards","tiles","content","rows"];
/** The list in a body, or null when the body is not a recognisable list. */
export function listOf(body,key){
 if(Array.isArray(body))return body;
 if(!body||typeof body!=="object")return null;
 if(key)return Array.isArray(body[key])?body[key]:null;
 const k=LIST_KEYS.find(k=>Array.isArray(body[k]));
 return k?body[k]:null;
}
const totalOf=(body,list)=>{const t=[body?.total,body?.totalElements].find(v=>Number.isSafeInteger(v)&&v>=0);return t??list.length;};
const moreOf=(body,list,cap)=>!!(body?.hasMore||body?.nextCursor||(cap&&list.length>=cap));
const n=v=>typeof v==="number"&&Number.isFinite(v)?v:typeof v==="string"&&/^-?\d+(\.\d+)?$/.test(v)?Number(v):null;
const is=(...statuses)=>row=>statuses.includes(row?.status);

// ------------------------------------------------------------------ money
/** Integer minor units -> text, without floating point. digits come from the hospital's M19 currency settings, else the ISO 4217 exponent. */
export function formatMinor(minor,digits,currency,lang){
 const s=typeof minor==="bigint"?minor.toString():Number.isSafeInteger(minor)?String(minor):null;
 if(s===null||!Number.isInteger(digits)||digits<0||digits>4)return null;
 const neg=s.startsWith("-"),abs=s.replace("-","").padStart(digits+1,"0");
 const whole=abs.slice(0,abs.length-digits).replace(/\B(?=(\d{3})+(?!\d))/g,lang==="fr"?" ":","),frac=digits?abs.slice(abs.length-digits):"";
 return (neg?"-":"")+whole+(frac?(lang==="fr"?",":".")+frac:"")+(currency?" "+currency:"");
}
export function currencyDigits(currency,configured){
 const c=configured?.[currency];if(Number.isInteger(c))return c;
 try{return new Intl.NumberFormat("en",{style:"currency",currency}).resolvedOptions().maximumFractionDigits;}catch{return null;}
}
/** Sums minor amounts per currency; never adds different currencies together. */
export function sumByCurrency(rows,amountKey,currencyKey="currency"){
 const out=new Map();
 for(const r of rows){const a=n(r?.[amountKey]),c=r?.[currencyKey];if(a===null||!Number.isSafeInteger(a)||typeof c!=="string"||!/^[A-Z]{3}$/.test(c))continue;out.set(c,(out.get(c)??0)+a);}
 return [...out.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([currency,minor])=>({currency,minor}));
}
const moneyText=(sums,ctx)=>sums.length?sums.map(s=>formatMinor(s.minor,currencyDigits(s.currency,ctx.digits),s.currency,ctx.lang)).filter(Boolean).join(" · "):null;
const amount=(row,key,ctx,currencyKey="currency")=>{const a=n(row?.[key]),c=row?.[currencyKey];if(a===null||!Number.isSafeInteger(a)||typeof c!=="string")return "";return formatMinor(a,currencyDigits(c,ctx.digits),c,ctx.lang)??"";};

// ------------------------------------------------------------------ words
export const STATUS_TEXT=Object.freeze({
 en:{REQUESTED:"Requested",CONFIRMED:"Confirmed",ARRIVED:"Arrived",FULFILLED:"Seen",CANCELLED:"Cancelled",NO_SHOW:"Did not attend",WAITING:"Waiting",OFFERED:"Offer sent",BOOKED:"Booked",
  DRAFT:"Draft",ISSUED:"Issued",SETTLED:"Settled",OPEN:"Open",VALIDATED:"Validated",SUBMITTED:"Submitted",ADJUDICATED:"Adjudicated",APPEALED:"Appealed",APPROVED:"Approved",DENIED:"Denied",EXPIRED:"Expired",
  REVIEWED:"Reviewed, to publish",SERVICE_DRAFT:"Service draft",SERVICE_REVIEWED:"Service reviewed, to publish",ORDERED:"Ordered",RECEIVED:"Received, to match",
  WORK_DRAFT:"Draft",WORK_OPEN:"Open",WORK_ASSIGNED:"Assigned",WORK_COMPLETE_PENDING_VERIFICATION:"Awaiting verification",MAINTENANCE:"Out of service",
  ACKNOWLEDGED:"Acknowledged",MITIGATING:"Mitigating",MITIGATED:"Mitigated",RESOLVED:"Resolved",PENDING:"Pending",OK:"OK",ATTENTION:"Needs attention",UNKNOWN:"Unknown",FRESH:"Up to date",STALE:"Overdue",MISSING:"Missing",
  CRITICAL:"Critical",HIGH:"High",MEDIUM:"Medium",LOW:"Low",SEV1:"Severity 1",SEV2:"Severity 2",SEV3:"Severity 3",SEV4:"Severity 4"},
 fr:{REQUESTED:"Demandé",CONFIRMED:"Confirmé",ARRIVED:"Arrivé",FULFILLED:"Vu",CANCELLED:"Annulé",NO_SHOW:"Absent",WAITING:"En attente",OFFERED:"Offre envoyée",BOOKED:"Réservé",
  DRAFT:"Brouillon",ISSUED:"Émise",SETTLED:"Soldée",OPEN:"Ouvert",VALIDATED:"Validée",SUBMITTED:"Soumis",ADJUDICATED:"Statuée",APPEALED:"En appel",APPROVED:"Approuvé",DENIED:"Refusé",EXPIRED:"Expiré",
  REVIEWED:"Revu, à publier",SERVICE_DRAFT:"Service en brouillon",SERVICE_REVIEWED:"Service revu, à publier",ORDERED:"Commandé",RECEIVED:"Reçu, à rapprocher",
  WORK_DRAFT:"Brouillon",WORK_OPEN:"Ouvert",WORK_ASSIGNED:"Attribué",WORK_COMPLETE_PENDING_VERIFICATION:"À vérifier",MAINTENANCE:"Hors service",
  ACKNOWLEDGED:"Pris en charge",MITIGATING:"Atténuation en cours",MITIGATED:"Atténué",RESOLVED:"Résolu",PENDING:"En attente",OK:"Conforme",ATTENTION:"À examiner",UNKNOWN:"Inconnu",FRESH:"À jour",STALE:"En retard",MISSING:"Absent",
  CRITICAL:"Critique",HIGH:"Élevée",MEDIUM:"Moyenne",LOW:"Faible",SEV1:"Gravité 1",SEV2:"Gravité 2",SEV3:"Gravité 3",SEV4:"Gravité 4"},
});
/** Known status words in the session language; an unknown code is shown as received, never guessed. */
export function statusText(code,lang){if(typeof code!=="string")return "";const k=STATUS_TEXT[lang]?.[code];if(k)return k;return readable(code);}
/** A code with no translation, as plain words ("NOT_CONFIGURED" -> "Not configured"); never invents a meaning. */
export function readable(code){if(typeof code!=="string")return "";const w=code.trim().replace(/[_\-.]+/g," ").replace(/\s+/g," ").toLowerCase();return w?w.charAt(0).toUpperCase()+w.slice(1):"";}
// ctx.when, when given, is the hospital date format (M29 profile); otherwise a readable fallback.
const fmt=(ctx,v,opts,kind)=>{const t=time(v);if(t!==null&&typeof ctx.when==="function"){try{const s=ctx.when(v,kind);if(s&&s!=="—")return s;}catch{}}if(t===null)return "";try{return new Intl.DateTimeFormat(ctx.lang==="fr"?"fr":"en-GB",opts).format(new Date(t));}catch{return "";}};
export const showTime=(ctx,v)=>fmt(ctx,v,{hour:"2-digit",minute:"2-digit"},"time");
export const showDate=(ctx,v)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)?fmt(ctx,v+"T12:00:00Z",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"},"day"):fmt(ctx,v,{day:"numeric",month:"short",year:"numeric"},"date");
export const showDateTime=(ctx,v)=>fmt(ctx,v,{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"},"datetime");
const L=(en,fr)=>({en,fr});

// ------------------------------------------------------------------ dashboards
// A source: {id,module,url(now)}; optional "each" makes one follow-up read per row the parent returns (bounded).
// urgent: {id,from:[sources],count(d,ctx)->{n,more}|null,text,target}. tiles: {id,from,label,value(d,ctx)->{value,hint?,tone?,badge?}}.
// panels: {id,from,title,target,rows(d,ctx),columns:[{key,label,numeric?,cell(row,ctx)->string|{badge,tone}}],rowTone?,span}.
const at=(d,id)=>d[id];
/** The list of a ready source; throws on an unrecognisable body so derive() reports it as unavailable, never as zero. */
const items=(d,id,key)=>{const l=listOf(at(d,id),key);if(!l)throw new TypeError("not_a_list:"+id);return l;};
const count=(list,body,cap)=>({n:totalOf(body,list),more:moreOf(body,list,cap)});
const len=(list,more=false)=>({n:list.length,more});

const RECEPTION={
 id:"reception",title:L("Reception and registration","Accueil et admissions"),
 sources:[
  {id:"day",module:"M02",url:now=>{const w=dayWindow(now);return "/api/scheduling/proxy/appointments/day?from="+encodeURIComponent(w.from)+"&to="+encodeURIComponent(w.to)+"&limit=100";}},
  {id:"waitlist",module:"M02",url:()=>"/api/scheduling/proxy/waitlist/page?limit=100"},
  {id:"provisional",module:"M01",url:()=>"/api/registry/proxy/provisional-worklist"},
 ],
 actions:[{screen:"M01-S02",...L("Register a new patient","Enregistrer un nouveau patient")},{screen:"M02-S02",...L("Book an appointment","Prendre un rendez-vous")},{screen:"M01-S01",...L("Find a patient","Rechercher un patient")},
  {screen:"M02-S03",...L("Confirm arrival","Confirmer l’arrivée")},{screen:"M02-S01",...L("Find slot","Trouver un créneau")},{screen:"M02-S04",...L("Review waitlist","Examiner la liste d’attente")}],
 lead:{M01:["M01-S01","M01-S02","M02-S03"],M02:["M02-S02","M02-S01","M02-S04"]},
 urgent:[
  {id:"late",from:["day"],target:"M02-S01",text:L("{n} expected patients are past their appointment time","{n} patients attendus ont dépassé l’heure de leur rendez-vous"),one:L("1 expected patient is past their appointment time","1 patient attendu a dépassé l’heure de son rendez-vous"),
   count:(d,ctx)=>len(items(d,"day").filter(r=>is("REQUESTED","CONFIRMED")(r)&&time(r.startsAt)!==null&&time(r.startsAt)<ctx.now.getTime()),!!at(d,"day").hasMore)},
  {id:"provisional",from:["provisional"],target:"M01-S01",text:L("{n} provisional identities to resolve","{n} identités provisoires à régulariser"),one:L("1 provisional identity to resolve","1 identité provisoire à régulariser"),count:d=>len(items(d,"provisional"))},
 ],
 tiles:[
  {id:"today",from:["day"],target:"M02-S01",label:L("Appointments today","Rendez-vous du jour"),value:d=>({value:at(d,"day").total??items(d,"day").length})},
  {id:"expected",from:["day"],label:L("Still expected","Encore attendus"),value:d=>{const c=at(d,"day").statusCounts??{};return {value:(n(c.REQUESTED)??0)+(n(c.CONFIRMED)??0)};}},
  {id:"arrived",from:["day"],label:L("Arrived","Arrivés"),value:d=>{const c=at(d,"day").statusCounts??{};return {value:(n(c.ARRIVED)??0)+(n(c.FULFILLED)??0),hint:L("Including patients already seen","Y compris les patients déjà vus")};}},
  {id:"noshow",from:["day"],label:L("Did not attend","Absents"),value:d=>{const v=n((at(d,"day").statusCounts??{}).NO_SHOW)??0;return {value:v,tone:v>0?"warning":undefined,badge:v>0?L("Follow up","À relancer"):undefined};}},
  {id:"waiting",from:["waitlist"],target:"M02-S04",label:L("On the waiting list","Sur la liste d’attente"),value:d=>{const l=items(d,"waitlist").filter(is("WAITING","OFFERED"));return {value:l.length,more:!!at(d,"waitlist").nextCursor};}},
  {id:"provisional",from:["provisional"],target:"M01-S01",label:L("Provisional identities","Identités provisoires"),value:d=>({value:items(d,"provisional").length})},
 ],
 panels:[
  {id:"checkin",from:["day"],span:6,target:"M02-S01",title:L("Check-in queue","File d’accueil"),description:L("Today’s booked patients who have not arrived yet, earliest first.","Patients du jour pas encore arrivés, par heure de rendez-vous."),
   empty:L("Everyone booked for today has arrived or been closed.","Tous les patients du jour sont arrivés ou leur rendez-vous est clos."),
   rows:d=>items(d,"day").filter(is("REQUESTED","CONFIRMED")),rowTone:(r,ctx)=>time(r.startsAt)!==null&&time(r.startsAt)<ctx.now.getTime()?"urgent":undefined,
   columns:[{key:"time",label:L("Time","Heure"),cell:(r,ctx)=>showTime(ctx,r.startsAt)},{key:"resource",label:L("Clinic or resource","Consultation ou ressource"),cell:r=>r.resourceCode??""},
    {key:"status",label:L("Status","Statut"),cell:(r,ctx)=>time(r.startsAt)<ctx.now.getTime()?{badge:L("Late","En retard")[ctx.lang]+" · "+statusText(r.status,ctx.lang),tone:"urgent"}:{badge:statusText(r.status,ctx.lang),tone:r.status==="CONFIRMED"?"good":"info"}}]},
  {id:"arrivals",from:["day"],span:6,target:"M02-S01",title:L("Arrivals today","Arrivées du jour"),empty:L("No patient has arrived yet today.","Aucun patient n’est encore arrivé aujourd’hui."),
   rows:d=>items(d,"day").filter(is("ARRIVED","FULFILLED")),
   columns:[{key:"time",label:L("Booked for","Prévu à"),cell:(r,ctx)=>showTime(ctx,r.startsAt)},{key:"resource",label:L("Clinic or resource","Consultation ou ressource"),cell:r=>r.resourceCode??""},{key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:"good"})}]},
  {id:"waitlist",from:["waitlist"],span:6,target:"M02-S04",title:L("Waiting list","Liste d’attente"),empty:L("Nobody is on the waiting list.","Personne n’est sur la liste d’attente."),
   rows:d=>items(d,"waitlist").filter(is("WAITING","OFFERED")),
   columns:[{key:"since",label:L("Waiting since","En attente depuis"),cell:(r,ctx)=>showDate(ctx,r.created_at)},{key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:r.status==="OFFERED"?"warning":"info"})},
    {key:"expires",label:L("Offer expires","Fin de l’offre"),cell:(r,ctx)=>r.offer_expires_at?showDateTime(ctx,r.offer_expires_at):"—"}]},
  {id:"provisional",from:["provisional"],span:6,target:"M01-S01",title:L("Provisional identities to resolve","Identités provisoires à régulariser"),empty:L("No provisional identity is waiting.","Aucune identité provisoire en attente."),
   rows:d=>items(d,"provisional"),
   columns:[{key:"recorded",label:L("Recorded","Enregistrée"),cell:(r,ctx)=>showDateTime(ctx,r.recordedAt)},{key:"reason",label:L("Reason","Motif"),cell:r=>readable(r.reason)},{key:"newborn",label:L("Linked to mother","Liée à la mère"),cell:(r,ctx)=>r.motherPatientId?L("Yes","Oui")[ctx.lang]:L("No","Non")[ctx.lang]}]},
 ],
};

const CLAIM_ORDER=["DRAFT","VALIDATED","SUBMITTED","APPEALED","ADJUDICATED","SETTLED","CANCELLED"];
const FINANCE={
 id:"finance",title:L("Billing, cashier and insurance","Facturation, caisse et assurance"),
 sources:[
  {id:"currencies",module:"M19",url:()=>"/api/m19/proxy/config/currencies",quiet:true},
  {id:"statements",module:"M19",url:()=>"/api/m19/proxy/ledger/statements",quiet:true},
  {id:"unpaidQueue",module:"M19",url:()=>"/api/m19/proxy/worklists/unpaid",quiet:true},
  {id:"patientDebt",module:"M19",url:()=>"/api/m19/proxy/worklists/patient-debt",quiet:true},
  {id:"invoices",module:"M19",url:()=>"/api/m19/proxy/invoices?status=ISSUED&limit=100"},
  {id:"payments",module:"M19",url:()=>"/api/m19/proxy/payments"},
  {id:"disputes",module:"M19",url:()=>"/api/m19/proxy/disputes"},
  {id:"refunds",module:"M19",url:()=>"/api/m19/proxy/refunds?status=REQUESTED"},
  {id:"claims",module:"M20",url:()=>"/api/insurance/proxy/claims?limit=100"},
  {id:"auths",module:"M20",url:()=>"/api/insurance/proxy/authorizations?limit=100"},
 ],
 actions:[{screen:"M19-S04",...L("Take a payment","Encaisser un paiement")},{screen:"M19-S01",key:"M19-folios",query:"tab=folios",...L("Inpatient debt & folios","Encours & folios patients")},{screen:"M19-S03",...L("Review and issue invoices","Vérifier et émettre les factures")},
  {screen:"M19-S01",key:"M19-ledger",query:"tab=ledger",...L("SYSCOHADA Ledger & Reports","Comptabilité SYSCOHADA & États")},
  {screen:"M19-S01",key:"M19-expenses",query:"tab=expenses",...L("Expenses, Aging & Bank Rec.","Dépenses, Balance âgée & Rapprochement")},
  {screen:"M19-S01",key:"M19-verify",query:"tab=verify",...L("Verify QR / Document","Vérifier QR / Document")},
  {screen:"M20-S04",...L("Prepare a claim","Préparer une demande de remboursement")},{screen:"M20-S02",...L("Request a prior authorisation","Demander un accord préalable")},
  {screen:"M19-S07",...L("Review unreconciled transactions","Examiner les transactions non rapprochées")},{screen:"M20-S06",...L("Review denials and settlements","Examiner les refus et règlements")},
  {screen:"M28-S04",...L("Run a report","Lancer un rapport")},{screen:"M20-S01",...L("Check eligibility","Vérifier l’éligibilité")}],
 lead:{M19:["M19-S04","M19-folios","M19-ledger","M19-expenses","M19-verify"],M20:["M20-S01","M20-S04","M20-S06"]},
 urgent:[
  {id:"lookup",from:["payments"],target:"M19-S04",text:L("{n} payments have an unknown outcome and need a lookup","{n} paiements ont un résultat inconnu et doivent être vérifiés"),one:L("1 payment has an unknown outcome and needs a lookup","1 paiement a un résultat inconnu et doit être vérifié"),count:d=>len(items(d,"payments").filter(is("UNKNOWN_PENDING_LOOKUP")))},
  {id:"disputes",from:["disputes"],target:"M19-S03",text:L("{n} invoice disputes are open","{n} contestations de facture sont ouvertes"),one:L("1 invoice dispute is open","1 contestation de facture est ouverte"),count:d=>len(items(d,"disputes").filter(is("OPEN")))},
  {id:"overdue",from:["auths"],target:"M20-S03",text:L("{n} prior authorisations are past the payer’s response time","{n} accords préalables ont dépassé le délai de réponse de l’assureur"),one:L("1 prior authorisation is past the payer’s response time","1 accord préalable a dépassé le délai de réponse de l’assureur"),count:d=>len(items(d,"auths").filter(r=>r.overdue===true))},
 ],
 tiles:[
  {id:"inpatientWip",from:["patientDebt"],target:"M19-S01",query:"tab=folios",label:L("Inpatient WIP debt (4181)","Encours hospitalisés (4181)"),value:(d,ctx)=>{const r=at(d,"patientDebt");const s=r?.summary;const cur=r?.currency||"XAF";if(!s)return null;const wip=formatMinor(s.totalWipMinor??0,currencyDigits(cur,ctx.digits),cur,ctx.lang);const net=formatMinor(s.totalNetOutstandingMinor??0,currencyDigits(cur,ctx.digits),cur,ctx.lang);return {value:wip??String(s.totalWipMinor??0),tone:(s.unclearInpatientCount??0)>0?"warning":undefined,badge:(s.unclearInpatientCount??0)>0?L(`${s.unclearInpatientCount} uncleared`,`${s.unclearInpatientCount} non soldés`):undefined,hint:L(`${s.admittedCount??0} admitted · Net debt: ${net??""}`,`${s.admittedCount??0} hospitalisés · Net dû : ${net??""}`)[ctx.lang]};}},
  {id:"treasury",from:["statements"],target:"M19-S01",query:"tab=ledger",label:L("Treasury balance (Cl. 5)","Trésorerie totale (Cl. 5)"),value:(d,ctx)=>{const s=at(d,"statements");const t=s?.treasury;const cur=s?.currency||"XAF";if(!t)return null;const txt=formatMinor(t.totalTreasuryMinor,currencyDigits(cur,ctx.digits),cur,ctx.lang);return {value:txt??String(t.totalTreasuryMinor),hint:L("Cash + Bank + MoMo","Caisse + Banque + MoMo")[ctx.lang]};}},
  {id:"netIncome",from:["statements"],target:"M19-S01",query:"tab=ledger",label:L("Net income (SYSCOHADA 131)","Résultat net (SYSCOHADA 131)"),value:(d,ctx)=>{const s=at(d,"statements");const is=s?.incomeStatement;const cur=s?.currency||"XAF";if(!is)return null;const txt=formatMinor(is.netIncomeMinor,currencyDigits(cur,ctx.digits),cur,ctx.lang);return {value:txt??String(is.netIncomeMinor),tone:Number(is.netIncomeMinor)<0?"warning":undefined,hint:L("Revenues minus expenses","Produits moins charges")[ctx.lang]};}},
  {id:"open",from:["invoices"],target:"M19-S03",label:L("Open invoices","Factures ouvertes"),value:(d,ctx)=>{const l=items(d,"invoices");return {value:l.length,more:l.length>=100,hint:moneyText(sumByCurrency(l,"patientDueMinor"),ctx)?L("Patient balance due: ","Reste dû par les patients : ")[ctx.lang]+moneyText(sumByCurrency(l,"patientDueMinor"),ctx):undefined};}},
  {id:"paid",from:["payments"],target:"M19-S04",label:L("Payments today","Paiements du jour"),value:(d,ctx)=>{const l=items(d,"payments").filter(r=>r.status==="CONFIRMED"&&isToday(r.createdAt,ctx.now));const all=items(d,"payments");
   return {value:l.length,more:all.length>=200&&isToday(all[all.length-1]?.createdAt,ctx.now),hint:moneyText(sumByCurrency(l,"amountMinor"),ctx)?L("Collected: ","Encaissé : ")[ctx.lang]+moneyText(sumByCurrency(l,"amountMinor"),ctx):undefined};}},
  {id:"disputes",from:["disputes"],target:"M19-S03",label:L("Open disputes","Contestations ouvertes"),value:d=>{const v=items(d,"disputes").filter(is("OPEN")).length;return {value:v,tone:v?"urgent":undefined,badge:v?L("Resolve","À traiter"):undefined};}},
  {id:"refunds",from:["refunds"],target:"M19-S06",label:L("Refunds awaiting a decision","Remboursements à décider"),value:d=>({value:items(d,"refunds").length})},
  {id:"claims",from:["claims"],target:"M20-S05",label:L("Claims awaiting the payer","Demandes en attente de l’assureur"),value:d=>({value:items(d,"claims").filter(is("SUBMITTED","APPEALED")).length,more:items(d,"claims").length>=100})},
  {id:"auths",from:["auths"],target:"M20-S03",label:L("Prior authorisations pending","Accords préalables en attente"),value:d=>{const l=items(d,"auths").filter(is("SUBMITTED")),o=l.filter(r=>r.overdue===true).length;return {value:l.length,tone:o?"urgent":undefined,badge:o?L(o+" overdue",o+" en retard"):undefined};}},
 ],
 panels:[
  {id:"paymentQueue",from:["unpaidQueue"],span:8,target:"M19-S04",title:L("Cashier payment queue","File d’encaissement"),description:L("Prescribed medications, lab panels, imaging requests, and open bills ready for payment.","Ordonnances, bilans de laboratoire, demandes d’imagerie et factures prêtes pour encaissement."),empty:L("No pending payment request in the queue.","Aucune demande de paiement en attente."),
   rows:d=>items(d,"unpaidQueue"),key:r=>r.invoiceId,
   columns:[
    {key:"origin",label:L("Origin","Origine"),cell:(r,ctx)=>{const c=String(r.orderCategory||"INVOICE");const lbl=c==="MEDICATION"?L("Medication","Médicaments"):c==="LAB_TEST"?L("Lab","Laboratoire"):c==="IMAGING"?L("Imaging","Imagerie"):c==="CONSULTATION"?L("Consultation","Consultation"):L("Invoice","Facture");return {badge:lbl[ctx.lang],tone:c==="LAB_TEST"?"warning":c==="IMAGING"?"good":"info"};}},
    {key:"item",label:L("Prescribed item / order","Prestation / ordonnance"),cell:r=>r.orderSummary??r.invoiceNumber??""},
    {key:"number",label:L("Ref.","Réf."),cell:r=>r.invoiceNumber??""},
    {key:"due",label:L("Balance due","Solde dû"),numeric:true,cell:(r,ctx)=>amount(r,"patientDueMinor",ctx)},
    {key:"outstandingDebt",label:L("Outstanding Debt","Dette en cours"),numeric:true,cell:(r,ctx)=>amount(r,"outstandingDebtMinor",ctx)||amount(r,"patientDueMinor",ctx)},
   ]},
  {id:"patientDebt",from:["patientDebt"],span:8,target:"M19-S01",query:"tab=folios",title:L("Inpatient debt & folios","Encours & folios patients"),description:L("Live unbilled inpatient care (SYSCOHADA 4181), issued bills (4111), and advance deposits (4191).","Soins hospitalisés en cours (SYSCOHADA 4181), factures émises (4111) et avances (4191) en temps réel."),empty:L("No active patient folio found.","Aucun folio patient actif."),
   rows:d=>items(d,"patientDebt"),key:r=>r.accountId,rowTone:r=>r.isAdmitted&&!r.cleared&&Number(r.netPayableMinor??0)>0?"warning":undefined,
   columns:[
    {key:"wardBed",label:L("Ward / Bed","Service / Lit"),cell:r=>[r.wardCode,r.bedCode].filter(Boolean).join(" · ")||"—"},
    {key:"wip",label:L("WIP (4181)","En-cours (4181)"),numeric:true,cell:(r,ctx)=>amount(r,"unbilledWipMinor",ctx)},
    {key:"billed",label:L("Billed (4111)","Facturé (4111)"),numeric:true,cell:(r,ctx)=>amount(r,"billedDueMinor",ctx)},
    {key:"outstandingDebt",label:L("Outstanding Debt (4181+4111)","Dette en cours (4181+4111)"),numeric:true,cell:(r,ctx)=>amount(r,"outstandingDebtMinor",ctx)},
    {key:"advances",label:L("Advances (4191)","Avances (4191)"),numeric:true,cell:(r,ctx)=>amount(r,"depositsHeldMinor",ctx)},
    {key:"net",label:L("Net payable","Net à payer"),numeric:true,cell:(r,ctx)=>amount(r,"netPayableMinor",ctx)},
    {key:"clearance",label:L("Clearance","Quitus"),cell:(r,ctx)=>r.cleared?{badge:L("Cleared","Validé")[ctx.lang],tone:"good"}:{badge:L("Uncleared","Non soldé")[ctx.lang],tone:"warning"}},
   ]},
  {id:"invoices",from:["invoices"],span:8,target:"M19-S03",title:L("Open invoices","Factures ouvertes"),description:L("Issued invoices not yet settled, newest first.","Factures émises non soldées, les plus récentes d’abord."),empty:L("No issued invoice is waiting for payment.","Aucune facture émise n’attend de paiement."),
   rows:d=>items(d,"invoices"),rowTone:r=>r.disputeOpen?"warning":undefined,
   columns:[{key:"number",label:L("Invoice","Facture"),cell:r=>r.invoiceNumber??""},{key:"issued",label:L("Issued","Émise le"),cell:(r,ctx)=>showDate(ctx,r.issuedAt)},
    {key:"total",label:L("Total","Total"),numeric:true,cell:(r,ctx)=>amount(r,"totalMinor",ctx)},{key:"due",label:L("Patient due","Dû par le patient"),numeric:true,cell:(r,ctx)=>amount(r,"patientDueMinor",ctx)},
    {key:"flag",label:L("Status","Statut"),cell:(r,ctx)=>r.disputeOpen?{badge:L("Disputed","Contestée")[ctx.lang],tone:"warning"}:{badge:statusText(r.status,ctx.lang),tone:"info"}}]},
  {id:"claims",from:["claims"],span:4,target:"M20-S05",title:L("Claims by status","Demandes par statut"),empty:L("No claim has been prepared yet.","Aucune demande n’a encore été préparée."),
   rows:d=>{const m=new Map();for(const r of items(d,"claims")){const s=r.status;const e=m.get(s)??{status:s,count:0,rows:[]};e.count++;e.rows.push(r);m.set(s,e);}
    const i=s=>{const k=CLAIM_ORDER.indexOf(s);return k<0?99:k;};return [...m.values()].sort((a,b)=>i(a.status)-i(b.status));},
   key:r=>r.status,
   columns:[{key:"status",label:L("Status","Statut"),cell:(r,ctx)=>statusText(r.status,ctx.lang)},{key:"count",label:L("Claims","Demandes"),numeric:true,cell:r=>String(r.count)},
    {key:"total",label:L("Amount claimed","Montant demandé"),numeric:true,cell:(r,ctx)=>moneyText(sumByCurrency(r.rows,"total_minor"),ctx)??""}]},
  {id:"disputes",from:["disputes","refunds"],span:6,target:"M19-S06",title:L("Disputes and refunds","Contestations et remboursements"),empty:L("No open dispute or refund request.","Aucune contestation ni demande de remboursement en cours."),
   rows:d=>[...(d.disputes?items(d,"disputes").filter(is("OPEN")).map(r=>({kind:"dispute",key:r.disputeId,at:r.raisedAt,reason:r.reason,status:r.status})):[]),
    ...(d.refunds?items(d,"refunds").map(r=>({kind:"refund",key:r.refundId,at:r.requestedAt,reason:r.reason,status:r.status,amountMinor:r.amountMinor,currency:r.currency})):[])].sort((a,b)=>(time(b.at)??0)-(time(a.at)??0)),
   key:r=>r.kind+r.key,
   columns:[{key:"kind",label:L("Type","Type"),cell:(r,ctx)=>({badge:r.kind==="dispute"?L("Dispute","Contestation")[ctx.lang]:L("Refund","Remboursement")[ctx.lang],tone:r.kind==="dispute"?"warning":"info"})},
    {key:"at",label:L("Raised","Ouvert le"),cell:(r,ctx)=>showDateTime(ctx,r.at)},{key:"reason",label:L("Reason","Motif"),cell:r=>r.reason??""},{key:"amount",label:L("Amount","Montant"),numeric:true,cell:(r,ctx)=>r.kind==="refund"?amount(r,"amountMinor",ctx):"—"}]},
  {id:"auths",from:["auths"],span:6,target:"M20-S03",title:L("Prior authorisations","Accords préalables"),empty:L("No prior authorisation is in progress.","Aucun accord préalable en cours."),
   rows:d=>items(d,"auths").filter(is("DRAFT","SUBMITTED")),rowTone:r=>r.overdue?"urgent":undefined,
   columns:[{key:"period",label:L("Care period","Période de soins"),cell:(r,ctx)=>showDate(ctx,r.requested_from)+" – "+showDate(ctx,r.requested_to)},{key:"estimate",label:L("Estimate","Estimation"),numeric:true,cell:(r,ctx)=>amount(r,"estimate_minor",ctx)},
    {key:"due",label:L("Response due","Réponse attendue"),cell:(r,ctx)=>r.response_due_at?showDateTime(ctx,r.response_due_at):"—"},
    {key:"status",label:L("Status","Statut"),cell:(r,ctx)=>r.overdue?{badge:L("Overdue","En retard")[ctx.lang],tone:"urgent"}:{badge:statusText(r.status,ctx.lang),tone:"info"}}]},
 ],
};

const HR={
 id:"hr",title:L("Human resources","Ressources humaines"),
 sources:[
  {id:"leave",module:"M24",url:()=>"/api/hr/proxy/leave-requests?status=SUBMITTED&size=25"},
  {id:"changes",module:"M24",url:()=>"/api/hr/proxy/changes?status=REQUESTED&size=25"},
  {id:"bank",module:"M24",feature:"M24.pay",url:()=>"/api/hr/proxy/payment-account-changes?status=REQUESTED&size=25"},
  {id:"rosters",module:"M24",url:()=>"/api/hr/proxy/rosters?size=25"},
  {id:"checks",module:"M24",parent:"rosters",max:6,
   each:(body,now)=>(listOf(body)??[]).filter(r=>["DRAFT","SUBMITTED","PUBLISHED"].includes(r.status)&&typeof r.period_end==="string"&&r.period_end>=todayDate(now)).map(r=>({key:r.id,row:r,url:"/api/hr/proxy/rosters/"+encodeURIComponent(r.id)+"/check"}))},
  {id:"overlaps",module:"M24",feature:"M24.attendance",url:()=>"/api/hr/proxy/attendance/overlaps"},
  {id:"payroll",module:"M24",feature:"M24.pay",url:()=>"/api/hr/proxy/payroll-runs?size=25"},
 ],
 actions:[{screen:"M24-S04",...L("Review attendance and leave","Revoir présences et congés")},{screen:"M24-S03",...L("Open the staff roster","Ouvrir le planning")},{screen:"M24-S02",...L("Open an employment record","Ouvrir un dossier d’emploi")},
  {screen:"M24-S05",...L("Open payroll runs","Ouvrir les cycles de paie")},{screen:"M24-S01",...L("Open staff profile","Ouvrir le profil")}],
 lead:{M24:["M24-S01","M24-S03","M24-S05"]},
 urgent:[
  {id:"bank",from:["bank"],target:"M24-S02",text:L("{n} payment account changes need a second person to approve","{n} changements de compte de paiement attendent une seconde approbation"),one:L("1 payment account change needs a second person to approve","1 changement de compte de paiement attend une seconde approbation"),count:d=>count(items(d,"bank"),at(d,"bank"))},
  {id:"gaps",from:["checks"],target:"M24-S03",text:L("{n} unfilled shifts in current rosters","{n} postes non pourvus dans les plannings en cours"),one:L("1 unfilled shift in current rosters","1 poste non pourvu dans les plannings en cours"),count:d=>{const c=at(d,"checks");const v=c.results.reduce((s,x)=>s+(n(x.body?.vacancies)??0),0);return {n:v,more:c.partial};}},
  {id:"overlaps",from:["overlaps"],target:"M24-S04",text:L("{n} overlapping attendance records to review","{n} pointages qui se chevauchent à revoir"),one:L("1 overlapping attendance record to review","1 pointage qui se chevauche à revoir"),count:d=>count(items(d,"overlaps"),at(d,"overlaps"))},
 ],
 tiles:[
  {id:"leave",from:["leave"],target:"M24-S04",label:L("Leave requests to decide","Demandes de congé à décider"),value:d=>({value:totalOf(at(d,"leave"),items(d,"leave"))})},
  {id:"changes",from:["changes"],target:"M24-S02",label:L("Record changes to approve","Modifications à approuver"),value:d=>({value:totalOf(at(d,"changes"),items(d,"changes"))})},
  {id:"bank",from:["bank"],target:"M24-S02",label:L("Payment account changes","Changements de compte de paiement"),value:d=>{const v=totalOf(at(d,"bank"),items(d,"bank"));return {value:v,tone:v?"urgent":undefined,badge:v?L("Second approval","Seconde approbation"):undefined};}},
  {id:"gaps",from:["checks"],target:"M24-S03",label:L("Unfilled shifts","Postes non pourvus"),value:d=>{const c=at(d,"checks");const v=c.results.reduce((s,x)=>s+(n(x.body?.vacancies)??0),0);
   return {value:v,more:c.partial,tone:v?"warning":undefined,badge:v?L("Roster gaps","Trous de planning"):undefined,hint:L("Current and upcoming rosters","Plannings en cours et à venir")};}},
  {id:"review",from:["rosters"],target:"M24-S03",label:L("Rosters awaiting review","Plannings à revoir"),value:d=>({value:items(d,"rosters").filter(is("SUBMITTED")).length})},
  {id:"payroll",from:["payroll"],target:"M24-S05",label:L("Payroll runs awaiting approval","Cycles de paie à approuver"),value:d=>{const v=items(d,"payroll").filter(is("DRAFT","SUBMITTED","PENDING")).length;return {value:v,tone:v?"warning":undefined,badge:v?L("Approve","À approuver"):undefined};}},
 ],
 panels:[
  {id:"leave",from:["leave"],span:6,target:"M24-S04",title:L("Leave requests","Demandes de congé"),empty:L("No leave request is waiting for a decision.","Aucune demande de congé n’attend de décision."),rows:d=>items(d,"leave"),
   columns:[{key:"staff",label:L("Staff","Agent"),cell:r=>[r.staff_number,r.family_name].filter(Boolean).join(" · ")},{key:"type",label:L("Leave type","Type de congé"),cell:r=>r.leave_type??""},
    {key:"dates",label:L("Dates","Dates"),cell:(r,ctx)=>showDate(ctx,r.from_date)+" – "+showDate(ctx,r.to_date)},{key:"days",label:L("Days","Jours"),numeric:true,cell:r=>r.days==null?"":String(r.days)}]},
  {id:"changes",from:["changes"],span:6,target:"M24-S02",title:L("Record changes to approve","Modifications de dossier à approuver"),empty:L("No staff record change is waiting.","Aucune modification de dossier en attente."),rows:d=>items(d,"changes"),
   columns:[{key:"staff",label:L("Staff","Agent"),cell:r=>[r.staff_number,r.family_name].filter(Boolean).join(" · ")},{key:"kind",label:L("Change","Modification"),cell:(r,ctx)=>statusText(r.kind,ctx.lang)},{key:"effective",label:L("Effective","Effet le"),cell:(r,ctx)=>showDate(ctx,r.effective_date)}]},
  {id:"bank",from:["bank"],span:6,target:"M24-S02",title:L("Payment account changes","Changements de compte de paiement"),description:L("Only the masked account is shown. A different person must approve.","Seul le compte masqué est affiché. Une autre personne doit approuver."),
   empty:L("No payment account change is waiting.","Aucun changement de compte en attente."),rows:d=>items(d,"bank"),
   columns:[{key:"staff",label:L("Staff","Agent"),cell:r=>[r.staff_number,r.family_name].filter(Boolean).join(" · ")},{key:"account",label:L("New account","Nouveau compte"),cell:r=>r.account_mask??""},{key:"requested",label:L("Requested","Demandé le"),cell:(r,ctx)=>showDateTime(ctx,r.created_at)}]},
  {id:"gaps",from:["checks"],span:6,target:"M24-S03",title:L("Roster gaps","Trous de planning"),empty:L("No current or upcoming roster.","Aucun planning en cours ou à venir."),
   rows:d=>at(d,"checks").results.map(x=>({key:x.key,...x.row,vacancies:n(x.body?.vacancies),problems:Array.isArray(x.body?.problems)?x.body.problems.length:null,failed:!x.body})),
   rowTone:r=>r.failed?"warning":r.vacancies?"warning":undefined,
   columns:[{key:"dept",label:L("Department","Service"),cell:r=>r.department_code??""},{key:"period",label:L("Period","Période"),cell:(r,ctx)=>showDate(ctx,r.period_start)+" – "+showDate(ctx,r.period_end)},
    {key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:"info"})},
    {key:"open",label:L("Unfilled shifts","Postes non pourvus"),numeric:true,cell:(r,ctx)=>r.failed?L("Not read","Non lu")[ctx.lang]:String(r.vacancies??"")},
    {key:"problems",label:L("Rule problems","Écarts aux règles"),numeric:true,cell:r=>r.problems==null?"":String(r.problems)}]},
  {id:"payroll",from:["payroll"],span:6,target:"M24-S05",title:L("Payroll runs and approvals","Cycles de paie et approbations"),empty:L("No payroll run is currently open.","Aucun cycle de paie n’est actuellement ouvert."),
   rows:d=>items(d,"payroll"),
   columns:[{key:"period",label:L("Pay period","Période de paie"),cell:(r,ctx)=>r.period_label??r.periodLabel??(r.period_start?showDate(ctx,r.period_start)+" – "+showDate(ctx,r.period_end):r.id??"")},
    {key:"staffCount",label:L("Staff","Effectif"),numeric:true,cell:r=>r.staff_count==null&&r.staffCount==null?"—":String(r.staff_count??r.staffCount)},
    {key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status??"DRAFT",ctx.lang),tone:r.status==="APPROVED"?"good":r.status==="SUBMITTED"?"warning":"info"})}]},
 ],
};

const STORES={
 id:"stores",title:L("Stores, procurement and maintenance","Magasin, achats et maintenance"),
 sources:[
  {id:"reorder",module:"M22",url:()=>"/api/operations/proxy/M22/stores/reports/reorder?limit=100"},
  {id:"stock",module:"M22",url:()=>"/api/operations/proxy/M22/items?limit=100"},
  {id:"procurement",module:"M21",url:()=>"/api/operations/proxy/M21/items?limit=100"},
  {id:"inspections",module:"M23",url:()=>"/api/operations/proxy/M23/maintenance/inspections/pending?limit=50"},
  {id:"assets",module:"M23",url:()=>"/api/operations/proxy/M23/items?limit=100"},
 ],
 actions:[{screen:"M22-S03",...L("Issue stock","Délivrer du stock")},{screen:"M22-S02",...L("Receive stock","Réceptionner du stock")},{screen:"M21-S02",...L("Raise a requisition","Créer une demande d’achat")},{screen:"M23-S03",...L("Open work orders","Ouvrir les ordres de travail")},
  {screen:"M21-S03",...L("Review approval","Examiner l’approbation")},{screen:"M21-S04",...L("Open purchase order","Ouvrir le bon de commande")},{screen:"M22-S05",...L("Count stock","Compter le stock")},
  {screen:"M23-S04",...L("Record maintenance","Enregistrer la maintenance")},{screen:"M23-S05",...L("Review service return","Examiner la remise en service")}],
 lead:{M21:["M21-S02","M21-S03","M21-S04"],M22:["M22-S02","M22-S03","M22-S05"],M23:["M23-S03","M23-S04","M23-S05"]},
 urgent:[
  {id:"low",from:["reorder"],target:"M22-S01",text:L("{n} stock items are at or below their reorder point","{n} articles sont au seuil de réapprovisionnement ou en dessous"),one:L("1 stock item is at or below its reorder point","1 article est au seuil de réapprovisionnement ou en dessous"),count:d=>len(items(d,"reorder").filter(r=>r.belowReorderPoint===true),items(d,"reorder").length>=100)},
  {id:"inspections",from:["inspections"],target:"M23-S05",text:L("{n} completed work orders are waiting for your inspection","{n} interventions terminées attendent votre inspection"),one:L("1 completed work order is waiting for your inspection","1 intervention terminée attend votre inspection"),count:d=>len(items(d,"inspections"),items(d,"inspections").length>=50)},
 ],
 tiles:[
  {id:"low",from:["reorder"],target:"M22-S01",label:L("Low stock","Stock bas"),value:d=>{const v=items(d,"reorder").filter(r=>r.belowReorderPoint===true).length;return {value:v,tone:v?"warning":undefined,badge:v?L("Reorder","À commander"):undefined};}},
  {id:"requests",from:["stock"],target:"M22-S03",label:L("Stock requests to approve","Demandes de stock à approuver"),value:d=>({value:items(d,"stock").filter(is("STOCK_REQUESTED")).length,more:items(d,"stock").length>=100})},
  {id:"approve",from:["procurement"],target:"M21-S03",label:L("Requisitions to approve","Demandes d’achat à approuver"),value:d=>({value:items(d,"procurement").filter(r=>r.recordType==="REQUISITION"&&r.status==="SUBMITTED").length,more:items(d,"procurement").length>=100})},
  {id:"orders",from:["procurement"],target:"M21-S04",label:L("Purchase orders awaiting delivery","Commandes en attente de livraison"),value:d=>({value:items(d,"procurement").filter(r=>r.status==="ORDERED").length,more:items(d,"procurement").length>=100})},
  {id:"match",from:["procurement"],target:"M21-S05",label:L("Deliveries to match","Livraisons à rapprocher"),value:d=>({value:items(d,"procurement").filter(r=>r.status==="RECEIVED").length,more:items(d,"procurement").length>=100})},
  {id:"work",from:["assets"],target:"M23-S03",label:L("Open work orders","Ordres de travail ouverts"),value:d=>({value:items(d,"assets").filter(is("WORK_OPEN","WORK_ASSIGNED")).length,more:items(d,"assets").length>=100})},
  {id:"inspect",from:["inspections"],target:"M23-S05",label:L("Inspections due","Inspections à réaliser"),value:d=>({value:items(d,"inspections").length})},
  {id:"down",from:["assets"],target:"M23-S01",label:L("Assets out of service","Équipements hors service"),value:d=>({value:items(d,"assets").filter(is("MAINTENANCE")).length,more:items(d,"assets").length>=100})},
 ],
 panels:[
  {id:"low",from:["reorder"],span:6,target:"M22-S01",title:L("Low stock","Stock bas"),description:L("Usable stock excludes reserved, held and expired lots.","Le stock utilisable exclut les lots réservés, bloqués et périmés."),empty:L("No item is at its reorder point.","Aucun article n’atteint son seuil."),
   rows:d=>items(d,"reorder").filter(r=>r.belowReorderPoint===true),key:r=>r.itemId,rowTone:r=>n(r.usableAvailable)!==null&&n(r.usableAvailable)<=0?"urgent":"warning",
   columns:[{key:"item",label:L("Item","Article"),cell:r=>[r.sku,r.title].filter(Boolean).join(" · ")},{key:"available",label:L("Usable","Utilisable"),numeric:true,cell:r=>String(r.usableAvailable??"")},
    {key:"point",label:L("Reorder point","Seuil"),numeric:true,cell:r=>String(r.reorderPoint??"")},{key:"qty",label:L("Order quantity","Quantité à commander"),numeric:true,cell:r=>String(r.reorderQuantity??"")}]},
  {id:"orders",from:["procurement"],span:6,target:"M21-S04",title:L("Purchasing in progress","Achats en cours"),empty:L("No requisition or purchase order is in progress.","Aucune demande ni commande en cours."),
   rows:d=>items(d,"procurement").filter(r=>r.recordType==="REQUISITION"&&["SUBMITTED","APPROVED","ORDERED","RECEIVED"].includes(r.status)),
   columns:[{key:"title",label:L("Requisition","Demande"),cell:r=>r.fields?.title??r.fields?.purchaseRef??""},{key:"supplier",label:L("Supplier","Fournisseur"),cell:r=>r.fields?.supplierRef??""},
    {key:"amount",label:L("Amount","Montant"),numeric:true,cell:(r,ctx)=>amount(r.fields??{},"amountMinor",ctx)},{key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:r.status==="SUBMITTED"?"warning":"info"})}]},
  {id:"inspections",from:["inspections"],span:6,target:"M23-S05",title:L("Inspections due","Inspections à réaliser"),description:L("Completed work orders you did not do yourself.","Interventions terminées que vous n’avez pas réalisées."),empty:L("No work order is waiting for inspection.","Aucune intervention n’attend d’inspection."),
   rows:d=>items(d,"inspections"),key:r=>r.work_order_id??r.workOrderId,rowTone:(r,ctx)=>time(r.due_at??r.dueAt)!==null&&time(r.due_at??r.dueAt)<ctx.now.getTime()?"urgent":undefined,
   columns:[{key:"asset",label:L("Asset","Équipement"),cell:r=>r.asset_ref??r.assetRef??""},{key:"due",label:L("Due","Échéance"),cell:(r,ctx)=>showDateTime(ctx,r.due_at??r.dueAt)},
    {key:"evidence",label:L("Calibration evidence","Preuve d’étalonnage"),cell:(r,ctx)=>(r.evidence_ready??r.evidenceReady)?{badge:L("Ready","Prête")[ctx.lang],tone:"good"}:{badge:L("Missing","Manquante")[ctx.lang],tone:"warning"}}]},
  {id:"work",from:["assets"],span:6,target:"M23-S03",title:L("Work orders","Ordres de travail"),empty:L("No open work order.","Aucun ordre de travail ouvert."),
   rows:d=>items(d,"assets").filter(r=>r.recordType==="WORK_ORDER"&&["WORK_OPEN","WORK_ASSIGNED","WORK_COMPLETE_PENDING_VERIFICATION"].includes(r.status)),
   columns:[{key:"title",label:L("Work order","Ordre de travail"),cell:r=>r.fields?.title??r.fields?.workOrderRef??""},{key:"asset",label:L("Asset","Équipement"),cell:r=>r.fields?.assetRef??""},
    {key:"severity",label:L("Severity","Gravité"),cell:(r,ctx)=>r.fields?.severity?statusText(r.fields.severity,ctx.lang):""},{key:"status",label:L("Status","Statut"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:"info"})}]},
 ],
};

const INCIDENT_OPEN=["OPEN","ACKNOWLEDGED","MITIGATING","MITIGATED"];
const incidentsPanel=(span)=>({id:"incidents",from:["incidents"],span,target:"M40-S02",title:L("Service incidents","Incidents de service"),empty:L("No open service incident.","Aucun incident de service ouvert."),
 rows:d=>items(d,"incidents").filter(r=>INCIDENT_OPEN.includes(r.status)),rowTone:r=>r.ackOverdue?"urgent":undefined,
 columns:[{key:"number",label:L("Incident","Incident"),cell:r=>[r.number,r.title].filter(Boolean).join(" · ")},{key:"severity",label:L("Severity","Gravité"),cell:(r,ctx)=>statusText(r.severity,ctx.lang)},
  {key:"declared",label:L("Declared","Déclaré"),cell:(r,ctx)=>showDateTime(ctx,r.declaredAt)},
  {key:"status",label:L("Status","Statut"),cell:(r,ctx)=>r.ackOverdue?{badge:L("Not acknowledged in time","Non pris en charge à temps")[ctx.lang],tone:"urgent"}:{badge:statusText(r.status,ctx.lang),tone:"info"}}]});
const incidentsUrgent={id:"incidents",from:["incidents"],target:"M40-S02",text:L("{n} service incidents are not acknowledged in time","{n} incidents de service ne sont pas pris en charge à temps"),one:L("1 service incident is not acknowledged in time","1 incident de service n’est pas pris en charge à temps"),count:d=>len(items(d,"incidents").filter(r=>r.ackOverdue===true))};
const incidentsTile={id:"incidents",from:["incidents"],target:"M40-S02",label:L("Open service incidents","Incidents de service ouverts"),value:d=>{const l=items(d,"incidents").filter(r=>INCIDENT_OPEN.includes(r.status));const o=l.filter(r=>r.ackOverdue).length;
 return {value:l.length,more:moreOf(at(d,"incidents"),items(d,"incidents"))||totalOf(at(d,"incidents"),items(d,"incidents"))>items(d,"incidents").length,tone:o?"urgent":l.length?"warning":undefined,badge:o?L(o+" overdue",o+" en retard"):undefined};}};

const MANAGEMENT={
 id:"management",title:L("Hospital management","Direction de l’hôpital"),
 sources:[
  {id:"census",module:"M04",url:()=>"/api/beds/proxy/census"},
  {id:"flow",module:"M04",url:()=>"/api/beds/proxy/throughput/1"},
  {id:"currencies",module:"M19",url:()=>"/api/m19/proxy/config/currencies",quiet:true},
  {id:"payments",module:"M19",url:()=>"/api/m19/proxy/payments"},
  {id:"invoices",module:"M19",url:()=>"/api/m19/proxy/invoices?status=ISSUED&limit=100"},
  {id:"indicators",module:"M28",url:()=>"/api/analytics/proxy/dashboard"},
  {id:"incidents",module:"M40",url:()=>"/api/reliability/proxy/incidents?size=25"},
 ],
 actions:[{screen:"M04-S04",...L("Open the bed board","Ouvrir le tableau des lits")},{screen:"M28-S01",...L("Operations dashboard","Tableau de bord des opérations")},{screen:"M28-S03",...L("Financial analytics","Analyses financières")},{screen:"M28-S04",...L("Run a report","Lancer un rapport")},
  {screen:"M28-S02",...L("Inspect clinical indicators","Examiner les indicateurs")}],
 lead:{management:["M28-S01","M28-S02","M28-S04"]},
 urgent:[
  {id:"full",from:["census"],target:"M04-S04",text:L("{n} wards have no free bed","{n} services n’ont plus de lit libre"),one:L("1 ward has no free bed","1 service n’a plus de lit libre"),count:d=>len(items(d,"census","wards").filter(w=>n(w.bedsInService)>0&&n(w.free)===0))},
  incidentsUrgent,
 ],
 tiles:[
  {id:"occupancy",from:["census"],target:"M04-S04",label:L("Bed occupancy","Occupation des lits"),value:(d,ctx)=>{const f=at(d,"census").facility;if(!f||n(f.bedsInService)===null)return null;
   const p=n(f.occupancyPercent);return {value:p===null?"—":new Intl.NumberFormat(ctx.lang,{maximumFractionDigits:1}).format(p)+" %",hint:L(f.occupied+" of "+f.bedsInService+" beds in service occupied",f.occupied+" lits occupés sur "+f.bedsInService+" en service")[ctx.lang]};}},
  {id:"free",from:["census"],target:"M04-S04",label:L("Free beds","Lits libres"),value:(d,ctx)=>{const f=at(d,"census").facility;if(!f)return null;const o=n(f.bedsOutOfService)??0;return {value:n(f.free)??0,hint:o?L(o+" out of service",o+" hors service")[ctx.lang]:undefined};}},
  {id:"admissions",from:["flow"],target:"M04-S01",label:L("Admissions, last 24 hours","Admissions, dernières 24 heures"),value:d=>{const f=at(d,"flow").facility;return f?{value:n(f.admissions)??0}:null;}},
  {id:"discharges",from:["flow"],target:"M04-S06",label:L("Discharges, last 24 hours","Sorties, dernières 24 heures"),value:(d,ctx)=>{const f=at(d,"flow").facility;if(!f)return null;
   return {value:n(f.discharged)??0,hint:L("Deaths: "+(n(f.deceased)??0)+" · transfers out: "+(n(f.transfersOut)??0),"Décès : "+(n(f.deceased)??0)+" · transferts sortants : "+(n(f.transfersOut)??0))[ctx.lang]};}},
  {id:"collected",from:["payments"],target:"M28-S03",label:L("Collected today","Encaissé aujourd’hui"),value:(d,ctx)=>{const l=items(d,"payments").filter(r=>r.status==="CONFIRMED"&&isToday(r.createdAt,ctx.now));
   return {value:moneyText(sumByCurrency(l,"amountMinor"),ctx)??"0",hint:L(l.length+" payments",l.length+" paiements")[ctx.lang]};}},
  {id:"receivable",from:["invoices"],target:"M28-S03",label:L("Outstanding on open invoices","Reste dû sur factures ouvertes"),value:(d,ctx)=>{const l=items(d,"invoices");return {value:moneyText(sumByCurrency(l,"patientDueMinor"),ctx)??"0",more:l.length>=100,hint:L(l.length+" open invoices",l.length+" factures ouvertes")[ctx.lang]};}},
  incidentsTile,
 ],
 panels:[
  {id:"wards",from:["census"],span:6,target:"M04-S04",title:L("Bed occupancy by ward","Occupation des lits par service"),empty:L("No active ward is configured.","Aucun service actif n’est configuré."),
   rows:d=>items(d,"census","wards"),key:r=>r.wardId??r.ward,rowTone:r=>n(r.bedsInService)>0&&n(r.free)===0?"urgent":undefined,meter:r=>n(r.occupancyPercent),
   columns:[{key:"ward",label:L("Ward","Service"),cell:r=>[r.ward,r.name].filter(Boolean).join(" · ")},{key:"beds",label:L("Beds in service","Lits en service"),numeric:true,cell:r=>String(r.bedsInService??"")},
    {key:"occupied",label:L("Occupied","Occupés"),numeric:true,cell:r=>String(r.occupied??"")},{key:"free",label:L("Free","Libres"),numeric:true,cell:r=>String(r.free??"")},
    {key:"rate",label:L("Occupancy","Occupation"),numeric:true,cell:(r,ctx)=>n(r.occupancyPercent)===null?"":new Intl.NumberFormat(ctx.lang,{maximumFractionDigits:1}).format(n(r.occupancyPercent))+" %"}]},
  {id:"flow",from:["flow"],span:6,target:"M04-S01",title:L("Admissions and discharges, last 24 hours","Admissions et sorties, dernières 24 heures"),empty:L("No admission or discharge in the last 24 hours.","Aucune admission ni sortie ces dernières 24 heures."),
   rows:d=>items(d,"flow","wards"),key:r=>r.ward,
   columns:[{key:"ward",label:L("Ward","Service"),cell:r=>r.ward??""},{key:"in",label:L("Admitted","Admis"),numeric:true,cell:r=>String(r.admissions??0)},{key:"out",label:L("Discharged","Sortis"),numeric:true,cell:r=>String(r.discharged??0)},{key:"tr",label:L("Transferred out","Transférés"),numeric:true,cell:r=>String(r.transfersOut??0)}]},
  {id:"indicators",from:["indicators"],span:6,target:"M28-S01",title:L("Key indicators","Indicateurs clés"),description:L("Latest computed period of each approved operations indicator.","Dernière période calculée de chaque indicateur opérationnel approuvé."),
   empty:L("No indicator has been computed yet.","Aucun indicateur n’a encore été calculé."),rows:d=>items(d,"indicators","tiles"),key:r=>r.metricKey,rowTone:r=>r.stale?"warning":undefined,
   columns:[{key:"name",label:L("Indicator","Indicateur"),cell:(r,ctx)=>(ctx.lang==="fr"?r.nameFr:r.nameEn)??r.metricKey??""},
    {key:"value",label:L("Value","Valeur"),numeric:true,cell:(r,ctx)=>r.state&&r.state!=="OK"&&r.state!=="COMPUTED"?statusText(r.state,ctx.lang):[r.value==null?"":new Intl.NumberFormat(ctx.lang,{maximumFractionDigits:2}).format(Number(r.value)),r.unit].filter(Boolean).join(" ")},
    {key:"period",label:L("Period","Période"),cell:(r,ctx)=>showDate(ctx,r.periodStart)+" – "+showDate(ctx,r.periodEnd)},
    {key:"fresh",label:L("Data","Données"),cell:(r,ctx)=>r.stale?{badge:L("Stale","Périmées")[ctx.lang],tone:"warning"}:{badge:L("Current","À jour")[ctx.lang],tone:"good"}}]},
  incidentsPanel(6),
 ],
};

const CONFIG_WAITING=["DRAFT","REVIEWED","SERVICE_DRAFT","SERVICE_REVIEWED"];
// Backup posture with no approved policy or verified full backup on record: not known, shown neutrally, never as "backups exist".
const UNKNOWN_STATES=["UNKNOWN","NOT_CONFIGURED","NO_POLICY","NONE"];
const postureKnown=p=>!!p&&typeof p.overall==="string"&&!UNKNOWN_STATES.includes(p.overall);
const SYSADMIN={
 id:"sysadmin",title:L("System administration","Administration du système"),
 sources:[
  {id:"config",module:"M29",url:()=>"/api/operations/proxy/M29/items?limit=100"},
  {id:"incidents",module:"M40",url:()=>"/api/reliability/proxy/incidents?size=25"},
  {id:"posture",module:"M40",url:()=>"/api/reliability/proxy/backup-posture"},
  {id:"alarms",module:"M40",url:()=>"/api/reliability/proxy/posture-alarms?size=25"},
  {id:"grants",module:"M33",url:()=>"/api/m33/grant-admin/requests?status=PENDING"},
  {id:"breakglass",module:"M33",url:()=>"/api/m33/screens/break-glass"},
 ],
 actions:[{screen:"M40-S02",...L("Incident workspace","Espace incidents")},{screen:"M40-S03",...L("Backups and verification","Sauvegardes et vérification")},{screen:"M33-S05",...L("Access reviews","Revues d’accès")},{screen:"M29-S04",...L("Configuration publication","Publication de la configuration")},
  {screen:"M29-S01",...L("Open facility configuration","Ouvrir la configuration")},{screen:"M29-S03",...L("Open service catalogue","Ouvrir le catalogue")},
  {screen:"M33-S03",...L("Review access request","Examiner une demande d’accès")},{screen:"M33-S02",...L("Onboard account","Intégrer un compte")},{screen:"M33-S06",...L("Review sessions","Examiner les sessions")},
  {screen:"M40-S01",...L("Review service health","Examiner la santé des services")},{screen:"M39-S03",...L("Open release qualification","Ouvrir la qualification")},{screen:"M39-S04",...L("Open release plan","Ouvrir le plan de version")}],
 lead:{M29:["M29-S01","M29-S04","M29-S03"],M33:["M33-S03","M33-S02","M33-S06"],M39:["M40-S01","M39-S03","M40-S02"],M40:["M40-S02","M40-S03","M39-S04"]},
 urgent:[
  incidentsUrgent,
  {id:"posture",from:["posture"],target:"M40-S03",text:L("Backup posture needs attention","La posture de sauvegarde est à examiner"),count:d=>({n:postureKnown(at(d,"posture"))&&at(d,"posture").overall!=="OK"?1:0,more:false,single:true})},
  {id:"breakglass",from:["breakglass"],target:"M33-S07",text:L("{n} emergency access grants are past their review deadline","{n} accès d’urgence ont dépassé leur délai de revue"),one:L("1 emergency access grant is past its review deadline","1 accès d’urgence a dépassé son délai de revue"),count:d=>len(items(d,"breakglass").filter(r=>r.overdue===true&&!r.reviewed_at))},
 ],
 tiles:[
  {id:"config",from:["config"],target:"M29-S04",label:L("Settings changes awaiting a second person","Modifications de paramètres en attente d’une seconde personne"),value:d=>({value:items(d,"config").filter(r=>CONFIG_WAITING.includes(r.status)).length,more:items(d,"config").length>=100})},
  incidentsTile,
  {id:"posture",from:["posture"],target:"M40-S03",label:L("Backup posture","Posture de sauvegarde"),value:(d,ctx)=>{const p=at(d,"posture");const ok=p.overall==="OK";
   if(!postureKnown(p))return {value:L("Not yet known","Pas encore connue")[ctx.lang],tone:"info",
    hint:L("No approved backup policy or verified full backup is on record yet. Open Backups and verification to see what is needed.","Aucune politique de sauvegarde approuvée ni sauvegarde complète vérifiée n’est encore enregistrée. Ouvrez Sauvegardes et vérification pour voir ce qu’il faut.")};
   return {value:statusText(p.overall,ctx.lang)||"—",tone:ok?"good":"urgent",badge:ok?L("Within policy","Conforme"):L("Check backups","Vérifier"),hint:p.backup?.lastVerifiedFullAt?L("Last verified full backup: ","Dernière sauvegarde complète vérifiée : ")[ctx.lang]+showDateTime(ctx,p.backup.lastVerifiedFullAt):undefined};}},
  {id:"grants",from:["grants"],target:"M33-S05",label:L("Access requests to approve","Demandes d’accès à approuver"),value:d=>({value:items(d,"grants").length})},
  {id:"breakglass",from:["breakglass"],target:"M33-S07",label:L("Emergency access to review","Accès d’urgence à revoir"),value:d=>{const l=items(d,"breakglass").filter(r=>!r.reviewed_at);const o=l.filter(r=>r.overdue).length;return {value:l.length,tone:o?"urgent":undefined,badge:o?L(o+" overdue",o+" en retard"):undefined};}},
 ],
 panels:[
  {id:"config",from:["config"],span:6,target:"M29-S04",title:L("Settings changes awaiting a second person","Modifications en attente d’une seconde personne"),description:L("The person who made a change cannot review or publish it.","L’auteur d’une modification ne peut pas la revoir ni la publier."),
   empty:L("No configuration change is waiting.","Aucune modification de configuration en attente."),rows:d=>items(d,"config").filter(r=>CONFIG_WAITING.includes(r.status)),
   columns:[{key:"title",label:L("Change","Modification"),cell:r=>r.fields?.title??r.fields?.serviceCode??""},{key:"type",label:L("Kind","Nature"),cell:(r,ctx)=>r.recordType==="SERVICE"?L("Service","Service")[ctx.lang]:L("Configuration","Configuration")[ctx.lang]},
    {key:"status",label:L("Next step","Étape suivante"),cell:(r,ctx)=>({badge:statusText(r.status,ctx.lang),tone:"warning"})}]},
  incidentsPanel(6),
  {id:"posture",from:["posture","alarms"],span:6,target:"M40-S03",title:L("Backup posture","Posture de sauvegarde"),empty:L("No backup policy is active yet.","Aucune politique de sauvegarde n’est active."),
   rows:d=>{const p=at(d,"posture")??{},out=[];
    if(p.backup)out.push({key:"backup",what:L("Verified full backup","Sauvegarde complète vérifiée"),state:p.backup.state,when:p.backup.lastVerifiedFullAt});
    if(p.restoreDrill)out.push({key:"drill",what:L("Restore exercise","Exercice de restauration"),state:p.restoreDrill.state,when:p.restoreDrill.lastReopenedExerciseAt});
    if(!out.length&&p.overall)out.push({key:"overall",what:L("Overall","Global"),state:p.overall,when:null});
    for(const a of (d.alarms?items(d,"alarms"):[]).slice(0,5))out.push({key:"alarm-"+a.id,what:L("Alarm: "+(a.condition??""),"Alarme : "+(a.condition??"")),state:a.outcome,when:a.evaluatedAt});
    return out;},
   rowTone:r=>r.state&&!["FRESH","OK",...UNKNOWN_STATES].includes(r.state)?"urgent":undefined,
   columns:[{key:"what",label:L("Check","Contrôle"),cell:(r,ctx)=>r.what[ctx.lang]},{key:"state",label:L("State","État"),cell:(r,ctx)=>!r.state||UNKNOWN_STATES.includes(r.state)?{badge:L("Not yet known","Pas encore connu")[ctx.lang],tone:"info"}:{badge:statusText(r.state,ctx.lang),tone:["FRESH","OK"].includes(r.state)?"good":"urgent"}},{key:"when",label:L("Last","Dernier"),cell:(r,ctx)=>r.when?showDateTime(ctx,r.when):"—"}]},
  {id:"access",from:["grants","breakglass"],span:6,target:"M33-S05",title:L("Access reviews","Revues d’accès"),empty:L("No access request or emergency access is waiting for review.","Aucune demande d’accès ni accès d’urgence à revoir."),
   rows:d=>[...(d.grants?items(d,"grants").map(r=>({key:"g"+r.request_id,kind:"grant",perms:Array.isArray(r.permissions)?r.permissions.length:null,at:r.created_at,due:r.valid_until,overdue:false})):[]),
    ...(d.breakglass?items(d,"breakglass").filter(r=>!r.reviewed_at).map(r=>({key:"b"+r.grant_id,kind:"breakglass",perms:Array.isArray(r.permissions)?r.permissions.length:null,at:r.granted_at,due:r.review_deadline,overdue:r.overdue===true})):[])],
   rowTone:r=>r.overdue?"urgent":undefined,
   columns:[{key:"kind",label:L("Type","Type"),cell:(r,ctx)=>({badge:r.kind==="grant"?L("Access request","Demande d’accès")[ctx.lang]:L("Emergency access","Accès d’urgence")[ctx.lang],tone:r.kind==="grant"?"info":"warning"})},
    {key:"perms",label:L("Permissions","Permissions"),numeric:true,cell:r=>r.perms==null?"":String(r.perms)},{key:"at",label:L("Since","Depuis"),cell:(r,ctx)=>showDateTime(ctx,r.at)},
    {key:"due",label:L("Review by or valid until","À revoir avant ou valable jusqu’au"),cell:(r,ctx)=>r.overdue?{badge:L("Overdue","En retard")[ctx.lang],tone:"urgent"}:(r.due?showDateTime(ctx,r.due):"—")}]},
 ],
};

// Overview visuals: a ring, or a stacked bar, built only from figures a board already reads. A figure that is not known is "unavailable", never zero.
MANAGEMENT.visuals=[
 {id:"occupancy",from:["census"],kind:"gauge",span:4,title:L("Bed occupancy","Occupation des lits"),
  build:(d,ctx)=>{const f=at(d,"census").facility;const p=f?n(f.occupancyPercent):null;if(p===null)return null;
   return {value:p,centerText:new Intl.NumberFormat(ctx.lang,{maximumFractionDigits:1}).format(p)+" %",caption:L(f.occupied+" of "+f.bedsInService+" beds in service occupied",f.occupied+" lits occupés sur "+f.bedsInService+" en service")[ctx.lang]};}},
 {id:"flow",from:["flow"],kind:"distribution",span:8,title:L("Patient movements, last 24 hours","Mouvements de patients, dernières 24 heures"),empty:L("No admission, discharge or transfer in the last 24 hours.","Aucune admission, sortie ou transfert dans les dernières 24 heures."),
  build:(d,ctx)=>{const f=at(d,"flow").facility;if(!f)return null;
   return {segments:[{key:"in",label:L("Admitted","Admis")[ctx.lang],value:n(f.admissions)??0,tone:"info"},{key:"out",label:L("Discharged","Sortis")[ctx.lang],value:n(f.discharged)??0,tone:"good"},
    {key:"tr",label:L("Transferred out","Transférés")[ctx.lang],value:n(f.transfersOut)??0,tone:"warning"},{key:"dc",label:L("Deaths","Décès")[ctx.lang],value:n(f.deceased)??0,tone:"urgent"}]};}},
];
FINANCE.visuals=[
 {id:"claims",from:["claims"],kind:"distribution",span:6,title:L("Claims by status","Demandes par statut"),empty:L("No claim has been prepared yet.","Aucune demande n’a encore été préparée."),
  build:(d,ctx)=>{const m=new Map();for(const r of items(d,"claims"))m.set(r.status,(m.get(r.status)??0)+1);
   const tone=s=>["REJECTED","DENIED"].includes(s)?"urgent":["SUBMITTED","APPEALED","DRAFT"].includes(s)?"warning":["PAID","SETTLED","ACCEPTED"].includes(s)?"good":"info";
   return {segments:[...m.entries()].map(([s,c])=>({key:String(s),label:statusText(s,ctx.lang),value:c,tone:tone(s)}))};}},
 {id:"invoices",from:["invoices"],kind:"distribution",span:6,title:L("Open invoices: disputed or not","Factures ouvertes : contestées ou non"),empty:L("No open invoice.","Aucune facture ouverte."),
  build:(d,ctx)=>{const l=items(d,"invoices");const disputed=l.filter(r=>r.disputeOpen).length;
   return {segments:[{key:"ok",label:L("Not disputed","Non contestées")[ctx.lang],value:l.length-disputed,tone:"info"},{key:"dp",label:L("Disputed","Contestées")[ctx.lang],value:disputed,tone:"warning"}]};}},
];
RECEPTION.visuals=[
 {id:"checkinFlow",from:["day"],kind:"distribution",span:12,title:L("Today’s check-in flow","Flux d’accueil du jour"),empty:L("No appointments booked for today.","Aucun rendez-vous prévu aujourd’hui."),
  build:(d,ctx)=>{const rows=items(d,"day");const c=at(d,"day").statusCounts??{};
   const late=rows.filter(r=>is("REQUESTED","CONFIRMED")(r)&&time(r.startsAt)!==null&&time(r.startsAt)<ctx.now.getTime()).length;
   const expected=Math.max(0,(n(c.REQUESTED)??0)+(n(c.CONFIRMED)??0)-late);
   const arrived=(n(c.ARRIVED)??0)+(n(c.FULFILLED)??0);
   const noshow=n(c.NO_SHOW)??0;
   return {segments:[
    {key:"arrived",label:L("Arrived / seen","Arrivés / vus")[ctx.lang],value:arrived,tone:"good"},
    {key:"expected",label:L("Still expected","Encore attendus")[ctx.lang],value:expected,tone:"info"},
    {key:"late",label:L("Late for check-in","En retard à l’accueil")[ctx.lang],value:late,tone:"warning"},
    {key:"noshow",label:L("Did not attend","Absents")[ctx.lang],value:noshow,tone:"urgent"},
   ]};}},
];
STORES.visuals=[
 {id:"procurementFlow",from:["procurement"],kind:"distribution",span:6,title:L("Purchasing pipeline","Suivi des achats"),empty:L("No active requisition or purchase order.","Aucune demande ni commande en cours."),
  build:(d,ctx)=>{const reqs=items(d,"procurement").filter(r=>r.recordType==="REQUISITION");
   return {segments:[
    {key:"submitted",label:statusText("SUBMITTED",ctx.lang),value:reqs.filter(is("SUBMITTED")).length,tone:"warning"},
    {key:"approved",label:statusText("APPROVED",ctx.lang),value:reqs.filter(is("APPROVED")).length,tone:"info"},
    {key:"ordered",label:statusText("ORDERED",ctx.lang),value:reqs.filter(is("ORDERED")).length,tone:"info"},
    {key:"received",label:statusText("RECEIVED",ctx.lang),value:reqs.filter(is("RECEIVED")).length,tone:"good"},
   ]};}},
 {id:"assetStatus",from:["assets"],kind:"distribution",span:6,title:L("Maintenance and asset state","Maintenance et état des équipements"),empty:L("No open maintenance item.","Aucun élément de maintenance en cours."),
  build:(d,ctx)=>{const list=items(d,"assets");
   return {segments:[
    {key:"open",label:statusText("WORK_OPEN",ctx.lang),value:list.filter(is("WORK_OPEN")).length,tone:"warning"},
    {key:"assigned",label:statusText("WORK_ASSIGNED",ctx.lang),value:list.filter(is("WORK_ASSIGNED")).length,tone:"info"},
    {key:"verify",label:statusText("WORK_COMPLETE_PENDING_VERIFICATION",ctx.lang),value:list.filter(is("WORK_COMPLETE_PENDING_VERIFICATION")).length,tone:"good"},
    {key:"down",label:statusText("MAINTENANCE",ctx.lang),value:list.filter(is("MAINTENANCE")).length,tone:"urgent"},
   ]};}},
];

export const OFFICE_DASHBOARDS=Object.freeze({reception:RECEPTION,finance:FINANCE,hr:HR,stores:STORES,management:MANAGEMENT,sysadmin:SYSADMIN});

const navigable=s=>s==="available"||s==="check";
const permitted=(statuses,source)=>!source.feature||statuses?.[source.feature]!=="role";
/** Sources this session may request: only modules the server lets it open. */
export function plannedSources(dashboard,statuses){return dashboard.sources.filter(s=>navigable(statuses?.[s.module])&&permitted(statuses,s));}
/** One compact row: never more than this many quick actions. */
export const ACTION_LIMIT=5;
/**
 * Quick actions this session may be offered, in row order: the work area's own actions first (lead), then the others that
 * belong to the same work area, then the rest. Each is shown only when its screen's module is navigable; the screen re-checks access.
 */
export function officeActions(dashboard,statuses,workArea){
 const open=dashboard.actions.filter(a=>navigable(statuses?.[a.screen.split("-")[0]]));
 const lead=typeof workArea==="string"&&dashboard.lead&&Object.hasOwn(dashboard.lead,workArea)?dashboard.lead[workArea]:[];
 const rank=a=>{const i=a.key?lead.indexOf(a.key):-1;const j=i>=0?i:lead.indexOf(a.screen);return j>=0?j:a.screen.split("-")[0]===workArea?lead.length:lead.length+1;};
 return open.map((a,i)=>({a,i,r:rank(a)})).sort((x,y)=>x.r-y.r||x.i-y.i).map(x=>x.a);
}
/** Whether an item (urgent/tile/panel) is shown at all: every source module navigable. */
export function visible(item,dashboard,statuses){return item.from.every(id=>{const s=dashboard.sources.find(x=>x.id===id);return s&&navigable(statuses?.[s.module])&&permitted(statuses,s);});}

/**
 * Combined state of an item's sources. loaded: {sourceId:{phase,body}}. Returns {phase:"loading"|"login"|"denied"|"unavailable"|"ready",data}.
 * Panels that combine two sources stay ready when one of them is denied (that half is left out); all others need every source.
 */
export function itemState(item,loaded,{partial=false}={}){
 const states=item.from.map(id=>loaded[id]);
 if(states.some(s=>!s||s.phase==="loading"))return {phase:"loading"};
 const ready=item.from.filter(id=>loaded[id].phase==="ready");
 const pick=()=>Object.fromEntries(ready.map(id=>[id,loaded[id].body]));
 if(ready.length===item.from.length)return {phase:"ready",data:pick()};
 if(partial&&ready.length>0&&item.from.every(id=>["ready","denied"].includes(loaded[id].phase)))return {phase:"ready",data:pick()};
 for(const p of ["unavailable","login","denied"])if(states.some(s=>s.phase===p))return {phase:p};
 return {phase:"unavailable"};
}

/** Safely evaluates a derivation; a body of an unexpected shape becomes "unavailable", never a zero. */
export function derive(fn,data,ctx){try{const v=fn(data,ctx);return v===undefined?null:v;}catch{return null;}}

/** Currency exponents configured in M19 (code -> minor digits). */
export function configuredDigits(body){
 const out={};for(const r of listOf(body)??[]){const c=r?.code,d=n(r?.minor_digits??r?.minorDigits??r?.decimals);if(typeof c==="string"&&Number.isInteger(d))out[c]=d;}return out;
}

export const OFFICE_TEXT=Object.freeze({
 en:{lists:"Work lists",urgent:"Needs attention now",nothingUrgent:"Nothing needs attention right now.",figures:"Today at a glance",open:"Open",openList:"Open full list",
  loading:"Loading…",empty:"Nothing waiting.",denied:"Your role cannot view this list.",login:"Sign in again to see this list.",unavailable:"This list could not be read. This does not mean there is nothing waiting.",
  notConnected:"Not connected: none of these work lists is open to your role on this server.",more:"at least",firstRows:"Showing the first {n} rows.",asOf:"Updated {t}",
  dashboardLabel:"Role dashboard"},
 fr:{lists:"Listes de travail",urgent:"À traiter maintenant",nothingUrgent:"Rien n’est à traiter en urgence.",figures:"La journée en bref",open:"Ouvrir",openList:"Ouvrir la liste complète",
  loading:"Chargement…",empty:"Rien en attente.",denied:"Votre rôle ne permet pas de consulter cette liste.",login:"Reconnectez-vous pour voir cette liste.",unavailable:"Cette liste n’a pas pu être lue ; cela ne signifie pas qu’il n’y a rien en attente.",
  notConnected:"Non connecté : aucune de ces listes de travail n’est ouverte à votre rôle sur ce serveur.",more:"au moins",firstRows:"Affichage des {n} premières lignes.",asOf:"Mis à jour à {t}",
  dashboardLabel:"Tableau de bord du rôle"},
});

/** One bounded GET on the BFF. Only a 2xx JSON body is data. */
export async function readOne(fetchImpl,url,signal){
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {phase:"unavailable"};
 try{
  const res=await fetchImpl(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body=null;
  if(res.ok){try{body=await res.json();}catch{return {phase:"unavailable"};}}
  const phase=readPhase(res.status,body);
  return phase==="ready"?{phase,body}:{phase};
 }catch{return {phase:"unavailable"};}
}
/**
 * Reads one source. A follow-up source ("each") reads one route per parent row, at most source.max of them; the result is
 * {results:[{key,row,body|null,phase}],partial} where partial means some rows were not read or were left out.
 */
export async function readSource(source,parent,fetchImpl,signal,now=new Date()){
 if(!source.each)return readOne(fetchImpl,source.url(now),signal);
 if(!parent||parent.phase!=="ready")return {phase:parent?.phase??"unavailable"};
 let targets;
 try{targets=source.each(parent.body,now);}catch{return {phase:"unavailable"};}
 if(!Array.isArray(targets))return {phase:"unavailable"};
 const shown=targets.slice(0,source.max??5);
 const results=await Promise.all(shown.map(async t=>{const r=await readOne(fetchImpl,t.url,signal);return {key:t.key,row:t.row,phase:r.phase,body:r.phase==="ready"?r.body:null};}));
 if(results.length&&results.every(r=>r.phase!=="ready"))return {phase:results.some(r=>r.phase==="denied")?"denied":"unavailable"};
 return {phase:"ready",body:{results,partial:targets.length>shown.length||results.some(r=>r.phase!=="ready")}};
}
