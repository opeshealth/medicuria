import {notFound} from "next/navigation";
import {prototypeCatalogEnabled} from "../../../lib/app-shell/prototype-catalog.mjs";
import type {ReactNode} from "react";

/**
 * Gates the internal UI design-system catalog behind development mode or an explicit opt-in flag
 * so production hospital deployments never expose engineering prototype screens to clinical staff.
 */
export default function UiCatalogLayout({children}:{children:ReactNode}){
 if(!prototypeCatalogEnabled(process.env)){
  notFound();
 }
 return <>{children}</>;
}
