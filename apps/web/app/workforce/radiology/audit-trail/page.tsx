import {ImagingPageRoute,imagingPageTitle} from "../../../../components/imaging-drawn/ImagingPageRoute";

/** The owner's imaging drawing (8-imaging.html), page "audit-trail": a plain-word address under the imaging work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return imagingPageTitle("audit-trail");}
export default function ImagingAuditTrailPage(){return <ImagingPageRoute page="audit-trail"/>;}
