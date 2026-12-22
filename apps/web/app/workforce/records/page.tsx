import {RecordsScreen} from "../../../components/records/RecordsScreen";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";

export const dynamic="force-dynamic";
/** My work of drawing 21. ?role= picks the drawing's role (records, doctor, nurse, clerk, store, admin). */
export default async function Page(){const {user}=await loadShellState();return <RecordsScreen screen="home" user={user}/>;}