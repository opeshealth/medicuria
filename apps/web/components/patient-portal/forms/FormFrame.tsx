/** Shared frame of the public blank hospital forms (DOC-M18-*): screen toolbar (back, print), A4 paper with the hospital
 * letterhead, the form title, the form body (children) and a discreet footer. Server component; no patient data. */
import type {ReactNode} from "react";
import Link from "next/link";
import {ArrowLeft} from "lucide-react";
import {FormLetterhead} from "./FormLetterhead";
import {PrintButton} from "./PrintButton";
import styles from "./form-frame.module.css";

export type FormLocale="en"|"fr";
export const FRAME_TEXT:Record<FormLocale,{back:string;print:string;blank:string;version:string;page:string}>={
 en:{back:"All hospital forms",print:"Print",blank:"Blank form, no personal information",version:"version",page:"Form"},
 fr:{back:"Tous les formulaires de l'hôpital",print:"Imprimer",blank:"Formulaire vierge, sans information personnelle",version:"version",page:"Formulaire"}
};

/** Frame of a printable portal form: tool bar on screen, letterhead, code and version on paper. */
export function FormFrame({locale,code,version,title,subtitle,children}:{locale:FormLocale;code:string;version:string;title:string;subtitle?:string;children:ReactNode}){
 const t=FRAME_TEXT[locale];
 return <main lang={locale} className={styles.frame}>
  <nav className={styles.toolbar} aria-label={t.page}>
   <Link href={"/portal/documents?lang="+locale}><ArrowLeft aria-hidden="true" strokeWidth={2}/>{t.back}</Link>
   <PrintButton label={t.print}/>
  </nav>
  <article className={styles.paper+" mc-lh-paper"} aria-labelledby="form-title">
   <header className={styles.head}>
    <FormLetterhead locale={locale}/>
    <p className={styles.code}><span>{code}</span></p>
   </header>
   <h1 id="form-title" className={styles.title}>{title}</h1>
   {subtitle&&<p className={styles.subtitle}>{subtitle}</p>}
   <div className={styles.body}>{children}</div>
   <footer className={styles.footer}>{t.blank} · {code} · {t.version} {version}</footer>
  </article>
 </main>;
}

/** Building blocks for the forms, so every form draws lines, boxes and signatures the same way. */
export function FormSection({title,children}:{title:string;children:ReactNode}){
 return <section className={styles.section}><h2>{title}</h2>{children}</section>;
}
/** A labelled ruled line to write on; lines>1 gives several lines. */
export function WriteLine({label,lines=1,wide=false}:{label:string;lines?:number;wide?:boolean}){
 return <div className={wide?styles.fieldWide:styles.field}><span className={styles.label}>{label}</span>
  {Array.from({length:lines},(_,i)=><span key={i} aria-hidden="true" className={styles.rule}/>)}</div>;
}
export function FieldGrid({children}:{children:ReactNode}){return <div className={styles.grid}>{children}</div>;}
/** Tick boxes to choose from. */
export function TickBoxes({label,options}:{label:string;options:string[]}){
 return <fieldset className={styles.ticks}><legend className={styles.label}>{label}</legend>
  <ul>{options.map(o=><li key={o}><span aria-hidden="true" className={styles.box}/>{o}</li>)}</ul></fieldset>;
}
/** Signature, name and date block. */
export function SignatureLine({who,signature,date,name}:{who:string;signature:string;date:string;name?:string}){
 return <div className={styles.signature}><p className={styles.label}>{who}</p>
  <div className={styles.grid}>{name&&<WriteLine label={name}/>}<WriteLine label={signature}/><WriteLine label={date}/></div></div>;
}
/** A table with empty rows to fill in (medicines, operations...). */
export function BlankTable({caption,columns,rows=4}:{caption:string;columns:string[];rows?:number}){
 return <table className={styles.table}><caption className={styles.label}>{caption}</caption>
  <thead><tr>{columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
  <tbody>{Array.from({length:rows},(_,i)=><tr key={i}>{columns.map(c=><td key={c}>&nbsp;</td>)}</tr>)}</tbody></table>;
}
