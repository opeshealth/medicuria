/** Requests for staff accounts. */
import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Staff account requests","Demandes de compte");
export default function Page(){return renderPeople({kind:"accounts"});}
