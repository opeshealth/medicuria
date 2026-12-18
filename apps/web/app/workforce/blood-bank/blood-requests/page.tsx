import {BloodPageRoute,bloodPageTitle} from "../../../../components/blood-bank/BloodPageRoute";

/** Drawing 16-blood-bank-mortuary.html, page "blood-requests": a plain-word address under the blood bank work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return bloodPageTitle("blood-requests");}
export default function BloodBank_blood_requests(){return <BloodPageRoute page="blood-requests"/>;}