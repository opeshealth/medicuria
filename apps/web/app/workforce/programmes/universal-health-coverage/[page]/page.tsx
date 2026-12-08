import {notFound} from "next/navigation";
import {UhcWorkspace} from "../../../../../components/programmes/UhcWorkspace";
import {UHC_PAGES,uhcPageOf} from "../../../../../lib/programmes/pages";

export function generateStaticParams(){return UHC_PAGES.map(p=>({page:p.slug}));}
export default async function UhcPage({params}:{params:Promise<{page:string}>}){
 const page=uhcPageOf((await params).page);
 if(!page)notFound();
 return <UhcWorkspace slug={page.slug}/>;
}
