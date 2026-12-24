/** The day's arrivals for staff: queue numbers, registration at the gate or at triage, identity and intake questions. */
import {arrivals} from "../../../../../../lib/consultation/arrivals-bff.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments?:string[]}>};
/** Staff: the day's arrivals and queue numbers, gate and triage registration, identity confirmation and the intake questions. */
const handle=async(request:Request,context:Context):Promise<Response>=>arrivals(request,(await context.params).segments??[]);
export {handle as GET,handle as POST};
