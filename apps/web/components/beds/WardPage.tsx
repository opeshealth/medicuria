"use client";
import Link from "next/link";
import {ArrowLeft,BedDouble} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {wardsForSlug} from "../../lib/beds/ward-slug.mjs";
import {StateMessage} from "../dashboards/kit";
import {BedBoard} from "./BedBoard";
import {WardShell} from "../wards-maternity/WardShell";
import {Head} from "../drawn-work/DrawnWork";

type WardRow={wardId:string;ward:string;name:string};
type Phase={phase:"loading"}|{phase:"denied"}|{phase:"failed"}|{phase:"ready";wards:WardRow[]};
const T={
 en:{title:"Ward",loading:"Loading the ward…",denied:"Your role cannot view this ward.",failed:"The ward could not be loaded.",notFound:"No ward has this address. Choose a ward on the bed board.",
  several:"Several wards share this address. Choose one:",back:"Bed board"},
 fr:{title:"Service",loading:"Chargement du service…",denied:"Votre rôle ne permet pas de consulter ce service.",failed:"Le service n'a pas pu être chargé.",notFound:"Aucun service ne correspond à cette adresse. Choisissez un service sur le tableau des lits.",
  several:"Plusieurs services partagent cette adresse. Choisissez :",back:"Tableau des lits"},
};
/** One ward, addressed by its code (/workforce/wards/w-07): every bed with its state, from the bed board of that ward. */
export function WardPage({slug}:{slug:string}){
 const [lang]=useShellLanguage();const t=T[lang==="fr"?"fr":"en"];
 const [state,setState]=useState<Phase>({phase:"loading"});
 const load=useCallback(async()=>{
  const r=await bff<{wards?:WardRow[]}>("beds","GET","occupancy");
  if(!r.ok){setState(r.status===401||r.status===403?{phase:"denied"}:{phase:"failed"});return;}
  setState({phase:"ready",wards:Array.isArray(r.data.wards)?r.data.wards:[]});
 },[]);
 useEffect(()=>{void load();},[load]);
 const back=<Link href={screenPath("M04-S04")} className="button-secondary b"><ArrowLeft aria-hidden="true"/>{t.back}</Link>;
 if(state.phase==="ready"){
  const found=wardsForSlug(state.wards,slug);
  if(found.length===1)return <BedBoard screen="M04-S04" fixedWard={found[0].wardId}/>;
  return <WardShell><Head variant="stock" icon={BedDouble} title={t.title}/>
   {found.length===0?<StateMessage kind="empty" lang={lang} message={t.notFound} action={back}/>:
    <><p>{t.several}</p><ul className="cx-row">{found.map(w=><li key={w.wardId}><Link href={screenPath("M04-S04")+"?ward="+w.wardId} className="button-secondary b"><BedDouble aria-hidden="true"/>{w.name||w.ward}</Link></li>)}</ul></>}
  </WardShell>;
 }
 return <WardShell><Head variant="stock" icon={BedDouble} title={t.title}/>
  {state.phase==="loading"&&<StateMessage kind="loading" lang={lang} message={t.loading}/>}
  {state.phase==="denied"&&<StateMessage kind="denied" lang={lang} message={t.denied} action={back}/>}
  {state.phase==="failed"&&<StateMessage kind="unavailable" lang={lang} message={t.failed} onRetry={()=>{setState({phase:"loading"});void load();}}/>}
 </WardShell>;
}
