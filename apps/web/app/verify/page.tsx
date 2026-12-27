/** Check of a printed billing document by its QR code: whether this hospital issued it. Anybody can open the page; the billing service answers signed-in
 * staff only, and the page says so. Papers of the other modules are checked without a sign-in at /verify/print/... */
// The style sheet itself: names taken from the client module ui.tsx are empty in a page made on the server, so the page had no margins.
import styles from "../../components/billing-and-cashier/billing.module.css";
import {VerifyPanel} from "../../components/billing-and-cashier/VerifyPanel";

export const dynamic="force-dynamic";

export default async function PublicVerifyPage({searchParams}:{searchParams:Promise<{doc?:string;sig?:string;code?:string}>}){
 const params=await searchParams;
 const doc=typeof params.doc==="string"?params.doc:"";
 // Copies printed before 20 December 2026 carry the verification code as "code".
 const sig=typeof params.sig==="string"?params.sig:typeof params.code==="string"?params.code:"";
 return(
  <main className={styles.publicVerifyShell}>
   <VerifyPanel publicMode initialDoc={doc} initialSig={sig}/>
  </main>
 );
}
