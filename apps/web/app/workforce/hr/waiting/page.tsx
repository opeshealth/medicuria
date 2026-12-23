/** What waits for this person's decision in human resources. */
import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("Waiting for me","En attente");
export default function Page(){return renderPeople({kind:"waiting"});}