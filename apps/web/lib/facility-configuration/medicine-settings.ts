/** What the settings page sends for the rules of the pharmacy, of giving medicines, of prescribing and of the image archive. Each of these services keeps
 * whole versions, so the values that are not changed are sent back as read. Pure: it is tested without a browser against what each service accepts. */
import {JOB_WORDS} from "./job-words.ts";
export type Pair=[en:string,fr:string];
export type Row=Record<string,unknown>;
/** The body of a change, or the name of the first field the service would refuse. */
export type Made={body:Row}|{bad:string};

const plain=(text:string)=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"");
/** The short name the services keep for a line written in words: "Rupture de stock" → RUPTURE_DE_STOCK. A short name typed as such stays as it is. */
export function codeOf(text:string,max=40):string{
 const code=plain(text).toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,max).replace(/_+$/,"");
 return /^\d/.test(code)?("N_"+code).slice(0,max):code;
}
/** The reference of a decision as the clinical services keep it: no space and no accent, 6 to 128 characters. */
export function evidenceOf(text:string):string{
 return plain(text).trim().replace(/[^A-Za-z0-9:/_.-]+/g,"-").replace(/^[^A-Za-z0-9]+|-+$/g,"").slice(0,128);
}
const EVIDENCE=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,127}$/;
export const evidenceFits=(text:string)=>EVIDENCE.test(evidenceOf(text));

// ---- Pharmacy (kind DISPENSING) ----
export type PharmacyRule={key:string;kind:"switch"|"number"|"days"|"count"|"choice"|"ticks"|"codes"|"places";standard:boolean|number|string|string[];words?:Record<string,Pair>;
 /** A pick of jobs: at least one is ticked, and the service takes no "none". */pick?:true;/** What an empty standard means, in words. */empty?:Pair;
 /** For a count: the least and the most the service takes, and what is counted. */range?:[number,number];unit?:Pair;
 /** What a lower value means for the patient, said before it is sent. */weaker?:{when:(value:unknown)=>boolean;text:Pair}};
const off=(v:unknown)=>v===false;
/** One of the five steps of the pharmacy that have a second person: the jobs that person may hold. Nobody picked: whoever holds the right to approve. */
const secondJobs=(step:string):PharmacyRule=>({key:"SECOND_PERSON_JOBS_"+step,kind:"ticks",pick:true,standard:[],words:JOB_WORDS,empty:["Everyone who holds the right to approve","Toute personne qui a le droit d’approuver"]});
/** The opening stock pick keeps its four first names; the other jobs of the catalogue stand beside them. */
const OTHER_JOBS=Object.fromEntries(Object.entries(JOB_WORDS).filter(([c])=>!["JOB_HEAD_PHARMACIST","JOB_PHARMACIST","JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR"].includes(c)));
/** Each registered setting of the pharmacy, with the name its service keeps and the value that applies until a version is approved. */
export const PHARMACY_RULES:Record<string,PharmacyRule>={
 "m13.counselling.requiredFor":{key:"COUNSELLING_REQUIRED_FOR",kind:"ticks",standard:["NEW_MEDICINE","CONTROLLED"],words:{NEW_MEDICINE:["A medicine the patient never had here","Un médicament jamais remis ici au patient"],CONTROLLED:["Every controlled medicine","Tout médicament contrôlé"]},
  weaker:{when:v=>Array.isArray(v)&&!v.length,text:["No patient will be put on the Counselling page by itself.","Aucun patient ne sera inscrit de lui-même sur la page Conseil."]}},
 "m13.counselling.blocksHandover":{key:"COUNSELLING_BLOCKS_HANDOVER",kind:"switch",standard:false,weaker:{when:v=>v!==true,text:["A medicine could be handed over before the patient was told how to take it.","Un médicament pourrait être remis avant que le patient sache comment le prendre."]}},
 "m13.queue.prescriptionGroupMinutes":{key:"PRESCRIPTION_GROUP_MINUTES",kind:"number",standard:60},
 "m13.stock.expiryWarningDays":{key:"MEDICINE_EXPIRY_WARNING_DAYS",kind:"days",standard:90},
 "m13.dispensing.partialReasonRequired":{key:"PARTIAL_REASON_REQUIRED",kind:"switch",standard:true,weaker:{when:off,text:["Giving less than ordered will no longer be explained in the record.","Une remise partielle ne sera plus expliquée dans le dossier."]}},
 "m13.dispensing.partialReasons":{key:"PARTIAL_REASONS",kind:"codes",standard:["LOW_STOCK","PATIENT_ASKED_PART","DOCTOR_CHANGED","ALLERGY_DOCTOR_ASKED"],
  words:{LOW_STOCK:["Low stock","Stock bas"],PATIENT_ASKED_PART:["Patient asked for part","Le patient n’en veut qu’une partie"],DOCTOR_CHANGED:["Doctor changed the prescription","Le médecin a modifié l’ordonnance"],ALLERGY_DOCTOR_ASKED:["Allergy, doctor asked","Allergie, le médecin a demandé"]}},
 "m13.dispensing.medicinesWaitForPayment":{key:"MEDICINES_WAIT_FOR_PAYMENT",kind:"switch",standard:true},
 "m13.dispensing.secondCheckScope":{key:"SECOND_CHECK_SCOPE",kind:"choice",standard:"CONTROLLED",words:{CONTROLLED:["Controlled medicines","Médicaments contrôlés"],ALL:["Every medicine","Tous les médicaments"]}},
 "m13.dispensing.technicianMayDispense":{key:"TECHNICIAN_MAY_DISPENSE",kind:"switch",standard:true,weaker:{when:v=>v===true,text:["Ordinary medicines could be dispensed without a pharmacist looking.","Des médicaments ordinaires pourraient être délivrés sans qu’un pharmacien regarde."]}},
 "m13.dispensing.substitutionSecondPerson":{key:"SUBSTITUTION_SECOND_PERSON",kind:"choice",standard:"NOT_APPROVED_SUBSTITUTE",words:{NOT_APPROVED_SUBSTITUTE:["Only when the hospital’s list does not name it as a substitute","Seulement si la liste de l’hôpital ne le donne pas comme substitut"],ALWAYS:["Always","Toujours"],NEVER:["Never","Jamais"]},
  weaker:{when:v=>v==="NEVER",text:["One pharmacist will be able to change any medicine alone. The allergy and interaction checks still run.","Un seul pharmacien pourra changer tout médicament. Les contrôles d’allergie et d’interaction restent actifs."]}},
 "m13.dispensing.recipientNameRequired":{key:"RECIPIENT_NAME_REQUIRED",kind:"choice",standard:"CONTROLLED",words:{CONTROLLED:["For a controlled medicine","Pour un médicament contrôlé"],ALWAYS:["Always","Toujours"],NEVER:["Never","Jamais"]},
  weaker:{when:v=>v==="NEVER",text:["The register of controlled medicines will no longer say who received them.","Le registre des médicaments contrôlés ne dira plus qui les a reçus."]}},
 "m13.dispensing.notSuppliedReasons":{key:"NOT_SUPPLIED_REASONS",kind:"codes",standard:["BOUGHT_OUTSIDE","NO_MONEY","PATIENT_REFUSED","OUT_OF_STOCK","NOT_COLLECTED"],
  words:{BOUGHT_OUTSIDE:["Bought outside","Acheté dehors"],NO_MONEY:["No money","Pas d’argent"],PATIENT_REFUSED:["The patient refused","Le patient a refusé"],OUT_OF_STOCK:["Out of stock","Rupture de stock"],NOT_COLLECTED:["Never collected","Jamais retiré"]}},
 "m13.dispensing.returnDefault":{key:"RETURN_DEFAULT",kind:"choice",standard:"DESTROY",words:{DESTROY:["Destroyed","Détruit"],BACK_TO_STOCK:["Put back in stock","Remis en stock"]},
  weaker:{when:v=>v==="BACK_TO_STOCK",text:["A medicine that left the pharmacy could be given to another patient.","Un médicament sorti de la pharmacie pourrait être remis à un autre patient."]}},
 // StockService accepts the place named QUARANTINE until the hospital names its own; starting from it, a hospital that adds one shelf does not lose it.
 "m13.dispensing.quarantinePlaces":{key:"QUARANTINE_PLACES",kind:"places",standard:["QUARANTINE"]},
 // Opening stock of medicines from Excel (MedicineOpeningService): who may apply a file, its limits, and whether an expired batch is taken.
 "m13.openingStock.approvers":{key:"OPENING_STOCK_APPROVERS",kind:"ticks",pick:true,standard:["HEAD_PHARMACIST"],words:{HEAD_PHARMACIST:["Head pharmacist","Pharmacien responsable"],PHARMACIST:["Pharmacist who approves stock","Pharmacien qui approuve le stock"],
  HOSPITAL_DIRECTOR:["Hospital director","Directeur de l’hôpital"],ADMINISTRATOR:["Administrator","Administrateur"],...OTHER_JOBS}},
 "m13.openingStock.maxRows":{key:"OPENING_STOCK_MAX_ROWS",kind:"count",standard:5000,range:[1,20000],unit:["lines","lignes"]},
 "m13.openingStock.maxFileKb":{key:"OPENING_STOCK_MAX_KB",kind:"count",standard:2048,range:[64,8192],unit:["kilobytes","kilo-octets"]},
 "m13.openingStock.expiredAllowed":{key:"OPENING_STOCK_EXPIRED_ALLOWED",kind:"switch",standard:false,weaker:{when:v=>v===true,text:["Batches that have already expired will enter the pharmacy’s stock book. They still cannot be given to a patient.","Des lots déjà périmés entreront dans le stock de la pharmacie. Ils ne peuvent toujours pas être remis à un patient."]}},
 "m13.openingStock.sameLineOnce":{key:"OPENING_STOCK_SAME_LINE_ONCE",kind:"switch",standard:true,weaker:{when:off,text:["The same list, saved and sent again, will add its quantities to the stock a second time.","La même liste, enregistrée et envoyée de nouveau, ajoutera ses quantités au stock une deuxième fois."]}},
 // The jobs the second person of each step may hold (SecondPersonService).
 "m13.secondPerson.stockJobs":secondJobs("STOCK"),
 "m13.secondPerson.settingsJobs":secondJobs("SETTINGS"),
 "m13.secondPerson.problemsJobs":secondJobs("PROBLEMS"),
 "m13.secondPerson.supplierJobs":secondJobs("SUPPLIER"),
 "m13.secondPerson.referenceJobs":secondJobs("REFERENCE"),
 // Counter sale: a medicine sold without a prescription (CounterSaleService).
 "m13.counterSale.on":{key:"COUNTER_SALE_ON",kind:"switch",standard:true},
 "m13.counterSale.sellers":{key:"COUNTER_SALE_SELLERS",kind:"ticks",pick:true,standard:["JOB_HEAD_PHARMACIST","JOB_PHARMACIST","JOB_PHARMACY_TECHNICIAN"],words:JOB_WORDS},
 "m13.counterSale.markers":{key:"COUNTER_SALE_MARKERS",kind:"ticks",pick:true,standard:["JOB_HEAD_PHARMACIST","JOB_PHARMACIST"],words:JOB_WORDS},
 "m13.counterSale.markSecondPerson":{key:"COUNTER_SALE_MARK_SECOND_PERSON",kind:"switch",standard:false},
 "m13.counterSale.payFirst":{key:"COUNTER_SALE_PAY_FIRST",kind:"switch",standard:true,weaker:{when:off,text:["A medicine could leave the pharmacy before its bill is paid, to a person the hospital may not know.","Un médicament pourrait sortir de la pharmacie avant le paiement de sa facture, remis à une personne que l’hôpital ne connaît peut-être pas."]}},
 "m13.counterSale.nameRequired":{key:"COUNTER_SALE_NAME_REQUIRED",kind:"switch",standard:false},
 "m13.counterSale.maxQuantity":{key:"COUNTER_SALE_MAX_QUANTITY",kind:"count",standard:10,range:[1,1000],unit:["units","unités"]},
 "m13.counterSale.expiryHours":{key:"COUNTER_SALE_EXPIRY_HOURS",kind:"count",standard:24,range:[1,720],unit:["hours","heures"]},
 "m13.counterSale.returnsOn":{key:"COUNTER_SALE_RETURNS_ON",kind:"switch",standard:true},
 "m13.counterSale.returnDays":{key:"COUNTER_SALE_RETURN_DAYS",kind:"count",standard:7,range:[1,365],unit:["days","jours"]},
 "m13.counterSale.returnJobs":{key:"COUNTER_SALE_RETURNERS",kind:"ticks",pick:true,standard:[],words:JOB_WORDS,empty:["The jobs that sell at the counter","Les postes qui vendent au comptoir"]},
};
/** The value a stored version carries, in the form the control shows. */
export function ruleValue(rule:PharmacyRule,body:unknown):unknown{
 const b=(body??{}) as {required?:unknown;minutes?:unknown;days?:unknown;count?:unknown;codes?:unknown[]};
 if(rule.kind==="switch")return b.required;
 if(rule.kind==="number")return b.minutes;
 if(rule.kind==="days")return b.days;
 if(rule.kind==="count")return b.count;
 if(rule.kind==="choice")return b.codes?.[0];
 return Array.isArray(b.codes)?b.codes.filter(c=>rule.kind!=="ticks"||c!=="NONE"):undefined;
}
/** The proposal of one pharmacy rule (ConfigService.Propose: key, body, sourceCitation). */
export function pharmacyProposal(rule:PharmacyRule,value:unknown,source:string):Made{
 let body:Row|null=null;
 if(rule.kind==="switch")body=typeof value==="boolean"?{required:value}:null;
 else if(rule.kind==="number"){const n=String(value??"").trim();body=/^\d{1,4}$/.test(n)&&Number(n)<=1440?{minutes:Number(n)}:null;}
 else if(rule.kind==="days"){const n=String(value??"").trim();body=/^\d{1,3}$/.test(n)&&Number(n)>=1&&Number(n)<=730?{days:Number(n)}:null;}
 else if(rule.kind==="count"){const n=String(value??"").trim(),[least,most]=rule.range??[1,20000];body=/^\d{1,5}$/.test(n)&&Number(n)>=least&&Number(n)<=most?{count:Number(n)}:null;}
 else if(rule.kind==="choice")body=typeof value==="string"&&!!rule.words?.[value]?{codes:[value]}:null;
 // A pick of jobs: none ticked is a choice only where the rule says in words what that means (empty); anywhere else at least one is ticked.
 else if(rule.kind==="ticks"&&rule.pick){const list=value as string[];body=list.length||rule.empty?{codes:list}:null;}
 else if(rule.kind==="ticks"){const list=value as string[];body={codes:list.length?list:["NONE"]};}
 else{
  const list=[...new Set(value as string[])];
  body=list.length>=1&&list.length<=64&&list.every(c=>/^[A-Z0-9_.-]{1,40}$/.test(c))?{codes:list}:null;
 }
 if(!body)return {bad:"value"};
 const why=source.trim();
 return why.length<3||why.length>400?{bad:"source"}:{body:{key:rule.key,body,sourceCitation:why}};
}

// ---- Image archive and scanner worklist (one document, PACS_CONNECTION) ----
export const ARCHIVE_NUMBERS:Record<string,[number,number]>={launchSeconds:[30,300],sessionSeconds:[60,900]};
export const ARCHIVE_FIELDS=["viewerUrl","dicomwebUrl","patientIdIssuer","launchSeconds","sessionSeconds","worklistUrl","worklistZone"] as const;
export type Station={station:string;title:string};
/** "ROOM1=CT_ONE,ROOM2=US_TWO" as rows, and back. */
export const stationsOf=(text:unknown):Station[]=>typeof text==="string"?text.split(",").map(p=>p.trim()).filter(Boolean).map(p=>{const at=p.indexOf("=");return {station:p.slice(0,at),title:p.slice(at+1)};}):[];
const zoneFits=(zone:string)=>{try{new Intl.DateTimeFormat("en",{timeZone:zone});return true;}catch{return false;}};
/** The whole connection as ImagingFacilityConnections.valid takes it: an address and its companion come together, an empty field is left out. */
export function archiveProposal(values:Record<string,string>,stations:Station[]):Made{
 const content:Row={},get=(f:string)=>(values[f]??"").trim();
 for(const f of ARCHIVE_FIELDS){
  const v=get(f),range=ARCHIVE_NUMBERS[f];
  if(!v)continue;
  if(range){if(!/^\d{1,4}$/.test(v)||Number(v)<range[0]||Number(v)>range[1])return {bad:f};content[f]=Number(v);continue;}
  if(f.endsWith("Url")){let u:URL;try{u=new URL(v);}catch{return {bad:f};}if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||v.length>500)return {bad:f};}
  if(f==="patientIdIssuer"&&!/^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}$/.test(v))return {bad:f};
  if(f==="worklistZone"&&!zoneFits(v))return {bad:f};
  content[f]=v;
 }
 for(const [a,b] of [["viewerUrl","dicomwebUrl"],["worklistUrl","worklistZone"]]){if(content[a]&&!content[b])return {bad:b};if(content[b]&&!content[a])return {bad:a};}
 const rows=stations.map(r=>({station:r.station.trim(),title:r.title.trim()})).filter(r=>r.station||r.title);
 if(rows.length){
  if(!content.worklistUrl)return {bad:"worklistUrl"};
  if(rows.length>64||new Set(rows.map(r=>r.station)).size!==rows.length||!rows.every(r=>/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(r.station)&&/^[A-Za-z0-9_.-](?:[A-Za-z0-9 _.-]{0,14}[A-Za-z0-9_.-])?$/.test(r.title)))return {bad:"stations"};
  content.worklistStationAeTitles=rows.map(r=>r.station+"="+r.title).join(",");
 }
 return Object.keys(content).length?{body:{kind:"PACS_CONNECTION",key:"default",content}}:{bad:"viewerUrl"};
}

/** A short form that asks for a few addresses only: an approved version replaces the whole connection, so what the form does not show, or left empty,
 * is carried over from the version in force. */
export function archiveChange(inForce:Row|null|undefined,typed:Record<string,string>):Made{
 const values:Record<string,string>=Object.fromEntries(Object.entries(inForce??{}).map(([k,v])=>[k,String(v??"")]));
 for(const [k,v] of Object.entries(typed))if(v.trim())values[k]=v;
 return archiveProposal(values,(values.worklistUrl??"").trim()?stationsOf(values.worklistStationAeTitles):[]);
}

// ---- Rules for giving medicines (one policy, DoseAdministrationModel.parsePolicy) ----
export type Named={code:string;en:string;fr:string};
export type Site=Named&{vein:boolean;injection:boolean};
export const REASON_GROUPS=["OMITTED","REFUSED","HELD","LATE","CORRECTION"] as const;
export type ReasonGroup=(typeof REASON_GROUPS)[number];
export const POLICY_TIMES=["checkValidSeconds","earlyToleranceSeconds","lateToleranceSeconds","lateEntryAfterSeconds"] as const;
export type DoseForm={sites:Site[];bedsidePin:boolean;identity:(Named&{manual:boolean})[];reasons:Record<ReasonGroup,Named[]>;minutes:Record<string,string>;witnessFor:string[];correctionWitness:boolean;
 inputs:string[];privileges:string[];report:string[];downtime:string;units:string[];routes:string[];siteLists:string[]};
/** The sites offered until the hospital approves its own list (DoseAdministrationModel.DEFAULT_SITES). */
export const STANDARD_SITES:Site[]=[
 {code:"EXISTING_DRIP_LINE",en:"Existing drip line",fr:"Perfusion déjà en place",vein:true,injection:false},{code:"LEFT_ARM",en:"Left arm",fr:"Bras gauche",vein:true,injection:true},
 {code:"RIGHT_ARM",en:"Right arm",fr:"Bras droit",vein:true,injection:true},{code:"ABDOMEN",en:"Abdomen",fr:"Abdomen",vein:false,injection:true},{code:"THIGH",en:"Thigh",fr:"Cuisse",vein:false,injection:true}];
const strings=(v:unknown)=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[];
/** The policy in force as a form; null opens an empty form in which no clinical value is suggested. */
export function doseForm(payload:Row|null):DoseForm{
 const p=payload??{},labels=(p.labels??{}) as Record<string,{en:string;fr:string}>,named=(code:string):Named=>({code,en:labels[code]?.en??"",fr:labels[code]?.fr??""});
 const manual=strings(p.manualIdentityMethods),reasons=(p.reasonCodes??{}) as Record<string,unknown>;
 const sites=Array.isArray(p.administrationSites)?(p.administrationSites as (Named&{uses:string[]})[]).map(s=>({code:s.code,en:s.en,fr:s.fr,vein:s.uses.includes("VEIN"),injection:s.uses.includes("INJECTION")})):STANDARD_SITES;
 return {sites,bedsidePin:p.bedsideWitnessPin!==false,identity:strings(p.identityMethods).map(c=>({...named(c),manual:manual.includes(c)})),
  reasons:Object.fromEntries(REASON_GROUPS.map(g=>[g,strings(reasons[g]).map(named)])) as Record<ReasonGroup,Named[]>,
  minutes:Object.fromEntries(POLICY_TIMES.map(k=>[k,typeof p[k]==="number"?String(p[k]/60):""])),witnessFor:strings(p.witnessRequiredFlags),correctionWitness:payload?p.correctionWitnessRequired===true:true,
  inputs:payload?strings(p.requiredSafetyInputIds):["m07.allergy_status"],privileges:strings(p.requiredPrivilegeCodes),
  // OMITTED in an earlier policy has no effect (DoseAdministrationModel.typedReferenceOutcomes): it is neither shown nor sent again.
  report:strings(p.escalationRequiredOutcomes).filter(x=>x!=="OMITTED"),
  downtime:typeof p.downtimeProcedureRef==="string"?p.downtimeProcedureRef:"",units:strings(p.doseUnitSystems),routes:strings(p.routeSystems),siteLists:strings(p.siteSystems)};
}
const wordsFit=(w:string)=>w.trim().length>0&&w.length<=120&&!/[<>\u0000-\u001f\u007f]/.test(w);
/** Rows with both languages and a short name each; null when one is incomplete or two are the same. A code of an earlier policy may have no words. */
function coded<T extends Named>(rows:T[],least:number):T[]|null{
 const out=rows.filter(r=>r.code||r.en.trim()||r.fr.trim()).map(r=>({...r,code:r.code||codeOf(r.en,64),en:r.en.trim(),fr:r.fr.trim()}));
 const fits=out.every((r,i)=>new RegExp("^[A-Z][A-Z0-9_]{"+(least-1)+",63}$").test(r.code)&&(wordsFit(r.en)&&wordsFit(r.fr)||!r.en&&!r.fr&&!!rows.find(x=>x.code===r.code))&&out.findIndex(x=>x.code===r.code)===i);
 return fits?out:null;
}
const seconds=(minutes:string,least:number)=>{const n=Number(minutes.trim().replace(",","."))*60,whole=Math.round(n);return minutes.trim()&&Number.isFinite(n)&&Math.abs(n-whole)<1e-6&&whole>=least&&whole<=31536000?whole:null;};
/** The sites as the policy stores them, or null: each needs a name in both languages and at least one use. */
export function sitesBody(sites:Site[]):Row[]|null{
 const rows=coded(sites,2);
 return rows&&rows.length>=1&&rows.length<=64&&rows.every(r=>r.en&&(r.vein||r.injection))?rows.map(r=>({code:r.code,en:r.en,fr:r.fr,uses:[...(r.vein?["VEIN"]:[]),...(r.injection?["INJECTION"]:[])]})):null;
}
/** One value of the policy in force changed alone: everything else goes back exactly as it was read, and the answer that was read is not touched. */
export const policyWith=(payload:Row,change:Row):Row=>({...payload,...change});
/** The whole policy from its form. The words of codes no longer used leave with them. */
export function policyBody(form:DoseForm):Made{
 const identity=coded(form.identity,2);
 if(!identity?.length||identity.length>16)return {bad:"identity"};
 const reasons={} as Record<ReasonGroup,Named[]>;
 for(const g of REASON_GROUPS){const rows=coded(form.reasons[g],3);if(!rows?.length||rows.length>64)return {bad:"reasons."+g};reasons[g]=rows;}
 const sites=sitesBody(form.sites);
 if(!sites)return {bad:"sites"};
 const times={} as Record<string,number>;
 for(const k of POLICY_TIMES){const v=seconds(form.minutes[k]??"",k==="checkValidSeconds"||k==="lateEntryAfterSeconds"?1:0);if(v===null)return {bad:k};times[k]=v;}
 const flags=form.witnessFor,token=/^[A-Z][A-Z0-9_]{1,63}$/,reason=/^[A-Z][A-Z0-9_]{2,63}$/,list=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{0,199}$/;
 if(flags.length>32||!flags.every(f=>token.test(f)))return {bad:"witnessFor"};
 if(!form.inputs.length)return {bad:"inputs"};
 if(!form.privileges.length||form.privileges.length>16||!form.privileges.every(p=>reason.test(p)))return {bad:"privileges"};
 for(const k of ["units","routes","siteLists"] as const)if(form[k].length>16||(k!=="siteLists"&&!form[k].length)||new Set(form[k]).size!==form[k].length||!form[k].every(x=>list.test(x)))return {bad:k};
 const downtime=evidenceOf(form.downtime);
 if(form.downtime.trim()&&!EVIDENCE.test(downtime))return {bad:"downtime"};
 const labels=Object.fromEntries([...identity,...Object.values(reasons).flat()].filter(r=>r.en).map(r=>[r.code,{en:r.en,fr:r.fr}]));
 return {body:{requiredSafetyInputIds:form.inputs,identityMethods:identity.map(r=>r.code),manualIdentityMethods:identity.filter(r=>r.manual).map(r=>r.code),doseUnitSystems:form.units,routeSystems:form.routes,siteSystems:form.siteLists,
  ...times,witnessRequiredFlags:flags,correctionWitnessRequired:form.correctionWitness,requiredPrivilegeCodes:form.privileges,reasonCodes:Object.fromEntries(REASON_GROUPS.map(g=>[g,reasons[g].map(r=>r.code)])),
  escalationRequiredOutcomes:form.report,downtimeProcedureRef:form.downtime.trim()?downtime:null,labels,administrationSites:sites,bedsideWitnessPin:form.bedsidePin}};
}
/** Checks that a new policy takes away from the one in force, in words. */
export function weakerPolicy(before:Row|null,after:Row):Pair[]{
 if(!before)return [];
 const gone=(k:string)=>strings(before[k]).some(x=>!strings(after[k]).includes(x)),out:Pair[]=[];
 if(gone("requiredSafetyInputIds"))out.push(["A dose could be given without one of the safety checks asked for today.","Une dose pourrait être donnée sans l’un des contrôles de sécurité exigés aujourd’hui."]);
 if(gone("witnessRequiredFlags"))out.push(["Fewer medicines will need a witness. A controlled medicine still needs one.","Moins de médicaments exigeront un témoin. Un médicament contrôlé en exige toujours un."]);
 if(before.correctionWitnessRequired===true&&after.correctionWitnessRequired!==true)out.push(["A dose record could be corrected without a witness.","Une dose enregistrée pourrait être corrigée sans témoin."]);
 if(before.bedsideWitnessPin!==false&&after.bedsideWitnessPin===false)out.push(["The witness of a dose would no longer confirm at the bedside with their own PIN.","Le témoin d’une dose ne confirmerait plus au chevet avec son propre code PIN."]);
 return out;
}
/** What is sent to the service that keeps the policy. */
export function policyProposal(payload:Row,evidence:string):Made{
 return evidenceFits(evidence)?{body:{evidenceRef:evidenceOf(evidence),payload}}:{bad:"source"};
}

// ---- Prescribing rules, interactions and release time (MedicationConfig.validate) ----
export type InteractionPair={a:string[];b:string[];severity:string;code:string;action:string};
export const SEVERITIES:Record<string,Pair>={CONTRAINDICATED:["Never together","Contre-indiquée"],MAJOR:["Major","Majeure"],MODERATE:["Moderate","Modérée"],MINOR:["Minor","Mineure"]};
export const INTERACTION_ACTIONS:Record<string,Pair>={BLOCK:["Stop the prescription","Arrêter la prescription"],OVERRIDE_REQUIRED:["Ask for a written reason","Demander un motif écrit"],INFORM:["Show a warning","Afficher un avertissement"]};
export const SAFETY_INPUTS:Record<string,Pair>={"m07.allergy_status":["Allergies of the patient","Allergies du patient"],"medication.active_orders":["Medicines the patient takes now","Médicaments en cours du patient"],
 "medication.reconciled_history":["Medicines taken before admission, compared","Médicaments pris avant l’admission, comparés"],"m09.dose_event":["Doses already given","Doses déjà données"]};
export type PairChange={pair:InteractionPair;change:"new"|"changed"|"same"|"removed";before?:InteractionPair};
const pairKey=(p:InteractionPair)=>JSON.stringify([[...p.a].map(x=>x.toLowerCase()).sort(),[...p.b].map(x=>x.toLowerCase()).sort()]);
/** The waiting list beside the one in force, what differs first: the approver sees every pair, and also the ones that would no longer be checked. */
export function pairChanges(active:InteractionPair[],waiting:InteractionPair[]):PairChange[]{
 // Looked up by its two medicines, not searched: a list may hold 5,000 pairs.
 const left=new Map<string,InteractionPair[]>();for(const p of active){const k=pairKey(p),same=left.get(k);if(same)same.push(p);else left.set(k,[p]);}
 const out=waiting.map((pair):PairChange=>{
  const before=left.get(pairKey(pair))?.shift();
  if(!before)return {pair,change:"new"};
  return before.severity===pair.severity&&before.action===pair.action&&before.code===pair.code?{pair,change:"same"}:{pair,change:"changed",before};
 });
 const order=["removed","changed","new","same"];
 return [...out,...[...left.values()].flat().map((pair):PairChange=>({pair,change:"removed"}))].sort((x,y)=>order.indexOf(x.change)-order.indexOf(y.change));
}
/** How many pairs in force would no longer be checked, or only with a lighter effect: a safety check switched off. */
export function weakerPairs(active:InteractionPair[],next:InteractionPair[]):number{
 const rank=(p:InteractionPair)=>Object.keys(INTERACTION_ACTIONS).indexOf(p.action),strictest=new Map<string,number>();
 for(const p of next){const k=pairKey(p);strictest.set(k,Math.min(rank(p),strictest.get(k)??9));}
 return active.filter(p=>(strictest.get(pairKey(p))??9)>rank(p)).length;
}
/** The longest interaction list the service takes, in characters (MedicationInteractions.MAX_LIST_BODY): room for 5,000 pairs. */
export const INTERACTION_LIST_LIMIT=1500000;
export const PAIR_CHANGES:Record<PairChange["change"],Pair>={new:["New","Nouvelle"],changed:["Changed","Modifiée"],same:["Unchanged","Inchangée"],removed:["No longer checked","Ne sera plus contrôlée"]};
/** The pairs of a waiting version as the service sent them, or null: then nobody is offered to approve it. */
export const waitingPairs=(payload:unknown):InteractionPair[]|null=>{const pairs=(payload as {pairs?:unknown}|null|undefined)?.pairs;return Array.isArray(pairs)&&pairs.length?pairs as InteractionPair[]:null;};
const reasonList=(codes:string[])=>codes.length<=64&&new Set(codes).size===codes.length&&codes.every(c=>/^[A-Z][A-Z0-9_]{2,63}$/.test(c));
export function medicationProposal(kind:"M08_RELEASE_POLICY"|"M08_RULE_PACKAGE"|"M08_INTERACTION_CONTENT",f:{minutes?:string;inputs?:string[];packageKey?:string;reasons?:string[];pairs?:InteractionPair[]},evidence:string):Made{
 let payload:Row;
 if(kind==="M08_RELEASE_POLICY"){const s=seconds(f.minutes??"",1);if(s===null||s>86400)return {bad:"minutes"};payload={ticketTtlSeconds:s};}
 else{
  const reasons=f.reasons??[];
  if(!reasonList(reasons))return {bad:"reasons"};
  if(kind==="M08_RULE_PACKAGE"){
   if(!f.inputs?.length||f.inputs.length>32)return {bad:"inputs"};
   const key=(f.packageKey??"").trim();
   if(!key||key.length>120)return {bad:"packageKey"};
   payload={requiredInputIds:f.inputs,rules:[{m30PackageKey:key}],overrideReasonCodes:reasons};
  }else{
   const pairs=f.pairs??[];
   if(!pairs.length||pairs.length>5000||!pairs.every(p=>p.a.length&&p.b.length&&SEVERITIES[p.severity]&&INTERACTION_ACTIONS[p.action]&&/^[A-Z][A-Z0-9_]{2,63}$/.test(p.code)))return {bad:"pairs"};
   payload={pairs,overrideReasonCodes:reasons};
  }
 }
 return evidenceFits(evidence)?{body:{kind,payload,evidenceRef:evidenceOf(evidence)}}:{bad:"source"};
}

// ---- Specialty programmes (SpecialtyStore.proposeActivation, proposePathway, addClosureReason) ----
/** The short name of a pathway or a reason is made from its English name. packages: the specialties installed here. */
export function specialtyProposal(kind:"package"|"pathway"|"reason",f:Record<string,string>,packages:readonly string[]):Made{
 const get=(k:string)=>(f[k]??"").trim(),long=(k:string,max:number)=>get(k).length>=3&&get(k).length<=max;
 if(kind==="package")return !packages.includes(get("pack"))?{bad:"pack"}:!long("protocol",240)?{bad:"protocol"}:{body:{packageCode:get("pack"),protocolRef:get("protocol")}};
 const [en,fr]=kind==="pathway"?["pathEn","pathFr"]:["reasonEn","reasonFr"],code=codeOf(get(en),64);
 if(!long(en,160)||!/^[A-Z][A-Z0-9_]{1,63}$/.test(code))return {bad:en};
 if(!long(fr,160))return {bad:fr};
 if(kind==="reason")return {body:{code,labelEn:get(en),labelFr:get(fr)}};
 if(!packages.includes(get("pathPack")))return {bad:"pathPack"};
 if(!long("pathProtocol",240))return {bad:"pathProtocol"};
 if(!/^[1-9]\d{0,5}$/.test(get("pathVersion")))return {bad:"pathVersion"};
 return {body:{packageCode:get("pathPack"),pathwayCode:code,pathwayVersion:Number(get("pathVersion")),labelEn:get(en),labelFr:get(fr),protocolRef:get("pathProtocol")}};
}
