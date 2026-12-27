"use client";
/** What each insurer covers, needs permission for, and accepts as a reason to appeal. A rule waits for a second person, and changes only while the insurer is suspended. */
import {useState} from "react";
import {CURRENCY_RULES,word,ruleLine,type FormField,type Row} from "../../../../lib/facility-configuration/money-lists";
import {valueAt} from "../../../../lib/facility-configuration/facility-settings";
import {payerRuleBody} from "../../../../lib/insurance/settings";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {Field,StateMessage} from "../../../dashboards/kit";
import {words} from "../parts";
import {Unread,formStyles,useRead,type FormProps} from "./governed";
import {ListEditor,type Show} from "./ListEditor";
import {useSteps} from "./use-steps";

const BASE="/api/insurance/proxy/";
export function PayerRules({s,locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<Row[]>(BASE+"payers?limit=100"),[id,setId]=useState("");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 if(answer.data.length===0)return <StateMessage kind="empty" message={tr("No insurer is recorded yet. Add one on the page Insurers and rules.","Aucun assureur n’est encore enregistré. Ajoutez-en un dans la page Assureurs et règles.")}/>;
 const payer=answer.data.find(p=>p.id===id)??answer.data[0];
 return <div className={formStyles.stack}>
  <Field lang={locale} label={tr("Insurer","Assureur")}><select value={String(payer.id)} onChange={e=>setId(e.target.value)}>{answer.data.map(p=><option key={String(p.id)} value={String(p.id)}>{String(p.name??p.code??"")}</option>)}</select></Field>
  <Rules key={String(payer.id)} s={s} payer={payer} locale={locale} onSaved={onSaved}/>
 </div>;
}
/** The rules of one insurer. */
function Rules({s,payer,locale,onSaved}:{s:FormProps["s"];payer:Row;locale:FormProps["locale"];onSaved:()=>void}){
 const tr=words(locale),me=useCurrentStaff(),{answer,load}=useRead<Row[]>(BASE+"rules/"+payer.id),known=useRead<unknown>("/api/billing-and-cashier/proxy/settings");
 const {proposes,decides}=useSteps(s);
 const [show,setShow]=useState<Show>("on"),rows=answer?.ok?answer.data:[],suspended=payer.status!=="ACTIVE";
 // The names of the code lists are a setting of the hospital; those a rule already uses stay offered.
 const set=known.answer?.ok?valueAt(known.answer.data,"settings.key=insurance_code_systems.value"):undefined;
 const systems=[...new Set([...(Array.isArray(set)?set as {en:string}[]:[]).map(x=>x.en),...rows.map(r=>String(r.code_system)),...CURRENCY_RULES])].filter(x=>/^[A-Za-z0-9_.-]{1,40}$/.test(x));
 const fields:FormField[]=[{name:"kind",label:tr("What the rule says","Ce que dit la règle"),type:"select",options:["CODE","AUTH_REQUIRED","APPEAL_GROUND"].map(value=>({value,label:word(value,locale)}))},
  {name:"system",label:tr("Code list","Liste de codes"),type:"select",options:systems.map(value=>({value,label:value==="CURRENCY"?tr("Currency","Devise"):value})),optional:true,hint:tr("Not needed for a reason to appeal.","Inutile pour un motif de recours.")},
  {name:"code",label:tr("Code","Code"),type:"text",max:64,hint:tr("Letters, digits, dot, dash or underscore.","Lettres, chiffres, point, tiret ou soulignement.")},{name:"description",label:tr("In words","En toutes lettres"),type:"text",max:240,optional:true},
  {name:"free",label:tr("Permission is not needed for this code","Accord préalable non nécessaire pour ce code"),type:"tick"}];
 return <ListEditor locale={locale} answer={answer} retry={()=>void load()} lines={rows.map(r=>ruleLine(r,String(payer.name??payer.code??""),locale,me))} show={show} onShow={setShow} fields={fields} start={{kind:"CODE"}} canAdd={proposes&&suspended}
  note={suspended?tr("A new rule waits until another person approves it.","Une nouvelle règle attend l’approbation d’une autre personne."):tr("This insurer is in use. Its rules change only while it is suspended, on the page Insurers and rules.","Cet assureur est en service. Ses règles ne changent que pendant une suspension, dans la page Assureurs et règles.")}
  addLabel={tr("Add a rule","Ajouter une règle")} make={v=>{
   const body=payerRuleBody({kind:v.kind,system:v.kind==="APPEAL_GROUND"?"APPEAL":v.system??"",code:v.code??"",description:v.description??"",auth:v.free==="1"?"false":"true"});
   return body?{path:BASE+"rule-add/"+payer.id,body}:{bad:!v.kind?"kind":v.kind!=="APPEAL_GROUND"&&!v.system?"system":"code"};}}
  approve={!decides?undefined:{ask:tr("Claims follow it from then on.","Les demandes la suivent dès lors."),steps:l=>[{path:BASE+"rule-review/"+l.id,body:{decision:"APPROVED"}}]}}
  refuse={!decides?undefined:{why:true,ask:tr("It will not be used.","Elle ne sera pas utilisée."),steps:(l,reason)=>[{path:BASE+"rule-review/"+l.id,body:{decision:"REFUSED",reason}}]}}
  end={suspended?{label:tr("End","Terminer"),ask:tr("Claims no longer follow it.","Les demandes ne la suivent plus."),steps:l=>[{path:BASE+"rule-retire/"+l.id,body:{}}]}:undefined}
  sent={tr("Sent. Another person approves it before it is used.","Envoyé. Une autre personne l’approuve avant son application.")} onDone={()=>{void load();onSaved();}}/>;
}
