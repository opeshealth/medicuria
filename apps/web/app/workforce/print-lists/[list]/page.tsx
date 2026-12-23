import {PrintListPage} from "../../../../components/print-lists/PrintListPage";
export const metadata={title:"Print list · Medicuria"};
export default async function Page({params}:{params:Promise<{list:string}>}){const {list}=await params;return <PrintListPage key={list} id={list}/>;}
