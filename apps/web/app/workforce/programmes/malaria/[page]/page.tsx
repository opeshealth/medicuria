import {notFound} from "next/navigation";
import {MalariaWorkspace} from "../../../../../components/programmes/SurveillanceWorkspace";
import {MAL_PAGES,malPageOf} from "../../../../../lib/programmes/pages";

export function generateStaticParams(){return MAL_PAGES.map(p=>({page:p.slug}));}
export default async function MalariaPage({params}:{params:Promise<{page:string}>}){
 const page=malPageOf((await params).page);
 if(!page)notFound();
 return <MalariaWorkspace slug={page.slug}/>;
}
