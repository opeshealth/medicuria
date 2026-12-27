"use client";
/** The role profiles: the work areas and rights proposed for each usual job. A profile gives nothing by itself; another administrator approves each person. */
import {Download,Pencil,Plus,Save,X} from "lucide-react";
import {useMemo,useState} from "react";
import {moduleLabel} from "../../../../lib/app-shell/workforce-routes.mjs";
import {mayEnter,mayHold,rightName,roleProfileBody,type RoleProfile} from "../../../../lib/facility-configuration/office-forms";
import type {ProfileRow} from "../../../../lib/identity-and-access/client";
import {Badge,CheckField,Field,FormActions,FormSection,RequiredNote,StateMessage,WorklistTable} from "../../../dashboards/kit";
import {useGrantSteps} from "../../../identity-and-access/admin-it/use-work";
import {words} from "../parts";
import {Outcome,Ticks,Unread,Warn,formStyles as styles,useRead,useSend,type FormProps} from "./governed";

const BASE="/api/identity-and-access/grant-admin/",PATH=BASE+"profiles";
const KINDS:Record<ProfileRow["category"],[string,string]>={CLINICAL:["Care","Soins"],OPERATIONS:["Services and offices","Services et bureaux"],ADMINISTRATION:["Administration of the platform","Administration de la plateforme"]};
/** The work areas the identity route knows (AUDIENCES in grant-admin-http.mjs). */
const AREAS:Record<string,[string,string]>={clinical:["Care","Soins"],operations:["Hospital services","Services de l’hôpital"],pharmacy:["Pharmacy","Pharmacie"],nutrition:["Nutrition","Nutrition"],audit:["Activity log","Journal d’activité"],
 integration:["Links with other systems","Liens avec d’autres systèmes"],offline:["Work without a connection","Travail hors connexion"],reliability:["Backups and restores","Sauvegardes et restaurations"],analytics:["Statistics","Statistiques"],
 scheduling:["Appointments","Rendez-vous"],referrals:["Referrals","Références"],programmes:["Health programmes","Programmes de santé"],specialty:["Specialities","Spécialités"]};
/** Rights that carry an area name instead of a module: the module they belong to. */
const GROUP:Record<string,string>={allergy:"M07",diagnosis:"M05",note:"M05",consultation:"M05",encounter:"M05",patient:"M01",triage:"M03",observation:"M06",medication:"M08",lab:"M11",imaging:"M12",nursing_task:"M10",nursing_policy:"M10",bed:"M04",death:"M27",maternity:"M17",statistics:"M28",ops:"M28",authority:"M33",documents:"M31",facility:"M29"};
const areaOf=(p:string)=>/^m\d{2}[:_.]/.test(p)?p.slice(0,3).toUpperCase():GROUP[p.split(/[:.]/)[0]]??(p.startsWith("gov:")?"gov":"other");

export function RoleProfiles({locale,onSaved}:FormProps){
 const tr=words(locale),fr=locale==="fr",{answer,load}=useRead<{items:ProfileRow[]}>(PATH),{answer:rights,load:loadRights}=useRead<{items:string[]}>(BASE+"rights"),steps=useGrantSteps();
 const [edit,setEdit]=useState<RoleProfile|null>(null),[tried,setTried]=useState(false),[find,setFind]=useState("");
 const {busy,done,error,run}=useSend(locale,()=>{void load();void loadRights();onSaved();});
 const rows=useMemo(()=>answer?.ok?answer.data.items:[],[answer]);
 // The rights come from the catalogue of the identity service. One the profile already holds stays visible, so that it can be taken away.
 const groups=useMemo(()=>{
  const held=edit?.permissions??[],known=[...new Set([...(rights?.ok?rights.data.items:[]).filter(p=>!edit||mayHold(edit.category,held,p)),...held])].sort(),out=new Map<string,string[]>();
  for(const p of known){const a=areaOf(p);out.set(a,[...(out.get(a)??[]),p]);}
  return [...out].map(([area,rights])=>({area,name:/^M\d{2}$/.test(area)?moduleLabel(area,locale):area==="gov"?tr("Hospital management","Direction de l’hôpital"):tr("Other rights","Autres droits"),rights}));
 // eslint-disable-next-line react-hooks/exhaustive-deps -- tr only follows the language
 },[rights,edit,locale]);
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 if(!rights?.ok)return <Unread answer={rights} locale={locale} retry={()=>void loadRights()}/>;
 const may=steps===null||!!steps?.includes("APPROVE");
 const open=(p?:ProfileRow)=>{setTried(false);setFind("");setEdit(p?{code:p.profile_code,expectedVersion:p.version,category:p.category,nameEn:p.name_en,nameFr:p.name_fr,audiences:p.audiences,permissions:p.permissions,active:p.active}
  :{code:"",expectedVersion:0,category:"CLINICAL",nameEn:"",nameFr:"",audiences:[],permissions:[],active:true});};
 const save=async()=>{setTried(true);const body=edit&&edit.permissions.every(p=>mayHold(edit.category,edit.permissions.filter(x=>x!==p),p))&&edit.audiences.every(a=>mayEnter(edit.category,a))?roleProfileBody(edit):null;if(body&&await run(tr("The profile is saved. It applies to the next requests for access.","Le profil est enregistré. Il s’applique aux prochaines demandes d’accès."),PATH,body))setEdit(null);};
 if(edit){
  const wrong=edit.permissions.filter(p=>!mayHold(edit.category,edit.permissions.filter(x=>x!==p),p)),areasWrong=edit.audiences.some(a=>!mayEnter(edit.category,a));
  const set=(x:Partial<RoleProfile>)=>setEdit({...edit,...x}),q=find.trim().toLowerCase();
  return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <RequiredNote lang={locale}/>
   <FormSection legend={edit.expectedVersion?tr("Change the profile","Modifier le profil"):tr("New profile","Nouveau profil")} columns={2}>
    <Field lang={locale} label={tr("Name in English","Nom en anglais")} required error={tried&&!edit.nameEn.trim()?tr("Enter the name.","Saisissez le nom."):null}><input value={edit.nameEn} maxLength={120} onChange={e=>set({nameEn:e.target.value})}/></Field>
    <Field lang={locale} label={tr("Name in French","Nom en français")} required error={tried&&!edit.nameFr.trim()?tr("Enter the name.","Saisissez le nom."):null}><input value={edit.nameFr} maxLength={120} onChange={e=>set({nameFr:e.target.value})}/></Field>
    <Field lang={locale} label={tr("Short name","Nom court")} required hint={tr("Capital letters, digits and _. It cannot change later.","Majuscules, chiffres et _. Il ne change plus ensuite.")} error={tried&&!/^[A-Z][A-Z0-9_]{2,47}$/.test(edit.code)?tr("Use 3 to 48 capital letters, digits or _, starting with a letter.","Utilisez 3 à 48 majuscules, chiffres ou _, en commençant par une lettre."):null}><input value={edit.code} readOnly={edit.expectedVersion>0} maxLength={48} autoComplete="off" onChange={e=>set({code:e.target.value.toUpperCase()})}/></Field>
    <Field lang={locale} label={tr("Kind of work","Type de travail")} required><select value={edit.category} onChange={e=>set({category:e.target.value as RoleProfile["category"]})}>{(Object.keys(KINDS) as RoleProfile["category"][]).map(k=><option key={k} value={k}>{tr(...KINDS[k])}</option>)}</select></Field>
    <CheckField lang={locale} label={tr("In use","En usage")} checked={edit.active} onChange={active=>set({active})}/>
   </FormSection>
   <Ticks legend={tr("Work areas the person signs in to","Secteurs auxquels la personne se connecte")} options={Object.fromEntries(Object.entries(AREAS).filter(([a])=>mayEnter(edit.category,a)||edit.audiences.includes(a)))} value={edit.audiences} onChange={audiences=>set({audiences})} locale={locale}/>
   {tried&&!edit.audiences.length&&<Warn>{tr("Choose at least one work area.","Choisissez au moins un secteur.")}</Warn>}
   <Field lang={locale} label={tr("Find a right","Chercher un droit")} hint={tr("Chosen: ","Choisis : ")+edit.permissions.length}><input type="search" value={find} onChange={e=>setFind(e.target.value)}/></Field>
   {groups.map(g=>{
    const shown=g.rights.filter(p=>!q||rightName(p,locale).toLowerCase().includes(q)||g.name.toLowerCase().includes(q)),held=edit.permissions.filter(p=>shown.includes(p));
    return shown.length?<Ticks key={g.area} legend={g.name} locale={locale} options={Object.fromEntries(shown.map(p=>[p,[rightName(p,"en"),rightName(p,"fr")] as [string,string]]))} value={held} onChange={next=>set({permissions:[...edit.permissions.filter(p=>!shown.includes(p)),...next]})}/>:null;
   })}
   {tried&&!edit.permissions.length&&<Warn>{tr("Choose at least one right.","Choisissez au moins un droit.")}</Warn>}
   {(wrong.length>0||areasWrong)&&<Warn>{tr("These choices do not go together, so the profile cannot be saved: an administrator of the platform has no access to care, and different people count, check and send the official figures. Take away: ","Ces choix sont incompatibles et le profil ne peut pas être enregistré : un administrateur de la plateforme n’a pas accès aux soins, et des personnes différentes comptent, contrôlent et transmettent les chiffres officiels. Retirez : ")+[...wrong.map(p=>rightName(p,locale)),...edit.audiences.filter(a=>!mayEnter(edit.category,a)).map(a=>tr(...AREAS[a]))].join("; ")}</Warn>}
   <Outcome done="" error={error}/>
   <FormActions primary={tr("Save the profile","Enregistrer le profil")} icon={<Save aria-hidden="true"/>} busy={busy} secondary={<button type="button" className="button-secondary" disabled={busy} onClick={()=>setEdit(null)}><X aria-hidden="true"/>{tr("Cancel","Annuler")}</button>}/>
  </form>;
 }
 return <div className={styles.stack}>
  {may?<div className={styles.buttons}>
   <button type="button" className="button-secondary" disabled={busy||!rights.data.items.length} onClick={()=>open()}><Plus aria-hidden="true"/>{tr("New profile","Nouveau profil")}</button>
   <button type="button" className="button-secondary" disabled={busy} onClick={()=>void run(tr("The standard profiles are added.","Les profils standard sont ajoutés."),PATH+"/standard",{})}><Download aria-hidden="true"/>{tr("Add the standard profiles","Ajouter les profils standard")}</button>
  </div>:<p className={styles.note}>{tr("Only a person who approves access may change the profiles.","Seule une personne qui approuve les accès peut modifier les profils.")}</p>}
  <Outcome done={done} error={error}/>
  {rows.length?<WorklistTable<ProfileRow> caption={tr("Role profiles","Profils de rôle")} rows={rows} rowKey={p=>p.profile_code} columns={[
   {key:"name",label:tr("Profile","Profil"),render:p=>fr?p.name_fr:p.name_en},
   {key:"kind",label:tr("Kind of work","Type de travail"),render:p=>tr(...KINDS[p.category])},
   {key:"rights",label:tr("Rights","Droits"),numeric:true,render:p=>p.permissions.length},
   {key:"state",label:tr("State","État"),render:p=><Badge tone={p.active&&p.usable?"good":undefined}>{p.active&&p.usable?tr("In use","En usage"):tr("Off","Désactivé")}</Badge>},
   ...(may?[{key:"change",label:tr("Change","Modifier"),render:(p:ProfileRow)=><button type="button" className="button-secondary" disabled={busy} aria-label={tr("Change","Modifier")+": "+(fr?p.name_fr:p.name_en)} onClick={()=>open(p)}><Pencil aria-hidden="true"/>{tr("Change","Modifier")}</button>}]:[])
  ]}/>:<StateMessage kind="empty" message={tr("No profile yet. Add the standard profiles first.","Aucun profil. Ajoutez d’abord les profils standard.")}/>}
 </div>;
}
