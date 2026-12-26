"use client";
/** Drawing 20 "Family access": requests a patient made from the portal. Staff accept after checking the evidence, or refuse
 * with a reason; the requester never decides. Accepting records the decision only: the access itself is then made in the
 * two-person grant form on this page. Reads GET /proxy-requests and writes POST /proxy-requests/{id}/decide. */
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,ShieldCheck} from "lucide-react";
import {call} from "../../lib/patient-portal/client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {Steps} from "../ui/Steps";
import {rightWord} from "../../lib/patient-portal/words";
import {Badge,Button,Panel,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Row={id:string;subject_ref:string;person_name:string;relationship_code:string;evidence_text:string;scopes:string[];until_date:string;status:string;version:number};
const W={
 en:{title:"Family access requested by patients",none:"No request waits.",patient:"Patient",noName:"Name not available",person:"Person",rel:"Relationship",evidence:"Evidence",see:"May see",until:"Until",state:"State",
  accept:"Approve after checking",refuse:"Refuse",checked:"I have checked this",reason:"Reason (needed to refuse)",note:"After approval, create the access below: one person checks the evidence and a different one activates it."},
 fr:{title:"Accès des proches demandés par les patients",none:"Aucune demande en attente.",patient:"Patient",noName:"Nom non disponible",person:"Proche",rel:"Lien",evidence:"Justificatif",see:"Peut voir",until:"Jusqu’au",state:"État",
  accept:"Approuver",refuse:"Refuser",checked:"J’ai vérifié",reason:"Motif (obligatoire pour refuser)",note:"Après approbation, créez l’accès ci-dessous : une personne vérifie le justificatif, une autre l’active."}
};
/** Requests to act for a patient, accepted or declined with a reason. */
export function ProxyRequestsPanel({lang}:{lang:"en"|"fr"}){
 const t=W[lang];
 const [rows,setRows]=useState<Row[]|null>(null);const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
 const [checked,setChecked]=useState<Record<string,boolean>>({});const [reason,setReason]=useState<Record<string,string>>({});
 // One key per row and decision, kept until the service answers, so a retry after a lost reply makes no duplicate.
 const keys=useRef<Record<string,string>>({});
 const load=useCallback(async()=>{const r=await call<Row[]>("GET","proxy-requests",{query:{limit:100}});
  if(r.ok)setRows(r.data);else{setRows([]);setErr(serverMessage(r.code,lang));}},[lang]);
 useEffect(()=>{void load();},[load]);
 const decide=async(row:Row,accept:boolean)=>{
  if(busy)return;setBusy(true);setErr("");
  const r=await call("POST","proxy-requests/"+row.id+"/decide",{body:{expectedVersion:row.version,accept,reason:accept?null:(reason[row.id]||"").trim()},key:(keys.current[row.id+accept]??=crypto.randomUUID())});
  if(!r.ok){if(r.status!==0)delete keys.current[row.id+accept];setErr(serverMessage(r.code,lang));}else delete keys.current[row.id+accept];
  setBusy(false);void load();
 };
 const pending=(rows||[]).filter(r=>r.status==="PENDING");
 const who=usePatientIdentities(pending.map(r=>r.subject_ref));
 // The decision changes somebody's record or lets a relative in: it waits until the patient's name is read.
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 return <Panel title={t.title}>
  <p>{t.note}</p>
  {err&&<StateMessage kind="error" message={err}/>}
  {rows&&pending.length===0&&<p>{t.none}</p>}
  {pending.length>0&&<table className="list-rows" aria-label={t.title}>
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.person}</th><th scope="col">{t.rel}</th><th scope="col">{t.evidence}</th><th scope="col">{t.see}</th><th scope="col">{t.until}</th><th scope="col">{t.state}</th><th scope="col"><span className="visually-hidden">{t.accept}</span></th></tr></thead>
   <tbody>{pending.map(r=><tr key={r.id}>
    <td data-primary>{name(r.subject_ref)}</td><td>{r.person_name}</td><td>{stateLabel(r.relationship_code,lang)}</td><td>{r.evidence_text}</td>
    <td>{r.scopes.map(s=>rightWord(s,lang)).join(", ")}</td><td data-time>{r.until_date}</td><td><Badge tone="warning">{stateLabel(r.status,lang)}</Badge></td>
    <td data-action><Steps of="M18">
     <label><input type="checkbox" checked={!!checked[r.id]} onChange={e=>setChecked(c=>({...c,[r.id]:e.target.checked}))}/> {t.checked}</label>
     <Button icon={ShieldCheck} disabled={busy||!who[r.subject_ref]?.name||!checked[r.id]} onClick={()=>void decide(r,true)}>{t.accept}</Button>
     <input aria-label={t.reason} placeholder={t.reason} value={reason[r.id]||""} onChange={e=>setReason(x=>({...x,[r.id]:e.target.value}))}/>
     <Button icon={Ban} disabled={busy||(reason[r.id]||"").trim().length<3} onClick={()=>void decide(r,false)}>{t.refuse}</Button>
    </Steps></td></tr>)}</tbody></table>}
 </Panel>;
}
