"use client";
/**
 * The usual document templates of a new hospital, above the list of templates: what they are, and one button. One person prepares them all; another
 * person (the hospital director, in "Approvals", or anyone with the right, here) approves and publishes them all. The service holds the list, decides
 * who may press what, and never makes a template twice. Nothing is shown once every template is in use.
 */
import {useEffect,useRef,useState} from "react";
import {OperationsError,call} from "../../../lib/facility-configuration/api";
import {serverMessage} from "../../../lib/clinical/server-message";
import {uuidV4} from "../../../lib/uuid";
import {Btn,Card} from "./ui";

type Two={en:string;fr:string};
type State="MISSING"|"WAITING"|"PUBLISHED"|"WITHDRAWN";
type Usual={templates:{code:string;title:Two;about:Two;state:State;changed:boolean}[];keep:{months:number;state:State};canPrepare:boolean;canPublish:boolean;/** The hospital lets one person do both. */onePerson?:boolean};
const WORD:Record<State,Two>={MISSING:{en:"Not prepared",fr:"Non préparé"},WAITING:{en:"Waiting for approval",fr:"En attente d’approbation"},PUBLISHED:{en:"In use",fr:"En service"},WITHDRAWN:{en:"Withdrawn",fr:"Retiré"}};

export function UsualTemplates({lang,onDone}:{lang:"en"|"fr";onDone:()=>void}){
 const fr=lang==="fr";
 const [data,setData]=useState<Usual|null>(null),[busy,setBusy]=useState(false),[said,setSaid]=useState<{ok:boolean;text:string}|null>(null);
 // The same id is sent again after a lost answer, so a second press never makes a second set.
 const command=useRef("");
 useEffect(()=>{let live=true;void call<Usual>("M31/usual-templates").then(d=>{if(live)setData(d);}).catch(()=>{/* the list below says when the service cannot be read */});return()=>{live=false;};},[]);
 const press=async(step:"prepare"|"publish")=>{
  if(busy)return;
  setBusy(true);setSaid(null);command.current||=uuidV4();
  try{
   setData(await call<Usual>("M31/usual-templates/"+step,{method:"POST",body:{commandId:command.current}}));command.current="";
   setSaid({ok:true,text:step==="prepare"?(fr?"Préparés. Le directeur les approuve dans « Approbations ».":"Prepared. The hospital director approves them in Approvals."):(fr?"Publiés. Les documents peuvent être rédigés.":"Published. Documents can be written now.")});
   onDone();
  }catch(e){
   const status=e instanceof OperationsError?e.status:0;
   if(status>=400&&status<500)command.current="";
   setSaid({ok:false,text:serverMessage(e instanceof Error?e.message:"",lang)});
  }finally{setBusy(false);}
 };
 if(!data)return null;
 const all=[...data.templates.map(x=>x.state),data.keep.state];
 if(!all.some(s=>s==="MISSING"||s==="WAITING")&&!said)return null;
 const years=data.keep.months%12?data.keep.months+(fr?" mois":" months"):data.keep.months/12+(fr?" ans":" years");
 return <Card title={fr?"Modèles usuels":"Usual templates"} extra={data.canPrepare?<Btn primary icon="file-text" disabled={busy} label={fr?"Préparer les modèles usuels":"Prepare the usual templates"} onClick={()=>void press("prepare")}/>
   :data.canPublish?<Btn primary icon="check" disabled={busy} label={fr?"Approuver et publier":"Approve and publish"} onClick={()=>void press("publish")}/>:undefined}>
  <p className="fnote">{data.onePerson?(fr?"Une personne les prépare et peut les approuver elle-même. Documents conservés "+years+".":"One person prepares them and may approve them. Documents are kept for "+years+"."):fr?"Une personne les prépare, une autre les approuve : les documents peuvent alors être rédigés. Documents conservés "+years+".":"One person prepares them, another approves them: documents can then be written. Documents are kept for "+years+"."}</p>
  <ul>{data.templates.map(x=><li key={x.code}><b>{x.title[lang]}</b> · {x.about[lang]} <span>({x.changed?(fr?"modifié : à approuver dans la liste":"changed: approve it in the list"):WORD[x.state][lang]})</span></li>)}</ul>
  <p role={said&&!said.ok?"alert":"status"} aria-live="polite">{said?.text??""}</p>
 </Card>;
}
