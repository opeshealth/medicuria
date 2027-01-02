/**
 * The fields of a standard antenatal card beside the measurements of a visit (launch test MA2, V1631): protein on the urine strip, haemoglobin, the
 * dose of malaria prevention (SP) and of tetanus vaccine given at the visit, iron and folic acid, and how the baby lies. All are optional. The
 * choices and the limits are those of the maternity service (MaternityJdbc.AntenatalCard); the words are English and French.
 */
type Lang="en"|"fr";
type Pair=[string,string];
export const URINE_PROTEIN:Record<string,Pair>={NEGATIVE:["Negative","Négatif"],TRACE:["Trace","Traces"],PLUS_1:["+","+"],PLUS_2:["++","++"],PLUS_3:["+++","+++"]};
export const PRESENTATION:Record<string,Pair>={CEPHALIC:["Head first (cephalic)","Tête en bas (céphalique)"],BREECH:["Breech","Siège"],TRANSVERSE:["Transverse","Transverse"],OBLIQUE:["Oblique","Oblique"]};
/** The highest dose number the card keeps: malaria prevention is given at each visit from the second trimester, tetanus vaccine up to five doses in a life. */
export const MALARIA_DOSES=8,TETANUS_DOSES=5;
export const HAEMOGLOBIN_MIN=2,HAEMOGLOBIN_MAX=25;
const say=(l:Lang,p:Pair)=>l==="fr"?p[1]:p[0];
/** The choices of a list, as value and words. */
export const choices=(l:Lang,of:Record<string,Pair>):[string,string][]=>Object.entries(of).map(([k,p])=>[k,say(l,p)]);
/** Dose 1, Dose 2 ... as the choices of a list. */
export const doseChoices=(l:Lang,most:number):[string,string][]=>Array.from({length:most},(_,i)=>[String(i+1),say(l,["Dose "+(i+1),"Dose "+(i+1)])]);

export type CardFields={urineProtein?:string|null;haemoglobinGdl?:number|null;malariaPreventionDose?:number|null;tetanusDose?:number|null;ironFolateGiven?:boolean|null;presentation?:string|null};
/** What the form sends: an empty box is null (not tested, none given, not felt yet), never a made-up value. */
export function cardBody(v:Record<string,string>):Required<CardFields>{
 const num=(s:string|undefined)=>s===undefined||s.trim()===""?null:Number(s.replace(",","."));
 return {urineProtein:v.urine||null,haemoglobinGdl:num(v.hb),malariaPreventionDose:num(v.iptp),tetanusDose:num(v.td),ironFolateGiven:v.iron==="1"?true:null,presentation:v.lie||null};
}
/** A plain sentence when the haemoglobin typed is outside what the service keeps; null when it can be sent. */
export function cardProblem(v:Record<string,string>,l:Lang):string|null{
 const hb=cardBody(v).haemoglobinGdl;
 if(hb!==null&&(!Number.isFinite(hb)||hb<HAEMOGLOBIN_MIN||hb>HAEMOGLOBIN_MAX||Math.abs(Math.round(hb*10)-hb*10)>1e-9))
  return say(l,["Haemoglobin goes from "+HAEMOGLOBIN_MIN+" to "+HAEMOGLOBIN_MAX+" g/dL, with one decimal at most. Nothing was saved.","L'hémoglobine va de "+HAEMOGLOBIN_MIN+" à "+HAEMOGLOBIN_MAX+" g/dL, avec une décimale au plus. Rien n'a été enregistré."]);
 return null;
}
/** What the midwife is asked to look at after the tests of a visit. The service compared them with the hospital's limits; these words name no illness. */
export function cardPrompts(x:{lowHaemoglobin?:boolean|null;proteinFound?:boolean|null},l:Lang):string[]{
 const out:string[]=[];
 if(x.lowHaemoglobin===true)out.push(say(l,["Haemoglobin below the hospital's limit: check it and decide what follows","Hémoglobine sous la limite de l’hôpital : vérifiez-la et décidez de la suite"]));
 if(x.proteinFound===true)out.push(say(l,["Protein in the urine: check the blood pressure and decide what follows","Protéines dans les urines : vérifiez la pression artérielle et décidez de la suite"]));
 return out;
}
/** What was tested and given at a visit, as one short line for the list of visits; empty when nothing was recorded. */
export function cardLine(x:CardFields,l:Lang):string{
 const out:string[]=[];
 if(x.urineProtein&&URINE_PROTEIN[x.urineProtein])out.push(say(l,["Urine protein ","Protéines urinaires "])+say(l,URINE_PROTEIN[x.urineProtein]));
 if(typeof x.haemoglobinGdl==="number")out.push("Hb "+x.haemoglobinGdl+" g/dL");
 if(typeof x.malariaPreventionDose==="number")out.push(say(l,["Malaria prevention (SP) dose ","Prévention du paludisme (SP) dose "])+x.malariaPreventionDose);
 if(typeof x.tetanusDose==="number")out.push(say(l,["Tetanus vaccine dose ","Vaccin antitétanique dose "])+x.tetanusDose);
 if(x.ironFolateGiven===true)out.push(say(l,["Iron and folic acid given","Fer et acide folique donnés"]));
 if(x.presentation&&PRESENTATION[x.presentation])out.push(say(l,PRESENTATION[x.presentation]));
 return out.join(" · ");
}
