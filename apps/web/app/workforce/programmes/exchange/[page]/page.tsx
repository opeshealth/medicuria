import {notFound} from "next/navigation";
import {ExchangeWorkspace} from "../../../../../components/programmes/ExchangeWorkspace";
import {PAGES,pageOf} from "../../../../../lib/programmes/pages";

export function generateStaticParams(){return PAGES.map(p=>({page:p.slug}));}
export default async function ExchangePage({params}:{params:Promise<{page:string}>}){
 const page=pageOf((await params).page);
 if(!page)notFound();
 return <ExchangeWorkspace slug={page.slug}/>;
}
