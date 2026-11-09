import type {Metadata} from "next";

export const metadata: Metadata = {
 title: "SYNQORIA patient portal",
 description: "Patient portal (sign-in through the verified patient session is required)",
 robots: {index: false, follow: false}
};
export default function PatientPortalLayout({children}:{children:React.ReactNode}){return <>{children}</>;}
