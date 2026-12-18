import {hrTitle,renderPeople} from "../../../../lib/hr/people/page";
export const dynamic="force-dynamic";
export const generateMetadata=hrTitle("My work","Mon travail");
export default function Page(){return renderPeople({kind:"home"});}