import {Files,Library,Monitor,Stethoscope,User,Workflow,Wrench} from "lucide-react";
import Link from "next/link";
import {catalogPath} from "../../../lib/app-shell/public-page-routes.mjs";
import {moduleLabel,moduleAnchor,screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import registry from "../../../../../registers/canonical-screens.json";
import "./catalog.css";
type Screen={id:string;module:string;name:string;layout:string;data_input_groups:string;primary_action:string};
const screens=registry.screen_register as Screen[];
const modules=Array.from(new Set(screens.map(s=>s.module)));
export const dynamic = "force-static";
export default function Catalog(){
 return <main className="syn-catalog">
  <header className="syn-catalog-head"><div><p className="syn-kicker">Medicuria · UI design system</p><h1>Clinical interface catalogue</h1><p>261 canonical screen previews across 40 modules and 12 shared screens. Design-only routes; clinical actions remain locked.</p></div><span className="syn-chip">No live patient data</span></header>
  <div className="syn-quick"><Link href="/workforce"><Stethoscope className="icon-md" aria-hidden="true"/>Workforce shell</Link><Link href="/portal"><User className="icon-md" aria-hidden="true"/>Portal shell</Link><Link href="/platform"><Wrench className="icon-md" aria-hidden="true"/>Platform shell</Link><Link href="/ui/catalog/workflows"><Workflow className="icon-md" aria-hidden="true"/>14 canonical workflow maps</Link><Link href="/ui/printables"><Files className="icon-md" aria-hidden="true"/>376 structured hospital forms</Link><Link href="/hospital-documents"><Library className="icon-md" aria-hidden="true"/>Complete document catalogue</Link><Link href="/workforce/clinical"><Monitor className="icon-md" aria-hidden="true"/>Real staff implementation routes (partial)</Link></div>
  {modules.map(module=><section id={moduleAnchor(module)} key={module} className="syn-panel"><div className="syn-section-head"><h2>{moduleLabel(module)}</h2><span className="syn-chip">{screens.filter(s=>s.module===module).length} screens</span></div><div className="syn-cards">{screens.filter(s=>s.module===module).map(s=><Link key={s.id} href={catalogPath(s.id)}><strong>{screenLabel(s.id)}</strong><small>{s.layout==="F"?"Form":s.layout==="L"?"List":s.layout==="H"?"Dashboard":"Detail / workflow"} · Preview</small></Link>)}</div></section>)}
 </main>;
}