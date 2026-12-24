"use client";
/** One list of all hospital documents, from the structured forms and the printed samples. */

import {ChevronLeft,ChevronRight,ExternalLink,FileText,Files,FilterX,Monitor} from "lucide-react";
import {moduleLabel,specificationLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useMemo,useState,useEffect} from "react";
import {PROTOTYPE_CATALOG_LINKS} from "../../lib/app-shell/prototype-catalog.mjs";
import Link from "next/link";
import {PrintText,frenchText} from "../../components/print-marks/PrintMark";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {DocumentsEntryPoint} from "../documents/DocumentsEntryPoint";
import {StateMessage} from "../../components/dashboards/kit";
import "./document-library.css";

export type UnifiedDocumentItem={
 id:string;title:string;titleFr:string;module:string;department:string;kind:string;
 sources:ReadonlyArray<"structured-form"|"pdf-sample">;
 href:string;alternateHref?:string;canonical:boolean;fields:number;
};
type Props={items:UnifiedDocumentItem[]};
export default function UnifiedHospitalDocuments({items}:Props){
 const [q,setQ]=useState(""),[module,setModule]=useState("all"),[kind,setKind]=useState("all"),[source,setSource]=useState("all"),[page,setPage]=useState(1);
 const [interactive,setInteractive]=useState(false);
 const [lang]=useShellLanguage(),L=(en:string,fr:string)=>lang==="fr"?fr:en;
 const kindName=(k:string)=>(lang==="fr"?frenchText(k):null)??k.replaceAll("-"," ");
 useEffect(()=>setInteractive(true),[]);
 const modules=useMemo(()=>[...new Set(items.map(x=>x.module))].sort(),[items]);
 const kinds=useMemo(()=>[...new Set(items.map(x=>x.kind))].sort(),[items]);
 const filtered=useMemo(()=>{
  const search=q.trim().toLocaleLowerCase();
  return items.filter(x=>(module==="all"||x.module===module)&&(kind==="all"||x.kind===kind)&&(source==="all"||x.sources.includes(source as "structured-form"|"pdf-sample"))&&(!search||[x.id,x.title,x.titleFr,x.department,x.module,x.kind,frenchText(x.title)??""].join(" ").toLocaleLowerCase().includes(search)))
   .sort((a,b)=>Number(b.canonical)-Number(a.canonical)||a.module.localeCompare(b.module)||a.title.localeCompare(b.title));
 },[items,q,module,kind,source]);
 const perPage=30,totalPages=Math.max(1,Math.ceil(filtered.length/perPage)),current=Math.min(page,totalPages);
 const shown=filtered.slice((current-1)*perPage,current*perPage);
 const clear=()=>{setQ("");setModule("all");setKind("all");setSource("all");setPage(1)};
 const canonical=items.filter(x=>x.canonical).length;
 return <main className="syn-unified-docs" lang={lang}>
  <header className="syn-unified-hero">
   <h1>{L("Hospital document catalogue","Catalogue des documents hospitaliers")}</h1>
   <p>{L("Browse the blank document templates of the hospital. Every preview is an unissued, marked example.","Parcourez les modèles de documents vierges de l'hôpital. Chaque aperçu est un exemple non délivré et marqué.")}</p>
   <dl className="syn-unified-stats"><div><dt>{L("Document templates","Modèles de documents")}</dt><dd>{items.length}</dd></div><div><dt>{L("Hospital areas","Domaines de l'hôpital")}</dt><dd>{modules.length}</dd></div><div><dt>{L("Core hospital documents","Documents de référence")}</dt><dd>{canonical}</dd></div></dl>
  </header>
  <DocumentsEntryPoint lang={lang==="fr"?"fr":"en"}/>
  <nav className="syn-unified-links" aria-label={L("Other catalogues","Autres catalogues")}><Link href="/ui/printables"><Files className="icon-md" aria-hidden="true"/>{L("Structured blank forms","Formulaires vierges structurés")}</Link><Link href="/documents"><FileText className="icon-md" aria-hidden="true"/>{L("PDF document samples","Modèles de documents PDF")}</Link>{PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog"><Monitor className="icon-md" aria-hidden="true"/>{L("Screen catalogue","Catalogue des écrans")}</Link>}</nav>
  <aside className="syn-unified-warning"><strong>{L("Not approved for clinical or financial use.","Non approuvé pour un usage clinique ou financier.")}</strong><p>{L("These are blank examples, and some templates cover similar documents. No real patient, medicine, consent, payment, barcode or signature data is shown.","Ce sont des exemples vierges, et certains modèles couvrent des documents proches. Aucune donnée réelle de patient, médicament, consentement, paiement, code-barres ou signature n'est affichée.")}</p></aside>
  <section className="syn-unified-filters" aria-label={L("Document filters","Filtres des documents")}>
   <label>{L("Search by title or department","Rechercher par titre ou service")}<input disabled={!interactive} type="search" autoComplete="off" value={q} onChange={e=>{setQ(e.target.value);setPage(1)}}/></label>
   <label>{L("Hospital area","Domaine de l'hôpital")}<select disabled={!interactive} value={module} onChange={e=>{setModule(e.target.value);setPage(1)}}><option value="all">{L("All areas","Tous les domaines")}</option>{modules.map(x=><option key={x} value={x}>{moduleLabel(x,lang)}</option>)}</select></label>
   <label>{L("Document type","Type de document")}<select disabled={!interactive} value={kind} onChange={e=>{setKind(e.target.value);setPage(1)}}><option value="all">{L("Every type","Tous les types")}</option>{kinds.map(x=><option key={x} value={x}>{kindName(x)}</option>)}</select></label>
   <label>{L("Layout","Mise en page")}<select disabled={!interactive} value={source} onChange={e=>{setSource(e.target.value);setPage(1)}}><option value="all">{L("Both layouts","Les deux mises en page")}</option><option value="structured-form">{L("Structured blank forms","Formulaires vierges structurés")}</option><option value="pdf-sample">{L("PDF samples","Modèles PDF")}</option></select></label>
   <button type="button" className="button-secondary" disabled={!interactive} onClick={clear}><FilterX aria-hidden="true"/>{L("Clear all filters","Effacer tous les filtres")}</button>
  </section>
  <p className="syn-unified-results" role="status"><strong>{filtered.length}</strong> {L("matching templates","modèles correspondants")} · {L("Page","Page")} {current} {L("of","sur")} {totalPages}</p>
  <div className="syn-unified-grid">{shown.map(d=><article className="syn-unified-card" key={d.id}>
    <div className="syn-unified-card-head"><span>{d.canonical?L("Core template","Modèle de référence"):L("Additional template","Modèle complémentaire")}</span><span data-module-id={d.module}>{moduleLabel(d.module,lang)}</span></div>
    <h2><Link href={d.href}>{lang==="fr"&&d.titleFr?d.titleFr:<PrintText text={d.title} locale={lang}/>}</Link></h2>
    {d.titleFr&&<p lang={lang==="fr"?"en":"fr"}>{lang==="fr"?d.title:d.titleFr}</p>}
    <p>{specificationLabel(d.department,lang)}</p><p>{kindName(d.kind)} · {d.fields} {L("fields or groups","champs ou groupes")}</p>
    <div className="syn-unified-actions"><Link href={d.href}><ExternalLink className="icon-md" aria-hidden="true"/>{L("View blank sample","Voir le modèle vierge")}</Link>{d.alternateHref&&<Link href={d.alternateHref}><FileText className="icon-md" aria-hidden="true"/>{L("Alternative PDF layout","Autre mise en page PDF")}</Link>}</div>
   </article>)}</div>
  {shown.length===0&&<StateMessage kind="empty" lang={lang} title={L("No matching templates","Aucun modèle correspondant")} message={L("Change or clear the filters to see every template.","Modifiez ou effacez les filtres pour voir tous les modèles.")}
   action={<button type="button" className="button-secondary" disabled={!interactive} onClick={clear}><FilterX aria-hidden="true"/>{L("Clear all filters","Effacer tous les filtres")}</button>}/>}
  <nav className="syn-unified-pages" aria-label={L("Document pages","Pages de documents")}><button type="button" className="button-secondary" disabled={!interactive||current===1} onClick={()=>setPage(x=>Math.max(1,x-1))}><ChevronLeft aria-hidden="true"/>{L("Previous","Précédent")}</button><span>{L("Page","Page")} {current} / {totalPages}</span><button type="button" className="button-secondary" disabled={!interactive||current===totalPages} onClick={()=>setPage(x=>Math.min(totalPages,x+1))}><ChevronRight aria-hidden="true"/>{L("Next","Suivant")}</button></nav>
  <footer><p>{L("Every template needs the hospital's own clinical, legal, tax, privacy, accessibility, translation, signing, retention and printing review before real use.","Chaque modèle exige une revue clinique, juridique, fiscale, de confidentialité, d'accessibilité, de traduction, de signature, de conservation et d'impression propre à l'hôpital avant tout usage réel.")}</p></footer>
 </main>;
}
