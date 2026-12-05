import type {ReactNode} from "react";
import styles from "./page-header.module.css";

/** The single page frame heading under the breadcrumb: title, optional subtitle, optional primary actions on the right. */
export function PageHeader({title,subtitle,actions,id}:{title:ReactNode;subtitle?:ReactNode;actions?:ReactNode;id?:string}){
 return <header className={styles.pageHeader}>
  <div className={styles.text}>
   <h1 id={id} className={styles.title}>{title}</h1>
   {subtitle?<p className={styles.subtitle}>{subtitle}</p>:null}
  </div>
  {actions?<div className={styles.actions}>{actions}</div>:null}
 </header>;
}
