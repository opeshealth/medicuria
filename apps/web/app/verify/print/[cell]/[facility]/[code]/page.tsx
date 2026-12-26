import {FileCheck,ShieldCheck,ShieldX} from "lucide-react";
import s from "../../../../staff-card/staff-card.module.css";
import {PrintedTime} from "./PrintedTime";

/**
 * Public check of a printed paper (no sign-in). The QR in the letterhead footer (components/print/letterhead-model.ts) opens this page;
 * operations-core GET /api/v1/operations/public/print-verification/{cell}/{facility}/{code} (V960) answers whether the paper is a recorded
 * print of this hospital, which copy it is and when it was printed. It never shows patient data. No business rule lives here.
 */
export const dynamic="force-dynamic";

const copy={
 en:{title:"Printed document check",valid:"Genuine: this paper was printed by the hospital",invalid:"Not valid: no print of the hospital matches this code. Inform the hospital.",
  unavailable:"The check is not available right now. Try again later or call the hospital.",document:"Document",kind:"Kind",version:"Version",
  copy:"Copy number",of:"of",printed:"Printed on",original:"Original",copyWord:"Copy",
  note:"This page shows only which copy of which document this paper is. It gives no access to any hospital system or patient record.",notRecorded:"Not recorded"},
 fr:{title:"Vérification d’un document imprimé",valid:"Authentique : ce document a été imprimé par l’hôpital",invalid:"Non valide : aucune impression de l’hôpital ne correspond à ce code. Prévenez l’hôpital.",
  unavailable:"La vérification n’est pas disponible pour le moment. Réessayez plus tard ou appelez l’hôpital.",document:"Document",kind:"Type",version:"Version",
  copy:"Numéro d’exemplaire",of:"sur",printed:"Imprimé le",original:"Original",copyWord:"Copie",
  note:"Cette page indique seulement quel exemplaire de quel document est ce papier. Elle ne donne accès à aucun système de l’hôpital ni à aucun dossier de patient.",notRecorded:"Non renseigné"}
};
/** The kinds of printed paper in French; in English the kind reads as it is recorded. */
const KIND_FR:Record<string,string>={BOUND_DOCUMENT:"Document du dossier",CLINICAL_DOCUMENT:"Document clinique",CONSULTATION_DOCUMENT:"Document de consultation",DOCUMENT:"Document",
 IMAGING_REGISTER:"Registre d’imagerie",LAB_RESULT_REPORT:"Compte rendu d’analyses",LAB_STOCK_REPORT:"État du stock du laboratoire",LAB_WORKLIST:"Liste de travail du laboratoire",
 NURSING_SHEET:"Fiche infirmière",OFFICE_DOCUMENT:"Document administratif",PAGE:"Page",PRICE_LIST:"Liste des tarifs",REGISTER_PRINT:"Registre",STATISTICS_REPORT:"Rapport statistique",STATISTICS_SHEET:"Fiche statistique"};
type Answer={valid?:boolean;documentKind?:string|null;documentTitle?:string|null;documentVersion?:number|null;copyNumber?:number|null;
 printKind?:string|null;printedAt?:string|null;copiesReleased?:number|null};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Asks the operations service whether the code belongs to a print of this hospital. Null means it could not be asked; that is never shown as "not
 * valid".
 */
async function check(cell:string,facility:string,code:string):Promise<Answer|null>{
 const raw=process.env.MEDICURIA_OPS_API_ORIGIN;
 if(!raw)return null;
 if(!uuid.test(cell)||!uuid.test(facility)||!/^[A-Z2-7]{32}$/.test(code))return {valid:false};
 try{
  const url=new URL("/api/v1/operations/public/print-verification/"+cell+"/"+facility+"/"+code,new URL(raw).origin);
  const r=await fetch(url,{cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(6000)});
  if(!r.ok)return null;
  const d=await r.json();
  return d&&typeof d==="object"?d as Answer:null;
 }catch{return null;}
}

/** Shows whether a printed document is known to the hospital: yes, no, or could not be checked. Nothing about the patient is shown. */
export default async function PrintCheck({params,searchParams}:{params:Promise<{cell:string;facility:string;code:string}>;searchParams:Promise<{lang?:string}>}){
 const p=await params,q=await searchParams;
 const lang=q.lang==="fr"?"fr":"en",t=copy[lang];
 const a=await check(p.cell,p.facility,p.code);
 const v=(x?:string|null)=>x&&x.trim()?x:t.notRecorded;
 const kind=(x?:string|null)=>x&&lang==="fr"&&KIND_FR[x]?KIND_FR[x]:x?x.replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase()):t.notRecorded;
 return <main className={s.shell} lang={lang}>
  <section className={s.card} aria-labelledby="print-check-title">
   <h1 id="print-check-title" className={s.head}><FileCheck aria-hidden="true"/>{t.title}</h1>
   {a==null?<p className={`${s.verdict} ${s.bad}`} role="status"><ShieldX aria-hidden="true"/>{t.unavailable}</p>
    :a.valid?<>
     <p className={`${s.verdict} ${s.ok}`} role="status"><ShieldCheck aria-hidden="true"/>{t.valid}</p>
     <dl className={s.facts}>
      <dt>{t.document}</dt><dd>{v(a.documentTitle)}</dd>
      <dt>{t.kind}</dt><dd>{kind(a.documentKind)}</dd>
      <dt>{t.version}</dt><dd>{a.documentVersion??t.notRecorded}</dd>
      <dt>{t.copy}</dt><dd>{a.copyNumber!=null?`${a.copyNumber} ${t.of} ${a.copiesReleased??a.copyNumber} (${a.printKind==="ORIGINAL"?t.original:t.copyWord})`:t.notRecorded}</dd>
      <dt>{t.printed}</dt><dd>{a.printedAt?<PrintedTime at={a.printedAt}/>:t.notRecorded}</dd>
     </dl>
    </>
    :<p className={`${s.verdict} ${s.bad}`} role="status"><ShieldX aria-hidden="true"/>{t.invalid}</p>}
   <p className={s.note}>{t.note}</p>
  </section>
 </main>;
}
