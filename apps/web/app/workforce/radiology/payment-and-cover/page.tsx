import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "payment-and-cover": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("payment-and-cover");}
export default function ImagingPaymentAndCoverPage(){return <ImagingPageRoute page="payment-and-cover"/>;}
