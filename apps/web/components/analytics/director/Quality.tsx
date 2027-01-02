/**
 * One page of the director's workspace (drawing 12). Quality and safety: incidents, complaints, emergency accesses and the audit log,
 * with one incident or one complaint opened.
 */
import {ArrowRight,Check,Clock,Eye,MessageSquareWarning,Plus,Printer,Send,ShieldAlert,UserCog} from "lucide-react";
import {StateMessage} from "../../dashboards/kit";
import {Btn,Card,Chips,Crumb,DocTable,Empty,Head,Kv,NcTable,NotConnected,Pill,Row,Table,Timeline} from "../../dashboards/dw/dw";
import {whatOf} from "../../../lib/audit/activity";
import {INCIDENT_CATEGORIES,incidentNo} from "../../../lib/nursing/incidents";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime} from "../../../lib/facility-profile";
import {Busy} from "../../statistics/ui";
import {RegisterComplaint} from "../../dashboards/office/RegisterComplaint";
import {StoredDocuments} from "../../document-store/StoredDocuments";
import {SCREENS} from "../../../lib/identity-and-access/client";
import {PAGE,type DRow,type GovRow,type Incident,AttachmentsCard,govPost,useRead} from "./shared";
import {PatientNotes} from "./PatientNotes";
import {AuditLatest} from "./AuditLatest";
import type {Director} from "./context";

/** What the ward added to a report after it was sent. The report itself never changes. */
function Additions({w,id}:{w:Director;id:string}){
 const {tr,tick}=w;
 const read=useRead("/api/incidents/proxy/"+id+"/additions",true,b=>{const l=(b as {additions?:unknown}|null)?.additions;return Array.isArray(l)?l as DRow[]:null;},tick);
 return <Card title={tr("Information added later","Informations ajoutées")} id="qu-add">
  {read===null?<Busy/>
   :!Array.isArray(read)?<p className="note">{tr("The information added later could not be read.","Les informations ajoutées n’ont pas pu être lues.")}</p>
   :<Timeline empty={tr("Nothing added.","Rien d’ajouté.")} items={read.map(x=>({key:String(x.additionId),what:String(x.text??""),meta:showTime(String(x.recordedAt??""))}))}/>}
 </Card>;
}
/**
 * Emergency accesses. "Review" leads to a page that only a reviewer may open, so it is offered to somebody the identity service names as one;
 * the others read here that another person reviews.
 */
function EmergencyAccess({w}:{w:Director}){
 const {tr,emergency,personName,people,printList}=w;
 const held=useRead(SCREENS+"my-authorities",true,b=>{const l=(b as {emergencyAccess?:unknown}|null)?.emergencyAccess;return Array.isArray(l)?l as string[]:null;});
 const reviewer=Array.isArray(held)&&held.includes("REVIEW");
 /** Each line says whether this person reviews it (never their own access); an older service leaves it to the authority above. */
 const mayReview=(x:{mayReview?:unknown})=>typeof x.mayReview==="boolean"?x.mayReview:reviewer;
 /** The list gives the first eight characters of the person's number: a name is shown only when exactly one person fits. */
 const who=(ref:unknown)=>{const r=String(ref??"");
  if(people instanceof Map&&/^[0-9a-f]{8}$/i.test(r)){const fit=[...people].filter(([id])=>id.toLowerCase().startsWith(r.toLowerCase()));if(fit.length===1)return fit[0][1];}
  return personName(ref);};
 const cols=[tr("Who","Qui"),tr("When","Quand"),tr("Record","Dossier"),tr("Review","Revue"),""];
 // The list of this card is the director's own right. Somebody else at this desk who may not read it does not see the card; when the hospital picked
 // their job to review (m33.emergencyAccess.reviewJobs) the card leads them to the review page, which the identity service opens for them.
 if(emergency==="denied")return reviewer?<Card title={tr("Emergency access to records","Accès d’urgence aux dossiers")} id="qu-acc">
  <p className="fnote" data-emergency-reviewer-only="">{tr("The hospital chose your job to review emergency accesses. They are listed on the review page.","L’hôpital a choisi votre poste pour revoir les accès d’urgence. Ils sont listés sur la page de revue.")}</p>
  <Btn icon={Eye} label={tr("Review","Revoir")} href={screenPath("M33-S07")}/>
 </Card>:null;
 const actor=(x:DRow)=>typeof x.actorName==="string"&&x.actorName?x.actorName:who(x.actorRef);
 const reviewWord=(x:DRow)=>x.reviewStatus==="ACCEPTED"?tr("Accepted","Acceptée"):x.reviewStatus==="ESCALATED"?tr("Escalated","Escaladée"):x.overdue===true?tr("Overdue","En retard"):tr("To review","À revoir");
 return <Card title={tr("Emergency access to records","Accès d’urgence aux dossiers")} id="qu-acc" extra={emergency!==null&&emergency!=="unavailable"&&printList(tr("Emergency access to records","Accès d’urgence aux dossiers"),
  cols.slice(0,4),emergency.items.map(x=>[actor(x),showTime(String(x.grantedAt??"")),x.resourceRef==null?"—":tr("Patient record","Dossier de patient"),reviewWord(x)]))}>
  {emergency===null?<Busy/>
   :emergency==="unavailable"
   ?<NcTable cols={cols} why={tr("The emergency accesses could not be read.","Les accès d’urgence n’ont pas pu être lus.")}/>
   :emergency.items.length===0?<Empty>{tr("No emergency access recorded.","Aucun accès d’urgence enregistré.")}</Empty>
   :<><Table cols={cols}
    rows={emergency.items.map((x,i)=>{const open=x.reviewStatus!=="ACCEPTED"&&x.reviewStatus!=="ESCALATED";
     return {key:String(x.grantId??i),urgent:x.overdue===true,
      cells:[actor(x),<span key="t">{showTime(String(x.grantedAt??""))}</span>,x.resourceRef==null?"—":tr("Patient record","Dossier de patient"),
       <Pill key="s" tone={x.reviewStatus==="ESCALATED"||x.overdue===true?"crit":open?"warn":"ok"} icon={open?Clock:Check}>
        {reviewWord(x)}
       </Pill>,
       open&&mayReview(x)?<Btn key="r" icon={Eye} label={tr("Review","Revoir")} href={screenPath("M33-S07")}/>:""]};})}/>
    {Array.isArray(held)&&!reviewer&&!emergency.items.some(mayReview)&&<p className="fnote">{tr("You read these here. A person named as reviewer decides on each one.","Vous les lisez ici. Une personne désignée pour la revue décide de chacun.")}</p>}</>}
 </Card>;
}
/** How many reports the list asks for at a time (the service's own limit). */
const INCIDENTS_READ=100;
/** The parts of a report that were filled in: an empty one is not listed. */
const DETAILS:[keyof Incident,string,string][]=[["affectedPerson","Person affected","Personne touchée"],["sequenceOfEvents","Order of events","Déroulement"],
 ["contributingFactors","What contributed","Facteurs"],["whyItHappened","Why it happened","Pourquoi"],["prevention","How to prevent it","Prévention"],["witness","Witness","Témoin"]];

export function qualityPage(w:Director){
 const {incidents,one,tr,L,part,key,complaints,go,assignComplaint,complaintSheet,personName,personLink,levelWord,incidentPill,form_,doc,incidentWord,tick,more,
  incidentCols,incidentRow,reread,allowedModule,audit,state,chip,setChip,listBar,sv,openFor,gov,F,refusal,role}=w;
 const incAll=Array.isArray(incidents)?incidents:[];
 const incRows=sv("inc",incAll.filter(i=>chip==="open"?i.status!=="CLOSED":chip==="closed"?i.status==="CLOSED":true),i=>i.description);
 /** The report's own facts, for the page and for the paper. */
 const detailRows=(i:Incident):[string,string][]=>[...DETAILS.filter(([k])=>typeof i[k]==="string"&&i[k]).map(([k,en,fr])=>[tr(en,fr),String(i[k])] as [string,string]),
  ...(i.reviewDueAt?[[tr("Review by","À revoir avant"),showTime(i.reviewDueAt)] as [string,string]]:[]),
  ...(i.status==="CLOSED"&&i.closingNote?[[tr("Outcome","Conclusion"),i.closingNote] as [string,string]]:[])];
 /**
  * One step for the director, as drawn: "Record the answer". The service wants a person named first, so on an open complaint the one who answers is
  * named in the same go. Each step has its own command id for the life of the form: a second press after a lost reply repeats neither.
  */
 const answer=(c:GovRow)=>{const naming=crypto.randomUUID();
  openFor({title:tr("Record the answer","Noter la réponse"),intro:String(c.subject??""),submit:tr("Save","Enregistrer"),
   run:async v=>{const text=[v.answer??"",v.done??""].map(x=>x.trim()).filter(Boolean).join("\n");
    if(text.length<3)return tr("Write the answer.","Écrivez la réponse.");
    let version=Number(c.version);
    if(c.state==="OPEN"){const e=await govPost("complaints/"+String(c.complaintId)+"/assign",{expectedVersion:version,assignedTo:state.staffId},naming);if(e)return refusal(e);version++;}
    const e=await gov("complaints/"+String(c.complaintId)+"/answer",{expectedVersion:version,response:text});if(e)return refusal(e);reread();},
   fields:[{...F("answer",tr("Answer","Réponse"),"textarea",true),len:1200},{...F("done",tr("What was said or done","Ce qui a été dit ou fait"),"textarea"),len:700}]});};
 const closeComplaint=(c:GovRow)=>openFor({title:tr("Close the complaint","Clore la réclamation"),intro:String(c.subject??""),submit:tr("Close it","Clore"),fields:[],
  run:()=>gov("complaints/"+String(c.complaintId)+"/close",{expectedVersion:c.version}).then(e=>e?refusal(e):reread())});
 const oneNo=one?.number?incidentNo({number:one.number}):tr("Incident","Incident");
 const categoryWord=(code:string)=>INCIDENT_CATEGORIES.find(c=>c.code===code)?.[L]??whatOf(code,L);
 const CPL:Record<string,[string,string,"ok"|"warn"|"off"]>={OPEN:["Open","Ouverte","warn"],ASSIGNED:["Assigned","Confiée","warn"],ANSWERED:["Answered","Répondue","ok"],
  CLOSED:["Closed","Close","off"]};
 /** The state of a complaint in words, as its pill says it: for the printed list. */
 const cplWord=(c:GovRow)=>{const w=CPL[String(c.state)];return w?tr(w[0],w[1]):whatOf(String(c.state),L);};
 const cplPill=(c:GovRow)=>{const w=CPL[String(c.state)];
  return <Pill tone={w?.[2]??"warn"} icon={w&&w[2]!=="warn"?Check:Clock}>{w?tr(w[0],w[1]):whatOf(String(c.state),L)}</Pill>;};
 const CPL_FROM:Record<string,[string,string]>={PATIENT:["Patient","Patient"],FAMILY:["Family","Famille"],VISITOR:["Visitor","Visiteur"],STAFF:["Staff","Personnel"],
  OTHER:["Other","Autre"]};
 const cplFrom=(c:GovRow)=>{const w=CPL_FROM[String(c.source)];return w?tr(w[0],w[1]):"";};
 const cplCols=[tr("Complaint","Réclamation"),tr("State","État"),""];
 const cpl=part==="complaint"&&key&&Array.isArray(complaints)?complaints.find(c=>c.complaintId===key):undefined;
 return key&&part==="complaint"?<>
  <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={cpl?String(cpl.code??""):tr("Complaint","Réclamation")}/>
  <Head icon={MessageSquareWarning} title={tr("Complaint ","Réclamation ")+String(cpl?.code??"")}
   sub={cpl?[cplFrom(cpl),showTime(String(cpl.createdAt??""))].filter(Boolean).join(" · "):""}>
   {cpl&&<>{cplPill(cpl)}
    {cpl.state==="OPEN"&&<Btn icon={UserCog} label={tr("Assign","Confier")} onClick={()=>assignComplaint(cpl)}/>}
    {(cpl.state==="OPEN"||cpl.state==="ASSIGNED")&&<Btn primary icon={Send} label={tr("Record the answer","Noter la réponse")} onClick={()=>answer(cpl)}
     why={cpl.state==="OPEN"&&!state.staffId?tr("Assign it first.","Confiez-la d’abord."):undefined}/>}
    {cpl.state==="ANSWERED"&&<Btn primary icon={Check} label={tr("Close","Clore")} onClick={()=>closeComplaint(cpl)}/>}</>}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!cpl} onClick={()=>cpl&&complaintSheet(cpl)}/></Head>
  <Card title={tr("Complaint","Réclamation")} id="qu-cd">
   {cpl
    ?<><p><b>{String(cpl.subject??"")}</b></p><p>{String(cpl.detail??"")}</p>
     {cpl.assignedTo!=null&&<Kv rows={[[tr("Answered by","Qui répond"),personLink(cpl.assignedTo)]]}/>}</>
    :complaints===null?<Busy/>:!Array.isArray(complaints)?<NotConnected title={tr("Not read","Non lu")} why={tr("The complaints could not be read.","Les réclamations n’ont pas pu être lues.")}/>
     :<Empty>{tr("This complaint is not in the list read.","Cette réclamation n’est pas dans la liste lue.")}</Empty>}
  </Card>
  <Card title={tr("Answer","Réponse")} id="qu-ca">
   {cpl?.response?<><p>{String(cpl.response)}</p>{cpl.answeredAt!=null&&<p className="fnote">{showTime(String(cpl.answeredAt))}</p>}</>
    :<Empty>{tr("Not answered.","Sans réponse.")}</Empty>}
  </Card>
 </>
  :key?<>
   <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={oneNo}/>
   <Head icon={ShieldAlert} title={one?one.description.slice(0,80):oneNo} sub={one?levelWord(one.severity)+" · "+showTime(one.occurredAt):""}>
    {one&&incidentPill(one)}
    {/* The acting director reads incidents; only the director holds the right to assign and close them. */}
    {one&&one.status!=="CLOSED"&&role!=="acting"&&<><Btn icon={UserCog} label={tr("Assign","Confier")} onClick={form_("assign")}/>
     <Btn primary icon={Check} label={tr("Close incident","Clore")} why={one.reportedByMe&&!one.ownCloseAllowed?tr("Another person closes your own report.","Une autre personne clôt votre propre signalement.")
      :one.assigneeId?undefined:tr("Assign it first.","Confiez-le d’abord.")}
      onClick={form_("closeInc")}/></>}
    <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!one}
     onClick={()=>one
      &&doc(tr("Incident report","Fiche d’incident"),
       <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
        rows={[[tr("Number","Numéro"),oneNo],[tr("Incident","Incident"),one.description],[tr("Category","Catégorie"),categoryWord(one.category)],
         [tr("Severity","Gravité"),levelWord(one.severity)],[tr("Place","Lieu"),one.place??"—"],[tr("Followed up by","Suivi par"),personName(one.assigneeId)],
         [tr("State","État"),incidentWord(one)],...detailRows(one)]}/>)}/>
   </Head>
   <Card title={tr("Details","Détails")} id="qu-d">
    {one
     ?<Kv rows={[[tr("Category","Catégorie"),categoryWord(one.category)],[tr("Severity","Gravité"),levelWord(one.severity)],[tr("Place","Lieu"),one.place??"—"],
      [tr("Followed up by","Suivi par"),personLink(one.assigneeId)],[tr("What happened","Faits"),one.description],
      [tr("Done at once","Fait aussitôt"),one.immediateAction??"—"],...detailRows(one)]}/>
     :incidents===null?<Busy/>:!Array.isArray(incidents)?<NotConnected title={tr("Not read","Non lu")} why={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")}/>
      :<Empty>{tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.")}</Empty>}
   </Card>
   <Card title={tr("History","Historique")} id="qu-h">
    <Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")}
     items={one
      ?[{key:"r",what:tr("Reported","Signalé"),meta:showTime(one.reportedAt)},
       ...(one.assigneeId?[{key:"a",what:tr("Assigned","Confié"),meta:personName(one.assigneeId)}]:[]),
       ...(one.status==="CLOSED"
        ?[{key:"c",what:tr("Closed","Clos"),meta:one.closedAt?[one.closedById?personName(one.closedById):"",showTime(one.closedAt)].filter(Boolean).join(" · "):oneNo,
         note:one.closingNote??undefined}]
        :[])]
      :[]}/>
   </Card>
   {one&&<Additions w={w} id={one.incidentId}/>}
   {one&&<Card title={tr("Files of the ward","Fichiers du service")} id="qu-ward"><StoredDocuments owner="incident" subject={one.incidentId} lang={L==="fr"?"fr":"en"} readOnly/></Card>}
   <AttachmentsCard reg="director-incidents" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/>
   <Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></>
  :<>
   <Head icon={PAGE.quality.icon} title={PAGE.quality[L]}
    sub={tr("Incidents, complaints and every emergency access to a record.","Incidents, réclamations et accès d’urgence.")}>
    <Btn primary icon={Plus} label={tr("Report an incident","Signaler un incident")} onClick={form_("incident")}/>{more("quality")}</Head>
   {/* "Print list" stands in the head of each list and prints the lines as they are shown (searched, sorted), through the one print preview (doc). */}
   <Card title={tr("Incidents","Incidents")} id="qu-inc" extra={<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!incRows.length}
    onClick={()=>doc(tr("Incidents","Incidents"),<DocTable head={[tr("Incident","Incident"),tr("When","Quand"),tr("Level","Gravité"),tr("State","État")]}
     rows={incRows.map(i=>[(i.number?incidentNo({number:i.number})+" · ":"")+i.description.slice(0,160),showTime(i.occurredAt),levelWord(i.severity),incidentWord(i)])}/>)}/>}>
    {incidents===null?<Busy/>
     :incidents==="denied"
     ?<StateMessage kind="denied" message={tr("You do not have access to the incident list.","Vous n’avez pas accès à la liste des incidents.")} lang={L}/>
     :incidents==="unavailable"
     ?<StateMessage kind="unavailable" message={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")} lang={L}/>
     :incAll.length===0?<Empty>{tr("No incident reported.","Aucun incident signalé.")}</Empty>
     :<><Chips label={tr("Incidents","Incidents")} value={chip} onChange={setChip}
       items={[{id:"all",label:tr("All","Tous"),n:incAll.length},{id:"open",label:tr("Open","Ouverts"),n:incAll.filter(i=>i.status!=="CLOSED").length},
        {id:"closed",label:tr("Closed","Clos"),n:incAll.filter(i=>i.status==="CLOSED").length}]}/>
      {listBar("inc",incRows.length,incAll.length)}
      {incRows.length===0?<Empty>{tr("Nothing matches.","Rien ne correspond.")}</Empty>:<Table cols={incidentCols} rows={incRows.map(incidentRow)}/>}
      {incAll.length>=INCIDENTS_READ&&<p className="fnote">{tr("The latest "+INCIDENTS_READ+" reports are read here.","Les "+INCIDENTS_READ+" derniers signalements sont lus ici.")}</p>}</>}</Card>
   <Card title={tr("Complaints","Réclamations")} id="qu-cpl" extra={<><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!Array.isArray(complaints)||!complaints.length}
    onClick={()=>Array.isArray(complaints)&&doc(tr("Complaints","Réclamations"),<DocTable head={[tr("Complaint","Réclamation"),tr("From","De"),tr("Received","Reçue"),tr("State","État")]}
     rows={complaints.map(c=>[[String(c.code??""),String(c.subject??"")].filter(Boolean).join(" · "),cplFrom(c),showTime(String(c.createdAt??"")),cplWord(c)])}/>)}/>
    <RegisterComplaint lang={L==="fr"?"fr":"en"} onSaved={reread}/></>}>
    {Array.isArray(complaints)
     ?(complaints.length===0?<Empty>{tr("No complaint registered.","Aucune réclamation enregistrée.")}</Empty>
      :<Table cols={cplCols}
       rows={complaints.map(c=>({key:String(c.complaintId),
        cells:[<><b>{String(c.subject??"")}</b><small>{[String(c.code??""),cplFrom(c)].filter(Boolean).join(" · ")}</small></>,<span key="s">{cplPill(c)}</span>,
         <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",String(c.complaintId),"complaint")}/>]}))}/>)
     :complaints===null?<Busy/>:<NcTable cols={cplCols} why={tr("The complaints could not be read.","Les réclamations n’ont pas pu être lues.")}/>}
   </Card>
   <EmergencyAccess w={w}/>
   <PatientNotes tr={tr} personName={personName}/>
   {/* The director's menu has its own line "Activity log" (28 December 2026), and a page never repeats the sidebar: the card stays for the acting
       director, whose menu has no such line. */}
   {role!=="director"&&allowedModule("M34.activity")&&<Card title={tr("Activity log","Journal d’activité")} id="qu-act">
    <p>
     {tr("Who did what in every department: sign-ins, records opened, orders, medicines, money and access.",
      "Qui a fait quoi dans chaque service : connexions, dossiers ouverts, demandes, médicaments, argent et accès.")}
    </p>
    <Row><Btn icon={ArrowRight} label={tr("Open the activity log","Ouvrir le journal d’activité")} href="/workforce/activity-log"/></Row></Card>}
   <Card title={tr("Audit log, latest","Journal d’audit")} id="qu-aud">
    <AuditLatest audit={audit} lang={L} personName={personName} print={w.printList}/>
   </Card>
  </>;
}
