"use client";
import {ArrowRight} from "lucide-react";
import Link from "next/link";
import {NAV,RlFrame,styles,useRl} from "./ui";

function Body(){
 const {t}=useRl();
 return <ul className={styles.hub}>
  {NAV.map(n=><li key={n.href} className={styles.card}>
   <p className={styles.eyebrow}><span className={styles.mono}>{n.id}</span></p>
   <h2>{t(n.key)}</h2>
   <Link className={styles.btn} href={n.href}>{t("hub.open")}<ArrowRight aria-hidden="true"/></Link>
  </li>)}
 </ul>;
}
export default function Hub(){
 return <RlFrame active="reliability-hub" title="hub.title" intro="hub.intro"><Body/></RlFrame>;
}
