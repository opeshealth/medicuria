"use client";
/**
 * The drawn place of a pharmacy part that no service serves yet: a "Not connected" panel in the drawing's own scoped CSS (5-pharmacy, Dw5) that
 * names the part and the reason. It shows no value, no row and no button that pretends to work. The missing endpoint is written up in
 * docs/drawings/contracts-needed/5-pharmacy.yaml for a backend model to build.
 */
import {Plug} from "lucide-react";
import {Dw5} from "../../drawn/Dw5";

export function NotConnected({lang,parts,reason}:{lang:"en"|"fr";parts:[string,string][];reason:[string,string]}){
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <Dw5><section className="m" aria-label={say("Not connected","Non connecté")} style={{margin:"10px 0"}}>
  <div className="w n" role="status"><Plug aria-hidden="true" width={16} height={16}/><span><b>{say("Not connected","Non connecté")}</b> · {parts.map(([en,fr])=>say(en,fr)).join(" · ")}<br/>{say(...reason)}</span></div>
 </section></Dw5>;
}
