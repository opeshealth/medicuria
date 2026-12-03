import {AppShell} from "../../components/app-shell/AppShell";
import {ShellControls} from "../../components/app-shell/ShellControls";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
export const dynamic="force-dynamic";
export default async function PlatformLayout({children}:{children:React.ReactNode}){
 return <AppShell shell="platform" state={await loadShellState()}><ShellControls>{children}</ShellControls></AppShell>;
}
