/**
 * The hospital mortality report: the answers of the statistics service turned into one sheet. No reads here, so it is tested without a browser.
 * Every line is a figure the service counted. The only sums made here are the ones a reader would make: the sex that is not recorded is the whole
 * less the two sexes, and the causes past the longest list are put in one line, so that each part adds up to the total above it.
 */
import type {StatResponse,StatRow} from "../statistics/types.ts";
import type {Bi,Cell,Lang,Sheet} from "../../components/print-lists/types.ts";
import {byWords,dayText,momentOf,say,type Clock} from "./wards.ts";

export type Span="month"|"quarter"|"half"|"year";
export const SPANS:readonly {value:Span;label:Bi}[]=[{value:"month",label:["The month","Le mois"]},{value:"quarter",label:["Its quarter","Son trimestre"]},{value:"half",label:["Its half-year","Son semestre"]},{value:"year",label:["Its year","Son année"]}];
export const ALL="all",OUTSIDE="OTHER",UNKNOWN="unknown";
/** More causes than this are added up in one line. */
export const CAUSES=40;

/** The first and last day of the month, or of the quarter, half-year or year that holds it. Null when the month is not one. */
export function periodOf(month:string,span:string):{from:string;to:string}|null{
 const m=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);if(!m)return null;
 const size=span==="year"?12:span==="half"?6:span==="quarter"?3:1,year=Number(m[1]),first=Math.floor((Number(m[2])-1)/size)*size;
 const iso=(d:Date)=>d.toISOString().slice(0,10);
 return {from:iso(new Date(Date.UTC(year,first,1))),to:iso(new Date(Date.UTC(year,first+size,0)))};
}
const AGES:[string,Bi][]=[["0-28d",["0 to 28 days","0 à 28 jours"]],["29d-11m",["29 days to 11 months","29 jours à 11 mois"]],["1-4",["1 to 4 years","1 à 4 ans"]],["5-14",["5 to 14 years","5 à 14 ans"]],
 ["15-24",["15 to 24 years","15 à 24 ans"]],["25-49",["25 to 49 years","25 à 49 ans"]],["50-64",["50 to 64 years","50 à 64 ans"]],["65+",["65 years and over","65 ans et plus"]],["unknown",["Age not recorded","Âge non renseigné"]]];
const PLACE="mortality.deaths_by_place_age_and_sex",DELAY="mortality.deaths_by_time_since_admission",CAUSE="mortality.deaths_by_coded_cause",RATE="mortality.institutional_death_rate";

const keys=(r:StatRow)=>Object.keys(r.breakdown).sort().join(",");
const num=(r:StatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==null?Number(r.value):null;
const rowsOf=(d:StatResponse|null,indicator:string)=>(d?.rows??[]).filter(r=>r.indicator===indicator);
const one=(d:StatResponse|null,indicator:string,b:Record<string,string>={})=>num(rowsOf(d,indicator).find(r=>keys(r)===Object.keys(b).sort().join(",")&&Object.entries(b).every(([k,v])=>r.breakdown[k as "ward"]===v)));
/** The place a figure belongs to: a ward code, or OUTSIDE. */
const placeOf=(r:StatRow)=>r.breakdown.ward??(r.breakdown.category===OUTSIDE?OUTSIDE:null);

/** Every cause code the service counted for this department, the most frequent first: what the names are looked up for. */
export function causesOf(d:StatResponse,department:string):{code:string;n:number}[]{
 return rowsOf(d,CAUSE).filter(r=>r.breakdown.code&&(department===ALL?keys(r)==="code":placeOf(r)===department))
  .map(r=>({code:r.breakdown.code!,n:num(r)??0})).sort((a,b)=>b.n-a.n||a.code.localeCompare(b.code));
}
export type Mortality={department:string;mortality:StatResponse;
 /** Mothers and newborns; null when the maternity figures could not be read. */maternity:StatResponse|null;
 /** Names of the wards by code, as far as they could be read. */wards:ReadonlyMap<string,string>;
 /** Names of the causes by code, from the hospital's ICD-10 list. */causes:ReadonlyMap<string,string>;
 /** Codes of the wards whose figures come from a paper register; null when that setting could not be read. */paperWards:readonly string[]|null};

export function mortalitySheet(x:Mortality,l:Lang,c:Clock):Sheet{
 const d=x.mortality,all=x.department===ALL,w=(en:string,fr:string)=>say(l,[en,fr]);
 const place=(code:string)=>code===OUTSIDE?w("Outside the wards (emergency and other)","Hors des services (urgences et autres)"):code===UNKNOWN?w("Ward not known","Service inconnu"):x.wards.get(code)??code;
 const detail=rowsOf(d,PLACE).filter(r=>r.breakdown.ageBand&&(all||placeOf(r)===x.department));
 type Tally={all:number;male:number;female:number};
 const tally=(by:(r:StatRow)=>string)=>{const out=new Map<string,Tally>();
  for(const r of detail){const k=by(r),t=out.get(k)??{all:0,male:0,female:0},n=num(r)??0;
   if(r.breakdown.sex==="male")t.male+=n;else if(r.breakdown.sex==="female")t.female+=n;else t.all+=n;out.set(k,t);}
  return out;};
 const ages=tally(r=>r.breakdown.ageBand!),places=tally(r=>placeOf(r)??UNKNOWN);
 const whole=[...ages.values()].reduce((a,t)=>({all:a.all+t.all,male:a.male+t.male,female:a.female+t.female}),{all:0,male:0,female:0});
 const strong=(v:Cell):Cell=>v===null||v===undefined?null:{text:String(v),bold:true};
 const line=(label:string,t:Tally,bold=false,exits:number|null=null,rate:string|null=null):Cell[]=>{const r:Cell[]=[label,t.male,t.female,t.all-t.male-t.female,t.all,exits,rate];return bold?r.map(strong):r;};
 const only=(label:string,n:number|null,bold=false):Cell[]=>{const r:Cell[]=[label,null,null,null,n,null,null];return bold?r.map(strong):r;};
 const rates=new Map(rowsOf(d,RATE).map(r=>[r.breakdown.ward??ALL,r]));
 const percent=(r:StatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==null?(l==="fr"?r.value.replace(".",","):r.value)+" %":null;
 const exitsOf=(k:string)=>{const v=rates.get(k)?.denominator;return v===null||v===undefined?null:Number(v);};
 // A ward that patients left alive belongs in the table too: no death there is a figure of the report.
 const wards=[...new Set([...places.keys(),...[...rates.keys()].filter(k=>k!==ALL&&(all||k===x.department))])];
 const rank=(k:string)=>k===OUTSIDE?2:k===UNKNOWN?1:0;
 wards.sort((a,b)=>rank(a)-rank(b)||byWords(l)(place(a),place(b)));
 const none:Tally={all:0,male:0,female:0},total=w("Total","Total");
 const delay=rowsOf(d,DELAY).filter(r=>r.breakdown.category&&(all?keys(r)==="category":r.breakdown.ward===x.department));
 const order=(k:string)=>/^UNDER_/.test(k)?0:/_TO_/.test(k)?1:2;
 const inWords=(k:string)=>{const u=/^UNDER_(\d+)H$/.exec(k),b=/^(\d+)H_TO_(\d+)H$/.exec(k),o=/^(\d+)H_OR_MORE$/.exec(k);
  return u?w("Less than "+u[1]+" hours","Moins de "+u[1]+" heures"):b?w(b[1]+" to "+b[2]+" hours","De "+b[1]+" à "+b[2]+" heures"):o?w(o[1]+" hours or more",o[1]+" heures ou plus"):k;};
 const causes=causesOf(d,x.department),coded=causes.reduce((n,y)=>n+y.n,0),shown=causes.slice(0,CAUSES),rest=causes.slice(CAUSES).reduce((n,y)=>n+y.n,0),m=x.maternity;
 const sections:Sheet["sections"]=[
  {title:w("Deaths by age group and sex","Décès par tranche d’âge et par sexe"),rows:[...AGES.map(([k,name])=>line(say(l,name),ages.get(k)??none)),line(total,whole,true)]},
  {title:w("Deaths by department","Décès par service"),rows:[...wards.map(k=>line(place(k),places.get(k)??none,false,exitsOf(k),percent(rates.get(k)))),
   ...(all?[line(total,whole,true,exitsOf(ALL),percent(rates.get(ALL)))]:[])]},
  {title:w("Time from admission to death (admitted patients)","Délai entre l’admission et le décès (patients hospitalisés)"),rows:[...delay].sort((a,b)=>order(a.breakdown.category!)-order(b.breakdown.category!)).map(r=>only(inWords(r.breakdown.category!),num(r)))},
  {title:w("Causes coded on the medical certificates","Causes codées sur les certificats médicaux"),rows:[...shown.map(y=>only(y.code+(x.causes.get(y.code)?" · "+x.causes.get(y.code):""),y.n)),
   ...(rest?[only(w("Other coded causes","Autres causes codées"),rest)]:[]),only(w("Cause not coded yet","Cause pas encore codée"),whole.all-coded),only(total,whole.all,true)]},
  ...(all&&m?[{title:w("Mothers and newborns (already in the totals, except stillbirths)","Mères et nouveau-nés (déjà dans les totaux, sauf les mort-nés)"),rows:[
   only(w("Women with an obstetric diagnosis (not certified as maternal deaths)","Femmes ayant un diagnostic obstétrical (non certifiés comme décès maternels)"),one(m,"maternity.deaths_with_obstetric_diagnosis")),
   only(w("Newborns, 0 to 28 days","Nouveau-nés, 0 à 28 jours"),one(m,"maternity.neonatal_deaths")),only(w("Stillbirths","Mort-nés"),one(m,"maternity.live_births_and_stillbirths",{outcome:"STILLBIRTH"}))]}]:[]),
  ...(all?[{title:w("Not counted in the totals","Non compris dans les totaux"),rows:[only(w("People brought in dead","Personnes arrivées décédées"),one(d,"mortality.brought_in_dead"))]},
   {title:w("Declaration at the civil registry (deaths signed by a doctor)","Déclaration à l’état civil (décès signés par un médecin)"),rows:[
    only(w("Declared","Déclarés"),one(d,"mortality.deaths_declared_to_civil_registry",{status:"DECLARED"})),only(w("Not declared yet","Pas encore déclarés"),one(d,"mortality.deaths_declared_to_civil_registry",{status:"NOT_DECLARED"}))]}]:[])];
 const paper=(x.paperWards??[]).filter(k=>all||k===x.department),period=dayText(d.from,c)+" – "+dayText(d.to,c),department=all?w("Whole hospital","Tout l’hôpital"):place(x.department);
 const readDay=d.cutoff&&c.zone?new Intl.DateTimeFormat("en-CA",{timeZone:c.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(d.cutoff)):"";
 const notes=[
  w("A dash means that the figure does not apply to the line or is not recorded.","Un tiret indique que le chiffre ne s’applique pas à la ligne ou n’est pas renseigné."),
  w("A death counts under the ward of the patient’s last bed. The death rate is the share of deaths among the patients who left the ward, alive or not.","Un décès est compté dans le service du dernier lit du patient. Le taux de mortalité est la part des décès parmi les patients sortis du service, vivants ou non."),
  ...(paper.length?[w("These wards still keep paper registers, so their deaths may be missing here: ","Ces services tiennent encore des registres papier ; leurs décès peuvent manquer ici : ")+paper.map(place).join(", ")+"."]:[]),
  ...(x.paperWards===null?[w("It could not be checked which wards still keep paper registers.","Les services qui tiennent encore des registres papier n’ont pas pu être vérifiés.")]:[]),
  ...(all&&!m?[w("The figures for mothers and newborns could not be read and are left out.","Les chiffres des mères et des nouveau-nés n’ont pas pu être lus et ne figurent pas ici.")]:[]),
  ...(readDay&&readDay<=d.to?[w("The period is not over: the figures may still grow.","La période n’est pas terminée : les chiffres peuvent encore augmenter.")]:[]),
  w("This report leaves the hospital only with the signature of the director.","Ce rapport ne sort de l’hôpital qu’avec la signature du directeur.")];
 return {plainGroups:true,cols:[{label:["Line","Rubrique"],width:"38%"},{label:["Male","Masculin"],align:"right"},{label:["Female","Féminin"],align:"right"},{label:["Sex not recorded","Sexe non renseigné"],align:"right"},
   {label:["Deaths","Décès"],align:"right"},{label:["Patients who left","Patients sortis"],align:"right"},{label:["Death rate","Taux de mortalité"],align:"right",nowrap:true}],
  sections:sections.filter(s=>s.rows.length),inFile:[[["Period","Période"],period],[["Department","Service"],department]],
  facts:[[w("Period","Période"),period],[w("Department","Service"),department],[w("Deaths","Décès"),String(whole.all)],[w("Figures read on","Chiffres lus le"),momentOf(d.cutoff,c)??""]],notes};
}
