import {BloodPageRoute,bloodPageTitle} from "../../../../components/blood-bank/BloodPageRoute";

/** Drawing 16-blood-bank-mortuary.html, page "discard-register": a plain-word address under the blood bank work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return bloodPageTitle("discard-register");}
export default function BloodBank_discard_register(){return <BloodPageRoute page="discard-register"/>;}