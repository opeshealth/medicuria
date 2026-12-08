// Generated catalogue is derived from the canonical screen and module registers.
// Routing is presentation only; no permissions or identity scope are inferred.
import catalog from "./catalog.json" with {type:"json"};
const modules=catalog.groups.flatMap(g=>g.modules);
export const screens=Object.freeze([...catalog.shared.screens,...modules.flatMap(m=>m.screens)]);
const byId=new Map(screens.map(s=>[s.id,s]));
const byPath=new Map(screens.map(s=>[s.route,s]));
const legacyPaths=new Map(screens.flatMap(s=>s.legacyRoute&&!s.legacyRoute.includes("?")?[[s.legacyRoute,s.id]]:[]));
export const roleHomes=Object.freeze({...Object.fromEntries(modules.map(m=>[m.id,m.home])),...catalog.extraHomes});
const byHome=new Map(Object.entries(roleHomes).map(([id,path])=>[path,id]));
// All role-home paths are distinct; the legacy management choice remains a separate home.

// Billing settings are the registered screen M19-S08 (Prices and billing setup); the first address still opens them.
const billingSettingsPath=byId.get("M19-S08")?.route??"/workforce/billing/settings";
const oldBillingSettingsPath="/workforce/billing/settings";
export function screenPath(id){const found=byId.get(id);if(!found)throw new Error("Unknown workstation identifier");return found.route;}
export function screenLabel(id,lang="en"){return byId.get(id)?.[lang==="fr"?"fr":"en"]??(lang==="fr"?"Espace de travail":"Workspace");}
export function moduleLabel(id,lang="en"){return (id==="SHARED"?catalog.shared:modules.find(m=>m.id===id))?.[lang==="fr"?"fr":"en"]??(lang==="fr"?"Espace de travail":"Workspace");}
export function homePath(area){return Object.hasOwn(roleHomes,area??"")?roleHomes[area]:"/workforce";}
export function homeArea(path){return byHome.get(path)??null;}
// The role menu a browser last showed for this person. Presentation only: it grants nothing and every page re-authorises.
export const ROLE_HINT_COOKIE="medicuria_role_home";
export function roleHintValue(area,person){return Object.hasOwn(roleHomes,area??"")&&/^[a-f0-9]{16}$/.test(person??"")?area+"."+person:null;}
/** The remembered role area, or null when the value is malformed, names no role home or belongs to another person. */
export function roleHintArea(value,person){
 const [area,owner,...rest]=typeof value==="string"?value.split("."):[];
 return area&&owner&&!rest.length&&owner===person&&roleHintValue(area,person)?area:null;
}
export function moduleAnchor(id){return id==="SHARED"?"shared-workspace":homePath(id).replace(/^\/workforce\//,"");}
function pathScreenId(path){return byPath.get(path)?.id??null;}
// Compatibility for the existing alias pages, not permission grants or new screens.
const codedModuleAliases=new Map([["scheduling","M02"],["referrals","M16"],["privacy","M32"],["audit","M34"],["integrations","M35"]]);
const operationsModules=new Set(["M21","M22","M23","M25","M29","M31","M37"]);
function legacyScreenId(path){
 const direct=path.match(/^\/(?:workforce\/)?((?:M\d{2}(?:-P\d{2})?|G)-S\d{2})$/);
 if(direct&&byId.has(direct[1]))return direct[1];
 if(path.startsWith("/workforce/clinical/")){const id=path.slice("/workforce/clinical/".length);return byId.has(id)?id:null;}
 const registered=legacyPaths.get(path);if(registered)return registered;
 const alias=path.match(/^\/workforce\/([a-z-]+)\/(M\d{2}-S\d{2})$/);
 if(alias&&codedModuleAliases.get(alias[1])===alias[2].split("-")[0]&&byId.has(alias[2]))return alias[2];
 const operations=path.match(/^\/workforce\/operations\/(M\d{2})(?:\/(M\d{2}-S\d{2}))?$/);
 if(operations){
  const [,area,id]=operations;
  if(id&&(operationsModules.has(area)||area==="M27")&&id.startsWith(area+"-")&&byId.has(id))return id;
  if(!id&&operationsModules.has(area))return modules.find(m=>m.id===area)?.screens[0]?.id??null;
 }
 return null;
}
const ORIGIN="https://medicuria.invalid";
export function screenIdForHref(href){
 const u=new URL(href||"/",ORIGIN);if(u.origin!==ORIGIN)return null;
 const direct=pathScreenId(u.pathname)??legacyScreenId(u.pathname);
 if(direct)return direct;
 const selectors=u.searchParams.getAll("screen");if(selectors.length>1)return null;
 const selector=selectors[0]??null;
 if(u.pathname==="/workforce/revenue/billing"){const id=selector??(/^#S0[1-7]$/.test(u.hash)?"M19-"+u.hash.slice(1):"M19-S01");return /^M19-S0[1-7]$/.test(id)&&byId.has(id)?id:null;}
 if(u.pathname==="/portal/patient"){const id=selector??"M18-S01";return /^M18-S(?:01|02|03|04|05|06|08|09)$/.test(id)&&byId.has(id)?id:null;}
 return null;
}
export function billingTabPath(tab){
 if(tab==="setup")return billingSettingsPath;
 if(tab==="folios"||tab==="ledger"||tab==="expenses"||tab==="verify")return screenPath("M19-S01")+"?tab="+tab;
 return screenPath("M19-"+tab);
}
export function billingTabForHref(href){
 const u=new URL(href||"/",ORIGIN);
 const qTab=u.searchParams.get("tab");
 if((qTab==="folios"||qTab==="ledger"||qTab==="expenses"||qTab==="verify")&&(u.pathname.startsWith("/workforce/billing")||u.pathname==="/workforce/revenue/billing"))return qTab;
 if(u.pathname===billingSettingsPath||u.pathname===oldBillingSettingsPath||u.pathname==="/workforce/revenue/billing"&&(u.searchParams.get("screen")==="M19-setup"||u.hash==="#setup"))return "setup";
 const id=screenIdForHref(href);return id==="M19-S08"?"setup":id?.startsWith("M19-")?id.slice(4):null;
}
export function patientTabForHref(href){const id=screenIdForHref(href);return id&&/^M18-S(?:01|02|03|04|05|06|08|09)$/.test(id)?id.slice(4):null;}
// Health-programme areas were once addressed by an abbreviation. A saved link is an input only: it redirects to the words.
export const programmeAreaPaths=Object.freeze({fin:"health-financing",mal:"malaria",sur:"surveillance",uhc:"universal-health-coverage"});
/** A redirect result is a local, registered route only. Never uses a URL parameter as authority. */
export function canonicalRedirect(pathname,search){
 const params=new URLSearchParams(search);
 const local=(path,remove)=>{for(const key of remove)params.delete(key);const query=params.toString();return path+(query?"?"+query:"");};
 const moduleEntry=pathname.match(/^\/(?:workforce\/)?(M\d{2})$/);
 if(moduleEntry&&Object.hasOwn(roleHomes,moduleEntry[1]))return local(homePath(moduleEntry[1]),["area","screen"]);
 if(pathname==="/workforce"&&params.has("area")){
  const area=params.getAll("area");return local(area.length===1?homePath(area[0]):"/workforce",["area","screen"]);
 }
 // A URL's registered path, not a query selector, chooses the task or work area.
 if((homeArea(pathname)||pathScreenId(pathname)||pathname===billingSettingsPath||pathname===oldBillingSettingsPath)&&(params.has("area")||params.has("screen")))return local(pathname,["area","screen"]);
 const programme=pathname.match(/^\/workforce\/programmes\/([a-z]+)((?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)\/?$/);
 if(programme&&Object.hasOwn(programmeAreaPaths,programme[1]))return local("/workforce/programmes/"+programmeAreaPaths[programme[1]]+programme[2],[]);
 // The staff office was once addressed by an abbreviation. A saved link is an input only: it redirects to the words.
 const staffOffice=pathname.match(/^\/workforce\/hr(-manager|\/[a-z0-9-]+)$/);
 if(staffOffice){const words="/workforce/human-resources"+staffOffice[1];if(byPath.has(words)||byHome.has(words))return local(words,["area","screen"]);}
 const legacy=legacyScreenId(pathname);
 if(legacy)return local(screenPath(legacy),["area","screen"]);
 if(pathname==="/workforce/revenue/billing"&&params.has("screen")&&params.getAll("screen").length===1){
  const value=params.get("screen");if(value==="M19-setup")return local(billingSettingsPath,["area","screen"]);
  if(/^M19-S0[1-7]$/.test(value??"")&&byId.has(value))return local(screenPath(value),["area","screen"]);
 }
 if(pathname==="/portal/patient"&&params.has("screen")&&params.getAll("screen").length===1){
  const value=params.get("screen");if(/^M18-S(?:01|02|03|04|05|06|08|09)$/.test(value??"")&&byId.has(value))return local(screenPath(value),["area","screen"]);
 }
 return null;
}

/** A printed or on-screen form reference. A reference that embeds an internal module or output code is not shown. */
export function formReference(id){return /(^|-)(M\d{2}|P0\d|P1[0-8])(-|$)/.test(String(id??""))?"":String(id??"");}

/** A settings permission string as plain words. The permission itself is never changed. */
export function permissionLabel(permission,area,lang="en"){
 const fr=lang==="fr",value=String(permission??""),name=area==="PROGRAMMES"?(fr?"Programmes de santé":"Health programmes"):moduleLabel(area,lang);
 const second=/approv|activate|another/i.test(value);
 return (fr?"Droit de gestion des paramètres : "+name:"Settings permission for "+name)+(second?(fr?" ; une seconde personne approuve":"; a second person approves"):"");
}

/** Render specification references as names. Only use for static specification metadata, never patient or clinical codes. */
export function specificationLabel(value,lang="en",area){
 const expanded=String(value??"").replace(/\b((?:M(?:0[1-9]|[1-3]\d|40)(?:-P\d{2})?|G))-S(\d{2})((?:\s*[/–,-]\s*S\d{2})+)\b/g,(_,module,first,rest)=>module+"-S"+first+rest.replace(/S\d{2}/g,id=>module+"-"+id));
 return expanded.replace(/\b(?:M(?:0[1-9]|[1-3]\d|40)(?:-P\d{2})?(?:-S\d{2})?|G-S\d{2}|S\d{2})\b/g,id=>{
  if(byId.has(id))return screenLabel(id,lang);
  if(modules.some(m=>m.id===id))return moduleLabel(id,lang);
  if(/^S\d{2}$/.test(id)){
   const prefix=area==="SHARED"?"G":area;
   if(prefix&&byId.has(prefix+"-"+id))return screenLabel(prefix+"-"+id,lang);
   return lang==="fr"?"Tâche associée":"Related task";
  }
  return lang==="fr"?"Parcours de soins":"Care pathway";
 });
}

// Navigation hints only. Reject external, credentialed, query-bearing and fragment-bearing targets.
// Never authorize a patient or encounter from the URL.
export function handoffScreenId(href,origin){
 if(typeof href!=="string")return null;
 try{
  const target=new URL(href,origin);
  if(target.origin!==origin||target.username||target.password||target.search||target.hash)return null;
  return pathScreenId(target.pathname)??legacyScreenId(target.pathname);
 }catch{return null;}
}
