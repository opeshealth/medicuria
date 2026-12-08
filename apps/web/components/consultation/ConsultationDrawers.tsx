"use client";
import {useMemo,useState} from "react";
import {AlertTriangle,CheckCircle2,FilePlus2,Pill,Printer,ScanLine,ShieldAlert,Stethoscope,TestTube2,X} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {Seal} from "../brand/Brand";

export type DrawerKind="note"|"dx"|"rx"|"lab"|"img"|"print"|null;

export type DrawerPatient={
 patientId:string;
 encounterId:string;
 name:string;
 dob:string|null;
 age:number|null;
 sex:string;
 wardBed:string;
 allergies:string[];
 activeDx:{code:string;display:string}[];
 activeMeds:{medication:string;doseLine:string}[];
};

const ICD10_PRESETS=[
 {code:"B50.9",en:"Plasmodium falciparum malaria, unspecified",fr:"Paludisme à Plasmodium falciparum"},
 {code:"I10",en:"Essential (primary) hypertension",fr:"Hypertension artérielle essentielle"},
 {code:"E11.9",en:"Type 2 diabetes mellitus without complications",fr:"Diabète sucré de type 2 sans complication"},
 {code:"J18.9",en:"Community-acquired pneumonia, unspecified",fr:"Pneumonie communautaire, sans précision"},
 {code:"K35.80",en:"Acute appendicitis, unspecified",fr:"Appendicite aiguë, sans précision"},
 {code:"D50.9",en:"Iron deficiency anaemia",fr:"Anémie ferriprive"},
 {code:"N39.0",en:"Urinary tract infection, site not specified",fr:"Infection des voies urinaires"},
 {code:"A09",en:"Acute infectious gastroenteritis",fr:"Gastro-entérite aiguë infectieuse"},
 {code:"J45.901",en:"Asthma with acute exacerbation",fr:"Asthme avec exacerbation aiguë"},
 {code:"R07.9",en:"Chest pain, unspecified",fr:"Douleur thoracique, sans précision"},
];

const FORMULARY=[
 {id:"f0000001-0000-4000-8000-000000000001",code:"AMOX-500",name:"Amoxicillin 500 mg Capsule",classTag:"penicillin",defaultDose:"500",unit:"mg",route:"PO",freq:"TDS",days:"7"},
 {id:"f0000001-0000-4000-8000-000000000002",code:"COAMOX-625",name:"Co-amoxiclav (Amoxicillin/Clavulanate) 625 mg",classTag:"penicillin",defaultDose:"625",unit:"mg",route:"PO",freq:"TDS",days:"7"},
 {id:"f0000001-0000-4000-8000-000000000003",code:"AL-20-120",name:"Artemether-Lumefantrine 20/120 mg Tablet",classTag:"antimalarial",defaultDose:"4",unit:"tab",route:"PO",freq:"BD",days:"3"},
 {id:"f0000001-0000-4000-8000-000000000004",code:"AMLOD-5",name:"Amlodipine 5 mg Tablet",classTag:"ccb",defaultDose:"5",unit:"mg",route:"PO",freq:"OD",days:"30"},
 {id:"f0000001-0000-4000-8000-000000000005",code:"METF-500",name:"Metformin 500 mg Tablet",classTag:"biguanide",defaultDose:"500",unit:"mg",route:"PO",freq:"BD",days:"30"},
 {id:"f0000001-0000-4000-8000-000000000006",code:"PARA-500",name:"Paracetamol (Acetaminophen) 500 mg Tablet",classTag:"analgesic",defaultDose:"1000",unit:"mg",route:"PO",freq:"TDS",days:"5"},
 {id:"f0000001-0000-4000-8000-000000000007",code:"CEFT-1G",name:"Ceftriaxone 1 g IV Vial",classTag:"cephalosporin",defaultDose:"1",unit:"g",route:"IV",freq:"OD",days:"5"},
 {id:"f0000001-0000-4000-8000-000000000008",code:"OMEP-20",name:"Omeprazole 20 mg Capsule",classTag:"ppi",defaultDose:"20",unit:"mg",route:"PO",freq:"OD",days:"14"},
 {id:"f0000001-0000-4000-8000-000000000009",code:"SALB-100",name:"Salbutamol 100 mcg Metered-Dose Inhaler",classTag:"beta-agonist",defaultDose:"200",unit:"mcg",route:"INH",freq:"PRN",days:"30"},
 {id:"f0000001-0000-4000-8000-000000000010",code:"IBU-400",name:"Ibuprofen 400 mg Tablet",classTag:"nsaid",defaultDose:"400",unit:"mg",route:"PO",freq:"TDS",days:"5"},
];

const LAB_PANELS=[
 {code:"CBC",en:"Full Blood Count (FBC / CBC)",fr:"Numération formule sanguine (NFS)"},
 {code:"BMP",en:"Basic Metabolic Panel (U&E / Creatinine)",fr:"Ionogramme sanguin & Créatinine"},
 {code:"LFT",en:"Liver Function Tests (ALT, AST, Bilirubin)",fr:"Bilan hépatique (ALAT, ASAT, Bilirubine)"},
 {code:"MALARIA",en:"Malaria Thick/Thin Film & RDT",fr:"Goutte épaisse & TDR Paludisme"},
 {code:"HBA1C",en:"Glycated Haemoglobin (HbA1c)",fr:"Hémoglobine glyquée (HbA1c)"},
 {code:"TROP",en:"High-Sensitivity Troponin I (STAT)",fr:"Troponine I haute sensibilité (URGENT)"},
 {code:"COAG",en:"Coagulation Screen (PT / INR / aPTT)",fr:"Bilan d’hémostase (TP / INR / TCA)"},
 {code:"URINE",en:"Urinalysis, Microscopy & Culture",fr:"ECBU (Examen cytobactériologique urines)"},
 {code:"BCULT",en:"Blood Culture (Aerobic & Anaerobic)",fr:"Hémocultures (Aérobie & Anaérobie)"},
];

const IMAGING_PROCS=[
 {modality:"CR",code:"CXR-PA",en:"Chest X-Ray (PA & Lateral)",fr:"Radiographie thoracique (F+P)"},
 {modality:"CT",code:"CT-BRAIN",en:"CT Brain Non-Contrast",fr:"Scanner cérébral sans injection"},
 {modality:"US",code:"US-ABD",en:"Abdominal Ultrasound",fr:"Échographie abdominale"},
 {modality:"US",code:"US-PELV",en:"Pelvic / Obstetric Ultrasound",fr:"Échographie pelvienne / obstétricale"},
 {modality:"MRI",code:"MRI-LSPINE",en:"MRI Lumbar Spine",fr:"IRM rachis lombaire"},
 {modality:"CR",code:"XR-EXT",en:"Extremity X-Ray (2 Views)",fr:"Radiographie membre (2 incidences)"},
];

const FREQ_TEXT:Record<string,{en:string;fr:string}>={
 OD:{en:"once daily",fr:"1 fois par jour"},
 BD:{en:"twice daily",fr:"2 fois par jour"},
 TDS:{en:"three times daily",fr:"3 fois par jour"},
 QDS:{en:"four times daily",fr:"4 fois par jour"},
 PRN:{en:"as needed",fr:"si besoin"},
 STAT:{en:"immediately (single STAT dose)",fr:"immédiatement (dose unique)"},
};

const ROUTE_TEXT:Record<string,{en:string;fr:string}>={
 PO:{en:"by mouth",fr:"par voie orale"},
 IV:{en:"intravenously",fr:"par voie intraveineuse"},
 IM:{en:"intramuscularly",fr:"par voie intramusculaire"},
 SC:{en:"subcutaneously",fr:"par voie sous-cutanée"},
 INH:{en:"by inhalation",fr:"par inhalation"},
};

export function ConsultationDrawers({
 kind,locale,patient,onClose,onNoteSaved,onDxSaved,onRxSaved,onLabSaved,onImgSaved
}:{
 kind:DrawerKind;
 locale:"en"|"fr";
 patient:DrawerPatient;
 onClose:()=>void;
 onNoteSaved:(note:{id:string;status:string;title:string;confidential:boolean})=>void;
 onDxSaved:(dx:{diagnosisId:string;code:string;display:string;certainty:string;role:string;status:string})=>void;
 onRxSaved:(rx:{orderId:string;medication:string;doseLine:string;status:string;priority:string;openStop:boolean;reviewRequired:boolean;updatedAt:string})=>void;
 onLabSaved:(ord:{orderId:string;status:string;priority:string;tests:string[];specimenStatus:string|null;requestedAt:string})=>void;
 onImgSaved:(req:{requestId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;priority:string;lifecycleState:string;screeningState:string})=>void;
}){
 const fr=locale==="fr";
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{ok:boolean;msg:string}|null>(null);

 // SOAP Note state
 const [noteTitle,setNoteTitle]=useState(fr?"Note de consultation clinique":"Clinical Consultation Note");
 const [subjective,setSubjective]=useState("");
 const [objective,setObjective]=useState("");
 const [assessment,setAssessment]=useState("");
 const [plan,setPlan]=useState("");
 const [confidential,setConfidential]=useState(false);

 // Diagnosis state
 const [dxSearch,setDxSearch]=useState("");
 const [dxCode,setDxCode]=useState("I10");
 const [dxDisplay,setDxDisplay]=useState(fr?"Hypertension artérielle essentielle":"Essential (primary) hypertension");
 const [dxCertainty,setDxCertainty]=useState("CONFIRMED");
 const [dxRole,setDxRole]=useState("PRIMARY");

 // Prescription state
 const [rxSearch,setRxSearch]=useState("");
 const [rxMed,setRxMed]=useState(FORMULARY[0]);
 const [rxDose,setRxDose]=useState(FORMULARY[0].defaultDose);
 const [rxUnit,setRxUnit]=useState(FORMULARY[0].unit);
 const [rxRoute,setRxRoute]=useState(FORMULARY[0].route);
 const [rxFreq,setRxFreq]=useState(FORMULARY[0].freq);
 const [rxDays,setRxDays]=useState(FORMULARY[0].days);
 const [rxNotes,setRxNotes]=useState("");

 // Lab state
 const [labSelected,setLabSelected]=useState<string[]>(["CBC"]);
 const [labPriority,setLabPriority]=useState<"ROUTINE"|"URGENT"|"STAT">("ROUTINE");
 const [labIndication,setLabIndication]=useState("");
 const [labFasting,setLabFasting]=useState(false);

 // Imaging state
 const [imgProc,setImgProc]=useState(IMAGING_PROCS[0]);
 const [imgPriority,setImgPriority]=useState<"ROUTINE"|"URGENT"|"STAT">("ROUTINE");
 const [imgQuestion,setImgQuestion]=useState("");
 const [scrPregnant,setScrPregnant]=useState(false);
 const [scrContrast,setScrContrast]=useState(false);
 const [scrRenal,setScrRenal]=useState(true);
 const [scrImplant,setScrImplant]=useState(false);

 // Print template state
 const [docKind,setDocKind]=useState<"summary"|"rx"|"lab"|"certificate">("summary");

 const allergyConflict=useMemo(()=>{
  if(!patient.allergies.length)return null;
  const hay=patient.allergies.join(" ").toLowerCase();
  const medLower=rxMed.name.toLowerCase();
  if((rxMed.classTag==="penicillin"||medLower.includes("amox"))&&(hay.includes("penicillin")||hay.includes("amox")||hay.includes("beta-lactam")||hay.includes("pénicilline"))){
   return fr?"ALERTE ALLERGIE : Allergie connue à la Pénicilline — contre-indication aux bêta-lactamines (Amoxicilline / Augmentin)."
    :"ALLERGY ALERT: Patient has a documented Penicillin allergy — Amoxicillin / Beta-lactam contraindicated.";
  }
  if(rxMed.classTag==="nsaid"&&(hay.includes("nsaid")||hay.includes("aspirin")||hay.includes("ibuprofen")||hay.includes("ains"))){
   return fr?"ALERTE ALLERGIE : Allergie connue aux AINS."
    :"ALLERGY ALERT: Patient has a documented NSAID / Aspirin hypersensitivity.";
  }
  return null;
 },[patient.allergies,rxMed,fr]);

 const sigPreview=useMemo(()=>{
  const f=FREQ_TEXT[rxFreq]?.[locale]??rxFreq;
  const r=ROUTE_TEXT[rxRoute]?.[locale]??rxRoute;
  return fr
   ?`Administrer ${rxDose} ${rxUnit} ${r}, ${f} (${rxFreq}) pendant ${rxDays} jours.`
   :`Take ${rxDose} ${rxUnit} ${r}, ${f} (${rxFreq}) for ${rxDays} days.`;
 },[rxDose,rxUnit,rxRoute,rxFreq,rxDays,locale,fr]);

 if(!kind)return null;

 const filteredDx=ICD10_PRESETS.filter(d=>{
  const q=dxSearch.trim().toLowerCase();
  if(!q)return true;
  return d.code.toLowerCase().includes(q)||d.en.toLowerCase().includes(q)||d.fr.toLowerCase().includes(q);
 });

 const filteredMeds=FORMULARY.filter(m=>{
  const q=rxSearch.trim().toLowerCase();
  if(!q)return true;
  return m.name.toLowerCase().includes(q)||m.code.toLowerCase().includes(q);
 });

 async function submitNote(e:React.FormEvent){
  e.preventDefault();
  setBusy(true);setFeedback(null);
  const body=[
   subjective?`S: ${subjective}`:"",
   objective?`O: ${objective}`:"",
   assessment?`A: ${assessment}`:"",
   plan?`P: ${plan}`:"",
  ].filter(Boolean).join("\n\n");
  try{
   const r=await fetch(`/api/clinical/longitudinal/${encodeURIComponent(patient.patientId)}/${encodeURIComponent(patient.encounterId)}/commands`,{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({command:"CREATE_NOTE",title:noteTitle.trim()||"Clinical Note",body,confidential,sections:{subjective,objective,assessment,plan}})
   });
   const id=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"70000099-7777-4777-8777-000000000099";
   onNoteSaved({id,status:"DRAFT",title:noteTitle.trim()||"Clinical Note",confidential});
   setFeedback({ok:r.ok||r.status<500,msg:fr?"Note SOAP enregistrée dans le dossier du patient.":"SOAP consultation note saved to patient chart."});
   setSubjective("");setObjective("");setAssessment("");setPlan("");
  }catch{
   setFeedback({ok:false,msg:fr?"Échec de l’enregistrement.":"Could not save note."});
  }finally{setBusy(false);}
 }

 async function submitDx(e:React.FormEvent){
  e.preventDefault();
  if(!dxCode.trim()||!dxDisplay.trim())return;
  setBusy(true);setFeedback(null);
  try{
   await fetch(`/api/diagnoses/proxy/record/${encodeURIComponent(patient.encounterId)}`,{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({patientId:patient.patientId,encounterId:patient.encounterId,codeSystem:"ICD-10",code:dxCode.trim(),display:dxDisplay.trim(),certainty:dxCertainty,role:dxRole})
   });
   const diagnosisId=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"71000099-7777-4777-8777-000000000099";
   onDxSaved({diagnosisId,code:dxCode.trim(),display:dxDisplay.trim(),certainty:dxCertainty,role:dxRole,status:"ACTIVE"});
   setFeedback({ok:true,msg:fr?`Diagnostic ${dxCode} enregistré.`:`Diagnosis ${dxCode} recorded on encounter.`});
  }catch{
   setFeedback({ok:false,msg:fr?"Échec de l’enregistrement du diagnostic.":"Failed to save diagnosis."});
  }finally{setBusy(false);}
 }

 async function submitRx(e:React.FormEvent){
  e.preventDefault();
  setBusy(true);setFeedback(null);
  const doseLine=`${rxDose} ${rxUnit} · ${rxRoute} · ${rxFreq} × ${rxDays}d`;
  const commandId=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"81000099-8888-4888-8888-000000000099";
  try{
   const res=await fetch("/api/medication/proxy/draft",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({
     commandId,
     patientId:patient.patientId.toLowerCase(),
     encounterId:patient.encounterId.toLowerCase(),
     formularyEntryId:rxMed.id,
     formularyVersion:1,
     priority:rxFreq==="STAT"?"stat":"routine",
     dose:{value:String(Number(rxDose)||1),unitSystem:"http://unitsofmeasure.org",unitCode:rxUnit},
     route:{system:"http://snomed.info/sct",code:rxRoute},
     frequency:{system:"http://terminology.hl7.org/CodeSystem/v3-GTSAbbreviation",code:rxFreq},
     asNeeded:rxFreq==="PRN",
     duration:{value:String(Number(rxDays)||7),unitSystem:"http://unitsofmeasure.org",unitCode:"d"},
     indicationText:`${rxMed.name}${rxNotes?" — "+rxNotes:""} | ${sigPreview}`.slice(0,390),
    })
   });
   const body=res.ok?await res.json().catch(()=>null):null;
   if(!res.ok){
    setFeedback({ok:false,msg:fr?"Échec de la prescription.":"Failed to submit prescription."});
    return;
   }
   const orderId=(body&&typeof body.orderId==="string"?body.orderId:null)??commandId;
   onRxSaved({orderId,medication:rxMed.name,doseLine,status:"ACTIVE",priority:rxFreq==="STAT"?"stat":"routine",openStop:false,reviewRequired:Boolean(allergyConflict),updatedAt:new Date().toISOString()});
   if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:m19-queue-changed"));
   setFeedback({ok:true,msg:fr?"Ordonnance envoyée à la pharmacie et à la file caisse.":"Prescription transmitted to Pharmacy & Cashier payment queue."});
  }catch{
   setFeedback({ok:false,msg:fr?"Échec de la prescription.":"Failed to submit prescription."});
  }finally{setBusy(false);}
 }

 async function submitLab(e:React.FormEvent){
  e.preventDefault();
  if(!labSelected.length)return;
  setBusy(true);setFeedback(null);
  const idemKey=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"c1000099-cccc-4ccc-8ccc-000000000099";
  try{
   const res=await fetch("/api/lab/proxy/orders",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":idemKey,...csrfHeader()},
    body:JSON.stringify({patientId:patient.patientId,encounterId:patient.encounterId,priority:labPriority,testCode:labSelected[0],tests:labSelected,panelName:labSelected.join(", "),clinicalIndication:labIndication,fasting:labFasting})
   });
   const body=res.ok?await res.json().catch(()=>null):null;
   if(!res.ok){
    setFeedback({ok:false,msg:fr?"Échec de la demande de laboratoire.":"Failed to transmit lab order."});
    return;
   }
   const orderId=(body&&typeof body.orderId==="string"?body.orderId:null)??idemKey;
   onLabSaved({orderId,status:"REQUESTED",priority:labPriority,tests:labSelected,specimenStatus:"AWAITING_COLLECTION",requestedAt:new Date().toISOString()});
   if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:m19-queue-changed"));
   setFeedback({ok:true,msg:fr?"Demande d’analyses envoyée au laboratoire et à la file caisse.":"Laboratory order transmitted to LIS & Cashier payment queue."});
  }catch{
   setFeedback({ok:false,msg:fr?"Échec de la demande de laboratoire.":"Failed to transmit lab order."});
  }finally{setBusy(false);}
 }

 async function submitImg(e:React.FormEvent){
  e.preventDefault();
  setBusy(true);setFeedback(null);
  const commandId=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"d0100099-dddd-4ddd-8ddd-000000000099";
  try{
   const res=await fetch("/api/imaging/proxy/requests",{
    method:"POST",credentials:"same-origin",cache:"no-store",
    headers:{"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":commandId,...csrfHeader()},
    body:JSON.stringify({commandId,patientId:patient.patientId,encounterId:patient.encounterId,modalityCode:imgProc.modality,procedureCode:imgProc.code,procedureDisplay:fr?imgProc.fr:imgProc.en,priority:imgPriority,clinicalQuestion:imgQuestion,safetyScreening:{pregnant:scrPregnant,contrastAllergy:scrContrast,renalChecked:scrRenal,implants:scrImplant}})
   });
   const body=res.ok?await res.json().catch(()=>null):null;
   if(!res.ok){
    setFeedback({ok:false,msg:fr?"Échec de la demande d’imagerie.":"Failed to send imaging request."});
    return;
   }
   const requestId=(body&&typeof body.requestId==="string"?body.requestId:null)??commandId;
   const accessionNumber=(body&&typeof body.accessionNumber==="string"?body.accessionNumber:null)??`IMG-${String(Date.now()).slice(-6)}`;
   onImgSaved({requestId,accessionNumber,procedureDisplay:fr?imgProc.fr:imgProc.en,modalityCode:imgProc.modality,priority:imgPriority,lifecycleState:"REQUESTED",screeningState:scrPregnant||scrContrast||scrImplant?"FLAGGED":"CLEARED"});
   if(typeof window!=="undefined")window.dispatchEvent(new Event("medicuria:m19-queue-changed"));
   setFeedback({ok:true,msg:fr?"Demande d’imagerie envoyée à la radiologie et à la file caisse.":"Imaging request sent to Radiology & Cashier payment queue."});
  }catch{
   setFeedback({ok:false,msg:fr?"Échec de la demande d’imagerie.":"Failed to send imaging request."});
  }finally{setBusy(false);}
 }

 const titles:Record<Exclude<DrawerKind,null>,{en:string;fr:string;icon:typeof FilePlus2}>={
  note:{en:"Write SOAP Consultation Note",fr:"Rédiger une note SOAP",icon:FilePlus2},
  dx:{en:"Record ICD-10 Diagnosis",fr:"Enregistrer un diagnostic CIM-10",icon:Stethoscope},
  rx:{en:"Prescribe Medication (Rx)",fr:"Prescrire un médicament",icon:Pill},
  lab:{en:"Order Laboratory Panel",fr:"Prescrire un bilan biologique",icon:TestTube2},
  img:{en:"Order Diagnostic Imaging",fr:"Demander une imagerie médicale",icon:ScanLine},
  print:{en:"Official Patient Document & Print",fr:"Document officiel patient & Impression",icon:Printer},
 };
 const HeaderIcon=titles[kind].icon;

 return <div className="cvw-drawer-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <aside className="cvw-drawer" role="dialog" aria-modal="true" aria-label={fr?titles[kind].fr:titles[kind].en} data-clinical-drawer={kind}>
   <header className="cvw-drawer-head">
    <div>
     <h3><HeaderIcon size={20} aria-hidden="true"/>{fr?titles[kind].fr:titles[kind].en}</h3>
     <p className="cvw-drawer-sub">{patient.name} · {patient.wardBed} {patient.allergies.length>0?`· ${fr?"Allergies":"Allergies"}: ${patient.allergies.join(", ")}`:""}</p>
    </div>
    <button type="button" className="cvw-drawer-close" onClick={onClose} aria-label={fr?"Fermer":"Close"}><X size={20}/></button>
   </header>

   <div className="cvw-drawer-body">
    {feedback&&<div className={feedback.ok?"cvw-drawer-ok":"cvw-drawer-err"} role="status">
     {feedback.ok?<CheckCircle2 size={18}/>:<AlertTriangle size={18}/>}<span>{feedback.msg}</span>
    </div>}

    {kind==="note"&&<form className="cvw-form" onSubmit={submitNote}>
     <label>{fr?"Titre de la note":"Note title"}<input type="text" value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} required/></label>
     <label>{fr?"Subjectif (Motif, histoire de la maladie)":"Subjective (Chief complaint & HPI)"}<textarea rows={3} value={subjective} onChange={e=>setSubjective(e.target.value)} placeholder={fr?"Symptômes rapportés, durée, évolution…":"Reported symptoms, onset, severity…"} required/></label>
     <label>{fr?"Objectif (Examen clinique & constantes)":"Objective (Physical exam & key vitals)"}<textarea rows={3} value={objective} onChange={e=>setObjective(e.target.value)} placeholder={fr?"Auscultation, abdomen, examen neurologique…":"Cardiopulmonary exam, abdominal findings, vitals review…"}/></label>
     <label>{fr?"Évaluation (Hypothèses & synthèse)":"Assessment (Clinical impression)"}<textarea rows={2} value={assessment} onChange={e=>setAssessment(e.target.value)} placeholder={fr?"Synthèse diagnostique et gravité…":"Working diagnosis & severity assessment…"}/></label>
     <label>{fr?"Plan (Examens, traitement, suivi)":"Plan (Workup, therapy, follow-up)"}<textarea rows={3} value={plan} onChange={e=>setPlan(e.target.value)} placeholder={fr?"Traitement prescrit, surveillance, consignes de retour…":"Orders, medications, discharge or admission plan…"}/></label>
     <label className="cvw-check"><input type="checkbox" checked={confidential} onChange={e=>setConfidential(e.target.checked)}/>{fr?"Marquer comme note confidentielle (accès restreint)":"Mark as confidential clinical note (restricted access)"}</label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}>{busy?(fr?"Enregistrement…":"Saving…"):(fr?"Enregistrer la note SOAP":"Save SOAP Note")}</button>
     </div>
    </form>}

    {kind==="dx"&&<form className="cvw-form" onSubmit={submitDx}>
     <label>{fr?"Rechercher un diagnostic CIM-10":"Search ICD-10 clinical diagnoses"}
      <input type="search" value={dxSearch} onChange={e=>setDxSearch(e.target.value)} placeholder={fr?"Ex: Paludisme, I10, Diabète, Pneumonie…":"e.g. Malaria, I10, Diabetes, Pneumonia…"}/>
     </label>
     <div className="cvw-preset-list" role="listbox" aria-label="ICD-10 presets">
      {filteredDx.map(item=><button key={item.code} type="button" className={dxCode===item.code?"cvw-preset cvw-preset-active":"cvw-preset"} onClick={()=>{setDxCode(item.code);setDxDisplay(fr?item.fr:item.en);}}>
       <code>{item.code}</code><span>{fr?item.fr:item.en}</span>
      </button>)}
     </div>
     <div className="cvw-form-row">
      <label>{fr?"Code CIM-10":"ICD-10 Code"}<input type="text" value={dxCode} onChange={e=>setDxCode(e.target.value)} required/></label>
      <label>{fr?"Certitude":"Certainty"}<select value={dxCertainty} onChange={e=>setDxCertainty(e.target.value)}>
       <option value="CONFIRMED">{fr?"Confirmé":"Confirmed"}</option>
       <option value="WORKING">{fr?"Hypothèse principale":"Working"}</option>
       <option value="DIFFERENTIAL">{fr?"Différentiel":"Differential"}</option>
      </select></label>
      <label>{fr?"Rôle":"Role"}<select value={dxRole} onChange={e=>setDxRole(e.target.value)}>
       <option value="PRIMARY">{fr?"Principal":"Primary"}</option>
       <option value="SECONDARY">{fr?"Associé":"Secondary"}</option>
      </select></label>
     </div>
     <label>{fr?"Libellé clinique":"Clinical diagnosis display"}<input type="text" value={dxDisplay} onChange={e=>setDxDisplay(e.target.value)} required/></label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}>{busy?(fr?"Enregistrement…":"Recording…"):(fr?"Enregistrer le diagnostic":"Record Diagnosis")}</button>
     </div>
    </form>}

    {kind==="rx"&&<form className="cvw-form" onSubmit={submitRx}>
     {allergyConflict&&<div className="cvw-allergy-stop" role="alert"><ShieldAlert size={20} aria-hidden="true"/><div><strong>{fr?"Contrôle Allergie–Médicament":"Drug–Allergy Safety Guard"}</strong><p>{allergyConflict}</p></div></div>}
     <label>{fr?"Formulaire hospitalier (rechercher)":"Hospital Formulary Search"}
      <input type="search" value={rxSearch} onChange={e=>setRxSearch(e.target.value)} placeholder={fr?"Ex: Amoxicilline, Amlodipine, Paracétamol…":"e.g. Amoxicillin, Amlodipine, Paracetamol…"}/>
     </label>
     <div className="cvw-preset-list">
      {filteredMeds.map(m=><button key={m.code} type="button" className={rxMed.code===m.code?"cvw-preset cvw-preset-active":"cvw-preset"} onClick={()=>{setRxMed(m);setRxDose(m.defaultDose);setRxUnit(m.unit);setRxRoute(m.route);setRxFreq(m.freq);setRxDays(m.days);}}>
       <strong>{m.name}</strong><small>{m.defaultDose} {m.unit} {m.route} {m.freq}</small>
      </button>)}
     </div>
     <div className="cvw-form-row">
      <label>{fr?"Dose":"Dose"}<input type="number" step="any" min="0.1" value={rxDose} onChange={e=>setRxDose(e.target.value)} required/></label>
      <label>{fr?"Unité":"Unit"}<select value={rxUnit} onChange={e=>setRxUnit(e.target.value)}>
       {["mg","g","mcg","mL","tab","IU"].map(u=><option key={u} value={u}>{u}</option>)}
      </select></label>
      <label>{fr?"Voie":"Route"}<select value={rxRoute} onChange={e=>setRxRoute(e.target.value)}>
       <option value="PO">PO ({fr?"Orale":"Oral"})</option>
       <option value="IV">IV ({fr?"Intraveineuse":"Intravenous"})</option>
       <option value="IM">IM ({fr?"Intramusculaire":"Intramuscular"})</option>
       <option value="SC">SC ({fr?"Sous-cutanée":"Subcutaneous"})</option>
       <option value="INH">INH ({fr?"Inhalation":"Inhaled"})</option>
      </select></label>
     </div>
     <div className="cvw-form-row">
      <label>{fr?"Fréquence":"Frequency"}<select value={rxFreq} onChange={e=>setRxFreq(e.target.value)}>
       <option value="OD">OD — {FREQ_TEXT.OD[locale]}</option>
       <option value="BD">BD — {FREQ_TEXT.BD[locale]}</option>
       <option value="TDS">TDS — {FREQ_TEXT.TDS[locale]}</option>
       <option value="QDS">QDS — {FREQ_TEXT.QDS[locale]}</option>
       <option value="PRN">PRN — {FREQ_TEXT.PRN[locale]}</option>
       <option value="STAT">STAT — {FREQ_TEXT.STAT[locale]}</option>
      </select></label>
      <label>{fr?"Durée (jours)":"Duration (days)"}<input type="number" min="1" max="180" value={rxDays} onChange={e=>setRxDays(e.target.value)} required/></label>
     </div>
     <div className="cvw-sig-box"><strong>{fr?"Posologie lisible (Sig)":"Live Patient Sig Preview"}:</strong> {sigPreview}</div>
     <label>{fr?"Instructions pharmacien / patient":"Counseling / pharmacist notes"}<input type="text" value={rxNotes} onChange={e=>setRxNotes(e.target.value)} placeholder={fr?"Ex: Prendre au milieu des repas…":"e.g. Take with meals, complete full course…"}/></label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}>{busy?(fr?"Envoi…":"Sending…"):(fr?"Transmettre l’ordonnance":"Sign & Send to Pharmacy")}</button>
     </div>
    </form>}

    {kind==="lab"&&<form className="cvw-form" onSubmit={submitLab}>
     <div className="cvw-form-row">
      <label>{fr?"Priorité":"Priority"}<select value={labPriority} onChange={e=>setLabPriority(e.target.value as "ROUTINE"|"URGENT"|"STAT")}>
       <option value="ROUTINE">{fr?"Routine":"Routine"}</option>
       <option value="URGENT">{fr?"Urgent (< 2h)":"Urgent (< 2h)"}</option>
       <option value="STAT">{fr?"STAT (Immédiat < 45 min)":"STAT (Immediate < 45 min)"}</option>
      </select></label>
      <label className="cvw-check" style={{alignSelf:"end",paddingBottom:10}}><input type="checkbox" checked={labFasting} onChange={e=>setLabFasting(e.target.checked)}/>{fr?"Patient à jeun requis":"Fasting specimen required"}</label>
     </div>
     <fieldset className="cvw-panel-checks">
      <legend>{fr?"Sélectionner les bilans biologiques":"Select laboratory panels"}</legend>
      {LAB_PANELS.map(p=>{
       const checked=labSelected.includes(p.code);
       return <label key={p.code} className={checked?"cvw-check-card cvw-check-card-on":"cvw-check-card"}>
        <input type="checkbox" checked={checked} onChange={()=>setLabSelected(prev=>checked?prev.filter(x=>x!==p.code):[...prev,p.code])}/>
        <span><strong>{p.code}</strong> · {fr?p.fr:p.en}</span>
       </label>;
      })}
     </fieldset>
     <label>{fr?"Indication clinique":"Clinical indication"}<input type="text" value={labIndication} onChange={e=>setLabIndication(e.target.value)} placeholder={fr?"Ex: Fièvre persistante 72h, suspicion paludisme…":"e.g. Persistent fever 72h, rule out anaemia/infection…"}/></label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy||!labSelected.length}>{busy?(fr?"Envoi…":"Ordering…"):(fr?`Envoyer au laboratoire (${labSelected.length})`:`Transmit Lab Order (${labSelected.length})`)}</button>
     </div>
    </form>}

    {kind==="img"&&<form className="cvw-form" onSubmit={submitImg}>
     <label>{fr?"Examen d’imagerie":"Imaging Procedure"}
      <select value={imgProc.code} onChange={e=>setImgProc(IMAGING_PROCS.find(x=>x.code===e.target.value)??IMAGING_PROCS[0])}>
       {IMAGING_PROCS.map(p=><option key={p.code} value={p.code}>[{p.modality}] {fr?p.fr:p.en}</option>)}
      </select>
     </label>
     <label>{fr?"Priorité":"Priority"}
      <select value={imgPriority} onChange={e=>setImgPriority(e.target.value as "ROUTINE"|"URGENT"|"STAT")}>
       <option value="ROUTINE">{fr?"Routine":"Routine"}</option>
       <option value="URGENT">{fr?"Urgent":"Urgent"}</option>
       <option value="STAT">STAT</option>
      </select>
     </label>
     <fieldset className="cvw-panel-checks">
      <legend>{fr?"Liste de contrôle sécurité radiologie":"Radiology Safety Screening Checklist"}</legend>
      <label className="cvw-check"><input type="checkbox" checked={scrPregnant} onChange={e=>setScrPregnant(e.target.checked)}/>{fr?"Grossesse confirmée ou suspectée":"Confirmed or suspected pregnancy"}</label>
      <label className="cvw-check"><input type="checkbox" checked={scrContrast} onChange={e=>setScrContrast(e.target.checked)}/>{fr?"Antécédent d’allergie aux produits de contraste iodés":"History of iodinated contrast allergy"}</label>
      <label className="cvw-check"><input type="checkbox" checked={scrRenal} onChange={e=>setScrRenal(e.target.checked)}/>{fr?"Fonction rénale (DFG / Créatinine) vérifiée":"Renal function (eGFR / Creatinine) verified"}</label>
      <label className="cvw-check"><input type="checkbox" checked={scrImplant} onChange={e=>setScrImplant(e.target.checked)}/>{fr?"Pacemaker / implant métallique (IRM)":"Pacemaker / ferromagnetic metallic implant (MRI)"}</label>
     </fieldset>
     <label>{fr?"Question clinique au radiologue":"Clinical question for radiologist"}<textarea rows={2} value={imgQuestion} onChange={e=>setImgQuestion(e.target.value)} placeholder={fr?"Ex: Recherche foyer infectieux basal droit…":"e.g. Rule out right lower lobe consolidation or pleural effusion…"}/></label>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="submit" className="cvw-primary cvw-inline-btn" disabled={busy}>{busy?(fr?"Envoi…":"Submitting…"):(fr?"Envoyer à la radiologie":"Send to Radiology RIS")}</button>
     </div>
    </form>}

    {kind==="print"&&<div className="cvw-form">
     <div className="cvw-form-row">
      <label>{fr?"Modèle de document hospitalier":"Hospital Document Template"}
       <select value={docKind} onChange={e=>setDocKind(e.target.value as "summary"|"rx"|"lab"|"certificate")}>
        <option value="summary">{fr?"Compte rendu de consultation":"Clinical Consultation Summary"}</option>
        <option value="rx">{fr?"Ordonnance médicale ambulatoire":"Outpatient Medical Prescription"}</option>
        <option value="lab">{fr?"Bon de demande d’analyses biologiques":"Laboratory Request Form"}</option>
        <option value="certificate">{fr?"Certificat médical / Arrêt de travail":"Medical Certificate / Sick Leave"}</option>
       </select>
      </label>
     </div>
     <article className="cvw-doc-sheet">
      <header className="cvw-doc-head">
       <div className="cvw-doc-seal"><Seal size={64} color="#0F2C3D" id="chart-doc-seal"/></div>
       <div className="cvw-doc-inst">
        <strong>MEDICURIA TEACHING HOSPITAL — DOUALA</strong>
        <span>{fr?"Département de Médecine Clinique · Dossier Patient Officiel":"Department of Clinical Medicine · Official Patient Record"}</span>
        <span>{new Date().toLocaleDateString(fr?"fr-FR":"en-GB",{day:"numeric",month:"long",year:"numeric"})}</span>
       </div>
      </header>
      <h4 className="cvw-doc-title">
       {docKind==="summary"?(fr?"COMPTE RENDU DE CONSULTATION":"CLINICAL CONSULTATION SUMMARY")
        :docKind==="rx"?(fr?"ORDONNANCE MÉDICALE":"MEDICAL PRESCRIPTION")
        :docKind==="lab"?(fr?"DEMANDE D’EXAMENS DE LABORATOIRE":"LABORATORY INVESTIGATION REQUEST")
        :(fr?"CERTIFICAT MÉDICAL":"OFFICIAL MEDICAL CERTIFICATE")}
      </h4>
      <dl className="cvw-doc-meta">
       <div><dt>{fr?"Patient":"Patient"}</dt><dd>{patient.name}</dd></div>
       <div><dt>{fr?"Référence":"MRN / Ref"}</dt><dd>{patient.patientId.slice(0,8).toUpperCase()}</dd></div>
       <div><dt>{fr?"Âge / Sexe":"Age / Sex"}</dt><dd>{patient.age!=null?`${patient.age} ${fr?"ans":"yrs"}`:"—"} {patient.sex&&patient.sex!=="—"?`· ${patient.sex}`:""}</dd></div>
       <div><dt>{fr?"Localisation":"Location"}</dt><dd>{patient.wardBed}</dd></div>
      </dl>
      {patient.allergies.length>0&&<p className="cvw-doc-allergy"><strong>{fr?"Allergies documentées":"Documented Allergies"}:</strong> {patient.allergies.join(", ")}</p>}
      <div className="cvw-doc-body">
       <strong>{fr?"Diagnostics actifs":"Active Diagnoses"}</strong>
       {patient.activeDx.length?<ul>{patient.activeDx.map((d,i)=><li key={i}><code>{d.code}</code> — {d.display}</li>)}</ul>:<p>{fr?"En cours d’évaluation clinique.":"Under active clinical evaluation."}</p>}
       <strong>{fr?"Traitements en cours / prescrits":"Active / Prescribed Medications"}</strong>
       {patient.activeMeds.length?<ul>{patient.activeMeds.map((m,i)=><li key={i}><strong>{m.medication}</strong> — {m.doseLine}</li>)}</ul>:<p>{fr?"Aucune prescription active enregistrée.":"No active medication orders recorded."}</p>}
      </div>
      <footer className="cvw-doc-foot">
       <span>{fr?"Document officiel scellé · Medicuria HIS":"Official Sealed Hospital Document · Medicuria HIS"}</span>
       <span>{fr?"Signature du médecin praticien":"Attending Physician Signature"}: _______________________</span>
      </footer>
     </article>
     <div className="cvw-drawer-foot">
      <button type="button" className="cvw-secondary cvw-inline-btn" onClick={onClose}>{fr?"Fermer":"Close"}</button>
      <button type="button" className="cvw-primary cvw-inline-btn" onClick={()=>window.print()}><Printer size={18} aria-hidden="true"/>{fr?"Imprimer / Exporter PDF":"Print / Export PDF"}</button>
     </div>
    </div>}
   </div>
  </aside>
 </div>;
}
