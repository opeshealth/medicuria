import {styles} from "../../components/billing-and-cashier/ui";
import {VerifyPanel} from "../../components/billing-and-cashier/VerifyPanel";

export const dynamic="force-dynamic";

export default async function PublicVerifyPage({searchParams}:{searchParams:Promise<{doc?:string;sig?:string}>}){
 const params=await searchParams;
 const doc=typeof params.doc==="string"?params.doc:"";
 const sig=typeof params.sig==="string"?params.sig:"";
 return(
  <main className={styles.publicVerifyShell}>
   <VerifyPanel publicMode initialDoc={doc} initialSig={sig}/>
  </main>
 );
}
