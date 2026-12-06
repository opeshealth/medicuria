import {ArrowLeft,ArrowRight,Blocks,ExternalLink,LayoutGrid,List,Monitor,Printer,Workflow} from "lucide-react";
import Link from "next/link";
import {MODULE_ICONS} from "../../../../components/app-shell/module-icons.mjs";
import {catalogPath,printablePath,documentPath} from "../../../../lib/app-shell/public-page-routes.mjs";
import {screenPath,screenLabel,moduleLabel,moduleAnchor,specificationLabel} from "../../../../lib/app-shell/workforce-routes.mjs";
import {notFound} from "next/navigation";
import registry from "../../../../../../registers/canonical-screens.json";
import featureManifest from "../../../../../../registers/ui-specific-252-prototype-contracts.json";
import flowMap from "../../../../../../registers/ui-cross-module-workflow-14.json";
import enhancedDocs from "../../../../../../registers/hospital-document-template-catalog-v1.json";
import {DOCUMENT_CATALOG} from "../../printables/registry";
import type {SpecificScreenSpec} from "../SpecificScreenPreview";
import {SCREEN_LAYOUTS,buildScreenContract} from "../screen-contract.mjs";
import {ScreenPreviewClient} from "../ScreenPreviewClient";
import type {ScreenContract} from "../ScreenPreviewClient";
import "../catalog.css";

type CanonicalScreen={id:string;module:string;name:string;layout:string;data_input_groups:string;primary_action:string};
const screens=registry.screen_register as CanonicalScreen[];
const implementedRoutes=new Set(["G-S03","G-S06","G-S10","G-S11","G-S12","M01-S03","M03-S01","M03-S03","M31-S01","M31-S03"]);
const modules=Array.from(new Set(screens.map(s=>s.module)));
export const dynamic = "force-static";
export function generateStaticParams(){return screens.map(s=>({screenId:s.id}));}
export async function generateMetadata({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;
 return {title:screenLabel(screenId)+" · Medicuria",robots:{index:false,follow:false}};
}
export default async function ScreenCatalogueDetail({params}:{params:Promise<{screenId:string}>}){
 const {screenId}=await params;
 const s=screens.find(x=>x.id===screenId);
 if(!s)notFound();
 const peers=screens.filter(x=>x.module===s.module);
 const i=peers.findIndex(x=>x.id===s.id);
 const rawContract=buildScreenContract(s) as ScreenContract;
 const display=(value:string)=>specificationLabel(value,"en",s.module);
 const contract={...rawContract,title:screenLabel(s.id),fieldGroups:rawContract.fieldGroups.map(display),controls:rawContract.controls.map(display),primaryAction:display(rawContract.primaryAction)};
 const rawSpec=featureManifest.remainingSpecialized.find(x=>x.id===s.id) as SpecificScreenSpec|undefined;
 const specificSpec=rawSpec?{...rawSpec,title:screenLabel(s.id),moduleName:moduleLabel(s.module),eligibilityNote:display(rawSpec.eligibilityNote),authorityWorkflow:display(rawSpec.authorityWorkflow),primaryAction:display(rawSpec.primaryAction),controls:rawSpec.controls.map(display),tabs:rawSpec.tabs.map(display),fields:rawSpec.fields.map(f=>({...f,label:display(f.label)}))}:undefined;
 const connectedFlows=flowMap.flows.filter(x=>x.ids.includes(s.id));
 const relatedStructured=DOCUMENT_CATALOG.filter(x=>x.module===s.module).slice(0,6);
 const relatedPdf=enhancedDocs.templates.filter(x=>x.module===s.module).slice(0,6);
 const href=catalogPath;
 return <div className="syn-ui">
  <a className="syn-skip" href="#screen-content">Skip to screen content</a>
  <aside className="syn-rail" aria-label="Canonical module catalogue">
   <Link className="syn-brand" href="/ui/catalog">Medicuria <small>Africa medical intelligence synchronized</small></Link>
   <nav className="syn-modules">{modules.map(m=>{const Icon=MODULE_ICONS[m]??LayoutGrid;return <a key={m} href={"/ui/catalog#"+moduleAnchor(m)} aria-current={m===s.module?"page":undefined}><Icon className="icon-md" aria-hidden="true"/>{moduleLabel(m)}<span>{screens.filter(x=>x.module===m).length}</span></a>;})}</nav>
  </aside>
  <div className="syn-body">
   <header className="syn-top"><div><strong>UI component laboratory</strong><span>Unconnected prototype · All clinical operations locked</span></div><div className="syn-top-actions"><Link href="/ui/catalog"><List className="icon-md" aria-hidden="true"/>All 261 screens</Link><Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>Component gallery</Link><Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>Workflows</Link><Link href="/ui/printables"><Printer className="icon-md" aria-hidden="true"/>Printables</Link><Link href={screenPath(s.id)}><ExternalLink className="icon-md" aria-hidden="true"/>{implementedRoutes.has(s.id)?"Partial operational route":"Application route (domain locked)"}</Link><span className="syn-status">Not clinically accepted</span></div></header>
   <main className="syn-main" id="screen-content">
    <nav className="syn-crumb" aria-label="Breadcrumb"><Link href="/ui/catalog">Catalogue</Link><span>/</span><span>{moduleLabel(s.module)}</span><span>/</span><strong aria-current="page">{screenLabel(s.id)}</strong></nav>
    <header className="syn-title"><div><p className="syn-kicker">{moduleLabel(s.module)} · {SCREEN_LAYOUTS[s.layout as keyof typeof SCREEN_LAYOUTS]}</p><h1>{screenLabel(s.id)}</h1><p>Each canonical data group is represented. Shared controls remain proposals until per-screen field, clinical, permission and workflow reviews are completed.</p></div><span className="syn-chip">Design-stage preview</span></header>
    <section className="syn-alert" role="status"><strong>No connected clinical system</strong><p>Do not enter real patient information. Interface entries are demonstration-only, never stored or sent. Final clinical actions, reports and exports remain locked.</p></section>
    <div className="syn-quick"><a href="#screen-ui"><Monitor className="icon-md" aria-hidden="true"/>Screen workspace</a><a href="#related"><List className="icon-md" aria-hidden="true"/>Module navigation</a><Link href="/ui/catalog/components"><Blocks className="icon-md" aria-hidden="true"/>Dialogs, controls and print catalogue</Link></div>
    <div className="syn-layout"><div className="syn-column"><section id="screen-ui" className="syn-panel"><div className="syn-section-head"><h2>{s.name}</h2><span className="syn-chip">14 interface states</span></div><ScreenPreviewClient contract={contract} specificSpec={specificSpec} related={peers.map(x=>({id:x.id,name:x.name}))}/></section></div>
     <div className="syn-column"><section className="syn-panel" id="related"><h2>Related {moduleLabel(s.module)} screens</h2><nav className="syn-related">{peers.map(x=><Link key={x.id} href={href(x.id)} aria-current={x.id===s.id?"page":undefined}>{screenLabel(x.id)}</Link>)}</nav></section>{connectedFlows.length>0&&<section className="syn-panel"><h2>Connected clinical workflows</h2>{connectedFlows.map(flow=><div key={flow.id}><h3>{flow.title}</h3><p>{specificationLabel(flow.exceptionPath)}</p><nav className="syn-related">{flow.path.map(id=><Link key={id} href={catalogPath(id)} aria-current={id===s.id?"page":undefined}>{screenLabel(id)}</Link>)}</nav></div>)}<Link href="/ui/catalog/workflows">All 14 workflows</Link></section>}<section className="syn-panel"><h2>Associated document templates</h2><p>Blank, watermarked proofs; no clinical or fiscal issuance.</p><nav className="syn-related">{relatedStructured.map(x=><Link key={x.id} href={printablePath(x.id)}>{x.en}</Link>)}{relatedPdf.map(x=><Link key={x.id} href={documentPath(x.id)}>{x.title}</Link>)}</nav><Link href="/hospital-documents">All hospital document templates</Link></section><section className="syn-panel"><h2>Scope and gate status</h2><p>Field dictionary, role permissions, server-bound transitions, French localization, browser visual testing and clinical review must still be approved for this screen.</p><p><strong>Release:</strong> denied</p></section></div></div>
    <nav className="syn-pager" aria-label="Previous and next screens">{i>0?<Link href={href(peers[i-1].id)}><ArrowLeft className="icon-md" aria-hidden="true"/>Previous: {peers[i-1].name}</Link>:<span/>}{i+1<peers.length?<Link href={href(peers[i+1].id)}>Next: {peers[i+1].name}<ArrowRight className="icon-md" aria-hidden="true"/></Link>:<span/>}</nav>
   </main>
  </div>
 </div>;
}
