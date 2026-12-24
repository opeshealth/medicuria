/** Public check of a printed document by its QR code: whether this hospital issued it. No sign-in is needed. */
import {styles} from "../../components/billing-and-cashier/ui";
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
