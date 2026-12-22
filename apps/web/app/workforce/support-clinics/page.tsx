import {SupportClinicsScreen} from "../../../components/support-clinics/SupportClinicsScreen";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";

export const dynamic="force-dynamic";
/** My work of drawing 18. ?role= picks the drawing's role (diet, kitchen, nurse, biomed, specialist, chief, director, stat). */
export default async function Page(){const {user}=await loadShellState();return <SupportClinicsScreen screen="home" user={user}/>;}