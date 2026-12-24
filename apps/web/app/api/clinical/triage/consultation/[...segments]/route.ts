/** Consultation points and their queues. The fixed list of addresses is in the library. */
import {consultation} from "../../../../../../lib/consultation-bff.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments:string[]}>};
const handle=async(request:Request,context:Context):Promise<Response>=>consultation(request,(await context.params).segments);
export {handle as GET,handle as POST};
