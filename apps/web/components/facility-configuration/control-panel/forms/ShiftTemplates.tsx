"use client";
/** The shifts a roster is made of: the list, and a new shift by its name, start and length. */
import {Archive,Plus,RotateCcw} from "lucide-react";
import {useState} from "react";
import {shiftTemplateBody,WIDEST_SHIFT} from "../../../../lib/facility-configuration/office-forms";
import {useFacilityNumber} from "../../../../lib/settings/use-facility-codes";
import {Badge,Field,FormActions,FormSection,InFrontDialog,RequiredNote,WorklistTable} from "../../../dashboards/kit";
import {HeadAction,PanelHead} from "../../../ui/PanelHead";
import {words} from "../parts";
import {Outcome,Unread,formStyles as styles,useRead,useSend,useSure,type FormProps} from "./governed";
import {DateInput} from "../../../ui/DateInput";

type Shift={id:string;code:string;startTime:string;durationMinutes:number;retired?:boolean};
const SETTINGS="/api/hr/proxy/facility-settings",PATH="/api/hr/proxy/shift-templates",EMPTY={name:"",start:"",hours:null as string|null,minutes:null as string|null};

export function ShiftTemplates({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<Shift[]>(PATH);
 const [typed,setV]=useState(EMPTY),[tried,setTried]=useState(false);
 /** The form of a new shift: open in front of the list, from the button above it. */
 const [adding,setAdding]=useState(false);
 const shortest=useFacilityNumber(SETTINGS,"shift_min_minutes"),longest=useFacilityNumber(SETTINGS,"shift_max_minutes"),limits={min:shortest??WIDEST_SHIFT.min,max:longest??WIDEST_SHIFT.max};
 // The length starts from the hospital's setting (8 hours while it is not read), until somebody types another.
 const usual=useFacilityNumber(SETTINGS,"shift_template_minutes"),v={...typed,hours:typed.hours??(usual===null?"8":String(Math.floor(usual/60))),minutes:typed.minutes??(usual===null?"0":String(usual%60))};
 const {busy,done,error,run}=useSend(locale,()=>{void load();onSaved();});
 const {sure,dialog}=useSure(locale);
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const set=(x:Partial<typeof typed>)=>setV({...typed,...x}),body=shiftTemplateBody(v,limits);
 const long=(m:number)=>m<60?m+" min":Math.floor(m/60)+" h"+(m%60?" "+m%60+" min":"");
 const nameBad=tried&&!/^[A-Za-z0-9_-]{1,32}$/.test(v.name.trim()),startBad=tried&&!v.start;
 const save=async()=>{setTried(true);if(body&&await run(tr("The shift is added. Rosters can use it now.","Le poste est ajouté. Les plannings peuvent l’utiliser."),PATH,body)){setV(EMPTY);setTried(false);setAdding(false);}};
 /** Nothing is deleted: a retired shift stays on the rosters that already have it. */
 const turn=async(x:Shift)=>{
  const back=x.retired===true;
  if(await sure(back?{title:tr("Bring this shift back?","Remettre ce poste en usage ?"),message:tr("Rosters can use it again.","Les plannings pourront de nouveau l’utiliser."),confirmLabel:tr("Bring back","Remettre en usage"),cancelLabel:tr("Cancel","Annuler")}
   :{title:tr("Retire this shift?","Retirer ce poste ?"),message:tr("It is offered for no new shift. Rosters that already have it keep it, and it can be brought back.","Il n’est plus proposé pour de nouveaux postes. Les plannings qui l’ont déjà le gardent, et il peut être remis en usage."),confirmLabel:tr("Retire","Retirer"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))
   await run(x.code+": "+(back?tr("in use again.","de nouveau en usage."):tr("retired.","retiré.")),PATH+"/"+x.id+(back?"/activate":"/retire"),{});
 };
 return <div className={styles.stack}>
  <PanelHead actions={<HeadAction primary hook="shift-template-add" label={tr("New shift","Nouveau poste")} icon={Plus} onClick={()=>{setTried(false);setAdding(true);}}/>}>{null}</PanelHead>
  {!adding&&<Outcome done={done} error={error}/>}
  <WorklistTable<Shift> caption={tr("Shifts of the roster","Postes du planning")} rows={answer.data} rowKey={x=>x.id}
   state={answer.data.length?undefined:{kind:"empty",message:tr("No shift yet. Add the first one with the button above.","Aucun poste. Ajoutez le premier avec le bouton ci-dessus.")}}
   columns={[{key:"code",label:tr("Shift","Poste"),render:x=>x.code},{key:"start",label:tr("Starts at","Commence à"),render:x=>x.startTime.slice(0,5)},{key:"long",label:tr("Length","Durée"),render:x=>long(x.durationMinutes)},
    {key:"state",label:tr("State","État"),render:x=><Badge tone={x.retired?undefined:"good"}>{x.retired?tr("Retired","Retiré"):tr("In use","En usage")}</Badge>},
    {key:"change",label:tr("Change","Modifier"),render:x=><button type="button" className="button-secondary" disabled={busy} aria-label={(x.retired?tr("Bring back","Remettre en usage"):tr("Retire","Retirer"))+": "+x.code} onClick={()=>void turn(x)}>{x.retired?<RotateCcw aria-hidden="true"/>:<Archive aria-hidden="true"/>}{x.retired?tr("Bring back","Remettre en usage"):tr("Retire","Retirer")}</button>}]}/>
  <InFrontDialog open={adding} onClose={()=>setAdding(false)} title={tr("New shift","Nouveau poste")} icon={Plus} lang={locale} busy={busy}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={locale}/>
   <FormSection legend={tr("New shift","Nouveau poste")} columns={2}>
    <Field lang={locale} label={tr("Short name","Nom court")} required hint={tr("For example NIGHT. Letters without accents, digits, - and _.","Par exemple NUIT. Lettres sans accent, chiffres, - et _.")} error={nameBad?tr("Use 1 to 32 letters without accents, digits, - or _.","Utilisez 1 à 32 lettres sans accent, chiffres, - ou _."):null}><input value={v.name} maxLength={32} autoComplete="off" onChange={e=>set({name:e.target.value})}/></Field>
    <Field lang={locale} label={tr("Starts at","Commence à")} required error={startBad?tr("Choose the start time.","Choisissez l’heure de début."):null}><DateInput type="time" value={v.start} onChange={e=>set({start:e.target.value})}/></Field>
    <Field lang={locale} label={tr("Hours","Heures")} required error={tried&&!body&&!nameBad&&!startBad?tr("A shift lasts from "+long(limits.min)+" to "+long(limits.max)+".","Un poste dure de "+long(limits.min)+" à "+long(limits.max)+"."):null}><input type="number" min={0} max={Math.floor(limits.max/60)} value={v.hours} onChange={e=>set({hours:e.target.value})}/></Field>
    <Field lang={locale} label={tr("Minutes","Minutes")}><input type="number" min={0} max={59} value={v.minutes} onChange={e=>set({minutes:e.target.value})}/></Field>
   </FormSection>
   {adding&&<Outcome done="" error={error}/>}
   <FormActions primary={tr("Add the shift","Ajouter le poste")} icon={<Plus aria-hidden="true"/>} busy={busy}/>
  </form>
  </InFrontDialog>
  {dialog}
 </div>;
}
