/** One screen of the design catalogue. */
import {ArrowLeft,ArrowRight,Blocks,ExternalLink,LayoutGrid,List,Monitor,Printer,Workflow} from "lucide-react";
import Link from "next/link";
import {MODULE_ICONS} from "../../../../components/app-shell/module-icons.mjs";
import {catalogPath,printablePath,documentPath} from "../../../../lib/app-shell/public-page-routes.mjs";
import {requestLanguage} from "../../../../lib/app-shell/request-language";
import {screenPath,screenLabel,moduleLabel,moduleAnchor,specificationLabel,screens as catalogueScreens} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound} from "next/navigation";
import registry from "../../../../../../registers/canonical-screens.json";
import featureManifest from "../../../../../../registers/ui-specific-252-prototype-contracts.json";
import flowMap from "../../../../../../registers/ui-cross-module-workflow-14.json";
import enhancedDocs from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import {DOCUMENT_CATALOG} from "../../printables/registry";
import type {SpecificScreenSpec} from "../SpecificScreenPreview";
import {SCREEN_LAYOUTS,UI_STATES,buildScreenContract} from "../screen-contract.mjs";
import {ScreenPreviewClient} from "../ScreenPreviewClient";
import type {ScreenContract} from "../ScreenPreviewClient";
import "../catalog.css";

type CanonicalScreen={id:string;module:string;name:string;layout:string;data_input_groups:string;primary_action:string};
const screens=registry.screen_register as CanonicalScreen[];
const modules=Array.from(new Set(screens.map(s=>s.module)));
const fill=(text:string,values:Record<string,string|number>)=>text.replace(/\{(\w+)\}/g,(_,key)=>String(values[key]??""));
const TEXT={
 en:{
  skip:"Skip to screen content",
  rail:"Module catalogue",
  tagline:"Africa medical intelligence synchronized",
  lab:"UI component laboratory",
  labNote:"Unconnected prototype · All clinical operations locked",
  allScreens:"All {n} screens",
  gallery:"Component gallery",
  workflows:"Workflows",
  printables:"Printables",
  appRoute:"Open the application page",
  notAccepted:"Not clinically accepted",
  breadcrumb:"Breadcrumb",
  catalogue:"Catalogue",
  titleNote:"Each canonical data group is represented. Shared controls remain proposals until per-screen field, clinical, permission and workflow reviews are completed.",
  designStage:"Design-stage preview",
  noSystem:"No connected clinical system",
  noSystemNote:"Do not enter real patient information. Interface entries are examples only, never stored or sent. Final clinical actions, reports and exports remain locked.",
  workspace:"Screen workspace",
  moduleNav:"Module navigation",
  dialogs:"Dialogs, controls and print catalogue",
  states:"{n} interface states",
  related:"Related screens: {module}",
  flows:"Connected clinical workflows",
  allFlows:"All workflow maps",
  templates:"Associated document templates",
  templatesNote:"Blank, watermarked proofs; no clinical or fiscal issuance.",
  allTemplates:"All hospital document templates",
  scope:"Scope and gate status",
  scopeNote:"Field dictionary, role permissions, server-bound transitions, French localization, browser visual testing and clinical review must still be approved for this screen.",
  release:"Release:",
  denied:"denied",
  pager:"Previous and next screens",
  previous:"Previous: {name}",
  next:"Next: {name}",
 },
 fr:{
  skip:"Aller au contenu de l’écran",
  rail:"Catalogue des modules",
  tagline:"L’intelligence médicale africaine synchronisée",
  lab:"Laboratoire des composants d’interface",
  labNote:"Prototype non connecté · Toutes les opérations cliniques sont verrouillées",
  allScreens:"Les {n} écrans",
  gallery:"Galerie des composants",
  workflows:"Parcours",
  printables:"Imprimables",
  appRoute:"Ouvrir la page de l’application",
  notAccepted:"Non accepté sur le plan clinique",
  breadcrumb:"Fil d’Ariane",
  catalogue:"Catalogue",
  titleNote:"Chaque groupe de données de référence est représenté. Les contrôles partagés restent des propositions tant que les revues des champs, cliniques, des droits et des parcours de chaque écran ne sont pas terminées.",
  designStage:"Aperçu en phase de conception",
  noSystem:"Aucun système clinique connecté",
  noSystemNote:"Ne saisissez aucune information réelle de patient. Les saisies sont des exemples, jamais enregistrées ni envoyées. Les actions cliniques finales, les rapports et les exports restent verrouillés.",
  workspace:"Espace de l’écran",
  moduleNav:"Navigation du module",
  dialogs:"Catalogue des dialogues, contrôles et impressions",
  states:"{n} états d’interface",
  related:"Écrans associés : {module}",
  flows:"Parcours cliniques liés",
  allFlows:"Toutes les cartes de parcours",
  templates:"Modèles de documents associés",
  templatesNote:"Épreuves vierges avec filigrane ; aucune émission clinique ou fiscale.",
  allTemplates:"Tous les modèles de documents de l’hôpital",
  scope:"Périmètre et état des validations",
  scopeNote:"Le dictionnaire des champs, les droits par rôle, les transitions côté serveur, la traduction française, les tests visuels en navigateur et la revue clinique doivent encore être approuvés pour cet écran.",
  release:"Mise en service :",
  denied:"refusée",
  pager:"Écrans précédent et suivant",
  previous:"Précédent : {name}",
  next:"Suivant : {name}",
 },
} as const;
const LAYOUT_WORDS:Record<"en"|"fr",Record<string,string>>={
 en:{form:"Form",worklist:"Worklist",detail:"Detail",review:"Review",board:"Board","timeline-analytics":"Timeline and analytics",dashboard:"Dashboard"},
 fr:{form:"Formulaire",worklist:"Liste de travail",detail:"Détail",review:"Revue",board:"Tableau","timeline-analytics":"Chronologie et analyses",dashboard:"Tableau de bord"},
};
export function generateStaticParams(){return screens.map(s=>({screenId:s.id}));}
export async function generateMetadata({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;
 return {title:screenLabel(screenId,await requestLanguage())+" · Medicuria",robots:{index:false,follow:false}};
}
export default async function ScreenCatalogueDetail({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;
 const s=screens.find(x=>x.id===screenId);
 if(!s)notFound();
 const lang=await requestLanguage(),t=TEXT[lang];
 const peers=screens.filter(x=>x.module===s.module);
 const i=peers.findIndex(x=>x.id===s.id);
 const rawContract=buildScreenContract(s) as ScreenContract;
 const display=(value:string)=>specificationLabel(value,lang,s.module);
 const layoutKey=SCREEN_LAYOUTS[s.layout as keyof typeof SCREEN_LAYOUTS];
 const contract={...rawContract,title:screenLabel(s.id,lang),fieldGroups:rawContract.fieldGroups.map(display),controls:rawContract.controls.map(display),primaryAction:display(rawContract.primaryAction)};
 const rawSpec=featureManifest.remainingSpecialized.find(x=>x.id===s.id) as SpecificScreenSpec|undefined;
 const specificSpec=rawSpec?{...rawSpec,title:screenLabel(s.id,lang),moduleName:moduleLabel(s.module,lang),eligibilityNote:display(rawSpec.eligibilityNote),authorityWorkflow:display(rawSpec.authorityWorkflow),primaryAction:display(rawSpec.primaryAction),controls:rawSpec.controls.map(display),tabs:rawSpec.tabs.map(display),fields:rawSpec.fields.map(f=>({...f,label:display(f.label)}))}:undefined;
 const connectedFlows=flowMap.flows.filter(x=>x.ids.includes(s.id));
 const relatedStructured=DOCUMENT_CATALOG.filter(x=>x.module===s.module).slice(0,6);
 const relatedPdf=enhancedDocs.templates.filter(x=>x.module===s.module).slice(0,6);
 const href=catalogPath;
 return <div className="syn-ui" lang={lang}>
  <a className="syn-skip" href="#screen-content">{t.skip}</a>
  <aside className="syn-rail" aria-label={t.rail}>
   <Link className="syn-brand" href="/ui/catalog">Medicuria <small>{t.tagline}</small></Link>
   <nav className="syn-modules">{modules.map(m=>{const Icon=MODULE_ICONS[m]??LayoutGrid;return <a key={m} href={"/ui/catalog#"+moduleAnchor(m)} aria-current={m===s.module?"page":undefined}><Icon className="icon-md" aria-hidden="true"/>{moduleLabel(m,lang)}<span>{screens.filter(x=>x.module===m).length}</span></a>;})}</nav>
  </aside>
  <div className="syn-body">
   <header className="syn-top"><div><strong>{t.lab}</strong><span>{t.labNote}</span></div><div className="syn-top-actions"><Link href="/ui/catalog"><List className="icon-md" aria-hidden="true"/>{fill(t.allScreens,{n:catalogueScreens.length})}</Link><Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>{t.gallery}</Link><Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{t.workflows}</Link><Link href="/ui/printables"><Printer className="icon-md" aria-hidden="true"/>{t.printables}</Link><Link href={screenPath(s.id)}><ExternalLink className="icon-md" aria-hidden="true"/>{t.appRoute}</Link><span className="syn-status">{t.notAccepted}</span></div></header>
   <main className="syn-main" id="screen-content">
    <nav className="syn-crumb" aria-label={t.breadcrumb}><Link href="/ui/catalog">{t.catalogue}</Link><span>/</span><span>{moduleLabel(s.module,lang)}</span><span>/</span><strong aria-current="page">{screenLabel(s.id,lang)}</strong></nav>
    <header className="syn-title"><div><p className="syn-kicker">{moduleLabel(s.module,lang)} · {LAYOUT_WORDS[lang][layoutKey]??layoutKey}</p><h1>{screenLabel(s.id,lang)}</h1><p>{t.titleNote}</p></div><span className="syn-chip">{t.designStage}</span></header>
    <section className="syn-alert" role="status"><strong>{t.noSystem}</strong><p>{t.noSystemNote}</p></section>
    <div className="syn-quick"><a href="#screen-ui"><Monitor className="icon-md" aria-hidden="true"/>{t.workspace}</a><a href="#related"><List className="icon-md" aria-hidden="true"/>{t.moduleNav}</a><Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>{t.dialogs}</Link></div>
    <div className="syn-layout"><div className="syn-column"><section id="screen-ui" className="syn-panel"><div className="syn-section-head"><h2>{screenLabel(s.id,lang)}</h2><span className="syn-chip">{fill(t.states,{n:UI_STATES.length})}</span></div><ScreenPreviewClient contract={contract} specificSpec={specificSpec} related={peers.map(x=>({id:x.id,name:x.name}))}/></section></div>
     <div className="syn-column"><section className="syn-panel" id="related"><h2>{fill(t.related,{module:moduleLabel(s.module,lang)})}</h2><nav className="syn-related">{peers.map(x=><Link key={x.id} href={href(x.id)} aria-current={x.id===s.id?"page":undefined}>{screenLabel(x.id,lang)}</Link>)}</nav></section>{connectedFlows.length>0&&<section className="syn-panel"><h2>{t.flows}</h2>{connectedFlows.map(flow=><div key={flow.id}><h3>{flow.title}</h3><p>{specificationLabel(flow.exceptionPath,lang)}</p><nav className="syn-related">{flow.path.map(id=><Link key={id} href={catalogPath(id)} aria-current={id===s.id?"page":undefined}>{screenLabel(id,lang)}</Link>)}</nav></div>)}<Link href="/ui/catalog/workflows">{t.allFlows}</Link></section>}<section className="syn-panel"><h2>{t.templates}</h2><p>{t.templatesNote}</p><nav className="syn-related">{relatedStructured.map(x=><Link key={x.id} href={printablePath(x.id)}>{lang==="fr"?x.fr:x.en}</Link>)}{relatedPdf.map(x=><Link key={x.id} href={documentPath(x.id)}>{x.title}</Link>)}</nav><Link href="/hospital-documents">{t.allTemplates}</Link></section><section className="syn-panel"><h2>{t.scope}</h2><p>{t.scopeNote}</p><p><strong>{t.release}</strong> {t.denied}</p></section></div></div>
    <nav className="syn-pager" aria-label={t.pager}>{i>0?<Link href={href(peers[i-1].id)}><ArrowLeft className="icon-md" aria-hidden="true"/>{fill(t.previous,{name:screenLabel(peers[i-1].id,lang)})}</Link>:<span/>}{i+1<peers.length?<Link href={href(peers[i+1].id)}>{fill(t.next,{name:screenLabel(peers[i+1].id,lang)})}<ArrowRight className="icon-md" aria-hidden="true"/></Link>:<span/>}</nav>
   </main>
  </div>
 </div>;
}
