/** Settings of the health programmes, for the person's role in them. */
import {SettingsPage} from "../../../../components/programmes/drawn/Pages";
import {programmeViewer} from "../../../../components/programmes/drawn/areaPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Settings · Medicuria","Paramètres · Medicuria");

export default async function ProgrammesSettings({searchParams}:{searchParams:Promise<{section?:string|string[]}>}){
 const v=await programmeViewer(),s=(await searchParams).section;
 return <SettingsPage role={v.role} known={v.known} sectionId={typeof s==="string"?s:undefined}/>;
}

