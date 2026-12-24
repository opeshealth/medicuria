import {notFound} from "next/navigation";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {PrintListPage} from "../../../../components/print-lists/PrintListPage";
export const generateMetadata=bilingualTitle("Print list · Medicuria","Liste à imprimer · Medicuria");
/** A printable list by its plain-word name (/workforce/print-lists/duty-roster); anything else is refused first. */
export default async function Page({params}:{params:Promise<{list:string}>}){const {list}=await params;
 if(!/^[a-z]+(-[a-z0-9]+)*$/.test(list))notFound();
 return <PrintListPage key={list} id={list}/>;
}
