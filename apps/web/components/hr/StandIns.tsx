"use client";
/**
 * Who stands in for the hospital director in Human Resources: the person, the days and which decisions (V1571, owner 28 December 2026). Used by the
 * control panel (setting m24.directorStandIns) and by the director's page Delegation. The service holds every rule: nobody names themselves, and two
 * people never cover the same decision on the same day.
 */
import {Plus,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call,type Result} from "../../lib/hr/client";
import {errorKey,translate} from "../../lib/hr/i18n";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {DateInput} from "../ui/DateInput";
import {Badge,Field,FormActions,FormSection,InFrontDialog,RequiredNote,StateMessage,WorklistTable} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";

type Decision="STAFF_CHANGES"|"LEAVE";
type StandIn={id:string;givenName:string|null;familyName:string|null;startsOn:string;endsOn:string;decisions:Decision[];reason:string;namedByName:string|null;version:number;state:"UPCOMING"|"ACTIVE"|"ENDED"|"EXPIRED"};
const PATH="director-stand-ins",EMPTY={who:"",from:"",to:"",staff:true,leave:true,why:""};
const day=(v:string)=>v.slice(0,10).split("-").reverse().join("/");

export function StandIns({locale,onSaved}:{locale:"en"|"fr";onSaved?:()=>void}){
 const tr=(en:string,fr:string)=>locale==="fr"?fr:en;
 const people=useStaffDirectory(),me=useCurrentStaff(),today=facilityToday(useFacilityProfile().timeZone??null);
 const [read,setRead]=useState<Result<{items:StandIn[];total:number}>|null>(null);
 const [open,setOpen]=useState(false),[ending,setEnding]=useState<StandIn|null>(null),[v,setV]=useState(EMPTY),[tried,setTried]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const load=useCallback(async(signal?:AbortSignal)=>{const r=await call<{items:StandIn[];total:number}>("GET",PATH,{signal});if(!signal?.aborted)setRead(r);},[]);
 useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort();},[load]);

 const set=(x:Partial<typeof EMPTY>)=>{setV(old=>({...old,...x}));setError("");};
 const bad={who:!v.who,from:!v.from||v.from<today,to:!v.to||v.to<v.from,what:!v.staff&&!v.leave,why:v.why.trim().length<5};
 const send=async(path:string,body:unknown,said:string)=>{
  if(busy)return;
  setBusy(true);setError("");setDone("");
  const r=await call("POST",path,{body});
  setBusy(false);
  if(!r.ok){setError(r.code==="duplicate_record"?tr("Somebody already stands in on these days for one of these decisions. End that first, or choose other days.","Une personne assure déjà le remplacement ces jours-là pour l’une de ces décisions. Mettez-y d’abord fin, ou choisissez d’autres jours.")
   :r.code==="own_access_forbidden"?tr("Nobody names themselves.","Personne ne se désigne soi-même."):translate(locale,errorKey(r.code)));return;}
  setDone(said);setOpen(false);setEnding(null);setV(EMPTY);setTried(false);void load();onSaved?.();
 };
 const save=()=>{setTried(true);if(Object.values(bad).some(Boolean))return;
  void send(PATH,{staffId:v.who,startsOn:v.from,endsOn:v.to,decisions:[...(v.staff?["STAFF_CHANGES"]:[]),...(v.leave?["LEAVE"]:[])],reason:v.why.trim()},tr("Saved. The person gets a message.","Enregistré. La personne reçoit un message."));};
 const what=(d:Decision)=>d==="LEAVE"?tr("Leave","Congés"):tr("Staff changes","Changements de personnel");
 const state=(x:StandIn)=>x.state==="ACTIVE"?tr("Active","Active"):x.state==="UPCOMING"?tr("Not started","Pas encore commencé"):x.state==="ENDED"?tr("Ended","Terminée"):tr("Over","Expirée");
 const name=(x:StandIn)=>[x.givenName,x.familyName].filter(Boolean).join(" ")||tr("Name not shown","Nom non affiché");

 if(!read)return <StateMessage kind="loading" message={tr("Loading…","Chargement…")}/>;
 if(!read.ok)return read.kind==="forbidden"?<StateMessage kind="denied" message={tr("The director and the administrator name who stands in.","Le directeur et l’administrateur désignent le remplaçant.")}/>
  :<StateMessage kind="error" message={tr("The list could not be read.","La liste n’a pas pu être lue.")} action={<button type="button" className="button-secondary" onClick={()=>void load()}>{tr("Try again","Réessayer")}</button>}/>;
 return <>
  <PanelHead actions={<HeadAction primary hook="stand-in-add" label={tr("Name a person","Désigner une personne")} icon={Plus} onClick={()=>{setError("");setDone("");setTried(false);setOpen(true);}}/>}>{null}</PanelHead>
  <p className="fnote">{tr("On these days this person also decides the staff changes or the leave that wait for the director. Purchases, stock, prices and refunds are not covered here: they follow the acting director.",
   "Ces jours-là, cette personne décide aussi des changements de personnel ou des congés qui attendent le directeur. Les achats, les stocks, les prix et les remboursements ne sont pas couverts ici : ils suivent le directeur intérimaire.")}</p>
  {done&&<p className="fnote" role="status">{done}</p>}
  <WorklistTable<StandIn> caption={tr("Who stands in for the director","Qui remplace le directeur")} rows={read.data.items} rowKey={x=>x.id}
   state={read.data.items.length?undefined:{kind:"empty",message:tr("Nobody was named yet.","Personne n’a encore été désigné.")}}
   columns={[{key:"who",label:tr("Person","Personne"),render:x=><b>{name(x)}</b>},{key:"from",label:tr("From","Du"),render:x=>day(x.startsOn)},{key:"to",label:tr("To","Au"),render:x=>day(x.endsOn)},
    {key:"what",label:tr("Decides","Décide"),render:x=>x.decisions.map(what).join(", ")},{key:"by",label:tr("Named by","Désigné par"),render:x=>x.namedByName??tr("Name not shown","Nom non affiché")},
    {key:"state",label:tr("State","État"),render:x=><Badge tone={x.state==="ACTIVE"?"good":undefined}>{state(x)}</Badge>},
    {key:"end",label:tr("Change","Modifier"),render:x=>x.state==="ACTIVE"||x.state==="UPCOMING"?<button type="button" className="button-secondary" disabled={busy} aria-label={tr("End now","Terminer")+": "+name(x)} onClick={()=>{setError("");setDone("");setEnding(x);}}><X aria-hidden="true"/>{tr("End now","Terminer")}</button>:null}]}/>
  {read.data.total>read.data.items.length&&<p className="fnote">{tr("The latest "+read.data.items.length+" of "+read.data.total+" are shown.","Les "+read.data.items.length+" plus récentes sur "+read.data.total+" sont affichées.")}</p>}
  <InFrontDialog open={!!ending} onClose={()=>setEnding(null)} title={tr("End now","Terminer")} icon={X} lang={locale} busy={busy}>
   {ending&&<form className="form-stack" onSubmit={e=>{e.preventDefault();void send(PATH+"/"+ending.id+"/end",{expectedVersion:ending.version},tr("Ended.","Terminé."));}}>
    <p>{tr(name(ending)+" stops deciding for the director at once. What they already decided stays.",name(ending)+" cesse aussitôt de décider à la place du directeur. Ce qui est déjà décidé reste.")}</p>
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={tr("End now","Terminer")} icon={<X aria-hidden="true"/>} busy={busy}/></form>}
  </InFrontDialog>
  <InFrontDialog open={open} onClose={()=>setOpen(false)} title={tr("Name who stands in","Désigner le remplaçant")} icon={Plus} lang={locale} busy={busy}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();save();}}>
    <RequiredNote lang={locale}/>
    <FormSection legend={tr("Who and when","Qui et quand")} columns={2}>
     <Field lang={locale} label={tr("Person","Personne")} required hint={people.phase==="failed"?tr("The staff list could not be read.","La liste du personnel n’a pas pu être lue."):undefined} error={tried&&bad.who?tr("Choose a person.","Choisissez une personne."):null}>
      <select value={v.who} onChange={e=>set({who:e.target.value})}><option value="">{tr("Choose","Choisir")}</option>
       {people.entries.filter(p=>p.userRef&&p.userRef!==me).map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field>
     <Field lang={locale} label={tr("From","Du")} required error={tried&&bad.from?tr("Choose today or a later day.","Choisissez aujourd’hui ou un jour suivant."):null}><DateInput type="date" min={today} value={v.from} onChange={e=>set({from:e.target.value})}/></Field>
     <Field lang={locale} label={tr("To (last day, included)","Au (dernier jour inclus)")} required error={tried&&bad.to?tr("The last day is not before the first.","Le dernier jour ne précède pas le premier."):null}><DateInput type="date" min={v.from||today} value={v.to} onChange={e=>set({to:e.target.value})}/></Field>
     <Field lang={locale} label={tr("Reason","Motif")} required error={tried&&bad.why?tr("Give the reason (5 letters or more).","Indiquez le motif (5 lettres ou plus)."):null}><input type="text" maxLength={300} value={v.why} onChange={e=>set({why:e.target.value})}/></Field>
    </FormSection>
    <FormSection legend={tr("What they decide for the director","Ce qu’elle décide à la place du directeur")}>
     <div className="field-check"><label><input type="checkbox" checked={v.staff} onChange={e=>set({staff:e.target.checked})}/><span>{what("STAFF_CHANGES")}</span></label></div>
     <div className="field-check"><label><input type="checkbox" checked={v.leave} onChange={e=>set({leave:e.target.checked})}/><span>{what("LEAVE")}</span></label></div>
     {tried&&bad.what&&<p role="alert">{tr("Tick at least one.","Cochez au moins une case.")}</p>}
    </FormSection>
    {error&&<p role="alert">{error}</p>}
    <FormActions primary={tr("Save","Enregistrer")} icon={<Plus aria-hidden="true"/>} busy={busy}/>
   </form>
  </InFrontDialog>
 </>;
}
