/** Renders one public blank hospital form (DOC-M18-*) from blank-forms.ts inside the shared FormFrame.
 * Server component: paper only, no inputs, no actions, no patient data. */
import documentCatalog from "../../../../../registers/hospital-document-template-catalog-v1.json";
import type {M18DocId} from "../../../lib/patient-portal/documents";
import {FormFrame,FormSection,FieldGrid,WriteLine,TickBoxes,SignatureLine,BlankTable,type FormLocale} from "./FormFrame";
import {BLANK_FORMS,type Block} from "./blank-forms";
import styles from "./blank-form.module.css";

const SIGN={en:{signature:"Signature",date:"Date",name:"Full name"},fr:{signature:"Signature",date:"Date",name:"Nom et prénoms"}};

function BlockView({b,l}:{b:Block;l:FormLocale}){
 switch(b.kind){
  case "line":return <WriteLine label={b.label[l]} lines={b.lines} wide={b.wide}/>;
  case "ticks":return <div className={styles.full}><TickBoxes label={b.label[l]} options={b.options.map(o=>o[l])}/></div>;
  case "table":return <div className={styles.scroll}><BlankTable caption={b.caption[l]} columns={b.columns.map(c=>c[l])} rows={b.rows}/></div>;
  case "signature":return <div className={styles.full}><SignatureLine who={b.who[l]} signature={SIGN[l].signature} date={SIGN[l].date} name={b.name?SIGN[l].name:undefined}/></div>;
  case "note":return <p className={styles.note}>{b.text[l]}</p>;
 }
}

export function BlankFormView({docId,locale}:{docId:M18DocId;locale:FormLocale}){
 const form=BLANK_FORMS[docId];
 const raw=documentCatalog.templates.find(x=>x.id===docId);
 const title=(locale==="fr"?raw?.titleFr:raw?.title)??docId;
 return <FormFrame locale={locale} code={docId} version={documentCatalog.version} title={title} subtitle={form.subtitle[locale]}>
  {form.sections.map((s,i)=><FormSection key={i} title={s.title[locale]}>
   <FieldGrid>{s.blocks.map((b,j)=><BlockView key={j} b={b} l={locale}/>)}</FieldGrid>
  </FormSection>)}
 </FormFrame>;
}
