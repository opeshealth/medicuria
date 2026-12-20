import {queueCalls} from "../../../../../../lib/queue-calls/queue-calls.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const handle=async(request:Request,context:Context):Promise<Response>=>queueCalls(request,(await context.params).segments);
// GET: display, patient status, history, points, display-settings. POST: display-settings only (CSRF-checked in queueCalls).
export {handle as GET,handle as POST};
