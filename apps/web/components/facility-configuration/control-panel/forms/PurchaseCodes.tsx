"use client";
/** The words offered in purchasing: urgency, departments, delivery needs and payment terms. Each change is approved, by a second person unless the hospital lets one person do both. */
import {useState} from "react";
import {CODE_SETS,codeSetBody,codeSetLines,word,type FormField,type Line} from "../../../../lib/facility-configuration/money-lists";
import {useCurrentStaff} from "../../../app-shell/CurrentStaff";
import {words} from "../parts";
import {useRead,type FormProps} from "./governed";
import {ListEditor,type Show} from "./ListEditor";

const PATH="/api/operations/proxy/M21/procurement/code-sets";
export function PurchaseCodes({locale,onSaved}:FormProps){
 const tr=words(locale),me=useCurrentStaff(),{answer,load}=useRead<Parameters<typeof codeSetLines>[0]>(PATH),[show,setShow]=useState<Show>("on");
 const alone=answer?.ok===true&&answer.data.ownDecisionAllowed===true,sent=alone?tr("Saved. Approve it, then it is used.","Enregistré. Approuvez-le, puis il s’applique."):tr("Sent. Another person approves it before it is used.","Envoyé. Une autre personne l’approuve avant son application.");
 const at=(l:Line)=>PATH+"/"+l.raw.code_set+"/codes";
 const fields:FormField[]=[{name:"codeSet",label:tr("List","Liste"),type:"select",options:CODE_SETS.map(value=>({value,label:word(value,locale)})),names:true},{name:"code",label:tr("Code","Code"),type:"text",max:64,names:true,hint:tr("Starts with a letter or digit; then also dot, dash or underscore.","Commence par une lettre ou un chiffre ; puis aussi point, tiret ou soulignement.")},
  {name:"labelEn",label:tr("In English","En anglais"),type:"text",max:160},{name:"labelFr",label:tr("In French","En français"),type:"text",max:160},{name:"reason",label:tr("Reason for the change","Motif de la modification"),type:"text",max:500}];
 return <ListEditor locale={locale} answer={answer} retry={()=>void load()} lines={answer?.ok?codeSetLines(answer.data,locale,me):[]} show={show} onShow={setShow} fields={fields} start={{}}
  make={v=>{const r=codeSetBody(v);return "bad" in r?r:{path:PATH+"/"+r.set+"/codes",body:r.body,command:true};}} addLabel={tr("Add an entry","Ajouter une entrée")} note={alone?tr("Every change waits until it is approved.","Chaque modification attend son approbation."):tr("Every change waits until another person approves it.","Chaque modification attend l’approbation d’une autre personne.")}
  change={{when:l=>l.state==="on",label:tr("Change","Modifier")}}
  approve={{why:true,ask:tr("Purchasing uses it from then on.","Les achats l’utilisent dès lors."),steps:(l,reason)=>[{path:at(l)+"/"+l.raw.code+"/versions/"+l.raw.version+"/activate",body:{reason},command:true}]}}
  end={{label:tr("Take off the list","Retirer de la liste"),why:true,said:sent,ask:alone?tr("It stays until this is approved.","Elle reste jusqu’à l’approbation."):tr("It stays until another person approves this.","Elle reste jusqu’à l’approbation d’une autre personne."),steps:(l,reason)=>[{path:at(l),body:{code:l.raw.code,active:false,labelEn:l.raw.label_en,labelFr:l.raw.label_fr,reason},command:true}]}}
  sent={sent} onDone={()=>{void load();onSaved();}}/>;
}
