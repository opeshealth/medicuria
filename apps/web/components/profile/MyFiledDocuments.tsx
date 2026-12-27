"use client";
/** "My documents" of the profile: the contracts, letters, licences, training and reviews Human Resources keeps about the signed-in person
 *  (GET /me/documents, read only; the service records every read, so it is asked only when the tab is opened). */
import {FileText} from "lucide-react";
import {useEffect,useState} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import type {Column} from "../dashboards/kit";
import {call} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {OWN_LETTERS} from "../../lib/hr/own-requests";
import {day,label,LoadFailure} from "./profile-ui";
import type {Lang} from "./profile-ui";

type Filed={id:string;category:string;source:string;title:string|null;dated:string|null;status:string};
const copy={
 en:{title:"My documents",note:"What Human Resources keeps about you. To get a letter, use My requests.",loading:"Loading your documents…",none:"Human Resources has filed no document about you yet.",
  unlinked:"Your account is not linked to a staff record yet.",name:"Document",kind:"Kind",date:"Date",state:"State",
  kinds:{CONTRACT:"Contract",PAY:"Pay",AGREEMENT:"Agreement",LICENCE:"Licence or qualification",TRAINING:"Training",REVIEW:"Review",OTHER:"Other"} as Record<string,string>},
 fr:{title:"Mes documents",note:"Ce que les Ressources humaines conservent à votre sujet. Pour obtenir une attestation, utilisez Mes demandes.",loading:"Chargement de vos documents…",none:"Les Ressources humaines n’ont encore classé aucun document à votre sujet.",
  unlinked:"Votre compte n’est pas encore associé à un dossier du personnel.",name:"Document",kind:"Type",date:"Date",state:"État",
  kinds:{CONTRACT:"Contrat",PAY:"Paie",AGREEMENT:"Accord",LICENCE:"Autorisation ou diplôme",TRAINING:"Formation",REVIEW:"Évaluation",OTHER:"Autre"} as Record<string,string>}
};

export function MyFiledDocuments({lang}:{lang:Lang}){
 const t=copy[lang];
 const [state,setState]=useState<Result<{linked?:boolean;items?:Filed[]}>|null>(null),[tick,setTick]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  void call<{linked?:boolean;items?:Filed[]}>("GET","me/documents",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setState(r);});
  return()=>c.abort();
 },[tick]);
 const items=state?.ok?state.data.items??[]:[];
 const kind=(x:Filed)=>t.kinds[x.category]??t.kinds.OTHER;
 // A letter is filed under its short code; its words are the ones of the request.
 const name=(x:Filed)=>x.source==="letters"&&OWN_LETTERS[x.title??""]?.[lang==="fr"?1:0]||x.title||kind(x);
 const columns:Column<Filed>[]=[
  {key:"name",label:t.name,render:name},{key:"kind",label:t.kind,render:kind},{key:"date",label:t.date,render:x=>day(x.dated)},
  {key:"state",label:t.state,render:x=><Badge>{label(x.status,lang)}</Badge>}];
 return <Panel title={t.title} icon={FileText} description={t.note}>
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={()=>{setState(null);setTick(n=>n+1);}}/>}
  {state?.ok&&(state.data.linked===false?<StateMessage kind="unavailable" message={t.unlinked}/>:items.length?<WorklistTable caption={t.title} columns={columns} rows={items} rowKey={x=>x.source+x.id}/>:<StateMessage kind="empty" message={t.none}/>)}
 </Panel>;
}
