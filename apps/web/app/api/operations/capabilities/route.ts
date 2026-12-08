import type {NextRequest} from "next/server";
import {capabilityAnswer} from "../../../../lib/operations/capability-route";

/** Which of the asked actions the signed-in person may perform here. Presentation only; the service checks every command. */
export async function GET(request:NextRequest){return capabilityAnswer(request,"operations");}
