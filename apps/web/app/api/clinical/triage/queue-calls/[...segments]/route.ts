import {queueCalls} from "../../../../../../lib/queue-calls/queue-calls.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const handle=async(request:Request,context:Context):Promise<Response>=>queueCalls(request,(await context.params).segments);
export {handle as GET};
