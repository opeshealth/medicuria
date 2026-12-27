/**
 * What the stock pages say and offer from the hospital's M22 settings: the reasons of a correction and the cold chain limits.
 * Pure, unit tested in stock-settings.test.mjs. The service applies the same settings and decides.
 */
export type StockSetting={key?:string;value?:unknown;version?:number};
type Opt=[string,string];
type Code={code?:unknown;en?:unknown;fr?:unknown};
const s=(v:unknown)=>typeof v==="string"?v:"";
const of=(settings:readonly StockSetting[]|null,key:string)=>settings?.find(x=>x.key===key);

/** The hospital's own reasons for a correction, or null while it kept the shipped list or the list cannot be read. */
export function ownReasons(settings:readonly StockSetting[]|null,fr:boolean):Opt[]|null{
 const e=of(settings,"adjustment_reasons");
 if(!e||!Array.isArray(e.value)||!(Number(e.version)>0))return null;
 return (e.value as Code[]).filter(c=>s(c?.code)).map(c=>[s(c.code),s(fr?c.fr:c.en)||s(c.en)||s(c.code)] as Opt);
}
/**
 * The reasons offered on the two drawn forms once the hospital saved its own list; null keeps the drawn reasons.
 * A new adjustment never offers the difference of a count (the service refuses it there); a count may also show no difference.
 */
export function reasonChoices(form:string,settings:readonly StockSetting[]|null,fr:boolean):Opt[]|null{
 const own=ownReasons(settings,fr);if(!own)return null;
 if(form==="adjustments/newadj")return own.filter(o=>o[0]!=="COUNT_VARIANCE");
 if(form==="stock-counts/countok")return [["No difference",fr?"Aucun écart":"No difference"],...own];
 return null;
}

export type ColdLimits={min:number;max:number;freezer:number};
/** The cold chain limits in force, or null when they cannot be read. */
export function coldLimits(settings:readonly StockSetting[]|null):ColdLimits|null{
 const n=(k:string)=>{const v=of(settings,"cold_chain_"+k+"_celsius")?.value;return v===null||v===undefined||v===""?NaN:Number(v);};
 const l={min:n("min"),max:n("max"),freezer:n("freezer")};
 return Object.values(l).every(Number.isFinite)?l:null;
}
/** The line under the title of the cold chain page. */
export function coldHeading(l:ColdLimits|null,fr:boolean):string{
 if(!l)return fr?"La chambre froide doit rester dans les limites de l’hôpital (réglage)":"Cold room must stay within the hospital’s limits (setting)";
 return fr?`La chambre froide doit rester entre ${l.min} et ${l.max} °C (réglage)`:`Cold room must stay between ${l.min} and ${l.max} °C (setting)`;
}
/** A storage condition in words. The two drawn ones that name a temperature are kept on the item as drawn and shown with the limits in force. */
export function storageWords(kept:string,l:ColdLimits|null,fr:boolean):string{
 if(kept==="Cold 2 to 8 °C")return l?(fr?`Froid ${l.min} à ${l.max} °C`:`Cold ${l.min} to ${l.max} °C`):fr?"Froid":"Cold";
 if(kept==="Frozen -20 °C or colder")return l?(fr?`Congelé ${l.freezer} °C ou moins`:`Frozen ${l.freezer} °C or colder`):fr?"Congelé":"Frozen";
 return kept;
}
