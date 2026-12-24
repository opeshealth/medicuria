"use client";
/** One record of a drawn list (9-hr.html, recordPage): next action, details, the employee, history, attachments and tools, and its documents. */
import {MessageSquarePlus,Paperclip,Printer} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import type {Collection,DocSpec,Field} from "../../../lib/hr/people/catalogue";
import {areaOf,col,offersFor,pick,statusOf,isWaitingAction} from "../../../lib/hr/people/model";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {isConnected,loadRecord,type Row} from "../../../lib/hr/people/source";
import {DwCard,DwEmpty,DwHead,DwKv,DwTable,DwWho} from "../dw/Dw";
import {Btn,Crumb,NotConnected,Pill,Row as Line} from "./blocks";
import {DepartmentRoleDialog} from "./DepartmentRole";
import {actionSpec,attachSpec,noteSpec} from "./forms";
import {usePeople} from "./Frame";
import {Entries} from "./entries";
import {icon} from "./icons";
import {cellValue,useOrg,useRows} from "./lists";

export function RecordPage({listKey,id}:{listKey:string;id:string}){
 const c=col(listKey);
 const {t}=usePeople();
 if(!c)return <DwHead title={t("List not found","Liste introuvable")} icon={icon("Folder")}/>;
 return <Inner c={c} id={id}/>;
}

function docBody(c:Collection,d:DocSpec,r:Row,lang:"en"|"fr",org:ReturnType<typeof useOrg>){
 const fill=(s:string)=>s.replace(/\{(\w+)\}/g,(_,k:string)=>{const f=c.fields.find(x=>x.k===k);return f?cellValue(f,r.f[k],lang,org):"—";});
 return <>
  <table><tbody>
   {r.staffName&&<tr><th scope="row">{lang==="fr"?"Employé":"Employee"}</th><td>{r.staffName}{r.staffNo?` · ${r.staffNo}`:""}</td></tr>}
   {c.fields.filter(f=>f.col&&f.k!=="staff").map(f=><tr key={f.k}><th scope="row">{pick(f.l,lang)}</th><td>{cellValue(f,r.f[f.k],lang,org)}</td></tr>)}
   <tr><th scope="row">{lang==="fr"?"Statut":"Status"}</th><td>{statusOf(c,r.status).l[lang==="fr"?1:0]}</td></tr>
  </tbody></table>
  <p>{fill(lang==="fr"?d.fr:d.en)}</p>
 </>;
}

function Inner({c,id}:{c:Collection;id:string}){
 const p=usePeople();const {t,lang,role}=p;
 const router=useRouter();const org=useOrg();
 const data=useRows(c.key);
 const connected=isConnected(c.key);
 const [older,setOlder]=useState<Row|null>(null);const [hired,setHired]=useState(false);
 const row=data.rows.find(r=>r.id===id||r.ref===id)??(older?.id===id?older:undefined);
 // The list holds its newest rows only: an older record, or one opened from a notice, is read by itself.
 const missing=data.phase!=="loading"&&!data.rows.some(r=>r.id===id||r.ref===id);
 const [looking,setLooking]=useState(true);
 useEffect(()=>{if(!missing){return;}const a=new AbortController();setLooking(true);
  void loadRecord(c.key,id,a.signal).then(r=>{if(!a.signal.aborted){setOlder(r);setLooking(false);}});return()=>a.abort();},[missing,data.rows,c.key,id]);
 const area=areaOf(c.key);
 const env={lang,t,role,openForm:p.openForm,say:p.say};
 const offers=useMemo(()=>row?offersFor(c,row.status,role,role==="self"||!!row.own,row.may):[],[c,row,role]);
 const st=row?statusOf(c,row.status):null;
 const visible=(f:Field)=>!f.secret||role==="health"||role==="officer"||role==="manager"||role==="self";
 const reload=data.reload;
 const [tick,setTick]=useState(0);const bump=()=>setTick(n=>n+1);
 const docs=c.docs.filter(d=>!row||d.states.includes(row.status));
 const heading=row?.staffName??row?.ref??pick(c.one,lang);
 return <>
  <Crumb>{area&&<><a className="lnk" href={HR_PATH.area(area.id)}>{pick(area.title,lang)}</a> / </>}<a className="lnk" href={HR_PATH.list(c.key)}>{pick(c.title,lang)}</a> / {row?.ref??id}</Crumb>
  <DwHead title={heading} sub={`${pick(c.one,lang)} ${row?.ref??""}`.trim()} icon={icon(c.icon)}
   acts={<>{docs.slice(0,1).map(d=><Btn key={d.code} label={t("Preview and print","Aperçu et impression")} icon={Printer} disabled={!row} title={t("Open a connected record to preview its document.","Ouvrez une fiche connectée pour prévisualiser son document.")}
    onClick={()=>row&&p.openPreview({name:pick(d.name,lang),no:row.ref,title:pick(d.title,lang)[0],body:docBody(c,d,row,lang,org)})}/>)}
    {st&&<Pill tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>}</>}/>
  {!connected&&<NotConnected c={c} what={t("This record cannot be read or changed from here.","Cette fiche ne peut être ni lue ni modifiée d’ici.")}/>}
  {connected&&data.phase==="loading"&&<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>}
  {connected&&data.phase==="ready"&&!row&&!looking&&<DwEmpty>{t("This record was not found among the ones the service returned.","Cette fiche n’est pas parmi celles renvoyées par le service.")}</DwEmpty>}
  <div className="home2">
   <div>
    <DwCard title={t("Next action","Action suivante")}>
     <Line>{row?(offers.length?offers.map(a=><Btn key={a.k} kind={a.primary?"p":"s"} label={pick(a.l,lang)} icon={icon(a.danger?"X":a.decide?"Check":"ArrowRight")}
       onClick={()=>p.openForm(actionSpec(c,a,row,env,()=>{reload();if(c.key==="applications"&&a.k==="hire")setHired(true);}))}/>):<p className="fnote">{t("Nothing for you to do on this record.","Aucune action pour vous sur cette fiche.")}</p>)
      :c.actions.filter(a=>a.roles.includes(role)&&isWaitingAction(a)).map(a=><Btn key={a.k} label={pick(a.l,lang)} icon={icon(a.decide?"Check":"ArrowRight")} disabled title={t("Not connected: no record is open.","Non connecté : aucune fiche n’est ouverte.")}/>)}</Line>
    </DwCard>
    <DwCard title={t("Details","Détails")}>
     <DwKv rows={c.fields.filter(visible).map(f=>[pick(f.l,lang),row?cellValue(f,row.f[f.k],lang,org):"—"] as [string,string])}/>
    </DwCard>
   </div>
   <div>
    {(row?.staffName||hasStaffField(c))&&<DwCard title={t("Employee","Employé")}>{row?.staffName?<DwWho name={row.staffName} sub={row.staffNo} onOpen={row.staffId?()=>router.push(HR_PATH.file(row.staffId!)):undefined}/>:<p className="fnote">—</p>}</DwCard>}
    <DwCard title={t("History","Historique")} extra={<Btn label={t("Add note","Ajouter une note")} icon={MessageSquarePlus} onClick={()=>p.openForm(noteSpec(env,row?.ref??c.key,row?.staffId,bump))}/>}>
     <Entries kinds={["note","attachment"]} on={row?.ref??c.key} tick={tick} labels={{note:t("Note","Note"),attachment:t("Attached file","Fichier joint")}}/>
    </DwCard>
   </div>
  </div>
  {/* An accepted candidate needs a staff file: the same form as the staff register, with the name filled in. */}
  {hired&&row&&<DepartmentRoleDialog candidate={row.f.name} onClose={()=>setHired(false)} onSaved={reload}/>}
  <DwCard title={t("Attachments and tools","Pièces jointes et outils")}>
   <Line>
    <Btn label={t("Note the file’s name","Noter le nom du fichier")} icon={Paperclip} onClick={()=>p.openForm(attachSpec(env,row?.ref??c.key,row?.staffId,bump))}/>
   </Line>
   <NotConnected reason={t("Attached files are not stored by the HR service yet.","Les fichiers joints ne sont pas encore stockés par le service RH.")}/>
  </DwCard>
  {row&&data.rows.length>0&&<DwCard title={t("Other records of this list","Autres fiches de cette liste")}><DwTable cols={[t("Reference","Référence"),t("Status","Statut")]} keys={data.rows.slice(0,5).map(r=>r.id)}
   rows={data.rows.slice(0,5).map(r=>[<a key="a" className="lnk" href={HR_PATH.record(c.key,r.id)}>{r.ref}</a>,statusOf(c,r.status).l[lang==="fr"?1:0]])}/></DwCard>}
 </>;
}
const hasStaffField=(c:Collection)=>c.fields.some(f=>f.k==="staff");
