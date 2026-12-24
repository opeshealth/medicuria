"use client";
/** List of signed documents whose time to be reviewed has come, inside the archive page. Reading only: nothing is deleted from here. */
import {RefreshCw} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {OperationsError,call} from "./TemplateFrame";

/**
 * PA-13, M31-S06: signed documents whose retention period has reached its review date. Read only: nothing is deleted from here, and no
 * deletion route is proxied. A document keeps the retention code it was signed with; the review follows the hospital's own procedure.
 */
type Due={itemId:string;documentVersion:number;retentionCode:string;retentionPeriodMonths:number;reviewBasisRef:string;codeStatus:string;signedAt:string;reviewDueAt:string};
const TEXT={
 en:{title:"Documents due for retention review",intro:"Signed documents whose retention period has reached its review date. Nothing is deleted here; follow the hospital's review procedure.",
  none:"No document is due for review.",document:"Document",version:"Version",code:"Retention code",period:"Period (months)",signed:"Signed",due:"Review due",basis:"Basis",
  untitled:"Document not on the current archive page",refresh:"Refresh",denied:"Your role cannot view the retention review list.",unavailable:"The retention review list is not available now.",
  RETIRED:"code retired",ACTIVE:"code in use"},
 fr:{title:"Documents à revoir pour la conservation",intro:"Documents signés dont la durée de conservation a atteint la date de revue. Rien n'est supprimé ici ; suivez la procédure de revue de l'hôpital.",
  none:"Aucun document n'est à revoir.",document:"Document",version:"Version",code:"Code de conservation",period:"Durée (mois)",signed:"Signé",due:"Revue prévue",basis:"Fondement",
  untitled:"Document absent de la page d'archives affichée",refresh:"Actualiser",denied:"Votre rôle ne permet pas de voir la liste de revue de conservation.",unavailable:"La liste de revue de conservation n'est pas disponible.",
  RETIRED:"code retiré",ACTIVE:"code en vigueur"}
} as const;
export function RetentionReviewDue({lang,titles}:{lang:"en"|"fr";titles:Record<string,string>}){
 useFacilityProfile();
 const t=TEXT[lang];
 const [rows,setRows]=useState<Due[]|null>(null),[problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const load=useCallback(async()=>{
  try{setRows(await call<Due[]>("M31/retention/review-due?limit=100"));setProblem(null);}
  catch(e){const s=e instanceof OperationsError?e.status:0;setProblem(s===401||s===403?"denied":"unavailable");}
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load);
 return <section className={styles.opsPanel} aria-labelledby="m31-review-due-h">
  <div className={styles.opsHeader}><h3 id="m31-review-due-h">{t.title}</h3><button type="button" className="button" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <p>{t.intro}</p>
  {problem&&<p role="alert">{t[problem]}</p>}
  {!problem&&rows&&(rows.length===0?<p>{t.none}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t.title} tabIndex={0}><table className={styles.opsTable}>
   <thead><tr><th scope="col">{t.document}</th><th scope="col">{t.version}</th><th scope="col">{t.code}</th><th scope="col">{t.period}</th><th scope="col">{t.signed}</th><th scope="col">{t.due}</th><th scope="col">{t.basis}</th></tr></thead>
   <tbody>{rows.map(r=><tr key={r.itemId+"@"+r.documentVersion}><td>{titles[r.itemId]??t.untitled}</td><td>{r.documentVersion}</td>
    <td>{r.retentionCode}{r.codeStatus==="RETIRED"?" ("+t.RETIRED+")":""}</td><td>{r.retentionPeriodMonths}</td><td>{showTime(r.signedAt)}</td><td><strong>{showTime(r.reviewDueAt)}</strong></td><td>{r.reviewBasisRef}</td></tr>)}</tbody>
  </table></div>)}
 </section>;
}
