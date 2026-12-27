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

// Old addresses that chose a screen with "?screen=": read from the catalogue, so renumbering a screen there is enough.
const BILLING_OLD="/workforce/revenue/billing",PORTAL_OLD="/portal/patient";
const selectors=new Map();
for(const s of screens){
 if(!s.legacyRoute?.includes("?"))continue;
 const u=new URL(s.legacyRoute,"https://medicuria.invalid"),value=u.searchParams.get("screen");
 if(!value)continue;
 if(!selectors.has(u.pathname))selectors.set(u.pathname,new Map());
 selectors.get(u.pathname).set(value,s.id);
}
const selected=(path,value)=>selectors.get(path)?.get(value??"")??null;
// A billing or portal tab is a screen whose old selector is its own identifier; the billing set-up page had a word instead.
const tabIds=path=>[...(selectors.get(path)??[])].filter(([value,id])=>value===id).map(([,id])=>id);
const billingIds=tabIds(BILLING_OLD),portalIds=tabIds(PORTAL_OLD);
const billingSetupId=[...(selectors.get(BILLING_OLD)??[])].find(([value,id])=>value!==id)?.[1]??null;
const tabOf=id=>id.slice(id.indexOf("-")+1);
const oldBillingSettingsPath="/workforce/billing/settings";
const billingSettingsPath=(billingSetupId&&byId.get(billingSetupId)?.route)||oldBillingSettingsPath;
export function screenPath(id){const found=byId.get(id);if(!found)throw new Error("Unknown workstation identifier");return found.route;}
export function screenLabel(id,lang="en"){return byId.get(id)?.[lang==="fr"?"fr":"en"]??(lang==="fr"?"Espace de travail":"Workspace");}
export function moduleLabel(id,lang="en"){return (id==="SHARED"?catalog.shared:modules.find(m=>m.id===id))?.[lang==="fr"?"fr":"en"]??(lang==="fr"?"Espace de travail":"Workspace");}
export function homePath(area){return Object.hasOwn(roleHomes,area??"")?roleHomes[area]:"/workforce";}
export function homeArea(path){return byHome.get(path)??null;}
export function moduleAnchor(id){return id==="SHARED"?"shared-workspace":homePath(id).replace(/^\/workforce\//,"");}
function pathScreenId(path){return byPath.get(path)?.id??null;}
// Compatibility for the existing alias pages, not permission grants or new screens.
// Two staff areas were renamed; a coded bookmark under the old name still belongs to the same area.
const oldAreaNames={scheduling:"appointments","access-admin":"access"};
const operationsModules=new Set(["M21","M22","M23","M25","M29","M31","M37"]);
function legacyScreenId(path){
 const direct=path.match(/^\/(?:workforce\/)?((?:M\d{2}(?:-P\d{2})?|G)-S\d{2})$/);
 if(direct&&byId.has(direct[1]))return direct[1];
 if(path.startsWith("/workforce/clinical/")){const id=path.slice("/workforce/clinical/".length);return byId.has(id)?id:null;}
 const registered=legacyPaths.get(path);if(registered)return registered;
 // Any staff area followed by a registered code: the area pages once listed their own codes; the catalogue is the list now.
 const alias=path.match(/^\/workforce\/([a-z]+(?:-[a-z]+)*)\/((?:M\d{2}(?:-P\d{2})?|G)-S\d{2})$/);
 if(alias&&byId.get(alias[2])?.route.split("/")[2]===(oldAreaNames[alias[1]]??alias[1]))return alias[2];
 const operations=path.match(/^\/workforce\/operations\/(M\d{2})(?:\/(M\d{2}(?:-P\d{2})?-S\d{2}))?$/);
 if(operations){
  const [,area,id]=operations;
  if(id&&id.startsWith(area+"-")&&byId.has(id))return id;
  if(!id&&operationsModules.has(area))return modules.find(m=>m.id===area)?.screens[0]?.id??null;
 }
 return null;
}
const ORIGIN="https://medicuria.invalid";
/** Do two addresses ask for the same view of a page? The language (?lang=fr) is how the page is read, not which page it is. */
export function sameView(a,b){
 const plain=search=>{const p=new URLSearchParams(search);p.delete("lang");
  // The control panel is one menu line, whichever of its sections is open.
  if(p.get("view")==="settings"){p.delete("section");p.delete("area");}
  return p.toString();};
 return plain(a)===plain(b);
}
export function screenIdForHref(href){
 const u=new URL(href||"/",ORIGIN);if(u.origin!==ORIGIN)return null;
 const direct=pathScreenId(u.pathname)??legacyScreenId(u.pathname);
 if(direct)return direct;
 const selectors=u.searchParams.getAll("screen");if(selectors.length>1)return null;
 const selector=selectors[0]??null;
 if(u.pathname===BILLING_OLD){const id=selector??billingIds.find(x=>"#"+tabOf(x)===u.hash)??billingIds[0];return billingIds.includes(id)?id:null;}
 if(u.pathname===PORTAL_OLD){const id=selector??portalIds[0];return portalIds.includes(id)?id:null;}
 return null;
}
export function billingTabPath(tab){
 if(tab==="setup")return billingSettingsPath;
 if(tab==="folios"||tab==="ledger"||tab==="expenses"||tab==="verify")return screenPath(billingIds[0])+"?tab="+tab;
 const id=billingIds.find(x=>tabOf(x)===tab);if(!id)throw new Error("Unknown workstation identifier");
 return screenPath(id);
}
export function billingTabForHref(href){
 const u=new URL(href||"/",ORIGIN);
 const qTab=u.searchParams.get("tab");
 if((qTab==="folios"||qTab==="ledger"||qTab==="expenses"||qTab==="verify")&&(u.pathname.startsWith("/workforce/billing")||u.pathname===BILLING_OLD))return qTab;
 if(u.pathname===billingSettingsPath||u.pathname===oldBillingSettingsPath||u.pathname===BILLING_OLD&&(selected(BILLING_OLD,u.searchParams.get("screen"))===billingSetupId&&u.searchParams.has("screen")||u.hash==="#setup"))return "setup";
 const id=screenIdForHref(href);return id&&id===billingSetupId?"setup":id&&billingIds.includes(id)?tabOf(id):null;
}
export function patientTabForHref(href){const id=screenIdForHref(href);return id&&portalIds.includes(id)?tabOf(id):null;}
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
 // In the control panel (?view=settings&section=...) "area" names the part of the page to open, not a work area: it stays in the address.
 const extra=params.get("view")==="settings"&&params.has("section")&&pathScreenId(pathname)?["screen"]:["area","screen"];
 // A URL's registered path, not a query selector, chooses the task or work area.
 if((homeArea(pathname)||pathScreenId(pathname)||pathname===billingSettingsPath||pathname===oldBillingSettingsPath)&&extra.some(key=>params.has(key)))return local(pathname,extra);
 const programme=pathname.match(/^\/workforce\/programmes\/([a-z]+)((?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?)\/?$/);
 if(programme&&Object.hasOwn(programmeAreaPaths,programme[1]))return local("/workforce/programmes/"+programmeAreaPaths[programme[1]]+programme[2],[]);
 // The staff office was once addressed by an abbreviation. A saved link is an input only: it redirects to the words.
 const staffOffice=pathname.match(/^\/workforce\/hr(-manager|\/[a-z0-9-]+)$/);
 if(staffOffice){const words="/workforce/human-resources"+staffOffice[1];if(byPath.has(words)||byHome.has(words))return local(words,["area","screen"]);}
 // An address noted without the last "s" of the registered one opens the registered page.
 if(pathname==="/workforce/integrations/developer-application-and-credential")return local(pathname+"s",["area","screen"]);
 const legacy=legacyScreenId(pathname);
 if(legacy)return local(screenPath(legacy),["area","screen"]);
 // The first billing set-up address is an old address like any other: one redirect, then the registered page.
 if(pathname===oldBillingSettingsPath&&billingSettingsPath!==oldBillingSettingsPath)return local(billingSettingsPath,["area","screen"]);
 if(selectors.has(pathname)&&params.getAll("screen").length===1){
  const id=selected(pathname,params.get("screen"));
  if(id)return local(screenPath(id),["area","screen"]);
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
