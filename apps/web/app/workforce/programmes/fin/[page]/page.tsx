import {notFound} from "next/navigation";
import {FinanceWorkspace} from "../../../../../components/programmes/FinanceWorkspace";
import {FIN_PAGES,finPageOf} from "../../../../../lib/programmes/pages";

export function generateStaticParams(){return FIN_PAGES.map(p=>({page:p.slug}));}
export default async function FinancePage({params}:{params:Promise<{page:string}>}){
 const page=finPageOf((await params).page);
 if(!page)notFound();
 return <FinanceWorkspace slug={page.slug}/>;
}
