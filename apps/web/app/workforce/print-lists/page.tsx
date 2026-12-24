import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {PrintListsHome} from "../../../components/print-lists/PrintListsHome";
export const generateMetadata=bilingualTitle("Print lists · Medicuria","Listes à imprimer · Medicuria");
/** Holds no data and no right of its own: every list reads its own service, which decides. */
export default function Page(){return <PrintListsHome/>;}
