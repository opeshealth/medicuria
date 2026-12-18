import {notFound} from "next/navigation";
import {RegisterExtraRoute,pageTitle} from "../../../../components/drawn-support/register/RegisterPage";

/** Reports, Settings and Help of the mortuary workspace (drawing 16-blood-bank-mortuary). The registers keep their catalogue addresses. */
const EXTRA=["reports","settings","help"] as const;
type Extra=typeof EXTRA[number];
export const dynamic="force-dynamic";
export function generateStaticParams(){return EXTRA.map(screen=>({screen}));}
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 return (EXTRA as readonly string[]).includes(screen)?pageTitle(screen as Extra):{};
}
export default async function MortuaryExtra({params}:{params:Promise<{screen:string}>}){
 const {screen}=await params;
 if(!(EXTRA as readonly string[]).includes(screen))notFound();
 return <RegisterExtraRoute area="mortuary" kind={screen as Extra} workingSettings="/workforce/mortuary/mortuary-register?classic=1"/>;
}
