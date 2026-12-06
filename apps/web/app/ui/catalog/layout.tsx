import {notFound} from "next/navigation";
import type {ReactNode} from "react";

/**
 * Gates the internal UI design-system catalog behind development mode or an explicit opt-in flag
 * so production hospital deployments never expose engineering prototype screens to clinical staff.
 */
export default function UiCatalogLayout({children}:{children:ReactNode}){
 if(process.env.NODE_ENV==="production"&&process.env.MEDICURIA_ENABLE_CATALOG!=="true"){
  notFound();
 }
 return <>{children}</>;
}
