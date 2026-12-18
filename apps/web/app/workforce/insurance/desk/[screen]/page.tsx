import {notFound} from "next/navigation";
import {RegisterExtraRoute,RegisterRoute,pageTitle,registerTitle} from "../../../../../components/drawn-support/register/RegisterPage";
import {idOfSlug} from "../../../../../components/drawn-support/register/routes";

/** The insurance desk of drawing 17 (insurance, referrals and transport): payers, eligibility, authorisations, claims, appeals, plus Reports, Settings and Help. */
const EXTRA=["reports","settings","help","notifications"] as const;
type Extra=typeof EXTRA[number];
export const dynamic="force-dynamic";
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((EXTRA as readonly string[]).includes(screen))return pageTitle(screen as Extra);
 const id=idOfSlug("insurance",screen);
 return id?registerTitle(id):{};
}
export default async function InsuranceDesk({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if((EXTRA as readonly string[]).includes(screen))return <RegisterExtraRoute area="insurance" kind={screen as Extra} workingSettings="/workforce/insurance/payers-and-plans?classic=1"/>;
 const id=idOfSlug("insurance",screen);
 if(!id)notFound();
 return <RegisterRoute area="insurance" id={id}/>;
}
