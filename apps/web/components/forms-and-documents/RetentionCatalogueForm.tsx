"use client";
/** How long each kind of document is kept, inside the archive page. Calls the document service; one person writes a period, another approves it. */
import {uuidV4} from "../../lib/uuid";
import {stateLabel} from "../../lib/clinical/server-message";
import {Archive,Check,Save} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {OperationsError,call,callOnce,message} from "./TemplateFrame";
import {retentionFields} from "../../lib/forms-and-documents/retention";
import {UnreadList} from "../app-shell/ListRead";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
/**
 * M31-S06 retention periods. A retention code is an M31 RETENTION_CODE item: draft, approval by a DIFFERENT person (setting M31 retention_needs_second_person), publication into the catalogue,
 * retirement. operations-core enforces the permissions, the independent approval, the optimistic version and the audit; the catalogue table refuses a
 * publisher who also created the code while that setting is on. No period or legal basis is suggested: the hospital enters them from its records policy.
 */
type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,unknown>};
const text={
 en:{title:"Retention periods",intro:"A new retention code is used only after it is approved (by another person, unless the hospital settings allow the same one) and published. Documents keep the code they were signed with.",
  code:"Retention code",months:"Period (months, 1 to 1200)",basis:"Legal or policy basis (reference)",label:"Name",create:"Save draft",approve:"Approve",publish:"Publish",retire:"Retire",
  none:"No retention code yet.",status:"Status",ok:"Saved.",invalid:"Check the values: code letters, digits and . _ : / - ; period 1 to 1200 months; a basis reference.",
  states:{DRAFT:"Draft",APPROVED:"Approved, not yet in use",PUBLISHED:"In use",RETIRED:"Retired"} as Record<string,string>},
 fr:{title:"Durées de conservation",intro:"Un nouveau code de conservation n'est utilisé qu'après son approbation (par une autre personne, sauf si les paramètres de l'hôpital permettent la même) et sa publication. Les documents gardent le code avec lequel ils ont été signés.",
  code:"Code de conservation",months:"Durée (mois, 1 à 1200)",basis:"Fondement légal ou de politique (référence)",label:"Nom",create:"Enregistrer le brouillon",approve:"Approuver",publish:"Publier",retire:"Retirer",
  none:"Aucun code de conservation pour l'instant.",status:"État",ok:"Enregistré.",invalid:"Vérifiez les valeurs : code en lettres, chiffres et . _ : / - ; durée de 1 à 1200 mois ; une référence de fondement.",
  states:{DRAFT:"Brouillon",APPROVED:"Approuvé, pas encore en usage",PUBLISHED:"En usage",RETIRED:"Retiré"} as Record<string,string>},
};
const NEXT:Record<string,"APPROVE"|"PUBLISH"|"RETIRE">={DRAFT:"APPROVE",APPROVED:"PUBLISH",PUBLISHED:"RETIRE"};
export function RetentionCatalogueForm({lang,onSaved}:{lang:"en"|"fr";onSaved?:()=>void}){
 const t=text[lang];
 const [items,setItems]=useState<Item[]>([]),[f,setF]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [read,setRead]=useState<{status:number;code:string}|"reading"|"ok">("reading");
 const load=useCallback(async()=>{try{const all=await call<Item[]>("M31/items");setItems(all.filter(i=>i.recordType==="RETENTION_CODE"));setRead("ok");}catch(e){setRead({status:e instanceof OperationsError?e.status:0,code:e instanceof Error?e.message:""});setNotice(message(e));}},[]);
 useEffect(()=>{void load();},[load]);
 const run=async(work:()=>Promise<unknown>)=>{if(busy)return;setBusy(true);setNotice("");try{await work();setNotice(t.ok);await load();onSaved?.();}catch(e){setNotice(message(e,lang));}finally{setBusy(false);}};
 const create=()=>{
  const fields=retentionFields(f);
  if(!fields){setNotice(t.invalid);return;}
  void run(()=>callOnce("M31/items",{method:"POST",body:{recordType:"RETENTION_CODE",fields,commandId:uuidV4()}}));
 };
 const step=(i:Item)=>{const action=NEXT[i.status];if(!action)return;
  const keep=action==="RETIRE"?{}:{retentionCode:i.fields.retentionCode,retentionPeriodMonths:i.fields.retentionPeriodMonths,reviewBasisRef:i.fields.reviewBasisRef};
  void run(()=>callOnce("M31/items/"+i.id+"/transitions",{method:"POST",body:{action,expectedVersion:i.version,commandId:uuidV4(),fields:keep}}));};
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const label={APPROVE:t.approve,PUBLISH:t.publish,RETIRE:t.retire};
 return <section className={styles.opsPanel} aria-labelledby="m31-retention-h">
  <h3 id="m31-retention-h">{t.title}</h3><p>{t.intro}</p>
  <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();create();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.title} columns={2}>
    <Field lang={lang} label={t.label}><input value={f.title??""} maxLength={160} onChange={set("title")}/></Field>
    <Field lang={lang} label={t.code} required><input value={f.code??""} maxLength={160} onChange={set("code")}/></Field>
    <Field lang={lang} label={t.months} required><input inputMode="numeric" value={f.months??""} onChange={set("months")}/></Field>
    <Field lang={lang} label={t.basis} required><input value={f.basis??""} maxLength={160} onChange={set("basis")}/></Field>
   </FormSection>
   <FormActions primary={t.create} primaryClassName={styles.opsPrimary} icon={<Save aria-hidden="true"/>} busy={busy}/>
  </form>
  {read!=="ok"?<UnreadList failure={read==="reading"?null:read} reading={read==="reading"}/>:items.length===0?<p>{t.none}</p>:<div className={styles.opsTableWrap}><table className={styles.opsTable}>
   <thead><tr><th scope="col">{t.code}</th><th scope="col">{t.months}</th><th scope="col">{t.basis}</th><th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
   <tbody>{items.map(i=><tr key={i.id}><td>{String(i.fields.retentionCode??"")}</td><td>{String(i.fields.retentionPeriodMonths??"")}</td><td>{String(i.fields.reviewBasisRef??"")}</td>
    <td>{t.states[i.status]??stateLabel(i.status,lang)}</td><td>{NEXT[i.status]&&<button type="button" className={actions.secondary} disabled={busy} onClick={()=>step(i)}>{i.status==="PUBLISHED"?<Archive aria-hidden="true"/>:<Check aria-hidden="true"/>}{label[NEXT[i.status]]}</button>}</td></tr>)}</tbody></table></div>}
 </section>;
}
