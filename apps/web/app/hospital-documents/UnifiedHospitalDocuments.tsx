"use client";

import {ChevronLeft,ChevronRight,ExternalLink,FileText,Files,FilterX,Monitor} from "lucide-react";
import {moduleLabel,specificationLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {useMemo,useState,useEffect} from "react";
import Link from "next/link";
import {PrintText,frenchText} from "../../components/print-marks/PrintMark";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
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
   <p className="syn-unified-kicker">{L("Medicuria · Hospital print and forms","Medicuria · Impressions et formulaires hospitaliers")}</p>
   <h1>{L("Hospital document catalogue","Catalogue des documents hospitaliers")}</h1>
   <p>{L("Browse the reconciled blank document library. Structured forms and PDF-oriented samples are preserved together, including core hospital templates. Every preview remains an unissued, watermarked example.","Parcourez la bibliothèque de documents vierges : formulaires structurés et modèles orientés PDF, dont les modèles hospitaliers de référence. Chaque aperçu reste un exemple non délivré et marqué.")}</p>
   <div className="syn-unified-stats"><div><strong>{items.length}</strong><span>{L("Unique template identifiers","Codes de modèles distincts")}</span></div><div><strong>{modules.length}</strong><span>{L("Canonical modules","Modules")}</span></div><div><strong>{canonical}</strong><span>{L("Core hospital outputs","Documents de référence")}</span></div></div>
  </header>
  <nav className="syn-unified-links" aria-label={L("Document workspaces","Espaces documentaires")}><Link href="/ui/printables"><Files className="icon-md" aria-hidden="true"/>{L("Structured blank forms — 376","Formulaires vierges structurés — 376")}</Link><Link href="/documents"><FileText className="icon-md" aria-hidden="true"/>{L("PDF-oriented document samples — 304","Modèles orientés PDF — 304")}</Link><Link href="/ui/catalog"><Monitor className="icon-md" aria-hidden="true"/>{L("All 261 clinical interface routes","Les 261 écrans cliniques")}</Link></nav>
  <aside className="syn-unified-warning"><strong>{L("Not approved for clinical or financial issuance.","Non approuvé pour une délivrance clinique ou financière.")}</strong><p>{L("Counts represent distinct template codes, not a guarantee of 662 clinically distinct or approved form types. Some records cover similar real-world documents. No live patient, medication, consent, payment, barcode or signature data is connected.","Les totaux comptent des codes de modèles distincts, sans garantir 662 formulaires cliniquement différents ou approuvés. Certains couvrent des documents proches. Aucune donnée réelle de patient, médicament, consentement, paiement, code-barres ou signature n'est connectée.")}</p></aside>
  <section className="syn-unified-filters" aria-label={L("Document filters","Filtres des documents")}>
   <label>{L("Search by title or department","Rechercher par titre ou service")}<input disabled={!interactive} type="search" autoComplete="off" placeholder={L("Find a form, report, receipt or consent","Formulaire, compte rendu, reçu ou consentement")} value={q} onChange={e=>{setQ(e.target.value);setPage(1)}}/></label>
   <label>{L("Hospital module","Module hospitalier")}<select disabled={!interactive} value={module} onChange={e=>{setModule(e.target.value);setPage(1)}}><option value="all">{L("All 40 modules","Les 40 modules")}</option>{modules.map(x=><option key={x} value={x}>{moduleLabel(x,lang)}</option>)}</select></label>
   <label>{L("Document type","Type de document")}<select disabled={!interactive} value={kind} onChange={e=>{setKind(e.target.value);setPage(1)}}><option value="all">{L("Every type","Tous les types")}</option>{kinds.map(x=><option key={x} value={x}>{kindName(x)}</option>)}</select></label>
   <label>{L("Template family","Famille de modèles")}<select disabled={!interactive} value={source} onChange={e=>{setSource(e.target.value);setPage(1)}}><option value="all">{L("Both families","Les deux familles")}</option><option value="structured-form">{L("Structured blank forms","Formulaires vierges structurés")}</option><option value="pdf-sample">{L("PDF-oriented samples","Modèles orientés PDF")}</option></select></label>
   <button type="button" disabled={!interactive} onClick={clear}><FilterX aria-hidden="true"/>{L("Clear all filters","Effacer tous les filtres")}</button>
  </section>
  <p className="syn-unified-results" role="status"><strong>{filtered.length}</strong> {L("matching template identifiers","modèles correspondants")} · Page {current} {L("of","sur")} {totalPages}</p>
  <div className="syn-unified-grid">{shown.map(d=><article className="syn-unified-card" key={d.id}>
    <div className="syn-unified-card-head"><span>{d.canonical?L("Core template","Modèle de référence"):L("Additional template","Modèle complémentaire")}</span><span data-module-id={d.module}>{moduleLabel(d.module,lang)}</span></div>
    <h2><Link href={d.href}>{lang==="fr"&&d.titleFr?d.titleFr:<PrintText text={d.title} locale={lang}/>}</Link></h2>
    {d.titleFr&&<p lang={lang==="fr"?"en":"fr"} className="syn-unified-fr">{lang==="fr"?d.title:d.titleFr}</p>}
    <p>{specificationLabel(d.department,lang)}</p><p className="syn-unified-kind">{kindName(d.kind)} · {d.fields} {L("defined fields/groups","champs ou groupes définis")}</p>
    <div className="syn-unified-actions"><Link href={d.href}><ExternalLink className="icon-md" aria-hidden="true"/>{L("View blank sample","Voir le modèle vierge")}</Link>{d.alternateHref&&<Link href={d.alternateHref}><FileText className="icon-md" aria-hidden="true"/>{L("Alternative PDF layout","Autre mise en page PDF")}</Link>}</div>
   </article>)}</div>
  {shown.length===0&&<section className="syn-unified-empty"><h2>{L("No matching forms","Aucun formulaire correspondant")}</h2><p>{L("Adjust the filters to view the full proposed catalogue.","Ajustez les filtres pour voir tout le catalogue proposé.")}</p><button type="button" disabled={!interactive} onClick={clear}><FilterX aria-hidden="true"/>{L("Clear filters","Effacer les filtres")}</button></section>}
  <nav className="syn-unified-pages" aria-label={L("Document pages","Pages de documents")}><button type="button" disabled={!interactive||current===1} onClick={()=>setPage(x=>Math.max(1,x-1))}><ChevronLeft aria-hidden="true"/>{L("Previous","Précédent")}</button><span>Page {current} / {totalPages}</span><button type="button" disabled={!interactive||current===totalPages} onClick={()=>setPage(x=>Math.min(totalPages,x+1))}>{L("Next","Suivant")}<ChevronRight aria-hidden="true"/></button></nav>
  <footer><p>{L("All templates require hospital-specific clinical, legal, tax, privacy, accessibility, translation, signing, retention and printer-profile review before real issuance. The two source libraries are preserved for comparison and controlled consolidation.","Tous les modèles exigent une revue clinique, juridique, fiscale, de confidentialité, d'accessibilité, de traduction, de signature, de conservation et d'impression propre à l'hôpital avant toute délivrance réelle.")}</p></footer>
 </main>;
}
