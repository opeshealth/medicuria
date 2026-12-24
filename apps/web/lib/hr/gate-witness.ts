// Proof that a staff member is at the hospital gate when they clock in: reads the gate or badge QR code and asks the gate device
// on the hospital network for a signed answer to the HR service's challenge.
// Only the HR service names the gate address, and it checks the answer. The staff badge number is not sent to the gate.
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
