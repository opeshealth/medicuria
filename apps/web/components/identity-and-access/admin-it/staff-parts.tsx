"use client";
/** Pieces shared by the drawn Accounts and Onboarding pages: the lists read once and kept fresh, who approves, a status, a department name. */
import {useCallback,useEffect,useState,type ReactNode} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {approverName,readAccounts,readChanges,readJobs,waitingChanges,type AccountChange,type AccountList,type Lang,type StaffJob} from "../../../lib/identity-and-access/staff-accounts";
import {Ico,cx} from "./ui";
import css from "./admin-it.module.css";
import type {Phase} from "./useAdminData";

export type Failed=Exclude<Phase,"ready"|"none">;
export const phaseOf=(r:{status:number;code:string}):Failed=>r.code==="offline"?"offline":r.status===401?"signin":r.status===403?"forbidden":"error";
export function useStaffAccounts(){
 const [st,setSt]=useState<{phase:Failed|"ready";list:AccountList|null;jobs:StaffJob[];/** The list of jobs was read, now or earlier: an empty list is then really empty. */jobsRead:boolean;/** Accounts that wait to be opened again or for another job. */changes:AccountChange[]}>({phase:"loading",list:null,jobs:[],jobsRead:false,changes:[]});
 const load=useCallback(async(quiet:boolean)=>{
  const [list,jobs,life]=await Promise.all([readAccounts(),readJobs(),readChanges()]);
  if(list.ok)setSt(old=>({phase:"ready",list:list.data,jobs:jobs.ok?jobs.data.jobs:old.jobs,jobsRead:jobs.ok||old.jobsRead,changes:life.ok?waitingChanges(life.data.accountChanges??[]):old.changes}));
  else if(!quiet)setSt({phase:phaseOf(list),list:null,jobs:[],jobsRead:false,changes:[]});
 },[]);
 useEffect(()=>{void load(false);},[load]);
 useAutoRefresh(()=>load(true),true);
 return {...st,reload:()=>load(true),retry:()=>load(false)};
}
export function StatePill({s}:{s:{text:string;tone:"ok"|"warn"|"urg"|"rou"}}){return <span className={cx("pill",s.tone)}>{s.text}</span>;}
export function Warn({title,children}:{title:string;children?:ReactNode}){return <div className={css.nc} role="note"><Ico name="alert-triangle"/><div><b>{title}</b>{children&&<span>{children}</span>}</div></div>;}
/** Without a job no account can be prepared: an empty list says so, and whether it is empty or was not read. */
export function NoJobs({jobs,read,lang}:{jobs:readonly {code:string}[];read:boolean;lang:Lang}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 if(jobs.length)return null;
 return read?<Warn title={t("No job can be given yet","Aucun poste ne peut encore être donné")}>{t("The hospital’s list of jobs is empty, so no account can be prepared. The technical team installs the list of jobs.","La liste des postes de l’hôpital est vide : aucun compte ne peut être préparé. L’équipe technique installe la liste des postes.")}</Warn>
  :<Warn title={t("The list of jobs could not be read","La liste des postes n’a pas pu être lue")}>{t("It is read again by itself. No account can be prepared until then.","Elle est relue automatiquement. Aucun compte ne peut être préparé d’ici là.")}</Warn>;
}
/** Who approves in this hospital (a setting), and a warning while nobody can. */
export function WhoApproves({list,lang}:{list:AccountList;lang:Lang}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en,who=approverName(lang,list.approver);
 return <>{list.approvers===0&&<Warn title={t("Nobody can approve yet","Personne ne peut encore approuver")}>{list.approver==="HUMAN_RESOURCES"
   ?t("No one holds a Human Resources job that may approve accounts. Until someone does, requests wait.","Personne n’a un poste des ressources humaines pouvant approuver les comptes. Les demandes attendent jusque-là.")
   :t("There is no second administrator who may approve. Until there is one, requests wait.","Aucun second administrateur ne peut approuver. Les demandes attendent jusque-là.")}</Warn>}
  <p className="fnote">{t(`You prepare the account, ${who} approve${list.approver==="HUMAN_RESOURCES"?"":"s"} it, then you hand over the one-time password. Nobody approves an account they prepared, or their own.`,
   `Vous préparez le compte, ${who} l’approuve${list.approver==="HUMAN_RESOURCES"?"nt":""}, puis vous remettez le mot de passe à usage unique. Personne n’approuve un compte qu’il a préparé, ni le sien.`)}</p></>;
}
