"use client";
/**
 * The drawn place of a laboratory part that no service serves yet: a "Not connected" panel in the drawing's own scoped CSS (6-laboratory, Dw6)
 * that names the part and the reason. It shows no value, no row and no button that pretends to work. The missing endpoints are written up in
 * docs/drawings/contracts-needed/6-laboratory.yaml for a backend model to build.
 */
import {Plug} from "lucide-react";
import {Dw6} from "../../drawn/Dw6";

export function NotConnected({lang,title,reason}:{lang:"en"|"fr";title:string;reason:string}){
 return <Dw6><div className="w y" role="status" style={{margin:"10px 0"}}><Plug aria-hidden="true" width={16} height={16}/><span><b>{lang==="fr"?"Pas encore disponible":"Not available yet"}</b> · {title}<br/>{reason}</span></div></Dw6>;
}
