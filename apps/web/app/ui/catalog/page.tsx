/** Design catalogue: every screen in the register, by module. */
import {Files,Library,Monitor,Stethoscope,User,Workflow,Wrench} from "lucide-react";
import Link from "next/link";
import {catalogPath} from "../../../lib/app-shell/public-page-routes.mjs";
import {requestLanguage} from "../../../lib/app-shell/request-language";
import {moduleLabel,moduleAnchor,screenLabel,screens as catalogueScreens} from "../../../lib/app-shell/workforce-routes.mjs";
import registry from "../../../../../registers/canonical-screens.json";
import "./catalog.css";
type Screen={id:string;module:string;name:string;layout:string;data_input_groups:string;primary_action:string};
const screens=registry.screen_register as Screen[];
const modules=Array.from(new Set(screens.map(s=>s.module)));
const sharedCount=screens.filter(s=>s.module==="SHARED").length;
const fill=(text:string,values:Record<string,number>)=>text.replace(/\{(\w+)\}/g,(_,key)=>String(values[key]??""));
const TEXT={
 en:{
  kicker:"Medicuria · UI design system",
  heading:"Clinical interface catalogue",
  intro:"{screens} screen previews across {modules} modules, including {shared} shared screens. Design-only routes; clinical actions remain locked.",
  noData:"No live patient data",
  workforce:"Workforce shell",
  portal:"Portal shell",
  platform:"Platform shell",
  workflows:"Workflow maps",
  forms:"Structured hospital forms",
  documents:"Complete document catalogue",
  staffRoutes:"Staff application pages",
  count:"{n} screens",
  form:"Form",
  list:"List",
  dashboard:"Dashboard",
  detail:"Detail / workflow",
  preview:"Preview",
 },
 fr:{
  kicker:"Medicuria · Système de conception de l’interface",
  heading:"Catalogue des interfaces cliniques",
  intro:"{screens} aperçus d’écran répartis sur {modules} modules, dont {shared} écrans partagés. Pages de conception uniquement ; les actions cliniques restent verrouillées.",
  noData:"Aucune donnée réelle de patient",
  workforce:"Espace du personnel",
  portal:"Espace du portail",
  platform:"Espace de la plateforme",
  workflows:"Cartes des parcours",
  forms:"Formulaires hospitaliers structurés",
  documents:"Catalogue complet des documents",
  staffRoutes:"Pages de l’application du personnel",
  count:"{n} écrans",
  form:"Formulaire",
  list:"Liste",
  dashboard:"Tableau de bord",
  detail:"Détail / parcours",
  preview:"Aperçu",
 },
} as const;
export default async function Catalog(){
 const lang=await requestLanguage(),t=TEXT[lang];
 const kind=(layout:string)=>layout==="F"?t.form:layout==="L"?t.list:layout==="H"?t.dashboard:t.detail;
 return <main className="syn-catalog" lang={lang}>
  <header className="syn-catalog-head"><div><p className="syn-kicker">{t.kicker}</p><h1>{t.heading}</h1><p>{fill(t.intro,{screens:catalogueScreens.length,modules:modules.filter(m=>m!=="SHARED").length,shared:sharedCount})}</p></div><span className="syn-chip">{t.noData}</span></header>
  <div className="syn-quick"><Link href="/workforce"><Stethoscope className="icon-md" aria-hidden="true"/>{t.workforce}</Link><Link href="/portal"><User className="icon-md" aria-hidden="true"/>{t.portal}</Link><Link href="/platform"><Wrench className="icon-md" aria-hidden="true"/>{t.platform}</Link><Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>{t.workflows}</Link><Link href="/ui/printables"><Files className="icon-md" aria-hidden="true"/>{t.forms}</Link><Link href="/hospital-documents"><Library className="icon-md" aria-hidden="true"/>{t.documents}</Link><Link href="/workforce/clinical"><Monitor className="icon-md" aria-hidden="true"/>{t.staffRoutes}</Link></div>
  {modules.map(module=><section id={moduleAnchor(module)} key={module} className="syn-panel"><div className="syn-section-head"><h2>{moduleLabel(module,lang)}</h2><span className="syn-chip">{fill(t.count,{n:screens.filter(s=>s.module===module).length})}</span></div><div className="syn-cards">{screens.filter(s=>s.module===module).map(s=><Link key={s.id} href={catalogPath(s.id)}><strong>{screenLabel(s.id,lang)}</strong><small>{kind(s.layout)} · {t.preview}</small></Link>)}</div></section>)}
 </main>;
}
