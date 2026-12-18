import {BloodPageRoute,bloodPageTitle} from "../../../../components/blood-bank/BloodPageRoute";

/** Drawing 16-blood-bank-mortuary.html, page "donors-and-collection": a plain-word address under the blood bank work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return bloodPageTitle("donors-and-collection");}
export default function BloodBank_donors_and_collection(){return <BloodPageRoute page="donors-and-collection"/>;}