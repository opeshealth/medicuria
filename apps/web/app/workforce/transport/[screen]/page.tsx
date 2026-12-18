import {notFound} from "next/navigation";
import {RegisterExtraRoute,RegisterRoute,pageTitle,registerTitle} from "../../../../components/drawn-support/register/RegisterPage";
import {idOfSlug} from "../../../../components/drawn-support/register/routes";

/** The transport desk of drawing 17: dispatch board, requests, assignment, trips, costs, exceptions, fleet, vehicle checks, plus Reports, Settings and Help. */
const EXTRA=["reports","settings","help","notifications"] as const;
type Extra=typeof EXTRA[number];
export const dynamic="force-dynamic";
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((EXTRA as readonly string[]).includes(screen))return pageTitle(screen as Extra);
 const id=idOfSlug("transport",screen);
 return id?registerTitle(id):{};
}
export default async function TransportDesk({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((EXTRA as readonly string[]).includes(screen))return <RegisterExtraRoute area="transport" kind={screen as Extra} workingSettings="/workforce/transport/transport-dispatch-board"/>;
 const id=idOfSlug("transport",screen);
 if(!id)notFound();
 return <RegisterRoute area="transport" id={id}/>;
}
