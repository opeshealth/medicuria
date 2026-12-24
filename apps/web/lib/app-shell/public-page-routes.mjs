/**
 * Readable addresses of the public catalogue, the printable forms and the document pages (list in public-page-routes.json).
 * An old address with a code is redirected to its words, so saved links and printed addresses keep working.
 * Presentation only: an address grants no right to what the page shows.
 */
import {canonicalRedirect} from "./workforce-routes.mjs";
import routes from "./public-page-routes.json" with {type:"json"};
export const publicPagePrefixes=Object.freeze({catalog:"/ui/catalog/",printables:"/ui/printables/",documents:"/documents/",portalDocuments:"/portal/documents/",boundPrintables:"/workforce/printables/"});
const byPath=new Map(Object.entries(routes).flatMap(([kind,entries])=>Object.entries(entries).map(([id,path])=>[path,{kind,id}])));
const legacy=new Map(Object.entries(routes).flatMap(([kind,entries])=>Object.entries(entries).map(([id,path])=>[publicPagePrefixes[kind]+id,path])));
export const publicPageRoutes=Object.freeze(routes);
export function publicPagePath(kind,id){
 const group=Object.hasOwn(routes,kind)?routes[kind]:null;
 if(!group||!Object.hasOwn(group,id))throw new Error("Unknown public page identifier");
 return group[id];
}
export const catalogPath=id=>publicPagePath("catalog",id);
export const printablePath=id=>publicPagePath("printables",id);
export const documentPath=id=>publicPagePath("documents",id);
export const portalDocumentPath=id=>publicPagePath("portalDocuments",id);
export function publicPageRedirect(pathname,search){
 // An abbreviated staff-office address is an input only: it redirects to the words when that page is registered.
 const words=pathname.replace(/^(\/ui\/catalog\/)hr\//,"$1human-resources/").replace(/^(\/ui\/printables\/|\/documents\/)hr-manager\//,"$1human-resources-manager/");
 const destination=legacy.get(pathname)??(words!==pathname&&byPath.has(words)?words:undefined);
 const params=new URLSearchParams(search);
 if(!destination&&(!byPath.has(pathname)||!params.has("area")&&!params.has("screen")))return null;
 params.delete("area");params.delete("screen");
 const query=params.toString();
 return (destination??pathname)+(query?"?"+query:"");
}
/** A local link as its readable address: a coded saved link is mapped to the address it redirects to. Other values pass through unchanged. */
export function readableAddress(href){
 if(typeof href!=="string"||!href.startsWith("/")||href.startsWith("//"))return href;
 const u=new URL(href,"https://medicuria.invalid");
 const to=canonicalRedirect(u.pathname,u.search)??publicPageRedirect(u.pathname,u.search);
 return to?to+u.hash:href;
}
