/**
 * The laboratory's printable lists: the answers of the laboratory service (M11), the stores (M22) and the price read of billing (M19) turned into
 * sheets. Pure, so it is tested without a browser. A value the hospital has not set is said to be not set; none is ever made up here.
 */
import type {Cell,Col,Lang,Sheet,Tone} from "../../components/print-lists/types.ts";
import {labMarker} from "../../components/lab/lab-stock.ts";
import {plain} from "../audit/activity.ts";
import {amountOf} from "../list-output.ts";
import {currencyNameNow} from "../currency-words.ts";

export type Row=Record<string,unknown>;
/** Dates in the hospital's own format. day: a YYYY-MM-DD; time: a moment. today: the hospital's day, YYYY-MM-DD. */
export type Fmt={day:(v:string)=>string;time:(v:string)=>string;today:string};
const s=(v:unknown)=>v==null?"":String(v).trim();
const list=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
const orNull=(v:unknown):string|null=>s(v)||null;
const pick=(lang:Lang)=>(en:string,fr:string)=>lang==="fr"?fr:en;
const order=(lang:Lang)=>new Intl.Collator(lang,{sensitivity:"base",numeric:true}).compare;
export const activeOf=(rows:unknown):Row[]=>list(rows).filter(r=>r.status==="ACTIVE");
/**
 * What the laboratory uses plus what waits for its approval: the newest proposal of a test, or of a range for one group of patients, that has nothing
 * approved yet. The paper says in words that it waits, so a hospital can check its whole list by hand without a proposal passing for an approved value.
 */
const waits=(r:Row|undefined)=>r?.status==="PROPOSED";
const keyOf=(r:Row)=>[r.testCode,r.analyteCode,r.unit,r.appliesToSex,r.ageFromDays,r.ageToDays].map(s).join("|");
function withProposals(rows:unknown):Row[]{
 const used=activeOf(rows),seen=new Set(used.map(keyOf)),open=list(rows).filter(waits).sort((a,b)=>Number(b.version??0)-Number(a.version??0));
 return [...used,...open.filter(r=>!seen.has(keyOf(r))&&seen.add(keyOf(r)))];
}
const waitWord=(lang:Lang)=>pick(lang)("waiting for approval","en attente d’approbation");
const analytesOf=(t:Row):string[]=>Array.isArray(t.requiredAnalytes)?t.requiredAnalytes.map(s).filter(Boolean):[];

/** Samples, sections and result lines a hospital writes as one plain word. Any other name stays as the hospital wrote it. */
const WORDS:Record<string,[string,string]>={BLOOD:["Blood","Sang"],WHOLE_BLOOD:["Whole blood","Sang total"],SERUM:["Serum","Sérum"],PLASMA:["Plasma","Plasma"],URINE:["Urine","Urine"],
 STOOL:["Stool","Selles"],FAECES:["Stool","Selles"],FECES:["Stool","Selles"],SPUTUM:["Sputum","Crachat"],SWAB:["Swab","Écouvillon"],SALIVA:["Saliva","Salive"],TISSUE:["Tissue","Tissu"],
 PUS:["Pus","Pus"],SEMEN:["Semen","Sperme"],FLUID:["Body fluid","Liquide biologique"],CAPILLARY:["Capillary blood","Sang capillaire"],CSF:["Cerebrospinal fluid","Liquide céphalorachidien"],
 HEMATOLOGY:["Hematology","Hématologie"],HAEMATOLOGY:["Hematology","Hématologie"],BIOCHEMISTRY:["Biochemistry","Biochimie"],MICROBIOLOGY:["Microbiology","Microbiologie"],
 PARASITOLOGY:["Parasitology","Parasitologie"],SEROLOGY:["Serology","Sérologie"],URINALYSIS:["Urinalysis","Analyse d’urine"],BLOOD_BANK:["Blood bank","Banque de sang"],
 PARASITES:["Parasites","Parasites"],PROTEIN:["Protein","Protéines"],GLUCOSE:["Glucose","Glucose"],KETONES:["Ketones","Corps cétoniques"],NITRITE:["Nitrite","Nitrites"],LEUKOCYTES:["Leukocytes","Leucocytes"],
 BILIRUBIN:["Bilirubin","Bilirubine"],CREATININE:["Creatinine","Créatinine"],UREA:["Urea","Urée"],POTASSIUM:["Potassium","Potassium"],SODIUM:["Sodium","Sodium"],CHLORIDE:["Chloride","Chlorures"],
 CALCIUM:["Calcium","Calcium"],HEMOGLOBIN:["Hemoglobin","Hémoglobine"],HAEMOGLOBIN:["Haemoglobin","Hémoglobine"],HEMATOCRIT:["Hematocrit","Hématocrite"],PLATELETS:["Platelets","Plaquettes"],
 LEVEL_1:["Level 1","Niveau 1"],LEVEL_2:["Level 2","Niveau 2"],LEVEL_3:["Level 3","Niveau 3"],LOW:["Low","Bas"],NORMAL:["Normal","Normal"],HIGH:["High","Haut"]};
export function word(code:unknown,lang:Lang):string{
 const c=s(code),known=WORDS[c.toUpperCase()];if(known)return known[lang==="fr"?1:0];
 // Joined capitals are a code: read as words. A short abbreviation (HB, HBA1C) stays.
 if(!/^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(c)&&!/^[A-Z]{7,}$/.test(c))return c;
 const w=c.replace(/_+/g," ").toLowerCase();return w.charAt(0).toUpperCase()+w.slice(1);
}
/** Test code to the name on paper. Two tests of the same name also carry their code, so nobody reads the range of the wrong one. */
function namesOf(tests:Row[],lang:Lang):Map<string,string>{
 const name=(t:Row)=>s(t.display)||word(t.testCode,lang),seen=new Map<string,number>();
 for(const t of tests)seen.set(plain(name(t)),(seen.get(plain(name(t)))??0)+1);
 return new Map(tests.map(t=>[s(t.testCode),name(t)+((seen.get(plain(name(t)))??0)>1?" ("+s(t.testCode)+")":"")]));
}
export function readyText(v:unknown):string|null{const m=v==null||v===""?NaN:Number(v);return !Number.isFinite(m)||m<=0?null:m%60===0?m/60+" h":m+" min";}

/** Groups under their title in the order of the language; what has no group comes last under its own words. */
function grouped<T>(items:T[],title:(x:T)=>string,none:string,lang:Lang,sort:(a:T,b:T)=>number,rows:(x:T)=>Cell[][]):Sheet["sections"]{
 const by=new Map<string,T[]>(),cmp=order(lang);
 for(const x of items){const k=title(x);by.set(k,[...(by.get(k)??[]),x]);}
 return [...by].sort(([a],[b])=>Number(!a)-Number(!b)||cmp(a,b)).map(([k,xs])=>({title:k||none,rows:[...xs].sort(sort).flatMap(rows)}));
}
const noSection=(lang:Lang)=>pick(lang)("Section not recorded","Section non renseignée");
/** The name of a test on paper: orange and in words while the test waits for approval. */
const nameCell=(t:Row,names:Map<string,string>,lang:Lang):Cell=>{const n=names.get(s(t.testCode))??"";return waits(t)?{text:n+" · "+waitWord(lang),bold:true,tone:"high"}:{text:n,bold:true};};
function testSections(tests:Row[],names:Map<string,string>,lang:Lang,rows:(t:Row)=>Cell[][]):Sheet["sections"]{
 const cmp=order(lang),n=(t:Row)=>names.get(s(t.testCode))??"";
 return grouped(tests,t=>word(t.sectionCode,lang),noSection(lang),lang,(a,b)=>cmp(n(a),n(b)),rows);
}

// ---------------- Prices ----------------
type Price={minor:number;currency:string};
export function pricesOf(rows:unknown):Map<string,Price>|null{
 if(!Array.isArray(rows))return null;
 const out=new Map<string,Price>();
 // The newest price in force comes first in the service's answer.
 for(const p of rows as Row[]){const minor=p.amountMinor==null||p.amountMinor===""?NaN:Number(p.amountMinor),code=s(p.testCode);if(code&&Number.isFinite(minor)&&!out.has(code))out.set(code,{minor,currency:s(p.currency)});}
 return out;
}
function money(p:Price,lang:Lang,withCurrency:boolean):string{
 const {text}=amountOf(p.minor,p.currency,lang);
 return withCurrency||!p.currency?text:text.slice(0,-(currencyNameNow(p.currency,lang).length+1));
}
/** The price column: the currency stands in the heading when every price has the same one. */
function priceColumn(tests:Row[],prices:Map<string,Price>,lang:Lang,width:string):{col:Col;cell:(t:Row)=>Cell;known:number}{
 const mine=tests.flatMap(t=>prices.get(s(t.testCode))??[]),currencies=[...new Set(mine.map(p=>p.currency))],one=currencies.length===1?currencies[0]:"",tail=(l:Lang)=>one?" ("+currencyNameNow(one,l)+")":"";
 return {col:{label:["Price"+tail("en"),"Prix"+tail("fr")],align:"right",width,nowrap:true},known:mine.length,cell:t=>{const p=prices.get(s(t.testCode));return p?money(p,lang,!one):{text:pick(lang)("No price","Sans prix"),tone:"danger"};}};
}

// ---------------- 1. Test catalogue ----------------
/** No money here: prices stand on the price list only (owner, 2 January 2027). */
export function testCatalogue({tests,refs,crits,lang}:{tests:unknown;refs:unknown;crits:unknown;lang:Lang}):Sheet{
 const p=pick(lang),all=withProposals(tests),open=all.filter(waits).length,names=namesOf(all,lang),limits=[...withProposals(refs),...withProposals(crits)];
 const unitsOf=(t:Row)=>[...new Set(limits.filter(r=>s(r.testCode)===s(t.testCode)&&analytesOf(t).includes(s(r.analyteCode))).map(r=>s(r.unit)).filter(Boolean))].join(", ")||null;
 return {cols:[{label:["Code","Code"],width:"9%",nowrap:true},{label:["Test","Analyse"],width:"20%"},{label:["Sample","Échantillon"],width:"11%"},{label:["Tube or container","Tube ou récipient"],width:"13%"},{label:["Volume","Volume"],width:"7%",align:"right",nowrap:true},
   {label:["Result lines","Lignes de résultat"],width:"9%",align:"right"},{label:["Unit","Unité"],width:"12%"},{label:["Ready in","Délai"],width:"8%",align:"right",nowrap:true}],
  sections:testSections(all,names,lang,t=>[[s(t.testCode)||null,nameCell(t,names,lang),word(t.specimenTypeCode,lang)||null,orNull(t.containerText),s(t.volumeMl)?s(t.volumeMl)+" mL":null,analytesOf(t).length||null,unitsOf(t),readyText(t.readyInMinutes)]]),
  facts:[[p("Covers","Contenu"),open?p("Every test in use, and those that wait for approval","Toutes les analyses en service, et celles en attente d’approbation"):p("Every test in use in the laboratory","Toutes les analyses en service au laboratoire")],[p("Tests","Analyses"),String(all.length)],...(open?[[p("Waiting for approval","En attente d’approbation"),String(open)] as [string,string]]:[])],
  notes:[p("– means that the laboratory has not recorded this detail.","– signifie que le laboratoire n’a pas renseigné ce détail.")]};
}

// ---------------- 2. Ranges, 3. critical limits ----------------
/** The patients a range is for. Ages are whole days since birth, both ends included. */
const popKey=(r:Row)=>[r.appliesToSex,r.ageFromDays,r.ageToDays].map(s).join("|");
const EVERYONE="||";
const sexWord=(sex:string,lang:Lang):string=>sex==="MALE"?pick(lang)("Male","Hommes"):sex==="FEMALE"?pick(lang)("Female","Femmes"):"";
const capital=(w:string)=>w.charAt(0).toUpperCase()+w.slice(1);
function ageWords(key:string,lang:Lang):string{
 const p=pick(lang),[,from,to]=key.split("|");
 const age=(d:string)=>Number(d)>=730?Math.floor(Number(d)/365.25)+p(" years"," ans")+" ("+d+p(" days)"," jours)"):d+p(" days"," jours");
 return from&&to?p("","de ")+age(from)+p(" to "," à ")+age(to):from?p("from ","à partir de ")+age(from):to?p("up to ","jusqu’à ")+age(to):"";
}
function forWhom(key:string,lang:Lang):string{
 const who=[sexWord(key.split("|")[0],lang),ageWords(key,lang)].filter(Boolean).join(", ");
 return who?capital(who):pick(lang)("Everyone","Tous");
}
type Line={test:Row;analyte:string;unit:string;who:string;ref?:Row;crit?:Row};
/** Each result line in the order of its test, once per unit and group of patients. A group without its own limit takes the one for everyone, as the service does. */
function linesOf(test:Row,refs:Row[],crits:Row[]):Line[]{
 const of=(rows:Row[],a:string)=>rows.filter(r=>s(r.testCode)===s(test.testCode)&&s(r.analyteCode)===a);
 return analytesOf(test).flatMap(analyte=>{
  const ref=of(refs,analyte),crit=of(crits,analyte),units=[...new Set([...ref,...crit].map(r=>s(r.unit)))];
  return (units.length?units:[""]).flatMap(unit=>{
   const mine=(rows:Row[],who:string)=>rows.find(r=>s(r.unit)===unit&&popKey(r)===who)??rows.find(r=>s(r.unit)===unit&&popKey(r)===EVERYONE);
   const groups=[...new Set([...ref,...crit].filter(r=>s(r.unit)===unit).map(popKey))].sort((a,b)=>Number(b===EVERYONE)-Number(a===EVERYONE));
   return (groups.length?groups:[EVERYONE]).map(who=>({test,analyte,unit,who,ref:mine(ref,who),crit:mine(crit,who)}));
  });
 });
}
const has=(r:Row|undefined,k:string)=>s(r?.[k])!=="";
const notSet=(lang:Lang):Cell=>({text:pick(lang)("Not set","Non fixé"),tone:"muted"});
const toned=(text:string,tone:Tone):Cell=>({text,tone});
/** Not recorded: a dash or the given words on the ordinary paper, an empty box to write in on the verification copy. */
const toWrite=(text=""):Cell=>({text,tone:text?"muted":undefined,write:true});
/** A test carries a LOINC code only when its code system is LOINC; the hospital's own code or the national list is not one. */
const loincOf=(t:Row):string=>/^https?:\/\/loinc\.org\/?$/i.test(s(t.terminologySystem))?s(t.terminologyCode):"";
function normalText(r:Row,lang:Lang):string{
 const low=s(r.lowerBound),high=s(r.upperBound),p=pick(lang);
 return low&&high?low+p(" to "," à ")+high:low?p(low+" or more",low+" ou plus"):p(high+" or less",high+" ou moins");
}
const ranged=(r:Row|undefined):r is Row=>has(r,"lowerBound")||has(r,"upperBound");
const critLow=(r:Row|undefined,lang:Lang):Cell=>has(r,"lowerBound")?toned((r?.includesLower===true?pick(lang)("Critical low at or below ","Critique bas jusqu’à "):pick(lang)("Critical low below ","Critique bas sous "))+s(r?.lowerBound),"critical"):notSet(lang);
const critHigh=(r:Row|undefined,lang:Lang):Cell=>has(r,"upperBound")?toned((r?.includesUpper===true?pick(lang)("Critical high from ","Critique haut à partir de "):pick(lang)("Critical high above ","Critique haut au-dessus de "))+s(r?.upperBound),"critical"):notSet(lang);
/** The same limits under a heading that already says critical low or critical high. */
const underLow=(r:Row|undefined,lang:Lang):Cell=>has(r,"lowerBound")?toned((r?.includesLower===true?pick(lang)("at or below ","jusqu’à "):pick(lang)("below ","sous "))+s(r?.lowerBound),"critical"):toWrite(pick(lang)("Not set","Non fixé"));
const overHigh=(r:Row|undefined,lang:Lang):Cell=>has(r,"upperBound")?toned((r?.includesUpper===true?pick(lang)("from ","à partir de "):pick(lang)("above ","au-dessus de "))+s(r?.upperBound),"critical"):toWrite(pick(lang)("Not set","Non fixé"));
/** Approved rows of a test or a result line that is no longer in use: they are not printed, and the paper says how many. */
function strays(tests:Row[],rows:Row[]):number{const lines=new Set(tests.flatMap(t=>analytesOf(t).map(a=>s(t.testCode)+"|"+a)));return rows.filter(r=>!lines.has(s(r.testCode)+"|"+s(r.analyteCode))).length;}
const strayNote=(n:number,lang:Lang):string[]=>n?[pick(lang)(n+" approved ranges or limits belong to a test or result line that is not in use. They are left out.",n+" intervalles ou limites approuvés concernent une analyse ou une ligne de résultat qui n’est pas en service. Ils ne figurent pas ici.")]:[];

export function testRanges({tests,refs,crits,lang}:{tests:unknown;refs:unknown;crits:unknown;lang:Lang}):Sheet{
 const p=pick(lang),all=withProposals(tests),names=namesOf(all,lang),r=withProposals(refs),c=activeOf(crits),lines=new Map(all.map(t=>[t,linesOf(t,r,c)])),flat=[...lines.values()].flat(),open=all.filter(waits).length,openLines=flat.filter(l=>waits(l.ref)).length;
 const unwritten=():Cell=>({text:p("To be written","À écrire"),tone:"muted"});
 return {cols:[{label:["Test","Analyse"],width:"13%"},{label:["Result line","Ligne de résultat"],width:"9%"},{label:["LOINC code","Code LOINC"],width:"7%"},{label:["Specimen","Échantillon"],width:"8%"},{label:["Sex","Sexe"],width:"6%"},{label:["Age","Âge"],width:"8%"},{label:["Unit","Unité"],width:"6%"},
   {label:["Low","Bas"],width:"7%"},{label:["Normal","Normal"],width:"9%"},{label:["High","Haut"],width:"7%"},{label:["Critical low","Critique bas"],width:"7%"},{label:["Critical high","Critique haut"],width:"7%"},{label:["Time to result","Délai du résultat"],width:"6%"}],
  sections:testSections(all,names,lang,t=>{const mine=lines.get(t)??[],name=nameCell(t,names,lang),loinc=loincOf(t)||toWrite(),sample=word(t.specimenTypeCode,lang)||toWrite(),ready=readyText(t.readyInMinutes)||toWrite();
   const bare=(result:Cell):Cell[]=>[name,result,loinc,sample,toWrite(),toWrite(),toWrite(),toWrite(),unwritten(),toWrite(),underLow(undefined,lang),overHigh(undefined,lang),ready];
   if(!mine.length)return [bare(toWrite())];
   // A culture that waits has up to fifty antibiotic lines and no range: one line with their number.
   if(waits(t)&&mine.length>1&&!mine.some(l=>ranged(l.ref)||ranged(l.crit)))return [bare(mine.length+p(" result lines"," lignes de résultat"))];
   return mine.map(l=>{const r=ranged(l.ref)?l.ref:undefined,known=!!r||ranged(l.crit);
    return [name,word(l.analyte,lang),loinc,sample,known?sexWord(l.who.split("|")[0],lang)||p("All","Tous"):toWrite(),known?capital(ageWords(l.who,lang))||p("All ages","Tous les âges"):toWrite(),l.unit||toWrite(),
     has(r,"lowerBound")?toned(p("below ","sous ")+s(r?.lowerBound),"danger"):r?null:toWrite(),r?waits(r)?toned(normalText(r,lang)+" · "+waitWord(lang),"high"):toned(normalText(r,lang),"normal"):unwritten(),
     has(r,"upperBound")?toned(p("above ","au-dessus de ")+s(r?.upperBound),"danger"):r?null:toWrite(),underLow(l.crit,lang),overHigh(l.crit,lang),ready];});}),
  facts:[[p("Covers","Contenu"),open||openLines?p("Every test with its ranges and critical limits; what waits for approval says so","Toutes les analyses avec leurs valeurs normales et limites critiques ; ce qui attend une approbation l’indique"):p("Every test in use, with its approved ranges and critical limits","Toutes les analyses en service, avec leurs valeurs normales et limites critiques approuvées")],[p("Tests","Analyses"),String(all.length)],...(open?[[p("Tests waiting for approval","Analyses en attente d’approbation"),String(open)] as [string,string]]:[]),...(openLines?[[p("Ranges waiting for approval","Valeurs normales en attente d’approbation"),String(openLines)] as [string,string]]:[]),
   [p("Lines with a normal range","Lignes avec valeurs normales"),flat.filter(l=>ranged(l.ref)).length+p(" of "," sur ")+flat.length],[p("Lines with a critical limit","Lignes avec limite critique"),flat.filter(l=>ranged(l.crit)).length+p(" of "," sur ")+flat.length]],
  legend:[{tone:"normal",text:p("Green: normal range","Vert : valeurs normales")},...(open||openLines?[{tone:"high" as Tone,text:p("Orange: waiting for approval, not yet used for results","Orange : en attente d’approbation, pas encore utilisé pour les résultats")}]:[]),{tone:"danger",text:p("Red: low or high, outside the normal range","Rouge : bas ou haut, hors des valeurs normales")},
   {tone:"critical",text:p("Red with “!”: critical, tell the doctor at once","Rouge avec « ! » : critique, prévenir le médecin aussitôt")},{tone:"muted",text:p("Grey: not set by the laboratory","Gris : non fixé par le laboratoire")}],
  notes:[p("A result equal to a limit is inside it, unless the critical limit says “at or below” or “from”.","Un résultat égal à une limite reste à l’intérieur, sauf si la limite critique indique « jusqu’à » ou « à partir de »."),
   p("“To be written”: the laboratory has not recorded a normal range for this line.","« À écrire » : le laboratoire n’a pas encore renseigné de valeurs normales pour cette ligne."),
   p("The LOINC code is the code of the whole test, also where the test has several result lines. A code of the hospital’s own is not shown as a LOINC code.","Le code LOINC est celui de l’analyse entière, même quand elle a plusieurs lignes de résultat. Un code propre à l’hôpital n’est pas présenté comme un code LOINC."),
   p("A line without a critical limit never raises a critical alert.","Une ligne sans limite critique ne déclenche jamais d’alerte critique."),...strayNote(strays(all,[...activeOf(refs),...c]),lang)]};
}
export function criticalLimits({tests,crits,lang}:{tests:unknown;crits:unknown;lang:Lang}):Sheet{
 const p=pick(lang),all=activeOf(tests),names=namesOf(all,lang),c=activeOf(crits),lines=new Map(all.map(t=>[t,linesOf(t,[],c)])),flat=[...lines.values()].flat(),set=flat.filter(l=>ranged(l.crit));
 return {cols:[{label:["Test","Analyse"],width:"26%"},{label:["Result line","Ligne de résultat"],width:"13%"},{label:["Unit","Unité"],width:"11%"},{label:["For","Pour"],width:"12%"},{label:["Critical low","Critique bas"],width:"18%"},{label:["Critical high","Critique haut"],width:"20%"}],
  sections:testSections(all.filter(t=>lines.get(t)?.some(l=>ranged(l.crit))),names,lang,t=>(lines.get(t)??[]).filter(l=>ranged(l.crit)).map(l=>[{text:names.get(s(t.testCode))??"",bold:true},word(l.analyte,lang),l.unit||null,forWhom(l.who,lang),critLow(l.crit,lang),critHigh(l.crit,lang)])),
  facts:[[p("Covers","Contenu"),p("Every approved critical limit of the tests in use","Toutes les limites critiques approuvées des analyses en service")],[p("Critical limits","Limites critiques"),String(set.length)],[p("Result lines without one","Lignes de résultat sans limite"),String(flat.length-set.length)]],
  legend:[{tone:"critical",text:p("Red with “!”: critical, tell the doctor at once","Rouge avec « ! » : critique, prévenir le médecin aussitôt")},{tone:"muted",text:p("Grey: not set by the laboratory","Gris : non fixé par le laboratoire")}],
  notes:[p("A result equal to the limit is critical only where the limit says “at or below” or “from”.","Un résultat égal à la limite n’est critique que si la limite indique « jusqu’à » ou « à partir de »."),...strayNote(strays(all,c),lang)]};
}

// ---------------- 4. Tubes and samples ----------------
export function sampleGuide({tests,lang}:{tests:unknown;lang:Lang}):Sheet{
 const p=pick(lang),all=activeOf(tests),names=namesOf(all,lang),cmp=order(lang),n=(t:Row)=>names.get(s(t.testCode))??"";
 const tube=(t:Row)=>s(t.containerText)||p("container not recorded","récipient non renseigné"),sample=(t:Row)=>word(t.specimenTypeCode,lang)||p("Sample not recorded","Échantillon non renseigné");
 return {cols:[{label:["Test","Analyse"],width:"30%"},{label:["Volume","Volume"],width:"10%",align:"right",nowrap:true},{label:["How to collect","Comment prélever"],width:"40%"},{label:["Section","Section"],width:"16%"}],
  sections:grouped(all,t=>sample(t)+" · "+tube(t),"",lang,(a,b)=>cmp(n(a),n(b)),t=>[[{text:n(t),bold:true},s(t.volumeMl)?s(t.volumeMl)+" mL":null,orNull(t.collectionNote),word(t.sectionCode,lang)||null]]),
  facts:[[p("Covers","Contenu"),p("Every test in use, by sample and tube","Toutes les analyses en service, par échantillon et tube")],[p("Tests","Analyses"),String(all.length)],[p("Kinds of sample","Types d’échantillon"),String(new Set(all.map(sample)).size)],
   [p("Tests without a recorded tube","Analyses sans tube renseigné"),String(all.filter(t=>!s(t.containerText)).length)]],
  notes:[p("The tube is written as the laboratory recorded it in its test catalogue.","Le tube est écrit tel que le laboratoire l’a renseigné dans son catalogue d’analyses.")]};
}

// ---------------- 5. Price list ----------------
export function labPrices({tests,prices,lang}:{tests:unknown;prices:unknown;lang:Lang}):Sheet{
 const p=pick(lang),all=activeOf(tests),names=namesOf(all,lang),price=priceColumn(all,pricesOf(prices)??new Map(),lang,"20%");
 return {cols:[{label:["Code","Code"],width:"12%",nowrap:true},{label:["Test","Analyse"],width:"36%"},{label:["Sample","Échantillon"],width:"18%"},{label:["Ready in","Délai"],width:"12%",align:"right",nowrap:true},price.col],
  sections:testSections(all,names,lang,t=>[[s(t.testCode)||null,{text:names.get(s(t.testCode))??"",bold:true},word(t.specimenTypeCode,lang)||null,readyText(t.readyInMinutes),price.cell(t)]]),
  facts:[[p("Covers","Contenu"),p("Every test in use, at the price in force","Toutes les analyses en service, au prix en vigueur")],[p("Tests","Analyses"),String(all.length)],[p("Tests with a price","Analyses avec un prix"),String(price.known)]],
  notes:price.known<all.length?[p("“No price”: billing has no approved price for this test yet.","« Sans prix » : la facturation n’a pas encore de prix approuvé pour cette analyse.")]:[]};
}

// ---------------- 6. Reagents and stock ----------------
/** items: the stores' item overview. lots: every dated lot in stock. warned: the lots inside the hospital's own warning time. reorder: the reorder report. words: the hospital's words for a laboratory item. */
export function labStockList({items,lots,warned,reorder,words,lang,fmt}:{items:unknown;lots:unknown;warned:unknown;reorder:unknown;words:unknown;lang:Lang;fmt:Fmt}):Sheet{
 const p=pick(lang),cmp=order(lang),ours=labMarker(words),key=(r:Row)=>[r.itemId,r.lot,r.bin].map(s).join("|"),soon=new Set(list(warned).map(key)),low=new Set(list(reorder).filter(r=>r.belowReorderPoint===true).map(r=>s(r.itemId)));
 const mine=list(items).filter(r=>ours(s(r.sku)+" "+s(r.title))&&!(r.retired===true&&Number(r.onHand)===0));
 const title=(r:Row)=>(lang==="fr"&&s(r.titleFr))||s(r.title)||s(r.sku),unit=(r:Row)=>s(r.issueUnit)||s(r.unit);
 const count={expired:0,soon:0,low:0,out:0};
 const by=new Map<string,Row[]>();for(const l of list(lots))by.set(s(l.itemId),[...(by.get(s(l.itemId))??[]),l]);
 const rows=[...mine].sort((a,b)=>cmp(title(a),title(b))).flatMap((item):Cell[][]=>{
  const dated=[...(by.get(s(item.itemId))??[])].sort((a,b)=>s(a.expiryDate).localeCompare(s(b.expiryDate))||cmp(s(a.lot),s(b.lot))),name={text:title(item),bold:true},u=unit(item)||null,isLow=low.has(s(item.itemId));
  if(isLow)count.low++;
  const level=item.reorderPoint==null?null:String(item.reorderPoint),lowWord=isLow?p(" · Low stock"," · Stock bas"):"";
  const out:Cell[][]=dated.map(l=>{
   const days=l.daysToExpiry==null?null:Number(l.daysToExpiry),expired=l.status==="EXPIRED"||(days!==null&&days<0),near=!expired&&soon.has(key(l));
   if(expired)count.expired++;else if(near)count.soon++;
   const state=expired?toned(p("Expired","Périmé")+lowWord,"danger"):near?toned(p("Expires soon","Expire bientôt")+lowWord,"high"):isLow?toned(p("Low stock","Stock bas"),"high"):toned(p("In date","Valable"),"normal");
   return [name,s(l.lot)||null,s(l.expiryDate)?fmt.day(s(l.expiryDate)):null,s(l.bin)||null,Number(l.onHand),u,level,state];
  });
  // Stock the expiry report leaves out because no expiry date is recorded for it.
  const rest=Number(item.onHand)-dated.reduce((n,l)=>n+Number(l.onHand),0);
  if(rest>0)out.push([name,null,p("Not recorded","Non renseignée"),null,rest,u,level,isLow?toned(p("Low stock","Stock bas"),"high"):toned(p("In stock","En stock"),"muted")]);
  if(!out.length){count.out++;out.push([name,null,null,null,Number(item.onHand),u,level,toned(p("Out of stock","Rupture de stock"),"danger")]);}
  return out;
 });
 return {cols:[{label:["Item","Article"],width:"27%"},{label:["Lot","Lot"],width:"13%"},{label:["Expiry date","Date de péremption"],width:"12%",nowrap:true},{label:["Place","Emplacement"],width:"10%"},{label:["In stock","En stock"],width:"8%",align:"right",nowrap:true},{label:["Unit","Unité"],width:"8%"},{label:["Reorder at","Seuil de commande"],width:"9%",align:"right"},{label:["State","État"],width:"13%"}],
  sections:[{rows}],
  facts:[[p("Items","Articles"),String(mine.length)],[p("Expired lots","Lots périmés"),String(count.expired)],[p("Lots that expire soon","Lots bientôt périmés"),String(count.soon)],[p("Items low in stock","Articles en stock bas"),String(count.low)],[p("Items out of stock","Articles en rupture"),String(count.out)]],
  legend:[{tone:"normal",text:p("Green: in date","Vert : valable")},{tone:"high",text:p("Orange: expires soon or low stock","Orange : expire bientôt ou stock bas")},{tone:"danger",text:p("Red: expired or out of stock","Rouge : périmé ou en rupture")}],
  notes:[p("The list holds the stores items whose name or code marks them for the laboratory, by the words set in the laboratory settings. An item named otherwise is on the stock office lists.","La liste contient les articles du magasin dont le nom ou le code les désigne pour le laboratoire, selon les mots choisis dans les paramètres du laboratoire. Un article nommé autrement figure sur les listes du magasin."),
   ...(Array.isArray(words)&&words.length?[]:[p("The laboratory settings could not be read, so the usual words were used (reagent, analyser, test kit, strip, tube, culture).","Les paramètres du laboratoire n’ont pas pu être lus : les mots habituels ont été utilisés (réactif, analyseur, kit de test, bandelette, tube, culture).")])]};
}

// ---------------- 7. Analysers ----------------
const MACHINE:Record<string,[string,string,Tone]>={ONLINE:["Online","En ligne","normal"],IN_USE:["In use","En cours d’utilisation","normal"],OUT_OF_SERVICE:["Out of service","Hors service","danger"],MAINTENANCE:["Under maintenance","En maintenance","high"]};
const CONTROL:Record<string,[string,string,Tone]>={PASSED:["Passed","Réussi","normal"],WARNING:["Warning","Avertissement","high"],FAILED:["Failed","Échoué","danger"]};
const state=(map:Record<string,[string,string,Tone]>,code:unknown,lang:Lang):Cell=>{const x=map[s(code)];return x?toned(x[lang==="fr"?1:0],x[2]):s(code)?word(code,lang):null;};
export function analyserList({analyzers,lang,fmt}:{analyzers:unknown;lang:Lang;fmt:Fmt}):Sheet{
 const p=pick(lang),cmp=order(lang),all=[...list(analyzers)].sort((a,b)=>cmp(s(a.display),s(b.display))),late=(a:Row)=>s(a.nextServiceOn)!==""&&s(a.nextServiceOn).slice(0,10)<fmt.today;
 return {cols:[{label:["Analyser","Automate"],width:"25%"},{label:["Place","Emplacement"],width:"17%"},{label:["State","État"],width:"16%"},{label:["Last control","Dernier contrôle"],width:"13%"},{label:["Control done","Contrôle fait le"],width:"13%"},{label:["Next service","Prochain entretien"],width:"14%"}],
  sections:[{rows:all.map(a=>[{text:s(a.display)||s(a.analyzerCode),bold:true},orNull(a.locationText),state(MACHINE,a.status,lang),state(CONTROL,a.lastQcOutcome,lang),s(a.lastQcAt)?fmt.time(s(a.lastQcAt)):null,
   s(a.nextServiceOn)?late(a)?toned(p("Overdue: ","En retard : ")+fmt.day(s(a.nextServiceOn).slice(0,10)),"high"):fmt.day(s(a.nextServiceOn).slice(0,10)):null])}],
  facts:[[p("Analysers","Automates"),String(all.length)],[p("Out of service or under maintenance","Hors service ou en maintenance"),String(all.filter(a=>a.status==="OUT_OF_SERVICE"||a.status==="MAINTENANCE").length)],[p("Last control failed","Dernier contrôle échoué"),String(all.filter(a=>a.lastQcOutcome==="FAILED").length)],[p("Service overdue","Entretien en retard"),String(all.filter(late).length)]],
  alerts:all.length>=200?[p("The laboratory service gives at most 200 analysers. Others may exist.","Le service du laboratoire donne au plus 200 automates. D’autres peuvent exister.")]:[]};
}

// ---------------- 8. Quality controls ----------------
export function controlRuns({runs,analyzers,lang,fmt}:{runs:unknown;analyzers:unknown;lang:Lang;fmt:Fmt}):Sheet{
 const p=pick(lang),all=list(runs),names=new Map(list(analyzers).map(a=>[s(a.analyzerCode),s(a.display)])),n=(o:string)=>String(all.filter(r=>r.outcome===o).length),val=(v:unknown,r:Row)=>s(v)?s(v)+(s(r.unit)?" "+s(r.unit):""):null;
 return {cols:[{label:["Measured at","Mesuré le"],width:"13%"},{label:["Level","Niveau"],width:"9%"},{label:["Control lot","Lot du contrôle"],width:"12%"},{label:["Measured","Mesure"],width:"11%",align:"right"},{label:["Target","Cible"],width:"11%",align:"right"},{label:["Tolerance","Tolérance"],width:"9%",align:"right"},{label:["Outcome","Résultat"],width:"10%"},{label:["Action or note","Action ou note"],width:"22%"}],
  sections:grouped(all,r=>names.get(s(r.analyzerCode))||s(r.analyzerCode),p("Analyser not recorded","Automate non renseigné"),lang,(a,b)=>s(b.observedAt).localeCompare(s(a.observedAt)),r=>[[s(r.observedAt)?fmt.time(s(r.observedAt)):null,word(r.controlLevel,lang)||null,orNull(r.controlLot),val(r.measuredValue,r),val(r.targetValue,r),s(r.tolerance)?"± "+s(r.tolerance):null,state(CONTROL,r.outcome,lang),[s(r.actionTaken),s(r.note)].filter(Boolean).join(" · ")||null]]),
  facts:[[p("Controls","Contrôles"),String(all.length)],[p("Passed","Réussis"),n("PASSED")],[p("Warnings","Avertissements"),n("WARNING")],[p("Failed","Échoués"),n("FAILED")]],
  alerts:all.length>=200?[p("The laboratory service gives the last 200 controls. Older ones are not on this list.","Le service du laboratoire donne les 200 derniers contrôles. Les plus anciens ne figurent pas ici.")]:[]};
}
export function controlPlan({summary,lang}:{summary:unknown;lang:Lang}):Sheet{
 const p=pick(lang),sum=(summary??{}) as Row,all=list(sum.plan),val=(v:unknown,r:Row)=>s(v)?s(v)+(s(r.unit)?" "+s(r.unit):""):null;
 const today=(r:Row):Cell=>s(r.todayOutcome)?state(CONTROL,r.todayOutcome,lang):r.daily===true?toned(p("Due","À faire"),"high"):null;
 return {cols:[{label:["Level","Niveau"],width:"14%"},{label:["Control","Contrôle"],width:"26%"},{label:["Target","Cible"],width:"15%",align:"right"},{label:["Tolerance","Tolérance"],width:"12%",align:"right"},{label:["Every day","Chaque jour"],width:"12%"},{label:["Today","Aujourd’hui"],width:"15%"}],
  sections:grouped(all,r=>s(r.analyzerName)||s(r.analyzerCode),p("Analyser not recorded","Automate non renseigné"),lang,(a,b)=>s(a.controlLevel).localeCompare(s(b.controlLevel)),r=>[[word(r.controlLevel,lang),orNull(r.controlName),val(r.targetValue,r),s(r.tolerance)?"± "+s(r.tolerance):null,r.daily===true?p("Yes","Oui"):p("No","Non"),today(r)]]),
  facts:[[p("Planned controls","Contrôles prévus"),String(all.length)],[p("Still due today","Encore à faire aujourd’hui"),s(sum.controlsDue)],[p("Analysers with every control done","Automates avec tous les contrôles faits"),s(sum.analyzersDone)!==""&&s(sum.analyzersPlanned)!==""?s(sum.analyzersDone)+p(" of "," sur ")+s(sum.analyzersPlanned):""]]};
}

// ---------------- 9. Outside laboratories ----------------
const PARTNER:Record<string,[string,string,Tone]>={ACTIVE:["Approved","Approuvé","normal"],PROPOSED:["Awaiting approval","En attente d’approbation","high"],INACTIVE:["No longer used","Plus utilisé","muted"]};
export function outsideLabs({labs,lang}:{labs:unknown;lang:Lang}):Sheet{
 const p=pick(lang),cmp=order(lang),rank=(r:Row)=>["ACTIVE","PROPOSED","INACTIVE"].indexOf(s(r.status)),all=[...list(labs)].sort((a,b)=>rank(a)-rank(b)||cmp(s(a.name),s(b.name)));
 return {cols:[{label:["Laboratory","Laboratoire"],width:"28%"},{label:["Tests done there","Analyses réalisées"],width:"36%"},{label:["Telephone","Téléphone"],width:"16%",nowrap:true},{label:["State","État"],width:"16%"}],
  sections:[{rows:all.map(r=>[{text:s(r.name),bold:true},orNull(r.testsDone),orNull(r.telephone),state(PARTNER,r.status,lang)])}],
  facts:[[p("Outside laboratories","Laboratoires extérieurs"),String(all.length)],[p("Approved","Approuvés"),String(all.filter(r=>r.status==="ACTIVE").length)]],
  alerts:all.length>=500?[p("The laboratory service gives at most 500 laboratories. Others may exist.","Le service du laboratoire donne au plus 500 laboratoires. D’autres peuvent exister.")]:[]};
}
const SENT:Record<string,[string,string,Tone]>={TO_SEND:["To send","À envoyer","high"],SENT:["Sent","Envoyée","low"],RESULT_RECEIVED:["Result received","Résultat reçu","high"],REVIEWED:["Reviewed","Vérifiée","normal"],CANCELLED:["Cancelled","Annulée","muted"]};
const WHY:Record<string,[string,string]>={NOT_DONE_ON_SITE:["Not done on site","Non réalisée sur place"],ANALYZER_OUT_OF_SERVICE:["Analyser out of service","Automate hors service"],CONFIRMATION:["Confirmation","Confirmation"],DOCTOR_ASKED:["Doctor asked","Demandée par le médecin"]};
export function sentOut({sendouts,lang,fmt,currency}:{sendouts:unknown;lang:Lang;fmt:Fmt;currency:string|null}):Sheet{
 const p=pick(lang),i=lang==="fr"?1:0,all=list(sendouts),tail=currency?" ("+currencyNameNow(currency,lang)+")":"",open=(r:Row)=>r.status==="TO_SEND"||r.status==="SENT",late=(r:Row)=>open(r)&&s(r.resultDueOn)!==""&&s(r.resultDueOn).slice(0,10)<fmt.today;
 const amount=(v:unknown)=>{const n=s(v)?Number(v):NaN;return Number.isFinite(n)?n.toLocaleString(i?"fr-FR":"en-GB",{maximumFractionDigits:2}).replace(/(\d)[,\s](?=\d{3})/g,"$1\u202f"):null;};
 return {cols:[{label:["Asked on","Demandé le"],width:"12%"},{label:["Send-out no.","N° d’envoi"],width:"11%",nowrap:true},{label:["Test","Analyse"],width:"25%"},{label:["Reason","Motif"],width:"15%"},{label:["Result expected","Résultat attendu"],width:"14%"},{label:["Price told"+tail,"Prix annoncé"+tail],width:"10%",align:"right",nowrap:true},{label:["State","État"],width:"11%"}],
  sections:grouped(all,r=>s(r.outsideLabName),p("Laboratory not recorded","Laboratoire non renseigné"),lang,(a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)),r=>[[s(r.requestedAt)?fmt.time(s(r.requestedAt)):null,orNull(r.sendoutNo),{text:s(r.testText),bold:true},WHY[s(r.reasonCode)]?.[i]??(word(r.reasonCode,lang)||null),
   s(r.resultDueOn)?late(r)?toned(p("Late: ","En retard : ")+fmt.day(s(r.resultDueOn).slice(0,10)),"high"):fmt.day(s(r.resultDueOn).slice(0,10)):null,amount(r.quotedPrice),state(SENT,r.status,lang)]]),
  facts:[[p("Tests sent out","Analyses envoyées"),String(all.length)],[p("Result still awaited","Résultat encore attendu"),String(all.filter(open).length)],[p("Late","En retard"),String(all.filter(late).length)]],
  notes:[p("Patients are not named on this list. Open the send-out by its number to see whose test it is.","Les patients ne sont pas nommés sur cette liste. Ouvrez l’envoi par son numéro pour savoir de qui est l’analyse.")],
  alerts:[...(all.length>=300?[p("The laboratory service gives 300 send-outs, those still to finish first. Older finished ones may be missing here.","Le service du laboratoire donne 300 envois, d’abord ceux qui ne sont pas terminés. D’anciens envois terminés peuvent manquer ici.")]:[])]};
}

// ---------------- 10. Panels ----------------
export function panels({tests,refs,lang}:{tests:unknown;refs:unknown;lang:Lang}):Sheet{
 const p=pick(lang),every=activeOf(tests),names=namesOf(every,lang),all=every.filter(t=>analytesOf(t).length>1),r=activeOf(refs),cmp=order(lang);
 const units=(t:Row,a:string)=>[...new Set(r.filter(x=>s(x.testCode)===s(t.testCode)&&s(x.analyteCode)===a).map(x=>s(x.unit)))].filter(Boolean).join(", ")||null;
 return {cols:[{label:["Result line","Ligne de résultat"],width:"60%"},{label:["Unit","Unité"],width:"36%"}],
  sections:[...all].sort((a,b)=>cmp(names.get(s(a.testCode))??"",names.get(s(b.testCode))??"")).map(t=>({title:[names.get(s(t.testCode)),word(t.sectionCode,lang),word(t.specimenTypeCode,lang)].filter(Boolean).join(" · "),rows:analytesOf(t).map(a=>[word(a,lang),units(t,a)])})),
  facts:[[p("Covers","Contenu"),p("Every test in use that gives more than one result","Toutes les analyses en service qui donnent plusieurs résultats")],[p("Panels","Bilans"),String(all.length)],[p("Result lines","Lignes de résultat"),String(all.reduce((n,t)=>n+analytesOf(t).length,0))]]};
}
