import {notFound} from "next/navigation";
import {SurveillanceWorkspace} from "../../../../../components/programmes/SurveillanceWorkspace";
import {SUR_PAGES,surPageOf} from "../../../../../lib/programmes/pages";

export function generateStaticParams(){return SUR_PAGES.map(p=>({page:p.slug}));}
export default async function SurveillancePage({params}:{params:Promise<{page:string}>}){
 const page=surPageOf((await params).page);
 if(!page)notFound();
 return <SurveillanceWorkspace slug={page.slug}/>;
}
