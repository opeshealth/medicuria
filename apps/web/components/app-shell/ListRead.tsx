"use client";
/** Read state of the lists on a work screen, shared by most workbenches: reading, failed or answered. A list that was never read successfully must
 * never show the "nothing here" message, because staff would take it for an empty queue. */
import {createContext,useCallback,useContext,useMemo,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {refusalKind} from "../../lib/app-shell/module-status.mjs";

/** A failed read. Status is absent when a client only keeps the refusal code. */
export type ReadFailure={status?:number;code:string};
type ListReadKind="reading"|"unread"|"denied"|"unavailable";
const TEXT:Record<ListReadKind,{en:string;fr:string}>={
 reading:{en:"Loading…",fr:"Chargement…"},
 unread:{en:"Not loaded yet.",fr:"Pas encore chargé."},
 denied:{en:"Access refused. These records are not shown, and there may be some.",
  fr:"Accès refusé. Ces enregistrements ne sont pas affichés et il peut en exister."},
 unavailable:{en:"Unavailable. These records could not be read, so this does not mean there are none. Try again, and contact support if it continues.",
  fr:"Indisponible. Ces enregistrements n’ont pas pu être lus ; cela ne signifie pas qu’il n’y en a aucun. Réessayez et contactez l’assistance si le problème persiste."},
};
/** No answer from the service: a network failure or a 5xx, whatever code it carries. */
export function isOutage(failure:ReadFailure){
 if(failure.code==="module_not_authorized")return false;
 if(typeof failure.status==="number")return failure.status===0||failure.status>=500;
 return ["unreachable","setup"].includes(refusalKind(undefined,failure.code));
}
function listReadKind(failure?:ReadFailure|null,reading=false):ListReadKind{
 if(reading)return "reading";
 if(!failure)return "unread";
 if(isOutage(failure))return "unavailable";
 return typeof failure.status!=="number"||[401,403,404].includes(failure.status)||failure.code==="module_not_authorized"?"denied":"unread";
}

type ListReads={reading:boolean;failure:ReadFailure|null};
export const ListReadContext=createContext<ListReads>({reading:false,failure:null});
/** Follows the reads of one workbench, so that its lists can say why they hold no rows. */
export function useListReads(){
 const [state,setState]=useState<{pending:number;failure:(ReadFailure&{route:string})|null}>({pending:0,failure:null});
 const epoch=useRef(0);
 /** Forget every earlier read, including answers still on their way. */
 const reset=useCallback(()=>{epoch.current++;setState({pending:0,failure:null});},[]);
 const track=useCallback(async <R extends {ok:boolean;status:number;error?:string}>(route:string,work:Promise<R>):Promise<R>=>{
  const started=epoch.current;
  setState(s=>({...s,pending:s.pending+1}));
  const result=await work;
  if(started===epoch.current)setState(s=>({pending:s.pending-1,
   failure:result.ok?(s.failure?.route===route?null:s.failure):{route,status:result.status,code:result.error??""}}));
  return result;
 },[]);
 const value=useMemo<ListReads>(()=>({reading:state.pending>0,failure:state.failure}),[state]);
 return {value,track,reset};
}

/** Shown in place of a list that was never read successfully. Only a successful read may show the empty-list message. */
export function UnreadList({failure,reading}:{failure?:ReadFailure|null;reading?:boolean}){
 const reads=useContext(ListReadContext),[lang]=useShellLanguage();
 const kind=listReadKind(failure===undefined?reads.failure:failure,reading??reads.reading);
 return <p role="status" data-list-read={kind}>{TEXT[kind][lang]}</p>;
}
