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
export const boundPrintablePath=id=>publicPagePath("boundPrintables",id);
export function publicPageRedirect(pathname,search){
 const destination=legacy.get(pathname);
 const params=new URLSearchParams(search);
 if(!destination&&(!byPath.has(pathname)||!params.has("area")&&!params.has("screen")))return null;
 params.delete("area");params.delete("screen");
 const query=params.toString();
 return (destination??pathname)+(query?"?"+query:"");
}
