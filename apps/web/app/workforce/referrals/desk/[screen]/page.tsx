import {notFound} from "next/navigation";
import {RegisterExtraRoute,pageTitle} from "../../../../../components/drawn-support/register/RegisterPage";

/** Reports, Settings and Help of the referral workspace (drawing 17). The registers keep their catalogue addresses. */
const EXTRA=["reports","settings","help","notifications"] as const;
type Extra=typeof EXTRA[number];
export const dynamic="force-dynamic";
export function generateStaticParams(){return EXTRA.map(screen=>({screen}));}
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 return (EXTRA as readonly string[]).includes(screen)?pageTitle(screen as Extra):{};
}
export default async function ReferralsExtra({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(EXTRA as readonly string[]).includes(screen))notFound();
 return <RegisterExtraRoute area="referrals" kind={screen as Extra} workingSettings="/workforce/referrals/referral-worklist?classic=1"/>;
}
