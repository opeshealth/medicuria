"use client";
import {serverMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {Check,Send} from "lucide-react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {Field,FormSection} from "../dashboards/kit";
import {useStaffNames} from "../notes/use-staff-names";
import type {NotificationApi} from "./NotificationWorkbench";
export type RoleRoute={roleKey:string;version:number;resourceIds:string[];escalationRef:string;status:string;proposedBy:string|null;approvedBy:string|null};
export type RoleRouteBody={roleKey:string;resourceIds:string[];escalationRef:string;reason:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ROLE=/^[A-Z][A-Z0-9_]{2,63}$/;
/** Same checks as the server (NotificationDeliveryService.proposeRoleRoute); the server stays the authority. */
export function checkRoleRoute(role:string,resources:string,escalation:string,reason:string):RoleRouteBody|null{
 const roleKey=role.trim().toUpperCase(),ids=resources.split(/[\s,]+/).map(x=>x.trim().toLowerCase()).filter(Boolean),esc=escalation.trim(),why=reason.trim();
 if(!ROLE.test(roleKey)||ids.length<1||ids.length>32||ids.some(x=>!UUID.test(x))||new Set(ids).size!==ids.length)return null;
 const escOk=(esc.startsWith("staff:")&&UUID.test(esc.slice(6)))||(esc.startsWith("role:")&&ROLE.test(esc.slice(5)));
 if(!escOk||esc==="role:"+roleKey||why.length<5||why.length>300)return null;
 return {roleKey,resourceIds:ids,escalationRef:esc,reason:why};
}
const text={
 en:{heading:"Role routes",note:"A role route says which scheduled resources form a role, and who is asked when nobody of the role is on duty. One person proposes a route; a different person activates it. A message to a role without an active route is held and its escalation recorded.",
  role:"Role key (for example M06_ON_DUTY_TEAM)",resources:"Scheduling resource ids, separated by commas",escalation:"Escalation (staff:<id> or role:<KEY>)",reason:"Reason (5 to 300 characters)",propose:"Propose route",
  list:"Routes of this hospital",none:"No role route is recorded: no role can be addressed.",colRole:"Role",colVersion:"Version",colStatus:"Status",colResources:"Resources",colEscalation:"Escalation",colBy:"Proposed by / activated by",activate:"Activate",
  proposed:"Route proposed as version ",activated:"The route is active.",refused:"Action refused: ",invalid:"Check the role key, the resource ids, the escalation and the reason.",twoPeople:"A different person must activate a route you proposed.",unavailable:"Role routes are not available.",
  noName:"Name not available",resCount:(n:number)=>n===1?"1 scheduled resource":n+" scheduled resources",escRole:"Role: ",escStaff:"Staff member: ",
  status:{PROPOSED:"Proposed",ACTIVE:"Active",SUPERSEDED:"Superseded"} as Record<string,string>},
 fr:{heading:"Routes de rôle",note:"Une route de rôle indique quelles ressources planifiées forment un rôle, et qui est sollicité quand personne du rôle n'est de service. Une personne propose une route ; une autre personne l'active. Un message vers un rôle sans route active est retenu et son escalade enregistrée.",
  role:"Clé du rôle (par exemple M06_ON_DUTY_TEAM)",resources:"Identifiants des ressources de planification, séparés par des virgules",escalation:"Escalade (staff:<id> ou role:<CLÉ>)",reason:"Motif (5 à 300 caractères)",propose:"Proposer la route",
  list:"Routes de cet hôpital",none:"Aucune route de rôle n'est enregistrée : aucun rôle ne peut être adressé.",colRole:"Rôle",colVersion:"Version",colStatus:"État",colResources:"Ressources",colEscalation:"Escalade",colBy:"Proposée par / activée par",activate:"Activer",
  proposed:"Route proposée en version ",activated:"La route est active.",refused:"Action refusée : ",invalid:"Vérifiez la clé du rôle, les ressources, l'escalade et le motif.",twoPeople:"Une autre personne doit activer une route que vous avez proposée.",unavailable:"Les routes de rôle ne sont pas disponibles.",
  noName:"Nom non disponible",resCount:(n:number)=>n===1?"1 ressource planifiée":n+" ressources planifiées",escRole:"Rôle : ",escStaff:"Membre du personnel : ",
  status:{PROPOSED:"Proposée",ACTIVE:"Active",SUPERSEDED:"Remplacée"} as Record<string,string>}
} as const;
/** Display only: a role key such as M06_ON_DUTY_TEAM reads "On duty team (M06)". */
export function roleWords(key:string):string{
 const m=/^(M\d{2})_(.+)$/.exec(key),words=(m?m[2]:key).toLowerCase().replaceAll("_"," ");
 return words.charAt(0).toUpperCase()+words.slice(1)+(m?" ("+m[1]+")":"");
}
/** M37-S03: propose, review and activate role routes (two-person rule enforced by the server). */
export function RoleRoutes({api,lang}:{api:NotificationApi;lang:"en"|"fr"}){
 const t=text[lang],[routes,setRoutes]=useState<RoleRoute[]|null|"error">(null),[f,setF]=useState({role:"",resources:"",escalation:"",reason:""}),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<RoleRoute[]>("GET","connectors/M37/role-routes");setRoutes(r.ok?r.data:"error");},[api]);
 useEffect(()=>{void load();},[load]);
 // People are shown by name; when the staff list cannot be read, or the person is not in it, the screen says so in words.
 const staff=useStaffNames();
 const nameOf=(id:string)=>staff.people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase())?.displayName??t.noName;
 const person=(id:string|null)=>id?nameOf(id):"—";
 const esc=(r:string)=>r.startsWith("role:")?t.escRole+roleWords(r.slice(5)):r.startsWith("staff:")?t.escStaff+nameOf(r.slice(6)):r;
 const refusal=(e:string)=>e==="maker_checker_required"?t.twoPeople:t.refused+serverMessage(e,lang);
 const propose=async()=>{const body=checkRoleRoute(f.role,f.resources,f.escalation,f.reason);if(!body){setNotice(t.invalid);return;}
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api<{version:number}>("POST","connectors/M37/role-routes",body);setNotice(r.ok?t.proposed+r.data.version:refusal(r.error));if(r.ok){setF({role:"",resources:"",escalation:"",reason:""});await load();}}finally{setBusy(false);}};
 const activate=async(x:RoleRoute)=>{if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("POST","connectors/M37/role-routes/activate",{roleKey:x.roleKey,version:x.version});setNotice(r.ok?t.activated:refusal(r.error));if(r.ok)await load();}finally{setBusy(false);}};
 const field=(k:keyof typeof f,label:string,max:number)=><Field label={label} lang={lang} required wide={k==="resources"}><input id={"rr-"+k} value={f[k]} maxLength={max} spellCheck={false} autoComplete="off" onChange={e=>setF(s=>({...s,[k]:e.target.value}))}/></Field>;
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  <div className="form-stack"><FormSection legend={t.propose} columns={2}>{field("role",t.role,64)}{field("resources",t.resources,1400)}{field("escalation",t.escalation,80)}{field("reason",t.reason,300)}</FormSection></div>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void propose()}><Send className="icon-md" aria-hidden="true"/>{t.propose}</button></div>
  <h3>{t.list}</h3>
  {routes==="error"&&<p className={styles.muted}>{t.unavailable}</p>}
  {Array.isArray(routes)&&routes.length===0&&<p className={styles.muted}>{t.none}</p>}
  {Array.isArray(routes)&&routes.length>0&&<div className={v24.scroll}><table><thead><tr><th scope="col">{t.colRole}</th><th scope="col">{t.colVersion}</th><th scope="col">{t.colStatus}</th><th scope="col">{t.colResources}</th><th scope="col">{t.colEscalation}</th><th scope="col">{t.colBy}</th><th scope="col"><span className={styles.muted}>{t.activate}</span></th></tr></thead>
   <tbody>{routes.map(x=><tr key={x.roleKey+"/"+x.version}><td>{roleWords(x.roleKey)}</td><td>{x.version}</td><td>{t.status[x.status]??x.status}</td><td>{t.resCount(x.resourceIds.length)}</td><td>{esc(x.escalationRef)}</td><td>{person(x.proposedBy)} / {person(x.approvedBy)}</td>
    <td>{x.status==="PROPOSED"&&<button type="button" className={v24.primary} disabled={busy} onClick={()=>void activate(x)}><Check className="icon-md" aria-hidden="true"/>{t.activate}</button>}</td></tr>)}</tbody></table></div>}
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
