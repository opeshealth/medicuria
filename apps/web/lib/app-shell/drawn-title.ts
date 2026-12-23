import type {Metadata} from "next";
import {requestLanguage} from "./request-language";
import {resolvePage,type Area} from "../programmes/drawn/routes.ts";
import {pageOf,surPageOf,malPageOf,uhcPageOf,finPageOf} from "../programmes/pages";

/** Tab titles of the drawn registers: every staff page reads "Page · Medicuria", in the language of the request, with the name the page itself shows. */
type Words=readonly [string,string];
const COMMON:Record<string,Words>={home:["My work","Mon travail"],reports:["Reports","Rapports"],settings:["Settings","Paramètres"],notices:["Notifications","Notifications"],help:["Help","Aide"]};
const inWords=async(words:Words):Promise<Metadata>=>({title:words[(await requestLanguage())==="fr"?1:0]+" · Medicuria"});

/** Drawings 18 and 21: the address segment names the screen. An address the page itself refuses falls back to the area's name. */
export function registerTitle(spec:{screens:Record<string,{n:readonly [string,string]}>},slugs:Record<string,string>,area:Words,fixed?:string){
 return async(props:{params?:Promise<{screen?:string}>}={}):Promise<Metadata>=>{
  const slug=fixed??(await props.params)?.screen??"home",id=slugs[slug]??slug;
  return inWords(spec.screens[id]?.n??COMMON[id]??area);
 };
}
const OLD_PAGE:Record<Area,(slug:string)=>{en:string;fr:string}|undefined>={exchange:pageOf,surveillance:surPageOf,malaria:malPageOf,"universal-health-coverage":uhcPageOf,"health-financing":finPageOf};
/** Drawing 19: one page or record of a programme area. */
export function programmeTitle(area:Area){
 return async({params}:{params:Promise<{page:string}>}):Promise<Metadata>=>{
  const {page}=await params,found=resolvePage(area,page),old=OLD_PAGE[area](page);
  return inWords("screen" in found?found.screen.n:old?[old.en,old.fr]:["Health programmes","Programmes de santé"]);
 };
}
