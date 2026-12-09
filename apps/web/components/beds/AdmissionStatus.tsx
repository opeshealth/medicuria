"use client";
import Link from "next/link";
import {BedDouble,BedSingle} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {wardPath} from "../../lib/beds/ward-slug.mjs";
import {admissionFrom,type AdmissionRead} from "../../lib/beds/admission-status.mjs";
import {Badge} from "../dashboards/kit";

type Lang="en"|"fr";
const T={
 en:{admitted:"Admitted",ward:"Ward",bed:"Bed",since:"since",none:"Not admitted",loading:"Checking admission…",unknown:"Admission status could not be read",denied:"Admission status not available for your role"},
 fr:{admitted:"Hospitalisé",ward:"Service",bed:"Lit",since:"depuis",none:"Non hospitalisé",loading:"Vérification de l'hospitalisation…",unknown:"L'état d'hospitalisation n'a pas pu être lu",denied:"État d'hospitalisation non disponible pour votre rôle"},
};
/** The patient's admission now, from the existing reads: their open stays (encounter worklist), then the bed of each stay.
 *  Shows "Admitted · Ward X · Bed Y since …" with a link to the ward, or "Not admitted". Read-only; it changes nothing. */
export function useAdmissionStatus(patientId:string|null|undefined):AdmissionRead{
 const [state,setState]=useState<AdmissionRead>({phase:"loading"});
 const load=useCallback(async()=>{
  if(!patientId||!uuid.test(patientId)){setState({phase:"none"});return;}
  const list=await bff<{items?:{encounterId?:string;stage?:string}[]}>("beds","GET","encounter-worklist-patient/"+patientId.toLowerCase());
  if(!list.ok){setState(list.status===401||list.status===403?{phase:"denied"}:{phase:"failed"});return;}
  const open=(list.data.items??[]).filter(x=>typeof x.encounterId==="string"&&uuid.test(x.encounterId)&&x.stage!=="DISCHARGED");
  const reads=await Promise.all(open.slice(0,5).map(x=>bff<{ward?:string;bed?:string;assignedAt?:string}>("beds","GET","placement/"+x.encounterId!.toLowerCase())));
  setState(admissionFrom(reads.map(r=>r.ok?{ok:true,data:r.data}:{ok:false,status:r.status})));
 },[patientId]);
 useEffect(()=>{setState({phase:"loading"});void load();},[load]);
 useAutoRefresh(load,true,60_000);
 return state;
}
export function AdmissionStatus({patientId,lang}:{patientId:string|null|undefined;lang:Lang}){
 useFacilityProfile();
 const t=T[lang],s=useAdmissionStatus(patientId);
 if(s.phase==="loading")return <span role="status" aria-busy="true"><Badge tone="info" icon={BedDouble}>{t.loading}</Badge></span>;
 if(s.phase==="denied")return <Badge tone="info" icon={BedDouble}>{t.denied}</Badge>;
 if(s.phase==="failed")return <Badge tone="warning" icon={BedDouble}>{t.unknown}</Badge>;
 if(s.phase==="none")return <span data-admission="none"><Badge icon={BedDouble}>{t.none}</Badge></span>;
 const href=wardPath(s.ward);
 const text=`${t.admitted} · ${t.ward} ${s.ward} · ${t.bed} ${s.bed}${s.assignedAt?` ${t.since} ${showTime(s.assignedAt)}`:""}`;
 return <span data-admission="admitted"><Badge tone="good" icon={BedSingle}>{href?<Link href={href}>{text}</Link>:text}</Badge></span>;
}
