import {SupportClinicsScreen} from "../../../components/support-clinics/SupportClinicsScreen";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {registerTitle} from "../../../lib/app-shell/drawn-title";
import {SPEC_18} from "../../../components/support-clinics/spec-18";
import {SLUGS_18} from "../../../components/support-clinics/routes";
export const generateMetadata=registerTitle(SPEC_18,SLUGS_18,["Support services","Services de soutien"],"home");

export const dynamic="force-dynamic";
/** My work of drawing 18. ?role= picks the drawing's role (diet, kitchen, nurse, biomed, specialist, chief, director, stat). */
export default async function Page(){const {user}=await loadShellState();return <SupportClinicsScreen screen="home" user={user}/>;}