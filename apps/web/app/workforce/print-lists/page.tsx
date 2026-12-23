import {PrintListsHome} from "../../../components/print-lists/PrintListsHome";
export const metadata={title:"Print lists · Medicuria"};
/** Holds no data and no right of its own: every list reads its own service, which decides. */
export default function Page(){return <PrintListsHome/>;}
