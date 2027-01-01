/**
 * The drawn maternity forms of 14-wards-maternity.html (field names, order and choices as drawn; English and French from the drawing's own pairs).
 * Each form saves through the maternity service (V524 and V900) from MaternityDrawn.tsx.
 */
import {pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {TOLD_LABEL} from "../../lib/blood-bank/blood-group-words.mjs";
import {w14} from "../drawn-work/words14";
import {HAEMOGLOBIN_MAX,HAEMOGLOBIN_MIN,MALARIA_DOSES,PRESENTATION,TETANUS_DOSES,URINE_PROTEIN,choices,doseChoices} from "../../lib/maternity/antenatal-card";

export type MaternityFormKey="pregnancy"|"background"|"visit"|"reading"|"birth"|"caesarean"|"newbornRegister"|"tag"|"labstart"|"pncheck"|"notify"|"closure"|"pregend"|"withdraw"|"correct";
const opt=(l:L,xs:string[]):[string,string][]=>xs.map(x=>[x,w14(l,x)]);
/** Fields of each maternity form. */
export function maternityForm(k:MaternityFormKey,l:L):{title:string;ok:string;fields:FieldSpec[]}{
 const w=(s:string)=>w14(l,s);
 const notKnown=pick(l,"Leave empty when it is not known; it can be added later.","Laissez vide si ce n’est pas connu ; à ajouter plus tard.");
 const BLOOD=opt(l,["O+","O-","A+","A-","B+","B-","AB+","AB-"]);
 // MA3: midwives know the first day of the last period. The due date is worked out from it; a due date typed below is kept as typed.
 const lastPeriod:FieldSpec={name:"lmp",label:pick(l,"Last period (first day)","Dernières règles (premier jour)"),type:"date",hint:pick(l,"The due date is worked out from it when the due date below is left empty.","La date prévue est calculée à partir de cette date lorsque la date prévue ci-dessous reste vide.")};
 const early=pick(l,"Leave empty early in the pregnancy.","Laissez vide en début de grossesse.");
 const notTested=pick(l,"Leave empty when it was not tested today.","Laissez vide si ce n’est pas mesuré aujourd’hui.");
 const notGiven=pick(l,"Leave empty when none was given today.","Laissez vide si aucune dose n’est donnée aujourd’hui.");
 switch(k){
  case "pregnancy":return {title:w("Register a pregnancy"),ok:w("Save"),fields:[
   {name:"record",label:w("Record number"),required:true},{name:"age",label:w("Age"),type:"number",required:true,min:10,max:60},
   {name:"g",label:w("Pregnancies (gravida)"),type:"number",required:true,min:1},{name:"p",label:w("Births (para)"),type:"number",required:true,min:0},
   lastPeriod,{name:"edd",label:w("Due date"),type:"date",hint:notKnown},{name:"blood",label:w("Blood group")+" ("+pick(l,TOLD_LABEL[0],TOLD_LABEL[1])+")",type:"select",options:BLOOD,hint:notKnown}]};
  case "background":return {title:w("Background"),ok:w("Save"),fields:[
   {name:"hiv",label:w("HIV"),type:"select",options:opt(l,["Negative","Positive","Not tested"])},{name:"risk",label:w("Risk"),type:"textarea"},
   lastPeriod,{name:"edd",label:w("Due date"),type:"date",hint:notKnown},{name:"blood",label:w("Blood group")+" ("+pick(l,TOLD_LABEL[0],TOLD_LABEL[1])+")",type:"select",options:BLOOD,hint:notKnown}]};
  case "visit":return {title:w("Antenatal visit"),ok:w("Save"),fields:[
   {name:"bp",label:w("Blood pressure"),required:true},{name:"weight",label:w("Weight (kg)"),type:"number",required:true},
   {name:"fundal",label:w("Fundal height (cm)"),type:"number",hint:early},{name:"fhr",label:w("Fetal heart rate"),type:"number",hint:early},
   // MA2: the rest of a standard antenatal card, on the same form. Every box is optional: empty means not tested, none given, not felt yet.
   {name:"lie",label:pick(l,"Presentation of the baby","Présentation du bébé"),type:"select",options:choices(l,PRESENTATION),hint:early},
   {name:"urine",label:pick(l,"Urine protein","Protéines dans les urines"),type:"select",options:choices(l,URINE_PROTEIN),hint:notTested},
   {name:"hb",label:pick(l,"Haemoglobin (g/dL)","Hémoglobine (g/dL)"),type:"number",min:HAEMOGLOBIN_MIN,max:HAEMOGLOBIN_MAX,hint:notTested},
   {name:"iptp",label:pick(l,"Malaria prevention (SP): dose given today","Prévention du paludisme (SP) : dose donnée aujourd’hui"),type:"select",options:doseChoices(l,MALARIA_DOSES),hint:notGiven},
   {name:"td",label:pick(l,"Tetanus vaccine: dose given today","Vaccin antitétanique : dose donnée aujourd’hui"),type:"select",options:doseChoices(l,TETANUS_DOSES),hint:notGiven},
   {name:"iron",label:pick(l,"Iron and folic acid given","Fer et acide folique donnés"),type:"checkbox"},
   {name:"note",label:w("Note and advice"),type:"textarea"},{name:"next",label:w("Next visit"),type:"date",required:true}]};
  case "reading":return {title:w("Labour reading"),ok:w("Save"),fields:[
   {name:"cm",label:w("Dilation (cm, 0 to 10)"),type:"number",required:true,min:0,max:10},{name:"fhr",label:w("Fetal heart rate"),type:"number",required:true},
   {name:"contr",label:w("Contractions in 10 minutes"),type:"number",required:true},{name:"bp",label:w("Blood pressure"),required:true},{name:"note",label:w("Note"),type:"textarea"},
   {name:"date",label:w("Date"),type:"date",required:true},{name:"time",label:w("Time"),type:"time",required:true}]};
  case "birth":return {title:w("Record the birth"),ok:w("Save"),fields:[
   {name:"how",label:w("How"),type:"select",required:true,options:opt(l,["Normal","Assisted","Caesarean"])},
   {name:"outcome",label:w("Outcome"),type:"select",required:true,options:opt(l,["Live birth","Stillbirth"])},
   {name:"sex",label:w("Sex of the baby"),type:"select",required:true,options:[["F",w("Female")],["M",w("Male")]]},
   {name:"weight",label:w("Weight (g)"),type:"number",required:true},{name:"a1",label:w("Apgar 1 min"),type:"number",required:true,min:0,max:10},
   {name:"a5",label:w("Apgar 5 min"),type:"number",required:true,min:0,max:10},{name:"loss",label:w("Blood loss (mL)"),type:"number",required:true},
   {name:"placenta",label:w("Placenta complete"),type:"checkbox"},{name:"perineum",label:w("Perineum"),type:"text"},
   {name:"date",label:w("Birth date"),type:"date",required:true},{name:"time",label:w("Time"),type:"time",required:true},
   {name:"more",label:pick(l,"Another baby is still to be born (twins or more)","Un autre bébé doit encore naître (jumeaux ou plus)"),type:"checkbox"}]};
  // Not on the drawing: the ways a labour or a call ends without a birth here, and the correction of a birth, in the drawing's own form style.
  case "closure":return {title:pick(l,"Close without a birth","Clore sans naissance"),ok:w("Save"),fields:[
   {name:"reason",label:pick(l,"Reason","Motif"),type:"select",required:true,options:[["NOT_IN_LABOUR",pick(l,"Not in labour","Pas en travail")],["TRANSFERRED_OUT",pick(l,"Sent to another hospital","Transférée vers un autre hôpital")],
    ["LEFT_HOSPITAL",pick(l,"Left the hospital","A quitté l’hôpital")],["DIED_BEFORE_DELIVERY",pick(l,"Died before delivery","Décédée avant l’accouchement")],["OPENED_IN_ERROR",pick(l,"Opened by mistake","Ouvert par erreur")]]},
   {name:"note",label:w("Note"),type:"textarea"}]};
  case "pregend":return {title:pick(l,"Close the pregnancy","Clore la grossesse"),ok:w("Save"),fields:[
   {name:"reason",label:pick(l,"Reason","Motif"),type:"select",required:true,options:[["PREGNANCY_ENDED_EARLY",pick(l,"The pregnancy ended early","La grossesse s’est arrêtée")],["BORN_ELSEWHERE",pick(l,"Gave birth elsewhere","A accouché ailleurs")],
    ["FOLLOWED_ELSEWHERE",pick(l,"Followed at another hospital","Suivie dans un autre hôpital")],["DIED",pick(l,"The woman died","La patiente est décédée")],["OPENED_IN_ERROR",pick(l,"Opened by mistake","Ouverte par erreur")]]},
   {name:"note",label:w("Note"),type:"textarea"}]};
  case "withdraw":return {title:pick(l,"Withdraw the caesarean call","Retirer la demande de césarienne"),ok:w("Save"),fields:[{name:"why",label:pick(l,"Reason","Motif"),type:"textarea",required:true}]};
  case "correct":return {title:pick(l,"Correct the birth","Corriger la naissance"),ok:w("Save"),fields:[
   {name:"date",label:w("Birth date"),type:"date",required:true},{name:"time",label:w("Time"),type:"time",required:true},
   {name:"sex",label:w("Sex"),type:"select",required:true,options:[["F",w("Female")],["M",w("Male")]]},{name:"weight",label:w("Weight (g)"),type:"number",required:true},
   {name:"why",label:pick(l,"Reason","Motif"),type:"textarea",required:true}]};
  case "caesarean":return {title:w("Call for caesarean"),ok:w("Send to theatre"),fields:[{name:"why",label:w("Indication"),type:"textarea",required:true}]};
  case "newbornRegister":return {title:w("Register a birth"),ok:w("Save"),fields:[
   {name:"date",label:w("Birth date"),type:"date",required:true},{name:"time",label:w("Time"),type:"time",required:true},
   {name:"sex",label:w("Sex"),type:"select",required:true,options:[["F",w("Female")],["M",w("Male")]]},{name:"weight",label:w("Weight (g)"),type:"number",required:true},
   {name:"baby",label:w("Baby name"),type:"text"},
   // The drawn "Baby record number" is issued by the service at the live birth and shown read-only in the dialog intro; it is never typed.
   {name:"reason",label:pick(l,"Reason","Motif"),type:"select",required:true,options:[["CONFIRMED",pick(l,"Details confirmed","Détails confirmés")],["CORRECTION",pick(l,"Details corrected","Détails corrigés")]]}]};
  case "labstart":return {title:w("Admit in labour"),ok:w("Save"),fields:[
   {name:"bed",label:w("Bed"),required:true},
   {name:"membranes",label:w("Membranes"),type:"select",required:true,options:opt(l,["Intact","Ruptured, clear","Ruptured, meconium"])}]};
  case "pncheck":return {title:w("Check after birth"),ok:w("Save"),fields:[
   {name:"mother",label:w("Mother: pressure, bleeding, uterus"),type:"textarea",required:true},
   {name:"baby",label:w("Baby: breathing, temperature, feeding"),type:"textarea",required:true},
   {name:"loss",label:w("Blood loss (mL)"),type:"number",min:0,max:10000,hint:pick(l,"Blood lost since the last check.","Sang perdu depuis le dernier contrôle.")},{name:"bp",label:w("Blood pressure")},
   {name:"pulse",label:pick(l,"Mother's pulse (per minute)","Pouls de la mère (par minute)"),type:"number",min:20,max:250},{name:"temp",label:pick(l,"Mother's temperature (°C)","Température de la mère (°C)"),type:"number",min:30,max:45}]};
  case "notify":return {title:w("Record the birth notification"),ok:w("Save"),fields:[]};
  case "tag":return {title:w("Check mother and tag"),ok:w("Check mother and tag"),fields:[]};
 }
}
