"use client";
import {Printer,QrCode,ShieldCheck,X} from "lucide-react";
import {useRef} from "react";
import {printDocumentSrc} from "../../lib/billing-and-cashier/stored-print.mjs";
import {styles,useBilling,useBillingFlow} from "./ui";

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
};

/** In-app A4 document preview with explicit user-initiated Print & QR Authenticity verification (never auto-prints on load). */
export function PrintPreview({doc,title,onClose}:{doc:PrintedDoc|null;title?:string;onClose:()=>void}){
 const {t}=useBilling();
 const flow=useBillingFlow();
 const frame=useRef<HTMLIFrameElement>(null);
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
    </div>
    <p className={styles.hint}>
     <strong>{t("print.docNumber")}:</strong> <code>{docNumber}</code>
     {signature&&<>{" · "}<strong>{t("print.signature")}:</strong> <code>{signature}</code></>}
    </p>
   </div>
   <div className={`${styles.row} ${styles.noPrint}`}>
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
