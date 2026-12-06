import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {requireStaff} from "../../lib/app-shell/require-staff";
export const dynamic="force-dynamic";
export default async function PlatformLayout({children}:{children:React.ReactNode}){
 return <AppShell shell="platform" state={await requireStaff()}><ShellControls>{children}</ShellControls></AppShell>;
}
