import {hrTitle,renderPeople} from "../../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Staff file","Dossier du personnel");
export default async function Page({params}:{params:Promise<{id:string}>}){return renderPeople({kind:"file",id:(await params).id});}