import {BloodPageRoute,bloodPageTitle} from "../../../../components/blood-bank/BloodPageRoute";

/** Drawing 16-blood-bank-mortuary.html, page "transfusion-reactions": a plain-word address under the blood bank work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return bloodPageTitle("transfusion-reactions");}
export default function BloodBank_transfusion_reactions(){return <BloodPageRoute page="transfusion-reactions"/>;}