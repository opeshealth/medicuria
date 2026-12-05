// M29-S01 facility settings area: types, EN/FR text and pure helpers (unit-tested without a browser).
type Locale="en"|"fr";
export type Field={name:string;labelEn:string;labelFr:string;type:"text"|"integer"|"boolean"|"select"|"json"|"list";required?:boolean;min?:number;max?:number;options?:string[]};
export type Setting={key:string;module:string;labelEn:string;labelFr:string;type:string;default?:unknown;min?:number;max?:number;allowed?:string|string[];
 ownerService:string;readApi:string;writeApi:string;screenId:string;permission:string;effect:string;basis:string;state:"working"|"form_here"|"gap";clinical?:boolean;gapEn?:string;gapFr?:string;
 web:{read:string;valuePath?:string;write?:{path:string;command?:boolean;fixed?:Record<string,unknown>;fields:Field[]};decision?:{path:string;idField:string;statusField:string;statusValue:string}}};
export type ProfileValues={hospitalName:string|null;defaultCurrency:string|null;defaultLanguage:string;dateFormat:string;timeFormat:string;address:string|null;phone:string|null;email:string|null;logoMediaType:string|null;logoBase64:string|null;
 city?:string|null;sealMediaType?:string|null;sealBase64?:string|null};
export type Profile={configured:boolean;version:number;values:ProfileValues;changedBy:string|null;changedAt:string|null;timeZone?:string|null};
export type ProfileChange={version:number;changedFields:string[];reason:string;changedBy:string;changedAt:string};

/** Used when no profile can be read. No hospital name and no currency is ever guessed. */
export const NEUTRAL_PROFILE:Profile={configured:false,version:0,changedBy:null,changedAt:null,
 values:{hospitalName:null,defaultCurrency:null,defaultLanguage:"en",dateFormat:"DD/MM/YYYY",timeFormat:"24H",address:null,phone:null,email:null,logoMediaType:null,logoBase64:null,city:null,sealMediaType:null,sealBase64:null}};
/** The display route: open to every signed-in member of the facility, with no module permission. It gives the display values only. */
export const DISPLAY_PROFILE_PATH="/api/operations/proxy/M29/facility-profile/display";
const shown=(value:unknown):string|null=>typeof value==="string"&&value?value:null;
/**
 * The display profile of the signed-in facility, for any screen or print. The facility comes from the session, never from the caller.
 * Version, changed by and changed at are not display values and are not read here: the settings screen reads them from M29/facility-profile with its own permission.
 */
export async function readFacilityProfile(get:typeof fetch=fetch):Promise<Profile>{
 try{
  const res=await get(DISPLAY_PROFILE_PATH,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
  if(!res.ok)return NEUTRAL_PROFILE;
  const value=await res.json() as {configured?:unknown;values?:unknown;timeZone?:unknown}|null;
  if(!value||typeof value.configured!=="boolean"||!value.values||typeof value.values!=="object"||Array.isArray(value.values))return NEUTRAL_PROFILE;
  const v=value.values as Record<string,unknown>,neutral=NEUTRAL_PROFILE.values;
  return {configured:value.configured,version:0,changedBy:null,changedAt:null,timeZone:shown(value.timeZone),
   values:{hospitalName:shown(v.hospitalName),defaultCurrency:shown(v.defaultCurrency),defaultLanguage:shown(v.defaultLanguage)??neutral.defaultLanguage,
    dateFormat:shown(v.dateFormat)??neutral.dateFormat,timeFormat:shown(v.timeFormat)??neutral.timeFormat,address:shown(v.address),phone:shown(v.phone),email:shown(v.email),
    logoMediaType:shown(v.logoMediaType),logoBase64:shown(v.logoBase64),city:shown(v.city),sealMediaType:shown(v.sealMediaType),sealBase64:shown(v.sealBase64)}};
 }catch{return NEUTRAL_PROFILE;}
}

const SECRET=/secret|password|token|credential|private_?key|api_?key/i;
/** One line per value. A secret-looking key shows only set or not set. */
export function describe(value:unknown,t:{set:string;notSet:string;yes:string;no:string},name=""):string{
 if(name&&SECRET.test(name))return value===null||value===undefined||value===""?t.notSet:t.set;
 if(value===null||value===undefined||value==="")return t.notSet;
 if(typeof value==="boolean")return value?t.yes:t.no;
 if(Array.isArray(value))return value.map(v=>describe(v,t)).join(", ")||t.notSet;
 if(typeof value==="object")return Object.entries(value as Record<string,unknown>).map(([k,v])=>k+": "+describe(v,t,k)).join("; ");
 const text=String(value);
 return text.length>300?text.slice(0,300)+"…":text;
}
/** The rows of any list answer ([...], {items:[...]}, {versions:[...]}, ...), or the object itself as one row. */
export function rowsOf(data:unknown):Record<string,unknown>[]{
 if(Array.isArray(data))return data.map(x=>x&&typeof x==="object"?x as Record<string,unknown>:{value:x});
 if(!data||typeof data!=="object")return [];
 const lists=Object.values(data).filter(Array.isArray);
 if(lists.length===1)return rowsOf(lists[0]);
 return [data as Record<string,unknown>];
}
export function valueAt(data:unknown,path:string):unknown{
 return path.split(".").reduce<unknown>((at,key)=>at&&typeof at==="object"?(at as Record<string,unknown>)[key]:undefined,data);
}
const first=(row:Record<string,unknown>,names:string[])=>{
 const key=Object.keys(row).find(k=>names.includes(k.replaceAll("_","").toLowerCase())&&row[k]!==null&&row[k]!=="");
 return key?String(row[key]):"";
};
/** Who changed the row and when, or "" when the owner API does not say. */
export const changedBy=(row:Record<string,unknown>)=>first(row,["changedby","updatedby","proposedby","createdby","configuredby","decidedby","approvedby"]);
export const changedAt=(row:Record<string,unknown>)=>first(row,["changedat","updatedat","proposedat","createdat","configuredat","decidedat","approvedat"]);
export const reviewState=(row:Record<string,unknown>)=>first(row,["status","state","decision","reviewstate"]);
export function limits(s:{min?:number;max?:number;allowed?:string|string[]}):string{
 const range=s.min!==undefined&&s.max!==undefined?s.min+" – "+s.max:s.max!==undefined?"≤ "+s.max:s.min!==undefined?"≥ "+s.min:"";
 return [Array.isArray(s.allowed)?s.allowed.join(", "):s.allowed||"",range].filter(Boolean).join("; ");
}
/** Body of a proposal, or the name of the first bad field. Empty optional fields are left out. */
export function proposal(write:NonNullable<Setting["web"]["write"]>,input:Record<string,string|boolean>,commandId:string):{body:Record<string,unknown>}|{bad:string}{
 const body:Record<string,unknown>={...(write.command?{commandId}:{}),...(write.fixed||{})};
 for(const f of write.fields){
  if(f.type==="boolean"){body[f.name]=input[f.name]===true;continue;}
  const text=String(input[f.name]??"").trim();
  if(!text){if(f.required)return {bad:f.name};continue;}
  if(f.type==="integer"){
   const n=Number(text);
   if(!/^\d{1,9}$/.test(text)||(f.min!==undefined&&n<f.min)||(f.max!==undefined&&n>f.max))return {bad:f.name};
   body[f.name]=n;
  }else if(f.type==="json"){
   try{const v=JSON.parse(text);if(!v||typeof v!=="object"||Array.isArray(v))return {bad:f.name};body[f.name]=v;}catch{return {bad:f.name};}
  }else if(f.type==="list")body[f.name]=text.split(",").map(x=>x.trim()).filter(Boolean);
  else{
   if((f.min!==undefined&&text.length<f.min)||(f.max!==undefined&&text.length>f.max)||(f.options&&!f.options.includes(text)))return {bad:f.name};
   body[f.name]=text;
  }
 }
 return {body};
}
export const TEXT={
 en:{title:"Facility settings",intro:"Values this hospital can change. Each change is recorded and takes effect at once.",profile:"Hospital profile",notConfigured:"No profile saved yet. The defaults below apply.",
  hospitalName:"Hospital name",defaultCurrency:"Default currency (ISO code)",defaultLanguage:"Default language",dateFormat:"Date format",timeFormat:"Time format",address:"Address on prints",phone:"Telephone on prints",email:"Email on prints",
  city:"City on the seal, for example Douala-CM",seal:"Your own seal (PNG with a transparent background, 64 KB at most)",sealBad:"Choose a PNG of 64 KB or less.",removeSeal:"Use the Medicuria seal",
  sealDefault:"No seal uploaded. Prints carry the Medicuria seal with your hospital name and city.",sealPreview:"Seal on prints",logo:"Logo (PNG or JPEG, 18 KB at most)",logoBad:"Choose a PNG or JPEG of 18 KB or less.",removeLogo:"Remove logo",reason:"Reason for the change",save:"Save",saved:"Saved.",stale:"Someone else changed this. The latest values are loaded, check them and save again.",
  denied:"Your role cannot do this.",failed:"Not saved. Check the values.",unavailable:"Not available now.",history:"Changes",by:"Changed by",at:"Changed at",version:"Version",fields:"Fields",
  modules:"Settings of every module",filter:"Find a setting",show:"Show",hide:"Hide",current:"Current value",standard:"Default",allowed:"Allowed",state:"Review state",owner:"Owner screen",permission:"Permission",basis:"Basis",notSet:"Not set",set:"Set",yes:"Yes",no:"No",
  notReported:"Not reported by the service",ownerOnly:"See the owner screen.",gap:"Missing",clinical:"Clinical value. It is used only after a second person approves it on the owner service. It cannot be activated here.",
  propose:"Send proposal",proposed:"Sent.",bad:"Check this field:",approve:"Approve as second person",none:"None",empty:"No entries.",choose:"Choose"},
 fr:{title:"Paramètres de l'établissement",intro:"Valeurs que cet hôpital peut modifier. Chaque modification est enregistrée et prend effet aussitôt.",profile:"Profil de l'hôpital",notConfigured:"Aucun profil enregistré. Les valeurs par défaut ci-dessous s'appliquent.",
  hospitalName:"Nom de l'hôpital",defaultCurrency:"Devise par défaut (code ISO)",defaultLanguage:"Langue par défaut",dateFormat:"Format de date",timeFormat:"Format de l'heure",address:"Adresse sur les impressions",phone:"Téléphone sur les impressions",email:"E-mail sur les impressions",
  city:"Ville sur le sceau, par exemple Douala-CM",seal:"Votre propre sceau (PNG à fond transparent, 64 Ko au plus)",sealBad:"Choisissez un PNG de 64 Ko au plus.",removeSeal:"Utiliser le sceau Medicuria",
  sealDefault:"Aucun sceau téléversé. Les impressions portent le sceau Medicuria avec le nom et la ville de votre hôpital.",sealPreview:"Sceau sur les impressions",logo:"Logo (PNG ou JPEG, 18 Ko au plus)",logoBad:"Choisissez un PNG ou JPEG de 18 Ko au plus.",removeLogo:"Retirer le logo",reason:"Motif de la modification",save:"Enregistrer",saved:"Enregistré.",stale:"Une autre personne a modifié ces valeurs. Les dernières sont chargées, vérifiez-les puis enregistrez.",
  denied:"Votre rôle ne le permet pas.",failed:"Non enregistré. Vérifiez les valeurs.",unavailable:"Indisponible pour le moment.",history:"Modifications",by:"Modifié par",at:"Modifié le",version:"Version",fields:"Champs",
  modules:"Paramètres de chaque module",filter:"Chercher un paramètre",show:"Afficher",hide:"Masquer",current:"Valeur actuelle",standard:"Par défaut",allowed:"Autorisé",state:"État de revue",owner:"Écran propriétaire",permission:"Permission",basis:"Fondement",notSet:"Non défini",set:"Défini",yes:"Oui",no:"Non",
  notReported:"Non indiqué par le service",ownerOnly:"Voir l'écran propriétaire.",gap:"Manquant",clinical:"Valeur clinique. Elle sert seulement après l'approbation d'une seconde personne dans le service propriétaire. Elle ne peut pas être activée ici.",
  propose:"Envoyer la proposition",proposed:"Envoyé.",bad:"Vérifiez ce champ :",approve:"Approuver comme seconde personne",none:"Aucun",empty:"Aucune entrée.",choose:"Choisir"}
} satisfies Record<Locale,Record<string,string>>;
