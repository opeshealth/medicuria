/** Staff register. */
import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Staff register","Registre du personnel");
export default function Page(){return renderPeople({kind:"register"});}