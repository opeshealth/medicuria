"use client";
/** Drawing 20 "My profile": patients' requests to the hospital (identity, contacts, emergency contact, insurance, end of a proxy's
 * own access). Staff apply the change where the hospital keeps it, then mark it done; or refuse with a reason. The requester never
 * decides. Reads GET /profile-requests and writes POST /profile-requests/{id}/decide. */
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,Check} from "lucide-react";
import {call} from "../../lib/patient-portal/client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {Steps} from "../ui/Steps";
import {Badge,Button,Panel,StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";

type Row={id:string;subject_ref:string;field_code:string;new_text:string;reason:string|null;status:string;version:number;created_at:string};
const W={
 en:{title:"Profile changes asked by patients",none:"No request waits.",patient:"Patient",noName:"Name not available",what:"Request",value:"New value",why:"Reason",state:"State",
  done:"Mark done",refuse:"Refuse",reason:"Reason (needed to refuse)",note:"Apply the change where the hospital keeps it (registration, billing), then mark it done."},
 fr:{title:"Modifications de profil demandées par les patients",none:"Aucune demande en attente.",patient:"Patient",noName:"Nom non disponible",what:"Demande",value:"Nouvelle valeur",why:"Motif",state:"État",
  done:"Marquer fait",refuse:"Refuser",reason:"Motif (obligatoire pour refuser)",note:"Faites la modification là où l’hôpital la garde (accueil, facturation), puis marquez-la faite."}
};
/** Changes patients asked for in their own profile, accepted or declined with a reason. */
export function ProfileRequestsPanel({lang}:{lang:"en"|"fr"}){
 const t=W[lang];
 const [rows,setRows]=useState<Row[]|null>(null);const [err,setErr]=useState("");const [busy,setBusy]=useState(false);
 const [reason,setReason]=useState<Record<string,string>>({});
 const keys=useRef<Record<string,string>>({});
 const load=useCallback(async()=>{const r=await call<Row[]>("GET","profile-requests",{query:{limit:100}});
  if(r.ok)setRows(r.data);else{setRows([]);setErr(serverMessage(r.code,lang));}},[lang]);
 useEffect(()=>{void load();},[load]);
 const decide=async(row:Row,accept:boolean)=>{
  if(busy)return;setBusy(true);setErr("");const k=row.id+accept;
  const r=await call("POST","profile-requests/"+row.id+"/decide",{body:{expectedVersion:row.version,accept,reason:accept?null:(reason[row.id]||"").trim()},key:(keys.current[k]??=crypto.randomUUID())});
  if(!r.ok){if(r.status!==0)delete keys.current[k];setErr(serverMessage(r.code,lang));}else delete keys.current[k];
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
   <thead><tr><th scope="col">{t.patient}</th><th scope="col">{t.what}</th><th scope="col">{t.value}</th><th scope="col">{t.why}</th><th scope="col">{t.state}</th><th scope="col"><span className="visually-hidden">{t.done}</span></th></tr></thead>
   <tbody>{pending.map(r=><tr key={r.id}>
    <td data-primary>{name(r.subject_ref)}</td><td>{stateLabel(r.field_code,lang)}</td><td>{r.new_text}</td><td>{r.reason||"—"}</td><td><Badge tone="warning">{stateLabel(r.status,lang)}</Badge></td>
    <td data-action><Steps of="M18">
     <Button icon={Check} disabled={busy||!who[r.subject_ref]?.name} onClick={()=>void decide(r,true)}>{t.done}</Button>
     <input aria-label={t.reason} placeholder={t.reason} value={reason[r.id]||""} onChange={e=>setReason(x=>({...x,[r.id]:e.target.value}))}/>
     <Button icon={Ban} disabled={busy||(reason[r.id]||"").trim().length<3} onClick={()=>void decide(r,false)}>{t.refuse}</Button>
    </Steps></td></tr>)}</tbody></table>}
 </Panel>;
}
