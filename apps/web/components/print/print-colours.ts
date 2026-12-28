/**
 * What each colour means on paper, and on the screens (screen-colours.ts): the meanings of the screens (docs/drawings/COLOURS.md), and the shades a hospital may pick for each of them
 * (Control panel > Documents > Printing). Every shade is dark enough to read: at least 4.5 to 1 on white and on its own pale ground, and white on it.
 *
 * An area says a meaning from the state it has stored, never from a word. The one thing found here by itself is an amount of money below zero.
 */
import {currencyNamesNow} from "../../lib/currency-words.ts";

/** critical: act now. urgent: before anything routine. attention: waiting, late, outside the usual values. done: finished, in order. info: routine, under way.
 *  off: not live (draft, cancelled, closed). */
export type Meaning="critical"|"urgent"|"attention"|"done"|"info"|"off";
/** The first names of the tones; each prints as one of the meanings. */
export type OldTone="low"|"normal"|"high"|"danger"|"muted";
export type Tone=Meaning|OldTone;
const OLD:Record<OldTone,Meaning>={low:"info",normal:"done",high:"attention",danger:"urgent",muted:"off"};
export const meaningOf=(t:Tone):Meaning=>(OLD as Record<string,Meaning>)[t]??(t as Meaning);

type Shade=readonly [ink:string,pale:string,en:string,fr:string];
export const SHADES={
 RED:["#B42318","#FDECEC","Red","Rouge"],SCARLET:["#C81E1E","#FEEDED","Bright red","Rouge vif"],CRIMSON:["#A3123F","#FBE9EF","Crimson","Cramoisi"],
 DARK_RED:["#8A1414","#F9E8E8","Dark red","Rouge foncé"],BURGUNDY:["#6E1226","#F5E8EB","Burgundy","Bordeaux"],MAGENTA:["#A0195F","#FBE8F2","Magenta","Magenta"],
 AMBER:["#854D0E","#FFF4D6","Amber","Ambre"],ORANGE:["#A8430A","#FFEFE2","Orange","Orange"],OCHRE:["#6B5A00","#FBF5CF","Ochre","Ocre"],BROWN:["#5F3D22","#F5ECE4","Brown","Brun"],
 GREEN:["#166534","#E8F5EC","Green","Vert"],DARK_GREEN:["#12402B","#E6F0EA","Dark green","Vert foncé"],OLIVE:["#4D5C10","#F2F5DF","Olive","Olive"],TEAL:["#0F5E63","#E4F3F4","Teal","Bleu-vert"],
 BLUE:["#174EA6","#EAF2FF","Blue","Bleu"],SKY:["#0B6088","#E5F3FA","Sky blue","Bleu ciel"],INDIGO:["#4338A0","#ECEBFA","Indigo","Indigo"],VIOLET:["#6B3FA0","#F1EAFA","Violet","Violet"],
 GREY:["#475569","#EDF1F5","Grey","Gris"],SLATE:["#3F4C5C","#EDF0F3","Dark grey","Gris foncé"],STONE:["#625B52","#F4F2EE","Warm grey","Gris chaud"],GRAPHITE:["#30363D","#EEEFF0","Graphite","Graphite"],
 NAVY:["#073656","#E8EEF3","Navy blue","Bleu marine"],PLUM:["#512B58","#F1EAF2","Plum","Prune"],
} as const satisfies Record<string,Shade>;
export type ShadeCode=keyof typeof SHADES;
const REDS=["RED","SCARLET","CRIMSON","DARK_RED","BURGUNDY"] as const satisfies readonly ShadeCode[];
/** The shades offered for each meaning, the standard first. A critical word and an amount below zero are always a red (owner, 27 December 2026). */
export const CHOICES={
 colourCritical:REDS,colourUrgent:[...REDS,"MAGENTA"],colourAttention:["AMBER","ORANGE","OCHRE","BROWN","OLIVE"],
 colourDone:["GREEN","DARK_GREEN","OLIVE","TEAL","SKY"],colourInfo:["BLUE","SKY","INDIGO","TEAL","VIOLET"],colourOff:["GREY","SLATE","STONE","GRAPHITE","BROWN"],
 colourNegative:REDS,colourMain:["NAVY","BLUE","INDIGO","TEAL","DARK_GREEN","PLUM","BROWN","GRAPHITE"],
} as const satisfies Record<string,readonly ShadeCode[]>;
export type ColourName=keyof typeof CHOICES;
export type PaperColours=Record<ColourName,ShadeCode>;
export const COLOUR_NAMES=Object.keys(CHOICES) as ColourName[];
export const STANDARD_COLOURS=Object.fromEntries(COLOUR_NAMES.map(n=>[n,CHOICES[n][0]])) as PaperColours;

/** Two meanings printed in one colour. Critical, urgent and below zero may share a red: a solid box, an outlined box and a figure are never mistaken. */
export function sameColours(c:PaperColours):[ColourName,ColourName][]{
 const apart:ColourName[]=["colourUrgent","colourAttention","colourDone","colourInfo","colourOff","colourMain"];
 return apart.flatMap((a,i)=>apart.slice(i+1).filter(b=>c[a]===c[b]).map((b):[ColourName,ColourName]=>[a,b]));
}
const channels=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
export function contrast(a:string,b:string):number{
 const light=(hex:string)=>channels(hex).map(v=>{const x=v/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
 const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);
 return (x+.05)/(y+.05);
}
/** The second measure of a chart: the main colour, half as strong. The standard keeps its drawn shade. */
const half=(hex:string)=>"#"+channels(hex).map(v=>Math.round((v+255)/2).toString(16).padStart(2,"0")).join("").toUpperCase();
/** The colours as the styles of the engine read them. */
export function colourVars(c:PaperColours):Record<string,string>{
 const out:Record<string,string>={"--navy":SHADES[c.colourMain][0],"--c-main-bg":SHADES[c.colourMain][1],"--second":c.colourMain==="NAVY"?"#7FA7C9":half(SHADES[c.colourMain][0])};
 for(const n of COLOUR_NAMES)if(n!=="colourMain"){const key="--c-"+n.slice(6).toLowerCase();out[key]=SHADES[c[n]][0];out[key+"-bg"]=SHADES[c[n]][1];}
 return out;
}

/** Words that are only a currency: a code of the international list, a sign (€), or the name this hospital gave its own. */
let codes:Set<string>|null=null;
function isCurrency(word:string):boolean{
 if(!word)return false;
 codes??=new Set(Intl.supportedValuesOf("currency"));
 return codes.has(word)||/^(?:\p{Sc}|F?CFA)$/u.test(word)||currencyNamesNow().some(n=>[n.en,n.fr].some(x=>x.replace(/\s/g,"")===word));
}
const squeeze=(text:string)=>text.replace(/[\s\u00a0\u202f]/g,"");
/** A figure written with its currency, and nothing else: "5 000 FCFA", "€ 12.50". */
export const isMoney=(text:string):boolean=>/\d/.test(text)&&isCurrency(squeeze(text).replace(/[-−–+().,'’\d]/g,""));
/** A heading that says its amounts are in a currency: "Amount (FCFA)", "FCFA". A bare three-letter word is no proof: INR heads a blood test too. */
export const namesCurrency=(label:string):boolean=>[...label.matchAll(/\(([^)]*)\)/g)].some(m=>isCurrency(squeeze(m[1])))||!/^[A-Z]{3}$/.test(label.trim())&&isCurrency(squeeze(label));
/**
 * Is this an amount below zero? `money` true: the figure is known to be an amount. false: a minus here is no debt. Left out: only a figure written with its
 * currency counts, so a temperature, a base excess, a score or a difference in days never turns red by itself.
 */
export function belowZero(text:string,money?:boolean):boolean{
 if(money===false||!/[1-9]/.test(text))return false;
 const t=squeeze(text),bare=/^[-−–+().,'’\d]+$/.test(t);
 // A minus before the first digit, or brackets round the whole amount. "5 000 – 8 000" is a range.
 return (isMoney(text)||money===true&&bare)&&(/^[^\d]*[-−–]/.test(t)&&!/\d[-−–]\d/.test(t)||/^[^\d]*\(.*\d.*\)[^\d]*$/.test(t));
}
