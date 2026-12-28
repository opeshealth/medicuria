"use client";
/**
 * Two screens of the drawn emergency workspace that read services other than the triage queue:
 *  - Mass casualty: the M29 emergency status (normal, major-incident alert, mass casualty), its history and the casualty board, through the operations
 *    proxy. Declaring needs m29:emergency_declare and keeps a reason in the permanent history; recording needs m29:casualty_record. The service decides
 *    both, so a person who may only read sees the status and the list and no declare button. A sex that is not recorded is an empty value, never an option.
 *  - Reports and registers: the documents (register, casualty list, incident report), the counts of the real triage queue, and the triage area of the
 *    statistics service for a chosen period; today's arrivals by mode (same service), outcomes and outcomes by sex of today (V710 board) and the deaths register (V518).
 *    Emergency access is reviewed on the access review screen.
 */
import {LOST_CODE} from "../../../../lib/answer-lost";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {Activity,Download,FileText,Info,Printer,Siren,Tag,UserPlus,ArrowRightLeft,IdCard,Check,Eye} from "lucide-react";
import {useMemo,useState} from "react";
import {useMayRead,useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {CriticalAlert} from "../../kit";
import {Alerts,Bars,Btn,Card,Crumb,Due,Empty,Fnote,Grid,Head,Kpis,Kv,ListTools,Pill,Row,Table,Timeline,useForms,type FormSpec} from "../../dw/dw";
import {StateMessage} from "../../kit";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {flatRows} from "../../../../lib/statistics/table.mjs";
import {FigureTable} from "../../../statistics/FigureTable";
import {PeriodPicker,chosenRange,type PeriodChoice} from "../../../statistics/PeriodPicker";
import {useAreaData} from "../../../statistics/useAreaData";
import {Busy,Fail,Nothing,StatProvider,useStat} from "../../../statistics/ui";
import {durationText,signedPriorityBars,waitMinutes} from "../../../../lib/dashboards/triage.mjs";
import {useMeasureAgain} from "../../../../lib/triage/use-measure-again";
import {KINDS,TAGS,TAG_TONE,DISPOSITIONS,useCasualtyHistory,readBoard,useCommand,useMass,type Casualty,type Level} from "./ed-m29";
import {edForm} from "./ed-forms";
import {useAccessUsed,useThroughput} from "./useEdAdt";
import {MENUS} from "./ed-config";
import type {EmText} from "./emergency-text";
import {paperTable,printNurse,printNurseList} from "../../../nursing/NursePrintSheet";
import {arrivalsOf,boardArrivals} from "./ed-arrivals";
import {NotShown,useEd,useTrEd,waitingEmergency} from "./ed-context";
import {ReportActions,ReportFigures} from "../../../reports/ReportParts";
import {dayWord,type ReportDoc} from "../../../reports/report-model";
import {DeathRegister} from "../../../deaths/DeathRegister";
import {MODE_WORDS,OUTCOME_WORDS,SEX_KEYS,useBoard,word} from "./ed-events";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import {tooLong} from "../../../../lib/clinical/kept-text.mjs";

/** CSV the drawing's way: semicolons, a byte-order mark for Excel, and a leading quote in front of anything a spreadsheet would run as a formula. */
export function downloadCsv(name:string,rows:string[][]){
 const q=(x:string)=>{let v=String(x??"");if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
 const url=URL.createObjectURL(new Blob(["\ufeff"+rows.map(r=>r.map(q).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download=name+".csv";a.click();URL.revokeObjectURL(url);
}

const sexWord=(s:string|null,tr:(a:string,b:string)=>string)=>s==="MALE"?tr("Male","Masculin"):s==="FEMALE"?tr("Female","Féminin"):tr("Not recorded","Non renseigné");

/** The casualty list on paper, most urgent first. A list that was not read says so, so an empty paper is never taken for "no casualty". */
function printCasualties(board:ReturnType<typeof useMass>["board"],t:EmText,tr:(en:string,fr:string)=>string,L:"en"|"fr"){
 const read=readBoard(board)?.casualties??null;
 printNurseList(tr("Casualty list","Liste des victimes"),[tr("No.","N°"),tr("Tag","Étiquette"),tr("Sex","Sexe"),tr("Identity","Identité"),tr("Where","Lieu")],
  [...(read??[])].sort((a,b)=>TAGS.indexOf(a.triageTag)-TAGS.indexOf(b.triageTag)).map(c=>[c.tag,t.tags[c.triageTag]??c.triageTag,sexWord(c.sex,tr),c.description,t.dispositions[c.disposition]??c.disposition]),L,
  read?{}:{warnings:[tr("The casualty list could not be read. This paper is not a list of nobody.","La liste des victimes n’a pas pu être lue. Ce papier ne signifie pas qu’il n’y a personne.")]});
}

export function MassCasualtyView({keyId,nav}:{keyId:string|null;nav:(key:string|null)=>void}){
 const {t,L,queue,nameOf,labelOf,go,role}=useEd();
 const mayArrive=useMayRead("emergencyIntake")&&MENUS[role].includes("arrival");
 const tr=useTrEd();
 const mass=useMass();
 const {send}=useCommand();
 const forms=useForms();
 const {status,board}=mass;
 // A history that could not be read is said so: it is never shown as "no change recorded".
 const unread=typeof mass.history==="string",history=typeof mass.history==="string"?null:mass.history;
 const ok=status!==null&&typeof status!=="string"?status:null;
 const boss=!!ok?.canDeclare;
 const bd=readBoard(board);
 const kinds=KINDS.map(k=>[k,t.kinds[k]] as [string,string]);
 const [told,setTold]=useState("");
 const errText=(r:{status:number;code:string})=>LOST_CODE.test(r.code)?tr(answerLostText("en"),answerLostText("fr")):r.code==="incident_closed"?tr("The incident is over: a casualty can only be identified or described now.","L’incident est terminé : une victime peut seulement être identifiée ou décrite."):r.status===0?tr("The service could not be reached. Nothing was saved; send it again.","Le service n’a pas pu être joint. Rien n’a été enregistré ; renvoyez la demande.")
  :r.code==="stale_version"?tr("Somebody else changed this meanwhile. Nothing was saved. Close this form, read the page again and repeat the change if it is still needed.","Une autre personne a modifié cela entre-temps. Rien n’a été enregistré. Fermez ce formulaire, relisez la page et refaites la modification si elle est encore utile.")
  :[401,403,404].includes(r.status)?tr("Your job may not do this. Nothing was saved.","Votre poste ne permet pas cette action. Rien n’a été enregistré.")
  :tr("The change was refused. Nothing was saved. Check the form and try again.","Le changement a été refusé. Rien n’a été enregistré. Vérifiez le formulaire et réessayez.");

 /** Changes the hospital's emergency status with a reason. The version read is sent, so two people cannot declare over each other; the operations
  * service checks the right. */
 const declare=(level:Level)=>async(v:Record<string,string>)=>{
  if(!ok)return tr("The status was not read.","Le statut n’a pas été lu.");
  const body:Record<string,unknown>={level,expectedVersion:ok.version,reason:(v.reason??"").trim()};
  if(level!=="NORMAL"){body.kind=v.kind;body.incident=(v.incident??"").trim();body.location=(v.location??"").trim();if((v.expected??"").trim())body.expectedCasualties=Number(v.expected);}
  const r=await send<{told?:number}>(level+"|"+JSON.stringify(body),"emergency-status",body);
  if(!r.ok)return errText(r);
  setTold(typeof r.data.told!=="number"?"":r.data.told===0?tr("No one on duty could be told by message: tell the staff yourself.","Personne n’a pu être prévenu par message : prévenez vous-même le personnel."):tr(r.data.told+" people were told by a message in Medicuria.",r.data.told+" personnes ont été prévenues par un message dans Medicuria."));
  mass.reload();
 };
 const spec=(id:"declareAlert"|"declareMass"):FormSpec=>edForm(id,tr,{levels:[],kinds,run:boss?{[id]:declare(id==="declareAlert"?"ALERT":"MASS_CASUALTY")}:{}});
 const standDown=():FormSpec=>({title:tr("Stand down","Lever l’alerte"),submit:tr("Save","Enregistrer"),fields:[{k:"reason",label:tr("Reason","Motif"),type:"textarea",req:true}],run:declare("NORMAL")});
 /** The form "Register casualty". The sex may stay empty here only because a casualty is recorded before anybody can examine them. */
 const registerSpec=():FormSpec=>({title:tr("Register casualty","Enregistrer une victime"),submit:tr("Save","Enregistrer"),
  fields:[{k:"tag",label:tr("Tag","Étiquette"),type:"select",req:true,options:TAGS.map(k=>[k,t.tags[k]] as [string,string])},{k:"description",label:tr("Short description","Description"),type:"text",req:true},
   {k:"sex",label:tr("Sex if known","Sexe si connu"),type:"select",options:[["MALE",t.mcMale],["FEMALE",t.mcFemale]]},{k:"age",label:tr("Estimated age","Âge estimé"),type:"number",min:0,max:130}],
  run:async v=>{const body={triageTag:v.tag,sex:v.sex||null,estimatedAge:(v.age??"").trim()?Number(v.age):null,description:(v.description??"").trim()};
   const r=await send("add|"+JSON.stringify(body),"casualties",body);if(!r.ok)return errText(r);mass.reload();}});
 const change=(c:Casualty,kind:"tag"|"where"):FormSpec=>kind==="tag"
  ?{title:tr("Change tag","Changer l’étiquette"),submit:tr("Save","Enregistrer"),fields:[{k:"tag",label:tr("Tag","Étiquette"),type:"select",req:true,value:c.triageTag,options:TAGS.map(k=>[k,t.tags[k]] as [string,string])}],
    run:async v=>{const body={action:"TRIAGE",triageTag:v.tag,expectedVersion:c.version};const r=await send("row|"+c.casualtyId+JSON.stringify(body),"casualties/"+c.casualtyId+"/commands",body);if(!r.ok)return errText(r);mass.reload();}}
  :{title:tr("Record move","Enregistrer le transfert"),submit:tr("Save","Enregistrer"),fields:[{k:"where",label:tr("Where now","Lieu"),type:"select",req:true,value:c.disposition,options:DISPOSITIONS.map(k=>[k,t.dispositions[k]] as [string,string])}],
    run:async v=>{const body={action:"DISPOSITION",disposition:v.where,expectedVersion:c.version};const r=await send("row|"+c.casualtyId+JSON.stringify(body),"casualties/"+c.casualtyId+"/commands",body);if(!r.ok)return errText(r);mass.reload();}};
 // 10-H7: a casualty is identified by linking it to a patient already registered in the department (the M29 IDENTIFY command). The way the identity
 // was checked is kept as the casualty's description step, so it stays in the casualty's history. A patient not yet registered is registered first on New arrival.
 const patientOpts=[...new Map(queue.map(r=>[r.patientId,nameOf(r.patientId)+" · "+labelOf(r)] as [string,string])).entries()];
 const identify=(c:Casualty):FormSpec=>({title:tr("Identify","Identifier"),submit:tr("Save","Enregistrer"),
  off:patientOpts.length?undefined:tr("No patient is registered in the department yet. Register the casualty on New arrival first.","Aucun patient n’est enregistré aux urgences. Enregistrez d’abord la victime sur Nouvelle arrivée."),
  fields:[{k:"record",label:tr("Name and record number","Nom et numéro de dossier"),type:"select",req:true,options:patientOpts},{k:"how",label:tr("How it was checked","Comment c’est vérifié"),type:"textarea",req:true}],
  run:async v=>{
   // The casualty's description keeps 200 characters: a longer text is refused before the casualty is linked, never cut.
   const how=(v.how??"").trim().replace(/\s+/g," "),label=tr("How it was checked","Comment c’est vérifié"),long=tr(tooLong("en",label,how,200),tooLong("fr",label,how,200));if(long)return long;
   // Added to the description when both fit; else it stands alone, and the earlier description stays in the casualty's history.
   const both=(c.description?c.description+" · ":"")+how;
   const body={action:"IDENTIFY",patientId:v.record,expectedVersion:c.version};
   const r=await send("row|"+c.casualtyId+JSON.stringify(body),"casualties/"+c.casualtyId+"/commands",body);if(!r.ok)return errText(r);
   if(how){const d={action:"DESCRIBE",description:both.length>200?how:both,expectedVersion:c.version+1};
    const r2=await send("row|"+c.casualtyId+JSON.stringify(d),"casualties/"+c.casualtyId+"/commands",d);if(!r2.ok){mass.reload();return tr("The casualty is linked to the patient, but how it was checked was not saved. Close this form: do not identify again.","La victime est reliée au patient, mais la façon dont c’est vérifié n’a pas été enregistrée. Fermez ce formulaire : n’identifiez pas une seconde fois.");}}
   mass.reload();}});

 const listDoc=()=>printCasualties(board,t,tr,L);
 const incidentDoc=()=>printNurse({kind:"report",title:tr("Major incident report","Rapport d’incident majeur"),
  sections:[...(ok&&(ok.incident||ok.location)?[{type:"facts" as const,rows:[[tr("Incident","Incident"),ok.incident],[tr("Place","Lieu"),ok.location]] as [string,string|null][]}]:[]),
   paperTable([tr("Tag","Étiquette"),tr("Count","Nombre")],TAGS.map(k=>[t.tags[k],bd?bd.byTriageTag?.[k]??0:null]),tr("Casualties by tag","Victimes par étiquette")),
   paperTable([tr("Time","Heure"),tr("Event","Événement"),tr("Reason","Motif")],(history??[]).map(h=>[h.recordedAt?showTime(h.recordedAt):null,h.level==="NORMAL"?t.mcNormal:h.level==="ALERT"?t.mcAlert:t.mcMass,h.reason]),t.mcHistory)],
  warnings:unread||!bd?[tr("A part of this report could not be read.","Une partie de ce rapport n’a pas pu être lue.")]:undefined},L);

 const detail=keyId&&bd?bd.casualties.find(c=>c.casualtyId===keyId)??null:null;
 if(keyId&&detail){
  return <>
   <Crumb items={[{label:tr("Mass casualty","Afflux massif"),go:()=>nav(null)}]} current={detail.tag}/>
   <Head icon={Tag} title={detail.tag+" · "+(detail.description??tr("Not identified","Non identifié"))} sub={sexWord(detail.sex,tr)+(detail.estimatedAge!=null?" · "+detail.estimatedAge:"")}>
    <Pill tone={TAG_TONE[detail.triageTag]??"off"}>{t.tags[detail.triageTag]??detail.triageTag}</Pill></Head>
   <Card title={tr("Actions","Actions")} id="mc-act"><Row>
    <Btn icon={Tag} label={tr("Change tag","Changer l’étiquette")} onClick={()=>forms.open(change(detail,"tag"))} why={bd?.canRecord?undefined:t.mcCannot}/>
    <Btn icon={ArrowRightLeft} label={tr("Record move","Enregistrer le transfert")} onClick={()=>forms.open(change(detail,"where"))} why={bd?.canRecord?undefined:t.mcCannot}/>
    <Btn icon={IdCard} label={tr("Identify","Identifier")} onClick={()=>forms.open(identify(detail))} why={bd?.canRecord||bd?.canIdentify?undefined:t.mcCannot}/>
    {/* 10-H7: once identified, the casualty's emergency file opens from here (the patient's case in the department). */}
    {!detail.patientId&&mayArrive?<Btn icon={UserPlus} label={tr("Open an emergency file","Ouvrir un dossier d’urgence")} onClick={()=>go("arrival")}/>:(()=>{const r=detail.patientId?queue.find(q=>q.patientId===detail.patientId):undefined;
     return <Btn icon={FileText} label={tr("Open the emergency file","Ouvrir le dossier d’urgence")} onClick={()=>r&&go("patients",{case:r.caseId,patient:r.patientId})}
      why={r?undefined:detail.patientId?tr("The patient is not in the department list.","Le patient n’est pas dans la liste des urgences."):tr("Identify the casualty first.","Identifiez d’abord la victime.")}/>;})()}</Row></Card>
   <Card title={tr("Record","Fiche")} id="mc-rec"><Kv rows={[[tr("Where","Lieu"),t.dispositions[detail.disposition]??detail.disposition],[tr("Identity","Identité"),detail.description??tr("Not identified","Non identifié")],[tr("Registered","Enregistré"),showTime(detail.registeredAt)]]}/>
</Card>
   <CasualtyHistory id={detail.casualtyId} version={detail.version}/>
   <ListTools><Btn icon={Printer} label={tr("Print casualty card","Imprimer la fiche")} onClick={()=>printNurse({title:tr("Casualty card","Fiche de victime"),number:detail.tag,record:{kind:"NURSING_SHEET",ref:"casualty:"+detail.casualtyId},
    sections:[{type:"facts",rows:[[tr("Tag","Étiquette"),{text:t.tags[detail.triageTag]??detail.triageTag,strong:true}],[tr("Sex","Sexe"),sexWord(detail.sex,tr)],[tr("Description","Description"),detail.description],[tr("Where","Lieu"),t.dispositions[detail.disposition]??detail.disposition]]}]},L)}/></ListTools>
   {forms.node}</>;
 }

 const state=status===null?<StateMessage kind="loading" message={t.loading} lang={L}/>
  :status==="denied"?<StateMessage kind="denied" message={tr("Your job may not read the hospital status.","Votre poste ne permet pas de lire le statut de l’hôpital.")} lang={L}/>
  :status==="unavailable"?<StateMessage kind="unavailable" message={t.mcUnavailable} lang={L} onRetry={mass.reload} retryLabel={t.retry}/>:null;
 const casualties=bd?.casualties??[];
 const order=(c:Casualty)=>TAGS.indexOf(c.triageTag);
 return <>
  {ok&&ok.level!=="NORMAL"&&<Alerts label={t.mcStatus}><CriticalAlert id="mass-status" title={ok.level==="MASS_CASUALTY"?t.mcMass:t.mcAlert}
   detail={[ok.incident,ok.location,ok.kind?t.kinds[ok.kind]:null,ok.expectedCasualties!=null?t.mcExpected+": "+ok.expectedCasualties:null].filter(Boolean).join(" · ")}/></Alerts>}
  <Head icon={Siren} title={t.mcTitle} sub={ok?(ok.level==="NORMAL"?tr("No incident is declared.","Aucun incident déclaré."):[ok.incident,tr("expected","attendus")+" "+(ok.expectedCasualties??"?")].filter(Boolean).join(" · ")):t.mcStatus}>
   {boss&&ok?.level==="NORMAL"&&<Btn icon={Siren} label={tr("Declare incident alert","Déclarer une alerte")} onClick={()=>forms.open(spec("declareAlert"))}/>}
   {boss&&ok?.level==="NORMAL"&&<Btn primary icon={Siren} label={tr("Declare mass casualty","Déclarer un afflux massif")} onClick={()=>forms.open(spec("declareMass"))}/>}
   {boss&&ok?.level==="ALERT"&&<Btn primary icon={Siren} label={tr("Escalate to mass casualty","Passer en afflux massif")} onClick={()=>forms.open(spec("declareMass"))}/>}
   {boss&&ok&&ok.canStandDown!==false&&ok.level!=="NORMAL"&&<Btn icon={Check} label={tr("Stand down","Lever l’alerte")} onClick={()=>forms.open(standDown())}/>}
   {ok&&ok.level!=="NORMAL"&&bd?.canRecord&&<Btn primary icon={UserPlus} label={tr("Register casualty","Enregistrer une victime")} onClick={()=>forms.open(registerSpec())}/>}
   <Btn icon={Printer} label={tr("Casualty list","Liste des victimes")} onClick={listDoc}/>
  </Head>
  {state}
  {told&&<p className="note" role="status">{told}</p>}
  {ok?.level==="NORMAL"&&casualties.length>0&&<p className="note" role="note">{tr("These are the casualties of the last incident. Open one to identify the person.","Voici les victimes du dernier incident. Ouvrez une fiche pour identifier la personne.")}</p>}
  {ok&&!boss&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.mcCannot}</p>}
  {ok&&(casualties.length>0||ok.level==="MASS_CASUALTY")&&bd&&<Kpis items={TAGS.map(k=>({label:t.tags[k],value:bd.byTriageTag?.[k]??0,icon:Tag,tone:k==="IMMEDIATE"?"urg" as const:k==="DELAYED"?"warn" as const:k==="MINIMAL"?"ok" as const:undefined}))}/>}
  {ok&&<div className="cx-card">{board===null?<StateMessage kind="loading" message={t.loading} lang={L}/>:board==="denied"?<StateMessage kind="denied" message={tr("You do not have access to the casualty list.","Vous n’avez pas accès à la liste des victimes.")} lang={L}/>
   :board==="unavailable"?<StateMessage kind="unavailable" message={tr("The casualty list could not be read. This does not mean there is no casualty.","La liste des victimes n’a pas pu être lue. Cela ne signifie pas qu’il n’y a aucune victime.")} lang={L} onRetry={mass.reload} retryLabel={t.retry}/>
   :casualties.length===0?<Empty>{tr("No casualty registered.","Aucune victime enregistrée.")}</Empty>
   :<Table cols={[tr("Tag","Étiquette"),tr("Casualty","Victime"),tr("Sex","Sexe"),tr("Where","Lieu"),""]} rows={[...casualties].sort((a,b)=>order(a)-order(b)).map(c=>({key:c.casualtyId,urgent:c.triageTag==="IMMEDIATE",cells:[
     <Pill key="t" tone={TAG_TONE[c.triageTag]??"off"}>{t.tags[c.triageTag]??c.triageTag}</Pill>,<><b>{c.tag}</b><small>{c.description??"—"}</small></>,sexWord(c.sex,tr),t.dispositions[c.disposition]??c.disposition,
     <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>nav(c.casualtyId)}/>]}))}/>}</div>}
  {ok&&mass.history!=="denied"&&<Card title={t.mcHistory} id="mc-hist"><Timeline empty={unread?tr("The history could not be read.","L’historique n’a pas pu être lu."):history===null?t.loading:tr("No change recorded yet.","Aucun changement enregistré.")} items={(history??[]).map((h,i)=>({key:String(i),what:(h.level==="NORMAL"?t.mcNormal:h.level==="ALERT"?t.mcAlert:t.mcMass)+([h.incident,h.location].filter(Boolean).length?" · "+[h.incident,h.location].filter(Boolean).join(" · "):""),meta:h.recordedAt?showTime(h.recordedAt):"—",note:h.reason}))}/></Card>}
  {ok&&(bd||history)&&<ListTools><Btn icon={Printer} label={tr("Incident report","Rapport d’incident")} onClick={incidentDoc}/></ListTools>}
  {forms.node}</>;
}

function ReportsBody(){
 const reviewOn=useModuleOn("M33"),statsOn=useModuleOn("M28");
 const ed=useEd();const {t,L,queue,labels,nameOf,labelOf,priorityName,now}=ed;
 const tr=useTrEd();
 const {lang,today,zone,facility}=useStat();
 const mass=useMass();
 // Read only for management, the job that holds the right; the ward manager is told who reads it.
 const reads=ed.role==="director",used=useAccessUsed(reads),names=useStaffNames();
 const [choice,setChoice]=useState<PeriodChoice>({preset:"today",from:"",to:""});
 const range=chosenRange(choice,today);
 // A job without the statistics right does not ask for them; the board of the day still gives the arrivals and outcomes.
 const mayStats=useMayRead("statistics");
 const data=useAreaData(["triage"],mayStats?range:null,zone);
 const rows=useMemo(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 const byPrio=signedPriorityBars(queue,labels,priorityName,t.notTriaged);
 // A list that is still read, or could not be read, is said; it never looks like a list with nobody on it.
 const ofQueue=(bars:React.ReactNode)=>ed.queueState?<StateMessage {...ed.queueState}/>:bars;
 const stages=["ARRIVED","WAITING","CALLED","ASSESSING","ASSESSED","PRIORITIZED","ASSIGNED","HANDED_OVER","CLOSED"].map(s=>[t[("st"+s) as keyof typeof t] as string,queue.filter(r=>r.stage===s).length] as [string,number]).filter(x=>x[1]);
 const registerRows=queue.map(r=>[labelOf(r),showTime(r.arrivedAt),nameOf(r.patientId),waitingEmergency(r)&&!r.priorityCode?t.emergencyWord:priorityName(r.priorityCode)??t.notTriaged,t[("st"+r.stage) as keyof typeof t] as string]);
 const head=[tr("No.","N°"),tr("Arrived","Arrivée"),tr("Patient","Patient"),tr("Priority","Priorité"),tr("Stage","Étape")];
 const flow=useThroughput(true,1);
 const flowBars:[string,number][]=flow&&typeof flow==="object"?([[tr("Admitted","Admis"),flow.admissions],[tr("Discharged","Sortis"),flow.discharged],[tr("Moved to another bed or ward","Changements de lit ou de service"),flow.transfersOut],[tr("Sent to another hospital","Envoyés vers un autre hôpital"),flow.sentElsewhere],[tr("Died","Décédés"),flow.deceased]] as [string,number|null][]).filter((x):x is [string,number]=>x[1]!==null):[];
 // V710 board (today, since the hospital's midnight) ; the deaths register is the shared one, read by year.
 const board=useBoard();const [deaths,setDeaths]=useState(false);
 const bok=board.value&&typeof board.value==="object"?board.value:null;
 const ncOut=board.value===undefined?t.loading:board.value==="denied"?tr("Your job may not read the emergency board.","Votre poste ne permet pas de lire le tableau des urgences."):t.unavailable;
 const fr=L==="fr";
 // Today's arrivals come from the statistics service (triage.emergency_registrations, by arrival mode): the way of arrival is kept with the
 // registration, and the board of the day (arrivalsByMode) does not know it. The chosen period is read once when it is today.
 const isToday=!!range&&range.from===today&&range.to===today,dayRead=useAreaData(["triage"],mayStats&&today&&!isToday?{from:today,to:today}:null,zone),dayData=isToday?data:dayRead;
 const arrivals=arrivalsOf(flatRows(dayData.responses,facility,lang))??boardArrivals(bok?.arrivalsByMode),noStats=tr("Your job may not read the statistics. The administrator gives this right.","Votre poste ne permet pas de lire les statistiques. L’administrateur donne ce droit."),arrivalsWhy=arrivals?undefined:!mayStats?noStats:!today||dayData.loading?t.loading:t.unavailable;
 const modeBars:[string,number][]=(arrivals?.byMode??[]).map(([k,n])=>[word(MODE_WORDS,k,fr),n] as [string,number]);
 const sexBars:[string,number][]=bok?SEX_KEYS.map(([k,w])=>[w[fr?1:0],Object.values(bok.outcomesBySex).reduce((a,m)=>a+(m[k]??0),0)] as [string,number]).filter(x=>x[1]):[];
 // TRI-23: late means past the time of the hospital's own priority policy; the bar is how long past it.
 const waitingRows=useMemo(()=>queue.filter(r=>r.priorityCode&&!["HANDED_OVER","CLOSED"].includes(r.stage)),[queue]),due=useMeasureAgain(waitingRows);
 const lateAll=waitingRows.flatMap(r=>{const d=due.get(r.caseId);return d?.overdue?[[nameOf(r.patientId),waitMinutes(d.dueAt,now)??0] as [string,number]]:[];}).sort((a,b)=>b[1]-a[1]),late=lateAll.slice(0,8);
 // The figures of this page once more as one report: key figures here, and all the charts' numbers in the print and in the file.
 const outBars:[string,number][]=bok?Object.entries(bok.outcomesBySex).map(([k,m])=>[word(OUTCOME_WORDS,k,fr),Object.values(m).reduce((x,y)=>x+y,0)]):[];
 const queueRead=!ed.queueState,queueWhy=queueRead?undefined:tr("The triage list was not read.","La liste de triage n’a pas été lue."),boardWhy=bok?undefined:ncOut,sumOf=(b:[string,number][])=>b.reduce((n,x)=>n+x[1],0);
 const report:ReportDoc={title:tr("Emergency report","Rapport des urgences"),period:today?dayWord(today,L):"—",file:"emergency-report",
  figures:[{key:"in",label:tr("Arrivals today","Arrivées aujourd’hui"),value:arrivals?.total??null},{key:"now",label:tr("In the triage list now","Dans la liste de triage maintenant"),value:queueRead?queue.length:null},
   {key:"none",label:tr("Without a priority","Sans priorité"),value:queueRead?queue.filter(r=>!r.priorityCode).length:null},{key:"late",label:tr("Waiting beyond target now","Attente au-delà de la cible"),value:queueRead?lateAll.length:null},{key:"out",label:tr("Outcomes today","Issues aujourd’hui"),value:bok?sumOf(outBars):null}],
  charts:[{key:"mode",title:tr("Arrivals by mode","Arrivées par mode"),rows:modeBars,unread:arrivalsWhy},{key:"prio",title:tr("By priority","Par priorité"),rows:byPrio.map(b=>[String(b[0]),Number(b[1])] as [string,number]),unread:queueWhy},{key:"stage",title:tr("By stage","Par étape"),rows:stages,unread:queueWhy},
   {key:"out",title:tr("Outcomes","Issues"),rows:outBars,unread:boardWhy},{key:"sex",title:tr("By sex","Par sexe"),rows:sexBars,unread:boardWhy}],
  detail:{title:tr("Patients in the triage list now","Patients dans la liste de triage maintenant"),head,rows:registerRows,unread:queueWhy}};
 return <>
  <Head icon={Activity} title={t.v_reports} sub={tr("Documents first, then charts. Figures of the live triage queue.","Les documents d’abord, puis les graphiques. Chiffres de la file de triage en direct.")}><ReportActions lang={L} doc={report} off={!queueRead&&!bok&&!arrivals}/></Head>
  <ReportFigures lang={L} figures={report.figures}/>
  <Card title={tr("Documents to preview and print","Documents à imprimer")} id="rp-docs"><Row>
   <Btn icon={Printer} label={tr("Emergency register","Registre des urgences")} onClick={()=>printNurseList(tr("Emergency register","Registre des urgences"),head,registerRows,L)} why={queue.length?undefined:tr("The triage queue has no patient to list.","La file de triage n’a aucun patient à lister.")}/>
   <Btn icon={Printer} label={tr("Deaths register","Registre des décès")} onClick={()=>setDeaths(true)}/><DeathRegister lang={fr?"fr":"en"} open={deaths} onClose={()=>setDeaths(false)}/>
   <Btn icon={Printer} label={tr("Casualty list","Liste des victimes")} onClick={()=>printCasualties(mass.board,t,tr,L)} why={mass.board===null&&mass.status!=="denied"&&mass.status!=="unavailable"?t.loading:mass.board==="denied"||mass.status==="denied"?tr("Your job may not read the casualty list.","Votre poste ne permet pas de lire la liste des victimes."):readBoard(mass.board)?undefined:tr("The casualty list could not be read.","La liste des victimes n’a pas pu être lue.")}/>
   <Btn icon={Download} label={tr("Export register","Exporter le registre")} onClick={()=>downloadCsv("emergency-register",[head,...registerRows])} why={queue.length?undefined:tr("The triage queue has no patient to export.","La file de triage n’a aucun patient à exporter.")}/></Row>
   <Fnote>{tr("The register lists the patients now in the triage queue. Outcomes are not in it.","Le registre liste les patients de la file de triage. Les issues n’y figurent pas.")}</Fnote></Card>
  <Grid n={3}>
   <Card title={tr("Arrivals by mode","Arrivées par mode")} id="rp-mode">{arrivals?<><Bars items={modeBars} empty={tr("No way of arrival was recorded today.","Aucun mode d’arrivée n’a été enregistré aujourd’hui.")}/><Fnote>{tr("Emergency registrations of today.","Enregistrements en urgence d’aujourd’hui.")}</Fnote></>:<NotShown why={arrivalsWhy??t.unavailable}/>}</Card>
   <Card title={tr("By priority","Par priorité")} id="rp-prio">{ofQueue(<Bars items={byPrio} empty={t.nothingHere}/>)}</Card>
   <Card title={tr("By stage","Par étape")} id="rp-stage">{ofQueue(<Bars items={stages} empty={t.nothingHere}/>)}</Card>
   <Card title={tr("Outcomes","Issues")} id="rp-out">{bok?<><Bars items={Object.entries(bok.outcomesBySex).map(([k,m])=>[word(OUTCOME_WORDS,k,fr),Object.values(m).reduce((x,y)=>x+y,0)] as [string,number])} empty={tr("No outcome was recorded today.","Aucune issue n’a été enregistrée aujourd’hui.")}/><Fnote>{tr("Today, emergency department.","Aujourd’hui, service des urgences.")}</Fnote></>:flow&&typeof flow==="object"?<><Bars items={flowBars} empty={t.nothingHere}/><Fnote>{tr("Today, whole hospital (bed service). Emergency-only outcomes are not separated.","Aujourd’hui, tout l’hôpital (service des lits). Les issues des seules urgences ne sont pas séparées.")}</Fnote></>:flow===null?<Busy/>:<NotShown why={flow==="denied"?tr("Your role may not read how stays ended.","Votre rôle ne peut pas lire l’issue des séjours."):tr("The bed service did not answer.","Le service des lits n’a pas répondu.")}/>}</Card>
   <Card title={tr("Waiting beyond target now","Attente au-delà de la cible")} id="rp-late">
    {ofQueue(<Bars items={late} fmt={v=>durationText(v,L)} empty={tr("Nobody waits beyond the target.","Personne n’attend au-delà de la cible.")}/>)}<Fnote>{tr("Time since each patient should have been measured again, from the hospital's priority policy. Patients without a priority, or a priority without a time, are not counted.","Temps écoulé depuis l’heure de remesure prévue par la politique de priorité de l’hôpital. Les patients sans priorité, ou dont la priorité n’a pas de délai, ne sont pas comptés.")}</Fnote></Card>
   <Card title={tr("By sex","Par sexe")} id="rp-sex">{bok?<><Bars items={sexBars} empty={tr("No outcome was recorded today.","Aucune issue n’a été enregistrée aujourd’hui.")}/><Fnote>{tr("Outcomes recorded today in the emergency department, by sex.","Issues enregistrées aujourd’hui aux urgences, par sexe.")}</Fnote></>:<NotShown why={ncOut}/>}</Card></Grid>
  <Card title={tr("Emergency access used","Accès d’urgence utilisés")} id="rp-acc">
   {!reads?<Empty>{tr("Management reads this list and has each access reviewed.","La direction lit cette liste et fait revoir chaque accès.")}</Empty>
    :used===null?<Busy/>:used==="denied"?<Empty>{tr("Your job may not read the emergency accesses.","Votre poste ne permet pas de lire les accès d’urgence.")}</Empty>
    :used==="unavailable"?<Empty>{tr("The emergency accesses could not be read.","Les accès d’urgence n’ont pas pu être lus.")}</Empty>
    :!used.length?<Empty>{tr("No emergency access recorded.","Aucun accès d’urgence enregistré.")}</Empty>
    :<Table cols={[tr("By","Par"),tr("When","Quand"),tr("Review","Revue")]} rows={used.slice(0,20).map(x=>({key:x.grantId,urgent:x.overdue,cells:[x.actorName||staffName(names,x.actorRef,L),showTime(x.grantedAt),
      <Pill key="s" tone={x.reviewStatus==="ESCALATED"||x.overdue?"crit":x.reviewStatus==="ACCEPTED"?"ok":"warn"}>{x.reviewStatus==="ACCEPTED"?tr("Accepted","Acceptée"):x.reviewStatus==="ESCALATED"?tr("Escalated","Escaladée"):x.overdue?tr("Overdue","En retard"):tr("To review","À revoir")}</Pill>]}))}/>}
   {Array.isArray(used)&&used.length>20&&<Fnote>{tr("The 20 latest of "+used.length+".","Les 20 derniers sur "+used.length+".")}</Fnote>}
   {reviewOn&&<Row><Btn icon={Eye} label={tr("Open the access review","Ouvrir la revue des accès")} href={screenPath("M33-S07")}/></Row>}</Card>
  <Card title={t.reportsTitle} id="em-rep">
   {mayStats&&<PeriodPicker id="em-period" value={choice} onChange={setChoice}/>}
   {!mayStats?<StateMessage kind="denied" message={noStats} lang={L}/>:!range?(today?<Nothing message="period.choose"/>:<Busy/>):data.failed.length>0?data.failed.map(f=><Fail key={f.area} failure={f.failure} what={tr("The triage figures could not be read.","Les chiffres du triage n’ont pas pu être lus.")} onRetry={()=>data.retry(f.area)}/>)
    :data.loading?<Busy/>:rows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={rows} caption={t.reportsTitle} showArea={false}/>:<Empty>{tr("The service sent no figure for this period.","Le service n’a envoyé aucun chiffre pour cette période.")}</Empty>}
  </Card>
  <Due action={statsOn?<Btn icon={FileText} label={t.openStats} href={screenPath("M28-S22")}/>:null}><b>{t.docs}</b><small>{t.docsNote}</small></Due>
 </>;
}
export function ReportsView(){return <StatProvider screen="M28-S22"><ReportsBody/></StatProvider>;}

/** Drawn casualty "History": every recorded step of the casualty, oldest first (M29 V505 event store). */
function CasualtyHistory({id,version}:{id:string;version:number}){
 const tr=useTrEd();const {L}=useEd();const steps=useCasualtyHistory(id,version);const names=useStaffNames();
 const words:Record<string,[string,string]>={REGISTER:["Registered","Enregistrée"],TRIAGE:["Tag changed","Étiquette changée"],IDENTIFY:["Identified","Identifiée"],DISPOSITION:["Moved","Transférée"],DESCRIBE:["Described","Décrite"]};
 const fr=L==="fr";
 return <Card title={tr("History","Historique")} id="mc-hist">
  {Array.isArray(steps)?<Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[...steps].reverse().map(s=>({key:String(s.version),what:(words[s.action]??[s.action,s.action])[fr?1:0],
    meta:showTime(s.at)+" · "+staffName(names,s.actorId,fr?"fr":"en"),note:["triageTag","disposition","dispositionDetail"].map(k=>s.snapshot[k]).filter(x=>typeof x==="string"&&x).join(" · ")||undefined}))}/>
   :<NotShown why={steps===null?tr("Loading…","Chargement…"):steps==="denied"?tr("Your role may not read this history.","Votre rôle ne peut pas lire cet historique."):tr("The history could not be read.","L’historique n’a pas pu être lu.")}/>}
 </Card>;
}
