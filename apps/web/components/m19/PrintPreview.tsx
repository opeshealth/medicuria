"use client";
import {Printer,QrCode,ShieldCheck,X} from "lucide-react";
import {useRef} from "react";
import {printDocumentSrc} from "../../lib/m19/stored-print.mjs";
import {styles,useBilling,useBillingFlow} from "./ui";

export type PrintedDoc={
 documentId:string;
 docNumber?:string;
 docCode?:string;
 signature?:string;
 sha256?:string;
 qrDataUrl?:string;
 copyNo?:number;
 duplicate?:boolean;
 official?:boolean;
};

/** In-app A4 document preview with explicit user-initiated Print & QR Authenticity verification (never auto-prints on load). */
export function PrintPreview({doc,title,onClose}:{doc:PrintedDoc|null;title?:string;onClose:()=>void}){
 const {t}=useBilling();
 const flow=useBillingFlow();
 const frame=useRef<HTMLIFrameElement>(null);
 if(!doc?.documentId)return null;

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
    </div>
    {(doc.docNumber||doc.signature)&&<p className={styles.hint}>
     {doc.docNumber&&<><strong>{t("print.docNumber")}:</strong> <code>{doc.docNumber}</code>{" · "}</>}
     {doc.signature&&<><strong>{t("print.signature")}:</strong> <code>{doc.signature}</code></>}
    </p>}
   </div>
   <div className={`${styles.row} ${styles.noPrint}`}>
    <button type="button" className={styles.btn} onClick={()=>frame.current?.contentWindow?.print()}>
     <Printer aria-hidden="true"/>{t("print.printNow")}
    </button>
    {doc.docNumber&&<button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>flow.go("verify",{docNumber:doc.docNumber,signature:doc.signature})}>
     <ShieldCheck aria-hidden="true"/>{t("print.verifyDoc")}
    </button>}
    <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onClose}>
     <X aria-hidden="true"/>{t("print.closePreview")}
    </button>
   </div>
  </div>
  {doc.qrDataUrl&&<div className={styles.previewQrNote}>
   <QrCode size={15} aria-hidden="true"/>
   <span>{t("print.docNumber")} {doc.docNumber}</span>
  </div>}
  <iframe
   key={String(doc.documentId)}
   ref={frame}
   title={title||t("print.previewTitle")}
   sandbox="allow-same-origin allow-modals"
   src={printDocumentSrc(String(doc.documentId))}
   className={styles.printFrame}
  />
 </section>;
}
