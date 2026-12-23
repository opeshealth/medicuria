"use client";
/** Library of printable hospital documents, with search and pages. It shows blank templates only. */
import {useMemo,useState} from "react";
import {PROTOTYPE_CATALOG_LINKS} from "../../../lib/app-shell/prototype-catalog.mjs";
import Link from "next/link";
import {printablePath} from "../../../lib/app-shell/public-page-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {FileText,Search,FilterX,ChevronLeft,ChevronRight,Printer,ShieldAlert,Library,Monitor,Workflow,Blocks,LayoutGrid} from "lucide-react";
import type {PrintTemplate} from "./registry";
import "./library.css";
import {DocumentsEntryPoint} from "../../documents/DocumentsEntryPoint";

type Props={templates:PrintTemplate[]};
const PER_PAGE=24;
const priorities=new Set(Array.from({length:18},(_,i)=>"P"+String(i+1).padStart(2,"0")));

const COPY={
 en:{
  eyebrow:"Medicuria · Hospital document template library",
  title:"Hospital forms, reports and printable documents",
  introBefore:"Blank print-ready design specimens covering clinical care, diagnostics, consent, payments, pharmacy, operations and hospital governance. Every document is marked ",
  sampleMark:"SAMPLE — NOT VALID",
  introAfter:" until hospital-specific review and source integration.",
  templateTypes:"Template types",
  serviceGroups:"Hospital service groups",
  reconciled:"All reconciled hospital forms",
  catalog:"261-screen interface catalogue",
  workflows:"14 hospital workflows",
  components:"UI components",
  alertTitle:"Not a clinical, legal or fiscal issuance service",
  alertBody:"All templates contain blank fields and clearly printed sample markings. No patient records, medication orders, receipts, signatures, barcodes or official document identifiers are generated.",
  filtersAria:"Template search and filters",
  searchLabel:"Search templates, fields and departments",
  searchPlaceholder:"e.g., laboratory, prescription, consent, invoice, admission",
  department:"Department",
  allDepartments:"All departments",
  category:"Form category",
  allCategories:"All document types",
  canonicalOnly:"Only 18 canonical outputs",
  reset:"Reset filters",
  matching:"matching forms",
  pageOf:(c:number,p:number)=>`Page ${c} of ${p}`,
  canonical:"Canonical",
  sections:(s:number,f:number)=>`${s} sections · ${f} documented field groups`,
  blankSample:"Blank sample",
  previewAria:(name:string)=>`Preview blank ${name}`,
  previewPrint:"Preview print",
  emptyTitle:"No matching documents",
  emptyBody:"Change the filters or search terms. All registered templates remain available.",
  showAll:"Show all templates",
  paginationAria:"Document template pages",
  prev:"Previous",
  next:"Next",
  footer:"Clinical templates require hospital-specific qualified sign-off; fiscal fields and regulated numbering require jurisdiction-specific verification. These catalogued samples may be printed as blank, non-valid proofs only."
 },
 fr:{
  eyebrow:"Medicuria · Bibliothèque des modèles de documents hospitaliers",
  title:"Formulaires, rapports et documents imprimables de l’hôpital",
  introBefore:"Modèles vierges prêts à imprimer couvrant les soins cliniques, diagnostics, consentements, paiements, pharmacie, opérations et gouvernance hospitalière. Chaque document porte la mention ",
  sampleMark:"SPÉCIMEN — NON VALIDE",
  introAfter:" jusqu’à la validation par l’établissement et l’intégration source.",
  templateTypes:"Types de modèles",
  serviceGroups:"Groupes de services hospitaliers",
  reconciled:"Tous les formulaires hospitaliers harmonisés",
  catalog:"Catalogue des 261 écrans",
  workflows:"14 parcours hospitaliers",
  components:"Composants d’interface",
  alertTitle:"Ceci n’est pas un service d’émission clinique, juridique ou fiscale",
  alertBody:"Tous les modèles comportent des champs vierges et un marquage spécimen visible. Aucun dossier patient, ordonnance, reçu, signature, code-barres ou identifiant officiel n’est généré.",
  filtersAria:"Recherche et filtres des modèles",
  searchLabel:"Rechercher des modèles, champs et services",
  searchPlaceholder:"p. ex. laboratoire, ordonnance, consentement, facture, admission",
  department:"Service",
  allDepartments:"Tous les services",
  category:"Catégorie de formulaire",
  allCategories:"Tous les types de documents",
  canonicalOnly:"Uniquement les 18 documents canoniques",
  reset:"Réinitialiser les filtres",
  matching:"formulaires correspondants",
  pageOf:(c:number,p:number)=>`Page ${c} sur ${p}`,
  canonical:"Canonique",
  sections:(s:number,f:number)=>`${s} sections · ${f} groupes de champs documentés`,
  blankSample:"Spécimen vierge",
  previewAria:(name:string)=>`Aperçu vierge : ${name}`,
  previewPrint:"Aperçu d’impression",
  emptyTitle:"Aucun document correspondant",
  emptyBody:"Modifiez les filtres ou les termes de recherche. Tous les modèles enregistrés restent disponibles.",
  showAll:"Afficher tous les modèles",
  paginationAria:"Pages des modèles de documents",
  prev:"Précédent",
  next:"Suivant",
  footer:"Les modèles cliniques exigent une validation qualifiée propre à l’établissement ; les champs fiscaux et la numérotation réglementée exigent une vérification juridictionnelle. Ces modèles ne peuvent être imprimés qu’à titre d’épreuves vierges non valides."
 }
} as const;

export default function PrintLibraryClient({templates}:Props){
 const [lang]=useShellLanguage();
 const fr=lang==="fr";
 const c=COPY[fr?"fr":"en"];
 const [query,setQuery]=useState(""),[domain,setDomain]=useState("all"),[kind,setKind]=useState("all"),[coreOnly,setCoreOnly]=useState(false),[page,setPage]=useState(1);
 const domains=useMemo(()=>[...new Map(templates.map(t=>[t.domain,{id:t.domain,en:t.domainEn,fr:t.domainFr}])).values()].sort((a,b)=>(fr?a.fr:a.en).localeCompare(fr?b.fr:b.en)),[templates,fr]);
 const kinds=useMemo(()=>[...new Set(templates.map(t=>t.kind))].sort(),[templates]);
 const sorted=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase();
  return templates.filter(t=>(domain==="all"||domain===t.domain)&&(kind==="all"||kind===t.kind)&&(!coreOnly||priorities.has(t.id))&&(!q||[t.en,t.fr,t.id,t.domainEn,t.domainFr,t.kind,t.module,...t.sections.flatMap(s=>[s.heading,...s.fields])].join(" ").toLocaleLowerCase().includes(q)))
   .sort((a,b)=>Number(priorities.has(b.id))-Number(priorities.has(a.id))||(priorities.has(a.id)&&priorities.has(b.id)?a.id.localeCompare(b.id):(fr?a.domainFr:a.domainEn).localeCompare(fr?b.domainFr:b.domainEn)||(fr?a.fr:a.en).localeCompare(fr?b.fr:b.en)));
 },[query,domain,kind,coreOnly,templates,fr]);
 const pages=Math.max(1,Math.ceil(sorted.length/PER_PAGE));
 const current=Math.min(page,pages);
 const display=sorted.slice((current-1)*PER_PAGE,current*PER_PAGE);
 const reset=()=>{setQuery("");setDomain("all");setKind("all");setCoreOnly(false);setPage(1);};

 return <div className="syn-library" lang={lang}>
  <header className="syn-library-hero">
   <div>
    <p className="syn-library-eyebrow"><FileText size={16} aria-hidden="true"/> {c.eyebrow}</p>
    <h1>{c.title}</h1>
    <p>{c.introBefore}<strong>{c.sampleMark}</strong>{c.introAfter}</p>
   </div>
   <div className="syn-library-count">
    <strong>{templates.length}</strong><span>{c.templateTypes}</span>
    <strong>{domains.length}</strong><span>{c.serviceGroups}</span>
   </div>
  </header>
  <DocumentsEntryPoint lang={lang==="fr"?"fr":"en"}/>
  <div className="syn-library-links">
   <Link href="/hospital-documents"><Library className="icon-md" aria-hidden="true"/>{c.reconciled}</Link>
   {PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog"><Monitor className="icon-md" aria-hidden="true"/>{c.catalog}</Link>}
   {PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{c.workflows}</Link>}
   {PROTOTYPE_CATALOG_LINKS&&<Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>{c.components}</Link>}
  </div>
  <section className="syn-library-alert" role="status">
   <ShieldAlert size={20} aria-hidden="true"/>
   <div><strong>{c.alertTitle}</strong><p>{c.alertBody}</p></div>
  </section>
  <section className="syn-library-filters" aria-label={c.filtersAria}>
   <label className="syn-library-search">
    <span>{c.searchLabel}</span>
    <span className="syn-library-input-wrap">
     <Search size={20} aria-hidden="true"/>
     <input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}} placeholder={c.searchPlaceholder} autoComplete="off"/>
    </span>
   </label>
   <label>
    <span>{c.department}</span>
    <select value={domain} onChange={e=>{setDomain(e.target.value);setPage(1);}}>
     <option value="all">{c.allDepartments}</option>
     {domains.map(x=><option key={x.id} value={x.id}>{fr?x.fr:x.en}</option>)}
    </select>
   </label>
   <label>
    <span>{c.category}</span>
    <select value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}>
     <option value="all">{c.allCategories}</option>
     {kinds.map(x=><option key={x} value={x}>{x.replaceAll("-"," ")}</option>)}
    </select>
   </label>
   <label className="syn-library-check">
    <input type="checkbox" checked={coreOnly} onChange={e=>{setCoreOnly(e.target.checked);setPage(1);}}/>
    <span>{c.canonicalOnly}</span>
   </label>
   <button type="button" className="syn-library-reset" onClick={reset}><FilterX size={18} aria-hidden="true"/> {c.reset}</button>
  </section>
  <div className="syn-library-results" role="status"><strong>{sorted.length}</strong> {c.matching} <span>· {c.pageOf(current,pages)}</span></div>
  {display.length?<div className="syn-library-grid">{display.map(t=>{
   const primaryTitle=fr?t.fr:t.en;
   const secondaryTitle=fr?t.en:t.fr;
   const secondaryLang=fr?"en":"fr";
   return <article key={t.id} className="syn-library-item">
    <div className="syn-library-item-top">
     <span className="syn-library-type"><FileText size={16} aria-hidden="true"/>{t.kind.replaceAll("-"," ")}</span>
     {t.canonical&&<span className="syn-library-core">{c.canonical}</span>}
    </div>
    <h2><Link href={printablePath(t.id)}>{primaryTitle}</Link></h2>
    <p className="syn-library-fr" lang={secondaryLang}>{secondaryTitle}</p>
    <p className="syn-library-dept">{fr?t.domainFr:t.domainEn}</p>
    <p className="syn-library-fieldcount">{c.sections(t.sections.length,t.sections.reduce((n,s)=>n+s.fields.length,0))}</p>
    <div className="syn-library-item-bottom">
     <span>{c.blankSample}</span>
     <Link href={printablePath(t.id)} aria-label={c.previewAria(primaryTitle)}><Printer size={18} aria-hidden="true"/> {c.previewPrint}</Link>
    </div>
   </article>;
  })}</div>:<div className="syn-library-empty"><h2>{c.emptyTitle}</h2><p>{c.emptyBody}</p><button type="button" onClick={reset}><LayoutGrid aria-hidden="true"/>{c.showAll}</button></div>}
  <nav className="syn-library-pagination" aria-label={c.paginationAria}>
   <button type="button" disabled={current<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}><ChevronLeft size={18} aria-hidden="true"/>{c.prev}</button>
   <span>Page {current} / {pages}</span>
   <button type="button" disabled={current>=pages} onClick={()=>setPage(p=>Math.min(pages,p+1))}>{c.next}<ChevronRight size={18} aria-hidden="true"/></button>
  </nav>
  <footer className="syn-library-footer"><p>{c.footer}</p></footer>
 </div>;
}
