import {readNotesSignedToday} from "../../../../../lib/staff-worklists.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
/** M05 consultations page: notes the signed-in clinician signed today. Read-only. */
export async function GET(request:Request):Promise<Response>{return readNotesSignedToday(request);}
