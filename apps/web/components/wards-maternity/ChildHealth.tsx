"use client";
/**
 * Vaccines and growth of one child (V1300), the same block in the newborn records and in the patient record: doses given with their batch number, the doses
 * of the hospital's calendar still to give, and weight, height and head size with their curve. It shows what was measured and no reference curve or
 * judgement. The calendar is the hospital's own data (Settings); while it is empty the block says so and every dose can still be recorded.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {CircleX,FolderOpen,MessageSquareWarning,Printer,Ruler,Syringe} from "lucide-react";
import {maternity,readRefusal,refusal,type ChildMeasurement,type ChildVaccine,type ChildVaccines,type Page} from "../../lib/maternity/client";
import {dosesToGive} from "../../lib/maternity/child-health";
import {newIntentKey} from "../../lib/clinical-bff";
import {facilityDayOf,showDate} from "../../lib/facility-profile";
import {StateMessage} from "../dashboards/kit";
import {Card,Empty,Line,Table} from "../drawn-work/DrawnWork";
import {FormDialog,pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {paperTable,printNurse} from "../nursing/NursePrintSheet";
import type {Section} from "../print/print-doc";
import VitalsTrendChart from "../observations/VitalsTrendChart";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {PatientCombobox,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {WardShell} from "./WardShell";

type Open={form:"measure"}|{form:"dose";/** The dose of the row that was pressed; none: the next one of the calendar. */vaccine?:string;doseNumber?:number}|{form:"REACTION"|"ENTERED_IN_ERROR";record:string;what:string};
const MEASURES=[["weightKg","kg"],["heightCm","cm"],["headCm","cm"]] as const;
const BIRTH_CARE:Record<string,[string,string]>={BCG:["BCG","BCG"],POLIO_0:["Polio dose 0","Polio dose 0"],HEPATITIS_B:["Hepatitis B dose","Dose d’hépatite B"]};

/** Vaccines and growth of a child, with the forms to add an entry. first: the vaccine form opens at once on this dose. */
export function ChildHealth({patientId,lang,first,onSaved}:{patientId:string;lang:L;first?:{vaccine:string;doseNumber:number};/** After an entry was saved: the list around this record is read again. */onSaved?:()=>void}){
 const id=patientId.toLowerCase(),t=(en:string,fr:string)=>pick(lang,en,fr);
 const who=usePatientIdentities([patientId])[patientId],name=patientLabel(who,lang);
 const [vaccines,setVaccines]=useState<ChildVaccines|null>(null),[growth,setGrowth]=useState<Page<ChildMeasurement>|null>(null),[err,setErr]=useState<string|null>(null);
 const [open,setOpen]=useState<Open|null>(null),[intent,setIntent]=useState(""),[shown,setShown]=useState<typeof MEASURES[number][0]>("weightKg");
 const mayAdd=useMayRead("maternityForms");
 const load=useCallback(async(live:()=>boolean=()=>true)=>{
  const [v,g]=await Promise.all([maternity<ChildVaccines>("GET","children/"+id+"/vaccines"),maternity<Page<ChildMeasurement>>("GET","children/"+id+"/measurements")]);
  if(!live())return;
  setVaccines(v.ok?v.data:null);setGrowth(g.ok?g.data:null);const bad=[v,g].find(x=>!x.ok);setErr(bad&&!bad.ok?readRefusal(lang,bad):null);
 },[id,lang]);
 useEffect(()=>{let on=true;setVaccines(null);setGrowth(null);setOpen(null);void load(()=>on);return()=>{on=false;};},[load]);
 const today=facilityDayOf(Date.now())??new Date().toISOString().slice(0,10);
 const day=(d:string|null)=>d?showDate(d+"T12:00:00Z",lang):"—";
 const toGive=vaccines?dosesToGive(vaccines.calendar,vaccines.items,vaccines.atBirth,who?.dob??null,today):[];
 const measureWords:Record<string,string>={weightKg:t("Weight","Poids"),heightCm:t("Height","Taille"),headCm:t("Head size","Périmètre crânien")};
 const start=(o:Open)=>{setIntent(newIntentKey());setOpen(o);};
 // After the read above has begun (it closes any form), and once only: a list that is read again never opens the form a second time.
 const begun=useRef(false);
 useEffect(()=>{if(!first||begun.current||!mayAdd)return;begun.current=true;setIntent(newIntentKey());setOpen({form:"dose",...first});},[first,mayAdd]);
 const button=(label:string,I:typeof Syringe,o:Open,primary=false)=>mayAdd&&<button type="button" className={(primary?"button-primary":"button-secondary")+" b"} aria-haspopup="dialog" onClick={()=>start(o)}><I aria-hidden="true"/><span>{label}</span></button>;
 const wrong=(why:string)=><span key="x"><span className="pill warn">{t("Entered in error","Saisi par erreur")}</span> {why}</span>;
 const doseName=(v:{vaccine:string;doseNumber:number})=>v.vaccine+" · "+t("dose","dose")+" "+v.doseNumber;
 const doseCols=[t("Vaccine","Vaccin"),t("Given on","Donné le"),t("Batch number","Numéro de lot"),t("Next dose","Prochaine dose"),t("Reaction or note","Réaction ou note")];
 const doseCells=(v:ChildVaccine)=>[doseName(v),day(v.givenOn)+(v.givenElsewhere?" · "+t("given elsewhere","donné ailleurs"):""),v.lot??"—",day(v.nextDueOn),v.errorReason?wrong(v.errorReason):[v.reaction&&t("Reaction: ","Réaction : ")+v.reaction,v.note].filter(Boolean).join(" · ")||"—"];
 const birthCells=(b:ChildVaccines["atBirth"][number])=>[BIRTH_CARE[b.care]?.[lang==="fr"?1:0]??b.care,showDate(b.doneAt,lang),"—","—",t("Noted in the newborn care","Noté dans les soins du nouveau-né")];
 const growthCols=[t("Date","Date"),measureWords.weightKg+" (kg)",measureWords.heightCm+" (cm)",measureWords.headCm+" (cm)",t("Note","Note")];
 const growthCells=(g:ChildMeasurement)=>[day(g.measuredOn),g.weightKg==null?"—":String(g.weightKg),g.heightCm==null?"—":String(g.heightCm),g.headCm==null?"—":String(g.headCm),g.errorReason?wrong(g.errorReason):g.note??"—"];
 const unit=MEASURES.find(([k])=>k===shown)![1];
 const points=(growth?.items??[]).filter(g=>!g.errorReason&&g[shown]!=null).map(g=>({id:g.recordId,code:shown,value:String(Number(g[shown])),unit,measuredAt:g.measuredOn+"T12:00:00Z",status:"VERIFIED"}));
 const names=[...new Set([...(vaccines?.calendar??[]),...(vaccines?.items??[])].map(x=>x.vaccine))].sort();
 const fields:FieldSpec[]=open?.form==="dose"?[
   {name:"vaccine",label:t("Vaccine","Vaccin"),required:true,hint:names.length?t("Already used: ","Déjà utilisés : ")+names.join(", "):undefined,value:open.vaccine??toGive[0]?.vaccine},
   {name:"dose",label:t("Dose number (0 at birth)","Numéro de dose (0 à la naissance)"),type:"number",required:true,min:0,max:20,value:open.vaccine?String(open.doseNumber):toGive[0]?String(toGive[0].doseNumber):undefined},
   {name:"on",label:t("Given on","Donné le"),type:"date",required:true,value:today},
   {name:"lot",label:t("Batch number (on the vial)","Numéro de lot (sur le flacon)")},
   {name:"elsewhere",label:t("Given elsewhere, copied from the vaccination card","Donné ailleurs, recopié du carnet de vaccination"),type:"checkbox"},
   {name:"next",label:t("Next dose of this vaccine on","Prochaine dose de ce vaccin le"),type:"date"},
   {name:"note",label:t("Note","Note"),type:"textarea"}]
  :open?.form==="measure"?[
   {name:"on",label:t("Measured on","Mesuré le"),type:"date",required:true,value:today},
   ...MEASURES.map(([k,u])=>({name:k,label:measureWords[k]+" ("+u+")",type:"number" as const})),
   {name:"note",label:t("Note","Note"),type:"textarea"}]
  :[{name:"words",label:open?.form==="REACTION"?t("What was seen","Ce qui a été observé"):t("Why is this line wrong?","Pourquoi cette ligne est-elle fausse ?"),type:"textarea",required:true}];
 const n=(v:string)=>v===""?null:Number(v.replace(",","."));
 const submit=async(v:Record<string,string>):Promise<string|null>=>{
  if(!open)return null;
  const [path,body]=open.form==="dose"?["children/"+id+"/vaccines",{vaccine:v.vaccine,doseNumber:n(v.dose),givenOn:v.on,lot:v.lot||null,givenElsewhere:v.elsewhere==="1",nextDueOn:v.next||null,note:v.note||null}]
   :open.form==="measure"?["children/"+id+"/measurements",{measuredOn:v.on,weightKg:n(v.weightKg),heightCm:n(v.heightCm),headCm:n(v.headCm),note:v.note||null}]
   :["child-records/"+("record" in open?open.record:"")+"/marks",{kind:open.form,words:v.words}];
  const r=await maternity<unknown>("POST",path as string,{body:body as Record<string,unknown>,commandId:intent});
  if(!r.ok)return r.error==="already_recorded"?t("This dose is already on file for this child.","Cette dose est déjà enregistrée pour cet enfant."):refusal(lang,r);
  setOpen(null);onSaved?.();await load();return null;
 };
 const title=t("Vaccines and growth","Vaccins et croissance");
 const formTitle=!open?"":open.form==="dose"?t("Record a vaccine","Noter un vaccin"):open.form==="measure"?t("Record weight and height","Noter le poids et la taille"):open.form==="REACTION"?t("Reaction after a vaccine","Réaction après un vaccin"):t("Entered in error","Saisi par erreur");
 /** The paper: the doses given, the measurements, and one line for each measurement that was taken at least twice. Lines entered in error are left out. */
 const print=()=>{const kept=(growth?.items??[]).filter(g=>!g.errorReason);
  const lines=MEASURES.flatMap(([k,u]):Section[]=>{const of=kept.filter(g=>g[k]!=null).sort((a,b)=>a.measuredOn.localeCompare(b.measuredOn));
   return of.length<2?[]:[{type:"chart",kind:"line",title:measureWords[k]+" ("+u+")",points:of.map(g=>({label:day(g.measuredOn),value:Number(g[k])}))}];});
  printNurse({title,subject:[[t("Child","Enfant"),{text:name,strong:true}],...(who?.dob?[[t("Born","Né(e) le"),day(who.dob)] as [string,string]]:[])],
   sections:[paperTable(doseCols,[...(vaccines?.items??[]).filter(v=>!v.errorReason).map(v=>doseCells(v) as string[]),...(vaccines?.atBirth??[]).map(birthCells)],t("Vaccines","Vaccins")),
    paperTable(growthCols,kept.map(g=>growthCells(g) as string[]),t("Growth","Croissance")),...lines],
   warnings:growth?.truncated?[t("Only the 200 most recent are shown.","Seules les 200 plus récentes sont affichées.")]:undefined},lang);};
 return <WardShell><div data-child-health="">
  {err&&<StateMessage kind="unavailable" message={err} lang={lang} onRetry={()=>void load()} retryLabel={t("Try again","Réessayer")}/>}
  {!err&&!vaccines&&<StateMessage kind="loading" message={t("Loading…","Chargement…")} lang={lang}/>}
  {vaccines&&<Card id="child-vaccines" title={t("Vaccines","Vaccins")} actions={<>{button(t("Record a vaccine","Noter un vaccin"),Syringe,{form:"dose"},true)}<button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={!growth} onClick={print}><Printer aria-hidden="true"/><span>{t("Print","Imprimer")}</span></button></>}>
   <Line>{name}</Line>
   {vaccines.items.length+vaccines.atBirth.length===0?<Empty>{t("No vaccine is recorded for this child here.","Aucun vaccin n’est noté ici pour cet enfant.")}</Empty>:
    <Table caption={t("Vaccines","Vaccins")} cols={[...doseCols,""]} rows={[...vaccines.items.map(v=>({key:v.recordId,cells:[...doseCells(v),v.errorReason?"":<span key="a" className="cx-row">
      {button(t("Add reaction","Ajouter une réaction"),MessageSquareWarning,{form:"REACTION",record:v.recordId,what:doseName(v)})}{button(t("Entered in error","Saisi par erreur"),CircleX,{form:"ENTERED_IN_ERROR",record:v.recordId,what:doseName(v)})}</span>]})),
     ...vaccines.atBirth.map(b=>({key:b.care,cells:[...birthCells(b),""]}))]}/>}
   <h3>{t("Still to give","Encore à donner")}</h3>
   {vaccines.calendar.length===0?<Line>{t("The hospital has not entered its vaccine calendar yet, so the doses still to give are not listed. An administrator enters it in the settings.","L’hôpital n’a pas encore saisi son calendrier vaccinal : les doses à donner ne sont donc pas listées. Un administrateur le saisit dans les paramètres.")}</Line>:
    toGive.length===0?<Line>{t("Every dose of the hospital’s calendar is recorded.","Toutes les doses du calendrier de l’hôpital sont notées.")}</Line>:
    <Table caption={t("Still to give","Encore à donner")} cols={[t("Vaccine","Vaccin"),t("Due on","Prévu le"),t("State","État"),""]} rows={toGive.map(d=>({key:d.vaccine+d.doseNumber,cells:[doseName(d),d.dueOn?day(d.dueOn):t("Birth date not recorded","Date de naissance non renseignée"),
     d.late?<span key="l" className="pill warn">{t("Late","En retard")}</span>:t("Not due yet","Pas encore prévu"),button(t("Record a vaccine","Noter un vaccin"),Syringe,{form:"dose",vaccine:d.vaccine,doseNumber:d.doseNumber})]}))}/>}
  </Card>}
  {growth&&<Card id="child-growth" title={t("Growth","Croissance")} actions={<>{button(t("Record weight and height","Noter le poids et la taille"),Ruler,{form:"measure"},true)}
    <label className="fsel"><span>{t("Curve","Courbe")}</span><select value={shown} onChange={e=>setShown(e.target.value as typeof shown)}>{MEASURES.map(([k])=><option key={k} value={k}>{measureWords[k]}</option>)}</select></label></>}>
   {growth.items.length===0?<Empty>{t("No weight or height is recorded for this child here.","Aucun poids ni taille n’est noté ici pour cet enfant.")}</Empty>:<>
    <VitalsTrendChart rows={points} locale={lang} words={{title:measureWords[shown],note:t("Recorded measurements only. No reference curve is shown.","Mesures notées uniquement. Aucune courbe de référence n’est affichée."),none:t("Nothing to draw for this measurement.","Rien à tracer pour cette mesure.")}}/>
    <Table caption={t("Growth","Croissance")} cols={[...growthCols,""]} rows={growth.items.map(g=>({key:g.recordId,cells:[...growthCells(g),g.errorReason?"":button(t("Entered in error","Saisi par erreur"),CircleX,{form:"ENTERED_IN_ERROR",record:g.recordId,what:day(g.measuredOn)})]}))}/>
    {growth.truncated&&<Line>{t("Only the 200 most recent are shown.","Seules les 200 plus récentes sont affichées.")}</Line>}</>}
  </Card>}
  {open&&<FormDialog title={formTitle} intro={"what" in open?open.what:name} ok={t("Save","Enregistrer")} close={t("Close","Fermer")} lang={lang} fields={fields} onSubmit={submit} onClose={()=>setOpen(null)}/>}
 </div></WardShell>;
}

/** The newborn page: children whose next dose is due and not on file, and a child of any age opened by name or record number. */
export function ChildVaccinesDue({lang}:{lang:L}){
 const t=(en:string,fr:string)=>pick(lang,en,fr);
 const [due,setDue]=useState<Page<ChildVaccine>|null>(null),[err,setErr]=useState<string|null>(null),[child,setChild]=useState("");
 /** The dose of the row that was pressed: its form opens at once. n: a second press on the same row opens it again. */
 const [asked,setAsked]=useState<{vaccine:string;doseNumber:number;n:number}|null>(null),mayAdd=useMayRead("maternityForms"),[saved,setSaved]=useState(0);
 useEffect(()=>{let live=true;void maternity<Page<ChildVaccine>>("GET","vaccines-due").then(r=>{if(!live)return;setDue(r.ok?r.data:null);setErr(r.ok?null:readRefusal(lang,r));});return()=>{live=false;};},[lang,child,saved]);
 const names=usePatientIdentities((due?.items??[]).map(x=>x.patientId));
 return <><Card id="child-due" title={t("Child vaccines due","Vaccins d’enfants à donner")}>
   <PatientCombobox id="child-pick" value={child} onChange={v=>{setAsked(null);setChild(v);}} lang={lang} label={t("Child","Enfant")}/>
   {err?<StateMessage kind="unavailable" message={err} lang={lang} onRetry={()=>setSaved(x=>x+1)} retryLabel={t("Try again","Réessayer")}/>:due&&(due.items.length===0?<Empty>{t("No child has a dose that is due and not given.","Aucun enfant n’a de dose prévue et non donnée.")}</Empty>:
    <Table caption={t("Child vaccines due","Vaccins d’enfants à donner")} cols={[t("Child","Enfant"),t("Last dose","Dernière dose"),t("Next dose was due on","Prochaine dose prévue le"),""]} rows={due.items.map(x=>({key:x.recordId,cells:[<b key="n">{patientLabel(names[x.patientId],lang)}</b>,
     x.vaccine+" · "+x.doseNumber,showDate(x.nextDueOn+"T12:00:00Z",lang),<span key="o" className="cx-row">{mayAdd&&<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setAsked(a=>({vaccine:x.vaccine,doseNumber:x.doseNumber+1,n:(a?.n??0)+1}));setChild(x.patientId);}}><Syringe aria-hidden="true"/><span>{t("Record a vaccine","Noter un vaccin")}</span></button>}
      <button type="button" className="button-secondary b" aria-pressed={child===x.patientId} onClick={()=>{setAsked(null);setChild(x.patientId);}}><FolderOpen aria-hidden="true"/><span>{t("Open","Ouvrir")}</span></button></span>]}))}/>)}
   {due?.truncated&&<Line>{t("The list is longer than one page: the oldest are shown.","La liste dépasse une page : les plus anciennes sont affichées.")}</Line>}
  </Card>{child&&<ChildHealth key={child+(asked?.n??"")} patientId={child} lang={lang} first={asked??undefined} onSaved={()=>setSaved(x=>x+1)}/>}</>;
}
