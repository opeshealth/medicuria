import type {NextRequest} from "next/server";
import {forwardImages} from "../../../../lib/m29/facility-images-bff";
/** GET the hospital print images that are set: kind, version, media type, digest and size, no bytes. Any signed-in member of the facility. */
export async function GET(request:NextRequest){return forwardImages(request,"GET","M29/facility-images");}
