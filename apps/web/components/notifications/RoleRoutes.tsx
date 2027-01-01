"use client";
/** Delivery settings of M37: which job receives which kind of alert. A route is proposed here and checked again by the notification service. */
import {refusedMessage} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {Check,PencilLine,Send} from "lucide-react";
import styles from "../../app/workforce/referrals/referrals.module.css";
import v24 from "./notification-actions.module.css";
import {CheckField,CriticalAlert,CriticalAlerts,Field,FormSection} from "../dashboards/kit";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {api as scheduling,type Row} from "../../lib/scheduling/client";
import {resourceName} from "../scheduling/pickers";
import type {NotificationApi} from "./NotificationWorkbench";
export type RoleRoute={roleKey:string;version:number;resourceIds:string[];escalationRef:string;status:string;proposedBy:string|null;approvedBy:string|null;/** true: none of the people on an active list works here now; null: not known */namesNobody?:boolean|null};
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
 en:{heading:"Who receives messages sent to a role",note:"Choose the role, the teams whose staff on shift receive its messages, and who receives them when nobody is on shift. One person proposes this; a different person activates it, unless the hospital settings allow the same person. Until then, messages to the role are held and reach nobody.",
  role:"Role",otherRole:"Role key (for example M06_ON_DUTY_TEAM)",resources:"Teams that receive the messages",resourceIds:"Scheduling resource ids, separated by commas",escalation:"Receives them when nobody is on shift",escalationRef:"Receives them when nobody is on shift (staff:<id> or role:<KEY>)",reason:"Reason (5 to 300 characters)",propose:"Propose receivers",
  choose:"Choose",other:"Another role",staffGroup:"Staff",roleGroup:"Roles",noTeams:"No team or service is registered in scheduling yet. Register one before naming receivers.",teamsUnread:"The list of teams could not be read with your role. Enter their ids.",staffUnread:"The staff list could not be read. Enter the reference.",
  notNamed:"Nobody is named yet: messages to this role are held.",waiting:"Receivers are proposed and wait to be activated. Until then, messages to this role are held.",named:"Receivers are named and active.",
  list:"Receivers of each role",none:"No receivers are recorded: a message to any role is held.",colRole:"Role",colVersion:"Version",colStatus:"Status",colResources:"Teams",colEscalation:"When nobody is on shift",colBy:"Proposed by / activated by",activate:"Activate",
  proposed:"Receivers proposed. Now to be activated: version ",activated:"The receivers are active.",refused:"Action refused: ",invalid:"Choose the role, at least one team, who receives the messages when nobody is on shift, and write a reason.",twoPeople:"A different person must activate receivers you proposed.",unavailable:"The receivers of each role are not available.",
  noName:"Name not available",resCount:(n:number)=>n===1?"1 scheduled resource":n+" scheduled resources",escRole:"Role: ",escStaff:"Staff member: ",
  stranger:"This list names nobody who works here",strangerDetail:(r:string)=>r+": until the list is corrected, its messages go to everybody who holds the job. Choose Correct this list, name a team and a person who work here, and have it activated.",correct:"Correct this list",
  status:{PROPOSED:"Proposed",ACTIVE:"Active",SUPERSEDED:"Superseded",REJECTED:"Refused",RETIRED:"Stopped"} as Record<string,string>},
 fr:{heading:"Qui reçoit les messages envoyés à un rôle",note:"Choisissez le rôle, les équipes dont le personnel de service reçoit ses messages, et qui les reçoit quand personne n'est de service. Une personne propose ; une autre personne active, sauf si les paramètres de l'hôpital permettent la même personne. En attendant, les messages vers ce rôle sont retenus et n'arrivent à personne.",
  role:"Rôle",otherRole:"Clé du rôle (par exemple M06_ON_DUTY_TEAM)",resources:"Équipes qui reçoivent les messages",resourceIds:"Identifiants des ressources de planification, séparés par des virgules",escalation:"Les reçoit quand personne n'est de service",escalationRef:"Les reçoit quand personne n'est de service (staff:<id> ou role:<CLÉ>)",reason:"Motif (5 à 300 caractères)",propose:"Proposer les destinataires",
  choose:"Choisir",other:"Un autre rôle",staffGroup:"Personnel",roleGroup:"Rôles",noTeams:"Aucune équipe ni aucun service n'est encore enregistré dans la planification. Enregistrez-en avant de désigner les destinataires.",teamsUnread:"La liste des équipes n'a pas pu être lue avec votre rôle. Saisissez leurs identifiants.",staffUnread:"La liste du personnel n'a pas pu être lue. Saisissez la référence.",
  notNamed:"Personne n'est encore désigné : les messages vers ce rôle sont retenus.",waiting:"Des destinataires sont proposés et attendent d'être activés. En attendant, les messages vers ce rôle sont retenus.",named:"Les destinataires sont désignés et actifs.",
  list:"Destinataires de chaque rôle",none:"Aucun destinataire n'est enregistré : un message vers un rôle est retenu.",colRole:"Rôle",colVersion:"Version",colStatus:"État",colResources:"Équipes",colEscalation:"Quand personne n'est de service",colBy:"Proposée par / activée par",activate:"Activer",
  proposed:"Destinataires proposés. À activer maintenant : version ",activated:"Les destinataires sont actifs.",refused:"Action refusée : ",invalid:"Choisissez le rôle, au moins une équipe, qui reçoit les messages quand personne n'est de service, et écrivez un motif.",twoPeople:"Une autre personne doit activer les destinataires que vous avez proposés.",unavailable:"Les destinataires de chaque rôle ne sont pas disponibles.",
  noName:"Nom non disponible",resCount:(n:number)=>n===1?"1 ressource planifiée":n+" ressources planifiées",escRole:"Rôle : ",escStaff:"Membre du personnel : ",
  stranger:"Cette liste ne nomme personne qui travaille ici",strangerDetail:(r:string)=>r+" : tant que la liste n’est pas corrigée, ses messages vont à tous les titulaires du poste. Choisissez Corriger cette liste, nommez une équipe et une personne qui travaillent ici, puis faites-la activer.",correct:"Corriger cette liste",
  status:{PROPOSED:"Proposée",ACTIVE:"Active",SUPERSEDED:"Remplacée",REJECTED:"Refusée",RETIRED:"Arrêtée"} as Record<string,string>}
} as const;
/** Display only: a role key such as M06_ON_DUTY_TEAM reads "On duty team (M06)". */
export function roleWords(key:string):string{
 const m=/^(M\d{2})_(.+)$/.exec(key),words=(m?m[2]:key).toLowerCase().replaceAll("_"," ");
 return words.charAt(0).toUpperCase()+words.slice(1)+(m?" ("+m[1]+")":"");
}
/** Roles the screens write to by default (m01.reception.recordsOfficeRole, m37.emergencyAlertRole, m37.doctorOnDutyRole). A hospital that renamed one picks "Another role". */
const USUAL_ROLES=["RECORDS_OFFICE","EMERGENCY_NURSE","DOCTOR"];
const OTHER="*";
/** M37-S03: propose, review and activate role routes (two-person rule enforced by the server). Teams and people are chosen by name; ids are typed only when a list cannot be read. */
export function RoleRoutes({api,lang,onSaved}:{api:NotificationApi;lang:"en"|"fr";onSaved?:()=>void}){
 const t=text[lang],[routes,setRoutes]=useState<RoleRoute[]|null|"error">(null),[f,setF]=useState({role:"",resources:"",escalation:"",reason:""}),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const r=await api<RoleRoute[]>("GET","connectors/M37/role-routes");setRoutes(r.ok?r.data:"error");},[api]);
 useEffect(()=>{void load();},[load]);
 // People are shown by name; when the staff list cannot be read, or the person is not in it, the screen says so in words.
 const staff=useStaffNames();
 const directory=useStaffDirectory(),people=directory.entries.filter(e=>e.userRef&&UUID.test(e.userRef.toLowerCase()));
 // The M02 teams and services (active ones). "failed" when this role may not read scheduling: the ids are then typed, as before.
 const [teams,setTeams]=useState<Row[]|null|"failed">(null),[other,setOther]=useState(false);
 useEffect(()=>{let live=true;void scheduling<Row[]>("GET","resources",{query:{limit:100}}).then(r=>{if(live)setTeams(r.ok&&Array.isArray(r.data)?r.data.filter(x=>x.status!=="SUSPENDED"):"failed");});return()=>{live=false;};},[]);
 const known=Array.isArray(routes)?routes:[],roleKeys=[...new Set([...USUAL_ROLES,...known.map(x=>x.roleKey)])];
 const chosen=f.role.trim().toUpperCase(),picked=f.resources.split(/[\s,]+/).filter(Boolean);
 // Choosing a role that already has receivers starts from them, so changing one team does not mean entering everything again.
 const pickRole=(v:string)=>{setNotice("");setOther(v===OTHER);if(v===OTHER){setF(s=>({...s,role:""}));return;}
  const now=known.find(x=>x.roleKey===v&&x.status==="ACTIVE");setF(s=>({...s,role:v,resources:now?.resourceIds.join(", ")??"",escalation:now?.escalationRef??""}));};
 // A list of people who do not work here starts empty: its teams and its person are what has to change.
 const correct=(k:string)=>{setNotice("");setOther(false);setF({role:k,resources:"",escalation:"",reason:""});document.getElementById("rr-role-pick")?.focus();};
 const strangers=known.filter(x=>x.status==="ACTIVE"&&x.namesNobody===true);
 const pickTeam=(id:string,on:boolean)=>setF(s=>{const ids=s.resources.split(/[\s,]+/).filter(Boolean).filter(x=>x!==id);return {...s,resources:(on?[...ids,id]:ids).join(", ")};});
 const standing=!Array.isArray(routes)||!ROLE.test(chosen)?"":known.some(x=>x.roleKey===chosen&&x.status==="ACTIVE")?t.named:known.some(x=>x.roleKey===chosen&&x.status==="PROPOSED")?t.waiting:t.notNamed;
 const nameOf=(id:string)=>directory.find(id)?.displayName??colleague(staff,id)?.displayName??t.noName;
 const person=(id:string|null)=>id?nameOf(id):"—";
 const esc=(r:string)=>r.startsWith("role:")?t.escRole+roleWords(r.slice(5)):r.startsWith("staff:")?t.escStaff+nameOf(r.slice(6)):r;
 const refusal=(e:string)=>e==="maker_checker_required"?t.twoPeople:refusedMessage(t.refused,e,lang);
 const propose=async()=>{const body=checkRoleRoute(f.role,f.resources,f.escalation,f.reason);if(!body){setNotice(t.invalid);return;}
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api<{version:number}>("POST","connectors/M37/role-routes",body);setNotice(r.ok?t.proposed+r.data.version:refusal(r.error));if(r.ok){setF({role:"",resources:"",escalation:"",reason:""});setOther(false);await load();onSaved?.();}}finally{setBusy(false);}};
 const activate=async(x:RoleRoute)=>{if(busy)return;setBusy(true);setNotice("");
  try{const r=await api("POST","connectors/M37/role-routes/activate",{roleKey:x.roleKey,version:x.version});setNotice(r.ok?t.activated:refusal(r.error));if(r.ok){await load();onSaved?.();}}finally{setBusy(false);}};
 const field=(k:keyof typeof f,label:string,max:number,hint?:string)=><Field label={label} lang={lang} required hint={hint} wide={k==="resources"}><input id={"rr-"+k} value={f[k]} maxLength={max} spellCheck={false} autoComplete="off" onChange={e=>setF(s=>({...s,[k]:e.target.value}))}/></Field>;
 return <div className={styles.panel}><h2>{t.heading}</h2><p>{t.note}</p>
  {strangers.length>0&&<CriticalAlerts label={t.heading}>{strangers.map(x=><CriticalAlert key={x.roleKey} title={t.stranger} detail={t.strangerDetail(roleWords(x.roleKey))}/>)}</CriticalAlerts>}
  <div className="form-stack"><FormSection legend={t.propose} columns={2}>
   <Field label={t.role} lang={lang} required hint={standing||undefined}><select id="rr-role-pick" value={other?OTHER:f.role} onChange={e=>pickRole(e.target.value)}><option value="">{t.choose}</option>{roleKeys.map(k=><option key={k} value={k}>{roleWords(k)}</option>)}<option value={OTHER}>{t.other}</option></select></Field>
   {other&&field("role",t.otherRole,64)}
   {teams==="failed"?field("resources",t.resourceIds,1400,t.teamsUnread)
    :Array.isArray(teams)&&<fieldset className="field field-wide" id="rr-teams"><legend>{t.resources}</legend>{teams.length?teams.map(x=><CheckField key={x.id} id={"rr-team-"+x.id} lang={lang} label={resourceName(x,lang)} checked={picked.includes(x.id)} onChange={on=>pickTeam(x.id,on)}/>):<p className="field-hint">{t.noTeams}</p>}</fieldset>}
   {directory.phase==="failed"?field("escalation",t.escalationRef,80,t.staffUnread)
    :<Field label={t.escalation} lang={lang} required><select id="rr-escalation-pick" value={f.escalation} disabled={directory.phase!=="ready"} onChange={e=>setF(s=>({...s,escalation:e.target.value}))}><option value="">{t.choose}</option>
     {f.escalation.startsWith("staff:")&&!people.some(p=>"staff:"+p.userRef!.toLowerCase()===f.escalation)&&<option value={f.escalation}>{nameOf(f.escalation.slice(6))}</option>}
     <optgroup label={t.staffGroup}>{people.map(p=><option key={p.id} value={"staff:"+p.userRef!.toLowerCase()}>{p.displayName}</option>)}</optgroup>
     <optgroup label={t.roleGroup}>{roleKeys.filter(k=>k!==chosen).map(k=><option key={k} value={"role:"+k}>{roleWords(k)}</option>)}</optgroup></select></Field>}
   {field("reason",t.reason,300)}</FormSection></div>
  <div className={styles.actions}><button type="button" className={v24.primary} disabled={busy} onClick={()=>void propose()}><Send className="icon-md" aria-hidden="true"/>{t.propose}</button></div>
  <h3>{t.list}</h3>
  {routes==="error"&&<p className={styles.muted}>{t.unavailable}</p>}
  {Array.isArray(routes)&&routes.length===0&&<p className={styles.muted}>{t.none}</p>}
  {Array.isArray(routes)&&routes.length>0&&<div className={v24.scroll}><table className="list-rows"><thead><tr><th scope="col">{t.colRole}</th><th scope="col">{t.colVersion}</th><th scope="col">{t.colStatus}</th><th scope="col">{t.colResources}</th><th scope="col">{t.colEscalation}</th><th scope="col">{t.colBy}</th><th scope="col"><span className={styles.muted}>{t.activate}</span></th></tr></thead>
   <tbody>{routes.map(x=><tr key={x.roleKey+"/"+x.version}><td>{roleWords(x.roleKey)}</td><td>{x.version}</td><td>{t.status[x.status]??x.status}{x.namesNobody===true&&<><br/>{t.stranger}</>}</td><td>{Array.isArray(teams)&&x.resourceIds.every(id=>teams.some(r=>r.id===id))?x.resourceIds.map(id=>resourceName(teams.find(r=>r.id===id),lang)).join(", "):t.resCount(x.resourceIds.length)}</td><td>{esc(x.escalationRef)}</td><td>{person(x.proposedBy)} / {person(x.approvedBy)}</td>
    <td data-action="">{x.status==="PROPOSED"&&<button type="button" className={v24.primary} disabled={busy} onClick={()=>void activate(x)}><Check className="icon-md" aria-hidden="true"/>{t.activate}</button>}{x.status==="ACTIVE"&&x.namesNobody===true&&<button type="button" className={v24.primary} onClick={()=>correct(x.roleKey)}><PencilLine className="icon-md" aria-hidden="true"/>{t.correct}</button>}</td></tr>)}</tbody></table></div>}
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div></div>;
}
