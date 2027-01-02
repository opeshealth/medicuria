"use client";
/**
 * What management gave the signed-in person: actions and questions of the director (closed or answered here), and incidents to follow up.
 * With incidentId it shows that one incident, as the message about it promises. Every list is the reader's own; the services decide what is in it.
 */
/* Style order matters: the drawing's sheet before the workspace kit, whose overrides must come after it. */
import {LOST_CODE} from "../../lib/answer-lost";
import {answerLostText} from "../../lib/clinical/server-message";
import {Dw12} from "../drawn/Dw12";
import {ArrowLeft,Check,Clock,Eye,Inbox,MessageSquareReply,Plus,ShieldAlert} from "lucide-react";
import {useState} from "react";
import {Btn,Card,Dw,DwCtx,Empty,FormDrawer,Head,Kv,Pill,SavedLine,Table,Timeline,type FormSpec} from "./dw/dw";
import {StateMessage} from "./kit";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {listOf,useRead,dmy,govPost,type DRow} from "../analytics/director/shared";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentNo,incidentRefusal,incidentsCall} from "../../lib/nursing/incidents";
import {uuidV4} from "../../lib/uuid";
import {StoredDocuments} from "../document-store/StoredDocuments";

const INCIDENTS="/api/incidents/proxy/reports?limit=100&scope=";
const incidentsOf=(b:unknown):DRow[]|null=>{const l=(b as {incidents?:unknown}|null)?.incidents;return Array.isArray(l)?l as DRow[]:null;};
type Tr=(en:string,fr:string)=>string;
/** A refused step in words, never as a code. */
const refusal=(code:string,tr:Tr):string=>LOST_CODE.test(code)?tr(answerLostText("en"),answerLostText("fr")):({
 stale_version:tr("Someone changed this meanwhile. Open the page again.","Quelqu’un l’a modifié entre-temps. Rouvrez la page."),
 invalid_state:tr("It is already closed.","C’est déjà clos."),already_decided:tr("The incident is closed.","L’incident est clos."),
 answer_required:tr("Write the answer.","Écrivez la réponse."),invalid_note:tr("Write between 1 and 500 characters.","Écrivez entre 1 et 500 caractères."),
 unavailable:tr("Nothing was saved. Check the connection and try again.","Rien n’est enregistré. Vérifiez la connexion et réessayez."),
} as Record<string,string>)[code]??tr("This was not saved. Try again, or tell the person who gave it to you.","Non enregistré. Réessayez, ou prévenez la personne qui vous l’a confié.");
const word=(list:readonly {code:string;en:string;fr:string}[],code:unknown,L:"en"|"fr")=>list.find(x=>x.code===code)?.[L]??"—";
/** The service takes one line. */
const line=(v:string)=>v.replace(/\s*[\r\n]+\s*/g," · ").trim();

export function GivenToMe({incidentId}:{incidentId?:string}){
 const [shell]=useShellLanguage();
 const L=shell==="fr"?"fr" as const:"en" as const,tr:Tr=(en,fr)=>L==="fr"?fr:en;
 const [form,setForm]=useState<FormSpec|null>(null),[saved,setSaved]=useState(""),[tick,setTick]=useState(0);
 const reread=()=>setTick(t=>t+1);
 const page={L,tr,tick,open:(f:FormSpec)=>{setSaved("");setForm(f);},reread};
 return <Dw wrap={Dw12} attrs={{"data-given-to-me":"",lang:L}}><DwCtx.Provider value={{L,doc:()=>{}}}><div className="stack">
  {incidentId?<OneIncident id={incidentId} {...page}/>:<Lists {...page}/>}
  {form&&<FormDrawer spec={form} onClose={()=>setForm(null)} onSaved={()=>setSaved(form.title)}/>}
  {!form&&saved&&<SavedLine title={saved}/>}
 </div></DwCtx.Provider></Dw>;
}
type PageProps={L:"en"|"fr";tr:Tr;tick:number;open:(f:FormSpec)=>void;reread:()=>void};

function Lists({L,tr,tick,open,reread}:PageProps){
 const actions=useRead("/api/operations/proxy/governance/actions/mine?limit=100",true,listOf,tick);
 const incidents=useRead(INCIDENTS+"assigned",true,incidentsOf,tick);
 const cols=[tr("What","Quoi"),tr("Due","Échéance"),tr("State","État"),""];
 const finish=(x:DRow)=>{const command=uuidV4(),asked=x.needsAnswer===true;
  open({title:asked?tr("Answer","Répondre"):tr("Mark done","Marquer fait"),intro:String(x.question??x.title??""),submit:asked?tr("Send the answer","Envoyer la réponse"):tr("Save","Enregistrer"),
   fields:[{k:"note",label:asked?tr("Your answer","Votre réponse"):tr("What was done (optional)","Ce qui a été fait (facultatif)"),type:"textarea",req:asked,len:500}],
   run:v=>govPost("actions/"+String(x.actionId)+"/done",{expectedVersion:x.version,...(line(v.note)?{note:line(v.note)}:{})},command).then(e=>e?refusal(e,tr):reread())});};
 return <>
  <Head icon={Inbox} title={tr("Given to me","Confié à moi")} sub={tr("Actions, questions and incidents that management asked you to handle.","Actions, questions et incidents que la direction vous a confiés.")}><PrintShownButton lang={L} title={tr("Given to me","Confié à moi")} scope="[data-given-to-me]" className="button-secondary b"/></Head>
  <Card title={tr("Actions and questions","Actions et questions")} id="gm-act">
   {actions===null?<StateMessage kind="loading" message={tr("Loading…","Chargement…")} lang={L}/>
    :actions==="denied"?<StateMessage kind="empty" message={tr("Your account has no list of actions from management, so nothing can be given to you here. The administrator can change this.","Votre compte n’a pas de liste d’actions de la direction : rien ne peut vous être confié ici. L’administrateur peut changer cela.")} lang={L}/>
    :!Array.isArray(actions)?<StateMessage onRetry={reread} kind="unavailable" message={tr("The actions given to you could not be read.","Les actions qui vous sont confiées n’ont pas pu être lues.")} lang={L}/>
    :actions.length===0?<Empty>{tr("Nothing was given to you.","Rien ne vous a été confié.")}</Empty>
    :<Table cols={cols} rows={actions.map(x=>({key:String(x.actionId),urgent:x.late===true,
     cells:[<><b>{String(x.question??x.title??"")}</b>{x.question!=null&&<small>{tr("A question to you","Une question pour vous")}</small>}{x.doneNote!=null&&<small>{String(x.doneNote)}</small>}</>,
      <span key="d" className="tnum">{dmy(x.dueOn)}</span>,
      x.state==="DONE"?<Pill key="s" tone="ok" icon={Check}>{tr("Done","Fait")}</Pill>:x.late===true?<Pill key="s" tone="urg" icon={Clock}>{tr("Late","En retard")}</Pill>:<Pill key="s" tone="warn" icon={Clock}>{tr("Open","Ouvert")}</Pill>,
      x.state==="OPEN"?<Btn key="b" icon={x.needsAnswer===true?MessageSquareReply:Check} label={x.needsAnswer===true?tr("Answer","Répondre"):tr("Mark done","Marquer fait")} onClick={()=>finish(x)}/>:""]}))}/>}
  </Card>
  {/* A job without the right to incidents has none to follow up: its page says nothing about them. */}
  {incidents!=="denied"&&<Card title={tr("Incidents to follow up","Incidents à suivre")} id="gm-inc">
   {incidents===null?<StateMessage kind="loading" message={tr("Loading…","Chargement…")} lang={L}/>
    :!Array.isArray(incidents)?<StateMessage onRetry={reread} kind="unavailable" message={tr("The incidents given to you could not be read.","Les incidents qui vous sont confiés n’ont pas pu être lus.")} lang={L}/>
    :incidents.length===0?<Empty>{tr("No incident to follow up.","Aucun incident à suivre.")}</Empty>
    :<Table cols={[tr("Incident","Incident"),tr("Level","Gravité"),tr("State","État"),""]} rows={incidents.map(x=>({key:String(x.incidentId),
     cells:[<><b>{String(x.description??"").slice(0,90)}</b>{x.assignmentNote!=null&&<small>{tr("Asked of you: ","Demandé : ")+String(x.assignmentNote)}</small>}</>,word(INCIDENT_SEVERITIES,x.severity,L),
      x.status==="CLOSED"?<Pill key="s" tone="ok" icon={Check}>{tr("Closed","Clos")}</Pill>:<Pill key="s" tone="warn" icon={Clock}>{tr("Open","Ouvert")}</Pill>,
      <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} href={"/workforce/given-to-me?incident="+String(x.incidentId)}/>]}))}/>}
  </Card>}
 </>;
}

function OneIncident({id,L,tr,tick,open,reread}:PageProps&{id:string}){
 // Three lists can hold it: the ones given to this person, their own reports, and the hospital's list for those who read it.
 const given=useRead(INCIDENTS+"assigned",true,incidentsOf,tick),mine=useRead(INCIDENTS+"mine",true,incidentsOf,tick),all=useRead(INCIDENTS+"unit",true,incidentsOf,tick);
 const lists=[given,mine,all],one=lists.flatMap(l=>Array.isArray(l)?l:[]).find(x=>x.incidentId===id);
 const added=useRead("/api/incidents/proxy/"+id+"/additions",!!one,b=>{const l=(b as {additions?:unknown}|null)?.additions;return Array.isArray(l)?l as DRow[]:null;},tick);
 const back=<Btn icon={ArrowLeft} label={tr("All given to me","Tout ce qui m’est confié")} href="/workforce/given-to-me"/>;
 if(!one)return <><Head icon={ShieldAlert} title={tr("Incident","Incident")} sub="">{back}</Head>
  {lists.includes(null)?<StateMessage kind="loading" message={tr("Loading…","Chargement…")} lang={L}/>
   :lists.includes("unavailable")?<StateMessage onRetry={reread} kind="unavailable" message={tr("The incident could not be read. Try again.","L’incident n’a pas pu être lu. Réessayez.")} lang={L}/>
   :<StateMessage kind="denied" message={tr("This incident is not one you reported or were asked to follow up.","Cet incident n’est ni signalé par vous ni confié à vous.")} lang={L}/>}</>;
 const tell=()=>{const command=uuidV4();
  open({title:tr("Add information","Ajouter une information"),intro:String(one.description??"").slice(0,160),submit:tr("Save","Enregistrer"),
   fields:[{k:"text",label:tr("What you found or did","Constat ou action"),type:"textarea",req:true,len:1000}],
   run:async v=>{const r=await incidentsCall("POST",id+"/additions",{commandId:command,text:line(v.text)});if(!r.ok)return incidentRefusal(r.error,L)??refusal(r.error,tr);reread();}});};
 const facts:[string,string][]=[[tr("Category","Catégorie"),word(INCIDENT_CATEGORIES,one.category,L)],[tr("Severity","Gravité"),word(INCIDENT_SEVERITIES,one.severity,L)],
  [tr("Place","Lieu"),String(one.place??"—")],[tr("What happened","Faits"),String(one.description??"")],[tr("Done at once","Fait aussitôt"),String(one.immediateAction??"—")],
  ...(one.assignmentNote!=null?[[tr("Asked of you","Demandé"),String(one.assignmentNote)] as [string,string]]:[]),...(one.closingNote!=null?[[tr("Outcome","Conclusion"),String(one.closingNote)] as [string,string]]:[])];
 return <>
  <Head icon={ShieldAlert} title={typeof one.number==="number"?incidentNo({number:one.number}):tr("Incident","Incident")} sub={showTime(String(one.occurredAt??one.reportedAt??""))}>
   {one.status!=="CLOSED"&&<Btn primary icon={Plus} label={tr("Add information","Ajouter une information")} onClick={tell}/>}{back}</Head>
  <Card title={tr("Details","Détails")} id="gm-d"><Kv rows={facts}/>
   {one.assignedToMe===true&&one.status!=="CLOSED"&&<p className="fnote">{tr("Write what you found with Add information. Management closes the incident.","Notez votre constat avec Ajouter une information. La direction clôt l’incident.")}</p>}</Card>
  <Card title={tr("Information added","Informations ajoutées")} id="gm-a">
   {added===null?<StateMessage kind="loading" message={tr("Loading…","Chargement…")} lang={L}/>
    :!Array.isArray(added)?<StateMessage kind="unavailable" message={tr("The information added could not be read.","Les informations ajoutées n’ont pas pu être lues.")} lang={L}/>
    :<Timeline empty={tr("Nothing added.","Rien d’ajouté.")} items={added.map(x=>({key:String(x.additionId),what:String(x.text??""),meta:showTime(String(x.recordedAt??""))}))}/>}</Card>
  <Card title={tr("Files","Fichiers")} id="gm-f"><StoredDocuments owner="incident" subject={id} lang={L} readOnly/></Card>
 </>;
}
