// Lists a hospital edits as rows (add, change, remove, order) instead of typed signs. Each shape reads the text a form already sends into rows and
// writes the rows back in exactly that text, so the body a service receives does not change. Pure, so it is tested without a browser.
import type {ChoicesFrom} from "./setting-choices.ts";
type Locale="en"|"fr";
type Words=[en:string,fr:string];
export type Choice={value:string;label:string};
/** What a box offers: the list, and the code in force when it is no longer in it. */
export const pickOptions=(options:Choice[],value:string):Choice[]=>!value||options.some(o=>o.value===value)?options:[{value,label:value},...options];
export type Cell={label:string;/** The code is looked up in the diagnosis list, which is too long to offer whole. */search?:"diagnosis";kind:"text"|"select"|"checks"|"time"|"number";options?:(row:string[])=>Choice[];/** Signs that part the values of this shape: they cannot be typed. */bars?:RegExp;
 /** Not every row needs this box. */optional?:boolean;/** Shown for this row at all. */when?:(row:string[])=>boolean;width?:"wide"};
export type Shape="codes"|"lines"|"list"|"numbers"|"times"|"pairs"|"ranges"|"checksByCode"|"rules"|"rooms"|"questions"|"texts";
/** What the register says about a value beside its type: the shape of its rows, the words of the boxes, or the known answers to tick. */
export type Look={rows?:Shape;columnsEn?:string[];columnsFr?:string[];/** One per box: the hospital's own list its code is picked from; null: it is typed. */columnsFrom?:(ChoicesFrom|null)[];tick?:string[];/** The hospital may add an answer that is not in the list. */tickOpen?:boolean;/** This answer stands alone. */tickAlone?:string;
 optionLabels?:Record<string,Words>;unitEn?:string;unitFr?:string};

const pick=(w:Words,l:Locale)=>w[l==="fr"?1:0];
const upper=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);
const choices=(words:Record<string,Words>,l:Locale)=>()=>Object.entries(words).map(([value,w])=>({value,label:pick(w,l)}));
const SIGNS:Record<string,Words>={BPS:["Blood pressure, upper figure","Tension, chiffre du haut"],BPD:["Blood pressure, lower figure","Tension, chiffre du bas"],HR:["Pulse (/min)","Pouls (/min)"],TEMP:["Temperature (°C)","Température (°C)"],RR:["Breathing (/min)","Respiration (/min)"],SPO2:["Oxygen (%)","Oxygène (%)"]};
const WHO:Record<string,Words>={AGE:["By age","Selon l’âge"],PREGNANT:["In pregnancy","Pendant la grossesse"]};
const MACHINES:Record<string,Words>={DX:["X-ray","Radiographie"],CR:["X-ray (plates)","Radiographie (plaques)"],US:["Ultrasound","Échographie"],CT:["CT scan","Scanner"],MR:["MRI","IRM"],MG:["Mammography","Mammographie"],RF:["Fluoroscopy","Radioscopie"],XA:["Angiography","Angiographie"],NM:["Nuclear medicine","Médecine nucléaire"],PT:["PET scan","TEP"]};
const LISTS:Record<string,Words>={LOCAL:["Hospital’s own code","Code de l’hôpital"],LOINC:["LOINC","LOINC"],"SNOMED-CT":["SNOMED CT","SNOMED CT"],RADLEX:["RadLex","RadLex"]};

/** The checks of the ward round, the answers of the recorded ones and what is signalled, in the words of the nurse's screen (components/nursing/ward-round.mjs;
 * tests/control_panel_words.test.mjs fails when the two differ). */
export const WARD_CHECKS:Record<string,Words>={VITALS:["Vital signs","Signes vitaux"],WOUND:["Wound care","Soins de plaie"],PAIN:["Pain","Douleur"],FLUIDS:["Fluids","Liquides"],
 DRIP_LINE:["Drip line","Perfusion"],OXYGEN:["Oxygen","Oxygène"],BLOOD_SUGAR:["Blood sugar","Glycémie"],FALLS_SKIN:["Falls and bedsores","Chutes et escarres"],
 INCIDENT:["Something else","Autre chose"],DOCTOR_REVIEW:["Doctor's review","Visite du médecin"]};
export const WARD_ANSWERS:Record<string,{id:string;words:Words;options?:string[]}[]>={
 WOUND:[{id:"kind",words:["Kind","Nature"],options:["SURGICAL","CUT_OR_INJURY","BURN","PRESSURE_SORE","ULCER"]},
  {id:"length",words:["Length (cm)","Longueur (cm)"]},
  {id:"width",words:["Width (cm)","Largeur (cm)"]},
  {id:"depth",words:["Depth (cm)","Profondeur (cm)"]},
  {id:"look",words:["Looks","Aspect"],options:["CLEAN_HEALING","RED_SWOLLEN","YELLOW_GREEN","BLACK_TISSUE","OPENED_UP"]},
  {id:"exudate",words:["Fluid","Écoulement"],options:["NONE","CLEAR","BLOODY","PUS"]},
  {id:"smell",words:["Bad smell","Mauvaise odeur"],options:["NO","YES"]},
  {id:"pain",words:["Pain (0 to 10)","Douleur (0 à 10)"]},
  {id:"nextChange",words:["Next change","Prochain changement"],options:["IN_12_HOURS","TOMORROW","IN_2_DAYS","IN_3_DAYS"]}],
 DRIP_LINE:[{id:"site",words:["Line is in","Voie posée"],options:["LEFT_HAND","RIGHT_HAND","LEFT_ARM","RIGHT_ARM"]},
  {id:"look",words:["Site looks","Aspect du point"],options:["HEALTHY","RED","SWOLLEN","PAINFUL","LEAKING"]},
  {id:"running",words:["Drip is running","La perfusion coule"],options:["YES","NO"]},
  {id:"action",words:["Action","Action"],options:["NONE","FLUSHED","REPLACED","REMOVED"]}],
 FALLS_SKIN:[{id:"fallRisk",words:["Risk of falling","Risque de chute"],options:["LOW","MEDIUM","HIGH"]},
  {id:"skin",words:["Skin over bones","Peau sur les os"],options:["HEALTHY","RED","BROKEN"]},
  {id:"mobility",words:["Moves","Mobilité"],options:["WALKS_ALONE","WALKS_WITH_HELP","STAYS_IN_BED"]},
  {id:"protection",words:["Protection","Protection"],options:["BED_RAILS_UP","TURNED_REGULARLY","CALL_BELL_IN_REACH","NONE_NEEDED"]}],
 INCIDENT:[{id:"what",words:["What happened","Ce qui s’est passé"],options:["FALL","BLEEDING","CONVULSION","BREATHING_DIFFICULTY","LINE_PULLED_OUT","FAMILY_CONCERN","OTHER"]}]};
export const WARD_WORDS:Record<string,Words>={SURGICAL:["Surgical","Chirurgicale"],CUT_OR_INJURY:["Cut or injury","Coupure ou blessure"],BURN:["Burn","Brûlure"],PRESSURE_SORE:["Pressure sore","Escarre"],
 ULCER:["Ulcer","Ulcère"],CLEAN_HEALING:["Clean and healing","Propre, cicatrise"],RED_SWOLLEN:["Red and swollen","Rouge et gonflée"],
 YELLOW_GREEN:["Yellow or green","Jaune ou verte"],BLACK_TISSUE:["Black tissue","Tissu noir"],OPENED_UP:["Opened up","Désunie"],
 NONE:["None","Aucune"],CLEAR:["Clear","Clair"],BLOODY:["Bloody","Sanglant"],PUS:["Pus","Pus"],NO:["No","Non"],YES:["Yes","Oui"],
 IN_12_HOURS:["In 12 hours","Dans 12 heures"],TOMORROW:["Tomorrow","Demain"],IN_2_DAYS:["In 2 days","Dans 2 jours"],IN_3_DAYS:["In 3 days","Dans 3 jours"],
 LEFT_HAND:["Left hand","Main gauche"],RIGHT_HAND:["Right hand","Main droite"],LEFT_ARM:["Left arm","Bras gauche"],RIGHT_ARM:["Right arm","Bras droit"],
 HEALTHY:["Healthy","Saine"],RED:["Red","Rouge"],SWOLLEN:["Swollen","Gonflé"],PAINFUL:["Painful","Douloureux"],LEAKING:["Leaking","Fuit"],
 FLUSHED:["Flushed","Rincée"],REPLACED:["Replaced","Remplacée"],REMOVED:["Removed","Retirée"],LOW:["Low","Faible"],MEDIUM:["Medium","Moyen"],
 HIGH:["High","Élevé"],BROKEN:["Broken","Lésée"],WALKS_ALONE:["Walks alone","Marche seul"],WALKS_WITH_HELP:["Walks with help","Marche avec aide"],
 STAYS_IN_BED:["Stays in bed","Reste au lit"],BED_RAILS_UP:["Bed rails up","Barrières relevées"],TURNED_REGULARLY:["Turn every 2 hours","Retourner toutes les 2 heures"],
 CALL_BELL_IN_REACH:["Call bell in reach","Sonnette à portée"],NONE_NEEDED:["None needed","Aucune nécessaire"],FALL:["Fall","Chute"],
 BLEEDING:["Bleeding","Saignement"],CONVULSION:["Convulsion","Convulsion"],BREATHING_DIFFICULTY:["Breathing difficulty","Gêne respiratoire"],
 LINE_PULLED_OUT:["Line or tube pulled out","Voie ou sonde arrachée"],FAMILY_CONCERN:["Family concern","Inquiétude de la famille"],
 OTHER:["Other","Autre"]};
export const WARD_REASONS:Record<string,Words>={WOUND_SIGNS_OF_INFECTION:["possible wound infection","infection possible de la plaie"],WOUND_NECROTIC_TISSUE:["black tissue in the wound","tissu noir dans la plaie"],
 WOUND_DEHISCENCE:["wound opened up","plaie désunie"],WOUND_PURULENT_EXUDATE:["pus from the wound","pus dans la plaie"],WOUND_MALODOUR:["bad smell from the wound","mauvaise odeur de la plaie"],
 WOUND_SEVERE_PAIN:["severe wound pain","douleur forte de la plaie"],DRIP_SITE_PHLEBITIS_SIGNS:["drip line problem: red, swollen or painful","problème de voie veineuse : rouge, gonflée ou douloureuse"],
 DRIP_SITE_INFILTRATION:["drip line problem: leaking","problème de voie veineuse : fuite"],DRIP_NOT_RUNNING:["drip line problem: not running","problème de voie veineuse : ne coule pas"],
 HIGH_FALL_RISK:["high risk of falling","risque de chute élevé"],PRESSURE_INJURY_RED_SKIN:["red skin over bones","peau rouge sur les points d’appui"],
 PRESSURE_INJURY_BROKEN_SKIN:["broken skin: start wound care","peau lésée : commencer le soin de plaie"],INCIDENT_REPORTED:["incident reported","incident signalé"]};
/** "WOUND.look": the answer of a recorded check that a rule watches; "INCIDENT" alone: whatever is recorded. */
const answerOf=(what:string)=>{const [kind,id]=what.split(".");return WARD_ANSWERS[kind]?.find(f=>f.id===id);};
const watched=(l:Locale)=>Object.entries(WARD_ANSWERS).flatMap(([kind,fields])=>[...fields.map(f=>({value:kind+"."+f.id,label:pick(WARD_CHECKS[kind],l)+": "+pick(f.words,l)})),
 {value:kind,label:pick(WARD_CHECKS[kind],l)+(l==="fr"?" : tout ce qui est noté":": anything recorded")}]);

const text=(label:string,more:Partial<Cell>={}):Cell=>({label,kind:"text",...more});
/** The boxes of one row. `own`: the names the register gives them. */
export function cellsOf(shape:Shape,l:Locale,own?:string[]):Cell[]{
 const w=(en:string,fr:string)=>l==="fr"?fr:en,name=(i:number,en:string,fr:string)=>own?.[i]??w(en,fr);
 switch(shape){
  case "codes":case "questions":return [text(name(0,"Short code","Code court"),{bars:/\|/g}),text(name(1,"In English","En anglais"),{bars:/\|/g,width:"wide"}),text(name(2,"In French","En français"),{bars:/\|/g,width:"wide"})];
  case "lines":return [text(name(0,"Entry","Entrée"),{width:"wide"})];
  case "list":return [text(name(0,"Entry","Entrée"),{bars:/,/g,width:"wide"})];
  case "numbers":return [{label:name(0,"Number","Nombre"),kind:"number"}];
  case "times":return [{label:name(0,"Time","Heure"),kind:"time"}];
  case "pairs":return [text(name(0,"Code","Code"),{bars:/[=,]/g}),text(name(1,"Goes with","Va avec"),{bars:/[=,]/g})];
  case "texts":return [text(name(0,"Heading","Titre")),text(name(1,"Text","Texte"),{width:"wide"})];
  case "ranges":{
   const byAge=(r:string[])=>r[1]!=="PREGNANT";
   return [{label:w("Sign","Constante"),kind:"select",options:choices(SIGNS,l)},{label:w("For whom","Pour qui"),kind:"select",options:choices(WHO,l)},{label:w("From age (months)","À partir de (mois)"),kind:"number",when:byAge},
    {label:w("To age (months)","Jusqu’à (mois)"),kind:"number",when:byAge},{label:w("Lowest usual","Plus bas habituel"),kind:"number"},{label:w("Highest usual","Plus haut habituel"),kind:"number"}];}
  case "checksByCode":return [text(w("Diagnosis","Diagnostic"),{search:"diagnosis",width:"wide"}),{label:w("Checks on the round","Contrôles de la visite"),kind:"checks",options:choices(WARD_CHECKS,l),optional:true,width:"wide"}];
  case "rules":return [{label:w("What the nurse records","Ce que l’infirmier note"),kind:"select",options:()=>watched(l)},
   {label:w("Worrying when","Préoccupant si"),kind:"checks",width:"wide",when:r=>!!answerOf(r[0])?.options,options:r=>(answerOf(r[0])?.options??[]).map(o=>({value:o,label:pick(WARD_WORDS[o],l)}))},
   {label:w("Worrying from","Préoccupant à partir de"),kind:"number",when:r=>{const f=answerOf(r[0]);return !!f&&!f.options;}},
   {label:w("What is said","Ce qui est signalé"),kind:"select",options:()=>Object.entries(WARD_REASONS).map(([value,w])=>({value,label:upper(pick(w,l))}))}];
  case "rooms":return [{label:w("Machine","Appareil"),kind:"select",options:choices(MACHINES,l)},{label:w("Code list","Liste de codes"),kind:"select",options:choices(LISTS,l)},text(w("Examination code","Code de l’examen"))];
 }
}
const JSONS:Shape[]=["checksByCode","rules","rooms","questions","texts"];
const split=(v:unknown)=>String(v??"").split(",").map(x=>x.trim()).filter(Boolean);
type Rule={kind?:unknown;field?:unknown;anyOf?:unknown[];atLeast?:unknown;always?:boolean;reason?:unknown};
/** The rows of a value as the form holds it, or null when the value has another shape: then the text itself is shown, never an empty list. */
export function readRows(shape:Shape,value:string):string[][]|null{
 if(!value.trim())return [];
 if(!JSONS.includes(shape)){
  if(shape==="codes"){const rows=value.split("\n").filter(x=>x.trim()).map(x=>x.split("|").map(y=>y.trim()));return rows.every(r=>r.length===3)?rows:null;}
  if(shape==="lines")return value.split("\n").map(x=>x.trim()).filter(Boolean).map(x=>[x]);
  const parts=split(value);
  if(shape==="pairs")return parts.map(x=>{const at=x.indexOf("=");return at<0?[x,""]:[x.slice(0,at).trim(),x.slice(at+1).trim()];});
  if(shape!=="ranges")return parts.map(x=>[x]);
  const rows=parts.map(x=>x.split(":")).map(p=>p[1]==="PREGNANT"&&p.length===4?[p[0],"PREGNANT","","",p[2],p[3]]:p.length===5?[p[0],"AGE",...p.slice(1)]:null);
  return rows.every(r=>r!==null)?rows as string[][]:null;
 }
 let v:unknown;
 try{v=JSON.parse(value);}catch{return null;}
 if(!v||typeof v!=="object")return null;
 const all=v as Record<string,unknown>;
 if(shape==="rules")return Array.isArray(v)?(v as Rule[]).map(r=>[String(r.kind??"")+(r.always?"":"."+String(r.field??"")),(r.anyOf??[]).join(","),r.atLeast===undefined?"":String(r.atLeast),String(r.reason??"")]):null;
 if(Array.isArray(v))return null;
 if(shape==="checksByCode")return Object.entries(all).map(([k,x])=>[k,Array.isArray(x)?x.join(","):""]);
 if(shape==="texts")return Object.values(all).every(x=>typeof x==="string")?Object.entries(all).map(([k,x])=>[k,String(x)]):null;
 if(shape==="questions")return Object.keys(all).length===1&&Array.isArray(all.questions)&&all.questions.every(q=>q&&typeof q==="object"&&"code" in q)?(all.questions as Record<string,unknown>[]).map(q=>[q.code,q.en,q.fr].map(x=>String(x??""))):null;
 return Object.entries(all).flatMap(([machine,lists])=>Object.entries((lists??{}) as Record<string,unknown>).flatMap(([list,codes])=>Array.isArray(codes)?codes.map(c=>[machine,list,String(c)]):[]));
}
/** An object by name. The same name twice would silently lose a row, so the second one is marked and rowProblem refuses it. */
const AGAIN="\u0002";
const byName=(all:[string,unknown][])=>{const out:Record<string,unknown>={};for(const [k,v] of all)out[k in out?k+AGAIN:k]=v;return out;};
/** The text of the rows, as the form sent it before. `join`: a text value holds no space after its commas. A row left wholly empty is not sent. */
export function writeRows(shape:Shape,rows:string[][],join=", "):string{
 const kept=rows.map(r=>r.map(c=>c.trim())).filter(r=>r.some((c,i)=>c&&!(shape==="ranges"&&i===1)));
 if(shape==="codes")return kept.map(r=>r.join("|")).join("\n");
 if(shape==="lines")return kept.map(r=>r[0]).join("\n");
 if(shape==="pairs")return kept.map(([a,b])=>b?a+"="+b:a).join(join);
 if(shape==="ranges")return kept.map(r=>(r[1]==="PREGNANT"?[r[0],"PREGNANT",r[4],r[5]]:[r[0],...r.slice(2)]).join(":")).join(join);
 if(!JSONS.includes(shape))return kept.map(r=>r[0]).join(join);
 if(!kept.length&&shape!=="rules"&&shape!=="checksByCode")return "";
 const out=(v:unknown)=>JSON.stringify(v,null,1);
 if(shape==="rules")return out(kept.map(([what,any,least,reason])=>{
  const [kind,field]=what.split(".");
  return !field?{kind,always:true,reason}:answerOf(what)&&!answerOf(what)!.options?{kind,field,...(least?{atLeast:Number(least)}:{}),reason}:{kind,field,anyOf:split(any),reason};}));
 if(shape==="checksByCode")return out(byName(kept.map(([k,v])=>[k,split(v)])));
 if(shape==="texts")return out(byName(kept.map(([k,v])=>[k,v])));
 if(shape==="questions")return out({questions:kept.map(([code,en,fr])=>({code,en,fr}))});
 const rooms:Record<string,Record<string,string[]>>={};
 for(const [machine,list,code] of kept)((rooms[machine]??={})[list]??=[]).push(code);
 return out(rooms);
}
/** The first row that cannot be sent: a box left empty, a number that is none, or the same entry twice. null when all can. */
export function rowProblem(shape:Shape,rows:string[][],l:Locale):{row:number;why:"empty"|"number"|"twice"}|null{
 const cells=cellsOf(shape,l),seen=new Set<string>();
 for(const [row,r] of rows.entries()){
  if(!r.some((c,i)=>c.trim()&&!(shape==="ranges"&&i===1)))continue;
  for(const [i,cell] of cells.entries()){
   if(cell.when&&!cell.when(r))continue;
   const v=(r[i]??"").trim();
   if(!v&&!cell.optional&&!(shape==="pairs"&&r[0].trim()==="HOSPITAL"))return {row,why:"empty"};
   if(v&&cell.kind==="number"&&!/^\d+(\.\d+)?$/.test(v))return {row,why:"number"};
  }
  const key=["rules","rooms","ranges"].includes(shape)?r.join("\u0001"):r[0].trim();
  if(seen.has(key)||key.endsWith(AGAIN))return {row,why:"twice"};
  seen.add(key);
 }
 return null;
}
export const emptyRow=(shape:Shape):string[]=>shape==="ranges"?["","AGE","","","",""]:cellsOf(shape,"en").map(()=>"");
/** A short code made of the English name, so that nobody has to invent one: "Broken seal" → "BROKEN_SEAL". */
export const codeFrom=(name:string,max=24)=>{
 const code=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[^A-Z]+/,"").slice(0,max).replace(/_+$/,"");
 return code.length<2?"":code;
};

// ---- known answers to tick --------------------------------------------------------------------------------------------------------------------
export type Ticks={how:"list"|"text"|"lines"|"codes";options:Choice[];/** Both names of an answer, for a list that stores them. */names?:Record<string,Words>;open?:boolean;alone?:string};
/** The answers ticked in a value, in their order. */
export const readTicks=(t:Ticks,value:string):string[]=>t.how==="codes"?(readRows("codes",value)??[]).map(r=>r[0]):t.how==="lines"?value.split("\n").map(x=>x.trim()).filter(Boolean):split(value);
/** The value after one answer is ticked or cleared; the others keep their place, and a stored name is never rewritten. */
export function tick(t:Ticks,value:string,answer:string,on:boolean):string{
 const now=readTicks(t,value).filter(x=>x!==answer),next=!on?now:answer===t.alone?[answer]:[...now.filter(x=>x!==t.alone),answer];
 if(t.how!=="codes")return next.join(t.how==="lines"?"\n":t.how==="text"?",":", ");
 const had=new Map((readRows("codes",value)??[]).map(r=>[r[0],r]));
 return writeRows("codes",next.map(x=>had.get(x)??[x,...(t.names?.[x]??[x,x])]));
}
/** One line for a list: the words of its first entries. */
export function listWords(value:string,l:Locale,shape?:Shape,ticks?:Ticks):string{
 if(ticks)return readTicks(ticks,value).map(v=>ticks.options.find(o=>o.value===v)?.label??v).join(", ");
 const rows=readRows(shape!,value);
 if(!rows)return value;
 const cells=cellsOf(shape!,l),word=(r:string[],i:number)=>cells[i].kind==="select"?cells[i].options!(r).find(o=>o.value===r[i])?.label??r[i]:r[i];
 return rows.map(r=>shape==="codes"||shape==="questions"?r[l==="fr"?2:1]:shape==="pairs"?r.filter(Boolean).join(" → "):shape==="checksByCode"&&r[0]==="*"?(l==="fr"?"Tous les patients":"Every patient"):word(r,0)).join(", ");
}
