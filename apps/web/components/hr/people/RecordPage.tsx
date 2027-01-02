"use client";
/** One record of a drawn list (9-hr.html, recordPage): next action, details, the employee, history, attachments and tools, and its documents. */
import {MessageSquarePlus,Paperclip,Printer} from "lucide-react";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useRef,useState} from "react";
import {newKey} from "../../../lib/hr/client";
import type {Action,Collection,DocSpec,Field} from "../../../lib/hr/people/catalogue";
import {areaOf,col,offersFor,pick,statusOf,isWaitingAction} from "../../../lib/hr/people/model";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {isConnected,loadRecord,type Row} from "../../../lib/hr/people/source";
import {DwCard,DwEmpty,DwHead,DwKv,DwTable,DwWho} from "../dw/Dw";
import {Btn,Crumb,NotConnected,Pill,Row as Line} from "./blocks";
import {DepartmentRoleDialog} from "./DepartmentRole";
import {refusalWords} from "./DepartmentRoleFields";
import styles from "./people.module.css";
import {actionSpec,attachSpec,noteSpec} from "./forms";
import {M24} from "../ui";
import {usePeople} from "./Frame";
import {Entries} from "./entries";
import {icon} from "./icons";
import {OvertimePayers} from "./OvertimePayers";
import {cellValue,useOrg,useRows} from "./lists";

/** The plain answers to a request. */
const ONE_PRESS=new Set(["approve","reject","head","hr","verify"]);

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
 const specOf=(a:Action,r:Row)=>actionSpec(c,a,r,env,()=>{data.reload();if(c.key==="applications"&&a.k==="hire")setHired(true);});
 /** An approval or a refusal that asks nothing but a note is taken here, under the eyes of the whole record. Every other step (a date, an amount,
  *  a suspension, the end of a contract) keeps its own form. */
 const onePress=(a:Action)=>!!row&&ONE_PRESS.has(a.k)&&!!a.decide&&(spec=>!!spec.run&&spec.fields.every(f=>f.k==="note"))(specOf(a,row));
 /** The box is shown only where the service keeps the words. */
 const asks=!!row&&offers.some(a=>onePress(a)&&specOf(a,row).fields.length>0);
 const [words,setWords]=useState(""),[problem,setProblem]=useState(""),[busy,setBusy]=useState(false);
 const noteBox=useRef<HTMLTextAreaElement>(null),keys=useRef(new Map<string,string>());
 useEffect(()=>{setWords("");setProblem("");},[id]);
 const decide=async(a:Action)=>{
  if(!row||busy)return;
  const spec=specOf(a,row),note=words.trim();
  if(spec.fields.length&&a.note&&!note){setProblem(t("Write the reason first.","Écrivez d’abord le motif."));noteBox.current?.focus();return;}
  // The same answer sent again after a lost reply is the same command.
  const which=JSON.stringify([row.id,row.version,a.k,note]),key=keys.current.get(which)??newKey();keys.current.set(which,key);
  setBusy(true);setProblem("");
  const r=await spec.run!({note},key);
  setBusy(false);
  if(!r.ok){setProblem(r.code==="local"&&r.details[0]?r.details[0]:refusalWords(lang,r));return;}
  setWords("");p.say(pick(a.l,lang)+t(": saved"," : enregistré"));spec.onDone?.();
 };
 const visible=(f:Field)=>!f.secret||role==="health"||role==="officer"||role==="manager"||role==="self";
 const reload=data.reload;
 // A note and a file name are register entries: the service takes them only from who keeps the staff records.
 const writes=p.caps.can(M24.staffManage)!==false;
 const [tick,setTick]=useState(0);const bump=()=>setTick(n=>n+1);
 const docs=c.docs.filter(d=>!row||d.states.includes(row.status));
 const heading=row?.staffName??row?.ref??pick(c.one,lang);
 return <>
  <Crumb>{area&&<><a className="lnk" href={HR_PATH.area(area.id)}>{pick(area.title,lang)}</a> / </>}<a className="lnk" href={HR_PATH.list(c.key)}>{pick(c.title,lang)}</a> / {row?.ref??id}</Crumb>
  <DwHead title={heading} sub={`${pick(c.one,lang)} ${row?.ref??""}`.trim()} icon={icon(c.icon)}
   acts={<>{docs.slice(0,1).map(d=><Btn key={d.code} label={t("Preview and print","Aperçu et impression")} icon={Printer} disabled={!row} title={t("Open a connected record to preview its document.","Ouvrez une fiche connectée pour prévisualiser son document.")}
    onClick={()=>row&&p.openPreview({name:pick(d.name,lang),no:row.ref,title:pick(d.title,lang),body:docBody(c,d,row,lang,org)})}/>)}
    {st&&<Pill tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>}</>}/>
  {!connected&&<NotConnected c={c} what={t("This record cannot be read or changed from here.","Cette fiche ne peut être ni lue ni modifiée d’ici.")}/>}
  {connected&&data.phase==="loading"&&<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>}
  {connected&&data.phase==="ready"&&!row&&!looking&&<DwEmpty>{t("This record was not found among the ones the service returned.","Cette fiche n’est pas parmi celles renvoyées par le service.")}</DwEmpty>}
  <div className="home2">
   <div>
    <DwCard title={t("Next action","Action suivante")}>
     {asks&&<div className="cx-form"><label><span>{t("Note, or the reason if you refuse","Note, ou motif en cas de refus")}</span>
      <textarea ref={noteBox} rows={2} maxLength={300} value={words} disabled={busy} onChange={e=>{setWords(e.target.value);setProblem("");}}/></label>
      {problem&&<p className={styles.err} role="alert">{problem}</p>}</div>}
     <Line>{row?(offers.length?offers.map(a=><Btn key={a.k} kind={a.primary?"p":"s"} label={pick(a.l,lang)} icon={icon(a.danger?"X":a.decide?"Check":"ArrowRight")}
       disabled={busy} onClick={()=>onePress(a)?void decide(a):p.openForm(specOf(a,row))}/>):<p className="fnote">{t("Nothing for you to do on this record.","Aucune action pour vous sur cette fiche.")}</p>)
      :c.actions.filter(a=>a.roles.includes(role)&&isWaitingAction(a)).map(a=><Btn key={a.k} label={pick(a.l,lang)} icon={icon(a.decide?"Check":"ArrowRight")} disabled title={t("Not connected: no record is open.","Non connecté : aucune fiche n’est ouverte.")}/>)}</Line>
     {c.key==="overtime"&&row?.status==="WORKED"&&<OvertimePayers id={row.id} lang={lang==="fr"?"fr":"en"}/>}
    </DwCard>
    <DwCard title={t("Details","Détails")}>
     {/* the person stands in the Employee card beside this one */}
     <DwKv rows={c.fields.filter(f=>visible(f)&&!(f.k==="staff"&&!!row)).map(f=>[pick(f.l,lang),row?cellValue(f,row.f[f.k],lang,org):"—"] as [string,string])}/>
    </DwCard>
   </div>
   <div>
    {(row?.staffName||hasStaffField(c))&&<DwCard title={t("Employee","Employé")}>{row?.staffName?<DwWho name={row.staffName} sub={row.staffNo} onOpen={row.staffId?()=>router.push(HR_PATH.file(row.staffId!)):undefined}/>:<p className="fnote">—</p>}</DwCard>}
    <DwCard title={t("History","Historique")} extra={writes&&<Btn label={t("Add note","Ajouter une note")} icon={MessageSquarePlus} onClick={()=>p.openForm(noteSpec(env,row?.ref??c.key,row?.staffId,bump))}/>}>
     <Entries kinds={["note","attachment"]} on={row?.ref??c.key} tick={tick} labels={{note:t("Note","Note"),attachment:t("Attached file","Fichier joint")}}/>
    </DwCard>
   </div>
  </div>
  {/* An accepted candidate needs a staff file: the same form as the staff register, with the name filled in. */}
  {hired&&row&&<DepartmentRoleDialog candidate={row.f.name} onClose={()=>setHired(false)} onSaved={reload}/>}
  <DwCard title={t("Attachments and tools","Pièces jointes et outils")}>
   {writes&&<Line>
    <Btn label={t("Note the file’s name","Noter le nom du fichier")} icon={Paperclip} onClick={()=>p.openForm(attachSpec(env,row?.ref??c.key,row?.staffId,bump))}/>
   </Line>}
   <NotConnected reason={t("Attached files are not stored by the HR service yet.","Les fichiers joints ne sont pas encore stockés par le service RH.")}/>
  </DwCard>
  {row&&data.rows.length>0&&<DwCard title={t("Other records of this list","Autres fiches de cette liste")}><DwTable cols={[t("Reference","Référence"),t("Status","Statut")]} keys={data.rows.slice(0,5).map(r=>r.id)}
   rows={data.rows.slice(0,5).map(r=>[<a key="a" className="lnk" href={HR_PATH.record(c.key,r.id)}>{r.ref}</a>,statusOf(c,r.status).l[lang==="fr"?1:0]])}/></DwCard>}
 </>;
}
const hasStaffField=(c:Collection)=>c.fields.some(f=>f.k==="staff");
