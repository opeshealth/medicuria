"use client";
/**
 * The drawn emergency patient file (10-emergency.html "casePage"): crumb, banners, the profile card, nine tabs (three for reception), each tab as drawn.
 * Real here: the patient's name, the queue number, the arrival time, the waiting time, the priority and stage and any safety hold or escalation of the
 * M03 triage queue row, and the existing screens that triage, reassess and hand over. Identity details, readings, orders, care notes, resuscitation,
 * observation, outcome, documents and the timeline have no emergency record service yet: each card is drawn with a "Not connected" line saying so,
 * and its forms open read only. Printed documents carry only what is known.
 */
import {Activity,ArrowUpCircle,BedDouble,Check,ClipboardList,DoorOpen,FileText,HeartPulse,IdCard,Link2,LockOpen,MessageSquarePlus,Paperclip,Pencil,Pill as PillIcon,Plus,Printer,Stethoscope,Users,type LucideIcon,RefreshCw,ArrowLeft,Package} from "lucide-react";
import {CriticalAlert,StateMessage} from "../../kit";
import {Alerts,Btn,Card,Crumb,Empty,Fnote,Kv,NcTable,NotConnected,Pill,Row,Stack,Timeline,useDw,type FormSpec} from "../../dw/dw";
import {PrintPatient} from "../../../print/Letterhead";
import {showTime} from "../../../../lib/facility-profile";
import {durationText,waitMinutes} from "../../../../lib/dashboards/triage.mjs";
import {CASE_TABS,isTab,tabsFor,type CaseTab} from "./ed-config";
import {BEFORE_CALL,DOCTOR_STAGES,OpenLink,PriorityPill,StagePill,Wait,reassessHref,targetOf,triageHref,useEd,useTrEd} from "./ed-context";
import {rememberCase,useEdForms} from "./EdScreens";
import type {EmText} from "./emergency-text";
import {useCallback,useEffect} from "react";
import {KIND_WORDS,RESULT_WORDS,useResus,useResusCommands,type ResusRecord} from "./ed-resus";

export function CaseView({caseId}:{caseId:string}){
 const ed=useEd();const {role,t,L,queue,handovers,queueState,params,go,now,nameOf,labelOf}=ed;const tr=useTrEd();const {doc}=useDw();const f=useEdForms();
 const row=queue.find(r=>r.caseId===caseId)??handovers.find(r=>r.caseId===caseId);
 useEffect(()=>{if(row)rememberCase(row.caseId,row.patientId);},[row]);
 const resus=useResus(row?.caseId??null);
 const refusal=useCallback((code:string)=>code==="already_running"?tr("A resuscitation is already running for this patient.","Une réanimation est déjà en cours pour ce patient.")
  :code==="not_running"?tr("No resuscitation is running for this patient.","Aucune réanimation n’est en cours pour ce patient.")
  :code==="not_found"||code==="permission_denied"?tr("You cannot record this for this patient.","Vous ne pouvez pas enregistrer cela pour ce patient.")
  :code==="invalid_request"?tr("Check the form and try again.","Vérifiez le formulaire et réessayez.")
  :tr("Not saved: the service could not be reached. Try again; nothing will be recorded twice.","Non enregistré : le service est injoignable. Réessayez ; rien ne sera enregistré deux fois."),[tr]);
 const onSaved=useCallback((r:ResusRecord)=>resus.setRec(r),[resus]);
 const cmd=useResusCommands(row?.caseId??"",row?.patientId??"",onSaved,refusal);
 const tabs=tabsFor(role);
 const asked=params.get("tab");
 const tab:CaseTab=isTab(asked)&&tabs.some(x=>x.id===asked)?asked:"summary";
 const back=()=>go("patients",{case:null,patient:null,tab:null,key:null});
 if(!row){
  return <>
   <Crumb items={[{label:t.v_patients,go:back}]} current={caseId.slice(0,8)}/>
   {queueState?<StateMessage {...queueState}/>:<Card title={t.v_patients} id="cs-gone"><Empty>{tr("This patient is not in the triage queue now.","Ce patient n’est plus dans la file de triage.")}</Empty><Row><Btn icon={ArrowLeft} label={t.v_patients} onClick={back}/></Row></Card>}</>;
 }
 const name=nameOf(row.patientId);
 const label=labelOf(row);
 const initials=name===t.nameUnknown?"?":name.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase();
 const setTab=(id:CaseTab)=>go("patients",{case:row.caseId,patient:row.patientId,tab:id==="summary"?null:id,key:null});
 const inTriage=BEFORE_CALL.has(row.stage)||row.stage==="CALLED";
 const wait=durationText(waitMinutes(row.arrivedAt,now),L);
 const stageWord=t[("st"+row.stage) as keyof EmText] as string;
 const nc=(why:string)=><NotConnected why={why}/>;
 const NO={
  record:tr("No service stores the emergency file yet (identity details, orders, care notes, outcome). Only the triage queue is connected.","Aucun service ne conserve encore le dossier d’urgence (identité, prescriptions, notes, issue). Seule la file de triage est reliée."),
  readings:tr("The readings of the triage assessments are not shown here: open the triage screens of this patient.","Les mesures des évaluations de triage ne sont pas affichées ici : ouvrez les écrans de triage de ce patient."),
  resus:resus.rec==="denied"||resus.rec==="unavailable"?t.unavailable:t.nc_resusWhy,obs:t.nc_obsWhy,out:t.nc_leavingWhy,
 };

 /* ---------- documents (letterhead, then the known facts only) ---------- */
 const facts=():[string,string][]=>[[tr("Name","Nom"),name],[tr("Queue number","Numéro de passage"),label],[tr("Arrived","Arrivée"),showTime(row.arrivedAt)],[tr("Priority","Priorité"),row.emergency&&!row.priorityCode?t.emergencyWord:ed.priorityName(row.priorityCode)??t.notTriaged],[tr("Where","Situation"),stageWord+(row.consultationPoint?" · "+row.consultationPoint:"")]];
 const sheet=(title:string,extra?:React.ReactNode)=>doc(title,<><PrintPatient rows={facts()} lang={L}/>{extra}<p>{tr("Only what the triage queue holds is printed. Readings, orders and outcome are not connected.","Seul ce que détient la file de triage est imprimé. Mesures, prescriptions et issue ne sont pas reliées.")}</p></>);
 const docs:{id:string;label:string;run:()=>void}[]=role==="clerk"?[]:[
  {id:"record",label:tr("Emergency record","Dossier d’urgence"),run:()=>sheet(tr("Emergency record","Dossier d’urgence"))},
  {id:"sheet",label:tr("Triage sheet","Feuille de tri"),run:()=>sheet(tr("Triage sheet","Feuille de tri"),<table><thead><tr><th>{tr("Time","Heure")}</th><th>{tr("Priority","Priorité")}</th><th>{tr("Complaint","Plainte")}</th><th>{tr("Readings","Constantes")}</th><th>{tr("By","Par")}</th></tr></thead><tbody><tr><td colSpan={5}>—</td></tr></tbody></table>)},
 ];
 const slip={id:"slip",label:tr("Arrival slip","Fiche d’arrivée"),run:()=>sheet(tr("Arrival slip","Fiche d’arrivée"))};
 const more=role==="clerk"?[]:[
  {id:"band",label:tr("Wristband","Bracelet"),run:()=>doc(tr("Wristband","Bracelet d’identification"),<><p><b>{name}</b></p><p>{label} · {showTime(row.arrivedAt)}</p><p>{tr("Allergies and age are not connected and are not printed.","Les allergies et l’âge ne sont pas reliés et ne sont pas imprimés.")}</p></>)},
  {id:"requests",label:tr("Laboratory, imaging and medicine requests","Demandes d’examens et ordonnance"),run:()=>sheet(tr("Requests and prescription","Demandes et ordonnance"),<table><thead><tr><th>{tr("Kind","Type")}</th><th>{tr("Order","Prescription")}</th><th>{tr("By","Par")}</th></tr></thead><tbody><tr><td colSpan={3}>—</td></tr></tbody></table>)},
 ];

 /* ---------- next action ---------- */
 const clinical=role==="nurse"||role==="doctor"||role==="charge";
 const actions:React.ReactNode[]=[];
 if(inTriage&&(role==="triage"||role==="nurse"||role==="charge"))actions.push(<OpenLink key="tri" primary icon={ClipboardList} href={triageHref(row)} patientId={row.patientId} label={tr("Triage","Trier")}/>);
 if(DOCTOR_STAGES.has(row.stage)&&role==="doctor")actions.push(<OpenLink key="start" primary icon={Stethoscope} href={targetOf(row)} patientId={row.patientId} label={tr("Start treatment","Commencer les soins")}/>);
 if(!inTriage&&(role==="triage"||clinical))actions.push(<Btn key="re" icon={RefreshCw} label={tr("Reassess","Réévaluer")} onClick={()=>f.open("reassess",{reassessHref:reassessHref(row)})}/>);
 if(role==="triage"||role==="doctor"||role==="charge")actions.push(<Btn key="2nd" icon={Users} label={tr("Second opinion on priority","Second avis sur la priorité")} onClick={()=>f.open("second")}/>);
 if(clinical)actions.push(<Btn key="rs" icon={HeartPulse} label={tr("Start resuscitation","Réanimation")} onClick={()=>f.open("resusStart",{run:{resusStart:cmd.start}})}/>,<Btn key="cb" icon={BedDouble} label={tr("Change bed","Changer de lit")} onClick={()=>f.open("bedChange")}/>,<Btn key="bt" icon={ArrowLeft} label={tr("Back to treatment","Retour en soins")} onClick={()=>f.open("backToTreatment")}/>);
 if(role==="nurse"||role==="triage"||role==="charge")actions.push(<Btn key="es" icon={ArrowUpCircle} label={tr("Escalate","Signaler")} onClick={()=>f.open("escalate")}/>);
 const next=actions.length?<Row>{actions}</Row>:<Fnote>{tr("No action for your job now.","Aucune action pour votre poste.")}</Fnote>;

 const doneBtn=(id:Parameters<typeof f.open>[0],icon:LucideIcon,lab:string,primary?:boolean)=><Btn icon={icon} label={lab} primary={primary} onClick={()=>f.open(id,id==="timedEntry"?{run:{timedEntry:cmd.entry}}:id==="resusEnd"?{run:{resusEnd:cmd.end}}:{})}/>;
 const rec=typeof resus.rec==="object"&&resus.rec!==null?resus.rec:null;
 const staff=(id:string)=>tr("Staff ","Personnel ")+id.slice(0,8);
 const word=(w:Record<string,[string,string]>,k:string|null)=>k&&w[k]?w[k][L==="fr"?1:0]:k??"—";
 const content:Record<CaseTab,React.ReactNode>={
  summary:<div className="home2"><div>
    <Card title={tr("Next action","Action suivante")} id="cs-next">{next}</Card>
    <Card title={tr("Summary","Résumé")} id="cs-sum"><Kv rows={[[tr("Concern","Motif"),"—"],[tr("Arrived","Arrivée"),showTime(row.arrivedAt)],[tr("Waiting","Attente"),<Wait key="w" r={row}/>],[tr("Doctor","Médecin"),row.assigned?tr("Assigned","Affecté"):"—"],[tr("Where","Situation"),stageWord+(row.consultationPoint?" · "+row.consultationPoint:"")]]}/>
     {nc(tr("The concern is not in the triage queue.","Le motif n’est pas dans la file de triage."))}</Card></div>
   <div>{role!=="clerk"&&<><Card title={tr("Latest readings","Dernières constantes")} id="cs-read"><Empty>{tr("Not yet triaged.","Pas encore trié.")}</Empty>{nc(NO.readings)}</Card>
    <Card title={tr("Open orders","Prescriptions en cours")} id="cs-ord"><Empty>{tr("None.","Aucune.")}</Empty>{nc(tr("No service records emergency orders yet.","Aucun service n’enregistre encore les prescriptions d’urgence."))}</Card></>}</div></div>,
  identity:<Stack>
   <Card title={tr("Identity","Identité")} id="cs-id" extra={<Row>{doneBtn("identity",Pencil,tr("Edit","Modifier"))}{doneBtn("link",Link2,tr("Link to existing record","Rattacher à un dossier"),true)}</Row>}>
    <Kv rows={[[tr("Name","Nom"),name],[tr("Sex","Sexe"),tr("Not recorded","Non renseigné")],[tr("Age","Âge"),"—"],[tr("Record","Dossier"),label],[tr("Telephone","Téléphone"),"—"],[tr("Next of kin","Proche"),"—"],[tr("Allergies","Allergies"),tr("None recorded","Aucune enregistrée")],[tr("Arrival mode","Mode d’arrivée"),"—"]]}/>
    {nc(NO.record)}</Card>
   <Card title={tr("More details","Autres renseignements")} id="cs-more" extra={doneBtn("more",Pencil,tr("Edit","Modifier"))}><Kv rows={[[tr("Date of birth","Date de naissance"),"—"],[tr("Language","Langue"),"—"],[tr("Nurse","Infirmier"),"—"]]}/></Card>
   <Card title={tr("Restricted earlier record","Dossier antérieur restreint")} id="cs-res" extra={role==="doctor"||role==="nurse"||role==="charge"?doneBtn("emergencyAccess",LockOpen,tr("Emergency access","Accès d’urgence")):undefined}>
    <Fnote>{tr("Only in an emergency. Every use is written down and reviewed.","Seulement en urgence. Chaque accès est noté et revu.")}</Fnote></Card></Stack>,
  triage:<Card title={tr("Assessments","Évaluations")} id="cs-ass" extra={doneBtn("reassess",RefreshCw,tr("Reassess","Réévaluer"),true)}>
   <NcTable cols={[tr("Time","Heure"),tr("Priority","Priorité"),tr("Complaint and readings","Plainte et constantes"),tr("Responsiveness","Conscience"),tr("By","Par")]} why={NO.readings}/>
   <Row><OpenLink icon={ClipboardList} href={triageHref(row)} patientId={row.patientId} label={tr("Open the triage screen","Ouvrir l’écran de triage")}/><OpenLink icon={RefreshCw} href={reassessHref(row)} patientId={row.patientId} label={tr("Open the reassessment screen","Ouvrir l’écran de réévaluation")}/></Row></Card>,
  orders:<Stack>
   <Card title={tr("Orders","Prescriptions")} id="cs-orders" extra={<Row>{role==="doctor"&&doneBtn("newOrder",Plus,tr("New order","Prescrire"),true)}{doneBtn("doseGiven",Check,tr("Record done","Enregistrer"))}</Row>}>
    <NcTable cols={[tr("Kind","Type"),tr("Order","Prescription"),tr("By","Par"),tr("Result or dose given","Résultat ou administration"),""]} why={tr("No service records emergency orders and their results yet.","Aucun service n’enregistre encore les prescriptions d’urgence et leurs résultats.")}/></Card>
   <Card title={tr("Care notes","Notes de soins")} id="cs-notes" extra={clinical?doneBtn("careNote",MessageSquarePlus,tr("Add note","Ajouter une note")):undefined}><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/>{nc(NO.record)}</Card></Stack>,
  resus:<Card title={tr("Resuscitation","Réanimation")} id="cs-resus" extra={clinical&&(!rec||rec.running)?<Row>{doneBtn("timedEntry",Plus,tr("Add timed entry","Ajouter une entrée"),true)}{doneBtn("resusEnd",Check,tr("End resuscitation","Terminer"))}</Row>:undefined}>
   {rec?<><Kv rows={[[tr("Started","Début"),showTime(rec.startedAt)],[tr("Leader","Responsable"),staff(rec.leaderStaffId)],[tr("Ended","Fin"),rec.endedAt?showTime(rec.endedAt)+" · "+word(RESULT_WORDS,rec.result):"—"]]}/>
    <Timeline empty={tr("No entry yet.","Aucune entrée.")} items={[...rec.entries].reverse().map(e=>({key:e.entryId,what:word(KIND_WORDS,e.kind),meta:showTime(e.at)+" · "+staff(e.by),note:e.note}))}/></>
   :resus.rec===null?<Empty>{tr("No resuscitation for this visit.","Aucune réanimation.")}</Empty>
   :resus.rec===undefined?<Empty>{t.loading}</Empty>
   :<><Empty>{tr("No resuscitation for this visit.","Aucune réanimation.")}</Empty>{nc(NO.resus)}</>}
   <Fnote>{tr("Entries are only added. A correction is a new entry.","Les entrées s’ajoutent. Une correction est une nouvelle entrée.")}</Fnote></Card>,
  obs:<Card title={tr("Observation","Observation")} id="cs-obs" extra={clinical?doneBtn("obsReview",Check,tr("Record review","Enregistrer la revue"),true):undefined}>
   <Empty>{tr("Not in observation.","Pas en observation.")}</Empty>{nc(NO.obs)}</Card>,
  outcome:<Stack>
   <Card title={tr("Outcome","Issue")} id="cs-out" extra={<Row>{role==="doctor"&&doneBtn("outcomeDecide",DoorOpen,tr("Decide outcome","Décider l’issue"),true)}{(role==="doctor"||role==="director")&&doneBtn("outcomeConfirm",Check,tr("Confirm outcome","Confirmer l’issue"))}</Row>}>
    <Empty>{tr("No decision yet.","Pas de décision.")}</Empty>{nc(NO.out)}</Card>
   <Card title={tr("Handover to the receiving team","Transmission à l’équipe qui reçoit")} id="cs-ho"><Empty>{tr("Nothing sent.","Rien envoyé.")}</Empty>
    <Row>{(DOCTOR_STAGES.has(row.stage)||inTriage)&&<OpenLink icon={Activity} href={targetOf(row)} patientId={row.patientId} label={tr("Open the hand-over screen","Ouvrir l’écran de transmission")}/>}</Row></Card></Stack>,
  documents:<Stack>
   {more.length>0&&<Card title={tr("More documents","Autres documents")} id="cs-more-docs"><Row>{more.map(d=><Btn key={d.id} icon={Printer} label={d.label} onClick={d.run}/>)}</Row></Card>}
   <Card title={tr("Print for this patient","Imprimer pour ce patient")} id="cs-print"><Row>{[...docs,slip].map(d=><Btn key={d.id} icon={Printer} label={d.label} onClick={d.run}/>)}</Row></Card>
   <Card title={tr("Attached files","Pièces jointes")} id="cs-files" extra={doneBtn("attach",Paperclip,tr("Attach file","Joindre"))}>
    <NcTable cols={[tr("File","Fichier"),tr("Added by","Ajouté par")]} why={tr("No service stores attached files of an emergency file yet.","Aucun service ne conserve encore les pièces jointes d’un dossier d’urgence.")}/></Card></Stack>,
  history:<Card title={tr("Timeline","Chronologie")} id="cs-tl"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[{key:"a",what:tr("Arrival registered","Arrivée enregistrée"),meta:showTime(row.arrivedAt)}]}/>
   {nc(tr("Only the arrival is known: no service keeps the other steps of an emergency file.","Seule l’arrivée est connue : aucun service ne conserve les autres étapes d’un dossier d’urgence."))}</Card>,
 };

 return <>
  <Crumb items={[{label:t.v_patients,go:back}]} current={label}/>
  {(row.manualEscalation||row.safetyHold)&&<Alerts label={t.attention}>{row.manualEscalation&&<CriticalAlert id="esc" title={t.escalated}/>}{row.safetyHold&&<CriticalAlert id="hold" title={t.hold}/>}</Alerts>}
  <div className="cx-card profile"><span className="photo" aria-hidden="true">{initials}</span>
   <div className="who360"><h1>{name}</h1><p>{label} · {tr("Not recorded","Non renseigné")} · {tr("age unknown","âge inconnu")} · {wait}</p><PriorityPill r={row}/> <StagePill r={row}/></div>
   <div className="cx-row">{role==="clerk"?<Btn icon={Printer} label={tr("Print record","Imprimer")} onClick={slip.run}/>:<Btn icon={Printer} label={tr("Print record","Imprimer")} onClick={docs[0].run}/>}</div></div>
  <div className="ptabs" role="tablist" aria-label={t.menu}>{tabs.map(x=><button key={x.id} type="button" role="tab" aria-selected={tab===x.id} onClick={()=>setTab(x.id)}><x.icon aria-hidden="true"/><span>{tr(x.en,x.fr)}</span></button>)}</div>
  <div className="stack">{content[tab]}</div>
  {f.node}</>;
}

