"use client";
/**
 * Two pages of the owner's laboratory drawing (6-laboratory.html, 17 December 2026) that the laboratory service has no read for yet:
 * Analyser results (results sent by the machines, checked one by one before they enter the record) and Sent out tests (tests sent to outside
 * laboratories). Each keeps its drawn place, tabs, columns and buttons; no row is made up and no button pretends to work: each part carries a
 * "Not connected" panel with the reason. The service has no list of analyser results waiting for review (analyser submissions are
 * server-to-server only) and no send-out record. The endpoints to build are in docs/drawings/contracts-needed/6-laboratory.yaml.
 */
import {useState,type ReactNode} from "react";
import {FileText,List,Plus,Printer,ScanLine} from "lucide-react";
import {useLab} from "../lab-kit";
import {DrawnTable} from "../lab-drawn-bits";
import {NotConnected} from "./NotConnected";
import {pages as css} from "../lab-classes";

const WORDS={
 en:{later:"Not connected",
  anNone:"The laboratory service does not list analyser results waiting for review. A result from a machine reaches the patient record only through the service.",
  anCols:["Received","Analyser","Sample","Patient","Values","Machine note","State"],anLabel:"Analyser results",review:"Review",log:"Connection log",printList:"Print worklist of analyser results",
  soTabs:["All","To send","Sent","Result received","Reviewed"],soCols:["N°","Patient","Test","Outside laboratory","Result due","State"],soLabel:"Tests sent to outside laboratories",
  soNone:"The laboratory service has no record of tests sent to outside laboratories.",soNew:"New send-out",
  labsTitle:"Outside laboratories",labsCols:["Name","Does","Telephone"],labsNone:"The laboratory service keeps no list of the hospital's outside laboratories.",labsAdd:"Add a laboratory"},
 fr:{later:"Non connecté",
  anNone:"Le service du laboratoire ne liste pas les résultats d’automate à vérifier. Un résultat d’appareil n’entre dans le dossier du patient que par le service.",
  anCols:["Reçu","Automate","Échantillon","Patient","Valeurs","Note de l’appareil","État"],anLabel:"Résultats des automates",review:"Vérifier",log:"Journal de connexion",printList:"Imprimer la liste des résultats d’automate",
  soTabs:["Toutes","À envoyer","Envoyées","Résultat reçu","Vérifiées"],soCols:["N°","Patient","Analyse","Laboratoire extérieur","Résultat attendu","État"],soLabel:"Analyses envoyées à des laboratoires extérieurs",
  soNone:"Le service du laboratoire n’a aucun enregistrement des analyses envoyées à l’extérieur.",soNew:"Nouvel envoi",
  labsTitle:"Laboratoires extérieurs",labsCols:["Nom","Fait","Téléphone"],labsNone:"Le service du laboratoire ne tient aucune liste des laboratoires extérieurs de l’hôpital.",labsAdd:"Ajouter un laboratoire"},
};

/** A drawn button that cannot work yet: it keeps its place and says why to everyone, screen readers included. */
function Later({icon,children,why,id}:{icon:ReactNode;children:ReactNode;why:string;id:string}){
 return <><button type="button" className={css.chip} disabled aria-describedby={id}>{icon}{children}</button><span id={id} className="visually-hidden">{why}</span></>;
}

export function AnalyserResults(){
 const {lang}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];
 return <div className={css.page}>
  <div className={css.bar}>
   <Later id="an-log" why={w.later} icon={<List aria-hidden="true"/>}>{w.log}</Later>
   <Later id="an-print" why={w.later} icon={<Printer aria-hidden="true"/>}>{w.printList}</Later>
  </div>
  <DrawnTable label={w.anLabel} head={[...w.anCols,<span key="a" className="visually-hidden">{w.review}</span>]}>{null}</DrawnTable>
  <NotConnected lang={l} title={w.anLabel} reason={w.anNone}/>
 </div>;
}

export function SentOutTests(){
 const {lang}=useLab();const l=lang==="fr"?"fr":"en";const w=WORDS[l];
 const [tab,setTab]=useState(0);
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={w.soLabel}>
   {w.soTabs.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={tab===i} onClick={()=>setTab(i)}>{n} (-)</button>)}
   <span className={css.spacer}/>
   <Later id="so-new" why={w.later} icon={<Plus aria-hidden="true"/>}>{w.soNew}</Later>
  </div>
  <DrawnTable label={w.soLabel} head={[...w.soCols,<span key="a" className="visually-hidden">{w.later}</span>]}>{null}</DrawnTable>
  <NotConnected lang={l} title={w.soLabel} reason={w.soNone}/>
  <h3 className={css.secTitle}><FileText aria-hidden="true"/> {w.labsTitle}</h3>
  <DrawnTable label={w.labsTitle} head={w.labsCols}>{null}</DrawnTable>
  <NotConnected lang={l} title={w.labsTitle} reason={w.labsNone}/>
  <div className={css.bar}><Later id="so-add" why={w.later} icon={<ScanLine aria-hidden="true"/>}>{w.labsAdd}</Later></div>
 </div>;
}
