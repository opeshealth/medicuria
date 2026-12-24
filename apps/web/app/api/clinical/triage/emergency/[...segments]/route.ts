/** Emergency room record: resuscitation, shift handover, case events and settings. */
import {resuscitation} from "../../../../../../lib/emergency-resuscitation.mjs";
import {handover} from "../../../../../../lib/emergency-handover.mjs";
import {caseEvents,servesCaseEvents} from "../../../../../../lib/emergency-case-events.mjs";
import {preAlerts} from "../../../../../../lib/emergency-pre-alerts.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
// V640 shift handovers and V710/V711 case events and settings share this prefix with the V531 resuscitation record; each library keeps its own fixed route table.
const handle=async(request:Request,context:Context):Promise<Response>=>{const s=(await context.params).segments;
 return s?.[0]==="handovers"?handover(request,s):s?.[0]==="pre-alerts"?preAlerts(request,s):servesCaseEvents(s)?caseEvents(request,s):resuscitation(request,s);};
export {handle as GET,handle as POST};
