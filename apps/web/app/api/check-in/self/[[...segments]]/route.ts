/** Public address behind a consultation point's QR code. No session is read or forwarded. */
import {selfCheckIn} from "../../../../../lib/consultation/arrivals-bff.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
type Context={params:Promise<{segments?:string[]}>};
/** Public: a patient who scanned a consultation point's QR code registers and receives a queue number. No session is read or forwarded. */
const handle=async(request:Request,context:Context):Promise<Response>=>selfCheckIn(request,(await context.params).segments??[]);
export {handle as GET,handle as POST};
