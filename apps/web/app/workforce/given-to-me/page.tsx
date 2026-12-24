import {GivenToMe} from "../../../components/dashboards/GivenToMe";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("Given to me · Medicuria","Confié à moi · Medicuria");
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Every member of staff may open it: each service answers with the reader's own lines only. ?incident= opens one incident. */
export default async function Page({searchParams}:{searchParams:Promise<{incident?:string|string[]}>}){
 const {incident}=await searchParams;
 return <GivenToMe incidentId={typeof incident==="string"&&UUID.test(incident)?incident:undefined}/>;
}
