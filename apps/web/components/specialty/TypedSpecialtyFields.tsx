"use client";
/**
 * Fields of the typed specialty forms (M17), drawn from the form's own definition. A field the person may not read is said to be so and its value is
 * not shown.
 */
import {DateInput} from "../ui/DateInput";
import {Eye,EyeOff,Plus,Trash2} from "lucide-react";
import {useState} from "react";
import {VALUE_STATES,permittedChoice,type Node,type Field,type Answer,type Choice,type Locale,type Label} from "../../lib/specialty/typed-form";
import styles from "./specialty-clinical.module.css";
type Access="allowed"|"denied"|"unavailable";
type Props={contextKey:string;fields:Field[];answers:Record<string,Answer>;language:Locale;disabled?:boolean;
 access:Record<string,Access>;labels:Record<string,Label>;choices:Record<string,Choice[]|undefined>;
 onChange:(id:string,value:Answer)=>void};
const T={en:{state:"Value state",reason:"Reason",add:"Add row",remove:"Remove row",yes:"Yes",no:"No",reveal:"Open restricted field",hide:"Hide restricted field",unavailable:"Approved definition or source unavailable.",denied:"Access not available.",offset:"Use an ISO timestamp with its UTC offset.",choose:"Choose"},fr:{state:"État de la valeur",reason:"Motif",add:"Ajouter une ligne",remove:"Retirer la ligne",yes:"Oui",no:"Non",reveal:"Ouvrir le champ restreint",hide:"Masquer le champ restreint",unavailable:"Définition approuvée ou source indisponible.",denied:"Accès indisponible.",offset:"Utilisez un horodatage ISO avec son décalage UTC.",choose:"Choisir"}};
/** Editor of one value of a typed form, in groups at most five levels deep. */
function NodeEditor({node,value,onChange,path,label,config,depth=0,schemaPath=path}:{node:Node;value:unknown;onChange:(v:unknown)=>void;path:string;label:string;config:Props;depth?:number;schemaPath?:string}){
 const lang=config.language,t=T[lang],id='typed-'+path;
 if(depth>5)return <p role="alert">{t.unavailable}</p>;
 const input=(control:React.ReactNode)=><label className={styles.field} htmlFor={id}>{label}{control}</label>;
 switch(node.kind){
  case "TEXT":return input(<textarea id={id} rows={4} maxLength={node.maxLength} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/>);
  case "DECIMAL":return input(<input id={id} inputMode="decimal" autoComplete="off" value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/>);
  case "DATE":return input(<DateInput id={id} type="date" value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/>);
  case "INSTANT":return input(<><input id={id} type="text" autoComplete="off" aria-describedby={id+'-hint'} value={typeof value==="string"?value:""} onChange={e=>onChange(e.target.value)}/><span id={id+'-hint'}>{t.offset}</span></>);
  case "BOOLEAN":case "ENUM":{
   const options=node.kind==="BOOLEAN"?[{key:'true',label:t.yes,value:true},{key:'false',label:t.no,value:false}]:(node.values??[]).map(v=>({key:v,label:config.labels[schemaPath+'.'+v]?.[lang]??null,value:v}));
   if(options.some(v=>!v.label))return <p role="status">{label}: {t.unavailable}</p>;
   return input(<select id={id} value={value===undefined?'':String(value)} onChange={e=>onChange(options.find(v=>v.key===e.target.value)?.value)}><option value="">{t.choose}</option>{options.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select>);
  }
  case "CODE":case "REF":{
   const source=config.choices[schemaPath];if(!source)return <p role="status">{label}: {t.unavailable}</p>;
   const options=source.filter(o=>permittedChoice(node,o.value));
   return input(<select id={id} value={options.find(o=>JSON.stringify(o.value)===JSON.stringify(value))?.key??''} onChange={e=>onChange(options.find(o=>o.key===e.target.value)?.value)}><option value="">{t.choose}</option>{options.map(o=><option key={o.key} value={o.key}>{o.label[lang]}</option>)}</select>);
  }
  case "OBJECT":{
   const record=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
   return <fieldset className={styles.typedGroup}><legend>{label}</legend>{Object.entries(node.properties??{}).map(([key,child])=>{
    const childPath=path+'.'+key,childSchema=schemaPath+'.'+key,childLabel=config.labels[childSchema]?.[lang];
    if(!childLabel)return <p key={key} role="status">{t.unavailable}</p>;
    return <NodeEditor key={key} node={child} path={childPath} schemaPath={childSchema} label={childLabel} value={record[key]} onChange={v=>{const next={...record};if(v===undefined)delete next[key];else next[key]=v;onChange(next);}} config={config} depth={depth+1}/>;
   })}</fieldset>;
  }
  case "LIST":{
   const rows=Array.isArray(value)?value:[];if(!node.item)return <p role="status">{t.unavailable}</p>;
   return <fieldset className={styles.typedGroup}><legend>{label}</legend>{rows.map((row,index)=><div className={styles.typedRow} key={index}><NodeEditor node={node.item!} path={path+'.'+index} schemaPath={schemaPath+'.*'} label={label+' '+(index+1)} value={row} onChange={v=>onChange(rows.map((old,i)=>i===index?v:old))} config={config} depth={depth+1}/><button type="button" onClick={()=>onChange(rows.filter((_,i)=>i!==index))}><Trash2 aria-hidden="true"/>{t.remove} {index+1}</button></div>)}<button type="button" disabled={rows.length>=(node.maxItems??0)} onClick={()=>onChange([...rows,undefined])}><Plus aria-hidden="true"/>{t.add}</button></fieldset>;
  }
  default:return <p role="status">{t.unavailable}</p>;
 }
}
/** One field of a typed form. Without the right to read it, the field shows that and not its value. */
function TypedField({field,config}:{field:Field;config:Props}){
 const [revealed,setRevealed]=useState(false),lang=config.language,t=T[lang],answer=config.answers[field.id];
 const access=config.access[field.id]??'unavailable';
 if(access!=='allowed')return <p role="status">{access==='denied'?t.denied:t.unavailable}</p>;
 if(field.type==='unbound')return <p role="status">{t.unavailable}</p>;
 const restricted=field.type==='restricted',label=lang==='fr'?field.labelFr:field.labelEn;
 const stateId='state-'+field.id;
 return <fieldset className={styles.typedGroup} disabled={config.disabled}><legend>{label}{field.required?' *':''}</legend>
  {restricted&&<button type="button" aria-expanded={revealed} onClick={()=>setRevealed(v=>!v)}>{revealed?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}{revealed?t.hide:t.reveal}</button>}
  {(!restricted||revealed)&&<>
   <label className={styles.field} htmlFor={stateId}>{t.state}<select id={stateId} value={answer?.state??''} onChange={e=>config.onChange(field.id,{state:e.target.value})}><option value="">{t.choose}</option>{field.allowedStates.filter(s=>Object.hasOwn(VALUE_STATES,s)).map(s=><option key={s} value={s}>{VALUE_STATES[s as keyof typeof VALUE_STATES][lang]}</option>)}</select></label>
   {answer?.state==='KNOWN'?<NodeEditor node={field.node} path={field.id} label={label} value={answer.value} config={config} onChange={value=>config.onChange(field.id,{state:'KNOWN',value})}/>:answer?.state&&<label className={styles.field}>{t.reason}<textarea maxLength={1000} value={answer.reason??''} onChange={e=>config.onChange(field.id,{state:answer.state,reason:e.target.value})}/></label>}
  </>}
 </fieldset>;
}
/** Pure renderer only: no network, automatic clinical values, signing, or activation.
 * Parent must key by server scope + episode + definition digest; backend remains authoritative. */
export function TypedSpecialtyFields(props:Props){return <div className={styles.typedFields} key={props.contextKey}>{props.fields.map(field=><TypedField key={field.id+':'+(props.access[field.id]??'unavailable')} field={field} config={props}/>)}</div>;}
/** Commissioning gate. Typed fields are shown only from a commissioned definition that the specialty service
 * served for this package; without one (the state today: no typed-definition route is exposed), the screen says so
 * and the clinician uses the record sections. Nothing is drawn from local or invented definitions. */
export type CommissionedDefinition={contextKey:string;fields:Field[];labels:Record<string,Label>;choices:Record<string,Choice[]|undefined>;access:Record<string,Access>};
const G={en:"Structured fields for this programme are not commissioned at this hospital yet. Use the record sections below.",
 fr:"Les champs structurés de ce programme ne sont pas encore mis en service dans cet hôpital. Utilisez les sections du dossier ci-dessous."};
export function TypedFieldsGate({definition,answers,language,disabled,onChange}:{definition:CommissionedDefinition|null;answers:Record<string,Answer>;language:Locale;disabled?:boolean;onChange:(id:string,value:Answer)=>void}){
 if(!definition||!definition.fields.length)return <p className={styles.approvalNote} role="note">{G[language]}</p>;
 return <TypedSpecialtyFields contextKey={definition.contextKey} fields={definition.fields} labels={definition.labels} choices={definition.choices} access={definition.access} answers={answers} language={language} disabled={disabled} onChange={onChange}/>;
}
