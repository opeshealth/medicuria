export type ScanType = "GATE" | "BADGE";
const qr = /^Medicuria:(GATE|BADGE):1:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function scanType(value:string):ScanType|null {
 const match=qr.exec(value);
 return match?match[1] as ScanType:null;
}

// Only the authenticated HR service supplies the witness origin. The badge stays within HR.
export async function witness(origin:string,operation:"network"|"attest",challenge:string,gateScan?:string):Promise<string>{
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.origin!==origin||!/^[a-f0-9]{64}$/.test(challenge))throw new Error("invalid_gate_site");
 if(gateScan!==undefined&&(operation!=="attest"||scanType(gateScan)!=="GATE"))throw new Error("invalid_gate_scan");
 // Host cookies cover all ports. A certificate-bearing request must use a dedicated witness hostname.
 if(operation==="attest"&&!gateScan&&url.hostname===window.location.hostname)throw new Error("invalid_gate_site");
 const response=await fetch(new URL("/"+operation,url),{
  method:"POST",mode:"cors",credentials:operation==="attest"&&!gateScan?"include":"omit",redirect:"error",
  cache:"no-store",referrerPolicy:"no-referrer",body:gateScan?challenge+"."+gateScan:challenge,signal:AbortSignal.timeout(5000)
 });
 if(!response.ok)throw new Error("gate_unavailable");
 const value=await response.text();
 if(!value||value.length>220)throw new Error("invalid_gate_proof");
 return value;
}
