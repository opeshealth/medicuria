/** Shown when an address does not exist. */
import {PageProblem} from "../components/app-shell/PageProblem";

export default function NotFoundPage(){
 return <main className="entry"><PageProblem kind="missing"/></main>;
}
