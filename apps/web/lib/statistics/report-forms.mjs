// The report side of the statistician workspace, as pure functions (tests/statistics_report_forms.test.mjs): checking an official form before it is
// uploaded, which form is in force for a month, the form a stored report keeps, the DHIS2 file, facility identity from the settings,
// the notes of partial figures, reading a large report in pages, and recording a printout once. No browser or framework imports.
import {validateTemplate} from "./rma.mjs";

/**
 * @typedef {import("./types").RmaTemplate} RmaTemplate
 * @typedef {import("./types").RmaDocument} RmaDocument
 * @typedef {{id:string,effectiveFrom:string,activatedBy?:string|null,activatedAt?:string|null}} Activation
 * @typedef {{id:string,reportType:string,formName:string,revision:string,templateKey?:string,status?:string,activations?:Activation[],layout?:unknown,
 *   layoutBytes?:number,cells?:number,mappedCells?:number,createdAt?:string|null,createdBy?:string|null,effectiveFrom?:string,[extra:string]:unknown}} TemplateVersion
 * @typedef {{code:"empty"|"too_large"|"not_json"|"shape",at?:string,message?:string,bytes?:number}} LayoutProblem
 */

const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const filled=v=>typeof v==="string"&&v.trim()!=="";

// ---------- checking a layout file ----------

/** The largest layout file that is sent: 512 KB as bytes, the limit of the service. The draft layout shipped with the software is 14 KB. */
export const MAX_LAYOUT_BYTES=512*1024;
/** The template of a report with no form of its own: the flat table of figures. */
export const FLAT_KEY="statistics-flat";

/**
 * Reads the text of a layout file and checks it before anything is sent. Every problem says what it is and, for the shape, where it is.
 * @param {string} text @returns {{ok:true,layout:RmaTemplate,bytes:number}|{ok:false,problems:LayoutProblem[]}}
 */
export function readLayout(text){
 const source=typeof text==="string"?text:"";
 if(source.trim()==="")return {ok:false,problems:[{code:"empty"}]};
 const bytes=new TextEncoder().encode(source).length;
 if(bytes>MAX_LAYOUT_BYTES)return {ok:false,problems:[{code:"too_large",bytes}]};
 let parsed;
 try{parsed=JSON.parse(source);}catch(e){return {ok:false,problems:[{code:"not_json",message:e instanceof Error?e.message:""}]};}
 const check=validateTemplate(parsed);
 if(check.ok)return {ok:true,layout:parsed,bytes};
 return {ok:false,problems:check.errors.map(e=>{
  const cut=e.indexOf(": ");
  return cut>0?{code:"shape",at:e.slice(0,cut),message:e.slice(cut+2)}:{code:"shape",at:"",message:e};
 })};
}

/** The French of what validateTemplate says (lib/statistics/rma.mjs). A message that is not here is shown as it is. */
const FRENCH=[
 [/^lower-case letters, digits, dot, hyphen or underscore$/,"lettres minuscules, chiffres, point, trait d'union ou tiret bas"],
 [/^English and French text required$/,"texte en anglais et en français obligatoire"],
 [/^true or false required$/,"la valeur true ou false est obligatoire"],
 [/^a template that is not the official form must say so in English and French$/,"un modèle qui n'est pas le formulaire officiel doit le dire en anglais et en français"],
 [/^a list required$/,"une liste est obligatoire"],
 [/^id and English and French label required$/,"identifiant et libellé en anglais et en français obligatoires"],
 [/^duplicate id (.+)$/,"identifiant en double : $1"],
 [/^duplicate section id (.+)$/,"identifiant de section en double : $1"],
 [/^duplicate row id (.+)$/,"identifiant de ligne en double : $1"],
 [/^duplicate column id (.+)$/,"identifiant de colonne en double : $1"],
 [/^1 to 60 sections required$/,"de 1 à 60 sections obligatoires"],
 [/^1 to 200 rows required$/,"de 1 à 200 lignes obligatoires"],
 [/^1 to 10 signatures required$/,"de 1 à 10 signatures obligatoires"],
 [/^must be an object$/,"doit être un objet"],
 [/^template must be an object$/,"le modèle doit être un objet"],
 [/^id required$/,"identifiant obligatoire"],
 [/^title in English and French required$/,"titre en anglais et en français obligatoire"],
 [/^label in English and French required$/,"libellé en anglais et en français obligatoire"],
 [/^role in English and French required$/,"fonction en anglais et en français obligatoire"],
 [/^source must be null or an object$/,"la source doit être nulle ou un objet"],
 [/^unknown area (.*)$/,"domaine inconnu : $1"],
 [/^indicator key must be (.+)$/,"la clé de l'indicateur doit être $1"],
 [/^breakdown must be an object$/,"la ventilation doit être un objet"],
 [/^breakdown key or value not allowed: (.*)$/,"clé ou valeur de ventilation non admise : $1"],
 [/^columns must be a list of 1 to 40$/,"les colonnes doivent être une liste de 1 à 40"],
 [/^a short text of at most 20 letters, digits, dots, hyphens or underscores, such as 2026\.1$/,"un texte court d'au plus 20 lettres, chiffres, points, traits d'union ou tirets bas, par exemple 2026.1"],
 [/^key not allowed at the top level$/,"clé non admise au premier niveau"],
 [/^dataElement must be a DHIS2 identifier of 11 letters and digits$/,"dataElement doit être un identifiant DHIS2 de 11 lettres et chiffres"],
 [/^categoryOptionCombo must be a DHIS2 identifier of 11 letters and digits$/,"categoryOptionCombo doit être un identifiant DHIS2 de 11 lettres et chiffres"],
 [/^only dataElement and categoryOptionCombo are allowed$/,"seuls dataElement et categoryOptionCombo sont admis"],
 [/^a row with columns carries the DHIS2 element on its columns$/,"une ligne qui a des colonnes porte l'élément DHIS2 sur ses colonnes"],
 [/^same DHIS2 element and category as (.+)$/,"même élément et même catégorie DHIS2 que $1"]
];
/**
 * One problem of a layout file in words: the place first, then what is wrong there.
 * @param {LayoutProblem} problem @param {string} lang @returns {string}
 */
export function problemWords(problem,lang){
 const fr=lang==="fr";
 if(problem.code==="empty")return fr?"Le fichier est vide.":"The file is empty.";
 if(problem.code==="too_large"){
  const kb=n=>String(Math.ceil(n/1024));
  return fr?`Le fichier est trop volumineux : ${kb(problem.bytes??MAX_LAYOUT_BYTES+1)} Ko, pour ${kb(MAX_LAYOUT_BYTES)} Ko au plus.`:
   `The file is too large: ${kb(problem.bytes??MAX_LAYOUT_BYTES+1)} KB, and the most allowed is ${kb(MAX_LAYOUT_BYTES)} KB.`;
 }
 if(problem.code==="not_json")return (fr?"Le fichier n'est pas un fichier JSON lisible.":"The file is not readable JSON.")+(problem.message?" ("+problem.message+")":"");
 const message=problem.message??"";
 let said=message;
 if(fr)for(const [pattern,french] of FRENCH)if(pattern.test(message)){said=message.replace(pattern,french);break;}
 return problem.at?problem.at+(fr?" : ":": ")+said:said;
}

// ---------- versions of a form ----------

/** The versions in the answer of the service, whatever wraps them. @param {unknown} data @returns {TemplateVersion[]} */
export function versionList(data){
 const d=/** @type {any} */(data);
 const list=Array.isArray(d)?d:Array.isArray(d?.items)?d.items:[];
 return list.filter(v=>isObject(v)&&filled(v.id));
}
const month=v=>typeof v==="string"&&/^\d{4}-\d{2}/.test(v)?v.slice(0,7):"";
const stamp=v=>typeof v==="string"?v:"";
/**
 * The version in force for a period, by the rule of the service: among the activations of that report type from the month of the period's first day
 * or earlier, the one from the latest month; when two were recorded for the same month, the one recorded last. None when nothing applies yet.
 * @param {unknown} versions @param {string} reportType @param {string} periodStart YYYY-MM-DD or YYYY-MM @returns {TemplateVersion|null}
 */
export function activeVersion(versions,reportType,periodStart){
 const wanted=month(periodStart);
 if(!wanted)return null;
 /** @type {{version:TemplateVersion,from:string,at:string}[]} */
 const fit=[];
 for(const version of versionList(versions)){
  if(version.reportType!==reportType)continue;
  for(const a of Array.isArray(version.activations)?version.activations:[]){
   const from=month(a?.effectiveFrom);
   if(from&&from<=wanted)fit.push({version,from,at:stamp(a?.activatedAt)});
  }
 }
 fit.sort((a,b)=>b.from.localeCompare(a.from)||b.at.localeCompare(a.at));
 return fit.length>0?fit[0].version:null;
}
const STATES=new Set(["DRAFT","SCHEDULED","ACTIVE","SUPERSEDED"]);
/** The key of the words for where a version stands. @param {unknown} status @returns {string} */
export function stateWords(status){
 return "form.state."+(typeof status==="string"&&STATES.has(status)?status:"UNKNOWN");
}
/** The layout of a version when it can be used to draw a report; null otherwise. @param {unknown} version @returns {RmaTemplate|null} */
export function usableLayout(version){
 let layout=/** @type {any} */(version)?.layout;
 if(typeof layout==="string"){try{layout=JSON.parse(layout);}catch{return null;}}
 return validateTemplate(layout).ok?layout:null;
}
/** How many cells a layout has, and how many of them have a DHIS2 element. A row without columns is one cell. */
export function layoutCells(layout){
 let cells=0,mapped=0,rows=0;
 for(const s of layout?.sections??[])for(const r of s.rows??[]){
  rows+=1;
  for(const c of Array.isArray(r.columns)?r.columns:[r]){cells+=1;if(filled(c?.dhis2?.dataElement))mapped+=1;}
 }
 return {sections:(layout?.sections??[]).length,rows,cells,mapped};
}
/** What is sent with a new report prepared on a version: the version, the key of its layout and its revision. */
export function templateIdentity(version){
 return {templateId:String(version.id),templateKey:String(version.templateKey??/** @type {any} */(version.layout)?.key??""),templateVersion:String(version.revision)};
}
/**
 * The layout a stored report is drawn with: always the one it was prepared with (`templateId`), never the one in force now.
 * "assigned": a version of the hospital's form. "draft": the draft layout shipped with the software. "none": the report has no form (flat figures).
 * "unavailable": the form recorded with the report is not among `versions` or cannot be used; nothing else is put in its place.
 * @param {any} report @param {unknown} versions the versions read for this report, with their layout @param {RmaTemplate} draft
 * @returns {{origin:"assigned"|"draft"|"none"|"unavailable",layout:RmaTemplate|null,version:TemplateVersion|null}}
 */
export function reportLayout(report,versions,draft){
 if(filled(report?.templateId)){
  const hit=versionList(versions).find(v=>v.id===report.templateId)??null;
  const layout=hit?usableLayout(hit):null;
  return layout?{origin:"assigned",layout,version:hit}:{origin:"unavailable",layout:null,version:null};
 }
 const key=filled(report?.templateKey)?report.templateKey:report?.content?.template?.key;
 if(!filled(key)||key===FLAT_KEY)return {origin:"none",layout:null,version:null};
 return key===draft.key?{origin:"draft",layout:draft,version:null}:{origin:"unavailable",layout:null,version:null};
}

// ---------- DHIS2 ----------

const sendable=v=>isObject(v)&&filled(v.dataElement)&&(typeof v.value==="string"||typeof v.value==="number")&&String(v.value).trim()!=="";
const count=v=>Array.isArray(v)?v.length:0;
/**
 * What the DHIS2 file holds, counted: the values, the cells of the form that have no DHIS2 element, and the cells left out because they have no figure.
 * Null when the answer is not a whole data value set: no period, organisation unit or data set, or a value that is empty.
 * @param {unknown} answer the answer of `GET stat-reports/{id}/dhis2`
 * @returns {{period:string,orgUnit:string,dataSet:string,values:number,unmapped:number,omitted:number,payloadSha256:string}|null}
 */
export function dhis2Summary(answer){
 const a=/** @type {any} */(answer),set=a?.dataValueSet;
 if(!isObject(set)||!Array.isArray(set.dataValues)||!filled(set.period)||!filled(set.orgUnit)||!filled(set.dataSet))return null;
 if(!set.dataValues.every(sendable)||typeof a.payloadSha256!=="string"||!/^[0-9a-f]{64}$/.test(a.payloadSha256))return null;
 return {period:set.period,orgUnit:set.orgUnit,dataSet:set.dataSet,values:set.dataValues.length,unmapped:count(a.unmapped),omitted:count(a.omitted),payloadSha256:a.payloadSha256};
}
/**
 * The text of the DHIS2 file: the data value set exactly as the service built it, so that it is the payload whose hash is recorded.
 * A figure without a value is not in it (the service leaves it out and lists it under `omitted`); a set that holds an empty value is refused whole,
 * never repaired here and never written with a zero. The lists of what was left out are for the screen and are not written.
 * @param {unknown} answer @returns {string}
 */
export function dhis2FileText(answer){
 if(!dhis2Summary(answer))throw new Error("not a DHIS2 data value set");
 return JSON.stringify(/** @type {any} */(answer).dataValueSet,null,1);
}
const TRANSMISSION=new Set(["QUEUED","SENT","ACCEPTED","REJECTED","FAILED"]);
/** The key of the words for a transmission status. A status that is not known reads as unknown, never as sent. @param {unknown} status @returns {string} */
export function transmissionWords(status){
 return "dhis.status."+(typeof status==="string"&&TRANSMISSION.has(status)?status:"UNKNOWN");
}
/** The outcomes that can be recorded on a transmission at a status. Accepted, rejected and failed are final. @param {unknown} status @returns {string[]} */
export function nextOutcomes(status){
 return status==="QUEUED"?["SENT","ACCEPTED","REJECTED","FAILED"]:status==="SENT"?["ACCEPTED","REJECTED","FAILED"]:[];
}
/**
 * A cell of the form in words ("Section · Row · Column"), from the laid-out report. A cell that is not in it reads by its row id.
 * @param {RmaDocument|null|undefined} rma @param {{sectionId?:unknown,rowId?:unknown,columnId?:unknown}} cell @returns {string}
 */
export function cellWords(rma,cell){
 const section=rma?.sections.find(s=>s.id===cell.sectionId);
 const row=section?.rows.find(r=>r.id===cell.rowId);
 if(!section||!row)return String(cell.rowId??"");
 const column=row.cells.length>1?row.cells.find(c=>c.columnId===cell.columnId):null;
 return [section.title,row.label,...(column?[column.label]:[])].join(" · ");
}

// ---------- facility identity ----------

/** The settings of the analytics service that identify the facility on a report and name its signatories, and the name each has on a signed report. */
export const IDENTITY_SETTINGS=Object.freeze({stat_facility_code:"facilityCode",stat_facility_name_on_reports:"facilityNameOnReports",stat_district:"district",stat_region:"region",
 stat_dhis2_org_unit:"dhis2OrgUnit",stat_dhis2_dataset_rma:"dhis2DatasetRma",stat_preparer_title:"preparerTitle",stat_approver_title:"approverTitle",
 stat_submitter_title:"submitterTitle",stat_surveillance_focal_person:"surveillanceFocalPerson",stat_census_method:"censusMethod"});
const text=v=>typeof v==="string"&&v.trim()!==""&&v.length<=300?v.trim():null;
/**
 * The identity in force now, from the answer of `GET facility-settings`. A setting that is absent, empty or not text is null: it reads "not configured".
 * @param {unknown} view @returns {Record<string,string|null>}
 */
export function settingsIdentity(view){
 const settings=/** @type {any} */(view)?.settings;
 const read=key=>text(Array.isArray(settings)?settings.find(s=>s&&s.key===key)?.value:undefined);
 return Object.fromEntries(Object.entries(IDENTITY_SETTINGS).map(([setting,name])=>[name,read(setting)]));
}
/**
 * The identity written on a report when it was signed (`identity` of `GET stat-reports/{id}`), which a later change of a setting does not alter.
 * Null for a report that is not signed, or was signed before identities were kept: the settings in force now are then shown.
 * @param {unknown} identity @returns {Record<string,string|null>|null}
 */
export function signedIdentity(identity){
 if(!isObject(identity))return null;
 return Object.fromEntries(Object.values(IDENTITY_SETTINGS).map(name=>[name,text(/** @type {any} */(identity)[name])]));
}

// ---------- partial figures ----------

/**
 * The fields of a service row that the note of a stored flat row stands for (lib/statistics/table.mjs writes the note from them).
 * @param {string} note @returns {{source?:"PAPER_REGISTER",reviewed?:boolean,partial?:boolean,notSubmitted?:number}}
 */
export function noteFields(note){
 if(note==="PAPER_REGISTER")return {source:"PAPER_REGISTER",reviewed:true};
 if(note==="PAPER_REGISTER_UNREVIEWED")return {source:"PAPER_REGISTER",reviewed:false};
 if(note==="PARTIAL_WARDS")return {partial:true};
 const m=/^PARTIAL_WARDS:(\d{1,4})$/.exec(typeof note==="string"?note:"");
 return m?{partial:true,notSubmitted:Number(m[1])}:{};
}
/**
 * The notes of a laid-out report, each once, with the letter its cells carry: the legend under the report.
 * @param {RmaDocument} rma @returns {{mark:string,note:string}[]}
 */
export function rmaNotes(rma){
 /** @type {{mark:string,note:string}[]} */
 const out=[];
 for(const s of rma?.sections??[])for(const r of s.rows)for(const c of r.cells){
  const note=/** @type {any} */(c).note;
  if(typeof note==="string"&&note!==""&&!out.some(n=>n.note===note))
   out.push({mark:String.fromCharCode(97+out.length%26)+(out.length>=26?String(Math.floor(out.length/26)):""),note});
 }
 return out;
}

// ---------- large reports ----------

/** The pages still to read of a report of `total` rows when `have` are there. @returns {{offset:number,limit:number}[]} */
export function pagesToRead(total,have,limit){
 const out=[];
 if(!Number.isInteger(total)||!Number.isInteger(have)||!Number.isInteger(limit)||limit<1)return out;
 for(let offset=have;offset<total;offset+=limit)out.push({offset,limit});
 return out;
}
/**
 * Every row of a stored report: the rows that came with it, then the remaining pages. A page that fails or comes back short gives no rows at all,
 * so a report is never shown, printed or saved in part.
 * @template R
 * @param {R[]} first @param {unknown} total @param {(offset:number,limit:number)=>Promise<any>} page @param {number} limit
 * @returns {Promise<{ok:true,rows:R[]}|{ok:false,failure:any}>}
 */
export async function readAllRows(first,total,page,limit){
 const pages=pagesToRead(/** @type {number} */(total),first.length,limit);
 if(pages.length===0)return {ok:true,rows:first};
 const answers=await Promise.all(pages.map(p=>page(p.offset,p.limit)));
 const rows=[...first];
 for(const a of answers){
  if(!a||a.ok!==true)return {ok:false,failure:a&&a.ok===false?a:null};
  if(!Array.isArray(a.data?.rows))return {ok:false,failure:null};
  rows.push(...a.data.rows);
 }
 return rows.length===total?{ok:true,rows}:{ok:false,failure:null};
}

// ---------- printing ----------

/**
 * Keeps a printout from being recorded twice. The Print button records the printout and then opens the print window, which raises the browser's
 * print event; Ctrl+P and the browser menu raise the event alone. `mustRecord` is asked in the event: true when nothing has recorded this printout.
 */
export function printGate(){
 let byButton=false,open=false;
 return {
  /** The Print button has recorded the printout it is about to open. */
  recorded(){byButton=true;},
  /** Asked when the browser is about to print. One print window is one printout, even when the event comes twice. */
  mustRecord(){
   if(open)return false;
   open=true;
   if(byButton){byButton=false;return false;}
   return true;
  },
  /** The print window has closed. */
  printed(){open=false;byButton=false;}
 };
}
