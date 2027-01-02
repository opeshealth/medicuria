"use client";
/** The connection to the image archive and to the scanners' worklist. It is one document: an approved version replaces all of it, so every value is sent,
 * also the scanner names that the imaging page does not show. */
import {Plus,Send,Trash2} from "lucide-react";
import {useState} from "react";
import {ARCHIVE_FIELDS,ARCHIVE_NUMBERS,archiveProposal,stationsOf,type Station} from "../../../../lib/facility-configuration/medicine-settings";
import {Field,FormActions,FormError,FormSection} from "../../../dashboards/kit";
import {words} from "../parts";
import type {Locale} from "../../text";
import {Outcome,Unread,Versions,Warn,formStyles,useRead,useSend,type FormProps} from "./governed";

const API="/api/imaging/proxy/config";
type Stored={configId:string;version:number;status:string;content:Record<string,string|number>;draftedBy?:string;draftedByMe?:boolean};
type Read={items:Stored[];credentials:Record<string,boolean>};
const NAMES:Record<string,[string,string]>={viewerUrl:["Viewer address (https)","Adresse de la visionneuse (https)"],dicomwebUrl:["Image archive address (https)","Adresse de l’archive d’images (https)"],patientIdIssuer:["Issuer of patient numbers","Émetteur des numéros de patient"],
 launchSeconds:["Time to open the viewer (seconds)","Délai d’ouverture de la visionneuse (secondes)"],sessionSeconds:["Viewer session (seconds)","Session de la visionneuse (secondes)"],worklistUrl:["Scanner worklist address (https)","Adresse de la liste de travail (https)"],
 worklistZone:["Time zone of the scanners","Fuseau horaire des scanners"],worklistStationAeTitles:["Scanner name for each room","Nom du scanner de chaque salle"]};
const KEYS:Record<string,[string,string]>={archiveToken:["Image archive access key","Clé d’accès à l’archive d’images"],launchKey:["Viewer signing key","Clé de signature de la visionneuse"],worklistToken:["Scanner worklist access key","Clé d’accès à la liste de travail"]};
export function ImageArchive({s,locale,onSaved}:FormProps){
 const {answer,load}=useRead<Read>(API+"/pacs-connections");
 // Kept here, so that "Approved" is still said when the form opens again on the new values.
 const io=useSend(locale,()=>{void load();onSaved();});
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const active=answer.data.items.find(x=>x.status==="ACTIVE");
 return <ArchiveForm key={active?.configId??"none"} asked={s.key.replace("m12.pacs.","")} active={active} read={answer.data} locale={locale} io={io}/>;
}
function ArchiveForm({asked,active,read,locale,io}:{asked:string;active?:Stored;read:Read;locale:Locale;io:ReturnType<typeof useSend>}){
 const tr=words(locale),{busy,done,error,setError,run}=io;
 const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(Object.entries(active?.content??{}).map(([k,v])=>[k,String(v)])));
 const [stations,setStations]=useState<Station[]>(()=>stationsOf(active?.content.worklistStationAeTitles)),[bad,setBad]=useState("");
 const zones=typeof Intl.supportedValuesOf==="function"?Intl.supportedValuesOf("timeZone"):[];
 const submit=()=>{
  const made=archiveProposal(values,stations);
  if("bad" in made){setBad(made.bad);setError(tr("Check: ","Vérifiez : ")+tr(...(NAMES[made.bad]??NAMES.worklistStationAeTitles))+". "+tr("The two addresses of the viewer go together, and so do the worklist address and its time zone.","Les deux adresses de la visionneuse vont ensemble, de même que l’adresse de la liste de travail et son fuseau horaire."));return;}
  setBad("");void run(tr("Sent. It applies once a second person has approved it.","Envoyé. Les valeurs s’appliquent après l’approbation d’une seconde personne."),API,made.body,true);
 };
 const box=(f:string)=>{const range=ARCHIVE_NUMBERS[f];return <Field key={f} lang={locale} label={tr(...NAMES[f])} error={bad===f?tr("Check this value.","Vérifiez cette valeur."):null} hint={range?range[0]+" – "+range[1]:undefined} wide={f===asked||f.endsWith("Url")}>
  <input type={f.endsWith("Url")?"url":"text"} inputMode={range?"numeric":undefined} list={f==="worklistZone"?"m12-zones":undefined} value={values[f]??""} maxLength={500} spellCheck={false} autoComplete="off" onChange={e=>setValues({...values,[f]:e.target.value})}/></Field>;};
 const set=(i:number,change:Partial<Station>)=>setStations(stations.map((r,at)=>at===i?{...r,...change}:r));
 const waits=read.items.some(x=>x.status==="DRAFT");
 return <div className={formStyles.stack}>
  <Warn>{active?tr("An approved version replaces the whole connection: a box left empty is switched off.","Une version approuvée remplace toute la connexion : une case laissée vide est désactivée.")
   :tr("The addresses given at installation apply now and are not shown here. The first approved version replaces all of them, so fill in every address the hospital uses.","Les adresses données à l’installation s’appliquent et ne sont pas affichées ici. La première version approuvée les remplace toutes : remplissez chaque adresse utilisée par l’hôpital.")}</Warn>
  {waits&&<p className={formStyles.note}>{tr("A change already waits below. The last one approved is the one that applies.","Un changement attend déjà ci-dessous. Le dernier approuvé est celui qui s’applique.")}</p>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <FormSection legend={tr("Image viewer","Visionneuse d’images")} columns={2}>{ARCHIVE_FIELDS.slice(0,5).map(box)}</FormSection>
   <FormSection legend={tr("Scanner worklist","Liste de travail des scanners")} columns={2}>{ARCHIVE_FIELDS.slice(5).map(box)}<datalist id="m12-zones">{zones.map(z=><option key={z} value={z}/>)}</datalist></FormSection>
   <fieldset className="form-section"><legend>{tr(...NAMES.worklistStationAeTitles)}</legend>
    <ul className={formStyles.lines}>{stations.map((r,i)=><li key={i} className={formStyles.line}>
     <label>{tr("Room or station","Salle ou poste")}<input value={r.station} maxLength={80} autoComplete="off" aria-invalid={bad==="stations"||undefined} aria-describedby={bad==="stations"?"image-archive-said":undefined} onChange={e=>set(i,{station:e.target.value})}/></label>
     <label>{tr("Name on the scanner (16 characters)","Nom sur le scanner (16 caractères)")}<input value={r.title} maxLength={16} autoComplete="off" aria-invalid={bad==="stations"||undefined} aria-describedby={bad==="stations"?"image-archive-said":undefined} onChange={e=>set(i,{title:e.target.value})}/></label>
     <button type="button" className="button-secondary" aria-label={tr("Remove","Retirer")+": "+(r.station||String(i+1))} onClick={()=>setStations(stations.filter((_,at)=>at!==i))}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button></li>)}</ul>
    <div className={formStyles.buttons}><button type="button" className="button-secondary" onClick={()=>setStations([...stations,{station:"",title:""}])}><Plus aria-hidden="true"/>{tr("Add a scanner","Ajouter un scanner")}</button></div>
   </fieldset>
   <div id="image-archive-said"><FormError message={error||null}/></div>
   <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  <Outcome done={done} error=""/>
  <p className={formStyles.note}>{Object.entries(read.credentials??{}).map(([k,v])=>tr(...(KEYS[k]??[k,k]))+": "+(v?tr("set","définie"):tr("not set","non définie"))).join(" · ")}</p>
  <Versions locale={locale} busy={busy} standard={tr("No version is approved: the installation settings apply.","Aucune version approuvée : les réglages de l’installation s’appliquent.")}
   versions={read.items.filter(x=>x.status!=="RETIRED").map(x=>({id:x.configId,state:x.status==="ACTIVE"?"inForce" as const:"waiting" as const,by:x.draftedBy,mine:x.draftedByMe===true,lines:Object.entries(x.content).map(([k,v])=>tr(...(NAMES[k]??[k,k]))+": "+v)}))}
   approve={id=>run(tr("Approved. It is in force.","Approuvé. C’est en vigueur."),`${API}/${id}/approve`,{})}/>
 </div>;
}
