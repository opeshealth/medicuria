/** Shown when a staff address does not exist; the way back is the staff home. */
import {PageProblem} from "../../components/app-shell/PageProblem";

export default function WorkforceNotFound(){
 return <PageProblem kind="missing" home="/workforce"/>;
}
