/** Human resources reports. */
import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Reports","Rapports");
export default function Page(){return renderPeople({kind:"reports"});}