"use client";
import {Printer,QrCode,ShieldCheck,X} from "lucide-react";
import {useRef,useState} from "react";
import drawn from "./drawn-classes";
import {printDocumentSrc} from "../../lib/billing-and-cashier/stored-print.mjs";
import {useOnScreenCopy} from "../../lib/billing-and-cashier/on-screen";
import {styles,useBilling,useBillingFlow} from "./ui";
import {InertHtml} from "../print/InertHtml";

export type PrintedDoc={
 documentId:string;
 docNumber?:string;
 docCode?:string;
 signature?:string;
 sha256?:string;
 contentDigest?:string;
 qrDataUrl?:string;
 copyNo?:number;
 duplicate?:boolean;
 official?:boolean;
 locale?:string;
 /** The paper the hospital prints this document on (A4, A4 landscape, A5 or 80mm). */
 paper?:string;
};
/** Preview widths as drawn: the browser print dialog still chooses the printer paper; the stored copy flows to it. */
const PAPERS=["A4","A5","80mm"] as const;
type Paper=typeof PAPERS[number];
const PV={en:{paper:"Paper",language:"Language",duplicateMark:"DUPLICATA · DUPLICATE"},fr:{paper:"Papier",language:"Langue",duplicateMark:"DUPLICATA · DUPLICATE"}} as const;

/** In-app A4 document preview with explicit user-initiated Print & QR Authenticity verification (never auto-prints on load). */
export function PrintPreview({doc,title,onClose}:{doc:PrintedDoc|null;title?:string;onClose:()=>void}){
 const {t,lang}=useBilling();
 const flow=useBillingFlow();
 const frame=useRef<HTMLIFrameElement>(null);
 const [paper,setPaper]=useState<Paper>("A4");
 // Two views of the same stored copy (drawing mc-inapp, 17 Dec 2026): Print preview (the paper, first) and On screen (read in the app).
 // The frame stays mounted, hidden, in the On screen view so Print prints the paper either way.
 const [view,setView]=useState<"paper"|"screen">("paper");
 const [seen,setSeen]=useState<string|undefined>(doc?.documentId);
 if(seen!==doc?.documentId){setSeen(doc?.documentId);setView("paper");}
 const onScreen=useOnScreenCopy(doc?.documentId?String(doc.documentId):undefined,view==="screen");
 const pv=PV[lang==="fr"?"fr":"en"];
 if(!doc?.documentId)return null;
 // What is printed on the paper and checked under "Verify": the stored copy's id, and the first 16 characters of its SHA-256 digest.
 const docNumber=doc.docNumber||String(doc.documentId);
 const digest=doc.contentDigest||doc.sha256||"";
 const signature=doc.signature||(digest.length>=16?digest.slice(0,16).toUpperCase():"");

 return <section className={styles.previewCard} aria-label={title||t("print.previewTitle")}>
  <div className={styles.previewHead}>
   <div className={styles.stack} style={{gap:"var(--space-1)"}}>
    <div className={styles.row}>
     <strong>{title||t("print.previewTitle")}</strong>
     <span className={`${styles.badge} ${doc.official===false?styles.warn:styles.ok}`}>
      {doc.official===false?t("s05.notOfficial"):t("s05.official")}
     </span>
     {doc.copyNo!=null&&<span className={`${styles.badge} ${doc.duplicate?styles.warn:styles.info}`}>
      {t("s05.copy",{n:doc.copyNo})}{doc.duplicate?` · ${t("s05.duplicate")}`:""}
     </span>}
     {doc.docCode&&<span className={drawn.pvTag}>{doc.docCode}</span>}
     {doc.locale&&<span className={drawn.pvTag}>{pv.language}: {doc.locale.toUpperCase()}</span>}
    </div>
    <p className={styles.hint}>
     <strong>{t("print.docNumber")}:</strong> <code>{docNumber}</code>
     {signature&&<>{" · "}<strong>{t("print.signature")}:</strong> <code>{signature}</code></>}
    </p>
   </div>
   <div className={`${styles.row} ${styles.noPrint}`}>
    <label className={drawn.pvPaper}>{pv.paper}<select className={styles.input} value={paper} onChange={e=>setPaper(e.target.value as Paper)}>{PAPERS.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
    <button type="button" className={styles.btn} onClick={()=>frame.current?.contentWindow?.print()}>
     <Printer aria-hidden="true"/>{t("print.printNow")}
    </button>
    {signature&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("verify",{docNumber,signature})}>
     <ShieldCheck aria-hidden="true"/>{t("print.verifyDoc")}
    </button>}
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onClose}>
     <X aria-hidden="true"/>{t("print.closePreview")}
    </button>
   </div>
  </div>
  {doc.qrDataUrl&&<div className={styles.previewQrNote}>
   <QrCode size={15} aria-hidden="true"/>
   <span>{t("print.docNumber")} {docNumber}</span>
  </div>}
  <div className={drawn.pvStage}>
  <div className={`${drawn.mcvBar} ${styles.noPrint}`} role="group" aria-label={t("print.previewTitle")}>
   <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{t("print.onScreen")}</button>
   <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{t("print.printPreview")}</button>
  </div>
  {view==="screen"&&(onScreen.failed?<p role="alert" className={drawn.pvTag}>{t("print.onScreenFailed")}</p>
   :onScreen.html==null?<p role="status" className={drawn.pvTag}>{t("print.reading")}</p>
   :<InertHtml className={drawn.mcv} html={onScreen.html}/>)}
  <div className={`${drawn.pvSheet}${view==="screen"?" "+drawn.mcvHide:""}`} data-paper={paper}>
  {doc.duplicate&&<div className={drawn.pvMark} aria-hidden="true">{pv.duplicateMark}</div>}
  <iframe
   key={String(doc.documentId)}
   ref={frame}
   title={title||t("print.previewTitle")}
   sandbox="allow-same-origin allow-modals"
   src={printDocumentSrc(String(doc.documentId))}
   className={`${styles.printFrame} ${drawn.pvFrame}`}
  />
  </div></div>
 </section>;
}
