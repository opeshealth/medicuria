"use client";
/** List of the hospital's document templates, with search and groups. It opens blank forms only, never a patient's document. */
import {ExternalLink,FileCheck,FilePlus,FilterX,Files,LayoutGrid,Library,Monitor,Table,Workflow} from "lucide-react";
import {useMemo,useState} from "react";
import {PROTOTYPE_CATALOG_LINKS} from "../../lib/app-shell/prototype-catalog.mjs";
import Link from "next/link";
import {documentPath} from "../../lib/app-shell/public-page-routes.mjs";
import {moduleLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {PrintText,frenchText} from "../../components/print-marks/PrintMark";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {StateMessage} from "../../components/dashboards/kit";
import "./document-catalog.css";
import {DocumentsEntryPoint} from "./DocumentsEntryPoint";

export type DocumentListItem={id:string;title:string;module:string;media:string;canonicalPrintCode:string|null;groupKeys:string[];audience:string};
export function DocumentCatalog({items,groupTitles}:{items:DocumentListItem[];groupTitles:Record<string,string>}){
 const [lang]=useShellLanguage(),L=(en:string,fr:string)=>lang==="fr"?fr:en;
 const name=(title:string)=>lang==="fr"?frenchText(title)??title:title;
 const [query,setQuery]=useState(""),[module,setModule]=useState(""),[media,setMedia]=useState(""),[scope,setScope]=useState<"all"|"canonical"|"supplementary">("all"),[sort,setSort]=useState<"module"|"title">("module"),[layout,setLayout]=useState<"cards"|"table">("cards");
 const modules=[...new Set(items.map(i=>i.module))].sort();
 const list=useMemo(()=>{
  const needle=query.trim().toLowerCase();
  const rows=items.filter(i=>(!needle||[i.id,i.title,frenchText(i.title)??"",i.module,...i.groupKeys].join(" ").toLowerCase().includes(needle))&&(!module||i.module===module)&&(!media||i.media===media)&&(scope==="all"||(scope==="canonical"?Boolean(i.canonicalPrintCode):!i.canonicalPrintCode)));
  return rows.sort((a,b)=>sort==="title"?a.title.localeCompare(b.title):a.module.localeCompare(b.module)||a.title.localeCompare(b.title));
 },[items,query,module,media,scope,sort]);
 const reset=()=>{setQuery("");setModule("");setMedia("");setScope("all");setSort("module");};
 const mediaName=(m:string)=>({a4:"A4",a5:"A5",receipt:L("Receipt","Reçu"),label:L("Label","Étiquette"),card:L("Card","Carte")} as Record<string,string>)[m]??m;
 return <div className="syn-doc-library" lang={lang}>
  <header className="syn-doc-library-hero">
   <h1>{L("Hospital documents and form templates","Documents et modèles de formulaires hospitaliers")}</h1>
   <p>{L("Open a template to see its blank layout and print a clearly marked sample. No clinical data, signature, legal consent or real payment record can be created here.","Ouvrez un modèle pour voir sa mise en page vierge et imprimer un exemple clairement marqué. Aucune donnée clinique, signature, consentement légal ou paiement réel ne peut être créé ici.")}</p>
   <dl className="syn-doc-library-summary"><div><dt>{L("Templates","Modèles")}</dt><dd>{items.length}</dd></div><div><dt>{L("Core hospital documents","Documents de référence")}</dt><dd>{items.filter(i=>i.canonicalPrintCode).length}</dd></div><div><dt>{L("Hospital areas","Domaines de l'hôpital")}</dt><dd>{modules.length}</dd></div></dl>
  </header>
  <DocumentsEntryPoint lang={lang==="fr"?"fr":"en"}/>
  <nav className="syn-doc-library-links" aria-label={L("Other catalogues","Autres catalogues")}><Link href="/hospital-documents"><Library className="icon-md" aria-hidden="true"/>{L("Hospital document catalogue","Catalogue des documents hospitaliers")}</Link><Link href="/ui/printables"><Files className="icon-md" aria-hidden="true"/>{L("Structured blank forms","Formulaires vierges structurés")}</Link>{PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog"><Monitor className="icon-md" aria-hidden="true"/>{L("Screen catalogue","Catalogue des écrans")}</Link>}{PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{L("Care pathways","Parcours de soins")}</Link>}</nav>
  <section className="syn-doc-library-controls" aria-label={L("Template filters","Filtres des modèles")}>
   <div className="syn-doc-library-top"><label>{L("Search by title or section","Rechercher par titre ou rubrique")}<input type="search" autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <label>{L("Hospital area","Domaine de l'hôpital")}<select value={module} onChange={e=>setModule(e.target.value)}><option value="">{L("All areas","Tous les domaines")}</option>{modules.map(m=><option key={m} value={m}>{moduleLabel(m,lang)}</option>)}</select></label>
   <label>{L("Paper or print size","Papier ou format d'impression")}<select value={media} onChange={e=>setMedia(e.target.value)}><option value="">{L("All sizes","Tous les formats")}</option>{["a4","a5","receipt","label","card"].map(m=><option key={m} value={m}>{mediaName(m)}</option>)}</select></label>
   <label>{L("Sort by","Trier par")}<select value={sort} onChange={e=>setSort(e.target.value as "module"|"title")}><option value="module">{L("Hospital area","Domaine de l'hôpital")}</option><option value="title">{L("Title","Titre")}</option></select></label></div>
   <div className="syn-doc-library-toolbar">
    <div role="group" aria-label={L("Template type","Type de modèle")}>{(["all","canonical","supplementary"] as const).map(v=>{const I=v==="all"?Files:v==="canonical"?FileCheck:FilePlus;return <button key={v} type="button" className="button-secondary" aria-pressed={scope===v} onClick={()=>setScope(v)}><I aria-hidden="true"/>{v==="all"?L("All templates","Tous les modèles"):v==="canonical"?L("Core templates","Modèles de référence"):L("Additional templates","Modèles complémentaires")}</button>;})}</div>
    <div role="group" aria-label={L("Display","Affichage")}><button type="button" className="button-secondary" aria-pressed={layout==="cards"} onClick={()=>setLayout("cards")}><LayoutGrid aria-hidden="true"/>{L("Cards","Cartes")}</button><button type="button" className="button-secondary" aria-pressed={layout==="table"} onClick={()=>setLayout("table")}><Table aria-hidden="true"/>{L("Table","Tableau")}</button><button type="button" className="button-secondary" onClick={reset}><FilterX aria-hidden="true"/>{L("Clear filters","Effacer les filtres")}</button></div>
   </div>
   <p className="syn-doc-library-count" role="status">{lang==="fr"?<>Affichage de {list.length} sur {items.length} modèles</>:<>Showing {list.length} of {items.length} templates</>}</p>
  </section>
  {list.length===0?<StateMessage kind="empty" lang={lang} title={L("No matching template","Aucun modèle correspondant")} message={L("Change or clear the filters to see every template.","Modifiez ou effacez les filtres pour voir tous les modèles.")}
    action={<button type="button" className="button-secondary" onClick={reset}><FilterX aria-hidden="true"/>{L("Clear filters","Effacer les filtres")}</button>}/>:layout==="cards"?
   <section className="syn-doc-library-cards" aria-label={L("Matching templates","Modèles correspondants")}>{list.map(item=><article className="syn-doc-library-card" key={item.id}><div className="syn-doc-library-cardmeta"><span>{moduleLabel(item.module,lang)}</span><span>{mediaName(item.media)}</span></div><h2><PrintText text={item.title} locale={lang}/></h2><p>{item.groupKeys.map(g=>name(groupTitles[g]??g)).join(" · ")}</p><p>{item.canonicalPrintCode?L("Core template","Modèle de référence"):L("Additional template","Modèle complémentaire")} · {L("Sample only","Exemple uniquement")}</p><Link href={documentPath(item.id)}><ExternalLink className="icon-md" aria-hidden="true"/>{L("Open complete form preview","Ouvrir l'aperçu complet")}</Link></article>)}</section>:
   <div className="syn-doc-library-table-wrap"><table><caption>{L("Matching templates","Modèles correspondants")}</caption><thead><tr><th scope="col">{L("Template type","Type de modèle")}</th><th scope="col">{L("Document title","Titre du document")}</th><th scope="col">{L("Hospital area","Domaine de l'hôpital")}</th><th scope="col">{L("Print size","Format")}</th><th scope="col">{L("Open","Ouvrir")}</th></tr></thead><tbody>{list.map(item=><tr key={item.id}><td>{item.canonicalPrintCode?L("Core template","Modèle de référence"):L("Additional template","Modèle complémentaire")}</td><td><PrintText text={item.title} locale={lang}/></td><td>{moduleLabel(item.module,lang)}</td><td>{mediaName(item.media)}</td><td><Link href={documentPath(item.id)}><ExternalLink className="icon-md" aria-hidden="true"/>{L("Open sample","Ouvrir le modèle")}</Link></td></tr>)}</tbody></table></div>}
  <footer className="syn-doc-library-footer"><p>{L("Every entry is a template for review. Patient identity, codes, results, medicine doses, tax numbering, signatures and permission to share must come from approved hospital records and be checked before real use.","Chaque entrée est un modèle à relire. Identité du patient, codes, résultats, doses de médicaments, numérotation fiscale, signatures et autorisations de partage doivent venir de dossiers hospitaliers approuvés et être vérifiés avant tout usage réel.")}</p></footer>
 </div>;
}
